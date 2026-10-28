// SQLite adapter, engine v0.2: approvals, erasure, retention, liability, enrolment rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SqliteEngagement } from '../store.ts';
import { blueprintFor, checkAccount, type ApprovalSettings } from '../../../packages/engagement-core/src/index.ts';

const NOW = '2026-05-01T09:00:00.000Z';
const at = (days: number) => new Date(Date.parse(NOW) + days * 86_400_000).toISOString();
const hours = (h: number) => new Date(Date.parse(NOW) + h * 3_600_000).toISOString();
const CONSENT = { at: NOW, version: 'terms-1' };
const ADULT = { adultConfirmedAt: NOW, now: NOW };

function fresh(mode: ApprovalSettings['mode'] = 'solo') {
  const e = new SqliteEngagement(new DatabaseSync(':memory:'), 'alma');
  e.migrate();
  const [points] = blueprintFor('restaurant', { mode }).programs;
  e.addProgram('prog', { ...points, expiry: { mode: 'after_days', days: 365 } }, NOW);
  return e;
}
const member = (e: SqliteEngagement, id: string, earned = 0) => {
  const a = e.enrol('prog', { type: 'contact', id }, CONSENT, ADULT);
  if (earned) e.run(a.id, { type: 'earn', key: `earn:${id}`, amount: earned, sourceType: 'orders', sourceId: id }, NOW);
  return a;
};
const ok = (e: SqliteEngagement, id: string) => assert.deepEqual(checkAccount({ ...e.history(id), shortfall: 'block' }), []);

test('enrolment needs consent and an adult confirmation; migrated members are exempt', () => {
  const e = fresh();
  assert.throws(() => e.enrol('prog', { type: 'contact', id: 'c1' }, undefined, ADULT), /consent/);
  assert.throws(() => e.enrol('prog', { type: 'contact', id: 'c1' }, CONSENT), /18 or older/);
  assert.equal(e.enrol('prog', { type: 'contact', id: 'c1' }, CONSENT, ADULT).status, 'active');
  const m = e.enrol('prog', { type: 'contact', id: 'old' }, undefined, { migrated: true, now: NOW });
  const row = e.db.prepare('SELECT consent_at, adult_confirmed_at FROM eng_accounts WHERE id = ?').get(m.id) as any;
  assert.deepEqual([row.consent_at, row.adult_confirmed_at], [null, null]);
});

test('team mode: a small adjustment applies at once, a large one waits for a second person', () => {
  const e = fresh('team');
  const a = member(e, 'c1', 100);
  const small = e.requestAdjustment({ accountId: a.id, amount: 15, reason: 'missed visit', by: 'staff1', now: NOW });
  assert.equal(small.decision?.outcome, 'applied');
  assert.equal(small.approval.state, 'approved');
  const big = e.requestAdjustment({ accountId: a.id, amount: 60, reason: 'complaint credit', by: 'staff1', now: NOW });
  assert.equal(big.decision, null);
  assert.equal(e.history(a.id).account.balance, 115);
  assert.deepEqual(e.decideRequest(big.approval.id, { by: 'staff1', approve: true, now: NOW }), { ok: false, refusal: 'self_approval' });
  const done = e.decideRequest(big.approval.id, { by: 'manager1', approve: true, now: NOW, role: 'staff' });
  assert.ok(done.ok && done.decision?.outcome === 'applied');
  assert.equal(e.history(a.id).account.balance, 175);
  // Approving again cannot post twice.
  assert.deepEqual(e.decideRequest(big.approval.id, { by: 'manager2', approve: true, now: NOW }), { ok: false, refusal: 'not_pending' });
  assert.equal(e.history(a.id).account.balance, 175);
  ok(e, a.id);
});

test('solo mode: the owner waits out the cool-off, and the operator digest lists it', () => {
  const e = fresh('solo');
  const a = member(e, 'c1', 100);
  const req = e.requestAdjustment({ accountId: a.id, amount: -50, reason: 'duplicate award', by: 'owner1', now: NOW });
  assert.equal(req.approval.mode, 'solo');
  assert.deepEqual(e.decideRequest(req.approval.id, { by: 'owner1', approve: true, now: hours(2), role: 'owner' }), { ok: false, refusal: 'cool_off' });
  const done = e.decideRequest(req.approval.id, { by: 'owner1', approve: true, now: hours(25), role: 'owner' });
  assert.ok(done.ok && done.decision?.outcome === 'applied');
  assert.equal(e.history(a.id).account.balance, 50);
  assert.deepEqual(e.soloDigest(NOW, at(7)).map((r) => r.id), [req.approval.id]);
  assert.deepEqual(e.soloDigest(at(8), at(15)), []);
  ok(e, a.id);
});

test('the database itself refuses a self-approval outside solo mode, an early solo approval and a cash reward', () => {
  const e = fresh('team');
  const a = member(e, 'c1', 10);
  const insert = (mode: string, subject: string, coolOff: string | null, needs = '[]', decidedAt = NOW) => () => e.db.prepare(
    `INSERT INTO eng_approvals (id, tenant_id, subject, account_id, amount, reason, requested_by, requested_at, state, decided_by, decided_at, lapses_at, mode, cool_off_until, needs)
     VALUES (lower(hex(randomblob(8))), 'alma', ?, ?, 50, 'x', 'u1', ?, 'approved', 'u1', ?, ?, ?, ?, ?)`).run(subject, a.id, NOW, decidedAt, at(14), mode, coolOff, needs);
  assert.throws(insert('team', 'adjustment', null), /CHECK/);
  assert.throws(insert('solo', 'adjustment', hours(24), '[]', hours(2)), /CHECK/);
  assert.throws(insert('solo', 'balance_transfer', hours(24), '[]', hours(30)), /CHECK/);
  assert.doesNotThrow(insert('solo', 'adjustment', hours(24), '[]', hours(30)));
  assert.doesNotThrow(insert('team', 'bulk_import', null, '["owner","operator"]'));
  const reward = (extra: string) => () => e.db.exec(`INSERT INTO eng_rewards (id, tenant_id, program_id, key, name, cost, status, fulfilment, ${extra.split('=')[0]}) VALUES (lower(hex(randomblob(8))), 'alma', 'prog', lower(hex(randomblob(4))), 'r', 10, 'active', 'counter', ${extra.split('=')[1]})`);
  assert.throws(reward('cash_value=1'), /CHECK/);
  assert.throws(reward('restricted=1'), /CHECK/);
  assert.throws(reward('luck_based=1'), /CHECK/);
  assert.throws(() => e.db.exec(`INSERT INTO eng_rewards (id, tenant_id, program_id, key, name, cost, status, fulfilment) VALUES ('d', 'alma', 'prog', 'don', 'Donate', 10, 'active', 'donation')`), /CHECK/);
  assert.doesNotThrow(() => e.db.exec(`INSERT INTO eng_rewards (id, tenant_id, program_id, key, name, cost, status, fulfilment) VALUES ('ok', 'alma', 'prog', 'coffee', 'Coffee', 10, 'active', 'counter')`));
});

test('liability report: outstanding value for the accountant', () => {
  const e = fresh();
  const a = member(e, 'c1', 120), b = member(e, 'c2', 30);
  e.run(a.id, { type: 'hold', key: 'h', amount: 20 }, NOW);
  const rep = e.liabilityReport('prog', hours(1), 2);
  assert.deepEqual([rep.accounts, rep.outstanding, rep.held, rep.estimatedCostMinor], [2, 150, 20, 300]);
  assert.deepEqual(rep.expiry, { within30Days: 0, within90Days: 0, later: 150, never: 0 });
  e.run(b.id, { type: 'status', status: 'closed' }, NOW);
  assert.equal(e.liabilityReport('prog', hours(1)).outstanding, 120);
});

test('erasure: value is written off, the person is unlinked, and the ledger still balances', () => {
  const e = fresh();
  const a = member(e, 'real-customer-42', 90);
  e.run(a.id, { type: 'hold', key: 'h', amount: 30 }, NOW);
  const r = e.erase(a.id, at(1), 'member-request');
  assert.equal(r.forfeited, 90);
  const row = e.db.prepare('SELECT * FROM eng_accounts WHERE id = ?').get(a.id) as any;
  assert.match(row.subject_id, /^erased:/);
  assert.ok(!JSON.stringify(row).includes('real-customer-42'));
  assert.deepEqual([row.status, row.consent_at, row.consent_version, row.adult_confirmed_at, row.balance, row.held], ['closed', null, null, null, 0, 0]);
  assert.ok(row.pseudonymized_at);
  const h = e.history(a.id);
  assert.deepEqual(checkAccount({ ...h, shortfall: 'block' }), []);
  assert.equal(h.entries.length, 2); // the earn and the write-off; nothing deleted
  assert.equal(e.run(a.id, { type: 'earn', key: 'late', amount: 5, sourceType: 'orders', sourceId: 'x' }, at(2)).refusal, 'account_closed');
  assert.deepEqual(e.erase(a.id, at(3), 'member-request'), { forfeited: 0 }, 'repeating an erasure is a no-op');
  const events = e.db.prepare("SELECT type, payload FROM eng_outbox WHERE type = 'engagement.account.pseudonymized.v1'").all() as any[];
  assert.equal(events.length, 1);
  assert.ok(!events[0].payload.includes('real-customer-42'));
  // The same real customer can enrol again as a new member.
  assert.equal(e.enrol('prog', { type: 'contact', id: 'real-customer-42' }, CONSENT, { adultConfirmedAt: at(4), now: at(4) }).status, 'active');
});

test('only a closed account can be pseudonymized', () => {
  const e = fresh();
  const a = member(e, 'c1', 10);
  assert.throws(() => e.pseudonymize(a.id, NOW), /closed/);
  e.run(a.id, { type: 'status', status: 'closed' }, NOW);
  assert.equal(e.pseudonymize(a.id, NOW), true);
  assert.equal(e.pseudonymize(a.id, NOW), false);
});

test('retention sweep: reminder at 18 months (consented, once), closure and unlinking at 24', () => {
  const e = fresh();
  const active = member(e, 'busy', 40);
  const quiet = member(e, 'quiet', 60);
  const silent = e.enrol('prog', { type: 'contact', id: 'no-consent' }, undefined, { migrated: true, now: NOW });
  e.run(silent.id, { type: 'opening', key: 'legacy', amount: 25 }, NOW);
  e.run(active.id, { type: 'earn', key: 'recent', amount: 5, sourceType: 'orders', sourceId: 'r' }, at(600));

  assert.deepEqual(e.retentionSweep(at(300)), { reminded: [], closed: [] });
  const m18 = e.retentionSweep(at(560)); // ≈ 18.4 months after the first activity
  assert.deepEqual(m18.reminded.sort(), [quiet.id].sort());
  assert.deepEqual(e.retentionSweep(at(570)), { reminded: [], closed: [] }, 'reminded only once');

  const m24 = e.retentionSweep(at(740)); // ≈ 24.3 months
  assert.deepEqual(m24.closed.sort(), [quiet.id, silent.id].sort());
  for (const id of [quiet.id, silent.id]) {
    const row = e.db.prepare('SELECT status, balance, subject_id, pseudonymized_at FROM eng_accounts WHERE id = ?').get(id) as any;
    assert.deepEqual([row.status, row.balance], ['closed', 0]);
    assert.match(row.subject_id, /^erased:/);
    ok(e, id);
  }
  const still = e.db.prepare('SELECT status, balance, subject_id FROM eng_accounts WHERE id = ?').get(active.id) as any;
  assert.deepEqual([still.status, still.balance, still.subject_id], ['active', 45, 'busy']);
  assert.deepEqual(e.retentionSweep(at(750)), { reminded: [], closed: [] }, 'repeating the sweep changes nothing');
});
