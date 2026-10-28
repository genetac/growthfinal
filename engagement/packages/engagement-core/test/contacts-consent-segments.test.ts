import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  backfillContacts, currentConsent, duplicateCandidates, isGranted, matchContact, mergeConsent, normalizeEmail, normalizePhone, segmentOf, validateThresholds, winbackAudience,
  type ConsentRecord, type ContactIdentity, type Segment,
} from '../src/index.ts';

test('identifiers are normalised the same way everywhere', () => {
  assert.equal(normalizeEmail('  Ana.B@Example.COM '), 'ana.b@example.com');
  assert.equal(normalizeEmail('not an email'), null);
  assert.equal(normalizeEmail('ana.b+promo@gmail.com'), 'ana.b+promo@gmail.com', 'plus tags are not folded: that is a fraud signal, not an identity rule');
  assert.deepEqual(['861234567', '+370 612 34567', '0037061234567', '61234567'].map(normalizePhone), Array(4).fill('37061234567'));
  assert.equal(normalizePhone('12345'), null);
});

const pool: ContactIdentity[] = [
  { id: 'a', emailNorm: 'ana@x.lt', phoneNorm: '37061111111', userId: 'u1' },
  { id: 'b', emailNorm: null, phoneNorm: '37062222222', userId: null },
  { id: 'c', emailNorm: 'carl@x.lt', phoneNorm: '37063333333', userId: null },
  { id: 'd', emailNorm: 'dora@x.lt', phoneNorm: '37063333333', userId: null },
];

test('matching: user first, then e-mail, then phone; anything unclear is ambiguous', () => {
  assert.deepEqual(matchContact(pool, { userId: 'u1' }), { kind: 'match', contactId: 'a', by: 'user' });
  assert.deepEqual(matchContact(pool, { email: 'ANA@x.lt' }), { kind: 'match', contactId: 'a', by: 'email' });
  assert.deepEqual(matchContact(pool, { phone: '862222222' }), { kind: 'match', contactId: 'b', by: 'phone' });
  assert.deepEqual(matchContact(pool, { email: 'new@x.lt', phone: '869999999' }), { kind: 'none' });
  // a phone that two contacts share
  assert.deepEqual(matchContact(pool, { phone: '863333333' }), { kind: 'ambiguous', contactIds: ['c', 'd'], reason: 'phone_shared' });
  // same phone, a different e-mail: maybe a relative on the same number
  assert.deepEqual(matchContact(pool, { email: 'other@x.lt', phone: '861111111' }), { kind: 'ambiguous', contactIds: ['a'], reason: 'phone_belongs_to_other_email' });
  // the e-mail says Ana, the phone says someone else
  assert.deepEqual(matchContact(pool, { email: 'ana@x.lt', phone: '862222222' }), { kind: 'ambiguous', contactIds: ['a', 'b'], reason: 'email_and_phone_disagree' });
  // a phone-only contact can learn an e-mail
  assert.equal(matchContact(pool, { email: 'bea@x.lt', phone: '862222222' }).kind, 'match');
});

test('backfill: one contact per real person, phone-only customers included, ambiguous orders left for a person', () => {
  const r = backfillContacts({
    users: [{ id: 'u1', email: 'Ana@X.lt', name: 'Ana', phone: '861111111', createdAt: '2026-01-01T00:00:00Z' }],
    orders: [
      { id: 'o1', customerName: 'Ana', email: 'ana@x.lt', phone: '', userId: 'u1', createdAt: '2026-01-02T00:00:00Z' },
      { id: 'o2', customerName: 'Ana (phone)', email: '', phone: '+370 611 11111', createdAt: '2026-01-03T00:00:00Z' },
      { id: 'o3', customerName: 'Jonas', email: '', phone: '868888888', createdAt: '2026-01-04T00:00:00Z' },
      { id: 'o4', customerName: 'Jonas', email: 'jonas@x.lt', phone: '868888888', createdAt: '2026-01-05T00:00:00Z' },
      { id: 'o5', customerName: 'Jonas wife', email: 'ruta@x.lt', phone: '868888888', createdAt: '2026-01-06T00:00:00Z' },
      { id: 'o6', customerName: 'Nobody', email: '', phone: '', createdAt: '2026-01-07T00:00:00Z' },
    ],
  });
  assert.equal(r.contacts.length, 2, 'Ana (account) and Jonas (phone only)');
  const ana = r.userLinks.u1;
  assert.deepEqual([r.orderLinks.o1, r.orderLinks.o2], [ana, ana], 'the phone-only order joins Ana');
  assert.equal(r.orderLinks.o3, r.orderLinks.o4, 'the e-mail order joins the phone-only Jonas');
  assert.equal(r.contacts.find((c) => c.name === 'Jonas')!.emailNorm, 'jonas@x.lt', 'and teaches him his e-mail');
  assert.equal(r.orderLinks.o5, undefined);
  assert.deepEqual(r.review, [{ source: 'order:o5', candidates: [r.orderLinks.o3], reason: 'phone_belongs_to_other_email' }]);
  assert.deepEqual(r.skipped, [{ source: 'order:o6', reason: 'no_identifier' }]);
});

test('backfill reuses existing contacts and skips linked orders on a rerun', () => {
  const existing = [{ id: 'k1', emailNorm: 'ana@x.lt', phoneNorm: null, userId: null, name: 'Ana' }];
  const r = backfillContacts({
    existing, linkedOrders: new Set(['o1']),
    users: [{ id: 'u1', email: 'ana@x.lt', name: 'Ana', createdAt: '2026-01-01T00:00:00Z' }],
    orders: [{ id: 'o1', customerName: 'Ana', email: 'ana@x.lt', createdAt: '2026-01-02T00:00:00Z' }, { id: 'o2', customerName: 'Ana', email: 'ana@x.lt', phone: '861111111', createdAt: '2026-01-03T00:00:00Z' }],
  });
  assert.deepEqual([r.contacts.length, r.userLinks.u1, r.orderLinks], [0, 'k1', { o2: 'k1' }]);
  assert.deepEqual(r.enrich, { k1: { phoneNorm: '37061111111' } });
});

test('duplicate candidates list pairs sharing an e-mail or a phone', () => {
  assert.deepEqual(duplicateCandidates(pool), [{ a: 'c', b: 'd', by: 'phone' }]);
});

const rec = (purpose: ConsentRecord['purpose'], state: ConsentRecord['state'], at: string): ConsentRecord => ({ contactId: 'k', purpose, state, version: 'v1', source: 'test', at });

test('consent: the latest record decides; at the same instant a withdrawal wins', () => {
  const rs = [rec('push', 'granted', '2026-01-01T00:00:00Z'), rec('push', 'withdrawn', '2026-02-01T00:00:00Z'), rec('marketing_email', 'granted', '2026-01-01T00:00:00Z'), rec('marketing_email', 'withdrawn', '2026-01-01T00:00:00Z')];
  assert.equal(isGranted(rs, 'push'), false);
  assert.equal(isGranted(rs, 'marketing_email'), false);
  assert.equal(isGranted(rs, 'loyalty'), false, 'no record means no consent');
  assert.equal(currentConsent([...rs, rec('push', 'granted', '2026-03-01T00:00:00Z')]).push?.state, 'granted');
});

test('consent on merge: any withdrawal withdraws, otherwise any grant grants', () => {
  const a = [rec('push', 'granted', '2026-01-01T00:00:00Z'), rec('loyalty', 'granted', '2026-01-01T00:00:00Z')];
  const b = [rec('push', 'withdrawn', '2026-02-01T00:00:00Z'), rec('marketing_email', 'granted', '2026-02-01T00:00:00Z')];
  assert.deepEqual(mergeConsent(a, b), { push: 'withdrawn', loyalty: 'granted', marketing_email: 'granted' });
});

test('segments follow the thresholds in the blueprint', () => {
  const t = { regularCount: 5, atRiskDays: 30, lapsedDays: 60 };
  assert.deepEqual(validateThresholds(t), []);
  assert.ok(validateThresholds({ regularCount: 1, atRiskDays: 30, lapsedDays: 20 }).length === 2);
  const now = '2026-06-01T00:00:00Z';
  assert.deepEqual(segmentOf({ count: 1, lastAt: '2026-05-25T00:00:00Z' }, t, now), { frequency: 'new', recency: 'active', daysSince: 7 });
  assert.deepEqual(segmentOf({ count: 3, lastAt: '2026-04-20T00:00:00Z' }, t, now), { frequency: 'returning', recency: 'at_risk', daysSince: 42 });
  assert.deepEqual(segmentOf({ count: 9, lastAt: '2026-03-01T00:00:00Z' }, t, now), { frequency: 'regular', recency: 'lapsed', daysSince: 92 });
  assert.equal(segmentOf({ count: 0, lastAt: null }, t, now).recency, 'lapsed');
  // thresholds from another business type give another answer for the same facts
  assert.equal(segmentOf({ count: 3, lastAt: '2026-04-20T00:00:00Z' }, { regularCount: 2, atRiskDays: 90, lapsedDays: 180 }, now).recency, 'active');
});

test('win-back reaches only slipping contacts who still consent to push', () => {
  const seg = (recency: Segment['recency']): Segment => ({ frequency: 'returning', recency, daysSince: 40 });
  const rows = [
    { id: 'a', segment: seg('at_risk'), pushGranted: true, hasLoyaltyAccount: true },
    { id: 'b', segment: seg('lapsed'), pushGranted: false, hasLoyaltyAccount: true },
    { id: 'c', segment: seg('active'), pushGranted: true, hasLoyaltyAccount: true },
    { id: 'd', segment: seg('lapsed'), pushGranted: true, hasLoyaltyAccount: false },
  ];
  assert.deepEqual(winbackAudience(rows).map((r) => r.id), ['a', 'd']);
});
