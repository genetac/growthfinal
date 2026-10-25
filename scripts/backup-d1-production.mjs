import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { runWrangler } from "./cloudflare-command.mjs";
import { productRelease } from "./product-release.mjs";

const args = process.argv.slice(2);
const arg = (name, fallback = "") => { const i = args.indexOf(`--${name}`); return i >= 0 ? String(args[i + 1] || "").trim() : fallback; };
const configPath = resolve(arg("config", "wrangler.jsonc"));
if (!existsSync(configPath)) throw new Error("wrangler.jsonc is required before a production backup can run.");
const config = JSON.parse(readFileSync(configPath, "utf8"));
const database = arg("database", config.d1_databases?.find((entry) => entry.binding === "DB")?.database_name || "");
if (!database) throw new Error("Could not resolve the production D1 database name.");
const stamp = new Date().toISOString().replaceAll(":", "-").replaceAll(".", "-");
const outputDir = resolve(arg("output-dir", `.growth-os-backups/${stamp}`));
mkdirSync(outputDir, { recursive: true });
const sqlPath = resolve(outputDir, "growth-os-d1.sql");
const timeTravelPath = resolve(outputDir, "time-travel.json");

const travelRaw = runWrangler(["d1", "time-travel", "info", database, "--json", "--config", configPath]);
writeFileSync(timeTravelPath, travelRaw.endsWith("\n") ? travelRaw : `${travelRaw}\n`);
runWrangler(["d1", "export", database, "--remote", "--skip-confirmation", `--output=${sqlPath}`, "--config", configPath], { inherit: true });
const sql = readFileSync(sqlPath);
if (sql.length < 128) throw new Error("D1 export is unexpectedly small; backup certification failed.");
const sha256 = createHash("sha256").update(sql).digest("hex");
const manifest = {
  format: "growth-os-d1-backup-v1",
  releaseVersion: productRelease,
  database,
  createdAt: new Date().toISOString(),
  sqlFile: "growth-os-d1.sql",
  sqlBytes: sql.length,
  sqlSha256: sha256,
  timeTravelFile: "time-travel.json",
  boundary: "This is a remote D1 export plus a Time Travel bookmark snapshot. It contains customer/business data and must be stored privately; it is intentionally excluded from release ZIPs.",
};
writeFileSync(resolve(outputDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Production D1 backup certified: ${outputDir}`);
console.log(`SHA-256 ${sha256}`);
