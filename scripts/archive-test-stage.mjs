#!/usr/bin/env node
// Close the current test stage: run every test of the stage together with the kept regression tests of earlier stages,
// record each file of the stage (path, hash, origin) and the result in tests/archive/stage-N.json, and start stage N+1
// with an empty pair registry, counting from 1. The files are KEPT and rerun as regression tests (decision D2,
// docs/current/CRM-LOYALTY-IMPLEMENTATION.md); `npm run test:regression` runs them.
//
//   node scripts/archive-test-stage.mjs [--retire <path>=<reason> ...]
//
// --retire marks a test that checks behaviour this change deliberately replaced; it is recorded, not run.
// Refuses if a current pair is still active, or if the run is not a clean pass.
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, readdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { digest, discoverTests, resultIsCompleted, REGISTRY, ARCHIVE_DIR } = require('../tests/test-workflow.cjs');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LEGACY_BASELINE = 'tests/completed/baseline-2026-10-27.json';

try {
  const retire = new Map();
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] !== '--retire' || !args[i + 1]?.includes('=')) throw Error('Use: --retire <path>=<reason>');
    const [p, ...why] = args[++i].split('=');
    retire.set(p, why.join('=').trim());
  }
  const registry = JSON.parse(readFileSync(resolve(root, REGISTRY), 'utf8'));
  const stage = Number.isSafeInteger(registry.stage) ? registry.stage : 1;
  if (registry.pairs.some((p) => p.status === 'active')) throw Error('Complete or remove active pairs before closing the stage: ' + registry.pairs.filter((p) => p.status === 'active').map((p) => p.id).join(', '));
  const files = [];
  // The first stage also takes the legacy 27 October baseline that predates stages.
  if (stage === 1 && existsSync(resolve(root, LEGACY_BASELINE))) {
    for (const row of JSON.parse(readFileSync(resolve(root, LEGACY_BASELINE), 'utf8')).files) files.push({ path: row.path, origin: { kind: 'baseline', record: LEGACY_BASELINE } });
  }
  for (const pair of registry.pairs) for (const t of pair.tests) files.push({ path: t.path, origin: { kind: 'pair', pair: pair.id, role: t.role, purpose: pair.purpose, receipt: pair.receipt } });
  const known = new Set(files.map((f) => f.path));
  // Kept tests of earlier stages run with this stage, so closing a stage also proves nothing older broke.
  const archiveDir = resolve(root, ARCHIVE_DIR);
  const kept = existsSync(archiveDir) ? readdirSync(archiveDir).filter((n) => /^stage-\d+\.json$/.test(n))
    .flatMap((n) => JSON.parse(readFileSync(resolve(archiveDir, n), 'utf8')).files.filter((f) => f.state === 'run').map((f) => f.path)) : [];
  const unregistered = discoverTests(root).filter((f) => !known.has(f) && !kept.includes(f));
  if (unregistered.length) throw Error('Tests outside the stage registry: ' + unregistered.join(', '));
  for (const p of retire.keys()) if (!known.has(p)) throw Error('Not a test of this stage: ' + p);

  const run = [...new Set([...files.filter((f) => !retire.has(f.path)).map((f) => f.path), ...kept])].sort();
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', '--test-concurrency=4', '--test-timeout=120000', ...run], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  const counts = {};
  for (const [key, name] of [['total', 'tests'], ['passed', 'pass'], ['failed', 'fail'], ['skipped', 'skipped'], ['cancelled', 'cancelled']]) {
    const m = [...(r.stdout || '').matchAll(new RegExp('^# ' + name + ' (\\d+)$', 'gm'))];
    counts[key] = m.length ? Number(m.at(-1)[1]) : NaN;
  }
  if (r.status !== 0 || !resultIsCompleted(counts)) {
    process.stdout.write((r.stdout || '').split('\n').filter((l) => /^not ok/.test(l)).join('\n') + '\n');
    throw Error(`Stage ${stage} did not pass cleanly (${JSON.stringify(counts)}). Nothing was archived.`);
  }
  let sourceCommit = null;
  try { sourceCommit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch {}
  const archivedAt = new Date().toISOString();
  const skipped = [...(r.stdout || '').matchAll(/^\s*ok \d+ - (.+?) # SKIP(.*)$/gm)].map((m) => `${m[1]}${m[2] ? ' —' + m[2] : ''}`);
  const ledger = {
    schemaVersion: 1, stage, status: 'archived', archivedAt, sourceCommit,
    meaning: 'These tests passed in the run below (together with the kept regression tests of earlier stages). They are kept and rerun as regression tests; a recorded result is evidence of that run only.',
    lastRun: { ...counts, node: process.version, command: 'node scripts/archive-test-stage.mjs', runLogSha256: digest((r.stdout || '') + (r.stderr || '')), skippedTests: skipped },
    files: files.sort((a, b) => a.path.localeCompare(b.path)).map((f) => ({
      path: f.path, sha256: digest(readFileSync(resolve(root, f.path))), state: retire.has(f.path) ? 'retired' : 'run', ...(retire.has(f.path) ? { why: retire.get(f.path) } : {}), origin: f.origin,
    })),
  };
  mkdirSync(resolve(root, ARCHIVE_DIR), { recursive: true });
  writeFileSync(resolve(root, `${ARCHIVE_DIR}/stage-${stage}.json`), JSON.stringify(ledger, null, 2) + '\n', { flag: 'wx' });
  const next = { schemaVersion: 1, stage: stage + 1, openedAt: archivedAt, pairs: [] };
  const tmp = resolve(root, REGISTRY + '.pending');
  writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n');
  renameSync(tmp, resolve(root, REGISTRY));
  console.log(JSON.stringify({ archived: `${ARCHIVE_DIR}/stage-${stage}.json`, keptFiles: ledger.files.filter((f) => f.state === 'run').length, regressionFilesRun: kept.length, lastRun: counts, nextStage: stage + 1 }));
} catch (error) { console.error(error.message); process.exitCode = 1; }
