import { db } from "./db";
import { getSetting, setSetting } from "./settings";
import { mailTransportIsTest, newsletterVerified, sendVia, smtpFor } from "./mail-services";
import { runtime, segmentThresholds } from "./engagement-runtime";
import { unsubscribeKey, type Campaign } from "./engagement/packages/engagement-core/src/index";
import type { Recipient, SendResult, Stats } from "./engagement/adapters/sqlite/campaigns";

/**
 * Marketing e-mail (KIT-CRM-2). Off until the owner switches it on with a sender name and a postal address.
 * Who receives a campaign is decided when each message is sent: the person's latest marketing consent must be a grant
 * and their address must not be suppressed. Every message carries a one-click unsubscribe link and List-Unsubscribe
 * headers. Order and account e-mails are separate and never depend on this.
 */
export interface MarketingSettings { enabled: boolean; senderName: string; postalAddress: string; perRun: number; perDay: number; changedBy: string | null; changedAt: string | null }
const DEFAULTS: MarketingSettings = { enabled: false, senderName: "", postalAddress: "", perRun: 50, perDay: 300, changedBy: null, changedAt: null };

export async function marketingSettings(): Promise<MarketingSettings> {
  return { ...DEFAULTS, ...((await getSetting<Partial<MarketingSettings>>("engagement:marketing-email")) || {}) };
}

export class MarketingError extends Error {}

/** Only the owner changes these. Switching on needs a sender, a postal address and working e-mail settings. */
export async function setMarketingSettings(patch: Partial<MarketingSettings>, by: string, role: "owner" | "staff"): Promise<MarketingSettings> {
  if (role !== "owner") throw new MarketingError("Tik savininkas gali keisti naujienlaiškių nustatymus.");
  const cur = await marketingSettings();
  const next: MarketingSettings = { ...cur };
  if (typeof patch.senderName === "string") next.senderName = patch.senderName.trim().slice(0, 80);
  if (typeof patch.postalAddress === "string") next.postalAddress = patch.postalAddress.trim().slice(0, 200);
  if (patch.perRun !== undefined) next.perRun = Math.max(1, Math.min(500, Math.floor(Number(patch.perRun)) || DEFAULTS.perRun));
  if (patch.perDay !== undefined) next.perDay = Math.max(1, Math.min(5000, Math.floor(Number(patch.perDay)) || DEFAULTS.perDay));
  if (typeof patch.enabled === "boolean") next.enabled = patch.enabled;
  if (next.enabled) {
    if (next.senderName.length < 2) throw new MarketingError("Įveskite siuntėjo pavadinimą.");
    if (next.postalAddress.length < 10) throw new MarketingError("Įveskite pašto adresą: jis rodomas kiekviename laiške.");
    if (!(await smtpFor("newsletter"))) throw new MarketingError("Pirmiausia sukonfigūruokite el. pašto siuntimą (SMTP).");
    if (!process.env.APP_SECRET_KEY) throw new MarketingError("APP_SECRET_KEY nenustatytas: be jo negalima pasirašyti atsisakymo nuorodų.");
    if (!(await realTestPassed())) throw new MarketingError(NOT_VERIFIED);
  }
  next.changedBy = by; next.changedAt = new Date().toISOString();
  await setSetting("engagement:marketing-email", next);
  return next;
}

/** D4: newsletters go out only through the newsletter service a real test message went through, with these exact settings. */
const NOT_VERIFIED = "Pirmiausia išsiųskite bandomąjį laišką per naujienlaiškių paslaugą: be sėkmingo tikro bandymo naujienlaiškiai nesiunčiami.";
async function realTestPassed(): Promise<boolean> {
  if (transportOverride || mailTransportIsTest()) return true; // a recording transport in tests never reaches a provider
  return (await newsletterVerified()).verified;
}

export type ReadinessItem = { key: string; ok: boolean; required: boolean; label: string; detail: string };
/**
 * The owner's launch checklist for newsletters (plan Phase 9). Ready only for the newsletter service that was really
 * tested with its current settings; changing the host, port, user or sender address needs a new test. Bounces and spam
 * complaints that reach the sender's mailbox later are not read automatically: the checklist says how to record them.
 */
export async function marketingReadiness(): Promise<{ ready: boolean; enabled: boolean; items: ReadinessItem[] }> {
  const s = await marketingSettings();
  const service = await smtpFor("newsletter").catch(() => null);
  const verified = await newsletterVerified();
  const { campaigns } = await runtime();
  const items: ReadinessItem[] = [
    { key: "service", ok: Boolean(service), required: true, label: "Naujienlaiškių el. pašto paslauga", detail: service ? `${service.host}:${service.port}` : "Nesukonfigūruota." },
    { key: "real_test", ok: verified.verified, required: true, label: "Tikras bandomasis laiškas", detail: verified.verified ? `Pavyko ${verified.at}. Pakeitus serverį, prisijungimą ar siuntėją reikės naujo bandymo.` : "Dar neišsiųstas su dabartiniais nustatymais." },
    { key: "sender", ok: s.senderName.length >= 2, required: true, label: "Siuntėjo pavadinimas", detail: s.senderName || "Neįvestas." },
    { key: "postal_address", ok: s.postalAddress.length >= 10, required: true, label: "Pašto adresas laiškuose", detail: s.postalAddress || "Neįvestas." },
    { key: "unsubscribe_key", ok: Boolean(process.env.APP_SECRET_KEY && process.env.APP_SECRET_KEY.length >= 32) && Boolean(siteUrl()), required: true, label: "Atsisakymo nuoroda", detail: "Pasirašyta vieno paspaudimo nuoroda ir List-Unsubscribe antraštės kiekviename laiške; reikia APP_SECRET_KEY ir SITE_URL." },
    { key: "bounces", ok: true, required: false, label: "Grįžę laiškai ir skundai", detail: `Nuolatinis atmetimas siunčiant užblokuojamas automatiškai. Vėliau gauti grįžę laiškai ar skundai dėl šlamšto automatiškai neskaitomi: įrašykite adresą „Neberašyti šiam adresui“. Užblokuotų adresų: ${campaigns.suppressionCount()}.` },
    { key: "enabled", ok: s.enabled, required: false, label: "Naujienlaiškiai įjungti", detail: s.enabled ? "Įjungti." : "Išjungti. Užsakymų laiškai siunčiami bet kuriuo atveju." },
  ];
  return { ready: items.filter((i) => i.required).every((i) => i.ok), enabled: s.enabled, items };
}

/** Visits per contact, from orders linked to contacts (cancelled orders do not count). */
export async function contactStats(): Promise<Stats> {
  const { engine } = await runtime();
  const link = new Map((engine.db.prepare("SELECT source_id, contact_id FROM eng_contact_links WHERE source_type = 'order'").all() as { source_id: string; contact_id: string }[]).map((r) => [r.source_id, r.contact_id]));
  const stats: Stats = {};
  for (const o of await db.order.findMany({ where: { status: { not: "cancelled" } }, select: { id: true, createdAt: true } })) {
    const cid = link.get(o.id);
    if (!cid) continue;
    const s = (stats[cid] ??= { count: 0, lastAt: null });
    s.count++;
    const at = o.createdAt.toISOString();
    if (!s.lastAt || at > s.lastAt) s.lastAt = at;
  }
  return stats;
}

export async function unsubscribeKeyBytes(): Promise<Uint8Array> {
  const secret = process.env.APP_SECRET_KEY || "";
  if (secret.length < 32) throw new MarketingError("APP_SECRET_KEY nenustatytas.");
  return unsubscribeKey(secret);
}

export const siteUrl = () => (process.env.SITE_URL || process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "");
const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The message as it is sent: plain-text body as paragraphs, then who sends it, why the person gets it, and how to stop. */
export function composeMessage(c: Pick<Campaign, "subject" | "body">, r: Pick<Recipient, "name" | "unsubscribeToken">, s: Pick<MarketingSettings, "senderName" | "postalAddress">, base: string) {
  const url = `${base}/api/unsubscribe?t=${encodeURIComponent(r.unsubscribeToken)}`;
  const first = (r.name || "").trim().split(/\s+/)[0] || "";
  const paras = c.body.split(/\n{2,}|\r?\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p style="line-height:1.6">${esc(p)}</p>`).join("");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:auto;padding:24px;color:#241a13">${first ? `<p>Sveiki, ${esc(first)},</p>` : ""}${paras}
<div style="margin-top:24px;padding-top:12px;border-top:1px solid #ded0bd;font-size:12px;color:#74665b;line-height:1.6">${esc(s.senderName)} · ${esc(s.postalAddress)}<br>Gaunate šį laišką, nes sutikote gauti mūsų naujienas.<br><a href="${esc(url)}" style="color:#74665b">Atsisakyti naujienlaiškių</a> — vienu paspaudimu, be prisijungimo.</div></div>`;
  return { subject: c.subject, html, headers: { "List-Unsubscribe": `<${url}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }, unsubscribeUrl: url };
}

let transportOverride: ((to: string, msg: ReturnType<typeof composeMessage>) => Promise<SendResult>) | null = null;
/** Tests replace the SMTP transport with a recorder; production never calls this. */
export function setMarketingTransport(fn: typeof transportOverride) { transportOverride = fn; }

async function deliver(to: string, msg: ReturnType<typeof composeMessage>, s: MarketingSettings): Promise<SendResult> {
  if (transportOverride) return transportOverride(to, msg);
  const cfg = await smtpFor("newsletter");
  if (!cfg) return { ok: false, state: "failed", error: "email-disabled" };
  const r = await sendVia(cfg, { to, subject: msg.subject, html: msg.html, headers: msg.headers, fromName: s.senderName });
  if (r.ok) return { ok: true, receipt: r.receipt };
  // A refusal of the recipient address (5xx) is permanent: the address is suppressed so it is not tried again.
  return { ok: false, state: r.state, error: r.error, permanent: r.state === "failed" && /\b(55[0-3]|5\.1\.[0-9])\b|recipient|mailbox|address/i.test(r.error) };
}

/** Send the next batch of one approved campaign. Refused while marketing e-mail is switched off. */
export async function sendCampaignBatch(id: string, now = new Date().toISOString()) {
  const s = await marketingSettings();
  if (!s.enabled) throw new MarketingError("Naujienlaiškiai išjungti. Savininkas juos įjungia nustatymuose.");
  // Settings changed after switching on (another server or sender): nothing goes out until a new real test passes.
  if (!(await realTestPassed())) throw new MarketingError(NOT_VERIFIED);
  const base = siteUrl();
  if (!base) throw new MarketingError("Nustatykite SITE_URL: be jo atsisakymo nuoroda neveiktų.");
  const { campaigns } = await runtime();
  return campaigns.sendBatch(id, {
    stats: await contactStats(), thresholds: await segmentThresholds(), now, limits: { perRun: s.perRun, perDay: s.perDay }, key: await unsubscribeKeyBytes(),
    send: (r, c) => deliver(r.email, composeMessage(c, r, s, base), s),
  });
}

/** Scheduled: continue every approved or sending campaign. Does nothing while switched off. */
export async function sendDueCampaigns(now = new Date().toISOString()) {
  const s = await marketingSettings();
  if (!s.enabled) return { enabled: false, campaigns: [] as { id: string; sent: number; remaining: number }[] };
  const { campaigns } = await runtime();
  const out: { id: string; sent: number; remaining: number }[] = [];
  for (const c of campaigns.list().filter((x) => x.state === "approved" || x.state === "sending").reverse()) {
    const r = await sendCampaignBatch(c.id, now);
    out.push({ id: c.id, sent: r.sent, remaining: r.remaining });
  }
  return { enabled: true, campaigns: out };
}

export async function unsubscribe(token: string) {
  const { campaigns } = await runtime();
  return campaigns.unsubscribe(token, await unsubscribeKeyBytes(), new Date().toISOString());
}
