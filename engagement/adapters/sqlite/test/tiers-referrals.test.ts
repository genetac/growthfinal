import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SqliteEngagement } from '../store.ts';
import { ContactStore } from '../contacts.ts';
import { TierStore } from '../tiers.ts';
import { ReferralStore } from '../referrals.ts';
import { blueprintFor, currentPeriodEnd, type Activity, type Ladder, type ProgramConfig } from '../../../packages/engagement-core/src/index.ts';
import { SCHEMA_SQL } from '../schema-sql.ts';

const NOW = '2026-06-01T09:00:00.000Z';
const day = (d: number) => new Date(Date.parse(NOW) + d * 86_400_000).toISOString();
const ladder: Ladder = { basis: 'spend_minor', windowDays: 365, downgrade: 'period_end', periodMonths: 3, tiers: [
  { key: 'silver', name: 'Sidabrinis', rank: 1, threshold: 10_000 }, { key: 'gold', name: 'Auksinis', rank: 2, threshold: 30_000 }] };

function fresh(cfgPatch: Partial<ProgramConfig> = {}) {
  const engine = new SqliteEngagement(new DatabaseSync(':memory:'), 'alma');
  engine.migrate();
  const cfg = { ...blueprintFor('restaurant').programs[0], status: 'active' as const, ladder, referral: { qualifyingKind: 'purchase' as const, minAmountMinor: 1000, referrerAward: 50, refereeAward: 20, lapseDays: 30 }, ...cfgPatch };
  engine.addProgram('prog', cfg, NOW);
  const contacts = new ContactStore(engine);
  return { engine, contacts, tiers: new TierStore(engine), referrals: new ReferralStore(engine) };
}
function member(c: ContactStore, name: string, email: string, phone: string | null = null, at = NOW) {
  const r = c.ensure({ name, email, phone, createdFrom: 'user', now: at });
  assert.ok('contact' in r);
  const a = c.enrol('prog', r.contact.id, { consentVersion: 't1', adultConfirmedAt: at, now: at });
  return { contact: r.contact, account: a };
}
const order = (id: string, minor: number, at: string): Activity => ({ id, kind: 'purchase', source: 'orders', at, amountMinor: minor, eligibleAmountMinor: minor });

test('tiers: spend moves a member up at once; refunded spend does not count', () => {
  const { engine, contacts, tiers } = fresh();
  const { account } = member(contacts, 'Ana', 'ana@x.lt');
  engine.record(account.id, order('o1', 8_000, day(1)), day(1));
  let v = tiers.evaluate(account.id, day(1))!;
  assert.equal(v.tier, null);
  assert.deepEqual([v.next?.tier.key, v.next?.missing], ['silver', 2_000]);
  engine.record(account.id, order('o2', 4_000, day(2)), day(2));
  v = tiers.evaluate(account.id, day(2))!;
  assert.equal(v.tier?.key, 'silver');
  engine.reverseSource('orders', 'o2', day(3), 'staff');
  v = tiers.evaluate(account.id, day(3))!;
  assert.equal(v.tier?.key, 'silver', 'a downgrade waits for the period end');
  assert.equal(v.pending?.tier, null);
  assert.equal(v.pending?.at, currentPeriodEnd(NOW, 3, day(3)));
  assert.equal(tiers.history(account.id).length, 1);
});

test('tiers: a waiting downgrade applies when the period ends; immediate downgrades apply at once', () => {
  const { engine, contacts, tiers } = fresh();
  const { account } = member(contacts, 'Ben', 'ben@x.lt');
  engine.record(account.id, order('o1', 12_000, day(1)), day(1));
  assert.equal(tiers.evaluate(account.id, day(1))!.tier?.key, 'silver');
  engine.reverseSource('orders', 'o1', day(2), 'staff');
  assert.equal(tiers.evaluate(account.id, day(2))!.tier?.key, 'silver');
  const r = tiers.evaluateAll(day(95));
  assert.deepEqual(r, { evaluated: 1, changed: 1 });
  assert.equal(tiers.stored(account.id)?.tier, null);
  assert.deepEqual(tiers.history(account.id).map((h) => [h.from, h.to, h.reason]), [[null, 'silver', 'activity'], ['silver', null, 'period_end']]);

  const imm = fresh({ ladder: { ...ladder, downgrade: 'immediate' } });
  const c = member(imm.contacts, 'Cia', 'cia@x.lt');
  imm.engine.record(c.account.id, order('o1', 12_000, day(1)), day(1));
  imm.tiers.evaluate(c.account.id, day(1));
  imm.engine.reverseSource('orders', 'o1', day(2), 'staff');
  assert.equal(imm.tiers.evaluate(c.account.id, day(2))!.tier, null);
});

test('tiers: history is append-only and a program without a ladder has no tier', () => {
  const { engine, contacts, tiers } = fresh();
  const { account } = member(contacts, 'Dan', 'dan@x.lt');
  engine.record(account.id, order('o1', 40_000, day(1)), day(1));
  assert.equal(tiers.evaluate(account.id, day(1))!.tier?.key, 'gold');
  assert.throws(() => engine.db.exec('DELETE FROM eng_tier_changes'), /append-only/);
  const none = fresh({ ladder: null });
  const m = member(none.contacts, 'Eve', 'eve@x.lt');
  assert.equal(none.tiers.evaluate(m.account.id, NOW), null);
});

test('referrals: a new customer joins with a code; the first qualifying order pays each side once', () => {
  const { engine, contacts, referrals } = fresh();
  const ana = member(contacts, 'Ana', 'ana@x.lt', '+37060000001');
  const code = referrals.codeFor(ana.account.id, NOW, 'ALMA', () => 0)!;
  assert.match(code, /^ALM[2-9A-Z]{5}$/);
  assert.equal(referrals.codeFor(ana.account.id, day(1)), code, 'one code per member');
  const ben = member(contacts, 'Ben', 'ben@x.lt', '+37060000002', day(1));
  const j = referrals.join({ code: code.toLowerCase(), refereeContactId: ben.contact.id, now: day(1) });
  assert.ok(j.ok && j.referral.state === 'joined');
  assert.equal(referrals.onActivity(ben.contact.id, { id: 'small', source: 'orders', kind: 'purchase', eligibleAmountMinor: 500 }, day(2)).length, 0, 'below the minimum');
  const paid = referrals.onActivity(ben.contact.id, { id: 'o1', source: 'orders', kind: 'purchase', eligibleAmountMinor: 2_000 }, day(2));
  assert.equal(paid.length, 1);
  assert.equal(referrals.onActivity(ben.contact.id, { id: 'o2', source: 'orders', kind: 'purchase', eligibleAmountMinor: 2_000 }, day(3)).length, 0);
  assert.equal(engine.history(ana.account.id).account.balance, 50);
  assert.equal(engine.history(ben.account.id).account.balance, 20);
  const again = referrals.join({ code, refereeContactId: ben.contact.id, now: day(4) });
  assert.ok(again.ok && again.replayed && again.referral.state === 'rewarded');
  assert.equal(referrals.onReversed('orders', 'o1', day(5), 'staff'), 1);
  assert.equal(engine.history(ana.account.id).account.balance, 0);
  assert.equal(engine.history(ben.account.id).account.balance, 0);
  assert.equal(referrals.get(paid[0].id)?.state, 'reversed');
});

test('referrals: self-referral, shared e-mail or phone and existing customers are blocked; codes lapse and need an active policy', () => {
  const { engine, contacts, referrals } = fresh();
  const ana = member(contacts, 'Ana', 'ana.b@gmail.com', '+370 600 00001');
  const code = referrals.codeFor(ana.account.id, NOW)!;
  const self = referrals.join({ code, refereeContactId: ana.contact.id, now: NOW });
  assert.ok(self.ok && self.referral.state === 'blocked' && self.referral.flags.includes('self_referral'));
  const twin = member(contacts, 'Twin', 'anab+x@gmail.com');
  const t = referrals.join({ code, refereeContactId: twin.contact.id, now: NOW });
  assert.ok(t.ok && t.referral.flags.includes('same_email'));
  const old = member(contacts, 'Old', 'old@x.lt');
  engine.record(old.account.id, order('before', 3_000, NOW), NOW);
  const o = referrals.join({ code, refereeContactId: old.contact.id, now: day(1) });
  assert.ok(o.ok && o.referral.flags.includes('existing_customer'));
  assert.equal(referrals.onActivity(twin.contact.id, { id: 'x', source: 'orders', kind: 'purchase', eligibleAmountMinor: 5_000 }, day(1)).length, 0, 'a blocked referral never pays');
  const late = member(contacts, 'Late', 'late@x.lt');
  assert.ok(referrals.join({ code, refereeContactId: late.contact.id, now: NOW }).ok);
  assert.equal(referrals.lapseDue(day(31)), 1);
  assert.equal(referrals.join({ code: 'NOPE1234', refereeContactId: late.contact.id, now: NOW }).ok, false);
  const off = fresh({ referral: null });
  const m = member(off.contacts, 'Zed', 'zed@x.lt');
  assert.equal(off.referrals.codeFor(m.account.id, NOW), null);
  const stranger = off.contacts.ensure({ name: 'S', email: 's@x.lt', phone: null, createdFrom: 'user', now: NOW });
  assert.ok('contact' in stranger);
  assert.deepEqual(referrals.join({ code, refereeContactId: stranger.contact.id, now: NOW }), { ok: false, refusal: 'not_enrolled' });
});

test('referrals: an empty table from the old schema is replaced on migrate', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE eng_referrals (id TEXT PRIMARY KEY, tenant_id TEXT, program_id TEXT, code TEXT, state TEXT CHECK (state IN ('issued','joined')), UNIQUE (tenant_id, code));`);
  const engine = new SqliteEngagement(db, 'alma');
  engine.migrate();
  const sql = String((db.prepare("SELECT sql FROM sqlite_master WHERE name = 'eng_referrals'").get() as { sql: string }).sql);
  assert.ok(sql.includes('referee_contact_id TEXT NOT NULL') && !sql.includes("'issued'"));
  assert.ok(SCHEMA_SQL.includes('eng_tier_states'));
});
