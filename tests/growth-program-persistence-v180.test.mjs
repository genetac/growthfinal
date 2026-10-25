/*
 * tests/growth-program-persistence-v180.test.mjs — FLOW-1 (growth_programs zero-writer defect).
 *
 * The implementation backlog could never materialize: every consumer
 * (loadProgramGrowthActionState, /api/program-actions, /api/program-verifications,
 * mobile operator, public API) read a program no production code ever wrote, and
 * compileGrowthProgramFromSources + assertGrowthProgramPlanningSafety existed only
 * for tests. This suite behaviorally verifies the new producer:
 *
 *   lib/growth-program-persistence.ts — persistGrowthProgramBundle
 *     - one atomic D1 batch over program + 4 child tables (zero orphans on failure);
 *     - multi-row inserts chunked via chunkSizeForColumns (BK-1: real Alma-scale
 *       import, 31 commitments x 26 columns, stays under the ~100-bind ceiling);
 *     - duplicate title+version guard names the existing program id.
 *
 * The REAL modules are executed: db/bootstrap.ts (real runtime schema),
 * lib/growth-program-ingestion.ts (real canonical compiler + safety assertion),
 * lib/growth-program-persistence.ts. The single `import { env } from
 * "cloudflare:workers"` and the `@/` aliases are mechanically redirected to
 * type-stripped siblings + a node:sqlite-backed D1 stand-in. No other
 * transformation is applied.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { stripTypeScriptTypes } from "node:module";
import { drizzle } from "drizzle-orm/d1";

const ROOT = join(import.meta.dirname, "..");
// The harness dir must live INSIDE the repo so bare specifiers (drizzle-orm)
// in the type-stripped modules resolve against the repo's node_modules.
const HARNESS = mkdtempSync(join(ROOT, ".gp180-"));
process.on("exit", () => rmSync(HARNESS, { recursive: true, force: true }));

function writeStripped(name, relativePath, transform) {
  let source = readFileSync(join(ROOT, relativePath), "utf8");
  if (transform) source = transform(source);
  const target = join(HARNESS, name);
  writeFileSync(target, stripTypeScriptTypes(source, { mode: "strip" }));
  return target;
}

// Shared type-stripped modules (one temp dir so relative redirects resolve).
writeStripped("schema.mjs", "db/schema.ts");
writeStripped("d1-limits.mjs", "lib/d1-limits.ts");
writeStripped("growth-program.mjs", "lib/growth-program.ts");
writeStripped("runtime-schema.mjs", "db/runtime-schema.ts");
writeStripped("runtime-schema-upgrades.mjs", "db/runtime-schema-upgrades.ts");
writeStripped("cf-stub.mjs", "package.json", () => 'export const env = {...globalThis.__GP180_ENV,GROWTH_OS_LOCAL:"true",GROWTH_OS_ALLOW_LEGACY_BOOTSTRAP:"true"};\n');
writeStripped(
  "bootstrap.mjs",
  "db/bootstrap.ts",
  (source) =>
    source
      .replace('import { env } from "cloudflare:workers";', 'import { env } from "./cf-stub.mjs";')
      .replaceAll('from "./runtime-schema"', 'from "./runtime-schema.mjs"')
      .replaceAll('from "./runtime-schema-upgrades"', 'from "./runtime-schema-upgrades.mjs"'),
);
writeStripped(
  "ingestion.mjs",
  "lib/growth-program-ingestion.ts",
  (source) => {
    const redirected = source.replace(/from ["']\.\/growth-program(\.ts)?["']/g, 'from "./growth-program.mjs"');
    if (/from ["']\.\/growth-program(\.ts)?["']/.test(redirected)) throw new Error("ingestion transform failed");
    return redirected;
  },
);
writeStripped("db-stub.mjs", "package.json", () => 'export function getDb() { throw new Error("unit harness must pass db explicitly"); }\n');
writeStripped(
  "persistence.mjs",
  "lib/growth-program-persistence.ts",
  (source) =>
    source
      .replaceAll('from "@/db"', 'from "./db-stub.mjs"')
      .replaceAll('from "@/db/schema"', 'from "./schema.mjs"')
      .replaceAll('from "./d1-limits"', 'from "./d1-limits.mjs"'),
);

/**
 * D1 stand-in over node:sqlite with bound-parameter support, call accounting,
 * transactional batch (real D1 batches are transactions), and mid-batch fault
 * injection so zero-orphan atomicity is proven against an actual rollback.
 */
function makeD1Shim(db) {
  const calls = { batch: 0, statements: 0 };
  let failBatchAfter = null;
  const normalize = (params) => params.map((param) => (typeof param === "boolean" ? (param ? 1 : 0) : param));
  const shim = {
    calls,
    failBatchAfter: (count, message) => { failBatchAfter = { count, message }; },
    prepare: (query) => ({
      bind: (...params) => {
        const args = normalize(params);
        return {
          run: () => {
            const info = db.prepare(query).run(...args);
            return { success: true, meta: { changes: Number(info?.changes || 0), last_row_id: Number(info?.lastInsertRowid || 0) } };
          },
          all: () => ({ results: db.prepare(query).all(...args), success: true }),
          get: () => db.prepare(query).get(...args) ?? null,
          raw: () => db.prepare(query).all(...args).map((row) => Object.values(row)),
        };
      },
      run: () => { db.prepare(query).run(); return { success: true, meta: { changes: 0, last_row_id: 0 } }; },
      all: () => ({ results: db.prepare(query).all(), success: true }),
      get: () => db.prepare(query).get() ?? null,
    }),
    batch: async (statements) => {
      calls.batch += 1;
      calls.statements += statements.length;
      db.exec("BEGIN IMMEDIATE");
      try {
        let executed = 0;
        for (const statement of statements) {
          await statement.run();
          executed += 1;
          if (failBatchAfter && executed >= failBatchAfter.count) {
            throw new Error(failBatchAfter.message);
          }
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      } finally {
        failBatchAfter = null;
      }
      return [];
    },
  };
  return shim;
}

// One shared harness per test FILE (ESM caches the bootstrap module and its
// env capture, so per-test re-imports would silently reuse the first shim).
// Tests get a fresh database state via wipeTables().
const sharedDb = new DatabaseSync(":memory:");
sharedDb.exec("PRAGMA foreign_keys = ON;");
const sharedShim = makeD1Shim(sharedDb);
globalThis.__GP180_ENV = { DB: sharedShim };
const bootstrap = await import(join(HARNESS, "bootstrap.mjs"));
await bootstrap.ensureRuntimeSchema();
const schema = await import(join(HARNESS, "schema.mjs"));
const persistence = await import(join(HARNESS, "persistence.mjs"));
const ingestion = await import(join(HARNESS, "ingestion.mjs"));
const d1limits = await import(join(HARNESS, "d1-limits.mjs"));
const orm = drizzle(sharedShim, { schema });

const PROGRAM_TABLES = ["growth_programs", "program_sources", "program_commitments", "program_constraints", "program_milestones"];
async function wipeTables() {
  for (const table of PROGRAM_TABLES) sharedDb.exec(`DELETE FROM ${table};`);
  sharedShim.calls.batch = 0;
  sharedShim.calls.statements = 0;
}

function tableCounts(db) {
  const count = (table) => db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count;
  return {
    programs: count("growth_programs"),
    sources: count("program_sources"),
    commitments: count("program_commitments"),
    constraints: count("program_constraints"),
    milestones: count("program_milestones"),
  };
}

const BUSINESS = {
  id: "biz_alma_180",
  workspaceId: "ws_180",
  name: "Alma Chaab",
  category: "beauty-salon",
  primaryGoal: "more-booked-appointments",
};

function almaScaleSpec() {
  const workstreams = ["content", "technical", "authority", "measurement", "local-listings"];
  const commitments = [];
  for (let index = 0; index < 31; index += 1) {
    const sourceKey = index % 5 === 0 ? "contract" : "client-brief";
    commitments.push({
      key: `c${index}`,
      sourceKey,
      kind: sourceKey === "contract" ? "contractual" : index % 3 === 0 ? "approved-plan" : "operational",
      workstream: workstreams[index % workstreams.length],
      title: `Commitment ${index} — Alma implementation package`,
      description: "Observed-friction remediation step compiled from approved planning documents.",
      deliverableType: index % 2 === 0 ? "draft-deliverable" : "operational-change",
      required: index % 4 === 0,
      priority: index % 2 === 0 ? "P1" : "P2",
      dependencyKeys: index % 7 === 1 ? [`c${index - 1}`] : [],
      accessRequirements: index % 6 === 0 ? ["google-business-profile"] : [],
      evidenceRequirements: index % 5 === 0 ? ["independent-live-observation"] : [],
    });
  }
  return {
    title: "Alma Chaab 90-day implementation program",
    version: 1,
    primaryObjective: "more-booked-appointments",
    sources: [
      { key: "contract", sourceType: "client-contract", authority: "contractual", title: "Signed Alma Chaab agreement", sourceRef: "contracts/alma-chaab-v1", version: "1" },
      { key: "client-brief", sourceType: "client-approved-plan", authority: "client-approved", title: "Alma Chaab approved planning brief", sourceRef: "briefs/alma-chaab-v3", version: "3" },
    ],
    commitments,
    constraints: [0, 1, 2, 3].map((index) => ({
      key: `constraint${index}`,
      sourceKey: index % 2 === 0 ? "contract" : "client-brief",
      kind: "operating-constraint",
      severity: index === 0 ? "high" : "medium",
      title: `Constraint ${index}`,
      description: "No ranking promises; observed-evidence-only verification.",
      blocksCommitmentKeys: [`c${index * 3}`],
    })),
    milestones: [0, 1, 2, 3, 4].map((index) => ({
      key: `milestone${index}`,
      sourceKey: "client-brief",
      title: `Milestone ${index}`,
      objective: "Outcome-first checkpoint with independent observation.",
      commitmentKeys: [`c${index * 6}`],
      exitCriteria: [{ metric: "booked-appointments", direction: "up" }],
    })),
  };
}

async function compileBundle() {
  return ingestion.compileGrowthProgramFromSources({
    business: BUSINESS,
    spec: almaScaleSpec(),
    createId: (() => { let counter = 0; return () => `gp180_${(counter += 1)}`; })(),
  });
}

test("v180 producer persists the Alma-scale bundle in one atomic batch (program + 4 child tables, chunked under the bind ceiling)", async () => {
  await wipeTables();
  const bundle = await compileBundle();
  ingestion.assertGrowthProgramPlanningSafety(bundle);

  assert.equal(bundle.commitments.length, 31, "Alma-scale payload shape: 31 commitments x 26 columns");
  assert.equal(bundle.sources.length, 2);
  assert.equal(bundle.constraints.length, 4);
  assert.equal(bundle.milestones.length, 5);

  const receipt = await persistence.persistGrowthProgramBundleWith(orm, bundle);
  assert.equal(receipt.status, "created");
  assert.equal(receipt.programId, bundle.program.id);
  assert.equal(receipt.insertedRows, 1 + 2 + 31 + 4 + 5);

  // BK-1 chunking: 18-col program -> 1 stmt; 12-col sources (2 rows, chunk 8) -> 1;
  // 26-col commitments (31 rows, chunk 3) -> 11; 17-col constraints (4 rows, chunk 5) -> 1;
  // 16-col milestones (5 rows, chunk 6) -> 1. Total 15 statements, none over 100 binds.
  assert.equal(d1limits.chunkSizeForColumns(26), 3);
  assert.equal(receipt.statements, 15, "chunked statement plan for the Alma-scale import");
  assert.equal(sharedShim.calls.batch, 1, "exactly one atomic D1 batch");

  const counts = tableCounts(sharedDb);
  assert.deepEqual(counts, { programs: 1, sources: 2, commitments: 31, constraints: 4, milestones: 5 });
});

test("v180 duplicate title+version guard names the existing program id and writes nothing", async () => {
  await wipeTables();
  const bundle = await compileBundle();
  const first = await persistence.persistGrowthProgramBundleWith(orm, bundle);
  assert.equal(first.status, "created");

  const duplicate = await persistence.persistGrowthProgramBundleWith(orm, bundle);
  assert.equal(duplicate.status, "existing");
  assert.equal(duplicate.programId, first.programId);
  assert.equal(duplicate.insertedRows, 0);
  assert.deepEqual(tableCounts(sharedDb), { programs: 1, sources: 2, commitments: 31, constraints: 4, milestones: 5 });
});

test("v180 mid-batch failure leaves zero orphans across all five tables", async () => {
  await wipeTables();
  const bundle = await compileBundle();
  sharedShim.failBatchAfter(3, "simulated D1 mid-batch outage");
  await assert.rejects(
    () => persistence.persistGrowthProgramBundleWith(orm, bundle),
    /simulated D1 mid-batch outage/,
  );
  assert.deepEqual(tableCounts(sharedDb), { programs: 0, sources: 0, commitments: 0, constraints: 0, milestones: 0 });
  assert.equal(sharedShim.calls.batch, 1);
});

test("v180 consumer chain: no producer -> state 'no-program'; after the producer -> the consumer query finds the program", async () => {
  const consumerSource = readFileSync(join(ROOT, "lib/program-growth-action-state.ts"), "utf8");
  assert.match(consumerSource, /growthPrograms/);
  assert.match(consumerSource, /state: "no-program"/);

  await wipeTables();
  assert.equal(
    await orm.query.growthPrograms.findFirst({
      where: (program, { and, eq }) => and(eq(program.workspaceId, "ws_180"), eq(program.businessId, "biz_alma_180")),
      orderBy: (program, { desc: orderDesc }) => [orderDesc(program.updatedAt)],
    }),
    undefined,
    "defect state reproduced: consumers read a program that was never written",
  );

  const bundle = await compileBundle();
  await persistence.persistGrowthProgramBundleWith(orm, bundle);
  const found = await orm.query.growthPrograms.findFirst({
    where: (program, { and, eq }) => and(eq(program.workspaceId, "ws_180"), eq(program.businessId, "biz_alma_180")),
    orderBy: (program, { desc: orderDesc }) => [orderDesc(program.updatedAt)],
  });
  assert.ok(found, "producer closes the defect: the consumer read path now finds the program");
  assert.equal(found.id, bundle.program.id);
});

test("v180 route surface pin: approve scope, tenant check, compile -> assert -> persist order, planning-only boundary", async () => {
  const route = readFileSync(join(ROOT, "app/api/growth-programs/route.ts"), "utf8");
  const persistence = readFileSync(join(ROOT, "lib/growth-program-persistence.ts"), "utf8");
  assert.match(route, /ownerFromRequest\(request, "approve"\)/, "POST requires approve scope");
  assert.match(route, /ownerFromRequest\(request\)/, "GET stays read-scoped");
  assert.match(route, /Business is not available in this workspace/, "tenant-scoped business check on both methods");
  assert.match(route, /compileGrowthProgramFromSources/);
  assert.match(route, /assertGrowthProgramPlanningSafety/);
  assert.match(route, /persistGrowthProgramBundle/);
  assert.ok(
    route.indexOf("compileGrowthProgramFromSources({") < route.indexOf("assertGrowthProgramPlanningSafety(bundle)")
      && route.indexOf("assertGrowthProgramPlanningSafety(bundle)") < route.indexOf("persistGrowthProgramBundle(bundle)"),
    "compile -> safety assert -> persist must run in that order",
  );
  assert.match(route, /status: 201/);
  assert.match(route, /Planning-only surface/);
  assert.match(route, /existingProgramId/, "duplicate POST names the existing program id");
  assert.match(persistence, /chunkSizeForColumns/);
  assert.match(persistence, /db\.batch\(statements as unknown as Parameters<typeof db\.batch>\[0\]\)/, "one atomic D1 batch (scan-completion cast convention)");
});
