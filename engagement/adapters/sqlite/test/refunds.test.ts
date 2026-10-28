import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SqliteEngagement } from '../store.ts';
import { ContactStore } from '../contacts.ts';
import { TierStore } from '../tiers.ts';
import { awardToTakeBack, blueprintFor, checkAccount, refundedEligible, type Activity } from '../../../packages/engagement-core/src/index.ts';

const NOW = '2026-06-01T09:00:00.000Z';
const at = (m: number) => new Date(Date.parse(NOW) + m * 60_000).toISOString();
function fresh(shortfall: 'block' | 'carry_debt' = 'block') {
  const engine = new SqliteEngagement(new DatabaseSync(':memory:'), 'alma');
  engine.migrate();
  const [points, stamps] = blueprintFor('restaurant').programs;
  engine.addProgram('pts', { ...points, shortfall, ladder: { basis: 'spend_minor', windowDays: null, downgrade: 'immediate', periodMonths: 12, tiers: [{ key: 'silver', name: 'S', rank: 1, threshold: 2000 }] } }, NOW);
  engine.addProgram('stp', stamps, NOW);
  const contacts = new ContactStore(engine);
  const r = contacts.ensure({ name: 'Ana', email: 'ana@x.lt', phone: null, createdFrom: 'user', now: NOW });
  assert.ok('contact' in r);
  const p = contacts.enrol('pts', r.contact.id, { consentVersion: 't', adultConfirmedAt: NOW, now: NOW });
  const s = contacts.enrol('stp', r.contact.id, { consentVersion: 't', adultConfirmedAt: NOW, now: NOW });
  return { engine, p, s, tiers: new TierStore(engine) };
}
// 30.00 € order of which 12.50 € may earn (wine left out): 12 points and 1 stamp.
const order: Activity = { id: 'o1', kind: 'purchase', source: 'orders', at: NOW, amountMinor: 3000, eligibleAmountMinor: 1250 };
const bal = (e: SqliteEngagement, id: string) => e.history(id).account.balance;

test('refunds: the share rule is cumulative, rounds down for the member and is exact on a full refund', () => {
  const i = { totalMinor: 3000, eligibleMinor: 1250, refundedMinor: 1500 };
  assert.equal(refundedEligible(i), 625);
  assert.equal(awardToTakeBack(12, 0, i), 6);
  assert.equal(awardToTakeBack(1, 0, i), 0, 'a stamp stays until the whole order is refunded');
  assert.equal(awardToTakeBack(12, 6, { ...i, refundedMinor: 3000 }), 6);
  assert.equal(awardToTakeBack(12, 12, { ...i, refundedMinor: 9999 }), 0);
});

test('refunds: two partial refunds and the rest end exactly where one full refund does; replays change nothing', () => {
  const { engine, p, s, tiers } = fresh();
  for (const a of [p, s]) engine.record(a.id, order, NOW);
  assert.deepEqual([bal(engine, p.id), bal(engine, s.id)], [12, 1]);
  assert.equal(tiers.evaluate(p.id, at(1))?.tier, null, '12.50 € eligible is below 20 €');
  const r1 = engine.refundSource({ sourceType: 'orders', sourceId: 'o1', refundKey: 'R-1', amountMinor: 1000, by: 'staff', now: at(2) });
  assert.deepEqual([r1.refundedEligibleMinor, r1.tookBack, r1.full], [416, 3, false]);
  assert.equal(engine.refundSource({ sourceType: 'orders', sourceId: 'o1', refundKey: 'R-1', amountMinor: 1000, by: 'staff', now: at(3) }).replay, true);
  assert.equal(bal(engine, p.id), 9);
  engine.refundSource({ sourceType: 'orders', sourceId: 'o1', refundKey: 'R-2', amountMinor: 1000, by: 'staff', now: at(4) });
  assert.equal(bal(engine, p.id), 12 - 7, '20 € of 30 € refunded: 833 of 1250 eligible cents, 7 of 12 points');
  assert.equal(bal(engine, s.id), 1, 'the stamp stays on a partial refund');
  const last = engine.refundSource({ sourceType: 'orders', sourceId: 'o1', refundKey: 'R-3', amountMinor: 5000, by: 'staff', now: at(5) });
  assert.deepEqual([last.full, last.refundedMinor, bal(engine, p.id), bal(engine, s.id)], [true, 3000, 0, 0]);
  for (const a of [p, s]) assert.deepEqual(checkAccount({ ...engine.history(a.id), shortfall: 'block' }), []);
  const why = engine.explainSource('orders', 'o1');
  assert.equal(why.refunds.length, 3);
  assert.ok(why.entries.some((e) => e.kind === 'reverse' && /refund R-2/.test(e.note ?? '')));
  assert.equal(why.activities.find((a) => a.program === 'points')?.reversedAt, at(5));
  assert.throws(() => engine.db.exec('DELETE FROM eng_refunds'), /append-only/);
});

test('refunds: after the points were spent, block raises the gap once; carry_debt keeps it as debt', () => {
  for (const shortfall of ['block', 'carry_debt'] as const) {
    const { engine, p } = fresh(shortfall);
    engine.record(p.id, order, NOW);
    const h0 = engine.run(p.id, { type: 'hold', key: 'v', amount: 10 }, at(1));
    engine.run(p.id, { type: 'capture', holdId: h0.holds[0].id, key: 'spent' }, at(1));
    engine.refundSource({ sourceType: 'orders', sourceId: 'o1', refundKey: 'R-1', amountMinor: 3000, by: 'staff', now: at(2) });
    const h = engine.history(p.id).account;
    if (shortfall === 'block') {
      assert.deepEqual([h.balance, h.debt], [0, 0]);
      assert.equal(engine.openAttention().filter((a) => a.kind === 'unrecovered_refund').length, 1);
      engine.refundSource({ sourceType: 'orders', sourceId: 'o1', refundKey: 'R-2', amountMinor: 100, by: 'staff', now: at(3) });
      assert.equal(engine.openAttention().filter((a) => a.kind === 'unrecovered_refund').length, 1, 'the gap is not raised twice');
    } else assert.deepEqual([h.balance, h.debt], [-10, 10], 'carry_debt: the missing 10 are owed and repaid by later earning');
  }
});

test('refunds: refunded spend no longer counts for tiers; invalid input is refused', () => {
  const { engine, p, tiers } = fresh();
  engine.record(p.id, { ...order, id: 'big', amountMinor: 4000, eligibleAmountMinor: 4000 }, NOW);
  assert.equal(tiers.evaluate(p.id, at(1))?.tier?.key, 'silver');
  engine.refundSource({ sourceType: 'orders', sourceId: 'big', refundKey: 'R', amountMinor: 2500, by: 'staff', now: at(2) });
  assert.equal(tiers.evaluate(p.id, at(3))?.tier, null, '15 € left counts, below 20 €');
  assert.throws(() => engine.refundSource({ sourceType: 'orders', sourceId: 'big', refundKey: 'X', amountMinor: 0, by: 's', now: at(4) }), /above 0/);
  assert.throws(() => engine.refundSource({ sourceType: 'orders', sourceId: 'big', refundKey: ' ', amountMinor: 5, by: 's', now: at(4) }), /reference/);
});
