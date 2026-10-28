import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fixture } from '../../helpers/stage-fixture.mjs';

const require = createRequire(import.meta.url);
const root = new URL('../../../', import.meta.url).pathname;
const workflow = require('../../test-workflow.cjs');

test('this repository runs only the current stage; every stage-1 test is recorded as done and its file is gone', () => {
  const plan = workflow.loadTestPlan(root);
  assert.ok(plan.stage >= 2);
  const current = workflow.selectTestFiles(plan);
  assert.ok(current.every((f) => f.startsWith('tests/pairs/')));
  assert.ok(current.length < 50, `${current.length} files in the current stage`);
  const stage1 = JSON.parse(readFileSync(join(root, 'tests/archive/stage-1.json'), 'utf8'));
  assert.equal(stage1.files.length, 250);
  assert.ok(stage1.files.every((f) => f.state === 'deleted' && /^[0-9a-f]{64}$/.test(f.sha256)));
  assert.ok(stage1.files.every((f) => !existsSync(join(root, f.path))), 'no stage-1 test file is left');
  assert.deepEqual([stage1.lastRun.total, stage1.lastRun.passed, stage1.lastRun.failed], [883, 881, 0]);
  assert.match(stage1.deletion.rule, /never be written or run again/);
  assert.deepEqual(workflow.selectTestFiles(plan, 'archive'), [], 'nothing of a finished stage is run');
});

test('closing a stage runs it once, records it, deletes the files and the next stage counts from 1', () => {
  const { dir, node } = fixture();
  try {
    assert.equal(node(['scripts/complete-test-pair.mjs', 'a']).status, 0);
    const closed = node(['scripts/archive-test-stage.mjs']);
    assert.equal(closed.status, 0, closed.stderr);
    const ledger = JSON.parse(readFileSync(join(dir, 'tests/archive/stage-1.json'), 'utf8'));
    assert.deepEqual([ledger.stage, ledger.lastRun.total, ledger.lastRun.failed, ledger.files.length], [1, 2, 0, 2]);
    assert.ok(ledger.files.every((f) => f.state === 'deleted'));
    assert.equal(existsSync(join(dir, 'tests/pairs/a/behavior.test.cjs')), false, 'the test file is deleted');
    assert.equal(JSON.parse(readFileSync(join(dir, 'tests/pairs/registry.json'), 'utf8')).stage, 2);
    assert.match(node(['tests/run-all-tests.cjs']).stdout, /Stage 2 has no tests yet/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
