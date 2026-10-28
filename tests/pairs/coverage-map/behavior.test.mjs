import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { assertAll, engineVectorsCurrent } from '../../helpers/engine.mjs';
import { buildPhpKit, run, dispose } from '../../helpers/php-kit.mjs';
import { coverageByKit, fileCoverage, kitCapabilitiesOf } from '../../../lib/engagement-coverage.ts';
import { blueprintFor } from '../../../engagement/packages/engagement-core/src/index.ts';

test('engine: one coverage map for every business type; unknown is provider work; health, sectors and newsletters follow the decisions', () => {
  assertAll(assert, '^coverage:', 6);
  assert.ok(engineVectorsCurrent().ok, 'the golden vectors include the coverage cases');
});

test('PHP kit: reproduces every coverage case and applies D7 and the health gate on its own SQLite file', () => {
  const kit = buildPhpKit();
  try {
    const v = run('php', [join(kit, 'local-test/vectors.php'), join(kit, 'local-test/vectors')]);
    assert.equal(v.status, 0, v.stderr || v.stdout);
    assert.ok(JSON.parse(v.stdout).vectorsChecked >= 350);
    const r = run('php', ['-f', join(kit, 'php-coverage.php')], { cwd: kit });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    assert.equal(JSON.parse(r.stdout).checks.length, 5);
  } finally { dispose(kit); }
});

test('Growth OS shows the same map per kit and writes only provider tasks every kit shares into the program file', () => {
  assert.ok(kitCapabilitiesOf('php').includes('orders') && kitCapabilitiesOf('php').includes('member_page_tiers'), 'the PHP kit records orders and serves the member page rebuilt from the Node source');
  const beauty = blueprintFor('beauty');
  const c = coverageByKit({ businessType: 'beauty', programs: beauty.programs, regulatedConfirmation: null });
  const st = (set, f) => set.entries.find((e) => e.feature === f).status;
  assert.equal(st(c.kits.node, 'member_page'), 'owner_setup');
  assert.equal(st(c.kits.php, 'member_page'), 'owner_setup', 'both kits now offer the same member page');
  const file = fileCoverage({ businessType: 'beauty', programs: beauty.programs, regulatedConfirmation: null, extraTasks: [{ feature: 'activity:booking', task: 'Connect Treatwell', price: 'custom quote' }] });
  assert.equal(file.version, 1);
  assert.ok(file.providerTasks.some((t) => t.task === 'Connect Treatwell'));
  assert.ok(!file.providerTasks.some((t) => /member page/i.test(t.task)), 'no kit needs provider work for the member page any more');
});
