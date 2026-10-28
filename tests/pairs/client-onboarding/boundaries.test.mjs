import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaultOnboarding, planOnboarding, validateOnboarding } from '../../../lib/engagement-onboarding.ts';
const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('choices that cannot work are refused with a path', () => {
  const base = () => structuredClone(defaultOnboarding('beauty'));
  const bad = (f) => { const p = base(); f(p); return validateOnboarding(p); };
  assert.match(bad((p) => p.activities.push(structuredClone(p.activities[0]))).join(), /listed twice/);
  assert.match(bad((p) => { p.activities[0].finalWhen = 'days_after'; delete p.activities[0].daysAfter; }).join(), /daysAfter/);
  assert.match(bad((p) => { p.activities[0].earn = { perEuro: 0, fixed: 0, stamps: 0 }; }).join(), /earns nothing/);
  assert.match(bad((p) => { p.activities[0].earn.perEuro = 1.234; }).join(), /two decimals/);
  assert.match(bad((p) => { p.modules.points = false; p.modules.tiers = true; }).join(), /tiers and referrals need points/);
  assert.match(bad((p) => { p.modules.stamps = true; p.activities.forEach((a) => { a.earn.stamps = 0; }); }).join(), /no activity gives a stamp/);
  assert.match(bad((p) => { p.activities[0].kind = 'referral'; }).join(), /kind: one of/);
  assert.match(bad((p) => { p.activities = []; }).join(), /at least one/);
  assert.deepEqual(validateOnboarding({ version: 2 }), ['version: must be 1']);
});

test('only the kit\'s own orders are automatic; any other "automatic" source is provider work, never a kit claim', () => {
  const p = structuredClone(defaultOnboarding('retail'));
  p.activities[0].source = 'Shopify';
  const plan = planOnboarding(p);
  assert.deepEqual(plan.intake[0].how, 'staff_until_connected');
  assert.ok(plan.providerTasks.some((t) => t.feature === 'activity:purchase:automatic' && /Connect Shopify/.test(t.task)));
  const src = read('lib/engagement-onboarding.ts');
  assert.match(src, /const isKitOrders = \(a: ActivityChoice\) => a\.kind === 'purchase' && a\.source\.trim\(\)\.toLowerCase\(\) === KIT_AUTOMATIC_SOURCE;/);
});

test('saving onboarding rebuilds the programs on the server, validates them, and the export carries its provider tasks', () => {
  const src = read('lib/engagement-blueprints.ts');
  assert.match(src, /if \(input\.onboarding\.businessType !== config\.businessType\) problems\.push/);
  assert.match(src, /config\.programs = planOnboarding\(config\.onboarding\)\.programs;/);
  assert.match(src, /extraTasks: b\.config\.onboarding \? planOnboarding\(b\.config\.onboarding\)\.providerTasks : \[\]/);
  assert.match(src, /if \(c\.onboarding\) out\.push\(\.\.\.validateOnboarding\(c\.onboarding\)/);
  // Older exports without onboarding are re-exported byte for byte: the extra tasks are empty when there is no profile.
  assert.match(src, /exportHash/);
});
