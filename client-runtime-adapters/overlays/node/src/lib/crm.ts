import { db } from "./db";
import { getSetting, setSetting, getStoreSettings } from "./settings";
import { sendPushToUser } from "./push";
import { emailWinBack } from "./mail";
import { getLoyaltyConfig } from "./loyalty";
import { lastActivityByUser } from "./customer-activity";

/**
 * Retention CRM — win-back for customers who have gone quiet, for any business.
 *
 * "Quiet" means the latest activity of any kind (an order, reservation,
 * appointment, visit, job, membership renewal …) is older than N days, or the
 * account is at least N days old with no activity. N defaults to the business
 * preset's "at risk" threshold (e.g. 10 days for a gym, 30 for a restaurant,
 * 180 for a trades business). Title and message come from the owner's settings.
 *
 * Push goes only to customers who opted in on /mano. Marketing e-mail stays
 * blocked until a separate consent + unsubscribe flow is implemented and
 * tested; this guard is deliberate.
 */

export interface DormantCustomer {
  userId: string;
  name: string;
  email: string;
  lastOrderAt: string | null;
  lastActivityAt: string | null;
  daysSilent: number;
  hasPush: boolean;
  points: number;
}

export async function defaultWinbackDays() {
  return (await getLoyaltyConfig()).segments.atRiskDays;
}

export async function findDormantCustomers(days?: number): Promise<DormantCustomer[]> {
  const threshold = Math.max(1, Math.min(3650, Math.floor(days ?? (await defaultWinbackDays()))));
  const cutoff = new Date(Date.now() - threshold * 86_400_000);
  const lastOrders = await db.order.groupBy({ by: ["userId"], where: { userId: { not: null }, status: { not: "cancelled" } }, _max: { createdAt: true } });
  const lastOrder = new Map<string, Date>();
  for (const r of lastOrders) if (r.userId && r._max.createdAt) lastOrder.set(r.userId, r._max.createdAt);
  const lastOther = await lastActivityByUser();
  const pushUsers = new Set((await db.pushSubscription.findMany({ where: { audience: "customer", userId: { not: null } }, select: { userId: true } })).map((s) => s.userId as string));
  const pointsByUser = new Map((await db.loyaltyProfile.findMany({ select: { userId: true, points: true } })).map((p) => [p.userId, p.points]));
  const users = await db.user.findMany({ select: { id: true, name: true, email: true, createdAt: true } });
  const out: DormantCustomer[] = [];
  for (const u of users) {
    const o = lastOrder.get(u.id) || null, a = lastOther.get(u.id) || null;
    const last = o && a ? (o > a ? o : a) : o || a;
    // A brand-new account needs the same exposure before it counts as quiet.
    const anchor = last || u.createdAt;
    if (anchor > cutoff) continue;
    out.push({ userId: u.id, name: u.name, email: u.email, lastOrderAt: o ? o.toISOString() : null, lastActivityAt: last ? last.toISOString() : null, daysSilent: Math.floor((Date.now() - anchor.getTime()) / 86_400_000), hasPush: pushUsers.has(u.id), points: pointsByUser.get(u.id) || 0 });
  }
  return out.sort((a, b) => b.daysSilent - a.daysSilent);
}

export interface WinBackOptions {
  days?: number;
  message?: string;
  title?: string;
  sendPush?: boolean;
  sendEmail?: boolean;
  baseUrl?: string;
}
export interface WinBackResult {
  targeted: number;
  pushSent: number;
  emailsSent: number;
  recipients: { name: string; email: string; push: boolean; emailed: boolean }[];
}

export async function runWinBackCampaign(opts: WinBackOptions = {}): Promise<WinBackResult> {
  const cfg = await getLoyaltyConfig();
  const en = cfg.language === "en";
  if (!cfg.enabled) throw new Error(en ? "Turn on the rewards / CRM pilot first and agree its rules and consents." : "Lojalumo / CRM pilotas dar neįjungtas. Pirmiausia suderinkite taisykles ir sutikimus.");
  if (opts.sendEmail !== false) throw new Error(en ? "Marketing e-mail is off until a separate consent and unsubscribe flow is implemented and tested." : "Reklaminiai laiškai išjungti, kol neįgyvendintas ir nepatikrintas atskiras el. pašto sutikimų bei atsisakymo procesas.");
  const days = Math.max(1, Math.min(3650, Math.floor(opts.days ?? cfg.segments.atRiskDays)));
  const store = await getStoreSettings().catch(() => null);
  const business = store?.restaurantName || cfg.programName;
  const message = (opts.message || cfg.winback.message).slice(0, 600);
  const title = (opts.title || cfg.winback.title).slice(0, 80);
  const baseUrl = (opts.baseUrl || process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
  const dormant = await findDormantCustomers(days);
  let pushSent = 0, emailsSent = 0;
  const recipients: WinBackResult["recipients"] = [];
  for (const c of dormant) {
    let didPush = false, didEmail = false;
    const jobs: Promise<void>[] = [];
    if (opts.sendPush !== false && c.hasPush) jobs.push(sendPushToUser(c.userId, { title: `${title} · ${business}`.slice(0, 100), body: message.slice(0, 140), tag: "winback", url: "/mano" }).then((r) => { if (r.sent > 0) { pushSent++; didPush = true; } }).catch(() => {}));
    if (opts.sendEmail !== false && c.email && baseUrl) jobs.push(emailWinBack(c.email, c.name, message, baseUrl).then((r) => { if (r.ok) { emailsSent++; didEmail = true; } }).catch(() => {}));
    await Promise.all(jobs);
    if (didPush || didEmail) recipients.push({ name: c.name, email: c.email, push: didPush, emailed: didEmail });
  }
  const result: WinBackResult = { targeted: dormant.length, pushSent, emailsSent, recipients };
  await setSetting("crmLastRun", { at: new Date().toISOString(), days, ...result, recipients: undefined });
  return result;
}

export async function getLastRun() {
  return getSetting<{ at: string; days: number; targeted: number; pushSent: number; emailsSent: number } | null>("crmLastRun");
}
