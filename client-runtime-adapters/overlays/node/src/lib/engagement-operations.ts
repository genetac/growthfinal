import path from "node:path";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { db } from "./db";
import { getSetting, setSetting } from "./settings";
import { dataDir, engagementDbFile, legacyDbFile, openSqlite, runtime } from "./engagement-runtime";
import { PrivacyStore } from "./engagement/adapters/sqlite/privacy";
import { normalizeEmail } from "./engagement/packages/engagement-core/src/index";

/**
 * Operations for a client installation (plan Phase 11): a consistent backup of both databases, a check that backup files
 * can be restored, the ledger integrity check, and a member's data for an access request. Same behaviour as the PHP kit's
 * Engagement/Operations.php. This kit keeps two files: the site database (DATABASE_URL) and the engagement ledger.
 */

export class OperationsError extends Error { status: number; constructor(m: string, status = 400) { super(m); this.status = status; } }

type Row = Record<string, unknown>;
const appDbFile = () => { const u = process.env.DATABASE_URL || ""; return u.startsWith("file:") ? path.resolve(u.slice(5)) : legacyDbFile(); };
const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");
const stamp = () => new Date().toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-");

/** Writes consistent copies (SQLite VACUUM INTO) of both databases and records them for the owner's health view. */
export async function backup(dir?: string) {
  const target = path.resolve(dir || path.join(dataDir(), "backups"));
  mkdirSync(target, { recursive: true, mode: 0o700 });
  const at = stamp();
  const files = { app: path.join(target, `custom-${at}.db`), engagement: path.join(target, `engagement-${at}.db`) };
  for (const f of Object.values(files)) if (existsSync(f)) throw new OperationsError(`${f} already exists`);
  const app = openSqlite(appDbFile(), true) as unknown as { exec(s: string): void; close(): void };
  try { app.exec(`VACUUM INTO '${files.app.replace(/'/g, "''")}'`); } finally { app.close(); }
  const { engine } = await runtime();
  (engine.db as unknown as { exec(s: string): void }).exec(`VACUUM INTO '${files.engagement.replace(/'/g, "''")}'`);
  for (const f of Object.values(files)) chmodSync(f, 0o600);
  const check = restoreCheck(files.app, files.engagement);
  const record = { at: new Date().toISOString(), file: path.basename(files.app), engagementFile: path.basename(files.engagement), bytes: statSync(files.app).size + statSync(files.engagement).size, sha256: sha(files.app), engagementSha256: sha(files.engagement), restorable: check.ok };
  await setSetting("engagement:last-backup", record);
  return { ...record, paths: files, check };
}

/**
 * Opens backup files on their own (never the live databases) and checks they can be restored: SQLite's integrity check,
 * the expected tables, and every account balance equals the sum of its ledger entries.
 */
export function restoreCheck(appFile: string, engagementFile: string) {
  const out = { ok: true, files: [] as string[], sqlite: [] as string[], missingTables: [] as string[], accounts: 0, balanceMismatches: [] as string[] };
  for (const [file, need] of [[appFile, ["Order", "User", "Setting"]], [engagementFile, ["eng_accounts", "eng_entries", "eng_contacts", "eng_consents"]]] as const) {
    if (!existsSync(file)) throw new OperationsError(`no such file: ${file}`);
    const h = openSqlite(file, true) as unknown as { prepare(s: string): { all(): Row[]; get(): Row }; close(): void };
    try {
      out.files.push(path.basename(file));
      const integrity = h.prepare("PRAGMA integrity_check").all().map((r) => String(Object.values(r)[0]));
      if (!(integrity.length === 1 && integrity[0] === "ok")) out.sqlite.push(...integrity.slice(0, 20).map((x) => `${path.basename(file)}: ${x}`));
      const tables = h.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => String(r.name));
      out.missingTables.push(...need.filter((t) => !tables.includes(t)));
      if ((need as readonly string[]).includes("eng_accounts") && !out.missingTables.length) {
        out.accounts = Number(h.prepare("SELECT COUNT(*) AS n FROM eng_accounts").get().n);
        out.balanceMismatches = h.prepare("SELECT a.id FROM eng_accounts a LEFT JOIN (SELECT account_id, SUM(delta) AS s FROM eng_entries GROUP BY account_id) e ON e.account_id = a.id WHERE a.balance != COALESCE(e.s, 0) ORDER BY a.id LIMIT 50").all().map((r) => String(r.id));
      }
    } finally { h.close(); }
  }
  out.ok = out.sqlite.length === 0 && out.missingTables.length === 0 && out.balanceMismatches.length === 0;
  return out;
}

export async function integrity() {
  const { engine } = await runtime();
  return new PrivacyStore(engine).integrity();
}

/** Owner only: everything the programs hold about one person, plus their orders in this kit. The request is logged. */
export async function exportMember(who: { contactId?: string; email?: string }, by: string, role: "owner" | "staff") {
  if (role !== "owner") throw new OperationsError("Duomenų išrašą gali parengti tik savininkas.", 403);
  const { engine, contacts, campaigns } = await runtime();
  let id: string | null = who.contactId || null;
  if (!id && who.email) {
    const email = normalizeEmail(who.email);
    id = email ? ((engine.db.prepare("SELECT id FROM eng_contacts WHERE tenant_id = ? AND email_norm = ? ORDER BY merged_into IS NOT NULL, created_at LIMIT 1").get(engine.tenant, email) as Row | undefined)?.id as string | undefined) ?? null : null;
  }
  if (!id) throw new OperationsError("Klientas nerastas.", 404);
  const store = new PrivacyStore(engine);
  const survivor = store.survivor(id);
  const c = survivor ? contacts.get(survivor) : undefined;
  if (!survivor || !c) throw new OperationsError("Klientas nerastas.", 404);
  const data = store.exportContact(survivor, c.emailNorm ? campaigns.suppressedAt(c.emailNorm) !== null : null)!;
  const orderIds = data.links.filter((l) => l.type === "order").map((l) => l.id);
  const or = [...(c.userId ? [{ userId: c.userId }] : []), ...(orderIds.length ? [{ id: { in: orderIds } }] : [])];
  const orders = or.length ? (await db.order.findMany({ where: { OR: or }, orderBy: { createdAt: "asc" }, select: { number: true, type: true, status: true, total: true, paymentStatus: true, createdAt: true } }))
    .map((o) => ({ number: o.number, type: o.type, status: o.status, total: Number(o.total), paymentStatus: o.paymentStatus, createdAt: new Date(o.createdAt).toISOString() })) : [];
  await logPrivacy("export", survivor, by);
  return {
    generatedAt: new Date().toISOString(), generatedBy: by, business: process.env.SITE_URL || "", data, orders,
    notes: ["Taškai neturi piniginės vertės.", "Naujienlaiškių blokavimo sąraše saugoma tik adreso maiša (hash), todėl nurodoma tik taip / ne.", "Užsakymai saugomi pagal apskaitos ir mokesčių taisykles; jų trynimą sprendžia verslas."],
  };
}

type LogRow = { action: "export" | "erase"; contact: string; by: string; at: string };
/** Who prepared an export or erased someone, and when; kept to show requests were handled. No personal data. */
export async function logPrivacy(action: LogRow["action"], contactId: string, by: string) {
  const log = (await getSetting<LogRow[]>("engagement:privacy-log")) || [];
  log.push({ action, contact: createHash("sha256").update(`privacy:${contactId}`).digest("hex"), by, at: new Date().toISOString() });
  await setSetting("engagement:privacy-log", log.slice(-500));
}
export async function privacyLog() {
  return [...((await getSetting<LogRow[]>("engagement:privacy-log")) || []).slice(-50)].reverse();
}
