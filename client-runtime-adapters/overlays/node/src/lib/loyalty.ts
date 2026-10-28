import { db } from "./db";
import { setSetting } from "./settings";
import {
  CODE_PREFIX, POINTS_PROGRAM, STAMPS_PROGRAM, rewardTiers, TERMS_VERSION, VOUCHER_MINUTES, activityFromOrder, eligibleFor, displayRates, loyaltySettings, looksRestricted, newKey, refreshPrograms, restrictedSettings, runtime, type LoyaltySettings,
} from "./engagement-runtime";
import type { Order } from "@prisma/client";
import { currentConsent } from "./engagement/packages/engagement-core/src/index";

/**
 * Loyalty — points and a stamp card, kept in the engagement ledger (db/engagement.db).
 *
 * The old LoyaltyProfile / LoyaltyTransaction / RewardRedemption tables are read once at
 * first boot, carried over exactly, and then left untouched (read-only for one release).
 * Every function below keeps the signature the rest of the kit already uses.
 *
 * What is different, on purpose:
 *  - Points have no cash value, cannot be transferred and are redeemed only here.
 *  - Alcohol and tobacco never earn: only the eligible part of an order counts.
 *  - A member opens an account by consenting and confirming they are 18 or older.
 *  - A voucher sets the points aside; staff using the code spends them; an unused voucher
 *    returns the points by itself after VOUCHER_MINUTES.
 */

export type LoyaltyConfig = LoyaltySettings;
export const LOYALTY_DEFAULTS: LoyaltyConfig = { enabled: false, pointsPerEuro: 1, stampGoal: 8, welcomeBonus: 0 };

export async function getLoyaltyConfig(): Promise<LoyaltyConfig> {
  return loyaltySettings();
}

export async function setLoyaltyConfig(patch: Partial<LoyaltyConfig>): Promise<LoyaltyConfig> {
  const merged = { ...(await getLoyaltyConfig()), ...patch };
  merged.pointsPerEuro = Math.max(0, Math.min(100, Math.round(merged.pointsPerEuro * 100) / 100));
  merged.stampGoal = Math.max(1, Math.min(100, Math.floor(merged.stampGoal) || LOYALTY_DEFAULTS.stampGoal));
  merged.welcomeBonus = Math.max(0, Math.min(10000, Math.floor(merged.welcomeBonus) || 0));
  await setSetting("loyalty", merged);
  await refreshPrograms();
  return merged;
}

type UserLite = { id: string; email: string; name: string; phone: string };
async function userLite(userId: string): Promise<UserLite> {
  return db.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, email: true, name: true, phone: true } });
}

/** The contact standing for a signed-in user. Created on first use. */
export async function contactForUser(userId: string) {
  const { contacts } = await runtime();
  const known = contacts.forUser(userId);
  if (known) return known;
  const u = await userLite(userId);
  const r = contacts.ensure({ name: u.name, email: u.email, phone: u.phone, userId, createdFrom: "user", now: new Date().toISOString() });
  if ("review" in r) throw new Error("Kontaktą reikia patikrinti administratoriui.");
  return r.contact;
}

/** Kept for the registration and social sign-in flows: it makes sure the person is known, it does not enrol them. */
export async function ensureProfile(userId: string) {
  const c = await contactForUser(userId);
  return { id: c.id, userId };
}

async function accountsOf(contactId: string) {
  const { engine } = await runtime();
  const list = engine.accountsOfSubject(contactId);
  return { points: list.find((a) => a.programKey === "points"), stamps: list.find((a) => a.programKey === "stamps") };
}

/**
 * Open the member's accounts after they consent and confirm they are an adult. Idempotent.
 * `by` is set when staff enrol someone on their behalf (a phone customer who agreed in person).
 */
export async function enrolMember(userId: string | null, input: { contactId?: string; adultConfirmed: boolean; consent: boolean; by?: string; referralCode?: string }) {
  const { engine, contacts, referrals } = await runtime();
  if (!input.consent) throw new Error("Reikia sutikimo dalyvauti lojalumo programoje.");
  if (!input.adultConfirmed) throw new Error("Dalyvauti gali tik pilnamečiai (18+). Vaiko vardu registruojasi tėvai ar globėjai.");
  const contact = input.contactId ? contacts.get(input.contactId) : userId ? await contactForUser(userId) : undefined;
  if (!contact || contact.mergedInto) throw new Error("Klientas nerastas.");
  const now = new Date().toISOString();
  const source = input.by ? `staff:${input.by}` : "member-page";
  const opts = { consentVersion: TERMS_VERSION, adultConfirmedAt: now, now, source };
  const before = await accountsOf(contact.id);
  const points = contacts.enrol(POINTS_PROGRAM, contact.id, opts);
  const stamps = contacts.enrol(STAMPS_PROGRAM, contact.id, opts);
  const cfg = await getLoyaltyConfig();
  if (!before.points && cfg.enabled && cfg.welcomeBonus > 0) {
    engine.run(points.id, { type: "earn", key: `welcome:${points.id}`, amount: cfg.welcomeBonus, sourceType: "welcome", sourceId: contact.id, note: "Sveikinimo dovana" }, now);
  }
  // A friend's code. A wrong or blocked code never stops the enrolment; the member is told what happened.
  let referral: { ok: boolean; state?: string; refusal?: string } | null = null;
  if (input.referralCode && input.referralCode.trim()) {
    const r = referrals.join({ code: input.referralCode, refereeContactId: contact.id, now });
    referral = r.ok ? { ok: true, state: r.referral.state } : { ok: false, refusal: r.refusal };
  }
  return { contactId: contact.id, pointsAccountId: points.id, stampsAccountId: stamps.id, referral };
}

/** One-time welcome bonus. It is granted when the member enrols; for members who already are enrolled this is a no-op. */
export async function grantWelcomeBonus(userId: string) {
  const cfg = await getLoyaltyConfig();
  if (!cfg.enabled || cfg.welcomeBonus <= 0) return null;
  const { engine } = await runtime();
  const c = await contactForUser(userId);
  const { points } = await accountsOf(c.id);
  if (!points || points.status !== "active") return null;
  const d = engine.run(points.id, { type: "earn", key: `welcome:${points.id}`, amount: cfg.welcomeBonus, sourceType: "welcome", sourceId: c.id, note: "Sveikinimo dovana" });
  return d.outcome === "applied" ? cfg.welcomeBonus : null;
}

/**
 * Award points and a stamp for an order, once. Works for guests too, if their contact was
 * enrolled by staff. Returns what was granted, or null when nothing was.
 */
export async function awardForOrder(
  order: Pick<Order, "id" | "userId" | "total" | "number"> & Partial<Order>
): Promise<{ points: number; stamps: number } | null> {
  const cfg = await getLoyaltyConfig();
  if (!cfg.enabled) return null;
  const { engine, contacts } = await runtime();
  let contact = contacts.forLink("order", order.id) ?? (order.userId ? contacts.forUser(order.userId) : undefined);
  if (!contact && order.userId) contact = await contactForUser(order.userId);
  if (!contact && (order.email || order.phone)) {
    const r = contacts.ensure({ name: order.customerName ?? "", email: order.email, phone: order.phone, createdFrom: "order", now: new Date().toISOString() });
    if ("contact" in r) contact = r.contact;
  }
  if (!contact) return null;
  engine.db.prepare("INSERT INTO eng_contact_links (tenant_id, source_type, source_id, contact_id) VALUES (?, 'order', ?, ?) ON CONFLICT DO NOTHING").run(engine.tenant, order.id, contact.id);
  const accounts = await accountsOf(contact.id);
  const activity = await activityFromOrder(order as never);
  let points = 0, stamps = 0;
  for (const [acct, kind] of [[accounts.points, "points"], [accounts.stamps, "stamps"]] as const) {
    if (!acct || acct.status !== "active") continue;
    for (const d of engine.record(acct.id, activity, new Date().toISOString())) {
      if (d.outcome !== "applied") continue;
      for (const e of d.entries) if (e.kind === "earn") { if (kind === "points") points += e.delta; else stamps += e.delta; }
    }
  }
  // Tiers and referrals look at the same activity: the member's tier is recomputed, and a referral pays out on the first qualifying order.
  const { tiers, referrals } = await runtime();
  const now = new Date().toISOString();
  // The boost follows the tier the member held when the order came in, so it is added before the tier is recomputed.
  if (accounts.points?.status === "active") { points += tiers.boost(accounts.points.id, activity, now); tiers.evaluate(accounts.points.id, now); }
  for (const r of referrals.onActivity(contact.id, activity, now)) tiers.evaluate(r.referrerAccountId, now);
  return points > 0 || stamps > 0 ? { points, stamps } : null;
}

/** An order was cancelled or refunded: take back what it earned. Whatever cannot be taken back is raised for the owner. */
export async function reverseForOrder(orderId: string, actor = "system") {
  const { engine, contacts, tiers, referrals } = await runtime();
  const now = new Date().toISOString();
  const r = engine.reverseSource("orders", orderId, now, actor);
  const referralsReversed = referrals.onReversed("orders", orderId, now, actor);
  const c = contacts.forLink("order", orderId);
  const acct = c ? engine.accountsOfSubject(c.id).find((a) => a.programKey === "points") : undefined;
  if (acct?.status === "active") tiers.evaluate(acct.id, now);
  return { ...r, referralsReversed };
}

/**
 * Staff record a refund of part or all of an order (the money itself is refunded through the payment provider or at the
 * till). The matching share of the points is taken back: cumulative, rounded down for the member, exact on a full refund;
 * the stamp and any referral payout are taken back only when the whole order is refunded. The same reference twice
 * changes nothing.
 */
export async function refundOrder(orderId: string, input: { amountEuro: number; reference: string; by: string }) {
  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order) throw new Error("Užsakymas nerastas.");
  const amountMinor = Math.round(Number(input.amountEuro) * 100);
  const totalMinor = Math.round(order.total * 100);
  if (!Number.isFinite(amountMinor) || amountMinor <= 0) throw new Error("Įveskite grąžinamą sumą.");
  if (amountMinor > totalMinor) throw new Error("Grąžinama suma negali viršyti užsakymo sumos.");
  if (!input.reference.trim()) throw new Error("Įveskite grąžinimo numerį ar pastabą.");
  const { engine, contacts, tiers, referrals } = await runtime();
  const now = new Date().toISOString();
  const r = engine.refundSource({ sourceType: "orders", sourceId: orderId, refundKey: input.reference, amountMinor, totalMinor, by: input.by, now });
  const referralsReversed = r.full ? referrals.onReversed("orders", orderId, now, input.by) : 0;
  const c = contacts.forLink("order", orderId);
  const acct = c ? engine.accountsOfSubject(c.id).find((a) => a.programKey === "points") : undefined;
  if (acct?.status === "active") tiers.evaluate(acct.id, now);
  return { ...r, referralsReversed };
}

/** What an order earned and why: the eligible amount, every entry, refunds and anything waiting for a person. */
export async function explainOrder(orderId: string) {
  const { engine, contacts } = await runtime();
  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order) throw new Error("Užsakymas nerastas.");
  const contact = contacts.forLink("order", orderId) ?? (order.userId ? contacts.forUser(order.userId) : undefined);
  const enrolled = contact ? engine.accountsOfSubject(contact.id).length > 0 : false;
  const eligible = await eligibleFor(order as never);
  const cfg = await getLoyaltyConfig();
  const why = engine.explainSource("orders", orderId);
  const reasons: string[] = [];
  if (!cfg.enabled) reasons.push("Lojalumo programa išjungta.");
  if (!contact) reasons.push("Užsakymas nesusietas su klientu (nėra paskyros, el. pašto ar telefono).");
  else if (!enrolled) reasons.push("Klientas nedalyvauja lojalumo programoje.");
  if (eligible.restrictedSeen) reasons.push("Alkoholis ir tabakas taškų neuždirba: skaičiuojama tik tinkama dalis.");
  if (!eligible.readable) reasons.push("Užsakymo prekių nepavyko perskaityti, todėl niekas neuždirbta.");
  if (order.paymentStatus !== "paid" && order.status !== "completed") reasons.push("Užsakymas dar neapmokėtas ir neįvykdytas.");
  return { orderId, number: order.number, totalMinor: Math.round(order.total * 100), eligibleMinor: eligible.eligibleMinor, contactId: contact?.id ?? null, enrolled, reasons, ...why };
}

// ----------------------------------------------------------------------------------------
// Activities staff record by hand (visits, completed bookings, jobs, membership payments, till or phone sales)

export type ManualKind = "purchase" | "booking" | "visit" | "job" | "membership";
export interface ManualActivityInput { contactId: string; kind: ManualKind; reference: string; occurredAt: string; amountEuro?: number | null; note?: string }
const MANUAL_REFUSALS: Record<string, string> = {
  unknown_kind: "Nežinoma veikla.", reference_required: "Įveskite kvito, rezervacijos ar darbo numerį.", bad_date: "Netinkama data.", future_date: "Data negali būti ateityje.",
  too_old: "Galima įrašyti tik paskutinių 90 dienų veiklą.", bad_amount: "Įveskite sumą, už kurią galima kaupti (be alkoholio ir tabako).", not_member: "Klientas nedalyvauja lojalumo programoje.",
  duplicate_reference: "Ši veikla su tuo pačiu numeriu jau įrašyta.", already_recorded_automatically: "Šis užsakymas jau įrašytas automatiškai.", nothing_to_earn: "Pagal programos taisykles ši veikla nieko neuždirba.",
};
async function manualInput(i: ManualActivityInput, by: string) {
  const { offered } = await import("./engagement/packages/engagement-core/src/index");
  const { kitCoverage } = await import("./engagement-runtime");
  if (!offered(await kitCoverage(), `activity:${i.kind}:manual`)) throw new Error("Šios veiklos rankiniu būdu įrašyti negalima: žr. „Ko reikia iš paslaugų teikėjo“.");
  // A till sale typed with the order number of an online order the kit already has would earn twice.
  if (i.kind === "purchase" && i.reference.trim() && (await db.order.findFirst({ where: { number: i.reference.trim() }, select: { id: true } }))) throw new Error(MANUAL_REFUSALS.already_recorded_automatically);
  const amountMinor = i.amountEuro === undefined || i.amountEuro === null || (i.amountEuro as unknown) === "" ? null : Math.round(Number(i.amountEuro) * 100);
  return { contactId: i.contactId, kind: i.kind, reference: String(i.reference || ""), occurredAt: i.occurredAt, amountMinor, note: i.note, by, now: new Date().toISOString() };
}

/** What recording this would award, per program, and whether a second person must approve it first. Changes nothing. */
export async function previewActivity(i: ManualActivityInput, by: string) {
  const { manual } = await runtime();
  const r = manual.preview(await manualInput(i, by));
  if (!r.ok) throw new Error(MANUAL_REFUSALS[r.refusal] ?? r.refusal);
  return r;
}

/** Record it. Within the free limit it earns now (and counts for tiers and referrals); above it, it waits for approval. */
export async function recordActivity(i: ManualActivityInput, by: string) {
  const { manual } = await runtime();
  const input = await manualInput(i, by);
  const r = manual.record(input);
  if (!r.ok) throw new Error(MANUAL_REFUSALS[r.refusal] ?? r.refusal);
  if (r.row.state === "recorded") await afterManual(r.row.id);
  return { row: r.row, approval: r.approval, earned: r.earned };
}

/** After a manual activity earned (directly or once approved): tiers and a referral waiting for a first activity. */
export async function afterManual(id: string) {
  const { manual, tiers, referrals, engine } = await runtime();
  const row = manual.get(id);
  if (!row || row.state !== "recorded") return;
  const now = new Date().toISOString();
  const activity = { id: row.reference, kind: row.kind, source: `staff-${row.kind}`, eligibleAmountMinor: row.amountMinor ?? undefined, amountMinor: row.amountMinor ?? undefined };
  const points = engine.accountsOfSubject(row.contactId).find((a) => a.programKey === "points");
  if (points?.status === "active") { tiers.boost(points.id, activity, now); tiers.evaluate(points.id, now); }
  for (const r of referrals.onActivity(row.contactId, activity, now)) tiers.evaluate(r.referrerAccountId, now);
}

export async function correctActivity(id: string, reason: string, by: string) {
  const { manual, tiers, engine } = await runtime();
  const r = manual.correct(id, { by, reason, now: new Date().toISOString() });
  const row = manual.get(id);
  const points = row ? engine.accountsOfSubject(row.contactId).find((a) => a.programKey === "points") : undefined;
  if (points?.status === "active") tiers.evaluate(points.id, new Date().toISOString());
  return r;
}

/** Find a customer for staff: name, e-mail or phone; shows only enough to tell people apart. */
export async function findContacts(q: string) {
  const { contacts, engine } = await runtime();
  const needle = q.trim().toLowerCase();
  const digits = needle.replace(/\D/g, "");
  if (needle.length < 2) return [];
  const mask = (e: string | null) => (e ? e.replace(/^(.{2}).*(@.*)$/, "$1***$2") : null);
  return contacts.list().filter((c) => c.name.toLowerCase().includes(needle) || (c.emailNorm ?? "").includes(needle) || (digits.length >= 4 && (c.phoneNorm ?? "").includes(digits)))
    .slice(0, 20).map((c) => ({ id: c.id, name: c.name, email: mask(c.emailNorm), phoneEnd: c.phoneNorm ? c.phoneNorm.slice(-3) : null, member: engine.accountsOfSubject(c.id).some((a) => a.status === "active") }));
}

// ----------------------------------------------------------------------------------------
// Rewards

async function mirrorReward(rewardId: string) {
  const { engine } = await runtime();
  const r = await db.reward.findUnique({ where: { id: rewardId } });
  if (!r) throw new Error("Šis prizas nebegalioja.");
  const rs = await restrictedSettings();
  if (looksRestricted(r.name, "", rs) || looksRestricted(r.description, "", rs)) throw new Error("Alkoholio ir tabako gaminiai negali būti prizais.");
  const key = `r-${r.id}`;
  const ladder = engine.config(POINTS_PROGRAM).ladder;
  const minTier = ladder?.benefits?.tierRewards ? (await rewardTiers())[r.id] ?? null : null;
  engine.upsertReward(POINTS_PROGRAM, { key: key.slice(0, 48).toLowerCase().replace(/[^a-z0-9_-]/g, "-"), name: r.name, cost: Math.max(1, r.pointsCost), status: r.active && r.pointsCost > 0 ? "active" : "paused", minTier });
  return key.slice(0, 48).toLowerCase().replace(/[^a-z0-9_-]/g, "-");
}

export type VoucherView = { id: string; code: string | null; status: "issued" | "used" | "expired" | "cancelled" | "pending"; pointsSpent: number; rewardName: string; createdAt: string; usedAt: string | null };

const statusOf = (s: string): VoucherView["status"] => (s === "held" ? "issued" : s === "fulfilled" ? "used" : s === "lapsed" ? "expired" : s === "awaiting_approval" || s === "requested" ? "pending" : "cancelled");

export function toVoucher(r: { id: string; reference: string | null; state: string; cost: number; at: string; settledAt: string | null; rewardId: string }, names: Map<string, string>): VoucherView {
  return { id: r.id, code: r.reference, status: statusOf(r.state), pointsSpent: r.cost, rewardName: names.get(r.rewardId) ?? "Prizas", createdAt: r.at, usedAt: r.state === "fulfilled" ? r.settledAt : null };
}

/** Spend points on a reward → a voucher code. Throws with a Lithuanian message on failure. */
export async function redeemReward(userId: string, rewardId: string, key?: string) {
  const cfg = await getLoyaltyConfig();
  if (!cfg.enabled) throw new Error("Lojalumo programa šiuo metu neaktyvi.");
  const reward = await db.reward.findUnique({ where: { id: rewardId } });
  if (!reward || !reward.active) throw new Error("Šis prizas nebegalioja.");
  const { engine } = await runtime();
  const contact = await contactForUser(userId);
  const { points } = await accountsOf(contact.id);
  if (!points) throw new Error("Pirmiausia prisijunkite prie lojalumo programos.");
  if (points.status !== "active") throw new Error("Jūsų lojalumo paskyra šiuo metu neaktyvi.");
  const rewardKey = await mirrorReward(rewardId);
  const r = engine.redeem({ accountId: points.id, rewardKey, key: key ?? `web:${newKey()}`, by: userId, now: new Date().toISOString(), voucherMinutes: VOUCHER_MINUTES, codePrefix: "ALMA" });
  if (!r.ok) {
    if (r.refusal === "insufficient_value") throw new Error(`Trūksta taškų — reikia ${reward.pointsCost}.`);
    if (r.refusal === "tier_required") throw new Error("Šis prizas skirtas aukštesnio lygio nariams.");
    if (r.refusal === "out_of_stock") throw new Error("Šio prizo nebeliko.");
    if (r.refusal === "member_limit_reached") throw new Error("Šį prizą jau iškeitėte maksimalų kartų skaičių.");
    throw new Error("Šio prizo iškeisti negalima.");
  }
  const red = r.redemption;
  return { id: red.id, code: red.reference ?? "", status: statusOf(red.state), pointsSpent: red.cost, pendingApproval: red.state === "awaiting_approval" };
}

/** Redeem a full stamp card. */
export async function redeemStampCard(userId: string, key?: string) {
  const cfg = await getLoyaltyConfig();
  if (!cfg.enabled) throw new Error("Lojalumo programa šiuo metu neaktyvi.");
  const { engine } = await runtime();
  const contact = await contactForUser(userId);
  const { stamps } = await accountsOf(contact.id);
  if (!stamps || stamps.status !== "active") throw new Error("Pirmiausia prisijunkite prie lojalumo programos.");
  const r = engine.redeem({ accountId: stamps.id, rewardKey: "full-card", key: key ?? `web:${newKey()}`, by: userId, now: new Date().toISOString(), voucherMinutes: VOUCHER_MINUTES, codePrefix: "ALMA" });
  if (!r.ok) throw new Error(r.refusal === "insufficient_value" ? "Kortelė dar neužpildyta." : "Kortelės iškeisti negalima.");
  return { id: r.redemption.id, code: r.redemption.reference ?? "", status: statusOf(r.redemption.state), pointsSpent: r.redemption.cost, pendingApproval: r.redemption.state === "awaiting_approval" };
}

/** Staff mark a shown voucher as used: the points that were set aside are now spent. */
export async function markRedemptionUsed(code: string, by = "staff") {
  const { engine } = await runtime();
  const r = engine.useVoucher(code, { by, now: new Date().toISOString() });
  if (!r.ok) {
    if (r.refusal === "expired") throw new Error("Kuponas nebegalioja.");
    throw new Error("Kuponas nerastas arba jau panaudotas.");
  }
  return { code: r.redemption.reference ?? code, status: "used" as const, id: r.redemption.id };
}

// ----------------------------------------------------------------------------------------
// The member's own view

export async function memberView(userId: string) {
  const cfg = { ...(await getLoyaltyConfig()), ...(await displayRates()) };
  const { engine, contacts } = await runtime();
  const contact = await contactForUser(userId);
  const { points, stamps } = await accountsOf(contact.id);
  const pointsHistory = points ? engine.history(points.id) : null;
  const stampsHistory = stamps ? engine.history(stamps.id) : null;
  const rewards = await db.reward.findMany({ where: { active: true, pointsCost: { gt: 0 } }, orderBy: [{ pointsCost: "asc" }, { createdAt: "asc" }] });
  const restricted = await restrictedSettings();
  const spendable = points ? points.balance - points.held : 0;
  const names = new Map<string, string>();
  const rows = [...(points ? engine.redemptionsOf(points.id) : []), ...(stamps ? engine.redemptionsOf(stamps.id) : [])];
  const nameOf = (rewardId: string) => engine.db.prepare("SELECT name FROM eng_rewards WHERE id = ?").get(rewardId) as { name?: string } | undefined;
  const consent = currentConsent(contacts.consents(contact.id));
  const { tiers, referrals } = await runtime();
  const nowIso = new Date().toISOString();
  const tier = points && points.status === "active" ? tiers.evaluate(points.id, nowIso) : null;
  const unitOf = (basis: string, v: number) => (basis === "spend_minor" ? `${(v / 100).toFixed(2).replace(/\.00$/, "")} €` : basis === "visits" ? `${v} apsilank.` : `${v} tšk.`);
  const rewardTierMap = await rewardTiers();
  const refPolicy = referrals.policy(POINTS_PROGRAM);
  const refCode = points && refPolicy ? referrals.codeFor(points.id, nowIso, CODE_PREFIX) : null;
  const enrolled = Boolean(points);
  const migratedWithoutConsent = enrolled && !consent.loyalty;
  return {
    enabled: cfg.enabled,
    stampGoal: cfg.stampGoal,
    stampRewardName: cfg.stampRewardName,
    pointsPerEuro: cfg.pointsPerEuro,
    enrolled,
    needsEnrolment: cfg.enabled && !enrolled,
    needsReconfirm: cfg.enabled && migratedWithoutConsent,
    termsVersion: TERMS_VERSION,
    terms: "Taškai neturi piniginės vertės, jų negalima perleisti kitam asmeniui ar išsimokėti pinigais; juos galima iškeisti tik šioje įmonėje. Alkoholis ir tabakas taškų neuždirba ir nėra prizai.",
    profile: enrolled
      ? { points: spendable, held: points!.held, lifetimePoints: points!.totals.earned, stamps: stamps ? Math.min(stamps.balance, cfg.stampGoal) : 0, stampCardReady: stamps ? stamps.balance - stamps.held >= cfg.stampGoal : false, totalStamps: stamps?.totals.earned ?? 0 }
      : null,
    tier: tier
      ? {
        name: tier.tier?.name ?? null, next: tier.next ? { name: tier.next.tier.name, missing: unitOf(tier.ladder.basis, tier.next.missing) } : null, pendingName: tier.pending ? tier.pending.tier?.name ?? "be lygio" : null, pendingAt: tier.pending?.at ?? null, periodEndsAt: tier.periodEndsAt,
        overrideUntil: tier.override?.until ?? null,
        boostPct: tier.ladder.benefits?.boost ? tier.tier?.boostPct ?? 0 : 0,
        levels: tier.ladder.tiers.map((t) => ({ name: t.name, needs: unitOf(tier.ladder.basis, t.threshold), boostPct: tier.ladder.benefits?.boost ? t.boostPct ?? 0 : 0, thankYou: tier.ladder.benefits?.thankYou ? t.thankYou ?? 0 : 0 })),
      }
      : null,
    referral: refPolicy && refCode
      ? { code: refCode, referrerAward: refPolicy.referrerAward, refereeAward: refPolicy.refereeAward, minEuro: refPolicy.minAmountMinor / 100, made: referrals.madeBy(points!.id).map((r) => ({ state: r.state, at: r.issuedAt })) }
      : null,
    referralOpen: Boolean(refPolicy),
    rewards: rewards.filter((r) => !looksRestricted(r.name, "", restricted) && !looksRestricted(r.description, "", restricted)).map((r) => {
      // Tier-only reward: shown to everyone with the tier it needs; redeemable only from that tier (checked again on the server).
      const ladder = tier?.ladder;
      const need = ladder?.benefits?.tierRewards ? ladder.tiers.find((t) => t.key === rewardTierMap[r.id]) : undefined;
      const tierOk = !need || (tier?.tier?.rank ?? -1) >= need.rank;
      return { id: r.id, name: r.name, description: r.description, pointsCost: r.pointsCost, affordable: spendable >= r.pointsCost && tierOk, minTierName: need?.name ?? null, lockedReason: tierOk ? null : `Nuo lygio „${need!.name}“` };
    }),
    redemptions: rows.slice(0, 20).map((r) => ({ ...toVoucher(r, names), rewardName: nameOf(r.rewardId)?.name ?? "Prizas" })),
    transactions: [...(pointsHistory?.entries ?? [])].reverse().slice(0, 20).map((e) => ({ id: e.id, type: e.kind === "spend" ? "redeem" : e.kind, points: e.delta, note: e.note ?? "", createdAt: e.at })),
  };
}
