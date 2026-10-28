import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isAdmin, cmsActor } from "@/lib/auth";
import { getLoyaltyConfig, setLoyaltyConfig, markRedemptionUsed } from "@/lib/loyalty";
import { POINTS_PROGRAM, looksRestricted, restrictedSettings, runtime } from "@/lib/engagement-runtime";

export const dynamic = "force-dynamic";

/**
 * Loyalty admin — one route, several operations:
 *   GET                      → config + catalog + stats + latest ledger entries
 *   PUT  { value }           → save config (enabled / pointsPerEuro / stampGoal / welcomeBonus)
 *   POST { action: ... }     → "saveReward" | "deleteReward" | "useVoucher"
 * Numbers come from the engagement ledger; the reward catalogue stays here.
 * Approvals, vouchers waiting, refunds needing a decision and erasures are in /api/admin/engagement.
 */
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const config = await getLoyaltyConfig();
  const { engine } = await runtime();
  const rewards = await db.reward.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  const profileCount = Number((engine.db.prepare("SELECT COUNT(*) AS c FROM eng_accounts WHERE program_id = ? AND status <> 'closed'").get(POINTS_PROGRAM) as { c: number }).c);
  const openVouchers = engine.openRedemptions().length;
  const rows = engine.db.prepare(`SELECT e.id, e.kind, e.delta, e.note, e.at, c.name AS name, c.email_norm AS email FROM eng_entries e
    JOIN eng_accounts a ON a.id = e.account_id AND a.program_id = ? LEFT JOIN eng_contacts c ON c.id = a.subject_id ORDER BY e.at DESC, e.rowid DESC LIMIT 25`).all(POINTS_PROGRAM) as { id: string; kind: string; delta: number; note: string | null; at: string; name: string | null; email: string | null }[];
  const recent = rows.map((r) => ({ id: r.id, type: r.kind === "spend" ? "redeem" : r.kind, points: r.delta, note: r.note ?? "", createdAt: r.at, profile: { user: { name: r.name ?? "", email: r.email ?? "" } } }));
  return NextResponse.json({ config, rewards, stats: { profileCount, openVouchers }, recent });
}

export async function PUT(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const v = (b.value || {}) as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  if (typeof v.enabled === "boolean") patch.enabled = v.enabled;
  if (v.pointsPerEuro !== undefined) {
    const n = Number(v.pointsPerEuro);
    if (!Number.isFinite(n) || n < 0 || n > 100) return NextResponse.json({ error: "Netinkamas taškų kursas." }, { status: 400 });
    patch.pointsPerEuro = n;
  }
  if (v.stampGoal !== undefined) {
    const n = Number(v.stampGoal);
    if (!Number.isFinite(n) || n < 1 || n > 100) return NextResponse.json({ error: "Stampų tikslas turi būti 1–100." }, { status: 400 });
    patch.stampGoal = Math.floor(n);
  }
  if (v.welcomeBonus !== undefined) {
    const n = Number(v.welcomeBonus);
    if (!Number.isFinite(n) || n < 0 || n > 10000) return NextResponse.json({ error: "Netinkama sveikinimo dovana." }, { status: 400 });
    patch.welcomeBonus = Math.floor(n);
  }
  const config = await setLoyaltyConfig(patch);
  return NextResponse.json({ ok: true, config });
}

export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const action = String(b.action || "");

  if (action === "saveReward") {
    const id = String(b.id || "");
    const name = String(b.name || "").trim().slice(0, 120);
    if (name.length < 2) return NextResponse.json({ error: "Įveskite prizo pavadinimą." }, { status: 400 });
    const pointsCost = Math.max(0, Math.min(1_000_000, Math.floor(Number(b.pointsCost) || 0)));
    const description = String(b.description || "").slice(0, 300);
    const active = b.active === undefined ? true : Boolean(b.active);
    // Alcohol and tobacco are never rewards, and points are never cash.
    const rs = await restrictedSettings();
    if (looksRestricted(name, "", rs) || looksRestricted(description, "", rs)) {
      return NextResponse.json({ error: "Alkoholio ir tabako gaminiai negali būti prizais." }, { status: 400 });
    }
    const data = { name, pointsCost, description, active };
    const reward = id
      ? await db.reward.update({ where: { id }, data })
      : await db.reward.create({ data: { ...data, sortOrder: await db.reward.count() } });
    return NextResponse.json({ ok: true, reward });
  }

  if (action === "deleteReward") {
    const id = String(b.id || "");
    // Vouchers keep pointing at the reward — history keeps its meaning if we only deactivate.
    const { engine } = await runtime();
    const key = `r-${id}`.slice(0, 48).toLowerCase().replace(/[^a-z0-9_-]/g, "-");
    const used = Number((engine.db.prepare("SELECT COUNT(*) AS c FROM eng_redemptions r JOIN eng_rewards w ON w.id = r.reward_id WHERE w.program_id = ? AND w.key = ?").get(POINTS_PROGRAM, key) as { c: number }).c)
      + (await db.rewardRedemption.count({ where: { rewardId: id } }));
    if (used > 0) {
      await db.reward.update({ where: { id }, data: { active: false } });
      return NextResponse.json({ ok: true, deactivated: true });
    }
    await db.reward.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  }

  if (action === "useVoucher") {
    const code = String(b.code || "").trim().toUpperCase();
    try {
      const redemption = await markRedemptionUsed(code, await cmsActor());
      return NextResponse.json({ ok: true, redemption });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Klaida." }, { status: 400 });
    }
  }

  return NextResponse.json({ error: "unknown-action" }, { status: 400 });
}
