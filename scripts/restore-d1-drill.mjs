import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { runWrangler } from "./cloudflare-command.mjs";

const args = process.argv.slice(2);
if (args.includes("--remote")) throw new Error("Restore drill refuses --remote. Production restoration must use an explicit operator-reviewed D1 Time Travel command after a separate incident decision.");
const arg = (name, fallback = "") => { const i = args.indexOf(`--${name}`); return i >= 0 ? String(args[i + 1] || "").trim() : fallback; };
const manifestPath = resolve(arg("manifest"));
if (!manifestPath || !existsSync(manifestPath)) throw new Error("Use --manifest <private-backup/manifest.json>.");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
if (manifest.format !== "growth-os-d1-backup-v1") throw new Error("Unsupported Growth OS backup manifest.");
const sqlPath = resolve(dirname(manifestPath), String(manifest.sqlFile || ""));
if (!existsSync(sqlPath)) throw new Error("Backup SQL file is missing.");
const sql = readFileSync(sqlPath);
const sha = createHash("sha256").update(sql).digest("hex");
if (sha !== manifest.sqlSha256) throw new Error("Backup SQL checksum mismatch; restore drill aborted.");
const configPath = resolve(arg("config", "wrangler.jsonc"));
const database = arg("database", String(manifest.database || ""));
const persist = resolve(`.growth-os-drills/d1-restore-${Date.now()}`);
mkdirSync(persist, { recursive: true });
try {
  runWrangler(["d1", "execute", database, "--local", `--persist-to=${persist}`, `--file=${sqlPath}`, "--yes", "--config", configPath], { inherit: true });
  const required = ["businesses", "execution_workflows", "business_outcome_receipts", "monitoring_runs", "agency_attention_states", "production_certification_runs"];
  const query = `SELECT name FROM sqlite_master WHERE type='table' AND name IN (${required.map((name) => `'${name}'`).join(",")}) ORDER BY name;`;
  const output = runWrangler(["d1", "execute", database, "--local", `--persist-to=${persist}`, `--command=${query}`, "--json", "--config", configPath]);
  for (const name of required) if (!output.includes(name)) throw new Error(`Restored local D1 is missing required table ${name}.`);
  console.log(`PASS: local restore drill imported the backup and found ${required.length} required tables.`);
  console.log("Production D1 was not modified.");
} finally {
  if (!args.includes("--keep")) rmSync(persist, { recursive: true, force: true });
}
