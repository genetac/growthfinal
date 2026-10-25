#!/usr/bin/env node
/**
 * scripts/rehearse-d1-migrations.mjs — local, production-safe D1 migration rehearsal (F-03 / DB-001).
 *
 * Proves that `wrangler d1 migrations apply` actually executes the drizzle/*.sql
 * chain against a real local D1 (miniflare) database:
 *   1. validates that the wrangler config declares `migrations_dir` pointing at a
 *      directory that contains migration files (loud failure when missing — the
 *      silent "no migrations to apply" defect DB-001 described must stay impossible);
 *   2. applies the chain to a THROWAWAY local D1 database (`--persist-to` a temp dir);
 *   3. writes a per-run report and exits non-zero when the chain fails.
 *
 * This script NEVER touches a remote database: `--remote` is refused. Production
 * migration remains scripts/apply-d1-migrations-production.mjs (backup-first, guarded).
 *
 * Usage:
 *   node scripts/rehearse-d1-migrations.mjs [--config wrangler.example.jsonc] [--json-report <path>]
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runWrangler } from "./cloudflare-command.mjs";

const args = process.argv.slice(2);
if (args.includes("--remote")) {
  throw new Error("rehearse-d1-migrations refuses --remote. Local rehearsal only; production apply stays behind scripts/apply-d1-migrations-production.mjs.");
}
const arg = (name, fallback = "") => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? String(args[i + 1] || "").trim() : fallback;
};
const configPath = resolve(arg("config", "wrangler.example.jsonc"));
const jsonReportPath = arg("json-report") ? resolve(arg("json-report")) : null;
if (!existsSync(configPath)) throw new Error(`Wrangler config not found: ${configPath}`);

const configText = readFileSync(configPath, "utf8");
const config = JSON.parse(configText.replace(/^\s*\/\/.*$/gm, ""));
const d1 = (config.d1_databases || []).find((entry) => entry.binding === "DB");
if (!d1) throw new Error(`Config ${configPath} does not declare a d1_databases entry with binding "DB".`);
if (!d1.migrations_dir) {
  throw new Error(`Config ${configPath} does not declare d1_databases[].migrations_dir. Wrangler would silently apply ZERO migrations (DB-001 regression). Add "migrations_dir": "drizzle" (or the authoritative migration directory).`);
}
const migrationsDir = resolve(dirname(configPath), d1.migrations_dir);
if (!existsSync(migrationsDir)) throw new Error(`migrations_dir "${d1.migrations_dir}" does not exist (resolved: ${migrationsDir}).`);
const migrationFiles = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
if (migrationFiles.length === 0) throw new Error(`migrations_dir "${d1.migrations_dir}" contains no .sql migration files.`);

const report = {
  tool: "rehearse-d1-migrations",
  startedAt: new Date().toISOString(),
  config: configPath,
  binding: d1.binding,
  database_name: d1.database_name,
  migrations_dir: d1.migrations_dir,
  migrationFileCount: migrationFiles.length,
  first: migrationFiles[0],
  last: migrationFiles[migrationFiles.length - 1],
  mode: "local throwaway D1 (miniflare persist dir)",
};

const persist = mkdtempSync(join(tmpdir(), "growth-os-d1-rehearsal-"));
const tempConfig = {
  name: `growth-os-d1-rehearsal-${Date.now()}`,
  d1_databases: [
    {
      binding: d1.binding,
      database_name: d1.database_name,
      database_id: d1.database_id && !String(d1.database_id).includes("REPLACE") ? d1.database_id : "local-rehearsal",
      // wrangler resolves migrations_dir relative to the CONFIG FILE's directory;
      // the temp config lives in a temp dir, so emit the absolute path.
      migrations_dir: migrationsDir,
    },
  ],
};
const tempConfigPath = join(persist, "wrangler.rehearsal.jsonc");
writeFileSync(tempConfigPath, `${JSON.stringify(tempConfig, null, 2)}\n`);

let exitCode = 0;
let output = "";
try {
  console.log(`[rehearsal] applying ${migrationFiles.length} migrations from ${d1.migrations_dir} to a throwaway local D1...`);
  output = runWrangler(
    ["d1", "migrations", "apply", d1.binding, "--local", `--persist-to=${join(persist, "state")}`, "--config", tempConfigPath],
    { inherit: false },
  );
  console.log(output.trim().split("\n").slice(-6).join("\n"));
  const applied = migrationFiles.filter((file) => output.includes(file));
  report.applied = applied;
  report.appliedCount = applied.length;
  report.status = applied.length === migrationFiles.length ? "PASS: full chain applied" : "INCOMPLETE: wrangler output does not reference every migration file";
  if (applied.length !== migrationFiles.length) exitCode = 1;
} catch (error) {
  exitCode = 1;
  const detail = String(error && error.message || error);
  report.status = "FAILED: migration chain stopped with an error (visible failure, not silent)";
  report.error = detail.slice(0, 4000);
  console.error(`[rehearsal] FAILED:\n${detail}`);
} finally {
  report.finishedAt = new Date().toISOString();
  report.rawOutputTail = output.split("\n").slice(-40).join("\n");
  if (jsonReportPath) writeFileSync(jsonReportPath, `${JSON.stringify(report, null, 2)}\n`);
  if (!args.includes("--keep")) rmSync(persist, { recursive: true, force: true });
}

console.log(`[rehearsal] ${report.status}`);
if (exitCode !== 0) {
  console.error("[rehearsal] chain did not fully apply — see report. This is the documented DB-002 blocker until F-04 lands the 0056/0060 dialect fix.");
}
process.exit(exitCode);
