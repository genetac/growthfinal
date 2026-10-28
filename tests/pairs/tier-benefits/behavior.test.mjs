import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { assertAll, engineVectorsCurrent } from '../../helpers/engine.mjs';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';

test('engine: boost by the tier held at the time, thank-you once per tier, tier-only rewards on the server, overrides with approval', () => {
  assertAll(assert, '^tier (benefits|override):', 5);
  assert.ok(engineVectorsCurrent().ok, 'effective tier, boost, thank-you and tier-only reward rules are in the golden vectors');
});

test('PHP kit: the three benefits, a tier-only reward and an approved override work on its own SQLite file', () => {
  const kit = buildPhpKit();
  try {
    const v = run('php', [join(kit, 'local-test/vectors.php'), join(kit, 'local-test/vectors')]);
    assert.equal(v.status, 0, v.stderr || v.stdout);
    assert.ok(JSON.parse(v.stdout).vectorsChecked >= 650);
    const r = run('php', ['-f', join(kit, 'php-tier-benefits.php')], { cwd: kit });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    for (const p of ['settings:', 'boost and thank-you:', 'tier-only rewards:', 'override:', 'refunds take the boost back']) assert.ok(JSON.parse(r.stdout).checks.some((c) => c.startsWith(p)), p);
  } finally { dispose(kit); }
});
