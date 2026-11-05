import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { fixture } from '../../helpers/stage-fixture.mjs';

const require = createRequire(import.meta.url);
// Revision 2026-11-04: fileURLToPath instead of URL.pathname, which is not a usable path on Windows.
const root = fileURLToPath(new URL('../../../', import.meta.url));
const workflow = require('../../test-workflow.cjs');

test('everyday runs cover the current stage; restored stage-1 tests run as regression tests (decision D2)', () => {
  const plan = workflow.loadTestPlan(root);
  assert.ok(plan.stage >= 2);
  const current = workflow.selectTestFiles(plan);
  assert.ok(current.every((f) => f.startsWith('tests/pairs/')));
  // Revision 2026-11-04: the everyday run is exactly the current registry's pairs and none of the kept regression files,
  // instead of a file-count proxy that a long stage outgrows and that then blocks closing that very stage.
  assert.deepEqual([...current].sort(), plan.pairs.flatMap((p) => p.tests.map((t) => t.path)).sort());
  assert.ok(!current.some((f) => plan.archivedFiles.includes?.(f) ?? [...plan.archivedFiles].includes(f)), 'no regression file runs in the everyday selection');
  const stage1 = JSON.parse(readFileSync(join(root, 'tests/archive/stage-1.json'), 'utf8'));
  assert.equal(stage1.files.length, 250);
  const kept = stage1.files.filter((f) => f.state === 'run');
  for (const p of ['tests/fail-closed-auth-f02.test.mjs', 'tests/request-auth-policy.test.mjs', 'tests/release-identity-v1.test.mjs', 'tests/d1-migration-chain.test.mjs', 'tests/pairs/engagement-ledger/behavior.test.mjs', 'tests/pairs/kit-consent-retention/boundaries.test.mjs'])
    assert.ok(kept.some((f) => f.path === p), `${p} is restored`);
  assert.ok(kept.every((f) => existsSync(join(root, f.path)) && f.restored?.why), 'every restored file is present and says why');
  assert.ok(stage1.files.filter((f) => f.state === 'deleted').every((f) => !existsSync(join(root, f.path))), 'files still marked deleted are absent');
  const allKept = plan.archives.flatMap((s) => s.files.filter((f) => f.state === 'run').map((f) => f.path)).sort();
  assert.deepEqual(workflow.selectTestFiles(plan, 'archive'), allKept, 'the regression run is exactly the kept files of every finished stage');
  assert.ok(kept.every((f) => allKept.includes(f.path)));
  assert.match(stage1.policy.rule, /kept and rerun/);
});

test('closing a stage runs it with the regression tests, records it, keeps the files and the next stage counts from 1', () => {
  const { dir, node } = fixture();
  try {
    assert.equal(node(['scripts/complete-test-pair.mjs', 'a']).status, 0);
    const closed = node(['scripts/archive-test-stage.mjs']);
    assert.equal(closed.status, 0, closed.stderr);
    const ledger = JSON.parse(readFileSync(join(dir, 'tests/archive/stage-1.json'), 'utf8'));
    assert.deepEqual([ledger.stage, ledger.lastRun.total, ledger.lastRun.failed, ledger.files.length], [1, 2, 0, 2]);
    assert.ok(ledger.files.every((f) => f.state === 'run'));
    assert.ok(existsSync(join(dir, 'tests/pairs/a/behavior.test.cjs')), 'the test file is kept');
    assert.equal(JSON.parse(readFileSync(join(dir, 'tests/pairs/registry.json'), 'utf8')).stage, 2);
    assert.match(node(['tests/run-all-tests.cjs']).stdout, /Stage 2 has no tests yet/);
    const reg = node(['tests/run-all-tests.cjs', '--regression']);
    assert.equal(reg.status, 0, reg.stderr);
    assert.match(reg.stdout, /# pass 2|ℹ pass 2/, 'the finished stage reruns as regression tests');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
