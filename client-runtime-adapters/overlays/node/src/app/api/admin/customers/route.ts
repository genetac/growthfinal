import { NextRequest, NextResponse } from "next/server";
import { can } from "@/lib/auth";
import { db } from "@/lib/db";
import { STATUS_LT } from "@/lib/orders";
import { buildCustomers, filterCustomers, keyResolver } from "@/lib/customers";
import { listActivities, recordActivity } from "@/lib/customer-activity";
import { getLoyaltyConfig } from "@/lib/loyalty";
import { kindLabel, segmentLabel } from "@/lib/engagement";

export const dynamic = "force-dynamic";

/** GET /api/admin/customers[?q=&segment=] · ?key=… or ?order=… → one profile with its full history
 *  POST { action: "recordActivity", kind, email|phone, … } → staff record a visit / booking / job / membership / referral / purchase */
export async function GET(req: NextRequest) {
  if (!(await can("customers"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const [orders, profiles, activities, cfg] = await Promise.all([db.order.findMany({ orderBy: { createdAt: "desc" } }), db.loyaltyProfile.findMany({ select: { userId: true, points: true } }), listActivities({ limit: 5000 }), getLoyaltyConfig()]);
  const points = Object.fromEntries(profiles.map((p) => [p.userId, p.points]));
  const list = buildCustomers(orders, points, Date.now(), activities, cfg.segments);
  const resolve = keyResolver([...orders, ...activities]);
  const byOrder = url.searchParams.get("order");
  const found = byOrder ? orders.find((o) => o.id === byOrder) : null;
  const key = found ? resolve(found) : url.searchParams.get("key");
  const labels = { segments: Object.fromEntries((["new", "returning", "regular", "at-risk", "lapsed"] as const).map((s) => [s, segmentLabel(s, cfg.language)])), kinds: Object.fromEntries((["purchase", "booking", "visit", "job", "membership", "referral"] as const).map((k) => [k, kindLabel(k, cfg.language)])) };
  if (key) {
    const customer = list.find((c) => c.key === key);
    if (!customer) return NextResponse.json({ error: cfg.language === "en" ? "Customer not found." : "Klientas nerastas." }, { status: 404 });
    const own = orders.filter((o) => resolve(o) === key).map((o) => ({ id: o.id, number: o.number, type: o.type, status: o.status, statusLabel: STATUS_LT[o.status] || o.status, total: o.total, createdAt: o.createdAt.toISOString(), resDate: o.resDate, resTime: o.resTime, guests: o.guests, pickupTime: o.pickupTime }));
    const history = activities.filter((a) => resolve(a) === key).map((a) => ({ id: a.id, kind: a.kind, kindLabel: labels.kinds[a.kind], amount: a.amount, occurredAt: a.occurredAt, note: a.note }));
    return NextResponse.json({ customer, orders: own, activities: history, labels, businessType: cfg.businessType });
  }
  const filtered = filterCustomers(list, url.searchParams.get("q") || "", url.searchParams.get("segment") || "all");
  return NextResponse.json({
    customers: filtered,
    labels,
    businessType: cfg.businessType,
    segments: cfg.segments,
    totals: { all: list.length, withEmail: list.filter((c) => c.email).length, consent: list.filter((c) => c.consent && c.email).length, dormant: list.filter((c) => c.segment === "at-risk" || c.segment === "lapsed").length },
  });
}

export async function POST(req: NextRequest) {
  if (!(await can("customers"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (b.action !== "recordActivity") return NextResponse.json({ error: "unknown-action" }, { status: 400 });
  try {
    const result = await recordActivity({ kind: String(b.kind || ""), name: b.name as string, email: b.email as string, phone: b.phone as string, amount: Number(b.amount || 0), reference: b.reference as string, occurredAt: b.occurredAt as string, note: b.note as string, consent: b.consent === true, recordedBy: "staff" });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "The activity could not be saved." }, { status: 400 });
  }
}
