import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SqliteEngagement } from '../store.ts';
import { ContactStore } from '../contacts.ts';
import { ManualActivityStore, normReference } from '../manual.ts';
import { blueprintFor, checkAccount } from '../../../packages/engagement-core/src/index.ts';

const NOW = '2026-06-10T09:00:00.000Z';
const ago = (d: number) => new Date(Date.parse(NOW) - d * 86_400_000).toISOString();
function fresh(type: 'fitness' | 'beauty' | 'restaurant' = 'fitness', mode: 'solo' | 'team' = 'team') {
  const engine = new SqliteEngagement(new DatabaseSync(':memory:'), 'gym');
  engine.migrate();
  const [p, s] = blueprintFor(type, { mode }).programs;
  engine.addProgram('pts', p, NOW);
  if (s) engine.addProgram('stp', s, NOW);
  const contacts = new ContactStore(engine);
  const r = contacts.ensure({ name: 'Ona', email: 'ona@x.lt', phone: null, createdFrom: 'staff', now: NOW });
  assert.ok('contact' in r);
  const accounts = [contacts.enrol('pts', r.contact.id, { consentVersion: 't', adultConfirmedAt: NOW, now: NOW }), ...(s ? [contacts.enrol('stp', r.contact.id, { consentVersion: 't', adultConfirmedAt: NOW, now: NOW })] : [])];
  return { engine, contacts, manual: new ManualActivityStore(engine), contactId: r.contact.id, accounts };
}

test('manual: a visit recorded by staff earns through the program rules, once per reference', () => {
  const { engine, manual, contactId, accounts } = fresh();
  const pv = manual.preview({ contactId, kind: 'visit', reference: 'Check-in 101', occurredAt: ago(1), by: 'staff1', now: NOW });
  assert.ok(pv.ok);
  assert.deepEqual(pv.expected.map((e) => [e.programKey, e.amount]), [['points', 2], ['stamps', 1]]);
  assert.equal(engine.history(accounts[0].id).account.balance, 0, 'a preview changes nothing');
  const r = manual.record({ contactId, kind: 'visit', reference: 'Check-in 101', occurredAt: ago(1), by: 'staff1', now: NOW });
  assert.ok(r.ok && r.row.state === 'recorded' && r.approval === null);
  assert.deepEqual(r.earned.map((e) => e.amount), [2, 1]);
  assert.deepEqual(manual.record({ contactId, kind: 'visit', reference: 'check-in 101', occurredAt: ago(1), by: 'staff2', now: NOW }), { ok: false, refusal: 'duplicate_reference' });
  assert.equal(normReference(' Nr. 12-a '), 'nr12a');
});

test('manual: above the free limit a second person approves before anything is earned; a decline earns nothing', () => {
  const { engine, manual, contactId, accounts } = fresh();
  const r = manual.record({ contactId, kind: 'membership', reference: 'M-2026-06', occurredAt: ago(2), by: 'staff1', now: NOW });
  assert.ok(r.ok && r.row.state === 'awaiting_approval' && r.approval);
  assert.equal(engine.history(accounts[0].id).account.balance, 0);
  assert.equal(engine.decideRequest(r.approval!.id, { by: 'staff1', approve: true, now: NOW, role: 'staff' }).ok, false, 'not the person who asked');
  assert.ok(engine.decideRequest(r.approval!.id, { by: 'owner', approve: true, now: NOW, role: 'owner' }).ok);
  assert.equal(manual.get(r.row.id)?.state, 'recorded');
  assert.equal(engine.history(accounts[0].id).account.balance, 50);
  const d = manual.record({ contactId, kind: 'membership', reference: 'M-2026-07', occurredAt: ago(1), by: 'staff1', now: NOW });
  assert.ok(d.ok && d.approval);
  engine.decideRequest(d.approval!.id, { by: 'owner', approve: false, now: NOW, role: 'owner' });
  assert.equal(manual.get(d.row.id)?.state, 'declined');
  assert.equal(engine.history(accounts[0].id).account.balance, 50);
});

test('manual: a correction is a reversal; dates, amounts, members and earning rules are checked', () => {
  const { engine, manual, contactId, accounts, contacts } = fresh();
  const r = manual.record({ contactId, kind: 'visit', reference: 'V-1', occurredAt: ago(0), by: 'staff1', now: NOW });
  assert.ok(r.ok);
  assert.throws(() => manual.correct(r.row.id, { by: 'staff1', reason: '', now: NOW }), /why/);
  manual.correct(r.row.id, { by: 'staff1', reason: 'wrong person', now: NOW });
  assert.equal(engine.history(accounts[0].id).account.balance, 0);
  assert.equal(manual.get(r.row.id)?.state, 'corrected');
  for (const a of accounts) assert.deepEqual(checkAccount({ ...engine.history(a.id), shortfall: 'block' }), []);
  const base = { contactId, by: 's', now: NOW };
  assert.equal((manual.preview({ ...base, kind: 'visit', reference: 'x', occurredAt: ago(0) }) as { refusal: string }).refusal, 'reference_required');
  assert.equal((manual.preview({ ...base, kind: 'visit', reference: 'V-2', occurredAt: ago(-1) }) as { refusal: string }).refusal, 'future_date');
  assert.equal((manual.preview({ ...base, kind: 'visit', reference: 'V-2', occurredAt: ago(120) }) as { refusal: string }).refusal, 'too_old');
  assert.equal((manual.preview({ ...base, kind: 'purchase', reference: 'P-1', occurredAt: ago(0) }) as { refusal: string }).refusal, 'bad_amount');
  assert.equal((manual.preview({ ...base, kind: 'job', reference: 'J-1', occurredAt: ago(0) }) as { refusal: string }).refusal, 'nothing_to_earn', 'fitness does not earn on jobs');
  const other = contacts.ensure({ name: 'X', email: 'x@x.lt', phone: null, createdFrom: 'staff', now: NOW });
  assert.ok('contact' in other);
  assert.equal((manual.preview({ ...base, contactId: other.contact.id, kind: 'visit', reference: 'V-3', occurredAt: ago(0) }) as { refusal: string }).refusal, 'not_member');
});

test('manual: a till sale cannot earn again for an order the kit already recorded', () => {
  const { engine, manual, contactId, accounts } = fresh('restaurant');
  engine.record(accounts[0].id, { id: 'AC-1042', kind: 'purchase', source: 'orders', at: ago(1), amountMinor: 2000, eligibleAmountMinor: 2000 }, NOW);
  assert.deepEqual(manual.preview({ contactId, kind: 'purchase', reference: 'AC-1042', amountMinor: 2000, occurredAt: ago(1), by: 's', now: NOW }), { ok: false, refusal: 'already_recorded_automatically' });
  const till = manual.record({ contactId, kind: 'purchase', reference: 'Kasa 77', amountMinor: 1550, occurredAt: ago(0), by: 's', now: NOW });
  assert.ok(till.ok && till.earned[0].amount === 15);
});
