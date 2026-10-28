import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { db } from "@/lib/db";
import { backfillContactsFromKit, runtime } from "@/lib/engagement-runtime";
import { awardForOrder, reverseForOrder } from "@/lib/loyalty";
import { checkAccount } from "@/lib/engagement/packages/engagement-core/src/index";

export const dynamic = "force-dynamic";

/**
 * Scheduled reconcile, for the owner's crontab (every 15 minutes is plenty):
 *   curl -fsS -X POST -H "x-cron-secret: $CRON_SECRET" https://example.com/api/cron/engagement-reconcile
 * It (1) links new users and orders to contacts, (2) re-awards paid orders of the last 30 days
 * (already-awarded ones are no-ops, so a missed webhook or a crash between the order and the
 * ledger heals itself), (3) takes back what cancelled orders earned, (4) returns the value of
 * vouchers nobody used, (5) applies tier downgrades whose period ended and lapses referrals nobody
 * completed, and (6) re-checks every account's books.
 * SEC-009 applies: CRON_SECRET of at least 24 characters, header only, constant-time comparison.
 */
async function guard(req: NextRequest): Promise<boolean> {
  const expected = (process.env.CRON_SECRET || "").trim();
  if (expected.length < 24) return false;
  const provided = (req.headers.get("x-cron-secret") || "").trim();
  const a = Buffer.from(provided), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!(await guard(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { engine, tiers, referrals } = await runtime();
  const now = new Date();
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const contacts = await backfillContactsFromKit(since);
  const paid = await db.order.findMany({ where: { createdAt: { gte: since }, paymentStatus: "paid", status: { not: "cancelled" } } });
  let awarded = 0;
  for (const o of paid) { const r = await awardForOrder(o); if (r) awarded++; }
  const completed = await db.order.findMany({ where: { createdAt: { gte: since }, status: "completed", paymentStatus: { not: "paid" } } });
  for (const o of completed) { const r = await awardForOrder(o); if (r) awarded++; }
  const cancelled = await db.order.findMany({ where: { createdAt: { gte: since }, status: "cancelled" }, select: { id: true } });
  let reversed = 0;
  for (const o of cancelled) reversed += (await reverseForOrder(o.id, "reconcile")).reversed;
  const lapsed = engine.lapseRedemptions(now.toISOString());
  const tierRun = tiers.evaluateAll(now.toISOString());
  const referralsLapsed = referrals.lapseDue(now.toISOString());
  const violations: { account: string; rule: string; detail: string }[] = [];
  const shortfall = (id: string) => engine.config(id).shortfall;
  for (const a of engine.db.prepare("SELECT id, program_id FROM eng_accounts").all() as { id: string; program_id: string }[]) {
    const h = engine.history(a.id);
    for (const v of checkAccount({ ...h, shortfall: shortfall(a.program_id) })) violations.push({ account: a.id, ...v });
  }
  for (const v of violations.slice(0, 20)) engine.attention("ledger_violation", `${v.account}:${v.rule}`, { account: v.account, rule: v.rule }, now.toISOString());
  return NextResponse.json({ ok: true, at: now.toISOString(), contacts, ordersChecked: paid.length + completed.length, awarded, reversed, vouchersLapsed: lapsed, tiers: tierRun, referralsLapsed, violations: violations.length });
}
