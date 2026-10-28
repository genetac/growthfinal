import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COVERAGE_VERSION, FEATURES, blueprintFor, coverageFor, coverageMatrix, offered, statusOf, validateConfigPayload, type EngagementConfigPayload } from '../src/index.ts';

const NODE = ['orders', 'member_page_tiers', 'member_page_referrals', 'member_page_newsletter'];

test('coverage: every type and sector has an entry for every feature, in one fixed order', () => {
  const m = coverageMatrix();
  assert.equal(Object.keys(m).length, 15);
  for (const entries of Object.values(m)) assert.deepEqual(entries.map((e) => e.feature), FEATURES);
});

test('coverage: anything unknown is provider work, never available', () => {
  for (const c of [coverageFor({ businessType: 'spaceship' }), coverageFor({ businessType: 'restaurant', capabilities: NODE, fileCoverageVersion: COVERAGE_VERSION + 1 })]) {
    assert.ok(c.entries.every((e) => e.status === 'provider_work' && e.providerTask));
    assert.equal(offered(c, 'points'), false);
  }
  assert.equal(statusOf(coverageFor({ businessType: 'restaurant' }), 'teleport'), 'provider_work');
});

test('coverage: restaurant orders earn; other types need staff recording or a connection; automatic connections are provider work', () => {
  const r = coverageFor({ businessType: 'restaurant', capabilities: NODE });
  assert.deepEqual(['points', 'activity:purchase:automatic', 'member_page'].map((f) => statusOf(r, f)), ['owner_setup', 'owner_setup', 'owner_setup']);
  const php = coverageFor({ businessType: 'restaurant', capabilities: ['orders'] });
  assert.equal(statusOf(php, 'member_page'), 'provider_work');
  const fit = coverageFor({ businessType: 'fitness', capabilities: NODE });
  assert.equal(statusOf(fit, 'points'), 'provider_work', 'nothing recordable yet');
  const fitManual = coverageFor({ businessType: 'fitness', capabilities: [...NODE, 'manual_activity'] });
  assert.equal(statusOf(fitManual, 'points'), 'owner_setup');
  assert.equal(statusOf(fitManual, 'activity:visit:automatic'), 'provider_work');
  assert.equal(fitManual.entries.find((e) => e.feature === 'activity:visit:manual')?.inTemplate, true);
});

test('coverage: health is off until an adviser confirms; no-blueprint sectors are not offered; general is quoted', () => {
  const h = coverageFor({ businessType: 'health', capabilities: [...NODE, 'manual_activity'] });
  assert.equal(statusOf(h, 'referrals'), 'not_offered');
  assert.equal(statusOf(h, 'customers'), 'ready');
  const hc = coverageFor({ businessType: 'health', capabilities: [...NODE, 'manual_activity'], regulatedConfirmation: { confirmedBy: 'Dr A', role: 'adviser', at: '2026-10-01T00:00:00Z', scope: 'points' } });
  assert.equal(statusOf(hc, 'referrals'), 'owner_setup');
  assert.ok(coverageFor({ businessType: 'gambling' }).entries.filter((e) => e.feature !== 'customers').every((e) => e.status === 'not_offered'));
  assert.equal(coverageFor({ businessType: 'general', capabilities: NODE }).entries.find((e) => e.feature === 'points')?.price, 'custom quote');
});

test('coverage: newsletters are ready only after a real test send; rules the kit cannot record become provider tasks', () => {
  assert.equal(statusOf(coverageFor({ businessType: 'retail', capabilities: NODE }), 'newsletters'), 'owner_setup');
  assert.equal(statusOf(coverageFor({ businessType: 'retail', capabilities: NODE, newsletterVerified: true }), 'newsletters'), 'ready');
  const b = coverageFor({ businessType: 'beauty', capabilities: NODE, programs: blueprintFor('beauty').programs, providerTasks: [{ feature: 'activity:booking', task: 'Connect Treatwell', price: 'custom quote' }] });
  assert.ok(b.providerTasks.some((t) => /booking-flat/.test(t.task)));
  assert.ok(b.providerTasks.some((t) => t.task === 'Connect Treatwell'));
});

test('coverage: program files may carry the map version and provider tasks; older files without them stay valid', () => {
  const base = { schema: 1, kind: 'engagement-config', issuedAt: '2026-10-28T00:00:00Z', source: { intakeId: 'i', blueprintId: 'b', version: 1 }, businessType: 'restaurant', programs: blueprintFor('restaurant').programs, segments: blueprintFor('restaurant').segments, restrictedKeywords: [], regulatedConfirmation: null } as EngagementConfigPayload;
  assert.deepEqual(validateConfigPayload(base), []);
  assert.deepEqual(validateConfigPayload({ ...base, coverage: { version: 1, providerTasks: [{ feature: 'activity:booking', task: 'Connect X', price: null }] } }), []);
  assert.ok(validateConfigPayload({ ...base, coverage: { version: 0, providerTasks: [{ feature: '', task: 'x', price: 3 as never }] } }).length >= 2);
});
