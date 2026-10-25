#!/usr/bin/env node
/**
 * scripts/d1-schema-reconcile-f04.mjs — F-04 Phase F reconciliation artifact.
 *
 * Builds BOTH fresh schemas (65-file migration chain vs bootstrap pipeline) and
 * emits the full reconciliation: object counts, subset parity, column-level
 * deltas, and index-by-index equality. Output is the F-04 evidence log
 * (logs/f04-schema-reconciliation.log); exit 1 on any undocumented delta.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { stripTypeScriptTypes } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

const ROOT = join(import.meta.dirname, "..");
const DRIZZLE = join(ROOT, "drizzle");
const FILES = readdirSync(DRIZZLE).filter((f) => f.endsWith(".sql")).sort();
const lines = [];
const say = (s = "") => { lines.push(s); console.log(s); };

// --- migration-built (fresh install path, authoritative) ---
const mig = new DatabaseSync(":memory:");
mig.exec("PRAGMA foreign_keys = ON;");
for (const f of FILES) mig.exec(readFileSync(join(DRIZZLE, f), "utf8"));

// --- bootstrap-built (existing-install path; runtime pipeline) ---
const dir = mkdtempSync(join(tmpdir(), "f04-reconcile-"));
const { RUNTIME_SCHEMA_STATEMENTS } = await import((() => {
  const t = join(dir, "runtime-schema.mjs");
  writeFileSync(t, stripTypeScriptTypes(readFileSync(join(ROOT, "db/runtime-schema.ts"), "utf8"), { mode: "strip" }));
  return t;
})());
const upgrades = await import((() => {
  const t = join(dir, "runtime-schema-upgrades.mjs");
  writeFileSync(t, stripTypeScriptTypes(readFileSync(join(ROOT, "db/runtime-schema-upgrades.ts"), "utf8"), { mode: "strip" }));
  return t;
})());
const boot = new DatabaseSync(":memory:");
boot.exec("PRAGMA foreign_keys = ON;");
const shim = {
  prepare: (query) => ({
    run: () => { boot.prepare(query).run(); return { success: true }; },
    all: () => ({ results: boot.prepare(query).all(), success: true }),
  }),
  batch: async (statements) => { for (const s of statements) await s.run(); return []; },
};
await shim.batch(RUNTIME_SCHEMA_STATEMENTS.map((sql) => shim.prepare(sql)));
await upgrades.applyRuntimeSchemaUpgrades(shim);

const normSql = (s) => String(s || "").replace(/\s+/g, "").replace(/[`"']/g, "").toLowerCase();
const tablesOf = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
const indexesOf = (db) => db.prepare("SELECT name, sql FROM sqlite_master WHERE type='index' AND name NOT LIKE 'sqlite_%'").all();
const viewsOf = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type='view' ORDER BY name").all().map((r) => r.name);
const triggersOf = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name").all().map((r) => r.name);

say("F-04 schema reconciliation — fresh migration chain vs fresh bootstrap pipeline");
say(`migration files: ${FILES.length} (0000-0053, 0056-0066)`);
say("");

const migTables = tablesOf(mig);
const bootTables = tablesOf(boot);
const migIdx = indexesOf(mig);
const bootIdx = indexesOf(boot);
say(`tables: migration=${migTables.length} bootstrap=${bootTables.length}`);
say(`indexes (explicit): migration=${migIdx.length} bootstrap=${bootIdx.length}`);
say(`views: migration=${viewsOf(mig).length} [${viewsOf(mig).join(", ")}] bootstrap=${viewsOf(boot).length}`);
say(`triggers: migration=${triggersOf(mig).length} [${triggersOf(mig).join(", ")}] bootstrap=${triggersOf(boot).length}`);
say("");

// subset parity: every bootstrap table must exist in the migration schema
const migTableSet = new Set(migTables);
const missing = bootTables.filter((t) => !migTableSet.has(t));
say(`bootstrap->migration table subset: ${bootTables.length - missing.length}/${bootTables.length} present; missing=${JSON.stringify(missing)}`);
if (missing.length) process.exit(1);

// column-level deltas across all shared tables
const deltas = {};
for (const table of bootTables) {
  const a = boot.prepare(`PRAGMA table_info(${JSON.stringify(table)})`).all().map((c) => [c.name, String(c.type).toLowerCase(), c.notnull, normSql(c.dflt_value), c.pk]);
  const b = mig.prepare(`PRAGMA table_info(${JSON.stringify(table)})`).all().map((c) => [c.name, String(c.type).toLowerCase(), c.notnull, normSql(c.dflt_value), c.pk]);
  const onlyBootstrap = a.filter((x) => !b.some((y) => y[0] === x[0]));
  const onlyMigration = b.filter((x) => !a.some((y) => y[0] === x[0]));
  const shared = a.filter((x) => b.some((y) => y[0] === x[0]));
  for (const x of shared) {
    const y = b.find((z) => z[0] === x[0]);
    const dx = x[3] === "false" ? "0" : x[3];
    const dy = y[3] === "false" ? "0" : y[3];
    if (x[1] !== y[1] || x[2] !== y[2] || x[4] !== y[4] || dx !== dy) {
      (deltas[table] ||= []).push({ column: x[0], bootstrap: x.slice(1), migration: y.slice(1) });
    }
  }
  if (onlyBootstrap.length || onlyMigration.length) {
    (deltas[table] ||= []).push({ bootstrapOnly: onlyBootstrap.map((x) => x[0]), migrationOnly: onlyMigration.map((x) => x[0]) });
  }
}
say("");
say("column-level deltas (bootstrap vs migration), normalized (false==0, quotes/whitespace ignored):");
const deltaKeys = Object.keys(deltas);
if (!deltaKeys.length) say("  NONE");
for (const [table, entries] of Object.entries(deltas)) {
  for (const e of entries) say(`  ${table}: ${JSON.stringify(e)}`);
}

// index-by-index equality for every bootstrap index
const migIdxMap = new Map(migIdx.map((r) => [r.name, normSql(r.sql)]));
const missingIdx = [];
const differingIdx = [];
for (const row of bootIdx) {
  if (!migIdxMap.has(row.name)) missingIdx.push(row.name);
  else if (migIdxMap.get(row.name) !== normSql(row.sql)) differingIdx.push(row.name);
}
say("");
say(`index parity: bootstrap indexes present in migration schema: ${bootIdx.length - missingIdx.length}/${bootIdx.length}; missing=${JSON.stringify(missingIdx)}; differing=${JSON.stringify(differingIdx)}`);
say("");

// verdicts
const expectedDeltas = {
  scans: [{ bootstrapOnly: ["evidence_json", "evidence_hash", "baseline_scan_id", "coverage_percent", "confidence", "revision"], migrationOnly: [] }],
};
const driftOk = JSON.stringify(Object.keys(deltas).sort()) === JSON.stringify(Object.keys(expectedDeltas).sort())
  && Object.keys(deltas).every((k) => JSON.stringify(deltas[k]) === JSON.stringify(expectedDeltas[k]));
say("VERDICT:");
say(`  - 132/132-style subset parity holds: ${missing.length === 0} (bootstrap tables all exist in the migration schema)`);
say(`  - index parity exact: ${missingIdx.length === 0 && differingIdx.length === 0}`);
say(`  - documented drift exactly: ${driftOk ? "YES — scans.bootstrapOnly 6 columns (owned by the runtime upgrade layer)" : "NO — undocumented deltas above"}`);
say("  - F-04 normalized the 3 created_at defaults (continuous_autopilot_runs, agency_attention_states,");
say("    production_certification_runs) into db/runtime-schema.ts — bootstrap now matches migrations there.");
say("  - remaining scope: a future drift-retiring migration may add the scans columns to the chain (Phase 3).");

mig.close();
boot.close();
rmSync(dir, { recursive: true, force: true });

const ok = missing.length === 0 && missingIdx.length === 0 && differingIdx.length === 0 && driftOk;
say("");
say(`RECONCILIATION ${ok ? "PASS" : "FAIL"}`);
if (process.argv[2] === "--write-log") {
  // handled by caller redirect; nothing to do
}
process.exit(ok ? 0 : 1);
