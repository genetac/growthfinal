import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SqliteEngagement } from '../store.ts';
import { ContactStore } from '../contacts.ts';
import { TierStore } from '../tiers.ts';
import { blueprintFor, checkAccount, type Activity, type Ladder, type TierBenefits } from '../../../packages/engagement-core/src/index.ts';

const NOW = '2026-06-01T09:00:00.000Z';
const at = (m: number) => new Date(Date.parse(NOW) + m * 60_000).toISOString();
const ladder = (benefits: TierBenefits, downgrade: Ladder['downgrade'] = 'immediate'): Ladder => ({ basis: 'spend_minor', windowDays: null, downgrade, periodMonths: 12, benefits, tiers: [
  { key: 'silver', name: 'Silver', rank: 1, threshold: 5000, boostPct: 10, thankYou: 20 }, { key: 'gold', name: 'Gold', rank: 2, threshold: 20000, boostPct: 25, thankYou: 100 }] });
function fresh(benefits: TierBenefits, downgrade: Ladder['downgrade'] = 'immediate') {
  const engine = new SqliteEngagement(new DatabaseSync(':memory:'), 'alma');
  engine.migrate();
  const points = { ...blueprintFor('restaurant', { mode: 'team' }).programs[0], ladder: ladder(benefits, downgrade) };
  engine.addProgram('pts', points, NOW);
  const contacts = new ContactStore(engine);
  const r = contacts.ensure({ name: 'Ana', email: 'ana@x.lt', phone: null, createdFrom: 'user', now: NOW });
  assert.ok('contact' in r);
  const acct = contacts.enrol('pts', r.contact.id, { consentVersion: 't', adultConfirmedAt: NOW, now: NOW });
  const tiers = new TierStore(engine);
  const buy = (id: string, euros: number, m: number) => {
    const a: Activity = { id, kind: 'purchase', source: 'orders', at: at(m), amountMinor: euros * 100, eligibleAmountMinor: euros * 100 };
    engine.record(acct.id, a, at(m));
    tiers.boost(acct.id, a, at(m));
    return tiers.evaluate(acct.id, at(m));
  };
  return { engine, tiers, acct, buy, bal: () => engine.history(acct.id).account.balance };
}
const ALL: TierBenefits = { boost: true, tierRewards: true, thankYou: true };

test('tier benefits: the boost uses the tier held when the activity is recorded; a refund takes back its share', () => {
  const { engine, acct, buy, bal } = fresh({ ...ALL, thankYou: false });
  buy('o1', 60, 1);
  assert.equal(bal(), 60, 'reaching Silver with this order: no boost on it');
  buy('o2', 40, 2);
  assert.equal(bal(), 60 + 40 + 4, 'Silver +10%');
  engine.refundSource({ sourceType: 'orders', sourceId: 'o2', refundKey: 'R', amountMinor: 2000, by: 's', now: at(3) });
  assert.equal(bal(), 60 + 20 + 2, 'half refunded: half of the order points and half of the boost back');
  assert.deepEqual(checkAccount({ ...engine.history(acct.id), shortfall: 'block' }), []);
});

test('tier benefits: a thank-you is paid once per tier, for every tier passed, and taken back if a refund loses the tier at once', () => {
  const { engine, tiers, acct, buy, bal } = fresh({ ...ALL, boost: false });
  buy('big', 250, 1);
  assert.equal(bal(), 250 + 20 + 100, 'Silver and Gold reached in one order');
  engine.refundSource({ sourceType: 'orders', sourceId: 'big', refundKey: 'R', amountMinor: 25000, by: 's', now: at(2) });
  assert.equal(tiers.evaluate(acct.id, at(3))?.tier, null);
  assert.equal(bal(), 0, 'order points and both thank-yous went back');
  buy('again', 250, 4);
  assert.equal(bal(), 250, 'reaching the tiers again does not pay the thank-yous twice');
  assert.deepEqual(checkAccount({ ...engine.history(acct.id), shortfall: 'block' }), []);
});

test('tier benefits: with period_end downgrades the thank-you stays; reaching the tier again does not pay twice', () => {
  const { engine, tiers, acct, buy, bal } = fresh({ ...ALL, boost: false }, 'period_end');
  buy('o1', 60, 1);
  assert.equal(bal(), 60 + 20);
  engine.refundSource({ sourceType: 'orders', sourceId: 'o1', refundKey: 'R', amountMinor: 6000, by: 's', now: at(2) });
  tiers.evaluate(acct.id, at(3));
  assert.equal(bal(), 20, 'the order points went back; the tier (and its thank-you) stay until the period ends');
  buy('o2', 70, 4);
  assert.equal(bal(), 20 + 70, 'Silver again: no second thank-you');
});

test('tier benefits: tier-only rewards are refused below the tier, on the server; switches are independent', () => {
  const { engine, buy } = fresh({ boost: false, tierRewards: true, thankYou: false });
  engine.upsertReward('pts', { key: 'gold-dinner', name: 'Chef table', cost: 10, status: 'active', minTier: 'gold' });
  const acct = (engine.db.prepare('SELECT id FROM eng_accounts').get() as { id: string }).id;
  buy('o1', 60, 1);
  const r1 = engine.redeem({ accountId: acct, rewardKey: 'gold-dinner', key: 'k1', by: 'm', now: at(2) });
  assert.deepEqual(r1, { ok: false, refusal: 'tier_required' });
  buy('o2', 200, 3);
  assert.equal(engine.redeem({ accountId: acct, rewardKey: 'gold-dinner', key: 'k2', by: 'm', now: at(4) }).ok, true);
  const plain = fresh({ boost: false, tierRewards: false, thankYou: false });
  plain.buy('o1', 60, 1); plain.buy('o2', 40, 2);
  assert.equal(plain.bal(), 100, 'no boost and no thank-you when those switches are off');
});

test('tier override: approved by someone else, raises (never lowers) the tier until the end date, then ends', () => {
  const { engine, tiers, acct, buy } = fresh({ boost: true, tierRewards: false, thankYou: true });
  buy('o1', 60, 1);
  assert.throws(() => tiers.requestOverride({ accountId: acct.id, tier: 'gold', until: at(-10), reason: 'VIP guest', by: 'staff1', now: at(2) }), /12 months/);
  const { override, approval } = tiers.requestOverride({ accountId: acct.id, tier: 'gold', until: at(60 * 24 * 30), reason: 'Event host', by: 'staff1', now: at(2) });
  assert.equal(override.state, 'pending');
  assert.equal(tiers.evaluate(acct.id, at(3))?.tier?.key, 'silver', 'nothing changes before approval');
  assert.equal(engine.decideRequest(approval.id, { by: 'staff1', approve: true, now: at(3), role: 'staff' }).ok, false);
  assert.ok(engine.decideRequest(approval.id, { by: 'owner', approve: true, now: at(4), role: 'owner' }).ok);
  const v = tiers.evaluate(acct.id, at(5))!;
  assert.deepEqual([v.tier?.key, v.earned?.key, v.override?.tier.key], ['gold', 'silver', 'gold']);
  const before = engine.history(acct.id).account.balance;
  buy('o2', 10, 6);
  assert.equal(engine.history(acct.id).account.balance - before, 10 + 2, 'the boost follows the override tier (Gold +25%)');
  assert.equal(engine.history(acct.id).entries.filter((e) => e.key.startsWith('thanks:') && e.key.endsWith(':gold')).length, 0, 'no thank-you for a tier that was not earned');
  const low = tiers.requestOverride({ accountId: acct.id, tier: 'silver', until: at(60 * 24), reason: 'test lower', by: 'staff1', now: at(7) });
  engine.decideRequest(low.approval.id, { by: 'owner', approve: true, now: at(8), role: 'owner' });
  tiers.evaluateAll(at(60 * 24 * 31));
  assert.equal(tiers.evaluate(acct.id, at(60 * 24 * 31))?.tier?.key, 'silver', 'after the end date only the earned tier counts');
  assert.ok(tiers.overrides().some((o) => o.state === 'ended'));
});
