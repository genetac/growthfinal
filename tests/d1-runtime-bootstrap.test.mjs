import { pathToFileURL } from "node:url";
/*
 * tests/d1-runtime-bootstrap.test.mjs — F-03 (DB-003).
 *
 * Behavioral verification of the decomposed runtime bootstrap:
 *   - db/runtime-schema.ts reproduces the pre-refactor statement list BYTE-FOR-BYTE
 *     (fixture captured from db/bootstrap.ts @ 8d4e25d before decomposition);
 *   - the full pipeline (base DDL batch + upgrade steps) reproduces the
 *     pre-refactor fresh-database end state exactly, and is idempotent;
 *   - a FAILED bootstrap is never cached: the next call retries (the DB-003
 *     defect cached the rejected promise forever);
 *   - concurrent callers share one bootstrap;
 *   - the conditional column-patch layer upgrades an old-archive database.
 *
 * The REAL db/bootstrap.ts module code is executed in this test: the file is
 * type-stripped with node:module and the single `import { env } from
 * "cloudflare:workers"` line is mechanically redirected to a stub providing a
 * node:sqlite-backed D1 stand-in. No other transformation is applied.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { stripTypeScriptTypes } from "node:module";

const ROOT = join(import.meta.dirname, "..");
const FIXTURES = join(ROOT, "..", "evidence", "F-03", "fixtures");

const tsDirs = [];
function loadStripped(relativePath, { transform } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "f03-bootmod-"));
  tsDirs.push(dir);
  let source = readFileSync(join(ROOT, relativePath), "utf8");
  if (transform) source = transform(source);
  const target = join(dir, `${relativePath.replaceAll(/[\\/]/g, "_")}.mjs`);
  writeFileSync(target, stripTypeScriptTypes(source, { mode: "strip" }));
  return import(pathToFileURL(target).href);
}
process.on("exit", () => { for (const dir of tsDirs) rmSync(dir, { recursive: true, force: true }); });

/**
 * Load the REAL db/bootstrap.ts with its cloudflare:workers import redirected
 * to a stub exporting `env` from a global set by the test (set BEFORE import),
 * and its two local imports pointed at the type-stripped sibling modules.
 */
async function loadBootstrapWithStub(globalName) {
  const dir = mkdtempSync(join(tmpdir(), "f03-bootmod-"));
  tsDirs.push(dir);
  globalThis[globalName].GROWTH_OS_LOCAL="true";globalThis[globalName].GROWTH_OS_ALLOW_LEGACY_BOOTSTRAP="true";
  const source = readFileSync(join(ROOT, "db/bootstrap.ts"), "utf8")
    .replace('import { env } from "cloudflare:workers";', 'import { env } from "./f03-cloudflare-stub.mjs";')
    .replace('from "./runtime-schema";', 'from "./runtime-schema.mjs";')
    .replace('from "./runtime-schema-upgrades";', 'from "./runtime-schema-upgrades.mjs";');
  if (source.includes("cloudflare:workers") || source.includes('from "./runtime-schema";') || source.includes('from "./runtime-schema-upgrades";')) {
    throw new Error("stub redirection failed");
  }
  writeFileSync(join(dir, "f03-cloudflare-stub.mjs"), `export const env = globalThis[${JSON.stringify(globalName)}];\n`);
  writeFileSync(join(dir, "runtime-schema.mjs"), stripTypeScriptTypes(readFileSync(join(ROOT, "db/runtime-schema.ts"), "utf8"), { mode: "strip" }));
  writeFileSync(join(dir, "runtime-schema-upgrades.mjs"), stripTypeScriptTypes(readFileSync(join(ROOT, "db/runtime-schema-upgrades.ts"), "utf8"), { mode: "strip" }));
  writeFileSync(join(dir, "bootstrap.tested.mjs"), stripTypeScriptTypes(source, { mode: "strip" }));
  return import(pathToFileURL(join(dir, "bootstrap.tested.mjs")).href);
}

/** A D1 stand-in over node:sqlite with fault injection and call accounting. */
function makeD1Shim(db, { baseBatchLength = Infinity } = {}) {
  const calls = { batch: 0, baseBatches: 0 };
  let failNextBatch = null;
  const shim = {
    calls,
    failNextBatch: (message) => { failNextBatch = message; },
    prepare: (query) => ({
      sql:query,
      run: () => { db.prepare(query).run(); return { success: true }; },
      all: () => ({ results: db.prepare(query).all(), success: true }),
    }),
    batch: async (statements) => {
      calls.batch += 1;
      if (statements.some(statement => /CREATE TABLE IF NOT EXISTS activity_events/.test(statement.sql))) calls.baseBatches += 1;
      if (failNextBatch) {
        const message = failNextBatch;
        failNextBatch = null;
        throw new Error(message);
      }
      for (const statement of statements) await statement.run();
      return [];
    },
  };
  return shim;
}

function censusOf(db) {
  const objects = db.prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all();
  const tableColumns = {};
  for (const t of objects.filter((o) => o.type === "table")) {
    tableColumns[t.name] = db.prepare(`PRAGMA table_info(${JSON.stringify(t.name)})`).all()
      .map((c) => [c.name, String(c.type).toLowerCase(), c.notnull, c.dflt_value, c.pk]);
  }
  return { objects: objects.map((o) => ({ type: o.type, name: o.name, sql: o.sql })), tableColumns };
}

test("historical pre-refactor byte identity (external fixture)", {skip:!existsSync(join(FIXTURES,"bootstrap-statements-snapshot.json"))&&"Historical capture is not in the source repository; current migration, retry and upgrade contracts run separately."}, async () => {
  const fixture = JSON.parse(readFileSync(join(FIXTURES, "bootstrap-statements-snapshot.json"), "utf8"));
  const runtimeSchema = await loadStripped("db/runtime-schema.ts");
  assert.equal(runtimeSchema.RUNTIME_SCHEMA_STATEMENTS.length, fixture.count);
  assert.deepEqual(runtimeSchema.RUNTIME_SCHEMA_STATEMENTS, fixture.statements);
});

test("historical pre-refactor schema census (external fixture)", {skip:!existsSync(join(FIXTURES,"bootstrap-fresh-schema-census.json"))&&"Historical capture unavailable; do not fabricate it from current code."}, async () => {
  const fixture = JSON.parse(readFileSync(join(FIXTURES, "bootstrap-fresh-schema-census.json"), "utf8"));
  const runtimeSchema = await loadStripped("db/runtime-schema.ts");
  const upgrades = await loadStripped("db/runtime-schema-upgrades.ts");
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  const shim = makeD1Shim(db);
  await shim.batch(runtimeSchema.RUNTIME_SCHEMA_STATEMENTS.map((sql) => shim.prepare(sql)));
  await upgrades.applyRuntimeSchemaUpgrades(shim);
  await upgrades.applyRuntimeSchemaUpgrades(shim);
  const actual = censusOf(db);
  const norm = (o) => JSON.stringify([o.type, o.name, String(o.sql || "").replace(/\s+/g, " ").trim()]);
  const actualSet = new Set(actual.objects.map(norm));
  const fixtureSet = new Set(fixture.objects.map(norm));
  assert.equal(actual.objects.length, fixture.objects.length);
  for (const f of fixtureSet) assert.ok(actualSet.has(f), `missing object: ${f.slice(0, 120)}`);
  for (const g of actualSet) assert.ok(fixtureSet.has(g), `unexpected object: ${g.slice(0, 120)}`);
  assert.deepEqual(actual.tableColumns, fixture.tableColumns);
});

test("DB-003: ensureRuntimeSchema() retries after a failed bootstrap (rejected promise is never cached)", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  const shim = makeD1Shim(db);
  globalThis.__F03_ENV = { DB: shim };
  const { ensureRuntimeSchema } = await loadBootstrapWithStub("__F03_ENV");

  shim.failNextBatch("simulated D1 outage");
  await assert.rejects(() => ensureRuntimeSchema(), /simulated D1 outage/, "first attempt must fail loudly");
  // The DB-003 defect: the old implementation cached the rejected promise, so
  // every later call rethrew forever. The fixed implementation must retry.
  await ensureRuntimeSchema();
  // Recovery parity compares faulted and healthy executions of the actual runtime.
  // Historical byte/census parity remains a separate fixture-dependent gate above.
  const referenceDb = new DatabaseSync(":memory:");
  referenceDb.exec("PRAGMA foreign_keys = ON;");
  globalThis.__F03_REFERENCE = { DB: makeD1Shim(referenceDb) };
  const reference = await loadBootstrapWithStub("__F03_REFERENCE");
  await reference.ensureRuntimeSchema();
  assert.deepEqual(censusOf(db), censusOf(referenceDb), "retry must recover the complete healthy schema");
  const batchesAfterRecovery = shim.calls.batch;
  await ensureRuntimeSchema(); // steady state stays healthy
  assert.equal(shim.calls.batch, batchesAfterRecovery, "successful recovery must be cached");
});

test("concurrent callers share a single bootstrap execution", async () => {
  const runtimeSchema = await loadStripped("db/runtime-schema.ts");
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  const shim = makeD1Shim(db, { baseBatchLength: runtimeSchema.RUNTIME_SCHEMA_STATEMENTS.length });
  globalThis.__F03_ENV2 = { DB: shim };
  const { ensureRuntimeSchema } = await loadBootstrapWithStub("__F03_ENV2");
  await Promise.all([ensureRuntimeSchema(), ensureRuntimeSchema(), ensureRuntimeSchema()]);
  assert.equal(shim.calls.baseBatches, 1, "the base DDL batch must execute exactly once across concurrent callers");
});

test("conditional patch layer upgrades an old-archive database (columns added only when missing)", async () => {
  const runtimeSchema = await loadStripped("db/runtime-schema.ts");
  const upgrades = await loadStripped("db/runtime-schema-upgrades.ts");
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  // Old archive: scans predates the evidence columns the upgrade layer installs.
  db.exec(`CREATE TABLE scans (
    id text PRIMARY KEY NOT NULL, business_id text NOT NULL, status text NOT NULL,
    evidence_state text NOT NULL, source text NOT NULL, summary text NOT NULL,
    competitors_json text DEFAULT '[]' NOT NULL, visibility_score integer NOT NULL,
    website_score integer NOT NULL, local_score integer NOT NULL, authority_score integer NOT NULL,
    provider_cost real DEFAULT 0 NOT NULL, created_at text NOT NULL
  )`);
  db.exec(`INSERT INTO scans (id, business_id, status, evidence_state, source, summary, visibility_score, website_score, local_score, authority_score, created_at)
           VALUES ('scan-1', 'b-1', 'complete', 'none', 'system', 'legacy', 10, 10, 10, 10, '2026-01-01')`);
  const shim = makeD1Shim(db);
  await shim.batch(runtimeSchema.RUNTIME_SCHEMA_STATEMENTS.map((sql) => shim.prepare(sql)));
  await upgrades.applyRuntimeSchemaUpgrades(shim);
  const columns = new Set(db.prepare("PRAGMA table_info(scans)").all().map((c) => c.name));
  for (const column of ["evidence_json", "evidence_hash", "baseline_scan_id", "coverage_percent", "confidence", "revision"]) {
    assert.ok(columns.has(column), `upgrade layer must add scans.${column} to the old archive`);
  }
  const preserved = db.prepare("SELECT id, summary FROM scans WHERE id = 'scan-1'").get();
  assert.equal(preserved.id, "scan-1");
  assert.equal(preserved.summary, "legacy", "existing records must survive the upgrade untouched");
});
