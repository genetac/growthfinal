import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { SqliteEngagement } from '../store.ts';
import { ContactStore } from '../contacts.ts';
import { CampaignStore, emailHashSync, type Recipient } from '../campaigns.ts';
import { blueprintFor, emailHash, unsubscribeKey, unsubscribeToken, verifyUnsubscribeToken, validateCampaign, approveCampaign, batchSize, isSuppressed } from '../../../packages/engagement-core/src/index.ts';

const NOW = '2026-06-01T09:00:00.000Z';
const later = (min: number) => new Date(Date.parse(NOW) + min * 60_000).toISOString();
const T = { regularCount: 5, atRiskDays: 30, lapsedDays: 60 };

function fresh() {
  const engine = new SqliteEngagement(new DatabaseSync(':memory:'), 'alma');
  engine.migrate();
  engine.addProgram('prog', blueprintFor('restaurant').programs[0], NOW);
  const contacts = new ContactStore(engine);
  return { engine, contacts, campaigns: new CampaignStore(engine, contacts) };
}
function person(c: ContactStore, name: string, email: string | null, consent: 'granted' | 'withdrawn' | null, at = NOW) {
  const r = c.ensure({ name, email, phone: null, createdFrom: 'staff', now: NOW });
  assert.ok('contact' in r);
  if (consent) c.recordConsent(r.contact.id, 'marketing_email', consent, { version: 'v1', source: 'checkout', at });
  return r.contact;
}
const sink = () => {
  const sent: Recipient[] = [];
  return { sent, send: async (r: Recipient) => { sent.push(r); return { ok: true as const, receipt: 'm-' + sent.length }; } };
};

test('campaign: the audience is decided at send time — consent withdrawn after the dry run is not mailed', async () => {
  const { contacts, campaigns } = fresh();
  const ana = person(contacts, 'Ana', 'ana@x.lt', 'granted');
  const ben = person(contacts, 'Ben', 'ben@x.lt', 'granted');
  person(contacts, 'Cia', 'cia@x.lt', null);
  person(contacts, 'Dan', 'dan@x.lt', 'withdrawn');
  person(contacts, 'Eve', null, 'granted');
  const c = campaigns.create({ subject: 'Naujas meniu', body: 'Turime naujų patiekalų, užsukite.', audience: 'all', by: 'staff1', now: NOW });
  const dry = campaigns.dryRun(c.id, { stats: {}, thresholds: T, now: NOW });
  assert.equal(dry.count, 2);
  assert.deepEqual([dry.excluded.no_consent, dry.excluded.withdrawn, dry.excluded.no_email], [1, 1, 1]);
  assert.deepEqual(dry.sample.map((x) => x.email).sort(), ['an***@x.lt', 'be***@x.lt'], 'addresses are masked in the preview');
  assert.equal(campaigns.approve(c.id, { by: 'owner', role: 'owner', mode: 'team', now: NOW }).ok, true);
  contacts.recordConsent(ben.id, 'marketing_email', 'withdrawn', { version: 'v1', source: 'member-page', at: later(1) });
  const key = await unsubscribeKey('secret-for-tests-0123456789abcdef');
  const s = sink();
  const r = await campaigns.sendBatch(c.id, { stats: {}, thresholds: T, now: later(2), limits: { perRun: 50, perDay: 300 }, key, send: s.send });
  assert.deepEqual(s.sent.map((x) => x.contactId), [ana.id]);
  assert.deepEqual([r.sent, r.remaining], [1, 0]);
  assert.equal(campaigns.get(c.id)!.state, 'sent');
});

test('campaign: one-click unsubscribe withdraws consent and suppresses the address; a forged link does nothing; a fresh grant lifts it', async () => {
  const { contacts, campaigns } = fresh();
  const ana = person(contacts, 'Ana', 'ana@x.lt', 'granted');
  const key = await unsubscribeKey('secret-for-tests-0123456789abcdef');
  const c = campaigns.create({ subject: 'Naujas meniu', body: 'Turime naujų patiekalų, užsukite.', audience: 'all', by: 'staff1', now: NOW });
  const token = await unsubscribeToken(key, ana.id, c.id);
  assert.deepEqual(await campaigns.unsubscribe(token, key, later(1)), { ok: true, already: false });
  assert.equal(contacts.canContact(ana.id, 'marketing_email'), false);
  assert.ok(campaigns.suppressedAt('ana@x.lt'));
  assert.deepEqual(await campaigns.unsubscribe(token, key, later(2)), { ok: true, already: true }, 'safe to repeat');
  assert.deepEqual(await campaigns.unsubscribe(token.slice(0, -2) + 'xx', key, later(2)), { ok: false }, 'a forged token does nothing');
  assert.equal(campaigns.dryRun(c.id, { stats: {}, thresholds: T, now: later(3) }).count, 0);
  // the person signs up again later: the newer grant wins over the older suppression
  contacts.recordConsent(ana.id, 'marketing_email', 'granted', { version: 'v2', source: 'member-page', at: later(10) });
  assert.equal(campaigns.dryRun(c.id, { stats: {}, thresholds: T, now: later(11) }).count, 1);
});

test('campaign: approval rules, limits per run and per day, and a resumed run never mails anyone twice', async () => {
  const { contacts, campaigns } = fresh();
  for (let i = 0; i < 7; i++) person(contacts, 'P' + i, `p${i}@x.lt`, 'granted');
  const c = campaigns.create({ subject: 'Naujas meniu', body: 'Turime naujų patiekalų, užsukite.', audience: 'all', by: 'staff1', now: NOW });
  assert.deepEqual(campaigns.approve(c.id, { by: 'owner', role: 'owner', mode: 'team', now: NOW }), { ok: false, refusal: 'no_dry_run' });
  campaigns.dryRun(c.id, { stats: {}, thresholds: T, now: NOW });
  assert.deepEqual(campaigns.approve(c.id, { by: 'staff2', role: 'staff', mode: 'team', now: NOW }), { ok: false, refusal: 'owner_required' }, 'the first campaign ever needs the owner');
  assert.deepEqual(campaigns.approve(c.id, { by: 'staff1', role: 'owner', mode: 'team', now: NOW }), { ok: false, refusal: 'self_approval' });
  assert.equal(campaigns.approve(c.id, { by: 'owner', role: 'owner', mode: 'team', now: NOW }).ok, true);
  const key = await unsubscribeKey('secret-for-tests-0123456789abcdef');
  const s = sink();
  const a = await campaigns.sendBatch(c.id, { stats: {}, thresholds: T, now: later(1), limits: { perRun: 3, perDay: 5 }, key, send: s.send });
  assert.deepEqual([a.sent, a.remaining, a.limitedBy], [3, 4, 'per-run limit']);
  const b = await campaigns.sendBatch(c.id, { stats: {}, thresholds: T, now: later(2), limits: { perRun: 3, perDay: 5 }, key, send: s.send });
  assert.deepEqual([b.sent, b.remaining, b.limitedBy], [2, 2, 'daily limit']);
  const tomorrow = new Date(Date.parse(NOW) + 86_400_000).toISOString();
  const d = await campaigns.sendBatch(c.id, { stats: {}, thresholds: T, now: tomorrow, limits: { perRun: 3, perDay: 5 }, key, send: s.send });
  assert.deepEqual([d.sent, d.remaining], [2, 0]);
  assert.equal(new Set(s.sent.map((x) => x.contactId)).size, 7, 'everyone once, nobody twice');
  // a failed or uncertain send is recorded and not retried
  const c2 = campaigns.create({ subject: 'Antras laiškas', body: 'Dar viena žinutė visiems.', audience: 'all', by: 'staff1', now: NOW });
  campaigns.dryRun(c2.id, { stats: {}, thresholds: T, now: NOW });
  assert.equal(campaigns.approve(c2.id, { by: 'staff2', role: 'staff', mode: 'team', now: NOW }).ok, true, 'after the first campaign, another staff member may approve in team mode');
  let calls = 0;
  const flaky = async () => { calls++; return calls === 1 ? { ok: false as const, state: 'uncertain' as const, error: 'timeout' } : { ok: true as const }; };
  await campaigns.sendBatch(c2.id, { stats: {}, thresholds: T, now: tomorrow, limits: { perRun: 50, perDay: 500 }, key, send: flaky });
  assert.equal(calls, 7);
  assert.equal(campaigns.list().find((x) => x.id === c2.id)!.failed, 1);
});

test('campaign: decisions are pure and match the rules (validation, solo owner, suppression timing, hashing, tokens)', async () => {
  assert.deepEqual(validateCampaign({ subject: 'Hi', body: 'short', audience: 'everyone' }).length, 3);
  assert.ok(validateCampaign({ subject: 'Line\nbreak', body: 'Turime naujų patiekalų.', audience: 'all' }).some((m) => /one line/.test(m)));
  const base = { id: 'c', subject: 's', body: 'b', audience: 'all' as const, state: 'draft' as const, createdBy: 'o', createdAt: NOW, dryRunAt: NOW, dryRunCount: 3, approvedBy: null, approvedAt: null };
  assert.equal(approveCampaign(base, { by: 'o', role: 'owner', mode: 'solo', firstEver: true, now: NOW }).ok, true, 'a single owner approves their own campaign after the dry run');
  assert.equal(approveCampaign({ ...base, dryRunCount: 0 }, { by: 'x', role: 'owner', mode: 'team', firstEver: false, now: NOW }).ok, false);
  assert.equal(batchSize(10, 299, { perRun: 50, perDay: 300 }), 1);
  assert.equal(isSuppressed('2026-01-02T00:00:00Z', '2026-01-01T00:00:00Z'), true);
  assert.equal(isSuppressed('2026-01-02T00:00:00Z', '2026-01-03T00:00:00Z'), false);
  assert.equal(await emailHash(' Ana@X.lt '), emailHashSync('ana@x.lt'));
  const key = await unsubscribeKey('k'.repeat(40));
  const t = await unsubscribeToken(key, 'contact-1', 'camp-1');
  assert.deepEqual(await verifyUnsubscribeToken(key, t), { contactId: 'contact-1', campaignId: 'camp-1' });
  assert.equal(await verifyUnsubscribeToken(await unsubscribeKey('other-secret-xxxxxxxxxxxxxxxx'), t), null);
  assert.equal(await verifyUnsubscribeToken(key, '<script>'), null);
});

test('campaign: a hard bounce suppresses the address so it is never tried again; a temporary failure does not', async () => {
  const { contacts, campaigns } = fresh();
  const gone = person(contacts, 'Gone', 'gone@x.lt', 'granted');
  const busy = person(contacts, 'Busy', 'busy@x.lt', 'granted');
  const c = campaigns.create({ subject: 'Naujas meniu', body: 'Turime naujų patiekalų, užsukite.', audience: 'all', by: 'staff1', now: NOW });
  campaigns.dryRun(c.id, { stats: {}, thresholds: T, now: NOW });
  campaigns.approve(c.id, { by: 'owner', role: 'owner', mode: 'team', now: NOW });
  const key = await unsubscribeKey('secret-for-tests-0123456789abcdef');
  const send = async (r: Recipient) => (r.contactId === gone.id ? { ok: false as const, state: 'failed' as const, error: '550 mailbox unavailable', permanent: true } : { ok: false as const, state: 'uncertain' as const, error: 'timeout' });
  await campaigns.sendBatch(c.id, { stats: {}, thresholds: T, now: later(1), limits: { perRun: 50, perDay: 300 }, key, send });
  assert.ok(campaigns.suppressedAt('gone@x.lt'), 'the bounced address is suppressed');
  assert.equal(campaigns.suppressedAt('busy@x.lt'), null, 'a timeout is not a bounce');
  const c2 = campaigns.create({ subject: 'Antras laiškas', body: 'Dar viena žinutė visiems.', audience: 'all', by: 'staff1', now: NOW });
  const dry = campaigns.dryRun(c2.id, { stats: {}, thresholds: T, now: later(2) });
  assert.deepEqual([dry.count, dry.excluded.suppressed], [1, 1]);
  void busy;
});

test('campaign: suppressions cannot be edited or deleted', () => {
  const { engine, campaigns } = fresh();
  campaigns.suppress('ana@x.lt', 'staff', 'owner', NOW);
  assert.throws(() => engine.db.prepare('DELETE FROM eng_suppressions').run(), /append-only/);
  assert.throws(() => engine.db.prepare("UPDATE eng_suppressions SET reason = 'x'").run(), /append-only/);
});
