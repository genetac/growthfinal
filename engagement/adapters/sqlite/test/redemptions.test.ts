import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SqliteEngagement } from '../store.ts';
import { migrateLegacyLoyalty } from '../legacy-migration.ts';
import { blueprintFor, checkAccount } from '../../../packages/engagement-core/src/index.ts';

const NOW = '2026-06-01T09:00:00.000Z';
const mins = (m: number) => new Date(Date.parse(NOW) + m * 60_000).toISOString();
const days = (d: number) => mins(d * 1440);
const CONSENT = { at: NOW, version: 'v1' };
const ADULT = { adultConfirmedAt: NOW, now: NOW };

function fresh(mode: 'team' | 'solo' = 'team') {
  const e = new SqliteEngagement(new DatabaseSync(':memory:'), 'alma');
  e.migrate();
  e.addProgram('prog', blueprintFor('restaurant', { mode }).programs[0], NOW);
  e.upsertReward('prog', { key: 'coffee', name: 'Coffee', cost: 50, status: 'active' });
  e.upsertReward('prog', { key: 'dinner', name: 'Dinner for two', cost: 150, status: 'active' });
  return e;
}
const member = (e: SqliteEngagement, id: string, points: number) => {
  const a = e.enrol('prog', { type: 'contact', id }, CONSENT, ADULT);
  e.run(a.id, { type: 'earn', key: `earn:${id}`, amount: points, sourceType: 'orders', sourceId: id }, NOW);
  return a;
};
const ok = (e: SqliteEngagement, id: string) => assert.deepEqual(checkAccount({ ...e.history(id), shortfall: 'block' }), []);

test('a redemption holds the value, issues a code, and the staff use turns it into a spend', () => {
  const e = fresh();
  const a = member(e, 'c1', 120);
  const r = e.redeem({ accountId: a.id, rewardKey: 'coffee', key: 'r1', by: 'c1', now: NOW, codePrefix: 'ALMA' });
  assert.ok(r.ok && r.redemption.state === 'held' && /^ALMA-[2-9A-Z]{4}-[2-9A-Z]{4}$/.test(r.redemption.reference!));
  const h = e.history(a.id);
  assert.deepEqual([h.account.balance, h.account.held], [120, 50]);
  const code = (r as any).redemption.reference as string;
  const used = e.useVoucher(code.toLowerCase(), { by: 'staff1', now: mins(10) });
  assert.ok(used.ok && used.redemption.state === 'fulfilled');
  const after = e.history(a.id);
  assert.deepEqual([after.account.balance, after.account.held, after.account.totals.spent], [70, 0, 50]);
  assert.deepEqual(e.useVoucher(code, { by: 'staff1', now: mins(11) }), { ok: false, refusal: 'already_used' });
  ok(e, a.id);
});

test('the same key returns the same voucher; a different reward under that key is refused', () => {
  const e = fresh();
  const a = member(e, 'c1', 120);
  const one = e.redeem({ accountId: a.id, rewardKey: 'coffee', key: 'r1', by: 'c1', now: NOW });
  const two = e.redeem({ accountId: a.id, rewardKey: 'coffee', key: 'r1', by: 'c1', now: mins(1) });
  assert.ok(one.ok && two.ok && two.replayed && two.redemption.id === one.redemption.id);
  assert.equal(e.history(a.id).account.held, 50);
  assert.deepEqual(e.redeem({ accountId: a.id, rewardKey: 'dinner', key: 'r1', by: 'c1', now: NOW }), { ok: false, refusal: 'key_conflict' });
});

test('the price comes from the catalogue; a lower client price is ignored and flagged', () => {
  const e = fresh();
  const a = member(e, 'c1', 120);
  const r = e.redeem({ accountId: a.id, rewardKey: 'coffee', key: 'r1', by: 'c1', now: NOW, clientPrice: 1 });
  assert.ok(r.ok && r.redemption.cost === 50 && r.clientPriceIgnored);
});

test('two vouchers cannot spend the same value; the second is refused', () => {
  const e = fresh();
  const a = member(e, 'c1', 80);
  assert.equal(e.redeem({ accountId: a.id, rewardKey: 'coffee', key: 'r1', by: 'c1', now: NOW }).ok, true);
  assert.deepEqual(e.redeem({ accountId: a.id, rewardKey: 'coffee', key: 'r2', by: 'c1', now: NOW }), { ok: false, refusal: 'insufficient_value' });
  ok(e, a.id);
});

test('stock and the per-member limit are enforced from the redemption records', () => {
  const e = fresh();
  e.upsertReward('prog', { key: 'mug', name: 'Mug', cost: 10, status: 'active', stock: 1, perMemberLimit: 1 });
  const a = member(e, 'c1', 100), b = member(e, 'c2', 100);
  assert.equal(e.redeem({ accountId: a.id, rewardKey: 'mug', key: 'r1', by: 'c1', now: NOW }).ok, true);
  assert.deepEqual(e.redeem({ accountId: a.id, rewardKey: 'mug', key: 'r2', by: 'c1', now: NOW }), { ok: false, refusal: 'out_of_stock' });
  assert.deepEqual(e.redeem({ accountId: b.id, rewardKey: 'mug', key: 'r3', by: 'c2', now: NOW }), { ok: false, refusal: 'out_of_stock' });
  e.upsertReward('prog', { key: 'mug', name: 'Mug', cost: 10, status: 'active', stock: 5, perMemberLimit: 1 });
  assert.deepEqual(e.redeem({ accountId: a.id, rewardKey: 'mug', key: 'r4', by: 'c1', now: NOW }), { ok: false, refusal: 'member_limit_reached' });
  assert.equal(e.redeem({ accountId: b.id, rewardKey: 'mug', key: 'r5', by: 'c2', now: NOW }).ok, true);
});

test('an unused voucher lapses on its own and the value comes back', () => {
  const e = fresh();
  const a = member(e, 'c1', 100);
  const r = e.redeem({ accountId: a.id, rewardKey: 'coffee', key: 'r1', by: 'c1', now: NOW, voucherMinutes: 60 });
  assert.ok(r.ok);
  assert.equal(e.lapseRedemptions(mins(30)), 0);
  assert.equal(e.lapseRedemptions(mins(61)), 1);
  assert.equal(e.lapseRedemptions(mins(62)), 0, 'repeating changes nothing');
  const h = e.history(a.id);
  assert.deepEqual([h.account.balance, h.account.held], [100, 0]);
  assert.equal(e.redemptionsOf(a.id)[0].state, 'lapsed');
  assert.deepEqual(e.useVoucher((r as any).redemption.reference, { by: 'staff', now: mins(90) }), { ok: false, refusal: 'expired' });
  ok(e, a.id);
});

test('using a voucher after its hold ran out is refused even before the sweep runs', () => {
  const e = fresh();
  const a = member(e, 'c1', 100);
  const r = e.redeem({ accountId: a.id, rewardKey: 'coffee', key: 'r1', by: 'c1', now: NOW, voucherMinutes: 60 });
  assert.deepEqual(e.useVoucher((r as any).redemption.reference, { by: 'staff', now: mins(120) }), { ok: false, refusal: 'expired' });
  assert.equal(e.history(a.id).account.balance, 100);
  ok(e, a.id);
});

test('cancelling gives the value back; a used voucher can be reversed once', () => {
  const e = fresh();
  const a = member(e, 'c1', 100);
  const r1 = e.redeem({ accountId: a.id, rewardKey: 'coffee', key: 'r1', by: 'c1', now: NOW });
  assert.ok(r1.ok);
  assert.equal(e.cancelRedemption(r1.redemption.id, { by: 'staff', now: mins(5) }), true);
  assert.equal(e.cancelRedemption(r1.redemption.id, { by: 'staff', now: mins(6) }), false);
  assert.equal(e.history(a.id).account.held, 0);
  const r2 = e.redeem({ accountId: a.id, rewardKey: 'coffee', key: 'r2', by: 'c1', now: mins(10) });
  assert.ok(r2.ok);
  e.useVoucher(r2.redemption.reference!, { by: 'staff', now: mins(11) });
  assert.equal(e.history(a.id).account.balance, 50);
  assert.equal(e.reverseRedemption(r2.redemption.id, { by: 'manager', now: mins(12) }), true);
  assert.equal(e.reverseRedemption(r2.redemption.id, { by: 'manager', now: mins(13) }), false);
  assert.equal(e.history(a.id).account.balance, 100);
  ok(e, a.id);
});

test('an expensive reward waits for approval; nobody approves their own; approving places the hold', () => {
  const e = fresh('team');
  const a = member(e, 'c1', 200);
  const r = e.redeem({ accountId: a.id, rewardKey: 'dinner', key: 'r1', by: 'c1', now: NOW });
  assert.ok(r.ok && r.redemption.state === 'awaiting_approval' && r.approval);
  assert.equal(e.history(a.id).account.held, 0);
  assert.deepEqual(e.decideRequest(r.approval!.id, { by: 'c1', approve: true, now: NOW }), { ok: false, refusal: 'self_approval' });
  const d = e.decideRequest(r.approval!.id, { by: 'manager', approve: true, now: mins(5), role: 'staff' });
  assert.equal(d.ok, true);
  const after = e.redemptionsOf(a.id)[0];
  assert.ok(after.state === 'held' && after.reference && after.approvedBy === 'manager');
  assert.equal(e.history(a.id).account.held, 150);
  ok(e, a.id);
});

test('a declined expensive redemption is cancelled and holds nothing', () => {
  const e = fresh('team');
  const a = member(e, 'c1', 200);
  const r = e.redeem({ accountId: a.id, rewardKey: 'dinner', key: 'r1', by: 'c1', now: NOW });
  assert.ok(r.ok && r.approval);
  e.decideRequest(r.approval.id, { by: 'manager', approve: false, now: mins(5) });
  assert.equal(e.redemptionsOf(a.id)[0].state, 'cancelled');
  assert.equal(e.history(a.id).account.held, 0);
});

test('solo mode: the owner confirms an expensive redemption straight away', () => {
  const e = fresh('solo');
  const a = member(e, 'c1', 200);
  const r = e.redeem({ accountId: a.id, rewardKey: 'dinner', key: 'r1', by: 'c1', now: NOW });
  assert.ok(r.ok && r.approval);
  assert.equal(r.approval.coolOffUntil, null);
  assert.equal(e.decideRequest(r.approval.id, { by: 'owner', approve: true, now: mins(1), role: 'owner' }).ok, true);
  assert.equal(e.redemptionsOf(a.id)[0].state, 'held');
});

test('catalogue entries that are cash, restricted, luck-based or donations cannot be stored', () => {
  const e = fresh();
  for (const bad of [{ cashValue: true }, { restricted: true }, { luckBased: true }, { fulfilment: 'donation' as const }])
    assert.throws(() => e.upsertReward('prog', { key: 'bad', name: 'Bad', cost: 10, status: 'active', ...bad }), /not allowed|never be rewards|cash/);
  assert.equal(e.rewardByKey('prog', 'bad'), undefined);
  assert.deepEqual(e.redeem({ accountId: member(e, 'c1', 10).id, rewardKey: 'nope', key: 'r', by: 'c1', now: NOW }), { ok: false, refusal: 'unknown_reward' });
});

test('legacy: an unused voucher survives migration and can still be marked used without deducting twice', () => {
  const e = new SqliteEngagement(new DatabaseSync(':memory:'), 'alma');
  e.migrate();
  const [points, stamps] = blueprintFor('restaurant').programs;
  e.addProgram('prog-points', points, NOW);
  e.addProgram('prog-stamps', stamps, NOW);
  const legacy = new DatabaseSync(':memory:');
  legacy.exec(`CREATE TABLE LoyaltyProfile (id TEXT, userId TEXT, points INT, lifetimePoints INT, stamps INT, totalStamps INT);
    CREATE TABLE LoyaltyTransaction (id TEXT, profileId TEXT, type TEXT, points INT, orderId TEXT, note TEXT, createdAt TEXT);
    CREATE TABLE Reward (id TEXT, name TEXT, description TEXT, pointsCost INT, active INT, sortOrder INT, createdAt TEXT);
    CREATE TABLE RewardRedemption (id TEXT, profileId TEXT, rewardId TEXT, pointsSpent INT, code TEXT, status TEXT, usedAt TEXT, createdAt TEXT);
    INSERT INTO LoyaltyProfile VALUES ('p1','u1',40,90,2,5);
    INSERT INTO Reward VALUES ('rw1','Coffee','',50,1,0,'2026-01-01');
    INSERT INTO RewardRedemption VALUES ('x1','p1','rw1',50,'ALMA-AAAA-BBBB','issued',NULL,'2026-05-01'),('x2','p1','rw1',50,'ALMA-CCCC-DDDD','used','2026-05-02','2026-05-01'),('x3','p1','rw1',50,'ALMA-EEEE-FFFF','expired',NULL,'2026-04-01');`);
  const rep = migrateLegacyLoyalty(e, legacy, { pointsProgramId: 'prog-points', stampsProgramId: 'prog-stamps', now: NOW });
  assert.equal(rep.vouchersOutstanding, 1);
  const acct = (e.db.prepare("SELECT id FROM eng_accounts WHERE program_id = 'prog-points'").get() as any).id;
  assert.deepEqual(e.redemptionsOf(acct).map((r) => r.state).sort(), ['fulfilled', 'held', 'lapsed']);
  const used = e.useVoucher('alma-aaaa-bbbb', { by: 'staff', now: days(1) });
  assert.ok(used.ok && used.redemption.state === 'fulfilled');
  assert.equal(e.history(acct).account.balance, 40, 'the points were spent when the voucher was issued');
  assert.deepEqual(e.useVoucher('ALMA-CCCC-DDDD', { by: 'staff', now: days(1) }), { ok: false, refusal: 'already_used' });
  assert.deepEqual(e.useVoucher('ALMA-EEEE-FFFF', { by: 'staff', now: days(1) }), { ok: false, refusal: 'expired' });
  assert.deepEqual(checkAccount({ ...e.history(acct), shortfall: 'block' }), []);
});
