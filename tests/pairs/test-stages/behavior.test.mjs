import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const root = new URL('../../../', import.meta.url).pathname;
const workflow = require('../../test-workflow.cjs');
const pass = "const test=require('node:test');test('controlled',()=>{});\n";

/** A tiny repository with the real runner, closer and workflow, and its own tests. */
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'growth-stages-'));
  for (const d of ['tests/pairs/a', 'tests/pairs/b', 'tests/completed', 'scripts']) mkdirSync(join(dir, d), { recursive: true });
  for (const f of ['tests/test-workflow.cjs', 'tests/run-all-tests.cjs', 'scripts/archive-test-stage.mjs', 'scripts/complete-test-pair.mjs']) cpSync(join(root, f), join(dir, f));
  for (const p of ['a']) for (const role of ['behavior', 'boundaries']) writeFileSync(join(dir, `tests/pairs/${p}/${role}.test.cjs`), pass);
  const pair = (id) => ({ id, purpose: 'controlled ' + id, status: 'active', tests: ['behavior', 'boundaries'].map((role) => ({ role, path: `tests/pairs/${id}/${role}.test.cjs` })) });
  writeFileSync(join(dir, 'tests/pairs/registry.json'), JSON.stringify({ schemaVersion: 1, stage: 1, pairs: [pair('a')] }));
  return { dir, pair, node: (args) => spawnSync(process.execPath, args, { cwd: dir, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: '' } }) };
}

test('this repository runs only the current stage by default and keeps every earlier test on record', () => {
  const plan = workflow.loadTestPlan(root);
  assert.ok(plan.stage >= 2);
  const current = workflow.selectTestFiles(plan);
  assert.ok(current.every((f) => f.startsWith('tests/pairs/')), 'only current-stage pairs');
  assert.ok(current.length < 50, `the current stage is small (${current.length} files), not the whole history`);
  const stage1 = JSON.parse(readFileSync(join(root, 'tests/archive/stage-1.json'), 'utf8'));
  assert.equal(stage1.status, 'archived');
  assert.ok(stage1.files.length >= 250, 'every test written before stages is listed');
  assert.ok(stage1.files.some((f) => f.origin.kind === 'baseline') && stage1.files.some((f) => f.origin.kind === 'pair'));
  assert.equal(stage1.lastRun.failed, 0);
  assert.deepEqual(workflow.selectTestFiles(plan, 'archive').sort(), stage1.files.filter((f) => f.state === 'run').map((f) => f.path).sort());
  assert.ok(workflow.selectTestFiles(plan, 'all').length === workflow.selectTestFiles(plan, 'archive').length + current.length);
});

test('closing a stage archives its tests with hashes and result, and the next stage counts from 1', () => {
  const { dir, node } = fixture();
  try {
    assert.equal(node(['scripts/complete-test-pair.mjs', 'a']).status, 0);
    const closed = node(['scripts/archive-test-stage.mjs']);
    assert.equal(closed.status, 0, closed.stderr);
    const ledger = JSON.parse(readFileSync(join(dir, 'tests/archive/stage-1.json'), 'utf8'));
    assert.deepEqual([ledger.stage, ledger.lastRun.total, ledger.lastRun.failed, ledger.files.length], [1, 2, 0, 2]);
    assert.match(ledger.files[0].sha256, /^[0-9a-f]{64}$/);
    assert.equal(JSON.parse(readFileSync(join(dir, 'tests/pairs/registry.json'), 'utf8')).stage, 2);
    const empty = node(['tests/run-all-tests.cjs']);
    assert.match(empty.stdout, /Stage 2 has no tests yet/);
    // a new pair in stage 2 is the only thing an everyday run executes
    const reg = JSON.parse(readFileSync(join(dir, 'tests/pairs/registry.json'), 'utf8'));
    for (const role of ['behavior', 'boundaries']) writeFileSync(join(dir, `tests/pairs/b/${role}.test.cjs`), pass);
    reg.pairs.push({ id: 'b', purpose: 'controlled b', status: 'active', tests: ['behavior', 'boundaries'].map((role) => ({ role, path: `tests/pairs/b/${role}.test.cjs` })) });
    writeFileSync(join(dir, 'tests/pairs/registry.json'), JSON.stringify(reg));
    const listed = node(['tests/run-all-tests.cjs', '--active', '--list']).stdout.trim().split('\n');
    assert.deepEqual(listed, ['tests/pairs/b/behavior.test.cjs', 'tests/pairs/b/boundaries.test.cjs']);
    assert.equal(node(['tests/run-all-tests.cjs', '--archive', '--list']).stdout.trim().split('\n').length, 2);
    assert.equal(node(['tests/run-all-tests.cjs', '--archive']).status, 0, 'archived tests still run on request');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
