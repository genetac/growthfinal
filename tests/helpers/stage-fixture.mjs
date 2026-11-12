import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Revision 2026-11-04: fileURLToPath instead of URL.pathname, which is not a usable path on Windows.
const root = fileURLToPath(new URL('../../', import.meta.url));
const pass = "const test=require('node:test');test('controlled',()=>{});\n";
/** A tiny repository (not a git checkout) with the real runner, closer and workflow, and its own tests. */
export function fixture(sources = { behavior: pass, boundaries: pass }) {
  const dir = mkdtempSync(join(tmpdir(), 'growth-stages-'));
  for (const d of ['tests/pairs/a', 'tests/completed', 'scripts']) mkdirSync(join(dir, d), { recursive: true });
  for (const f of ['tests/test-workflow.cjs', 'tests/run-all-tests.cjs', 'scripts/check-php-runtime.cjs', 'scripts/archive-test-stage.mjs', 'scripts/complete-test-pair.mjs']) cpSync(join(root, f), join(dir, f));
  for (const role of ['behavior', 'boundaries']) writeFileSync(join(dir, `tests/pairs/a/${role}.test.cjs`), sources[role]);
  writeFileSync(join(dir, 'tests/pairs/registry.json'), JSON.stringify({ schemaVersion: 1, stage: 1, pairs: [{ id: 'a', purpose: 'controlled', status: 'active', tests: ['behavior', 'boundaries'].map((role) => ({ role, path: `tests/pairs/a/${role}.test.cjs` })) }] }));
  const node = (args) => spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: '' } });
  return { dir, node };
}

