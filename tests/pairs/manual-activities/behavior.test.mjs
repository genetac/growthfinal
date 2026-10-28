import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { assertAll, engineVectorsCurrent, schemaModuleCurrent } from '../../helpers/engine.mjs';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';
import { coverageByKit } from '../../../lib/engagement-coverage.ts';

test('engine: staff-recorded activities earn through the program rules, once per reference, with approval above the free limit', () => {
  assertAll(assert, '^manual:', 4);
  assert.ok(engineVectorsCurrent().ok, 'the approval rules for manual activities are in the golden vectors');
  assert.ok(schemaModuleCurrent().ok);
});

test('PHP kit: a restaurant till sale and a fitness club pilot (visits, membership payment with approval, correction)', () => {
  const kit = buildPhpKit();
  try {
    const r = run('php', ['-f', join(kit, 'php-manual.php')], { cwd: kit });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const out = JSON.parse(r.stdout);
    for (const p of ['restaurant:', 'fitness:']) assert.ok(out.checks.some((c) => c.startsWith(p)), p);
  } finally { dispose(kit); }
});

test('Growth OS: every business type can now start with staff recording in both kits; automatic connections stay provider work', () => {
  for (const type of ['fitness', 'beauty', 'services', 'trades', 'accommodation', 'education', 'events', 'retail']) {
    const c = coverageByKit({ businessType: type, programs: [], regulatedConfirmation: null });
    for (const kit of ['node', 'php']) {
      const st = (f) => c.kits[kit].entries.find((e) => e.feature === f).status;
      assert.equal(st('points'), 'owner_setup', `${type} ${kit}`);
      assert.equal(st('activity:visit:automatic'), 'provider_work');
    }
  }
});
