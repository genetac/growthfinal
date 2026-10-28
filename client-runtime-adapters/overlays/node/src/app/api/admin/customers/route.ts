import { NextRequest, NextResponse } from "next/server";
import { can } from "@/lib/auth";
import { db } from "@/lib/db";
import { STATUS_LT } from "@/lib/orders";
import { buildCustomers, filterCustomers, keyResolver } from "@/lib/customers";
import { POINTS_PROGRAM, runtime, segmentThresholds } from "@/lib/engagement-runtime";
import { segmentOf } from "@/lib/engagement/packages/engagement-core/src/index";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/customers[?q=&segment=]  ·  ?key=… → one profile with its orders
 *
 * The list is still built from orders (a person is one e-mail, or one phone number), and now each
 * customer is joined to their canonical contact: the contact id, the loyalty balance from the
 * engagement ledger (also for guests that staff enrolled), the segment from the blueprint's
 * thresholds and the consent that is on record.
 */
export async function GET(req: NextRequest) {
  if (!(await can("customers"))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = new URL(req.url);
  const { engine, contacts } = await runtime();
  const orders = await db.order.findMany({ orderBy: { createdAt: "desc" } });
  const link = new Map((engine.db.prepare("SELECT source_id, contact_id FROM eng_contact_links WHERE source_type = 'order'").all() as { source_id: string; contact_id: string }[]).map((r) => [r.source_id, r.contact_id]));
  const balances = new Map((engine.db.prepare("SELECT subject_id, balance - held AS spendable FROM eng_accounts WHERE program_id = ? AND status <> 'closed'").all(POINTS_PROGRAM) as { subject_id: string; spendable: number }[]).map((r) => [r.subject_id, r.spendable]));
  // points keyed the way buildCustomers expects (by user id)
  const points: Record<string, number> = {};
  for (const c of contacts.list()) if (c.userId && balances.has(c.id)) points[c.userId] = balances.get(c.id)!;
  const list = buildCustomers(orders, points);
  const resolve = keyResolver(orders);
  const thresholds = await segmentThresholds();
  const contactOf = new Map<string, string>(); // customer key -> contact id
  for (const o of orders) { const cid = link.get(o.id); if (cid) contactOf.set(resolve(o), contacts.resolve(cid)?.id ?? cid); }
  const decorate = <T extends { key: string; lastAt: string; orders: number; userId: string | null; points: number | null }>(c: T) => {
    const contactId = contactOf.get(c.key) ?? (c.userId ? contacts.forUser(c.userId)?.id : undefined) ?? null;
    const own = contactId ? balances.get(contactId) : undefined;
    return {
      ...c, contactId, points: own ?? c.points,
      enrolled: contactId ? balances.has(contactId) : false,
      segmentDetail: segmentOf({ count: c.orders, lastAt: c.lastAt }, thresholds, new Date().toISOString()),
      consents: contactId ? Object.fromEntries(contacts.consents(contactId).reduce((m, r) => m.set(r.purpose, r.state), new Map<string, string>())) : {},
    };
  };
  const byOrder = url.searchParams.get("order");
  const found = byOrder ? orders.find((o) => o.id === byOrder) : null;
  const key = found ? resolve(found) : url.searchParams.get("key");
  if (key) {
    const customer = list.find((c) => c.key === key);
    if (!customer) return NextResponse.json({ error: "Klientas nerastas." }, { status: 404 });
    const own = orders
      .filter((o) => resolve(o) === key)
      .map((o) => ({ id: o.id, number: o.number, type: o.type, status: o.status, statusLabel: STATUS_LT[o.status] || o.status, total: o.total, createdAt: o.createdAt.toISOString(), resDate: o.resDate, resTime: o.resTime, guests: o.guests, pickupTime: o.pickupTime }));
    return NextResponse.json({ customer: decorate(customer), orders: own });
  }
  const filtered = filterCustomers(list, url.searchParams.get("q") || "", url.searchParams.get("segment") || "all");
  return NextResponse.json({
    customers: filtered.map(decorate),
    totals: { all: list.length, withEmail: list.filter((c) => c.email).length, consent: list.filter((c) => c.consent && c.email).length, dormant: list.filter((c) => c.daysSince >= 30).length, contactsToReview: contacts.reviewList().length },
  });
}
