import { pathToFileURL } from "node:url";
/*
 * tests/d1-migration-chain.test.mjs — F-03 (DB-001) + F-04 (DB-002).
 *
 * Behavioral (never string-grep) verification of the D1 migration chain:
 *   - wrangler.example.jsonc wires migrations_dir at the drizzle chain;
 *   - the FULL 65-file chain applies end-to-end on SQLite with zero failures
 *     (F-04 removed the PostgreSQL-only constructs from 0056 and rewrote the
 *     0060 views; the F-03-era loud stop at 0056 is gone by design);
 *   - no file may fail standalone for a dialect reason — every standalone
 *     failure is an ordering dependency that passes within the ordered chain;
 *   - D1-style tracking makes re-apply a no-op (and its absence collides);
 *   - the runtime bootstrap schema (db/runtime-schema.ts) is a structural
 *     subset of the migration-built schema with EXACTLY the documented drift.
 *
 * Execution environment: node:sqlite (SQLite 3.53, JSON arrow operators, the
 * same dialect family D1 serves). The real wrangler/D1 apply path is exercised
 * by scripts/rehearse-d1-migrations.mjs and scripts/d1-upgrade-rehearse-f04.mjs
 * (see evidence/F-03 and evidence/F-04 logs).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { stripTypeScriptTypes } from "node:module";

const ROOT = join(import.meta.dirname, "..");
const DRIZZLE = join(ROOT, "drizzle");
const FILES = readdirSync(DRIZZLE).filter((f) => f.endsWith(".sql")).sort();

function freshDb() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  return db;
}

const tsModuleCache = new Map();
function loadTsModule(relativePath) {
  if (tsModuleCache.has(relativePath)) return tsModuleCache.get(relativePath);
  const dir = mkdtempSync(join(tmpdir(), "f03-tsmod-"));
  const target = join(dir, `${relativePath.replaceAll(/[\\/]/g, "_")}.mjs`);
  writeFileSync(target, stripTypeScriptTypes(readFileSync(join(ROOT, relativePath), "utf8"), { mode: "strip" }));
  const loaded = import(pathToFileURL(target).href);
  tsModuleCache.set(relativePath, { loaded, cleanup: () => rmSync(dir, { recursive: true, force: true }) });
  return tsModuleCache.get(relativePath);
}

function readConfig() {
  return JSON.parse(readFileSync(join(ROOT, "wrangler.example.jsonc"), "utf8").replace(/^\s*\/\/.*$/gm, ""));
}

test("DB-001: wrangler.example.jsonc wires migrations_dir at the drizzle chain", () => {
  const config = readConfig();
  const d1 = (config.d1_databases || []).find((entry) => entry.binding === "DB");
  assert.ok(d1, "d1_databases binding DB must exist");
  assert.equal(d1.migrations_dir, "drizzle", "migrations_dir must point at the authoritative drizzle chain");
  assert.equal(FILES.length, 83, "Immutable repaired history plus recovery, delivery operations, engagement blueprints, scan archive, public review budget index, business cases, security hardening, the engine host, the lead finder and the voice desk");
  assert.equal(FILES[0], "0000_nasty_proteus.sql");
  assert.equal(FILES.at(-1), "0084_voice_desk.sql");
  const applyScript = readFileSync(join(ROOT, "scripts/apply-d1-migrations-production.mjs"), "utf8");
  assert.ok(applyScript.includes('"d1", "migrations", "apply", "DB", "--remote"'), "production apply must go through wrangler d1 migrations apply (backup-first gate stays)");
});

test("the full discovered chain applies end-to-end with zero failures (DB-002 fixed by F-04)", () => {
  const db = freshDb();
  const applied = [];
  const failures = [];
  for (const file of FILES) {
    try {
      db.exec(readFileSync(join(DRIZZLE, file), "utf8"));
      applied.push(file);
    } catch (error) {
      failures.push({ file, message: String(error && error.message || error) });
    }
  }
  assert.deepEqual(failures, [], "every migration must apply cleanly — no skipped migrations allowed");
  assert.equal(applied.length, FILES.length, "the entire discovered chain must apply (no bypasses, no exclusions)");
  // The F-04 objects must actually exist after the chain: 2 append-only triggers + 3 views.
  const triggers = db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name").all().map((r) => r.name);
  assert.deepEqual(triggers, ["activity_event_chain_no_delete","activity_event_chain_no_update","activity_event_seals_no_delete","activity_event_seals_no_update","activity_events_no_update","activity_events_sealed_no_delete","canonical_scan_delete","canonical_scan_insert","canonical_scan_update","engine_artifacts_no_update","engine_command_approvals_decide_once","engine_runs_plan_final","lead_finder_promoted_final","lead_finder_runs_no_update","lead_finder_site_checks_no_update","rc36_ledger_no_delete", "rc36_ledger_no_update","voice_desk_reviews_no_update"]);
  const views = db.prepare("SELECT name FROM sqlite_master WHERE type='view' ORDER BY name").all().map((r) => r.name);
  assert.deepEqual(views, ["canonical_scan_snapshots", "rc40_action_outcome_lineage", "rc40_experiment_lineage", "rc40_twin_field_provenance"]);
  db.close();
});

test("standalone matrix: zero dialect failures; every standalone failure is an ordering dependency that passes in-chain", () => {
  const standaloneFailures = new Map();
  for (const file of FILES) {
    const db = freshDb();
    try {
      db.exec(readFileSync(join(DRIZZLE, file), "utf8"));
    } catch (error) {
      standaloneFailures.set(file, String(error && error.message || error));
    }
    db.close();
  }
  // No file may fail for a DIALECT reason anymore (the F-03-era 0056/0060
  // dialect failures are gone). Ordering failures are expected: a standalone
  // file may reference objects created by earlier files.
  for (const [file, message] of standaloneFailures) {
    assert.match(message, /no such table|no such index/, `${file} must fail only for ordering (missing prerequisite), never for dialect: ${message}`);
  }
  // Every standalone failure must apply successfully within the ordered chain.
  const db = freshDb();
  const chainApplied = new Set();
  const chainFailures = [];
  for (const file of FILES) {
    try {
      db.exec(readFileSync(join(DRIZZLE, file), "utf8"));
      chainApplied.add(file);
    } catch (error) {
      chainFailures.push({ file, message: String(error && error.message || error) });
    }
  }
  db.close();
  assert.deepEqual(chainFailures, []);
  for (const file of standaloneFailures.keys()) {
    assert.ok(chainApplied.has(file), `${file} failed standalone but must apply within the chain`);
  }
});

test("invalid migration SQL fails LOUDLY with no partial DDL (the no-silent-skip invariant)", () => {
  const work = mkdtempSync(join(tmpdir(), "f04-broken-"));
  const brokenDir = join(work, "drizzle-broken");
  mkdirSync(brokenDir);
  for (const file of FILES) {
    if (file === "0003_worthless_vin_gonzales.sql") {
      writeFileSync(join(brokenDir, file), "CREATE TABLE oops( -- unterminated garbage\nSELECT nothing FROM nowhere");
    } else {
      copyFileSync(join(DRIZZLE, file), join(brokenDir, file));
    }
  }
  const db = freshDb();
  const applied = [];
  let failedAt = null;
  let failure = "";
  for (const file of FILES) {
    try {
      db.exec(readFileSync(join(brokenDir, file), "utf8"));
      applied.push(file);
    } catch (error) {
      failedAt = file;
      failure = String(error && error.message || error);
      break;
    }
  }
  db.close();
  rmSync(work, { recursive: true, force: true });
  assert.equal(failedAt, "0003_worthless_vin_gonzales.sql", "the broken file must be where the chain stops");
  assert.match(failure, /syntax error|incomplete input/, "the failure must be loud, never silent skipping");
  assert.equal(applied.length, 3, "files after the failure must not execute");
});

test("migration tracking makes re-apply a no-op; without tracking, re-execution collides", () => {
  const db = freshDb();
  const first = readFileSync(join(DRIZZLE, FILES[0]), "utf8");
  db.exec(first);
  assert.throws(() => db.exec(first), /already exists/, "re-running a migration without tracking must collide loudly");
  // Emulate the D1 tracking table: a second pass skips every tracked file and
  // applies exactly the untracked remainder — no blocker remains post-F-04.
  const tracked = new Set([FILES[0]]);
  let appliedSecondPass = 0;
  const secondPassFailures = [];
  for (const file of FILES) {
    if (tracked.has(file)) continue;
    try {
      db.exec(readFileSync(join(DRIZZLE, file), "utf8"));
      tracked.add(file);
      appliedSecondPass++;
    } catch (error) {
      secondPassFailures.push({ file, message: String(error && error.message || error) });
    }
  }
  assert.deepEqual(secondPassFailures, []);
  assert.equal(appliedSecondPass, FILES.length - 1, "the second pass must apply exactly the untracked remainder");
  assert.equal(tracked.size, FILES.length, "tracking must cover the whole chain");
});

test("fresh migration schema satisfies the current ORM contract, including the writable scan projection", async () => {
  const {spawnSync}=await import('node:child_process');
  const result=spawnSync(process.execPath,['scripts/check-schema-conformance.mjs'],{cwd:ROOT,encoding:'utf8'});
  assert.equal(result.status,0,result.stdout+result.stderr);
  const report=JSON.parse(result.stdout);assert.equal(report.status,'PASS');assert.ok(report.checkedColumns>2000);assert.deepEqual(report.missing,[]);
});

test("runtime upgrade layer owns the bootstrap-only deltas (scans columns, kernel/schedule/artifact tables)", async () => {
  const runtimeSchema = await loadTsModule("db/runtime-schema.ts").loaded;
  const upgrades = await loadTsModule("db/runtime-schema-upgrades.ts").loaded;
  const bootstrapDb = freshDb();
  const shim = {
    prepare: (query) => ({
      run: () => { bootstrapDb.prepare(query).run(); return { success: true }; },
      all: () => ({ results: bootstrapDb.prepare(query).all(), success: true }),
    }),
    batch: async (statements) => {
      for (const statement of statements) await statement.run();
      return [];
    },
  };
  await shim.batch(runtimeSchema.RUNTIME_SCHEMA_STATEMENTS.map((sql) => shim.prepare(sql)));
  await upgrades.applyRuntimeSchemaUpgrades(shim);
  const scanCols = bootstrapDb.prepare("PRAGMA table_info(scans)").all().map((c) => c.name);
  for (const column of ["evidence_json", "evidence_hash", "baseline_scan_id", "coverage_percent", "confidence", "revision", "score_states_json"]) {
    assert.ok(scanCols.includes(column), `scans.${column} must exist after the runtime upgrade layer`);
  }
  for (const table of ["growth_kernel_entities", "intelligence_schedules", "growth_artifact_versions"]) {
    assert.ok(bootstrapDb.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table), `${table} must exist after the runtime upgrade layer`);
  }
});
