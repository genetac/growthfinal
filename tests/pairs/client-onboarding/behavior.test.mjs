import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultOnboarding, planOnboarding, templateText, validateOnboarding, claimsMissingIntegration } from '../../../lib/engagement-onboarding.ts';
import { coverageByKit, fileCoverage } from '../../../lib/engagement-coverage.ts';
import { BUSINESS_TYPES, validateProgram } from '../../../engagement/packages/engagement-core/src/index.ts';

const st = (set, f) => set.entries.find((e) => e.feature === f)?.status;

test('exit gate: two beauty salons earn differently, and neither is told an automatic booking link exists', () => {
  // Salon A takes bookings in Treatwell and wants them to arrive by themselves; tiers on; points per visit.
  const a = defaultOnboarding('beauty', 'lt');
  a.activities = [
    { kind: 'booking', intake: 'automatic', source: 'Treatwell', finalWhen: 'completed', earn: { perEuro: 0, fixed: 10, stamps: 1 }, refunds: 'share' },
    { kind: 'purchase', intake: 'manual', source: 'till', finalWhen: 'paid', earn: { perEuro: 1, fixed: 0, stamps: 0 }, refunds: 'share' },
  ];
  a.modules = { points: true, stamps: true, tiers: true, referrals: true, newsletters: false };
  // Salon B writes appointments in a paper diary, counts them a week later, earns per euro, no referrals, no stamps.
  const b = defaultOnboarding('beauty', 'en');
  b.activities = [
    { kind: 'booking', intake: 'manual', source: 'paper diary', finalWhen: 'days_after', daysAfter: 7, earn: { perEuro: 2, fixed: 0, stamps: 0 }, refunds: 'whole' },
  ];
  b.modules = { points: true, stamps: false, tiers: false, referrals: false, newsletters: true };
  assert.deepEqual([validateOnboarding(a), validateOnboarding(b)], [[], []]);
  const pa = planOnboarding(a), pb = planOnboarding(b);
  // Different programs.
  assert.deepEqual(pa.programs.map((p) => p.key), ['points', 'stamps']);
  assert.deepEqual(pb.programs.map((p) => p.key), ['points']);
  assert.deepEqual(pa.programs[0].rules.map((r) => r.id), ['booking-flat', 'purchase-spend']);
  assert.deepEqual(pb.programs[0].rules.map((r) => [r.id, r.award]), [['booking-spend', { type: 'rate', amount: 200, perMinor: 10000 }]]);
  assert.ok(pa.programs[0].referral && !pb.programs[0].referral);
  assert.deepEqual(pa.programs[0].ladder.tiers.map((t) => [t.name, t.threshold]), [['Sidabrinė klientė', 15000], ['Auksinė klientė', 50000]]);
  assert.deepEqual(pa.programs[0].ladder.benefits, { boost: false, tierRewards: false, thankYou: false }, 'tier benefits start off (D3)');
  assert.equal(pb.programs[0].ladder, null);
  for (const p of [...pa.programs, ...pb.programs]) assert.deepEqual(validateProgram(p), [], p.key);
  // Honest intake: A's bookings are staff-recorded until Treatwell is connected; B's are staff-recorded by choice.
  assert.deepEqual(pa.intake.find((i) => i.kind === 'booking'), { kind: 'booking', how: 'staff_until_connected', source: 'Treatwell' });
  assert.deepEqual(pb.intake, [{ kind: 'booking', how: 'staff', source: 'paper diary' }]);
  assert.ok(!claimsMissingIntegration(pa) && !claimsMissingIntegration(pb));
  assert.ok(pa.providerTasks.some((t) => t.feature === 'activity:booking:automatic' && /Connect Treatwell/.test(t.task)));
  assert.deepEqual(pb.providerTasks.map((t) => t.feature), ['activity:booking:final', 'activity:booking:refunds', 'newsletters']);
  // The kits' coverage still shows automatic bookings as provider work for both, and manual bookings as owner setup.
  for (const plan of [pa, pb]) {
    const c = coverageByKit({ businessType: 'beauty', programs: plan.programs, regulatedConfirmation: null });
    for (const kit of ['node', 'php']) {
      assert.equal(st(c.kits[kit], 'activity:booking:automatic'), 'provider_work', kit);
      assert.equal(st(c.kits[kit], 'activity:booking:manual'), 'owner_setup', kit);
    }
  }
  // The program file carries each salon's own provider tasks.
  const fa = fileCoverage({ businessType: 'beauty', programs: pa.programs, regulatedConfirmation: null, extraTasks: pa.providerTasks });
  assert.ok(fa.providerTasks.some((t) => /Connect Treatwell/.test(t.task)));
  const fb = fileCoverage({ businessType: 'beauty', programs: pb.programs, regulatedConfirmation: null, extraTasks: pb.providerTasks });
  assert.ok(fb.providerTasks.some((t) => /7 days/.test(t.task)) && !fb.providerTasks.some((t) => /Treatwell/.test(t.task)));
});

test('every business type has a valid starting profile and Lithuanian and English text', () => {
  for (const type of BUSINESS_TYPES) {
    for (const locale of ['lt', 'en']) {
      const p = defaultOnboarding(type, locale);
      assert.deepEqual(validateOnboarding(p), [], `${type} ${locale}`);
      const plan = planOnboarding(p);
      assert.ok(!claimsMissingIntegration(plan), type);
      for (const prog of plan.programs) assert.deepEqual(validateProgram(prog), [], `${type} ${prog.key}`);
      const t = templateText(type, locale);
      assert.equal(t.tierNames.length, 2);
      assert.ok(t.member.length > 10 && t.restrictions.length >= 1, type);
    }
    assert.notEqual(templateText(type, 'lt').member, templateText(type, 'en').member, `${type}: two languages`);
  }
  // Decisions carried into the defaults.
  assert.equal(defaultOnboarding('restaurant').modules.referrals, false, 'restaurant referrals off by default (D3)');
  assert.equal(defaultOnboarding('nonprofit').modules.referrals, false);
  assert.equal(defaultOnboarding('retail').modules.referrals, true);
  assert.ok(planOnboarding(defaultOnboarding('health')).programs.every((p) => p.status === 'draft'), 'health stays off until the adviser confirms');
  assert.deepEqual(defaultOnboarding('restaurant').activities.map((a) => [a.kind, a.intake, a.source]), [['purchase', 'automatic', 'kit orders']]);
  assert.ok(defaultOnboarding('fitness').activities.every((a) => a.intake === 'manual'), 'visits and memberships are recorded by staff by default');
  assert.ok(templateText('restaurant', 'lt').restrictions.some((r) => /Alkoholis/.test(r)));
});

test('in Growth OS: saving each salon\'s choices rebuilds its draft, a second operator approves, and the signed file carries that salon\'s provider tasks', async () => {
  const fx = await import('../../helpers/engagement-blueprints-fixture.mjs');
  const { lib, req, reset, setCategory, as, asOwner, adminEmail, intakeId, engine } = fx;
  const run = async (choices) => {
    reset(); setCategory('Beauty salon');
    const d = await lib.createDraft(req(), { intakeId });
    assert.equal(d.businessType, 'beauty');
    assert.equal(d.onboardingRecorded, false, 'a new draft shows the type\'s starting point, not a recorded choice');
    const profile = { ...structuredClone(d.onboarding), ...choices };
    const saved = await lib.saveDraft(req(), { id: d.id, revision: d.revision, onboarding: profile, confirmType: true });
    assert.equal(saved.onboardingRecorded, true);
    assert.deepEqual(saved.errors, []);
    as(adminEmail);
    await lib.approveBlueprint(req(), { id: d.id, revision: saved.revision });
    const out = await lib.exportBlueprint(req(), { id: d.id });
    asOwner();
    assert.deepEqual(engine.validateConfigPayload(out.envelope.payload), []);
    return { saved, payload: out.envelope.payload };
  };
  const a = await run({ activities: [{ kind: 'booking', intake: 'automatic', source: 'Treatwell', finalWhen: 'completed', earn: { perEuro: 0, fixed: 10, stamps: 1 }, refunds: 'share' }], modules: { points: true, stamps: true, tiers: true, referrals: true, newsletters: false } });
  const b = await run({ locale: 'en', activities: [{ kind: 'booking', intake: 'manual', source: 'paper diary', finalWhen: 'days_after', daysAfter: 7, earn: { perEuro: 2, fixed: 0, stamps: 0 }, refunds: 'share' }], modules: { points: true, stamps: false, tiers: false, referrals: false, newsletters: false } });
  assert.deepEqual(a.payload.programs.map((p) => p.key), ['points', 'stamps']);
  assert.deepEqual(b.payload.programs.map((p) => p.key), ['points']);
  assert.ok(a.payload.coverage.providerTasks.some((t) => /Connect Treatwell/.test(t.task)));
  assert.ok(!b.payload.coverage.providerTasks.some((t) => /Treatwell/.test(t.task)) && b.payload.coverage.providerTasks.some((t) => /7 days/.test(t.task)));
  assert.deepEqual(a.saved.onboardingPlan.intake, [{ kind: 'booking', how: 'staff_until_connected', source: 'Treatwell' }]);
  assert.equal(a.payload.programs[0].ladder.tiers[0].name, 'Sidabrinė klientė');
  assert.equal(b.saved.config.programs[0].rewards[0].name, 'Care product sample', 'reward wording follows the chosen language');
  // A choice for another type is refused with a path, and nothing is stored.
  reset(); setCategory('Beauty salon');
  const d = await lib.createDraft(req(), { intakeId });
  await assert.rejects(lib.saveDraft(req(), { id: d.id, revision: d.revision, onboarding: { ...structuredClone(d.onboarding), businessType: 'fitness' } }), (e) => e.status === 422 && e.errors.some((x) => /onboarding\.businessType/.test(x)));
});
