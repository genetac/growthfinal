import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('../../../', import.meta.url).pathname;
const { validateArchive } = require('../../test-workflow.cjs');
const pass = "const test=require('node:test');test('controlled',()=>{});\n";
const fail = "const test=require('node:test');test('controlled failure',()=>{throw Error('no')});\n";

function fixture(sources = { behavior: pass, boundaries: pass }, status = 'completed-later') {
  const dir = mkdtempSync(join(tmpdir(), 'growth-stages-'));
  for (const d of ['tests/pairs/a', 'tests/completed', 'scripts']) mkdirSync(join(dir, d), { recursive: true });
  for (const f of ['tests/test-workflow.cjs', 'tests/run-all-tests.cjs', 'scripts/archive-test-stage.mjs', 'scripts/complete-test-pair.mjs']) cpSync(join(root, f), join(dir, f));
  for (const role of ['behavior', 'boundaries']) writeFileSync(join(dir, `tests/pairs/a/${role}.test.cjs`), sources[role]);
  writeFileSync(join(dir, 'tests/pairs/registry.json'), JSON.stringify({ schemaVersion: 1, stage: 1, pairs: [{ id: 'a', purpose: 'controlled', status: 'active', tests: ['behavior', 'boundaries'].map((role) => ({ role, path: `tests/pairs/a/${role}.test.cjs` })) }] }));
  const node = (args) => spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: '' } });
  return { dir, node };
}

test('a stage with an active pair, a failing test or an unregistered test is not closed, and nothing is archived', () => {
  let f = fixture();
  try {
    const r = f.node(['scripts/archive-test-stage.mjs']);
    assert.notEqual(r.status, 0); assert.match(r.stderr, /active pairs/);
    assert.equal(existsSync(join(f.dir, 'tests/archive/stage-1.json')), false);
  } finally { rmSync(f.dir, { recursive: true, force: true }); }
  f = fixture({ behavior: fail, boundaries: pass });
  try {
    // a failing pair cannot even be completed, so force the registry to "completed" with a fake receipt and try to close
    const reg = JSON.parse(readFileSync(join(f.dir, 'tests/pairs/registry.json'), 'utf8'));
    reg.pairs[0].status = 'completed'; reg.pairs[0].receipt = 'tests/completed/a-1.json';
    writeFileSync(join(f.dir, 'tests/pairs/registry.json'), JSON.stringify(reg));
    const r = f.node(['scripts/archive-test-stage.mjs']);
    assert.notEqual(r.status, 0); assert.match(r.stderr, /did not pass cleanly/);
    assert.equal(existsSync(join(f.dir, 'tests/archive/stage-1.json')), false);
    assert.equal(JSON.parse(readFileSync(join(f.dir, 'tests/pairs/registry.json'), 'utf8')).stage, 1, 'the stage stays open');
  } finally { rmSync(f.dir, { recursive: true, force: true }); }
  f = fixture();
  try {
    writeFileSync(join(f.dir, 'tests/stray.test.cjs'), pass);
    assert.equal(f.node(['scripts/complete-test-pair.mjs', 'a']).status, 1, 'an unregistered test blocks even completion');
  } finally { rmSync(f.dir, { recursive: true, force: true }); }
});

test('an archived test cannot be edited silently, and a retired test must say why', () => {
  const f = fixture();
  try {
    assert.equal(f.node(['scripts/complete-test-pair.mjs', 'a']).status, 0);
    assert.equal(f.node(['scripts/archive-test-stage.mjs']).status, 0);
    appendFileSync(join(f.dir, 'tests/pairs/a/behavior.test.cjs'), '// edited later\n');
    const r = f.node(['tests/run-all-tests.cjs', '--archive']);
    assert.notEqual(r.status, 0); assert.match(r.stderr, /Archived test changed/);
  } finally { rmSync(f.dir, { recursive: true, force: true }); }
  const ledger = { schemaVersion: 1, stage: 1, status: 'archived', lastRun: { total: 1, passed: 1, failed: 0, skipped: 0, cancelled: 0 }, files: [{ path: 'tests/x.test.mjs', sha256: 'a'.repeat(64), state: 'retired' }] };
  assert.throws(() => validateArchive(ledger), /reason/);
  assert.throws(() => validateArchive({ ...ledger, lastRun: { total: 2, passed: 1, failed: 1, skipped: 0, cancelled: 0 } }), /last passing run/);
});
