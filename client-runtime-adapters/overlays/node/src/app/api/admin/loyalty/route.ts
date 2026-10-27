import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isAdmin, can } from "@/lib/auth";
import { getLoyaltyConfig, setLoyaltyConfig, markRedemptionUsed } from "@/lib/loyalty";
import { presetConfig, isBusinessType, BUSINESS_TYPES, ACTIVITY_KINDS, businessTypeLabel, kindLabel, presetNote, type Lang } from "@/lib/engagement";

export const dynamic = "force-dynamic";

/**
 * Loyalty admin for any business type — one route, several operations:
 *   GET                                → config, business-type presets, catalog, stats, latest ledger
 * Recording customer activity lives in /api/admin/customers (CRM), which calls into loyalty — not the reverse.
 *   PUT  { value }                     → save config (owner)
 *   PUT  { applyPreset, language }     → replace rules/segments with a business-type preset (owner; keeps on/off, names, rewards)
 *   POST { action: "saveReward" | "deleteReward" | "useVoucher" } (owner)
 */
function catalog(lang: Lang) {
  return {
    businessTypes: BUSINESS_TYPES.map((id) => ({ id, label: businessTypeLabel(id, lang), note: presetNote(id, lang) })),
    activityKinds: ACTIVITY_KINDS.map((id) => ({ id, label: kindLabel(id, lang) })),
  };
}

export async function GET() {
  if (!(await can("customers"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const config = await getLoyaltyConfig();
  const [rewards, profileCount, openVouchers, recent] = await Promise.all([
    db.reward.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }),
    db.loyaltyProfile.count(),
    db.rewardRedemption.count({ where: { status: "issued" } }),
    db.loyaltyTransaction.findMany({ orderBy: { createdAt: "desc" }, take: 25, include: { profile: { include: { user: { select: { name: true, email: true } } } } } }),
  ]);
  return NextResponse.json({ config, ...catalog(config.language), rewards, stats: { profileCount, openVouchers }, recent, owner: await isAdmin() });
}

export async function PUT(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (b.applyPreset !== undefined) {
    if (!isBusinessType(b.applyPreset)) return NextResponse.json({ error: "Unknown business type." }, { status: 400 });
    const current = await getLoyaltyConfig();
    const lang: Lang = b.language === "en" ? "en" : b.language === "lt" ? "lt" : current.language;
    const preset = presetConfig(b.applyPreset, lang, { enabled: current.enabled, programName: current.programName, pointsLabel: current.pointsLabel, stampLabel: current.stampLabel, welcomeBonus: current.welcomeBonus, voucherPrefix: current.voucherPrefix, winback: current.winback });
    const config = await setLoyaltyConfig(preset);
    return NextResponse.json({ ok: true, config, ...catalog(config.language) });
  }
  const value = b.value && typeof b.value === "object" ? (b.value as Record<string, unknown>) : null;
  if (!value) return NextResponse.json({ error: "Nothing to save." }, { status: 400 });
  const config = await setLoyaltyConfig(value);
  return NextResponse.json({ ok: true, config, ...catalog(config.language) });
}

export async function POST(req: NextRequest) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(b.action || "");
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (action === "saveReward") {
    const id = String(b.id || "");
    const name = String(b.name || "").trim().slice(0, 120);
    if (name.length < 2) return NextResponse.json({ error: "Enter the reward name." }, { status: 400 });
    const data = { name, pointsCost: Math.max(0, Math.min(1_000_000, Math.floor(Number(b.pointsCost) || 0))), description: String(b.description || "").slice(0, 300), active: b.active === undefined ? true : Boolean(b.active) };
    const reward = id ? await db.reward.update({ where: { id }, data }) : await db.reward.create({ data: { ...data, sortOrder: await db.reward.count() } });
    return NextResponse.json({ ok: true, reward });
  }
  if (action === "deleteReward") {
    const id = String(b.id || "");
    // Redemptions reference the reward — history keeps its meaning if we only deactivate.
    if ((await db.rewardRedemption.count({ where: { rewardId: id } })) > 0) {
      await db.reward.update({ where: { id }, data: { active: false } });
      return NextResponse.json({ ok: true, deactivated: true });
    }
    await db.reward.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  }
  if (action === "useVoucher") {
    try {
      return NextResponse.json({ ok: true, redemption: await markRedemptionUsed(String(b.code || "").trim().toUpperCase()) });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Error." }, { status: 400 });
    }
  }
  return NextResponse.json({ error: "unknown-action" }, { status: 400 });
}
