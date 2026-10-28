import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SqliteEngagement } from '../store.ts';
import { ContactStore } from '../contacts.ts';
import { ReferralStore } from '../referrals.ts';
import { blueprintFor, releaseCheck } from '../../../packages/engagement-core/src/index.ts';

const NOW = '2026-06-01T09:00:00.000Z';
const day = (d: number) => new Date(Date.parse(NOW) + d * 86_400_000).toISOString();
function fresh(releasable = ['same_email', 'same_phone', 'existing_customer'], lapseDays = 30) {
  const engine = new SqliteEngagement(new DatabaseSync(':memory:'), 'alma');
  engine.migrate();
  engine.addProgram('prog', { ...blueprintFor('restaurant', { mode: 'team' }).programs[0], status: 'active', referral: { qualifyingKind: 'purchase', minAmountMinor: 1000, referrerAward: 50, refereeAward: 20, lapseDays, releasable } }, NOW);
  const contacts = new ContactStore(engine);
  const member = (name: string, email: string) => { const r = contacts.ensure({ name, email, phone: null, createdFrom: 'user', now: NOW }); assert.ok('contact' in r); return { c: r.contact, a: contacts.enrol('prog', r.contact.id, { consentVersion: 't', adultConfirmedAt: NOW, now: NOW }) }; };
  return { engine, referrals: new ReferralStore(engine), member, bal: (id: string) => engine.history(id).account.balance };
}

test('referral release: a shared-address referral is released by another person and pays for an order made while it was blocked', () => {
  const { engine, referrals, member, bal } = fresh(undefined, 10);
  const ana = member('Ana', 'jonaitis@x.lt');
  const code = referrals.codeFor(ana.a.id, NOW)!;
  const ben = member('Benas', 'Jonaitis+ben@x.lt');
  const j = referrals.join({ code, refereeContactId: ben.c.id, now: NOW });
  assert.ok(j.ok && j.referral.state === 'blocked' && j.referral.flags.includes('same_email'));
  engine.record(ben.a.id, { id: 'o1', kind: 'purchase', source: 'orders', at: day(2), amountMinor: 2000, eligibleAmountMinor: 2000 }, day(2));
  assert.equal(referrals.onActivity(ben.c.id, { id: 'o1', source: 'orders', kind: 'purchase', eligibleAmountMinor: 2000 }, day(2)).length, 0, 'blocked: nothing paid');
  assert.throws(() => referrals.requestRelease(j.referral.id, { by: 'staff1', reason: '', now: day(3) }), /say why/);
  const rq = referrals.requestRelease(j.referral.id, { by: 'staff1', reason: 'Married couple, one shared mailbox', now: day(3) });
  assert.ok(rq.ok && !rq.replayed);
  const again = referrals.requestRelease(j.referral.id, { by: 'staff2', reason: 'again', now: day(3) });
  assert.ok(again.ok && again.replayed && again.approval.id === rq.approval.id, 'a second request returns the first');
  assert.equal(engine.decideRequest(rq.approval.id, { by: 'staff1', approve: true, now: day(4), role: 'staff' }).ok, false, 'not by the person who asked');
  assert.ok(engine.decideRequest(rq.approval.id, { by: 'owner', approve: true, now: day(12), role: 'owner' }).ok, 'approved on day 12, after the 10-day deadline');
  const r = referrals.get(j.referral.id)!;
  assert.deepEqual([r.state, r.releasedBy, r.flags.includes('released')], ['rewarded', 'owner', true], 'paid for the order made before the deadline, though approved after it');
  assert.deepEqual([bal(ana.a.id), bal(ben.a.id) - 20], [50, 20]);
});

test('referral release: self-referral never; flags outside the policy not; declined stays blocked; unpaid referrals can be cancelled', () => {
  assert.equal(releaseCheck(['self_referral'], { releasable: ['same_email'] }), 'never_releasable');
  assert.equal(releaseCheck(['same_phone'], { releasable: ['same_email'] }), 'not_allowed_by_policy');
  assert.equal(releaseCheck(['same_email', 'existing_customer'], { releasable: ['same_email', 'existing_customer'] }), 'ok');
  const { engine, referrals, member } = fresh(['same_email']);
  const ana = member('Ana', 'ana@x.lt');
  const code = referrals.codeFor(ana.a.id, NOW)!;
  const self = referrals.join({ code, refereeContactId: ana.c.id, now: NOW });
  assert.ok(self.ok);
  assert.deepEqual(referrals.requestRelease(self.referral.id, { by: 's', reason: 'please', now: NOW }), { ok: false, refusal: 'never_releasable' });
  const old = member('Old', 'old@x.lt');
  engine.record(old.a.id, { id: 'before', kind: 'purchase', source: 'orders', at: NOW, amountMinor: 3000, eligibleAmountMinor: 3000 }, NOW);
  const o = referrals.join({ code, refereeContactId: old.c.id, now: day(1) });
  assert.ok(o.ok && o.referral.flags.includes('existing_customer'));
  assert.deepEqual(referrals.requestRelease(o.referral.id, { by: 's', reason: 'please', now: day(1) }), { ok: false, refusal: 'not_allowed_by_policy' });
  const twin = member('Twin', 'ana+t@x.lt');
  const t = referrals.join({ code, refereeContactId: twin.c.id, now: day(1) });
  assert.ok(t.ok);
  const rq = referrals.requestRelease(t.referral.id, { by: 'staff1', reason: 'Sisters', now: day(1) });
  assert.ok(rq.ok);
  engine.decideRequest(rq.approval.id, { by: 'owner', approve: false, now: day(2), role: 'owner' });
  assert.equal(referrals.get(t.referral.id)?.state, 'blocked', 'a declined release leaves it blocked');
  assert.throws(() => referrals.cancel(t.referral.id, { by: 'staff1', reason: '', now: day(3) }), /say why/);
  assert.equal(referrals.cancel(t.referral.id, { by: 'staff1', reason: 'Duplicate entry', now: day(3) }), true);
  assert.equal(referrals.get(t.referral.id)?.state, 'cancelled');
  assert.deepEqual(referrals.requestRelease(t.referral.id, { by: 's', reason: 'x y z', now: day(4) }), { ok: false, refusal: 'not_blocked' });
});

test('referral release: a referrals table from 0.6 is rebuilt with the new columns and its rows kept', () => {
  const { engine, referrals, member } = fresh();
  const ana = member('Ana', 'ana@x.lt');
  const ben = member('Ben', 'ana+b@x.lt');
  const j = referrals.join({ code: referrals.codeFor(ana.a.id, NOW)!, refereeContactId: ben.c.id, now: NOW });
  assert.ok(j.ok);
  const db = engine.db;
  db.exec(`PRAGMA foreign_keys = OFF; ALTER TABLE eng_referrals RENAME TO tmp_ref; DROP INDEX IF EXISTS eng_referrals_code; DROP INDEX IF EXISTS eng_referrals_open;
    CREATE TABLE eng_referrals (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, program_id TEXT NOT NULL REFERENCES eng_programs(id), code TEXT NOT NULL, referrer_account_id TEXT NOT NULL REFERENCES eng_accounts(id), referrer_contact_id TEXT NOT NULL, referee_contact_id TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('joined','qualified','rewarded','blocked','lapsed','reversed')), flags TEXT NOT NULL DEFAULT '[]', issued_at TEXT NOT NULL, lapses_at TEXT, qualified_by TEXT, rewarded_at TEXT, UNIQUE (program_id, referee_contact_id));
    INSERT INTO eng_referrals SELECT id, tenant_id, program_id, code, referrer_account_id, referrer_contact_id, referee_contact_id, state, flags, issued_at, lapses_at, qualified_by, rewarded_at FROM tmp_ref; DROP TABLE tmp_ref; PRAGMA foreign_keys = ON;`);
  new SqliteEngagement(db, 'alma').migrate();
  const row = db.prepare('SELECT * FROM eng_referrals').get() as Record<string, unknown>;
  assert.deepEqual([row.id, row.state, row.release_approval_id], [j.referral.id, 'blocked', null]);
  assert.ok(String((db.prepare("SELECT sql FROM sqlite_master WHERE name = 'eng_referrals'").get() as { sql: string }).sql).includes("'cancelled'"));
});
