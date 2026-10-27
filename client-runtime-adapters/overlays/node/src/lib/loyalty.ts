import { randomBytes } from "crypto";
import { db } from "./db";
import { getSetting, setSetting, getStoreSettings } from "./settings";
import type { Order } from "@prisma/client";
import { normalizeEngagementConfig, computeAward, activitySourceRef, engagementText, voucherPrefix, kindLabel, type EngagementConfig, type ActivityKind } from "./engagement";

/**
 * Loyalty engine — points + stamp card, for any kind of business.
 *
 * Customers earn from activities (purchase, booking, visit, job, membership,
 * referral) according to the owner's rules; see ./engagement.ts for presets.
 * Config lives in the Setting store ("loyalty") so it is editable from
 * /admin without a migration. Every mutation is written to the
 * LoyaltyTransaction ledger, and earning is idempotent per source:
 * orders keep their original key (the order id) and every other activity
 * uses "<kind>:<reference>", both enforced by the unique
 * [profileId, orderId, type] constraint, so retries never double-credit.
 */

export type LoyaltyConfig = EngagementConfig;
/** Kept for callers of the original API; the full defaults come from the preset. */
export const LOYALTY_DEFAULTS: LoyaltyConfig = normalizeEngagementConfig({});

export async function getLoyaltyConfig(): Promise<LoyaltyConfig> {
  return normalizeEngagementConfig(await getSetting("loyalty"));
}

/** Merges a patch (any subset, including the original four fields) and saves a normalized v2 config. */
export async function setLoyaltyConfig(input: Partial<LoyaltyConfig> | Record<string, unknown>): Promise<LoyaltyConfig> {
  const patch = input as Record<string, unknown>;
  const current = await getLoyaltyConfig();
  const part = (k: string) => (patch[k] && typeof patch[k] === "object" ? (patch[k] as object) : {});
  const merged: Record<string, unknown> = { ...current, ...patch, rules: { ...current.rules, ...part("rules") }, segments: { ...current.segments, ...part("segments") }, winback: { ...current.winback, ...part("winback") } };
  // The older screen sends only pointsPerEuro: apply it to purchases.
  if (patch.pointsPerEuro !== undefined && !("purchase" in part("rules"))) merged.rules = { ...(merged.rules as object), purchase: { ...current.rules.purchase, pointsPerUnit: Number(patch.pointsPerEuro) } };
  const saved = normalizeEngagementConfig({ ...merged, schema: 2 });
  await setSetting("loyalty", saved);
  return saved;
}

export async function ensureProfile(userId: string) {
  const existing = await db.loyaltyProfile.findUnique({ where: { userId } });
  if (existing) return existing;
  try {
    return await db.loyaltyProfile.create({ data: { userId } });
  } catch {
    // concurrent creation — re-read
    const p = await db.loyaltyProfile.findUnique({ where: { userId } });
    if (!p) throw new Error(engagementText((await getLoyaltyConfig()).language).profileMissing);
    return p;
  }
}

/** One-time welcome bonus on account creation (configurable, default off). */
export async function grantWelcomeBonus(userId: string) {
  const cfg = await getLoyaltyConfig();
  if (!cfg.enabled || cfg.welcomeBonus <= 0) return null;
  const profile = await ensureProfile(userId);
  const dup = await db.loyaltyTransaction.findFirst({ where: { profileId: profile.id, type: "welcome" } });
  if (dup) return null;
  await applyPoints(profile.id, cfg.welcomeBonus, "welcome", null, engagementText(cfg.language).welcome(cfg.programName));
  return cfg.welcomeBonus;
}

/**
 * Award points and stamps for one activity. Safe to call repeatedly with the
 * same source key: the ledger accepts one "earn" and one "stamp" row per key.
 * Returns what was granted, or null when nothing applies (programme off, rule
 * off, already credited, no account).
 */
export async function awardForActivity(input: { userId: string | null | undefined; kind: ActivityKind; sourceKey: string; amount?: number; label?: string }): Promise<{ points: number; stamps: number } | null> {
  if (!input.userId) return null;
  const cfg = await getLoyaltyConfig();
  const { points, stamps } = computeAward(cfg, input.kind, input.amount || 0);
  if (points <= 0 && stamps <= 0) return null;
  const profile = await ensureProfile(input.userId);
  const label = (input.label || kindLabel(input.kind, cfg.language)).slice(0, 160);
  try {
    return await db.$transaction(async (tx) => {
      const current = await tx.loyaltyProfile.findUniqueOrThrow({ where: { id: profile.id } });
      if (points > 0) await tx.loyaltyTransaction.create({ data: { profileId: profile.id, type: "earn", points, orderId: input.sourceKey, note: label } });
      if (stamps > 0) await tx.loyaltyTransaction.create({ data: { profileId: profile.id, type: "stamp", points: 0, orderId: input.sourceKey, note: `${cfg.stampLabel}: ${label}` } });
      await tx.loyaltyProfile.update({ where: { id: profile.id }, data: { points: { increment: points }, lifetimePoints: { increment: points }, stamps: (current.stamps + stamps) % cfg.stampGoal, totalStamps: { increment: stamps } } });
      return { points, stamps };
    });
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") return null;
    throw error;
  }
}

/** Orders are purchases; their ledger key stays the order id, as before. */
export async function awardForOrder(order: Pick<Order, "id" | "userId" | "total" | "number">): Promise<{ points: number; stamps: number } | null> {
  const cfg = await getLoyaltyConfig();
  return awardForActivity({ userId: order.userId, kind: "purchase", sourceKey: order.id, amount: order.total, label: `${kindLabel("purchase", cfg.language)} #${order.number}` });
}

/** Non-order activities (bookings, visits, jobs …) recorded by staff or an integration. */
export function awardForRecordedActivity(input: { userId: string | null | undefined; kind: ActivityKind; reference: string; amount?: number; label?: string }) {
  return awardForActivity({ userId: input.userId, kind: input.kind, sourceKey: activitySourceRef(input.kind, input.reference), amount: input.amount, label: input.label });
}

/** Balance and ledger are one write transaction; failures must propagate. */
async function applyPoints(profileId: string, points: number, type: string, orderId: string | null, note: string) {
  return db.$transaction(async (tx) => {
    if (type === "welcome" && (await tx.loyaltyTransaction.findFirst({ where: { profileId, type } }))) return;
    await tx.loyaltyTransaction.create({ data: { profileId, type, points, orderId, note } });
    await tx.loyaltyProfile.update({ where: { id: profileId }, data: { points: { increment: points }, lifetimePoints: { increment: Math.max(0, points) } } });
  });
}

async function codePrefix(cfg: LoyaltyConfig) {
  if (cfg.voucherPrefix !== "REWARD") return cfg.voucherPrefix;
  // No prefix chosen yet: derive one from the business name (e.g. "Green Studio" → "GS").
  const name = (await getStoreSettings().catch(() => null))?.restaurantName || "";
  const initials = name.split(/\s+/).map((w) => w[0] || "").join("");
  return voucherPrefix(initials.length >= 2 ? initials : name, "REWARD");
}
function voucherCode(prefix: string): string {
  const raw = randomBytes(4).toString("hex").toUpperCase();
  return `${prefix}-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

/** Spend points on a reward → unique voucher code. Throws a user-facing message on failure. */
export async function redeemReward(userId: string, rewardId: string) {
  const cfg = await getLoyaltyConfig();
  const t = engagementText(cfg.language);
  if (!cfg.enabled) throw new Error(t.inactive);
  const reward = await db.reward.findUnique({ where: { id: rewardId } });
  if (!reward || !reward.active) throw new Error(t.rewardGone);
  const profile = await ensureProfile(userId);
  if (profile.points < reward.pointsCost) throw new Error(t.notEnough(reward.pointsCost, profile.points));
  const prefix = await codePrefix(cfg);
  return db.$transaction(async (tx) => {
    const currentReward = await tx.reward.findUnique({ where: { id: rewardId } });
    if (!currentReward?.active || currentReward.pointsCost < 0) throw Error(t.rewardGone);
    const changed = await tx.loyaltyProfile.updateMany({ where: { id: profile.id, points: { gte: currentReward.pointsCost } }, data: { points: { decrement: currentReward.pointsCost } } });
    if (changed.count !== 1) throw Error(t.notEnough(currentReward.pointsCost, profile.points));
    const redemption = await tx.rewardRedemption.create({ data: { profileId: profile.id, rewardId, pointsSpent: currentReward.pointsCost, code: voucherCode(prefix) } });
    await tx.loyaltyTransaction.create({ data: { profileId: profile.id, type: "redeem", points: -currentReward.pointsCost, note: currentReward.name } });
    return redemption;
  });
}

/** Staff marks a shown voucher as used. */
export async function markRedemptionUsed(code: string) {
  const changed = await db.rewardRedemption.updateMany({ where: { code, status: "issued" }, data: { status: "used", usedAt: new Date() } });
  if (changed.count !== 1) throw Error(engagementText((await getLoyaltyConfig()).language).voucherUsed);
  return db.rewardRedemption.findUniqueOrThrow({ where: { code } });
}
