import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SqliteEngagement } from '../store.ts';
import { ContactStore } from '../contacts.ts';
import { blueprintFor, checkAccount } from '../../../packages/engagement-core/src/index.ts';

const NOW = '2026-06-01T09:00:00.000Z';
const at = (days: number) => new Date(Date.parse(NOW) + days * 86_400_000).toISOString();

function fresh(mode: 'team' | 'solo' = 'team') {
  const engine = new SqliteEngagement(new DatabaseSync(':memory:'), 'alma');
  engine.migrate();
  engine.addProgram('prog', blueprintFor('restaurant', { mode }).programs[0], NOW);
  return { engine, contacts: new ContactStore(engine) };
}
const person = (c: ContactStore, name: string, email: string | null, phone: string | null) => {
  const r = c.ensure({ name, email, phone, createdFrom: 'staff', now: NOW });
  assert.ok('contact' in r);
  return r.contact;
};
const fund = (e: SqliteEngagement, c: ContactStore, id: string, amount: number) => {
  const a = c.enrol('prog', id, { consentVersion: 'v1', adultConfirmedAt: NOW, now: NOW });
  if (amount) e.run(a.id, { type: 'earn', key: `earn:${id}`, amount, sourceType: 'orders', sourceId: id }, NOW);
  return a;
};
const ok = (e: SqliteEngagement, id: string) => assert.deepEqual(checkAccount({ ...e.history(id), shortfall: 'block' }), []);

test('backfill: a phone-only customer becomes a contact, earns, and a rerun changes nothing', () => {
  const { engine, contacts } = fresh();
  const input = {
    users: [{ id: 'u1', email: 'ana@x.lt', name: 'Ana', createdAt: '2026-01-01T00:00:00Z' }],
    orders: [
      { id: 'o1', customerName: 'Ana', email: 'ana@x.lt', phone: '', userId: 'u1', createdAt: '2026-01-02T00:00:00Z' },
      { id: 'o2', customerName: 'Jonas', email: '', phone: '868888888', createdAt: '2026-01-03T00:00:00Z' },
      { id: 'o3', customerName: 'Jonas', email: '', phone: '+370 688 88888', createdAt: '2026-01-04T00:00:00Z' },
    ],
  };
  const first = contacts.backfill(input, NOW);
  assert.deepEqual([first.created, first.linkedOrders, first.review], [2, 3, 0]);
  const jonas = contacts.forLink('order', 'o2')!;
  assert.equal(contacts.forLink('order', 'o3')!.id, jonas.id);
  assert.equal(jonas.userId, null);
  const acct = contacts.enrol('prog', jonas.id, { consentVersion: 'v1', adultConfirmedAt: NOW, now: NOW });
  assert.equal(engine.run(acct.id, { type: 'earn', key: 'earn:o2', amount: 12, sourceType: 'orders', sourceId: 'o2' }, NOW).outcome, 'applied');
  const again = contacts.backfill(input, at(1));
  assert.equal(again.created, 0);
  assert.equal(contacts.list().length, 2);
  assert.equal(contacts.forUser('u1')!.emailNorm, 'ana@x.lt');
});

test('backfill: an ambiguous order is never merged; a person resolves it', () => {
  const { contacts } = fresh();
  contacts.backfill({ users: [], orders: [
    { id: 'o1', customerName: 'Jonas', email: 'jonas@x.lt', phone: '868888888', createdAt: '2026-01-01T00:00:00Z' },
    { id: 'o2', customerName: 'Ruta', email: 'ruta@x.lt', phone: '868888888', createdAt: '2026-01-02T00:00:00Z' },
  ] }, NOW);
  assert.equal(contacts.list().length, 1);
  assert.equal(contacts.forLink('order', 'o2'), undefined);
  const [item] = contacts.reviewList();
  assert.equal(item.source, 'order:o2');
  assert.throws(() => contacts.resolveReview(item.id, { by: 'owner', now: NOW, contactId: 'not-a-candidate' }), /suggested/);
  contacts.resolveReview(item.id, { by: 'owner', now: NOW, contactId: item.candidates[0] });
  assert.equal(contacts.forLink('order', 'o2')!.id, item.candidates[0]);
  assert.deepEqual(contacts.reviewList(), []);
  assert.throws(() => contacts.resolveReview(item.id, { by: 'owner', now: NOW }), /already resolved/);
});

test('enrolment needs the adult confirmation and records loyalty consent', () => {
  const { engine, contacts } = fresh();
  const c = person(contacts, 'Ana', 'ana@x.lt', null);
  assert.throws(() => contacts.enrol('prog', c.id, { consentVersion: 'v1', adultConfirmedAt: null, now: NOW }), /18 or older/);
  assert.equal(contacts.canContact(c.id, 'loyalty'), false, 'a refused enrolment records no consent');
  const a = contacts.enrol('prog', c.id, { consentVersion: 'terms-3', adultConfirmedAt: NOW, now: NOW });
  assert.equal(contacts.canContact(c.id, 'loyalty'), true);
  assert.equal(contacts.consents(c.id)[0].version, 'terms-3');
  assert.equal(engine.history(a.id).account.status, 'active');
  assert.equal(contacts.enrol('prog', c.id, { consentVersion: 'terms-3', adultConfirmedAt: NOW, now: at(1) }).id, a.id, 'enrolling twice returns the same account');
});

test('withdrawing push is honoured at send time; withdrawing loyalty stops earning', () => {
  const { engine, contacts } = fresh();
  const c = person(contacts, 'Ana', 'ana@x.lt', null);
  const a = fund(engine, contacts, c.id, 40);
  contacts.recordConsent(c.id, 'push', 'granted', { version: 'v1', source: 'member-page', at: NOW });
  const stats = { [c.id]: { count: 3, lastAt: '2026-03-01T00:00:00Z' } };
  const t = { regularCount: 5, atRiskDays: 30, lapsedDays: 60 };
  assert.deepEqual(contacts.winbackTargets(stats, t, at(0)), [c.id]);
  contacts.recordConsent(c.id, 'push', 'withdrawn', { version: 'v1', source: 'member-page', at: at(1) });
  assert.deepEqual(contacts.winbackTargets(stats, t, at(1)), []);
  contacts.recordConsent(c.id, 'loyalty', 'withdrawn', { version: 'v1', source: 'member-page', at: at(2) });
  assert.equal(engine.run(a.id, { type: 'earn', key: 'late', amount: 5, sourceType: 'orders', sourceId: 'x' }, at(2)).refusal, 'account_suspended');
  contacts.recordConsent(c.id, 'loyalty', 'granted', { version: 'v1', source: 'member-page', at: at(3) });
  assert.equal(engine.run(a.id, { type: 'earn', key: 'later', amount: 5, sourceType: 'orders', sourceId: 'y' }, at(3)).outcome, 'applied');
  assert.throws(() => engine.db.exec("UPDATE eng_consents SET state = 'granted'"), /append-only/);
  assert.throws(() => engine.db.exec('DELETE FROM eng_consents'), /append-only/);
});

test('merge: an account only one contact has is re-pointed; the merge is audited', () => {
  const { engine, contacts } = fresh();
  const s = person(contacts, 'Ana', 'ana@x.lt', null), m = person(contacts, 'Ana (phone)', null, '861111111');
  const a = fund(engine, contacts, m.id, 30);
  assert.deepEqual(contacts.planMerge(s.id, m.id), [{ program: 'prog_id_placeholder', action: 'repoint', account: a.id }].map((x) => ({ ...x, program: 'prog' })));
  const r = contacts.merge(s.id, m.id, { by: 'owner', now: NOW });
  assert.ok(r.ok && r.moved.repointed === 1);
  const row = engine.db.prepare('SELECT subject_id FROM eng_accounts WHERE id = ?').get(a.id) as any;
  assert.equal(row.subject_id, s.id);
  assert.equal(contacts.resolve(m.id)!.id, s.id);
  assert.equal(contacts.get(s.id)!.phoneNorm, '37061111111');
  assert.equal((engine.db.prepare('SELECT COUNT(*) AS c FROM eng_merges').get() as any).c, 1);
  assert.throws(() => engine.db.exec('DELETE FROM eng_merges'), /append-only/);
  assert.deepEqual(contacts.merge(s.id, m.id, { by: 'owner', now: NOW }), { ok: false, refusal: 'already_merged' });
  assert.deepEqual(contacts.merge(s.id, s.id, { by: 'owner', now: NOW }), { ok: false, refusal: 'same_contact' });
  ok(engine, a.id);
});

test('merge: two funded accounts need an approved transfer for exactly this pair, used once', () => {
  const { engine, contacts } = fresh('team');
  const s = person(contacts, 'Ana', 'ana@x.lt', null), m = person(contacts, 'Ana (phone)', null, '861111111'), other = person(contacts, 'Third', 'third@x.lt', null);
  const sa = fund(engine, contacts, s.id, 50), ma = fund(engine, contacts, m.id, 30);
  fund(engine, contacts, other.id, 10);
  const r1 = contacts.merge(s.id, m.id, { by: 'staff1', now: NOW });
  assert.deepEqual([r1.ok, !r1.ok && r1.refusal], [false, 'needs_approval']);
  const req = contacts.requestMergeApproval(s.id, m.id, { by: 'staff1', now: NOW, reason: 'same person' });
  assert.equal(req.subject, 'balance_transfer');
  assert.equal(contacts.merge(s.id, m.id, { by: 'staff1', now: NOW, approvalId: req.id }).ok, false, 'pending approval is not enough');
  assert.deepEqual(engine.decideRequest(req.id, { by: 'staff1', approve: true, now: NOW }), { ok: false, refusal: 'self_approval' });
  assert.equal(engine.decideRequest(req.id, { by: 'manager', approve: true, now: NOW, role: 'staff' }).ok, true);
  // the approval is for this pair only
  assert.deepEqual(contacts.merge(s.id, other.id, { by: 'staff1', now: NOW, approvalId: req.id }), { ok: false, refusal: 'approval_not_valid', steps: contacts.planMerge(s.id, other.id) });
  const done = contacts.merge(s.id, m.id, { by: 'staff1', now: NOW, approvalId: req.id });
  assert.ok(done.ok && done.moved.transferred === 30 && done.moved.closed === 1);
  assert.equal(engine.history(sa.id).account.balance, 80);
  const mh = engine.history(ma.id);
  assert.deepEqual([mh.account.balance, mh.account.status], [0, 'closed']);
  ok(engine, sa.id); ok(engine, ma.id);
  assert.equal(engine.history(sa.id).entries.at(-1)!.approvalId, req.id);
  assert.equal(contacts.merge(s.id, m.id, { by: 'staff1', now: NOW, approvalId: req.id }).ok, false, 'already merged');
});

test('merge: solo mode needs the operator, not the owner, for a funded merge', () => {
  const { engine, contacts } = fresh('solo');
  const s = person(contacts, 'Ana', 'ana@x.lt', null), m = person(contacts, 'Ana 2', null, '861111111');
  fund(engine, contacts, s.id, 50); fund(engine, contacts, m.id, 30);
  const req = contacts.requestMergeApproval(s.id, m.id, { by: 'owner', now: NOW, reason: 'same person' });
  assert.deepEqual(engine.decideRequest(req.id, { by: 'owner', approve: true, now: at(3), role: 'owner' }), { ok: false, refusal: 'self_approval' });
  assert.deepEqual(engine.decideRequest(req.id, { by: 'staff', approve: true, now: at(3), role: 'staff' }), { ok: false, refusal: 'role_not_allowed' });
  assert.equal(engine.decideRequest(req.id, { by: 'agency', approve: true, now: at(3), role: 'operator' }).ok, true);
  assert.equal(contacts.merge(s.id, m.id, { by: 'owner', now: at(3), approvalId: req.id }).ok, true);
});

test('merge: consent follows the careful reading', () => {
  const { contacts } = fresh();
  const s = person(contacts, 'Ana', 'ana@x.lt', null), m = person(contacts, 'Ana 2', null, '861111111');
  contacts.recordConsent(s.id, 'push', 'granted', { version: 'v1', source: 'test', at: NOW });
  contacts.recordConsent(m.id, 'push', 'withdrawn', { version: 'v1', source: 'test', at: at(1) });
  contacts.recordConsent(m.id, 'marketing_email', 'granted', { version: 'v2', source: 'checkout', at: at(1) });
  assert.equal(contacts.merge(s.id, m.id, { by: 'owner', now: at(2) }).ok, true);
  assert.equal(contacts.canContact(s.id, 'push'), false);
  assert.equal(contacts.canContact(s.id, 'marketing_email'), true);
});

test('a pseudonymized contact link: the erased person cannot be found again by identifier', () => {
  const { engine, contacts } = fresh();
  const c = person(contacts, 'Ana', 'ana@x.lt', null);
  const a = fund(engine, contacts, c.id, 20);
  engine.erase(a.id, at(1), 'member');
  // The engine account no longer points at the contact id
  const row = engine.db.prepare('SELECT subject_id FROM eng_accounts WHERE id = ?').get(a.id) as any;
  assert.match(row.subject_id, /^erased:/);
});

test('erasing a contact writes off its accounts, withdraws consent and strips the identifiers', () => {
  const { engine, contacts } = fresh();
  const c = person(contacts, 'Ana Example', 'ana@x.lt', '861111111');
  const a = fund(engine, contacts, c.id, 60);
  contacts.recordConsent(c.id, 'push', 'granted', { version: 'v1', source: 'member-page', at: NOW });
  const r = contacts.erase(c.id, { now: at(1), actor: 'member' });
  assert.deepEqual(r, { forfeited: 60, accounts: 1 });
  const after = contacts.get(c.id)!;
  assert.deepEqual([after.name, after.emailNorm, after.phoneNorm, after.userId, after.pseudonymized], ['', null, null, null, true]);
  assert.equal(contacts.canContact(c.id, 'push'), false);
  assert.equal(contacts.canContact(c.id, 'loyalty'), false);
  assert.ok(contacts.consents(c.id).length >= 4, 'history of consent is kept');
  ok(engine, a.id);
  // the same e-mail can start again as a new contact
  const again = person(contacts, 'Ana Example', 'ana@x.lt', null);
  assert.notEqual(again.id, c.id);
  assert.deepEqual(contacts.erase(c.id, { now: at(2), actor: 'member' }), { forfeited: 0, accounts: 0 }, 'a second erasure finds nothing left to erase');
});
