import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { assertAll, engineVectorsCurrent, schemaModuleCurrent } from '../../helpers/engine.mjs';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';

test('engine: tiers from recorded activity with waiting downgrades; referrals paid once per side and taken back on refund', () => {
  assertAll(assert, '^(tiers|referrals):', 6);
  assert.ok(engineVectorsCurrent().ok, 'the golden vectors include tiers and referrals and are current');
  assert.ok(schemaModuleCurrent().ok, 'the schema module includes the tier, activity and referral tables');
});

test('PHP kit: reproduces the tier and referral vectors and runs tiers and referrals on its own SQLite file', () => {
  const kit = buildPhpKit();
  try {
    const v = run('php', [join(kit, 'local-test/vectors.php'), join(kit, 'local-test/vectors')]);
    assert.equal(v.status, 0, v.stderr || v.stdout);
    assert.ok(JSON.parse(v.stdout).vectorsChecked >= 300, 'tier and referral vectors are replayed');
    const r = run('php', ['-f', join(kit, 'php-tiers-referrals.php')], { cwd: kit });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const out = JSON.parse(r.stdout);
    assert.equal(out.status, 'PASS');
    for (const p of ['settings:', 'tiers:', 'referrals:', 'nightly job']) assert.ok(out.checks.some((c) => c.startsWith(p)), p);
  } finally { dispose(kit); }
});
