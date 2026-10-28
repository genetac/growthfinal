import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SqliteEngagement } from '../store.ts';
import { ContactStore } from '../contacts.ts';
import { TierStore } from '../tiers.ts';
import { blueprintFor, simulateActivity, type Activity, type Ladder } from '../../../packages/engagement-core/src/index.ts';

const NOW = '2026-06-01T09:00:00.000Z';
const at = (m: number) => new Date(Date.parse(NOW) + m * 60_000).toISOString();
const ladder: Ladder = { basis: 'spend_minor', windowDays: null, downgrade: 'immediate', periodMonths: 12, benefits: { boost: true, tierRewards: false, thankYou: false }, tiers: [
  { key: 'silver', name: 'Silver', rank: 1, threshold: 5000, boostPct: 10 }, { key: 'gold', name: 'Gold', rank: 2, threshold: 20000, boostPct: 25 }] };

test('simulator: what it says an order earns is what the store then books, with and without a tier boost', () => {
  const engine = new SqliteEngagement(new DatabaseSync(':memory:'), 'alma');
  engine.migrate();
  const bp = blueprintFor('restaurant', { mode: 'team' }).programs;
  const points = { ...bp[0], ladder };
  engine.addProgram('pts', points, NOW);
  engine.addProgram('st', bp[1], NOW);
  const contacts = new ContactStore(engine);
  const r = contacts.ensure({ name: 'Ana', email: 'ana@x.lt', phone: null, createdFrom: 'user', now: NOW });
  assert.ok('contact' in r);
  const pa = contacts.enrol('pts', r.contact.id, { consentVersion: 't', adultConfirmedAt: NOW, now: NOW });
  const sa = contacts.enrol('st', r.contact.id, { consentVersion: 't', adultConfirmedAt: NOW, now: NOW });
  const tiers = new TierStore(engine);
  const cases: [string, number, number][] = [['o1', 6000, 4500], ['o2', 3999, 3999], ['o3', 30000, 0], ['o4', 21000, 21000]];
  let m = 1;
  for (const [id, total, eligible] of cases) {
    const tier = tiers.evaluate(pa.id, at(m))?.tier?.key ?? null;
    const a: Activity = { id, kind: 'purchase', source: 'orders', at: at(m), amountMinor: total, eligibleAmountMinor: eligible };
    const sim = simulateActivity({ points: { rules: points.rules, ladder }, stamps: { rules: bp[1].rules }, activity: a, tier });
    const before = [engine.history(pa.id).account.balance, engine.history(sa.id).account.balance];
    engine.record(pa.id, a, at(m)); engine.record(sa.id, a, at(m)); tiers.boost(pa.id, a, at(m));
    const after = [engine.history(pa.id).account.balance, engine.history(sa.id).account.balance];
    assert.deepEqual([after[0] - before[0], after[1] - before[1]], [sim.points!.total, sim.stamps!.total], `${id} at tier ${tier}`);
    if (eligible === 0) assert.ok(sim.notes.includes('nothing_eligible'));
    m += 1;
  }
  assert.equal(tiers.evaluate(pa.id, at(m))?.tier?.key, 'gold', 'the cases walked up the ladder, so the boost was exercised');
});

test('simulator: unknown tiers, switched-off boosts and kinds without a rule are explained, not guessed', () => {
  const pts = blueprintFor('restaurant').programs[0];
  const a: Activity = { id: 'x', kind: 'visit', source: 'sim', at: NOW };
  assert.deepEqual(simulateActivity({ points: { rules: pts.rules, ladder }, stamps: null, activity: a, tier: 'platinum' }).notes, ['no_rule_for_kind', 'tier_unknown']);
  const off = { ...ladder, benefits: { boost: false, tierRewards: false, thankYou: false } };
  const buy: Activity = { id: 'y', kind: 'purchase', source: 'sim', at: NOW, amountMinor: 1000, eligibleAmountMinor: 1000 };
  const s = simulateActivity({ points: { rules: pts.rules, ladder: off }, stamps: null, activity: buy, tier: 'gold' });
  assert.deepEqual([s.points!.base, s.points!.boost, s.notes], [10, 0, ['boost_off']]);
});
