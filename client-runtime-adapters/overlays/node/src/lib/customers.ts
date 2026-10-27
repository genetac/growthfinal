/**
 * Customer profiles (CRM) for any business, built from every recorded
 * activity: online orders and reservations plus staff- or integration-recorded
 * activities (appointments, visits, jobs, memberships, referrals, in-store
 * purchases). One person = one key: their e-mail if given, otherwise their
 * phone number; a phone-only record joins the e-mail profile that used the
 * same number.
 *
 * Pure: callers pass orders, activities and the segment rules. Phone numbers
 * are normalised for Lithuania (86… → 3706…) by default; pass another country
 * calling code for other markets.
 */
import { segmentFor, segmentLabel, type CustomerSegment, type SegmentRules, type ActivityKind, type Lang } from "./engagement";

export type { CustomerSegment };
export type Customer = {
  key: string;
  name: string;
  phone: string;
  email: string;
  /** Completed activities of every kind (orders, bookings, visits …). */
  orders: number;
  /** Restaurant compatibility counters. */
  reservations: number;
  pickups: number;
  activity: Partial<Record<ActivityKind, number>>;
  cancelled: number;
  spent: number;
  avgCheck: number;
  firstAt: string;
  lastAt: string;
  lastKind: ActivityKind;
  daysSince: number;
  consent: boolean;
  userId: string | null;
  points: number | null;
  segment: CustomerSegment;
};
export type OrderLike = {
  customerName: string;
  phone: string;
  email: string;
  type: string;
  status: string;
  total: number;
  createdAt: string | Date;
  marketingConsent?: boolean | null;
  userId?: string | null;
};
export type ActivityLike = {
  kind: ActivityKind;
  name: string;
  email: string;
  phone: string;
  amount: number;
  occurredAt: string;
  consent: boolean;
  userId: string | null;
};

export const DEFAULT_SEGMENTS: SegmentRules = { regularCount: 5, atRiskDays: 30, lapsedDays: 60 };

export function normalizePhone(phone: string, country = "370"): string {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (country === "370") {
    if (d.length === 9 && d.startsWith("86")) d = "370" + d.slice(1);
    if (d.length === 8 && d.startsWith("6")) d = "370" + d;
  } else if (d.startsWith("0") && d.length >= 8) d = country + d.slice(1);
  return d;
}
export function customerKey(o: { email?: string | null; phone?: string | null }, country = "370"): string {
  const email = String(o.email || "").trim().toLowerCase();
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return `e:${email}`;
  return `p:${normalizePhone(String(o.phone || ""), country)}`;
}
/** A phone-only record joins the e-mail profile that used the same phone number. */
export function keyResolver(records: { email?: string | null; phone?: string | null }[], country = "370"): (o: { email?: string | null; phone?: string | null }) => string {
  const byPhone = new Map<string, string>();
  for (const o of records) {
    const k = customerKey(o, country);
    const ph = normalizePhone(String(o.phone || ""), country);
    if (k.startsWith("e:") && ph && !byPhone.has(ph)) byPhone.set(ph, k);
  }
  return (o) => {
    const k = customerKey(o, country);
    return k.startsWith("p:") ? byPhone.get(k.slice(2)) || k : k;
  };
}
/** Lithuanian labels, kept for screens that import them directly. */
export const SEGMENT_LT: Record<CustomerSegment, string> = { new: "Naujas", returning: "Grįžtantis", regular: "Nuolatinis", "at-risk": "Gali prarasti", lapsed: "Nebegrįžta" };
export const segmentName = (s: CustomerSegment, lang: Lang = "lt") => segmentLabel(s, lang);

type Event = { name: string; phone: string; email: string; kind: ActivityKind; cancelled: boolean; amount: number; at: string; consent: boolean | null; userId: string | null; restaurant?: "reservation" | "pickup" };
function fromOrder(o: OrderLike): Event {
  const reservation = o.type === "reservation";
  return { name: o.customerName, phone: o.phone, email: String(o.email || "").trim(), kind: reservation ? "booking" : "purchase", cancelled: o.status === "cancelled", amount: Number(o.total) || 0, at: new Date(o.createdAt).toISOString(), consent: o.email ? o.marketingConsent === true : null, userId: o.userId || null, restaurant: reservation ? "reservation" : "pickup" };
}
function fromActivity(a: ActivityLike): Event {
  return { name: a.name, phone: a.phone, email: a.email, kind: a.kind, cancelled: false, amount: Number(a.amount) || 0, at: new Date(a.occurredAt).toISOString(), consent: a.email ? a.consent : null, userId: a.userId };
}

/** Builds one profile per person from orders and recorded activities (any order). */
export function buildCustomers(orders: OrderLike[], points: Record<string, number> = {}, now = Date.now(), activities: ActivityLike[] = [], segments: SegmentRules = DEFAULT_SEGMENTS, country = "370"): Customer[] {
  const events = [...orders.map(fromOrder), ...activities.map(fromActivity)].sort((a, b) => (a.at < b.at ? 1 : -1));
  const map = new Map<string, Customer>();
  const resolve = keyResolver(events, country);
  const decided = new Set<string>();
  for (const e of events) {
    const key = resolve(e);
    if (key === "p:") continue;
    let c = map.get(key);
    if (!c) {
      // Newest first → contact details and consent reflect the latest record.
      c = { key, name: e.name, phone: e.phone, email: e.email, orders: 0, reservations: 0, pickups: 0, activity: {}, cancelled: 0, spent: 0, avgCheck: 0, firstAt: e.at, lastAt: e.at, lastKind: e.kind, daysSince: 0, consent: false, userId: e.userId, points: null, segment: "new" };
      map.set(key, c);
    }
    if (e.consent !== null && !decided.has(key)) {
      decided.add(key);
      c.consent = e.consent;
    }
    if (!c.name && e.name) c.name = e.name;
    if (!c.email && e.email) c.email = e.email;
    if (!c.phone && e.phone) c.phone = e.phone;
    if (!c.userId && e.userId) c.userId = e.userId;
    if (e.cancelled) {
      c.cancelled++;
      continue;
    }
    c.orders++;
    c.activity[e.kind] = (c.activity[e.kind] || 0) + 1;
    if (e.restaurant === "reservation") c.reservations++;
    else if (e.restaurant === "pickup") c.pickups++;
    c.spent += e.amount;
    if (e.at < c.firstAt) c.firstAt = e.at;
    if (e.at > c.lastAt) {
      c.lastAt = e.at;
      c.lastKind = e.kind;
    }
  }
  const out = [...map.values()];
  for (const c of out) {
    c.spent = Math.round(c.spent * 100) / 100;
    c.avgCheck = c.orders ? Math.round((c.spent / c.orders) * 100) / 100 : 0;
    c.daysSince = Math.max(0, Math.floor((now - Date.parse(c.lastAt)) / 86400000));
    c.segment = segmentFor(c.orders, c.daysSince, segments);
    if (c.userId && points[c.userId] !== undefined) c.points = points[c.userId];
  }
  return out.sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1));
}

const SEGMENTS: CustomerSegment[] = ["new", "returning", "regular", "at-risk", "lapsed"];
/** `segment` is a segment id, "dormant" (at risk or lapsed), "consent" or "all". */
export function filterCustomers(list: Customer[], q: string, segment: string, country = "370"): Customer[] {
  const needle = q.trim().toLowerCase();
  const digits = needle.replace(/\D/g, "");
  return list.filter((c) => {
    if ((SEGMENTS as string[]).includes(segment)) {
      if (c.segment !== segment) return false;
    } else if (segment === "dormant") {
      if (c.segment !== "at-risk" && c.segment !== "lapsed") return false;
    } else if (segment === "consent") {
      if (!c.consent || !c.email) return false;
    }
    if (!needle) return true;
    return c.name.toLowerCase().includes(needle) || c.email.toLowerCase().includes(needle) || (digits.length >= 3 && normalizePhone(c.phone, country).includes(digits));
  });
}
