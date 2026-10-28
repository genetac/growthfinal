/**
 * Copy to a fresh extracted Node kit (with the engagement engine in src/lib/engagement), together with
 * prisma-shim.mjs and shim-db.mjs, and run with `node --import tsx node-engagement.mts`.
 *
 * It exercises the kit's real engagement modules (runtime, loyalty, retention, crm) on the kit's real SQLite
 * schema. Prisma itself is replaced by prisma-shim.mjs: that is a stand-in for the calls these modules make,
 * not proof that the kit runs on the real Prisma query engine.
 */
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { registerHooks } from 'node:module';
import { createShim } from './prisma-shim.mjs';

const scratch = mkdtempSync(join(tmpdir(), 'growth-engagement-contract-'));
process.env.DATABASE_URL = 'file:' + join(scratch, 'custom.db');
process.env.CLIENT_DATA_DIR = scratch;
process.env.APP_SECRET_KEY = randomBytes(32).toString('hex');
const { db: stand, sql } = createShim(join(scratch, 'custom.db'), new URL('./db/seed.sql', import.meta.url));
// REAL_PRISMA_DIR: a folder with @prisma/client generated from the kit's schema with engineType "client" and
// @prisma/adapter-libsql installed (see README.md). The kit's modules then run on the real Prisma Client against the same
// SQLite file instead of the stand-in. Without it the stand-in is used and the output says so.
let realPrisma = false, shim = stand;
if (process.env.REAL_PRISMA_DIR) {
  const { createRequire } = await import('node:module');
  const req = createRequire(join(process.env.REAL_PRISMA_DIR, 'package.json'));
  const { PrismaClient } = req('@prisma/client');
  const { PrismaLibSQL } = req('@prisma/adapter-libsql');
  shim = new PrismaClient({ adapter: new PrismaLibSQL({ url: 'file:' + join(scratch, 'custom.db') }) });
  realPrisma = true;
}
(globalThis as unknown as { __shimDb: unknown }).__shimDb = shim;
registerHooks({
  resolve(specifier, context, next) {
    if (/^\.\/db(\.ts)?$/.test(specifier) && /\/src\/lib\//.test(context.parentURL ?? '')) return { url: new URL('./shim-db.mjs', import.meta.url).href, shortCircuit: true };
    return next(specifier, context);
  },
});

const { runtime, bootReport, backfillContactsFromKit, eligibleFor, POINTS_PROGRAM, STAMPS_PROGRAM } = await import('./src/lib/engagement-runtime');
const loyalty = await import('./src/lib/loyalty');
const { runRetention, eraseMember } = await import('./src/lib/retention');
const { findDormantCustomers } = await import('./src/lib/crm');
const { checkAccount, blueprintFor, keypairFromSeed, signEnvelope, b64url } = await import('./src/lib/engagement/packages/engagement-core/src/index');
const { importEngagementConfig, importConfigFileIfPresent, ConfigImportError } = await import('./src/lib/engagement-config');

const checks: string[] = [];
const ok = (name: string) => checks.push(name);
const at = (iso: string) => new Date(iso);

// ---- a small restaurant: users, menu, legacy loyalty, orders ------------------------------------------------------------
const cat = sql.prepare('SELECT id FROM "Category" LIMIT 1').get() as { id: string };
const mk = (id: string, name: string, price: number) => sql.prepare('INSERT INTO "MenuItem" (id, categoryId, name, price) VALUES (?,?,?,?)').run(id, cat.id, name, price);
mk('m-food', 'Hummus su duona', 6.25); mk('m-wine', 'Raudonasis vynas', 8.7); mk('m-beer', 'Alus Švyturys', 3.5); mk('m-juice', 'Obuolių sultys', 2.5);
const user = (id: string, email: string, name: string, phone = '') => sql.prepare('INSERT INTO "User" (id, email, name, phone, createdAt, updatedAt) VALUES (?,?,?,?,?,?)').run(id, email, name, phone, Date.parse('2026-01-01T10:00:00Z'), Date.parse('2026-01-01T10:00:00Z'));
user('u1', 'Ana@Example.lt', 'Ana', ''); user('u2', 'beata@example.lt', 'Beata', '861111111'); user('u3', 'child-free@example.lt', 'Carl');
const order = (id: string, o: Record<string, unknown>) => {
  const row = { number: 'AC-' + id, trackToken: 't' + id, type: 'pickup', status: 'completed', customerName: 'x', phone: '', email: '', itemsJson: '[]', total: 0, paymentStatus: 'paid', userId: null, marketingConsent: 0, createdAt: Date.parse('2026-02-01T12:00:00Z'), updatedAt: Date.now(), paidAt: Date.parse('2026-02-01T12:05:00Z'), ...o };
  const keys = Object.keys(row);
  sql.prepare(`INSERT INTO "Order" (id, ${keys.map((k) => `"${k}"`).join(',')}) VALUES (?, ${keys.map(() => '?').join(',')})`).run(id, ...Object.values(row) as never[]);
};
const lines = (...l: [string, string, number, number][]) => JSON.stringify(l.map(([id, name, price, qty]) => ({ id, name, price, qty })));
order('o1', { userId: 'u1', customerName: 'Ana', email: 'ana@example.lt', total: 12.5, itemsJson: lines(['m-food', 'Hummus su duona', 6.25, 2]) });
order('o2', { userId: 'u1', customerName: 'Ana', email: 'ana@example.lt', total: 30, itemsJson: lines(['m-food', 'Hummus su duona', 6.25, 2], ['m-wine', 'Raudonasis vynas', 8.7, 2]) });
order('o3', { userId: 'u1', customerName: 'Ana', email: 'ana@example.lt', total: 3.5, itemsJson: lines(['m-beer', 'Alus Švyturys', 3.5, 1]) });
order('o4', { customerName: 'Jonas', phone: '+370 688 88888', total: 8.75, itemsJson: lines(['m-food', 'Hummus su duona', 6.25, 1], ['m-juice', 'Obuolių sultys', 2.5, 1]), createdAt: Date.parse('2026-03-01T12:00:00Z'), paidAt: Date.parse('2026-03-01T12:05:00Z') });
order('o5', { customerName: 'Jonas', phone: '868888888', email: 'jonas@example.lt', total: 6.25, itemsJson: lines(['m-food', 'Hummus su duona', 6.25, 1]), marketingConsent: 1, createdAt: Date.parse('2026-03-02T12:00:00Z'), paidAt: Date.parse('2026-03-02T12:05:00Z') });
order('o6', { customerName: 'Ruta', phone: '868888888', email: 'ruta@example.lt', total: 5, itemsJson: lines(['m-food', 'x', 5, 1]), createdAt: Date.parse('2026-03-03T12:00:00Z') });
// legacy loyalty for u2: 40 points, 2 stamps, a log that adds up, one unused voucher
sql.prepare('INSERT INTO "LoyaltyProfile" (id, userId, points, lifetimePoints, stamps, totalStamps, createdAt, updatedAt) VALUES (?,?,?,?,?,?,?,?)').run('lp2', 'u2', 40, 90, 2, 5, Date.now(), Date.now());
sql.prepare('INSERT INTO "LoyaltyTransaction" (id, profileId, type, points, orderId, note, createdAt) VALUES (?,?,?,?,?,?,?)').run('lt1', 'lp2', 'earn', 90, 'old1', 'x', Date.parse('2026-01-05T10:00:00Z'));
sql.prepare('INSERT INTO "LoyaltyTransaction" (id, profileId, type, points, orderId, note, createdAt) VALUES (?,?,?,?,?,?,?)').run('lt2', 'lp2', 'redeem', -50, null, 'x', Date.parse('2026-01-06T10:00:00Z'));
const drink = sql.prepare("SELECT id, pointsCost FROM \"Reward\" WHERE name = 'Nemokamas gėrimas'").get() as { id: string; pointsCost: number };
sql.prepare('INSERT INTO "RewardRedemption" (id, profileId, rewardId, pointsSpent, code, status, createdAt) VALUES (?,?,?,?,?,?,?)').run('rr1', 'lp2', drink.id, 50, 'ALMA-OLD1-OLD2', 'issued', Date.parse('2026-01-06T10:00:00Z'));
sql.prepare("INSERT INTO \"Setting\" (key, value, updatedAt) VALUES ('loyalty', ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify({ enabled: true, pointsPerEuro: 1, stampGoal: 8, welcomeBonus: 6 }), Date.now());

// ---- boot: contacts, then the old tables onto the ledger --------------------------------------------------------------
const { engine, contacts } = await runtime();
const boot = (await bootReport())!;
assert.ok(boot.migration, 'the legacy tables were found and carried over');
assert.equal(boot.migration!.pointsCarried, 40);
assert.equal(boot.migration!.stampsCarried, 2);
assert.equal(boot.migration!.vouchersOutstanding, 1);
assert.deepEqual(boot.migration!.mismatches.map((m) => m.profileId), [], 'the log adds up');
assert.equal(boot.contacts.review, 1, 'the order that shares Jonas\'s phone but has another e-mail is left for a person');
assert.equal(contacts.reviewList().length, 1);
assert.equal(contacts.forLink('order', 'o6'), undefined, 'the ambiguous order is not linked');
assert.equal(contacts.forLink('order', 'o4')!.id, contacts.forLink('order', 'o5')!.id, 'phone-only and e-mail orders of the same person share one contact');
assert.equal(contacts.list().length, 4, 'Ana, Beata, Carl, Jonas');
ok('boot: contacts built, ambiguous order held back, legacy balance carried');

const u2 = await loyalty.contactForUser('u2');
const view2 = await loyalty.memberView('u2');
assert.deepEqual([view2.profile!.points, view2.profile!.stamps, view2.needsReconfirm, view2.enrolled], [40, 2, true, true]);
assert.equal(view2.redemptions.find((r) => r.code === 'ALMA-OLD1-OLD2')!.status, 'issued');
const legacyUse = await loyalty.markRedemptionUsed('alma-old1-old2', 'staff');
assert.equal(legacyUse.status, 'used');
assert.equal((await loyalty.memberView('u2')).profile!.points, 40, 'an old voucher is marked used without taking points twice');
await assert.rejects(loyalty.markRedemptionUsed('ALMA-OLD1-OLD2'), /jau panaudotas/);
ok('legacy: balance, stamps and the unused voucher survive; using it deducts nothing');

// the migration is idempotent: a second boot adds nothing
const again = await backfillContactsFromKit();
assert.equal(again.created, 0);
assert.equal(engine.db.prepare('SELECT COUNT(*) AS c FROM eng_entries WHERE kind = \'opening\'').get().c, 2);
ok('rerun changes nothing');

// ---- enrolment: consent and an adult --------------------------------------------------------------------------------
const before = await loyalty.memberView('u1');
assert.equal(before.needsEnrolment, true);
await assert.rejects(loyalty.enrolMember('u1', { consent: false, adultConfirmed: true }), /sutikimo/);
await assert.rejects(loyalty.enrolMember('u1', { consent: true, adultConfirmed: false }), /18/);
assert.equal((await loyalty.awardForOrder({ id: 'o1', userId: 'u1', total: 12.5, number: 'AC-o1', itemsJson: lines(['m-food', 'x', 6.25, 2]) } as never)), null, 'no account, no points');
const enrolled = await loyalty.enrolMember('u1', { consent: true, adultConfirmed: true });
assert.ok(enrolled.pointsAccountId);
assert.equal((await loyalty.memberView('u1')).profile!.points, 6, "welcome bonus");
await loyalty.enrolMember('u1', { consent: true, adultConfirmed: true });
assert.equal((await loyalty.memberView('u1')).profile!.points, 6, "enrolling twice grants nothing twice");
ok('enrolment: refused without consent or the adult confirmation; welcome bonus once');

// ---- earning: only the eligible part of an order --------------------------------------------------------------------
const o = (id: string) => shim.order.findUniqueOrThrow({ where: { id } });
const e2 = await eligibleFor(await o('o2'));
assert.deepEqual([e2.eligibleMinor, e2.totalMinor, e2.restrictedSeen], [1250, 3000, true]);
assert.deepEqual(await loyalty.awardForOrder(await o('o1')), { points: 12, stamps: 1 });
assert.equal(await loyalty.awardForOrder(await o('o1')), null, 'the same order never awards twice');
assert.deepEqual(await loyalty.awardForOrder(await o('o2')), { points: 12, stamps: 1 }, 'wine is left out: 12.50 of 30.00 earns');
assert.equal(await loyalty.awardForOrder(await o('o3')), null, 'an order of only beer earns neither a point nor a stamp');
assert.equal((await loyalty.memberView('u1')).profile!.points, 6 + 12 + 12);
assert.equal((await eligibleFor({ ...(await o('o1')), itemsJson: '{not json' })).eligibleMinor, 0, 'unreadable items earn nothing');
ok('earning: alcohol never earns; an all-alcohol order earns nothing; replays are no-ops');

// ---- refunds ---------------------------------------------------------------------------------------------------------
const u1Points = engine.accountsOfSubject((await loyalty.contactForUser('u1')).id).find((a) => a.programKey === 'points')!;
const spent = await loyalty.redeemReward('u1', drink.id, 'k-first');
assert.equal(spent.status, 'issued');
assert.match(spent.code, /^ALMA-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
assert.equal((await loyalty.redeemReward('u1', drink.id, 'k-first')).id, spent.id, 'the same key returns the same voucher');
const used = await loyalty.markRedemptionUsed(spent.code, 'staff1');
assert.equal(used.status, 'used');
const refund = await loyalty.reverseForOrder('o1', 'admin');
assert.deepEqual([refund.reversed, refund.unrecovered], [1, 12], 'the stamp comes back; the 12 points were already spent on the voucher, so 12 are left for the owner to decide');
assert.equal((await loyalty.reverseForOrder('o1', 'admin')).reversed, 0, 'repeating a refund takes nothing twice');
assert.equal(engine.openAttention().filter((a) => a.kind === 'unrecovered_refund').length, 1, 'and the owner is asked once');
for (const a of engine.db.prepare('SELECT id FROM eng_accounts').all() as { id: string }[]) assert.deepEqual(checkAccount({ ...engine.history(a.id), shortfall: 'block' }), [], 'books balance for ' + a.id);
ok('redeem → voucher → used; refund after spend is applied once and the books balance');

// ---- concurrency: one set of points, five taps -------------------------------------------------------------------------
user('u4', 'dora@example.lt', 'Dora');
await loyalty.enrolMember('u4', { consent: true, adultConfirmed: true });
const d4 = await loyalty.contactForUser('u4');
const a4 = engine.accountsOfSubject(d4.id).find((a) => a.programKey === 'points')!;
engine.run(a4.id, { type: 'earn', key: 'seed', amount: 30, sourceType: 'test', sourceId: 'seed' });
const race = await Promise.allSettled(Array.from({ length: 5 }, (_, i) => loyalty.redeemReward('u4', drink.id, 'tap-' + i)));
assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
assert.equal(engine.history(a4.id).account.held, 30);
ok('five simultaneous redemptions of the same points: exactly one voucher');

// ---- vouchers nobody uses give the points back ------------------------------------------------------------------------
assert.equal(engine.lapseRedemptions(new Date(Date.now() + 31 * 86_400_000).toISOString()), 1);
assert.equal(engine.history(a4.id).account.held, 0);
assert.equal((await loyalty.memberView('u4')).profile!.points, 36, 'the 30 points set aside come back, plus the 6 welcome points');
ok('an unused voucher returns its points by itself');

// ---- rewards that may not exist ----------------------------------------------------------------------------------------
await shim.reward.create({ data: { name: 'Taurė vyno', description: '', pointsCost: 10, active: true } });
const wine = (await shim.reward.findMany({ where: { name: 'Taurė vyno' } }))[0];
await assert.rejects(loyalty.redeemReward('u4', wine.id), /Alkoholio ir tabako/);
ok('an alcohol reward cannot be redeemed');

// ---- a phone customer enrolled by staff earns; consent and erasure -------------------------------------------------
const jonas = contacts.forLink('order', 'o5')!;
assert.equal((await loyalty.awardForOrder(await o('o4'))), null, 'not enrolled: nothing');
await loyalty.enrolMember(null, { contactId: jonas.id, consent: true, adultConfirmed: true, by: 'staff1' });
assert.deepEqual(await loyalty.awardForOrder(await o('o4')), { points: 8, stamps: 1 });
assert.deepEqual(await loyalty.awardForOrder(await o('o5')), { points: 6, stamps: 1 });
assert.equal(contacts.canContact(jonas.id, 'marketing_email'), true, 'his order-form tick became a consent record');
ok('guest: staff enrol a phone customer, then phone and e-mail orders earn on one account');

user('u5', 'push@example.lt', 'Pushy');
sql.prepare('INSERT INTO "PushSubscription" (id, endpoint, p256dh, auth, audience, userId, createdAt) VALUES (?,?,?,?,?,?,?)').run('ps1', 'https://push.example/1', 'p', 'a', 'customer', 'u5', Date.now());
sql.prepare('INSERT INTO "Order" (id, number, type, status, customerName, phone, email, itemsJson, total, userId, createdAt, updatedAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run('o9', 'AC-9', 'pickup', 'completed', 'Pushy', '', 'push@example.lt', '[]', 5, 'u5', Date.parse('2025-01-01T00:00:00Z'), Date.now());
await backfillContactsFromKit();
const c5 = contacts.forUser('u5')!;
assert.equal(contacts.canContact(c5.id, 'push'), true, 'an existing subscription is recorded as consent');
let dormant = await findDormantCustomers(30);
assert.equal(dormant.find((d) => d.userId === 'u5')!.hasPush, true);
contacts.recordConsent(c5.id, 'push', 'withdrawn', { version: 'v', source: 'member-page', at: new Date().toISOString() });
dormant = await findDormantCustomers(30);
assert.equal(dormant.find((d) => d.userId === 'u5')!.hasPush, false, 'withdrawal is honoured at send time even though the subscription remains');
ok('win-back: push consent is checked when the campaign runs');

// ---- marketing e-mail (KIT-CRM-2): off by default, consent checked at send time, one-click unsubscribe ------------------
{
  const mk = await import('./src/lib/marketing-email');
  const { setSetting } = await import('./src/lib/settings');
  process.env.SITE_URL = 'https://client.example';
  assert.equal((await mk.marketingSettings()).enabled, false);
  await assert.rejects(mk.setMarketingSettings({ enabled: true, senderName: 'Alma Chaab', postalAddress: 'Didžioji g. 25, Kėdainiai' }, 'staff1', 'staff'), /savininkas/);
  await assert.rejects(mk.setMarketingSettings({ enabled: true, senderName: 'Alma Chaab', postalAddress: '' }, 'owner', 'owner'), /pašto adresą/);
  await setSetting('email', { enabled: true, host: 'smtp.example', port: 465, secure: true, user: 'news@client.example', pass: 'controlled', from: '', fromName: 'Alma Chaab', notifyEmail: '' });
  // Phase 9 / D4: configured but never really tested, so newsletters stay off and the checklist says what is missing.
  await assert.rejects(mk.setMarketingSettings({ enabled: true, senderName: 'Alma Chaab', postalAddress: 'Didžioji g. 25, Kėdainiai' }, 'owner', 'owner'), /bandomąjį laišką/);
  assert.deepEqual((await mk.marketingReadiness()).items.filter((i) => i.required && !i.ok).map((i) => i.key), ['real_test', 'sender', 'postal_address'], 'a refused switch-on saves nothing');
  await mk.setMarketingSettings({ senderName: 'Alma Chaab', postalAddress: 'Didžioji g. 25, Kėdainiai' }, 'owner', 'owner');
  const before = await mk.marketingReadiness();
  assert.deepEqual([before.ready, before.items.filter((i) => i.required && !i.ok).map((i) => i.key)], [false, ['real_test']]);
  assert.ok(!JSON.stringify(before).includes('controlled'), 'the checklist never shows the password');
  // A real test message that went through these settings, recorded as the kit records it.
  const svc = await (await import('./src/lib/mail-services')).smtpFor('newsletter');
  const { createHash } = await import('node:crypto');
  await setSetting('engagement:newsletter-verified', { fingerprint: createHash('sha256').update([svc!.host, svc!.port, svc!.user, svc!.from].join('|')).digest('hex'), at: new Date().toISOString(), to: 'owner@client.example', by: 'owner' });
  assert.equal((await mk.marketingReadiness()).ready, true);
  await mk.setMarketingSettings({ enabled: true, senderName: 'Alma Chaab', postalAddress: 'Didžioji g. 25, Kėdainiai', perRun: 50, perDay: 300 }, 'owner', 'owner');
  const sentTo: { to: string; html: string; headers: Record<string, string> }[] = [];
  mk.setMarketingTransport(async (to, msg) => { sentTo.push({ to, html: msg.html, headers: msg.headers }); return { ok: true, receipt: 'r' + sentTo.length }; });
  const { campaigns } = await runtime();
  const c = campaigns.create({ subject: 'Rudens meniu', body: 'Turime naujų patiekalų.\n<b>nauja</b>', audience: 'all', by: 'staff1', now: new Date().toISOString() });
  const dry = campaigns.dryRun(c.id, { stats: await mk.contactStats(), thresholds: blueprintFor('restaurant').segments, now: new Date().toISOString() });
  assert.ok(dry.count >= 1, 'Jonas ticked the newsletter box');
  assert.equal(campaigns.approve(c.id, { by: 'staff2', role: 'staff', mode: 'team', now: new Date().toISOString() }).ok, false, 'the first campaign needs the owner');
  assert.equal(campaigns.approve(c.id, { by: 'owner', role: 'owner', mode: 'team', now: new Date().toISOString() }).ok, true);
  const r = await mk.sendCampaignBatch(c.id);
  assert.equal(r.sent, dry.count);
  const jonasMail = sentTo.find((m) => m.to === 'jonas@example.lt')!;
  assert.ok(jonasMail, 'Jonas got it');
  assert.ok(!jonasMail.html.includes('<b>nauja</b>') && jonasMail.html.includes('&lt;b&gt;nauja&lt;/b&gt;'), 'text body, never markup');
  assert.ok(jonasMail.html.includes('Didžioji g. 25, Kėdainiai'));
  assert.equal(jonasMail.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  const token = new URL(jonasMail.headers['List-Unsubscribe'].slice(1, -1)).searchParams.get('t')!;
  assert.deepEqual(await mk.unsubscribe(token), { ok: true, already: false });
  assert.equal(contacts.canContact(contacts.forLink('order', 'o5')!.id, 'marketing_email'), false);
  const c2 = campaigns.create({ subject: 'Žiemos meniu', body: 'Turime naujų patiekalų žiemai.', audience: 'all', by: 'staff1', now: new Date().toISOString() });
  const dry2 = campaigns.dryRun(c2.id, { stats: await mk.contactStats(), thresholds: blueprintFor('restaurant').segments, now: new Date().toISOString() });
  assert.equal(dry2.count, dry.count - 1, 'after unsubscribing, Jonas is left out');
  // mail services set up by hand: presets, encrypted keys, test message, separate newsletter service, hard bounces
  const ms = await import('./src/lib/mail-services');
  await assert.rejects(ms.saveMailService('main', { preset: 'brevo', user: 'me@x.lt', enabled: true }, 'staff1', 'staff'), /savininkas/);
  await assert.rejects(ms.saveMailService('main', { preset: 'custom', host: 'mail.client.example', port: 25, user: 'x', pass: 'p', enabled: true }, 'owner', 'owner'), /25 prievadas/);
  const v = await ms.saveMailService('main', { preset: 'brevo', user: 'login@smtp-brevo.com', pass: 'xsmtpsib-secret-key', from: 'news@client.example', fromName: 'Alma Chaab', enabled: true }, 'owner', 'owner');
  assert.deepEqual([v.main.preset, v.main.host, v.main.port, v.main.passwordSet], ['brevo', 'smtp-relay.brevo.com', 587, true]);
  assert.ok(!JSON.stringify(v).includes('xsmtpsib-secret-key'), 'the key is never sent back');
  const raw = JSON.parse((sql.prepare("SELECT value FROM \"Setting\" WHERE key = 'email'").get() as { value: string }).value);
  assert.notEqual(raw.pass, 'xsmtpsib-secret-key', 'the key is stored encrypted');
  await ms.saveMailService('main', { preset: 'brevo', user: 'login@smtp-brevo.com', pass: '', from: 'news@client.example', enabled: true }, 'owner', 'owner');
  assert.equal((await ms.smtpFor('main'))!.pass, 'xsmtpsib-secret-key', 'an empty password keeps the saved one');
  const recorded: { host: string; to: string; headers: Record<string, string> }[] = [];
  ms.setMailTransportForTests(async (cfg, m) => { recorded.push({ host: cfg.host, to: m.to, headers: m.headers }); return m.to === 'bounce@example.lt' ? { ok: false, state: 'failed', error: '550 5.1.1 mailbox unavailable' } : { ok: true, receipt: 'r' }; });
  assert.equal((await ms.testMailService('main', 'owner@client.example', 'owner', 'owner')).ok, true);
  assert.equal(recorded[0].host, 'smtp-relay.brevo.com');
  await ms.saveMailService('newsletter', { useMain: false, preset: 'postmark', user: 'tok', pass: 'tok', from: 'news@client.example', enabled: true }, 'owner', 'owner');
  mk.setMarketingTransport(null);
  user('u9', 'bounce@example.lt', 'Bounce');
  const c9 = await loyalty.contactForUser('u9');
  contacts.recordConsent(c9.id, 'marketing_email', 'granted', { version: 'v', source: 'staff:owner', at: new Date().toISOString() });
  const c3 = campaigns.create({ subject: 'Pavasario meniu', body: 'Turime naujų patiekalų pavasariui.', audience: 'all', by: 'staff1', now: new Date().toISOString() });
  campaigns.dryRun(c3.id, { stats: await mk.contactStats(), thresholds: blueprintFor('restaurant').segments, now: new Date().toISOString() });
  assert.equal(campaigns.approve(c3.id, { by: 'staff2', role: 'staff', mode: 'team', now: new Date().toISOString() }).ok, true);
  recorded.length = 0;
  await mk.sendCampaignBatch(c3.id);
  const b = recorded.find((r) => r.to === 'bounce@example.lt')!;
  assert.deepEqual([b.host, b.headers['X-PM-Message-Stream']], ['smtp.postmarkapp.com', 'broadcast'], 'newsletters go through their own service on the broadcast stream');
  assert.ok(campaigns.suppressedAt('bounce@example.lt'), 'a hard bounce blocks the address');
  ms.setMailTransportForTests(null);
  await mk.setMarketingSettings({ enabled: false }, 'owner', 'owner');
  await assert.rejects(mk.sendCampaignBatch(c2.id), /išjungti/);
  assert.deepEqual(await mk.sendDueCampaigns(), { enabled: false, campaigns: [] });
  mk.setMarketingTransport(null);
  ok('marketing e-mail: owner switches it on; first campaign needs the owner; text body; one-click unsubscribe is honoured; nothing goes out while off');
  ok('mail services: owner only; presets fill the connection; keys encrypted and never shown; test message; separate newsletter service; hard bounces blocked');
}


// ---- a signed configuration from Growth OS ---------------------------------------------------------------------------
const seed = Uint8Array.from({ length: 32 }, (_, i) => 40 + i);
const pair = await keypairFromSeed(seed);
const makePayload = (version: number, blueprintId = 'bp-1', perEuro = 2) => {
  const bp = blueprintFor('restaurant', { mode: 'team' });
  const [points, stamps] = structuredClone(bp.programs);
  points.rules[0] = { ...points.rules[0], award: { type: 'rate', amount: perEuro, perMinor: 100 } };
  points.expiry = { mode: 'after_days', days: 365 };
  stamps.rewards[0].cost = 4;
  stamps.rewards[0].name = 'Patiekalas dovanų už pilną kortelę';
  points.rewards = [{ key: 'hot-drink', name: version >= 2 ? 'Kava arba arbata dovanų' : 'Kava dovanų', cost: 30, stock: null, perMemberLimit: null, fulfilment: 'counter', approvalAbove: null }];
  return { schema: 1 as const, kind: 'engagement-config' as const, issuedAt: '2026-10-28T09:00:00.000Z', source: { intakeId: 'intake-1', blueprintId, version }, businessType: 'restaurant', programs: [points, stamps], segments: { regularCount: 3, atRiskDays: 20, lapsedDays: 40 }, restrictedKeywords: ['arakas'], regulatedConfirmation: null };
};
delete process.env.ENGAGEMENT_CONFIG_PUBLIC_KEY;
await assert.rejects(importEngagementConfig(await signEnvelope(makePayload(1), seed), 'owner'), /no verification key/);
process.env.ENGAGEMENT_CONFIG_PUBLIC_KEY = b64url(pair.publicKeyRaw);
const env1 = await signEnvelope(makePayload(1), seed);
const tampered = JSON.parse(JSON.stringify(env1)); tampered.payload.programs[0].approvals.adjustFreeUpTo = 99999;
await assert.rejects(importEngagementConfig(tampered, 'owner'), (e: unknown) => e instanceof ConfigImportError && /could not be verified/.test(e.message));
const stranger = await signEnvelope(makePayload(1), Uint8Array.from({ length: 32 }, (_, i) => 90 - i));
await assert.rejects(importEngagementConfig(stranger, 'owner'), ConfigImportError);
const award0 = engine.config(POINTS_PROGRAM).rules[0].award as { amount: number; perMinor: number };
assert.equal((award0.amount * 100) / award0.perMinor, 1, 'nothing changed by the refused files: still 1 point per euro');
const imp = await importEngagementConfig(env1, 'owner');
assert.equal(imp.replay, false);
assert.deepEqual(engine.config(POINTS_PROGRAM).rules, makePayload(1).programs[0].rules, 'the kit\'s rules are exactly the imported rules');
assert.deepEqual(engine.config(POINTS_PROGRAM).expiry, { mode: 'after_days', days: 365 });
assert.equal((await importEngagementConfig(env1, 'owner')).replay, true, 'importing the same file again changes nothing');
await assert.rejects(importEngagementConfig(await signEnvelope(makePayload(1, 'bp-1', 3), seed), 'owner'), /not newer/);
await assert.rejects(importEngagementConfig(await signEnvelope(makePayload(2, 'someone-elses'), seed), 'owner'), /different business/);
await importEngagementConfig(await signEnvelope(makePayload(2, 'bp-1', 2), seed), 'owner');
const rates = await (await import('./src/lib/engagement-runtime')).displayRates();
assert.deepEqual(rates, { pointsPerEuro: 2, stampGoal: 4, stampRewardName: 'Patiekalas dovanų už pilną kortelę' });
{
  // reward wording: the program file's rewards appear in the kit catalogue; a later file renames only what nobody renamed here
  const rt = await import('./src/lib/engagement-runtime');
  const cfgReward = await shim.reward.findUnique({ where: { id: 'cfg-hot-drink' } });
  assert.equal(cfgReward?.name, 'Kava arba arbata dovanų', 'version 2 renamed the reward the kit had not touched');
  await shim.reward.update({ where: { id: 'cfg-hot-drink' }, data: { name: 'Mūsų kava' } });
  await rt.refreshPrograms();
  assert.equal((await shim.reward.findUnique({ where: { id: 'cfg-hot-drink' } }))?.name, 'Mūsų kava', 'a name the staff chose is kept');
  await rt.setStampRewardName('Nemokamas falafelis', 'staff1');
  assert.equal((await rt.displayRates()).stampRewardName, 'Nemokamas falafelis');
  assert.equal((await loyalty.memberView('u1')).stampRewardName, 'Nemokamas falafelis');
  await assert.rejects(rt.setStampRewardName('Taurė vyno', 'staff1'), /Alkoholis/);
  await assert.rejects(rt.setStampRewardName('10 € grynaisiais', 'staff1'), /pinigai/);
  assert.match(String(await rt.rewardNameProblem('Loterijos bilietas')), /loterijos/i);
  await rt.setStampRewardName(null, 'staff1');
  assert.equal((await rt.displayRates()).stampRewardName, 'Patiekalas dovanų už pilną kortelę', 'clearing the own name returns to the program file');
  ok('reward wording: program-file rewards reach the catalogue; staff renames survive later files; no alcohol, cash or draws');
}
// a kit built for this client may carry the file itself; it is checked exactly like an upload
const filePath = join(scratch, 'engagement-config.json');
const fileEnv = await signEnvelope(makePayload(3, 'bp-1', 2), seed);
writeFileSync(filePath, JSON.stringify({ ...fileEnv, payload: { ...fileEnv.payload, restrictedKeywords: ['changed'] } }));
assert.equal((await importConfigFileIfPresent())!.outcome, 'refused', 'an edited file is refused');
writeFileSync(filePath, JSON.stringify(fileEnv));
assert.equal((await importConfigFileIfPresent())!.outcome, 'imported');
assert.equal((await importConfigFileIfPresent())!.outcome, 'unchanged');
user('u6', 'carl2@example.lt', 'Carl2');
await loyalty.enrolMember('u6', { consent: true, adultConfirmed: true });
order('o7', { userId: 'u6', customerName: 'Carl2', email: 'carl2@example.lt', total: 5, itemsJson: lines(['m-food', 'x', 5, 1]), createdAt: Date.parse('2026-04-01T12:00:00Z'), paidAt: Date.parse('2026-04-01T12:05:00Z') });
assert.deepEqual(await loyalty.awardForOrder(await o('o7')), { points: 10, stamps: 1 }, 'the imported rate (2 points per euro) applies');
ok('signed configuration: refused when unsigned, tampered, for another business or older; accepted once; the kit\'s rules match the file');

// ---- the full stamp card ------------------------------------------------------------------------------------------------
const c6 = await loyalty.contactForUser('u6');
const stamps6 = engine.accountsOfSubject(c6.id).find((a) => a.programKey === 'stamps')!;
await assert.rejects(loyalty.redeemStampCard('u6'), /neužpildyta/);
engine.run(stamps6.id, { type: 'earn', key: 'more-stamps', amount: 3, sourceType: 'test', sourceId: 's' });
assert.equal((await loyalty.memberView('u6')).profile!.stampCardReady, true);
const card = await loyalty.redeemStampCard('u6', 'card-1');
assert.match(card.code, /^ALMA-/);
assert.equal((await loyalty.markRedemptionUsed(card.code)).status, 'used');
assert.equal(engine.history(stamps6.id).account.balance, 0);
ok('a full stamp card redeems once into a voucher');

// ---- tiers and referrals (VALUE-TIERS-3, VALUE-REFER-4): set by the owner, shown to the member ----------------------
const rt = await import('./src/lib/engagement-runtime');
await assert.rejects(rt.saveTierSettings({ enabled: true }, 'staff1', 'staff'), /savininkas/);
await assert.rejects(rt.saveTierSettings({ enabled: true, tiers: [{ name: 'Auksinis', threshold: 50 }, { name: 'Sidabrinis', threshold: 40 }] }, 'owner', 'owner'), /daugiau/);
await assert.rejects(rt.saveReferralSettings({ enabled: true, referrerAward: 0, refereeAward: 0 }, 'owner', 'owner'), /Bent viena/);
await rt.saveTierSettings({ enabled: true, basis: 'spend', tiers: [{ name: 'Sidabrinis', threshold: 20 }, { name: 'Auksinis', threshold: 100 }] }, 'owner', 'owner');
await rt.saveReferralSettings({ enabled: true, referrerAward: 30, refereeAward: 10, minEuro: 5, lapseDays: 60 }, 'owner', 'owner');
assert.equal((await runtime()).engine.config(POINTS_PROGRAM).ladder?.tiers[0].threshold, 2000, 'euros are stored as cents');
user('u17', 'vika@example.lt', 'Vika'); user('u18', 'tomas@example.lt', 'Tomas'); user('u19', 'ieva@example.lt', 'Ieva');
await loyalty.enrolMember('u17', { consent: true, adultConfirmed: true });
order('t1', { userId: 'u17', customerName: 'Vika', email: 'vika@example.lt', total: 25, itemsJson: lines(['m-food', 'Hummus su duona', 6.25, 4]) });
await loyalty.awardForOrder(await o('t1'));
const v17 = await loyalty.memberView('u17');
assert.equal(v17.tier?.name, 'Sidabrinis');
assert.deepEqual(v17.tier?.next, { name: 'Auksinis', missing: '75 €' });
const refCode = v17.referral!.code;
assert.match(refCode, /^ALM[2-9A-Z]{5}$/);
const p17 = () => engine.accountsOfSubject(c17.id).find((a) => a.programKey === 'points')!;
const c17 = await loyalty.contactForUser('u17');
const before17 = p17().balance;
const j18 = await loyalty.enrolMember('u18', { consent: true, adultConfirmed: true, referralCode: ' ' + refCode.toLowerCase() });
assert.deepEqual(j18.referral, { ok: true, state: 'joined' });
const c18 = await loyalty.contactForUser('u18');
const p18 = () => engine.accountsOfSubject(c18.id).find((a) => a.programKey === 'points')!;
const before18 = p18().balance;
order('t2', { userId: 'u18', customerName: 'Tomas', email: 'tomas@example.lt', total: 12.5, itemsJson: lines(['m-food', 'Hummus su duona', 6.25, 2]) });
const earned18 = (await loyalty.awardForOrder(await o('t2')))!.points;
assert.equal(await loyalty.awardForOrder(await o('t2')), null, 'replaying the order changes nothing');
assert.equal(p17().balance - before17, 30, 'the friend who shared the code is paid once');
assert.equal(p18().balance - before18, earned18 + 10, 'the new customer gets the order points and the welcome points');
assert.equal((await loyalty.memberView('u17')).referral!.made.filter((m) => m.state === 'rewarded').length, 1);
const rev = await loyalty.reverseForOrder('t2', 'staff');
assert.equal(rev.referralsReversed, 1);
assert.equal(p17().balance, before17, 'a refunded first order takes the referral points back');
assert.equal((await loyalty.enrolMember('u17', { consent: true, adultConfirmed: true, referralCode: refCode })).referral?.state, 'blocked', 'nobody refers themselves');
assert.deepEqual((await loyalty.enrolMember('u19', { consent: true, adultConfirmed: true, referralCode: 'NOPE2345' })).referral, { ok: false, refusal: 'unknown_code' });
assert.equal((await loyalty.memberView('u19')).profile !== null, true, 'a wrong code does not stop the joining');
ok('tiers and referrals: owner-only settings in euros; tier shown with what is missing; a referral pays each side once and is taken back on refund');

// ---- coverage map and decision D7 ---------------------------------------------------------------------------------------
{
  const cov = await rt.kitCoverage();
  const st = (c: typeof cov, f: string) => c.entries.find((e) => e.feature === f)?.status;
  assert.deepEqual([cov.businessType, st(cov, 'points'), st(cov, 'member_page'), st(cov, 'activity:visit:automatic')], ['restaurant', 'owner_setup', 'owner_setup', 'provider_work']);
  assert.equal(st(cov, 'newsletters'), 'owner_setup', 'newsletters are never ready before a real test send');
  const { setSetting, getSetting } = await import('./src/lib/settings');
  const saved = await getSetting('engagement:config');
  const bp = blueprintFor('beauty');
  bp.programs[0].ladder = { basis: 'spend_minor', windowDays: 365, downgrade: 'period_end', periodMonths: 12, tiers: [{ key: 'vip', name: 'VIP', rank: 1, threshold: 20000 }] };
  const tiersBefore = await rt.tierSettings(), refBefore = await rt.referralSettings();
  await setSetting('engagement:tiers', { ...tiersBefore, enabled: false }); await setSetting('engagement:referral', { ...refBefore, enabled: false });
  await setSetting('engagement:config', { programs: bp.programs, segments: bp.segments, restrictedKeywords: [], regulatedConfirmation: null, businessType: 'beauty', source: { intakeId: 'i', blueprintId: 'b', version: 9 }, coverage: { version: 1, providerTasks: [{ feature: 'activity:booking', task: 'Connect the salon booking system', price: 'custom quote' }] }, payloadSha256: 'f'.repeat(64), importedAt: new Date().toISOString(), importedBy: 'owner' });
  await rt.refreshPrograms();
  const pts = (await runtime()).engine.config(POINTS_PROGRAM);
  assert.deepEqual([pts.ladder, pts.referral], [null, null], 'D7: nothing from the file runs before the owner switches it on');
  const sug = await rt.importedSuggestions();
  assert.deepEqual([sug.tiers?.tiers[0], sug.referral?.referrerAward], [{ name: 'VIP', threshold: 200 }, 50]);
  const c2 = await rt.kitCoverage();
  assert.ok(c2.providerTasks.some((t) => t.task === 'Connect the salon booking system'));
  assert.deepEqual(['activity:booking:manual', 'activity:booking:automatic'].map((f) => st(c2, f)), ['owner_setup', 'provider_work'], 'bookings: staff record them; an automatic connection is provider work');
  const h = blueprintFor('health');
  await setSetting('engagement:config', { programs: h.programs.length ? h.programs : blueprintFor('restaurant').programs, segments: h.segments, restrictedKeywords: [], regulatedConfirmation: null, businessType: 'health', source: { intakeId: 'i', blueprintId: 'b', version: 10 }, payloadSha256: 'e'.repeat(64), importedAt: new Date().toISOString(), importedBy: 'owner' });
  await assert.rejects(rt.saveReferralSettings({ enabled: true, referrerAward: 10, refereeAward: 0 }, 'owner', 'owner'), /neprieinamos/);
  await setSetting('engagement:config', saved);
  await setSetting('engagement:tiers', tiersBefore); await setSetting('engagement:referral', refBefore);
  await rt.refreshPrograms();
  ok('coverage: restaurant kit view; newsletters not ready without a real test; imported tiers and referrals are suggestions (D7); unrecordable rules and file tasks listed; health referrals refused');
}

// ---- refunds and explanations (Phase 3) -------------------------------------------------------------------------------
{
  user('u31', 'refund@example.lt', 'Rasa');
  await loyalty.enrolMember('u31', { consent: true, adultConfirmed: true });
  order('rf1', { userId: 'u31', customerName: 'Rasa', email: 'refund@example.lt', total: 30, itemsJson: lines(['m-food', 'Hummus su duona', 6.25, 2], ['m-wine', 'Raudonasis vynas', 8.75, 2]) });
  const earned = (await loyalty.awardForOrder(await o('rf1')))!;
  const pts = () => loyalty.memberView('u31').then((v) => [v.profile!.points, v.profile!.stamps]);
  const [p0] = await pts();
  await assert.rejects(loyalty.refundOrder('rf1', { amountEuro: 31, reference: 'R-0', by: 'staff' }), /viršyti/);
  const r1 = await loyalty.refundOrder('rf1', { amountEuro: 10, reference: 'R-1', by: 'staff' });
  assert.equal(r1.full, false);
  assert.equal((await loyalty.refundOrder('rf1', { amountEuro: 10, reference: 'R-1', by: 'staff' })).replay, true);
  const [p1, s1] = await pts();
  assert.equal(p0 - p1, Math.floor(earned.points * Math.floor(1000 * 1250 / 3000) / 1250));
  assert.equal(s1, 1, 'the stamp stays on a partial refund');
  assert.equal((await loyalty.refundOrder('rf1', { amountEuro: 20, reference: 'R-2', by: 'staff' })).full, true);
  assert.deepEqual(await pts(), [p0 - earned.points, 0]);
  const x = await loyalty.explainOrder('rf1');
  assert.deepEqual([x.refunds.length, x.eligibleMinor, x.enrolled], [2, 1250, true]);
  assert.ok(x.reasons.some((r) => /Alkoholis/.test(r)));
  ok('refunds: partial refunds take back the eligible share, replays change nothing, a full refund takes points and stamp back; explanations say why');
}

// ---- activities staff record by hand (Phase 5) ------------------------------------------------------------------------
{
  user('u41', 'ona@example.lt', 'Ona Onaitė', '+37060012345');
  await loyalty.enrolMember('u41', { consent: true, adultConfirmed: true });
  const ona = (await loyalty.contactForUser('u41')).id;
  const when = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
  const pts = async () => (await loyalty.memberView('u41')).profile!.points;
  const found = await loyalty.findContacts('6001');
  assert.deepEqual(found.map((c) => [c.name, c.email, c.member]), [['Ona Onaitė', 'on***@example.lt', true]]);
  const p0 = await pts();
  const pv = await loyalty.previewActivity({ contactId: ona, kind: 'purchase', reference: 'Kasa 77', occurredAt: when(10), amountEuro: 15.5 }, 'staff1');
  assert.ok(pv.expected.length >= 1 && pv.total > 0);
  assert.equal(await pts(), p0, 'a preview changes nothing');
  const r = await loyalty.recordActivity({ contactId: ona, kind: 'purchase', reference: 'Kasa 77', occurredAt: when(10), amountEuro: 15.5 }, 'staff1');
  assert.equal(r.row.state, pv.needsApproval ? 'awaiting_approval' : 'recorded', 'it waits for approval exactly when the preview said so');
  if (r.approval) {
    assert.equal(await pts(), p0, 'nothing is earned before approval');
    const { engine } = await runtime();
    assert.equal(engine.decideRequest(r.approval.id, { by: 'staff1', approve: true, now: new Date().toISOString(), role: 'staff' }).ok, false, 'not by the person who asked');
    assert.ok(engine.decideRequest(r.approval.id, { by: 'owner', approve: true, now: new Date().toISOString(), role: 'owner' }).ok);
    await loyalty.afterManual(r.row.id);
  }
  assert.ok((await pts()) > p0);
  await assert.rejects(loyalty.recordActivity({ contactId: ona, kind: 'purchase', reference: 'kasa-77', occurredAt: when(5), amountEuro: 15.5 }, 'staff2'), /jau įrašyta/);
  await assert.rejects(loyalty.recordActivity({ contactId: ona, kind: 'purchase', reference: 'AC-o1', occurredAt: when(5), amountEuro: 12.5 }, 'staff1'), /automatiškai/, 'an online order number cannot be typed in again');
  await assert.rejects(loyalty.recordActivity({ contactId: ona, kind: 'visit', reference: 'Check-in 300', occurredAt: when(-60) }, 'staff1'), /ateityje|nieko neuždirba/);
  ok('activities by hand: staff find the member, preview and record a till sale; the same receipt or an online order cannot earn twice');
}

// ---- tier benefits and overrides (Phase 6) -----------------------------------------------------------------------------
{
  const tiersBefore = await rt.tierSettings();
  const tl = [{ name: 'Sidabrinis', threshold: 20, boostPct: 10, thankYou: 10 }, { name: 'Auksinis', threshold: 100, boostPct: 25, thankYou: 50 }];
  await assert.rejects(rt.saveTierSettings({ enabled: true, tiers: tl, benefits: { boost: true, tierRewards: false, thankYou: false } }, 'staff1', 'staff'), /savininkas/);
  await rt.saveTierSettings({ enabled: true, basis: 'spend', downgrade: 'immediate', windowDays: null, tiers: tl, benefits: { boost: true, tierRewards: true, thankYou: true } }, 'owner', 'owner');
  user('u51', 'tb@example.lt', 'Tadas');
  await loyalty.enrolMember('u51', { consent: true, adultConfirmed: true });
  const pts = async () => (await loyalty.memberView('u51')).profile!.points;
  const p0 = await pts();
  order('tb1', { userId: 'u51', customerName: 'Tadas', email: 'tb@example.lt', total: 25, itemsJson: lines(['m-food', 'Hummus su duona', 6.25, 4]) });
  const a1 = (await loyalty.awardForOrder(await o('tb1')))!.points;
  assert.equal((await loyalty.memberView('u51')).tier?.name, 'Sidabrinis');
  assert.equal(await pts() - p0, a1 + 10, 'order points and the Silver thank-you');
  order('tb2', { userId: 'u51', customerName: 'Tadas', email: 'tb@example.lt', total: 12.5, itemsJson: lines(['m-food', 'Hummus su duona', 6.25, 2]) });
  const before2 = await pts();
  const a2 = (await loyalty.awardForOrder(await o('tb2')))!.points;
  const base2 = await (async () => { const { engine } = await runtime(); return engine.explainSource('orders', 'tb2').entries.filter((e) => e.kind === 'earn' && !/Tier/.test(e.note ?? '') && e.delta > 0).reduce((s, e) => s + e.delta, 0); })();
  assert.ok(a2 > base2 - 1 && (await pts()) - before2 === a2, 'the boost is part of what the order earned');
  const chef = await shim.reward.create({ data: { name: 'Šefo stalas', description: '', pointsCost: 5, active: true } });
  await assert.rejects(rt.setRewardTier(chef.id, 'tier-2', 'staff'), /savininkas/);
  await rt.setRewardTier(chef.id, 'tier-2', 'owner');
  const locked = (await loyalty.memberView('u51')).rewards.find((r) => r.id === chef.id)!;
  assert.deepEqual([locked.affordable, locked.lockedReason], [false, 'Nuo lygio „Auksinis“']);
  await assert.rejects(loyalty.redeemReward('u51', chef.id), /aukštesnio lygio/);
  const { engine, tiers } = await runtime();
  const c = await loyalty.contactForUser('u51');
  const acct = engine.accountsOfSubject(c.id).find((a) => a.programKey === 'points')!;
  const req = tiers.requestOverride({ accountId: acct.id, tier: 'tier-2', until: new Date(Date.now() + 30 * 86_400_000).toISOString(), reason: 'Renginio vedėjas', by: 'staff1', now: new Date().toISOString() });
  assert.equal(engine.decideRequest(req.approval.id, { by: 'staff1', approve: true, now: new Date().toISOString(), role: 'staff' }).ok, false);
  assert.ok(engine.decideRequest(req.approval.id, { by: 'owner', approve: true, now: new Date().toISOString(), role: 'owner' }).ok);
  assert.equal((await loyalty.memberView('u51')).tier?.name, 'Auksinis');
  assert.match((await loyalty.redeemReward('u51', chef.id)).code, /^ALMA-/);
  assert.ok(tiers.cancelOverride(req.override.id, 'owner', new Date().toISOString()));
  assert.equal((await loyalty.memberView('u51')).tier?.name, 'Sidabrinis');
  await rt.saveTierSettings(tiersBefore, 'owner', 'owner');
  ok('tier benefits: three switches, owner only; thank-you on reaching a tier; boost on later orders; tier-only reward locked and refused; override with approval, ended early');
}

// ---- referral release and cancel (Phase 7) ---------------------------------------------------------------------------
{
  const refBefore = await rt.referralSettings();
  await rt.saveReferralSettings({ enabled: true, referrerAward: 30, refereeAward: 10, minEuro: 5, lapseDays: 60, releasable: ['same_email'] }, 'owner', 'owner');
  user('u61', 'jonaitis@example.lt', 'Jonas'); user('u62', 'Jonaitis+ona@example.lt', 'Ona');
  await loyalty.enrolMember('u61', { consent: true, adultConfirmed: true });
  const code = (await loyalty.memberView('u61')).referral!.code;
  const j = await loyalty.enrolMember('u62', { consent: true, adultConfirmed: true, referralCode: code });
  assert.equal(j.referral?.state, 'blocked');
  order('rr1', { userId: 'u62', customerName: 'Ona', email: 'jonaitis+ona@example.lt', total: 12.5, itemsJson: lines(['m-food', 'Hummus su duona', 6.25, 2]), createdAt: Date.now(), paidAt: Date.now() });
  await loyalty.awardForOrder(await o('rr1'));
  const p0 = (await loyalty.memberView('u61')).profile!.points;
  const { engine, referrals } = await runtime();
  const row = referrals.list(500).find((x) => x.code === code && x.state === 'blocked')!;
  const rq = referrals.requestRelease(row.id, { by: 'staff1', reason: 'Married couple', now: new Date().toISOString() });
  assert.ok(rq.ok);
  if (!rq.ok) throw new Error('unreachable');
  assert.equal(engine.decideRequest(rq.approval.id, { by: 'staff1', approve: true, now: new Date().toISOString(), role: 'staff' }).ok, false);
  assert.ok(engine.decideRequest(rq.approval.id, { by: 'owner', approve: true, now: new Date().toISOString(), role: 'owner' }).ok);
  assert.equal(referrals.get(row.id)?.state, 'rewarded');
  assert.equal((await loyalty.memberView('u61')).profile!.points - p0, 30);
  const self = await loyalty.enrolMember('u61', { consent: true, adultConfirmed: true, referralCode: code });
  assert.equal(self.referral?.state, 'blocked');
  const selfRow = referrals.list(500).find((x) => x.flags.includes('self_referral') && x.code === code)!;
  assert.deepEqual(referrals.requestRelease(selfRow.id, { by: 'owner', reason: 'please', now: new Date().toISOString() }), { ok: false, refusal: 'never_releasable' });
  assert.equal(referrals.cancel(selfRow.id, { by: 'staff1', reason: 'Own code', now: new Date().toISOString() }), true);
  await rt.saveReferralSettings(refBefore, 'owner', 'owner');
  ok('referral release: released by another person and paid for an order made while blocked; self-referral never; unpaid ones cancelled with a reason');
}

// ---- owner controls (Phase 10): launch checklist, health, simulator, liability estimate --------------------------------
{
  const launch = await import('./src/lib/engagement-launch');
  const item = (list: { key: string; ok: boolean; detail: string }[], key: string) => list.find((i) => i.key === key)!;
  let c = await launch.launchChecklist();
  assert.equal(item(c.items, 'rewards').ok, true, 'the kit has active rewards');
  assert.equal(c.ready, true);
  assert.match(item(c.health, 'backup').detail, /Neužregistruota/);
  engine.attention('config_file_refused', 'file:engagement-config.json', { reason: 'signature does not match' }, new Date().toISOString());
  c = await launch.launchChecklist();
  assert.equal(item(c.health, 'imports').ok, false);
  assert.match(item(c.health, 'imports').detail, /signature does not match/);
  await rt.saveTierSettings({ enabled: true, basis: 'spend', benefits: { boost: true, tierRewards: false, thankYou: false }, tiers: [{ name: 'Sidabrinis', threshold: 20, boostPct: 10 }, { name: 'Auksinis', threshold: 100, boostPct: 50 }] }, 'owner', 'owner');
  const entries = (engine.db.prepare('SELECT COUNT(*) AS n FROM eng_entries').get() as { n: number }).n;
  let sim = await launch.simulate({ kind: 'purchase', amountEuro: '30', excludedEuro: '5.50', tier: '' });
  // The program's own purchase rules decide the base (this contract's program earns more than 1 point per euro).
  const { evaluate } = await import('./src/lib/engagement/packages/engagement-core/src/index');
  const base = (eligible: number) => evaluate(engine.config(rt.POINTS_PROGRAM).rules, { id: 'x', kind: 'purchase', source: 'x', at: new Date().toISOString(), amountMinor: 3000, eligibleAmountMinor: eligible }).reduce((n, m) => n + m.amount, 0);
  assert.ok(base(2450) > 0 && base(2450) < base(3000), 'the excluded part earns nothing');
  assert.deepEqual([sim.points, sim.boost, sim.stamps], [base(2450), 0, 1], 'eligible part only');
  sim = await launch.simulate({ kind: 'purchase', amountEuro: 30, excludedEuro: 5.5, tier: sim.tiers[1].key });
  assert.equal(sim.boost, Math.floor(base(2450) * 50 / 100), 'top tier +50%');
  sim = await launch.simulate({ kind: 'purchase', amountEuro: 12, excludedEuro: 12, tier: '' });
  assert.ok(sim.points === 0 && sim.notes.join(' ').includes('alkoholis'));
  await assert.rejects(launch.simulate({ kind: 'purchase', amountEuro: 5, excludedEuro: 6 }), /negali būti didesnė/);
  assert.equal((engine.db.prepare('SELECT COUNT(*) AS n FROM eng_entries').get() as { n: number }).n, entries, 'the simulator recorded nothing');
  await assert.rejects(launch.setOwnerEstimates({ costPerPointCents: 5 }, 'staff1', 'staff'), /savininkas/);
  await assert.rejects(launch.setOwnerEstimates({ costPerPointCents: 2.5 }, 'owner', 'owner'), /sveiką centų/);
  assert.equal((await launch.liabilityEstimate()).points.estimatedCostMinor, null);
  await launch.setOwnerEstimates({ costPerPointCents: 5, costPerStampCents: '' }, 'owner', 'owner');
  const l = await launch.liabilityEstimate();
  assert.equal(l.points.estimatedCostMinor, l.points.outstanding * 5);
  assert.equal(l.stamps.estimatedCostMinor, null);
  ok('owner controls: launch checklist and health (refused file shown), simulator on the eligible part with the tier boost and nothing recorded, owner-only liability estimate');
}

// ---- operations (Phase 11): integrity, backup and restore drill, access-request export, privacy log -------------------
{
  const ops = await import('./src/lib/engagement-operations');
  const { mkdtempSync, copyFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { DatabaseSync } = await import('node:sqlite');
  assert.equal((await ops.integrity()).ok, true, 'a healthy ledger passes');
  const pick = engine.db.prepare("SELECT a.id, a.balance, c.email_norm AS email FROM eng_accounts a JOIN eng_contacts c ON c.id = a.subject_id JOIN eng_programs p ON p.id = a.program_id WHERE p.key = 'points' AND a.status = 'active' AND a.balance > 0 AND c.email_norm IS NOT NULL ORDER BY a.id LIMIT 1").get() as { id: string; balance: number; email: string };
  const dir = mkdtempSync(join(tmpdir(), 'node-ops-'));
  const b = await ops.backup(join(dir, 'backups'));
  assert.ok(b.check.ok && b.restorable, 'both backup files are written and checked');
  engine.record(pick.id, { id: 'after-backup', kind: 'purchase', source: 'orders', at: new Date().toISOString(), amountMinor: 1000, eligibleAmountMinor: 1000 }, new Date().toISOString());
  const restored = join(dir, 'restored-engagement.db');
  copyFileSync(b.paths.engagement, restored);
  const r = new DatabaseSync(restored, { readOnly: true });
  assert.equal(Number((r.prepare('SELECT balance FROM eng_accounts WHERE id = ?').get(pick.id) as { balance: number }).balance), pick.balance, 'the restored copy has the balance at backup time');
  r.close();
  const bad = join(dir, 'tampered.db');
  copyFileSync(b.paths.engagement, bad);
  const t = new DatabaseSync(bad); t.exec('UPDATE eng_accounts SET balance = balance + 7'); t.close();
  assert.equal(ops.restoreCheck(b.paths.app, bad).ok, false, 'a backup whose balances do not match its ledger is refused');
  await assert.rejects(ops.exportMember({ email: pick.email }, 'staff1', 'staff'), /tik savininkas/);
  const x = await ops.exportMember({ email: ' ' + pick.email.toUpperCase() + ' ' }, 'owner', 'owner');
  assert.equal(x.data.contact.email, pick.email);
  assert.ok(x.data.accounts.some((a) => a.id === pick.id) && x.data.entries.length > 0 && x.data.consents.length > 0);
  const log = await ops.privacyLog();
  assert.equal(log[0].action, 'export');
  assert.ok(!JSON.stringify(log).includes(pick.email) && log[0].contact.length === 64, 'the log holds a hash, not the person');
  ok('operations: integrity check, backup of both databases with a restore drill, a tampered backup refused, owner-only access-request export logged as a hash');
}

// ---- erasure and retention -------------------------------------------------------------------------------------------
const erased = await eraseMember('u4', 'member:u4');
assert.equal(erased.forfeited, 36);
const row = engine.db.prepare('SELECT subject_id, status FROM eng_accounts WHERE id = ?').get(a4.id) as { subject_id: string; status: string };
assert.match(row.subject_id, /^erased:/);
assert.equal(row.status, 'closed');
assert.deepEqual(checkAccount({ ...engine.history(a4.id), shortfall: 'block' }), []);
const sweep = await runRetention(new Date('2029-01-01T00:00:00Z').toISOString());
assert.ok(sweep.closed.length >= 3, 'every account inactive for 24 months is closed');
assert.deepEqual((await runRetention(new Date('2029-02-01T00:00:00Z').toISOString())).closed, [], 'repeating the sweep changes nothing');
for (const a of engine.db.prepare('SELECT id FROM eng_accounts').all() as { id: string }[]) assert.deepEqual(checkAccount({ ...engine.history(a.id), shortfall: 'block' }), []);
ok('erasure and 24-month retention: value written off, people unlinked, books still balance');

console.log(JSON.stringify({ runtime: realPrisma ? 'kit engagement modules + SQLite from the kit schema; real Prisma Client 6 (engineType "client", libSQL driver adapter)' : 'kit engagement modules + SQLite from the kit schema; Prisma replaced by a stand-in', realPrisma, checks, status: 'PASS' }, null, 1));
if (realPrisma) await (shim as unknown as { $disconnect(): Promise<void> }).$disconnect();
