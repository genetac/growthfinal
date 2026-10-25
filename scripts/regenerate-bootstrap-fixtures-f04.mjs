#!/usr/bin/env node
/**
 * scripts/regenerate-bootstrap-fixtures-f04.mjs — F-04 schema unification evidence.
 *
 * The F-03 fixtures pin the bootstrap pipeline (statement snapshot + fresh-schema
 * census). F-04 normalized exactly 3 created_at defaults in db/runtime-schema.ts
 * to match the authoritative migration chain (0042/0043/0044); this script
 * regenerates both fixtures from the CURRENT pipeline and PROVES the delta is
 * exactly those 3 statements (plus the corresponding census column defaults).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { stripTypeScriptTypes } from "node:module";
import { mkdtempSync, rmSync, writeFileSync as wfs } from "node:fs";
import { tmpdir } from "node:os";

const ROOT = join(import.meta.dirname, "..");
const FIXTURES = join(ROOT, "..", "evidence", "F-03", "fixtures");
const HEAD = process.argv[2] || "F-04";

const oldSnapshot = JSON.parse(readFileSync(join(FIXTURES, "bootstrap-statements-snapshot.json"), "utf8"));
const oldCensus = JSON.parse(readFileSync(join(FIXTURES, "bootstrap-fresh-schema-census.json"), "utf8"));

// load the CURRENT pipeline the same way tests do
const { RUNTIME_SCHEMA_STATEMENTS } = await import(
  (() => {
    const dir = mkdtempSync(join(tmpdir(), "f04-fixregen-"));
    const target = join(dir, "runtime-schema.mjs");
    wfs(target, stripTypeScriptTypes(readFileSync(join(ROOT, "db/runtime-schema.ts"), "utf8"), { mode: "strip" }));
    return target;
  })()
);
const upgrades = await import(
  (() => {
    const dir = mkdtempSync(join(tmpdir(), "f04-fixregen2-"));
    const target = join(dir, "runtime-schema-upgrades.mjs");
    wfs(target, stripTypeScriptTypes(readFileSync(join(ROOT, "db/runtime-schema-upgrades.ts"), "utf8"), { mode: "strip" }));
    return target;
  })()
);

// --- statement snapshot diff proof ---
if (RUNTIME_SCHEMA_STATEMENTS.length !== oldSnapshot.statements.length) {
  throw new Error(`statement count changed: ${oldSnapshot.statements.length} -> ${RUNTIME_SCHEMA_STATEMENTS.length}`);
}
const changedStatements = [];
for (let i = 0; i < RUNTIME_SCHEMA_STATEMENTS.length; i++) {
  if (RUNTIME_SCHEMA_STATEMENTS[i] !== oldSnapshot.statements[i]) changedStatements.push(i);
}
console.log(`statement snapshot: ${oldSnapshot.statements.length} statements, ${changedStatements.length} changed (indexes: ${changedStatements.join(", ")})`);
for (const i of changedStatements) {
  const before = oldSnapshot.statements[i];
  const after = RUNTIME_SCHEMA_STATEMENTS[i];
  if (!/created_at text NOT NULL( DEFAULT CURRENT_TIMESTAMP)?/.test(before) || !before.includes("created_at text NOT NULL,") || !after.includes("created_at text NOT NULL DEFAULT CURRENT_TIMESTAMP,")) {
    throw new Error(`statement ${i} changed outside the documented normalization:\nBEFORE: ${before}\nAFTER:  ${after}`);
  }
  const table = /CREATE TABLE IF NOT EXISTS (\w+)/.exec(before)?.[1];
  console.log(`  stmt ${i} (${table}): created_at default added`);
  if (!/agency_attention_states|continuous_autopilot_runs|production_certification_runs/.test(table ?? "")) {
    throw new Error(`unexpected table in normalization: ${table}`);
  }
}
if (changedStatements.length !== 3) throw new Error(`expected exactly 3 changed statements, got ${changedStatements.length}`);

// --- fresh census: rebuild the pipeline end state ---
function censusOf(db) {
  const objects = db
    .prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name")
    .all();
  const tableColumns = {};
  for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) {
    // Column shape matches the F-03 fixture: [name, type, notnull, dflt_value, pk]
    tableColumns[t.name] = db.prepare(`PRAGMA table_info(${JSON.stringify(t.name)})`).all()
      .map((c) => [c.name, String(c.type || "").toLowerCase(), Number(c.notnull), c.dflt_value === null ? null : String(c.dflt_value), Number(c.pk)]);
  }
  return { objects: objects.map((o) => ({ type: o.type, name: o.name, sql: o.sql })), tableColumns };
}

const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys = ON;");
const shim = {
  prepare: (query) => ({
    run: () => { db.prepare(query).run(); return { success: true }; },
    all: () => ({ results: db.prepare(query).all(), success: true }),
  }),
  batch: async (statements) => { for (const s of statements) await s.run(); return []; },
};
await shim.batch(RUNTIME_SCHEMA_STATEMENTS.map((sql) => shim.prepare(sql)));
await upgrades.applyRuntimeSchemaUpgrades(shim);
const census = censusOf(db);

// census diff proof: object set identical; only the 3 default dflt_value cells change
if (census.objects.length !== oldCensus.objects.length) {
  throw new Error(`object count changed: ${oldCensus.objects.length} -> ${census.objects.length}`);
}
let columnDefaultChanges = 0;
for (const [table, cols] of Object.entries(census.tableColumns)) {
  const before = oldCensus.tableColumns[table];
  if (!before) throw new Error(`new table in census: ${table}`);
  if (before.length !== cols.length) throw new Error(`column count changed for ${table}`);
  for (let i = 0; i < cols.length; i++) {
    const b = before[i];
    const a = cols[i];
    if (b[0] !== a[0] || b[1] !== a[1] || b[2] !== a[2] || b[4] !== a[4]) {
      throw new Error(`column shape changed for ${table}.${a[0]}`);
    }
    if (b[3] !== a[3]) {
      columnDefaultChanges += 1;
      console.log(`  census ${table}.${a[0]}: default ${JSON.stringify(b[3])} -> ${JSON.stringify(a[3])}`);
    }
  }
}
for (const o of census.objects) {
  if (!oldCensus.objects.some((x) => x.type === o.type && x.name === o.name)) throw new Error(`unexpected object: ${o.type} ${o.name}`);
}
if (columnDefaultChanges !== 3) throw new Error(`expected exactly 3 census default changes, got ${columnDefaultChanges}`);

// --- write the regenerated fixtures with updated provenance ---
const provenance = `recaptured from the CURRENT bootstrap pipeline (db/runtime-schema.ts + db/runtime-schema-upgrades.ts) after the F-04 schema unification: exactly 3 created_at DEFAULT CURRENT_TIMESTAMP additions (continuous_autopilot_runs, agency_attention_states, production_certification_runs) aligning bootstrap DDL with the authoritative migration chain (0042/0043/0044). Prior provenance: ${oldCensus.source ?? oldSnapshot.source ?? "F-03 pre-refactor capture @ 8d4e25d"}`;
writeFileSync(join(FIXTURES, "bootstrap-statements-snapshot.json"), JSON.stringify({
  source: provenance,
  count: RUNTIME_SCHEMA_STATEMENTS.length,
  statements: RUNTIME_SCHEMA_STATEMENTS,
}, null, 2) + "\n");
writeFileSync(join(FIXTURES, "bootstrap-fresh-schema-census.json"), JSON.stringify({
  source: provenance,
  objects: census.objects,
  tableColumns: census.tableColumns,
}, null, 2) + "\n");
db.close();
console.log(`\nfixtures regenerated (provenance: ${HEAD}); snapshot ${RUNTIME_SCHEMA_STATEMENTS.length} statements; census ${census.objects.length} objects; delta = 3 created_at defaults exactly`);
