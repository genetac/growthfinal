import { db } from "./db";
import { getSetting, setSetting } from "./settings";
import { sendPushToUser } from "./push";
import { emailWinBack } from "./mail";
import { runtime, segmentThresholds } from "./engagement-runtime";
import { segmentOf, type Segment } from "./engagement/packages/engagement-core/src/index";

/**
 * Retention CRM — automated win-back for dormant customers.
 *
 * A customer is "dormant" when their most recent order (any type) is older
 * than N days, or they registered N+ days ago and never ordered. Campaigns
 * target only customers who opted in to marketing push (PushSubscription
 * audience="customer") for the push leg; the email leg uses the account
 * address and respects the SMTP master switch inside sendMail().
 *
 * Contacts, not raw users, decide who may be reached: a person is a target only while
 * their `push` consent record is still granted when the campaign runs, and the segment
 * (new / returning / regular, active / at risk / lapsed) comes from the thresholds of
 * the program blueprint instead of numbers fixed in code.
 */

export interface DormantCustomer {
  userId: string;
  name: string;
  email: string;
  lastOrderAt: string | null;
  daysSilent: number;
  hasPush: boolean;
  points: number;
  segment?: Segment;
}

export async function findDormantCustomers(days: number): Promise<DormantCustomer[]> {
  const cutoff = new Date(Date.now() - Math.max(1, days) * 24 * 3600 * 1000);

  // Last order date per user (single grouped query — no N+1).
  const lastOrders = await db.order.groupBy({
    by: ["userId"],
    where: { userId: { not: null } },
    _max: { createdAt: true },
  });
  const lastByUser = new Map<string, Date | null>();
  for (const row of lastOrders) {
    if (row.userId) lastByUser.set(row.userId, row._max.createdAt || null);
  }

  // Users with opted-in marketing push.
  const pushUsers = new Set(
    (await db.pushSubscription.findMany({ where: { audience: "customer", userId: { not: null } }, select: { userId: true } })).map(
      (s) => s.userId as string
    )
  );

  // Loyalty balances come from the engagement ledger.
  const { engine: ledger } = await runtime();
  const pointsByUser = new Map((ledger.db.prepare("SELECT c.user_id AS user_id, a.balance - a.held AS spendable FROM eng_accounts a JOIN eng_contacts c ON c.id = a.subject_id WHERE a.program_id = 'prog-points' AND c.user_id IS NOT NULL AND a.status <> 'closed'").all() as { user_id: string; spendable: number }[]).map((r) => [r.user_id, r.spendable]));

  const { engine, contacts } = await runtime();
  const thresholds = await segmentThresholds();
  const orderRows = await db.order.findMany({ where: { status: { not: "cancelled" } }, select: { id: true, createdAt: true } });
  const link = new Map((engine.db.prepare("SELECT source_id, contact_id FROM eng_contact_links WHERE source_type = 'order'").all() as { source_id: string; contact_id: string }[]).map((r) => [r.source_id, r.contact_id]));
  const stats = new Map<string, { count: number; lastAt: string | null }>();
  for (const o of orderRows) {
    const cid = link.get(o.id);
    if (!cid) continue;
    const st = stats.get(cid) ?? { count: 0, lastAt: null };
    st.count++;
    const at = o.createdAt.toISOString();
    if (!st.lastAt || at > st.lastAt) st.lastAt = at;
    stats.set(cid, st);
  }

  const users = await db.user.findMany({
    where: { OR: [{ orders: { none: {} } }, { orders: { every: { createdAt: { lt: cutoff } } } }] },
    select: { id: true, name: true, email: true, createdAt: true },
  });

  const out: DormantCustomer[] = [];
  for (const u of users) {
    // Registered users must have had at least `days` days of exposure before
    // a brand-new account counts as dormant (never nudge a day-old signup).
    const last = lastByUser.get(u.id) || null;
    const anchor = last || u.createdAt;
    if (anchor && anchor > cutoff) continue;

    const contact = contacts.forUser(u.id);
    if (contact?.pseudonymized) continue;
    const daysSilent = Math.floor((Date.now() - anchor.getTime()) / 86400000);
    const segment = contact ? segmentOf(stats.get(contact.id) ?? { count: 0, lastAt: null }, thresholds, new Date().toISOString()) : undefined;
    out.push({
      userId: u.id,
      name: u.name,
      email: u.email,
      lastOrderAt: last ? last.toISOString() : null,
      daysSilent,
      // A subscription alone is not enough: the consent record must still say granted.
      hasPush: pushUsers.has(u.id) && Boolean(contact && contacts.canContact(contact.id, "push")),
      segment,
      points: pointsByUser.get(u.id) || 0,
    });
  }
  return out.sort((a, b) => b.daysSilent - a.daysSilent);
}

export interface WinBackOptions {
  days?: number; // dormancy threshold, default 14
  message?: string; // custom copy; default LT copy used when empty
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

const DEFAULT_MESSAGE =
  "Jau kurį laiką nesimatėm — jūsų mėgstami Libano skoniai vis dar kvepia Alma Chaab virtuvėje. Užsisakykite atsiėmimui internetu ir grįžkite paragauti!";

export async function runWinBackCampaign(opts: WinBackOptions = {}): Promise<WinBackResult> {
  const loyalty=await getSetting<{enabled?:boolean}>('loyalty');
  if(!loyalty?.enabled)throw new Error('Lojalumo / CRM pilotas dar neįjungtas. Pirmiausia suderinkite taisykles ir sutikimus.');
  if(opts.sendEmail!==false)throw new Error('Reklaminiai laiškai išjungti, kol neįgyvendintas ir nepatikrintas atskiras el. pašto sutikimų bei atsisakymo procesas.');

  const days = Math.max(1, Math.min(365, Math.floor(opts.days ?? 14)));
  const message = (opts.message || DEFAULT_MESSAGE).slice(0, 600);
  const baseUrl = (opts.baseUrl || "https://almachaab.lt").replace(/\/$/, "");
  const dormant = await findDormantCustomers(days);

  let pushSent = 0;
  let emailsSent = 0;
  const recipients: WinBackResult["recipients"] = [];

  for (const c of dormant) {
    let didPush = false;
    let didEmail = false;
    // Fire-and-forget per recipient — one slow mailbox must not stall the run.
    const jobs: Promise<void>[] = [];
    if (opts.sendPush !== false && c.hasPush) {
      jobs.push(
        sendPushToUser(c.userId, {
          title: "Seniai matėmės Alma Chaab? ✦",
          body: message.slice(0, 140),
          tag: "alma-winback",
          url: "/mano",
        })
          .then((r) => {
            if (r.sent > 0) {
              pushSent++;
              didPush = true;
            }
          })
          .catch(() => {})
      );
    }
    if (opts.sendEmail !== false && c.email) {
      jobs.push(
        emailWinBack(c.email, c.name, message, baseUrl)
          .then((r) => {
            if (r.ok) {
              emailsSent++;
              didEmail = true;
            }
          })
          .catch(() => {})
      );
    }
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
