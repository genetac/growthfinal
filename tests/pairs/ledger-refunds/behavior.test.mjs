import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { assertAll, engineVectorsCurrent, schemaModuleCurrent } from '../../helpers/engine.mjs';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';

test('engine: partial refunds take back the eligible share cumulatively, exact on a full refund, once per reference', () => {
  assertAll(assert, '^refunds:', 4);
  assert.ok(engineVectorsCurrent().ok, 'the refund share rules are in the golden vectors');
  assert.ok(schemaModuleCurrent().ok, 'the schema module includes eng_refunds and refunded_minor');
});

test('PHP kit: same refund results, explanations, and a copy of the database before the first migration', () => {
  const kit = buildPhpKit();
  try {
    const v = run('php', [join(kit, 'local-test/vectors.php'), join(kit, 'local-test/vectors')]);
    assert.equal(v.status, 0, v.stderr || v.stdout);
    assert.ok(JSON.parse(v.stdout).vectorsChecked >= 500, 'refund vectors are replayed');
    const r = run('php', ['-f', join(kit, 'php-ledger.php')], { cwd: kit });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const out = JSON.parse(r.stdout);
    for (const p of ['migration:', 'refunds:', 'explanations:']) assert.ok(out.checks.some((c) => c.startsWith(p)), p);
  } finally { dispose(kit); }
});
