import { createHash } from "node:crypto";
import nodemailer from "growthos-smtp";
import { getSetting, getSettings, setSetting, type EmailSettings } from "./settings";
import { decryptSecret, encryptSecret } from "./vault";

/**
 * Mail services, set up by hand from the admin panel. Every common provider is reached over SMTP with TLS, so one
 * form covers them: pick the provider, paste the login and password (or API key), send a test. The main service
 * sends order and account e-mails; newsletters use it too unless a separate newsletter service is set up.
 * Passwords and keys are stored encrypted and never sent back to the browser.
 */
export interface MailPreset {
  id: string; name: string; host: string; port: number; secure: boolean;
  userHint: string; passHint: string; note: string;
  /** Host that depends on a region (Amazon SES). {region} is replaced. */
  regionHost?: string; regions?: string[];
  /** Extra headers on newsletter messages (Postmark sends bulk mail on its broadcast stream). */
  newsletterHeaders?: Record<string, string>;
}

export const MAIL_PRESETS: MailPreset[] = [
  { id: "gmail", name: "Gmail / Google Workspace", host: "smtp.gmail.com", port: 465, secure: true, userHint: "your full Gmail address", passHint: "an app password (Google account → Security → App passwords)", note: "Needs 2-step verification. Google limits a mailbox to about 500 messages a day (2,000 on Workspace)." },
  { id: "microsoft365", name: "Microsoft 365 / Exchange Online", host: "smtp.office365.com", port: 587, secure: false, userHint: "the mailbox address", passHint: "the mailbox password or an app password", note: "An administrator must allow SMTP AUTH for this mailbox." },
  { id: "outlook", name: "Outlook.com / Hotmail", host: "smtp-mail.outlook.com", port: 587, secure: false, userHint: "your Outlook address", passHint: "an app password", note: "Personal accounts have low daily limits; use a business service for newsletters." },
  { id: "brevo", name: "Brevo (Sendinblue)", host: "smtp-relay.brevo.com", port: 587, secure: false, userHint: "your Brevo SMTP login", passHint: "an SMTP key (Brevo → SMTP & API)", note: "Verify the sender domain in Brevo first." },
  { id: "sendgrid", name: "SendGrid", host: "smtp.sendgrid.net", port: 465, secure: true, userHint: "the word apikey", passHint: "a SendGrid API key with Mail Send access", note: "Verify the sender identity in SendGrid first." },
  { id: "mailgun-eu", name: "Mailgun (EU)", host: "smtp.eu.mailgun.org", port: 587, secure: false, userHint: "the SMTP login, e.g. postmaster@mg.yourdomain.lt", passHint: "the SMTP password for that login", note: "Use the US host if your Mailgun domain is in the US region." },
  { id: "mailgun-us", name: "Mailgun (US)", host: "smtp.mailgun.org", port: 587, secure: false, userHint: "the SMTP login, e.g. postmaster@mg.yourdomain.com", passHint: "the SMTP password for that login", note: "" },
  { id: "ses", name: "Amazon SES", host: "email-smtp.eu-central-1.amazonaws.com", port: 465, secure: true, regionHost: "email-smtp.{region}.amazonaws.com", regions: ["eu-central-1", "eu-west-1", "eu-north-1", "us-east-1", "us-west-2"], userHint: "the SES SMTP user name (not the IAM access key)", passHint: "the SES SMTP password", note: "New SES accounts are in the sandbox until AWS approves production access." },
  { id: "postmark", name: "Postmark", host: "smtp.postmarkapp.com", port: 587, secure: false, userHint: "the server API token", passHint: "the same server API token", note: "Newsletters go on Postmark's broadcast stream; create it in the server first.", newsletterHeaders: { "X-PM-Message-Stream": "broadcast" } },
  { id: "mailjet", name: "Mailjet", host: "in-v3.mailjet.com", port: 587, secure: false, userHint: "the API key", passHint: "the secret key", note: "" },
  { id: "zoho", name: "Zoho Mail (EU)", host: "smtp.zoho.eu", port: 465, secure: true, userHint: "your Zoho address", passHint: "an app-specific password", note: "Use smtp.zoho.com for accounts outside the EU." },
  { id: "custom", name: "Other SMTP server (hosting mailbox)", host: "", port: 587, secure: false, userHint: "the mailbox login", passHint: "the mailbox password", note: "Use port 465 with SSL, or 587 with STARTTLS. Unencrypted SMTP is not allowed." },
];

export type MailTarget = "main" | "newsletter";
export interface MailServiceView { preset: string; enabled: boolean; host: string; port: number; secure: boolean; user: string; from: string; fromName: string; passwordSet: boolean; useMain?: boolean; region?: string }
interface StoredNewsletter { preset: string; enabled: boolean; useMain: boolean; host: string; port: number; secure: boolean; user: string; pass: string; from: string; fromName: string; region?: string }
export interface SmtpConfig { host: string; port: number; secure: boolean; user: string; pass: string; from: string; fromName: string; headers: Record<string, string> }
export interface MailTest { target: MailTarget; at: string; ok: boolean; to: string; error?: string }

export class MailServiceError extends Error {}

const presetOf = (id: string) => MAIL_PRESETS.find((p) => p.id === id);
const detectPreset = (host: string) => MAIL_PRESETS.find((p) => p.host && p.host === host)?.id ?? (/^email-smtp\.[a-z0-9-]+\.amazonaws\.com$/.test(host) ? "ses" : host ? "custom" : "gmail");

async function newsletterStored(): Promise<StoredNewsletter> {
  const s = await getSetting<Partial<StoredNewsletter>>("engagement:newsletter-email");
  return { preset: "custom", enabled: false, useMain: true, host: "", port: 587, secure: false, user: "", pass: "", from: "", fromName: "", ...(s || {}) };
}

/** What the admin panel shows. Never includes a password. */
export async function mailServices() {
  const main = (await getSettings()).email;
  const nl = await newsletterStored();
  const mainView: MailServiceView = { preset: ((await getSetting<{ preset?: string }>("engagement:mail-preset")) || {}).preset ?? detectPreset(main.host), enabled: main.enabled, host: main.host, port: main.port, secure: main.secure, user: main.user, from: main.from, fromName: main.fromName, passwordSet: Boolean(main.pass) };
  const nlView: MailServiceView = { preset: nl.preset, enabled: nl.enabled, useMain: nl.useMain, host: nl.host, port: nl.port, secure: nl.secure, user: nl.user, from: nl.from, fromName: nl.fromName, passwordSet: Boolean(nl.pass), region: nl.region };
  return { presets: MAIL_PRESETS, main: mainView, newsletter: nlView, lastTest: (await getSetting<MailTest>("engagement:mail-last-test")) || null };
}

function validate(v: { host: string; port: number; secure: boolean; user: string; from: string }) {
  const errors: string[] = [];
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(v.host) || v.host.length > 200) errors.push("Įveskite SMTP serverio adresą, pvz. smtp.example.lt.");
  if (!Number.isInteger(v.port) || v.port < 1 || v.port > 65535) errors.push("Prievadas turi būti 1–65535.");
  if (v.port === 25 && !v.secure) errors.push("25 prievadas be šifravimo neleidžiamas: naudokite 465 arba 587.");
  if (!v.user || v.user.length > 200) errors.push("Įveskite prisijungimo vardą.");
  if (v.from && !/^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(v.from)) errors.push("Siuntėjo adresas netinkamas.");
  return errors;
}

/** Owner only. An empty password keeps the stored one. Choosing a preset fills host, port and encryption. */
export async function saveMailService(target: MailTarget, input: Record<string, unknown>, by: string, role: "owner" | "staff") {
  if (role !== "owner") throw new MailServiceError("Tik savininkas gali keisti pašto paslaugos nustatymus.");
  const str = (k: string, max = 200) => (typeof input[k] === "string" ? (input[k] as string).trim().slice(0, max) : undefined);
  const preset = presetOf(str("preset") ?? "custom") ?? presetOf("custom")!;
  const region = str("region");
  if (preset.regions && region && !preset.regions.includes(region)) throw new MailServiceError("Nežinomas regionas.");
  const fromPreset = preset.id !== "custom";
  const host = fromPreset ? (preset.regionHost && region ? preset.regionHost.replace("{region}", region) : preset.host) : (str("host") ?? "").toLowerCase();
  const port = fromPreset ? preset.port : Math.trunc(Number(input.port ?? 587));
  const secure = fromPreset ? preset.secure : input.secure === true || port === 465;
  if (target === "newsletter") {
    const cur = await newsletterStored();
    const useMain = input.useMain !== false;
    const next: StoredNewsletter = { ...cur, useMain, preset: preset.id, region, enabled: input.enabled === true };
    if (!useMain) {
      Object.assign(next, { host, port, secure, user: str("user") ?? cur.user, from: str("from") ?? cur.from, fromName: str("fromName", 80) ?? cur.fromName });
      const bad = validate(next);
      if (bad.length) throw new MailServiceError(bad.join(" "));
      const pass = typeof input.pass === "string" && input.pass ? input.pass : null;
      next.pass = pass ? encryptSecret(pass) : cur.pass;
      if (!next.pass) throw new MailServiceError("Įveskite slaptažodį arba API raktą.");
    }
    await setSetting("engagement:newsletter-email", next);
  } else {
    const cur = (await getSettings()).email;
    const next: EmailSettings = { ...cur, host, port, secure, user: str("user") ?? cur.user, from: str("from") ?? cur.from, fromName: str("fromName", 80) ?? cur.fromName, enabled: input.enabled === true };
    const bad = validate(next);
    if (bad.length) throw new MailServiceError(bad.join(" "));
    const pass = typeof input.pass === "string" && input.pass ? input.pass : cur.pass;
    if (!pass) throw new MailServiceError("Įveskite slaptažodį arba API raktą.");
    await setSetting("email", { ...next, pass }); // setSetting encrypts the password of "email"
    await setSetting("engagement:mail-preset", { preset: preset.id, region, by, at: new Date().toISOString() });
  }
  return mailServices();
}

/** The connection a target really uses: newsletters fall back to the main service unless a separate one is set up and switched on. */
export async function smtpFor(target: MailTarget): Promise<SmtpConfig | null> {
  if (target === "newsletter") {
    const nl = await newsletterStored();
    if (!nl.useMain && nl.enabled && nl.host && nl.user && nl.pass) {
      return { host: nl.host, port: nl.port, secure: nl.secure, user: nl.user, pass: decryptSecret(nl.pass), from: nl.from || nl.user, fromName: nl.fromName, headers: presetOf(nl.preset)?.newsletterHeaders ?? {} };
    }
  }
  const m = (await getSettings()).email;
  if (!m.enabled || !m.host || !m.user || !m.pass) return null;
  const preset = ((await getSetting<{ preset?: string }>("engagement:mail-preset")) || {}).preset ?? detectPreset(m.host);
  return { host: m.host, port: m.port, secure: m.secure, user: m.user, pass: m.pass, from: m.from || m.user, fromName: m.fromName, headers: target === "newsletter" ? presetOf(preset)?.newsletterHeaders ?? {} : {} };
}

export type Sent = { ok: true; receipt: string } | { ok: false; state: "failed" | "uncertain"; error: string };
let override: ((cfg: SmtpConfig, msg: { to: string; subject: string; html: string; headers: Record<string, string>; fromName: string }) => Promise<Sent>) | null = null;
/** Tests replace SMTP with a recorder; production never calls this. */
export function setMailTransportForTests(fn: typeof override) { override = fn; }
/** True only inside automated tests: mail goes to a recorder and never reaches a provider. */
export const mailTransportIsTest = () => override !== null;

export async function sendVia(cfg: SmtpConfig, msg: { to: string; subject: string; html: string; headers?: Record<string, string>; fromName?: string }): Promise<Sent> {
  const headers = { ...cfg.headers, ...(msg.headers || {}) };
  const fromName = (msg.fromName || cfg.fromName || "").replace(/["\r\n]/g, "");
  if (override) return override(cfg, { to: msg.to, subject: msg.subject, html: msg.html, headers, fromName });
  try {
    const tr = nodemailer.createTransport({ host: cfg.host, port: cfg.port, secure: cfg.secure, requireTLS: !cfg.secure, tls: { minVersion: "TLSv1.2" }, auth: { user: cfg.user, pass: cfg.pass }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 30000 });
    const r = await tr.sendMail({ from: `"${fromName}" <${cfg.from}>`, to: msg.to, subject: msg.subject, html: msg.html, headers });
    if (!r.accepted?.length) return { ok: false, state: "failed", error: "The server did not accept the recipient." };
    return { ok: true, receipt: String(r.messageId || "").slice(0, 300) };
  } catch (e) {
    const code = (e as { responseCode?: number }).responseCode;
    // 5xx means the server refused (wrong address, rejected login): nothing was sent. Anything else may or may not have gone.
    return { ok: false, state: typeof code === "number" && code >= 500 ? "failed" : "uncertain", error: (e instanceof Error ? e.message : "send failed").slice(0, 200) };
  }
}

/** Send a short test message through a target and remember the outcome for the panel. */
export async function testMailService(target: MailTarget, to: string, by: string, role: "owner" | "staff"): Promise<MailTest> {
  if (role !== "owner") throw new MailServiceError("Tik savininkas gali siųsti bandomąjį laišką.");
  if (!/^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(to)) throw new MailServiceError("Įveskite tikrą el. pašto adresą.");
  const cfg = await smtpFor(target);
  const at = new Date().toISOString();
  const result: MailTest = !cfg
    ? { target, at, ok: false, to, error: "Pašto paslauga dar nesukonfigūruota arba išjungta." }
    : await sendVia(cfg, { to, subject: "Bandomasis laiškas", html: `<p>Pašto paslauga veikia (${target === "newsletter" ? "naujienlaiškiams" : "užsakymų laiškams"}). Siuntė: ${by.replace(/[<>&"]/g, "")}.</p>` })
      .then((r) => (r.ok ? { target, at, ok: true, to } : { target, at, ok: false, to, error: r.error }));
  await setSetting("engagement:mail-last-test", result);
  // Decision D4: newsletters count as verified only after a real message went through the connection they use.
  // A test transport (automated tests) never verifies anything.
  if (result.ok && cfg && !override) await setSetting("engagement:newsletter-verified", { fingerprint: connectionFingerprint(cfg), at, to, by });
  return result;
}

const connectionFingerprint = (c: SmtpConfig) => createHash("sha256").update([c.host, c.port, c.user, c.from].join("|")).digest("hex");

/** True when the connection newsletters use now is the one a real test message went through (D4). Changing the service clears it. */
export async function newsletterVerified(): Promise<{ verified: boolean; at: string | null }> {
  const v = await getSetting<{ fingerprint: string; at: string }>("engagement:newsletter-verified");
  if (!v) return { verified: false, at: null };
  const cfg = await smtpFor("newsletter").catch(() => null); // no key or no service: not verified
  const ok = Boolean(v && cfg && v.fingerprint === connectionFingerprint(cfg));
  return { verified: ok, at: ok ? v!.at : null };
}
