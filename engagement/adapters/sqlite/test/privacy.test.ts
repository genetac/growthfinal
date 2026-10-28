import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SqliteEngagement } from '../store.ts';
import { ContactStore } from '../contacts.ts';
import { PrivacyStore } from '../privacy.ts';
import { blueprintFor, type Activity } from '../../../packages/engagement-core/src/index.ts';

const NOW = '2026-06-01T09:00:00.000Z';
function setup() {
  const engine = new SqliteEngagement(new DatabaseSync(':memory:'), 'alma');
  engine.migrate();
  engine.addProgram('pts', blueprintFor('restaurant', { mode: 'team' }).programs[0], NOW);
  const contacts = new ContactStore(engine);
  const make = (name: string, email: string) => { const r = contacts.ensure({ name, email, phone: null, createdFrom: 'user', now: NOW }); assert.ok('contact' in r); return r.contact.id; };
  return { engine, contacts, privacy: new PrivacyStore(engine), make };
}

test('privacy: an access request gets the contact, consents, ledger and everything merged into it', () => {
  const { engine, contacts, privacy, make } = setup();
  const ana = make('Ana', 'ana@example.lt');
  const old = make('Ana P.', 'ana.old@example.lt');
  const acct = contacts.enrol('pts', ana, { consentVersion: 'terms-1', adultConfirmedAt: NOW, now: NOW });
  const a: Activity = { id: 'o1', kind: 'purchase', source: 'orders', at: NOW, amountMinor: 4200, eligibleAmountMinor: 4200 };
  engine.record(acct.id, a, NOW);
  contacts.recordConsent(old, 'marketing_email', 'granted', { version: 'checkout-1', source: 'checkout', at: NOW });
  const m = contacts.merge(ana, old, { by: 'owner', now: '2026-06-02T09:00:00.000Z' });
  assert.ok(m.ok, 'merged (no ledger on the merged contact, so no approval needed)');
  const out = privacy.exportContact(old, false)!;
  assert.equal(out.contact.id, m.ok ? ana : old, 'a merged contact answers with the surviving person');
  if (m.ok) assert.deepEqual(out.contact.mergedFrom, [old]);
  assert.equal(out.contact.email, m.ok ? 'ana@example.lt' : 'ana.old@example.lt');
  assert.ok(out.consents.some((c) => c.purpose === 'loyalty' && c.state === 'granted' && c.version === 'terms-1'));
  assert.deepEqual(out.accounts.map((x) => [x.program, x.balance]), m.ok ? [['points', 42]] : []);
  if (m.ok) assert.deepEqual(out.entries.map((e) => [e.kind, e.delta, e.source]), [['earn', 42, 'orders:o1']]);
  assert.equal(out.newsletterBlocked, false);
  assert.equal(privacy.exportContact('nobody', null), null);
});

test('privacy: the integrity check passes on a healthy ledger and names an account whose balance was tampered with', () => {
  const { engine, contacts, privacy, make } = setup();
  const acct = contacts.enrol('pts', make('Ona', 'ona@example.lt'), { consentVersion: 't', adultConfirmedAt: NOW, now: NOW });
  engine.record(acct.id, { id: 'o1', kind: 'purchase', source: 'orders', at: NOW, amountMinor: 1000, eligibleAmountMinor: 1000 }, NOW);
  const ok = privacy.integrity();
  assert.deepEqual([ok.ok, ok.sqlite, ok.foreignKeyProblems, ok.accounts, ok.violations, ok.entries], [true, ['ok'], 0, 1, [], 1]);
  engine.db.prepare('UPDATE eng_accounts SET balance = balance + 5 WHERE id = ?').run(acct.id);
  const bad = privacy.integrity();
  assert.equal(bad.ok, false);
  assert.equal(bad.violations[0].account, acct.id);
  assert.ok(bad.violations[0].problems.length > 0);
});
