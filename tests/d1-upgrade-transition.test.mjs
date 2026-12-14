import { pathToFileURL } from "node:url";
/*
 * tests/d1-upgrade-transition.test.mjs — F-03 + F-04 (safe transition for
 * existing bootstrap-built databases; ledger DoD "upgrade apply").
 *
 * Proves, on throwaway fixtures only:
 *   - scripts/baseline-d1-existing.mjs plans over a bootstrap-built database
 *     with NO blocker post-F-04: every migration file receives a decision
 *     (marked = redundant+compatible, applied = new work), drift is recorded,
 *     and the known F-03 numbers extend cleanly (34 marked / 20 applied in the
 *     0000-0053 window + 0062/0063 marked + 9 applied across 0056-0066);
 *   - the guarded prefix baseline (default --write) and the F-04 full marked
 *     set (--write-all-marked) both never mark files with new work;
 *   - a foreign database is refused;
 *   - a corrupted migration produces an explicit, file-named error;
 *   - after marking, the real chain completes end-to-end (0056/0060 INCLUDED —
 *     no diagnostic exclusions), existing records survive, the upgraded schema
 *     reaches the full 180-table schema with the F-04 triggers and views, and
 *     a second baseline converges with zero new work;
 *   - splitStatements handles drizzle breakpoints, plain semicolons, comment
 *     semicolons, string literals, and trigger bodies (the F-04 hardening).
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

const { planBaseline, baselineMarkingSql, splitStatements } = await import(pathToFileURL(join(ROOT, "scripts/baseline-d1-existing.mjs")).href);

const tsDirs = [];
function loadStripped(relativePath) {
  const dir = mkdtempSync(join(tmpdir(), "f04-upgmod-"));
  tsDirs.push(dir);
  const target = join(dir, `${relativePath.replaceAll(/[\\/]/g, "_")}.mjs`);
  writeFileSync(target, stripTypeScriptTypes(readFileSync(join(ROOT, relativePath), "utf8"), { mode: "strip" }));
  return import(pathToFileURL(target).href);
}
process.on("exit", () => { for (const dir of tsDirs) rmSync(dir, { recursive: true, force: true }); });

/** Build a bootstrap-built fixture database FILE (the "existing installation"). */
async function buildBootstrapFixture(fixturePath) {
  const runtimeSchema = await loadStripped("db/runtime-schema.ts");
  const upgrades = await loadStripped("db/runtime-schema-upgrades.ts");
  const db = new DatabaseSync(fixturePath);
  db.exec("PRAGMA foreign_keys = ON;");
  const shim = {
    prepare: (query) => ({
      run: () => { db.prepare(query).run(); return { success: true }; },
      all: () => ({ results: db.prepare(query).all(), success: true }),
    }),
    batch: async (statements) => {
      for (const statement of statements) await statement.run();
      return [];
    },
  };
  await shim.batch(runtimeSchema.RUNTIME_SCHEMA_STATEMENTS.map((sql) => shim.prepare(sql)));
  await upgrades.applyRuntimeSchemaUpgrades(shim);
  // A pre-existing customer record that MUST survive any upgrade path.
  db.prepare("INSERT INTO growth_kernel_entities (row_id, collection, entity_id, entity_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run("sentinel-row-1", "fixtures", "entity-1", '{"kind":"sentinel"}', "2026-01-01T00:00:00Z", "2026-01-01T00:00:00Z");
  db.close();
}

test("baseline plan over a bootstrap-built database: no blocker post-F-04, every file decided, drift recorded", async () => {
  const work = mkdtempSync(join(tmpdir(), "f04-upg-"));
  const fixturePath = join(work, "fixture.sqlite");
  await buildBootstrapFixture(fixturePath);

  const plan = planBaseline({ liveDbPath: fixturePath, migrationsDir: DRIZZLE });
  const statuses = new Set(plan.decisions.map((d) => d.status));
  assert.ok(statuses.isSubsetOf(new Set(["marked", "applied", "blocked", "unreachable", "tracked"])));
  assert.equal(plan.decisions.length, FILES.length, "every migration file must receive a decision");
  assert.equal(plan.blockedAt, null, "no blocker may remain — the F-04 chain is complete");
  // F-03 measured 34 marked / 20 applied across 0000-0053; with 0056-0066 now
  // reachable the plan extends: 0062/0063 are fully redundant in the fixture
  // (drift-recorded), the remaining 9 files carry new work.
  assert.equal(plan.markedCount, 41); // +1 each: 0077 engagement_blueprints and 0078 market_observations are already part of the runtime schema the fixture is built from
  assert.equal(plan.appliedNewCount, 42); // 0079 safely ensures the public-review partial index; 0080 adds the business case tables; 0081 adds rate limits and activity seals; 0082 adds the engine host guards (its tables are already in the runtime schema); 0083 adds the lead finder guards (its tables are also in the runtime schema); 0084 adds the voice desk guard (its tables are also in the runtime schema)
  assert.equal(plan.decisions.filter((d) => d.status === "blocked" || d.status === "unreachable").length, 0);

  // Coherent-prefix invariant: prefixMarkedFiles are exactly the leading marked run.
  const firstNonMarked = plan.decisions.findIndex((d) => d.status !== "marked");
  assert.deepEqual(plan.prefixMarkedFiles, plan.decisions.slice(0, firstNonMarked).map((d) => d.file));
  assert.ok(plan.prefixMarkedFiles.length >= 1);
  // The files with NEW work (0056..0061, 0064..0066) must never be marked.
  const newWorkFiles = plan.decisions.filter((d) => d.status === "applied").map((d) => d.file);
  assert.ok(newWorkFiles.includes("0056_rc36_operational_intelligence.sql"), "0056 carries new work (rc36_* absent from bootstrap)");
  assert.ok(newWorkFiles.includes("0060_rc40_workspaces_artifacts.sql"), "0060 carries new work (rc40_* absent from bootstrap)");
  // Drift must be recorded, not silently accepted.
  const driftEntries = plan.decisions.flatMap((d) => d.drift || []);
  assert.ok(driftEntries.length > 0, "the known bootstrap/migration drift must be visible in the plan");
  rmSync(work, { recursive: true, force: true });
});

test("foreign databases are refused", async () => {
  const work = mkdtempSync(join(tmpdir(), "f04-upg-foreign-"));
  const foreign = join(work, "foreign.sqlite");
  const db = new DatabaseSync(foreign);
  db.exec("CREATE TABLE unrelated (id integer)");
  db.close();
  assert.throws(() => planBaseline({ liveDbPath: foreign, migrationsDir: DRIZZLE }), /does not look like a Growth OS database/);
  rmSync(work, { recursive: true, force: true });
});

test("a corrupted migration produces an explicit, file-named failure", async () => {
  const work = mkdtempSync(join(tmpdir(), "f04-upg-broken-"));
  const fixturePath = join(work, "fixture.sqlite");
  await buildBootstrapFixture(fixturePath);
  const brokenDir = join(work, "drizzle-broken");
  mkdirSync(brokenDir);
  for (const file of FILES.slice(0, 4)) {
    if (file === "0003_worthless_vin_gonzales.sql") {
      writeFileSync(join(brokenDir, file), "CREATE TABLE oops( -- unterminated garbage\nSELECT nothing FROM nowhere");
    } else {
      copyFileSync(join(DRIZZLE, file), join(brokenDir, file));
    }
  }
  const plan = planBaseline({ liveDbPath: fixturePath, migrationsDir: brokenDir });
  assert.equal(plan.blockedAt, "0003_worthless_vin_gonzales.sql");
  const blocked = plan.decisions.find((d) => d.status === "blocked");
  assert.match(blocked.detail, /syntax error|already exists|incomplete input/i, "the failing file must be named with its real error");
  rmSync(work, { recursive: true, force: true });
});

test("after full-set marking, the real chain completes end-to-end (0056/0060 included), records survive, second baseline converges", async () => {
  const work = mkdtempSync(join(tmpdir(), "f04-upg-apply-"));
  const fixturePath = join(work, "fixture.sqlite");
  await buildBootstrapFixture(fixturePath);

  const plan = planBaseline({ liveDbPath: fixturePath, migrationsDir: DRIZZLE });
  // --write-all-marked semantics: every marked file (each independently verified
  // redundant+compatible) is recorded so the real apply completes in one pass.
  const marking = baselineMarkingSql(plan, { includeNonPrefixMarked: true });
  for (const decision of plan.decisions.filter((d) => d.status === "marked")) {
    assert.ok(marking.includes(`('${decision.file}')`), `marking SQL must include ${decision.file}`);
  }
  assert.ok(marking.includes("CREATE TABLE IF NOT EXISTS d1_migrations"), "marking SQL must ensure the tracking table (wrangler-compatible schema)");
  // Files with new work must NEVER be marked away (both marking modes).
  const firstApplied = plan.decisions.find((d) => d.status === "applied");
  assert.ok(!marking.includes(`('${firstApplied.file}')`), `new-work file ${firstApplied.file} must not be baseline-marked`);
  // Default (prefix-only) mode stays available and strictly narrower.
  const prefixMarking = baselineMarkingSql(plan);
  assert.ok(prefixMarking.includes(`('${plan.prefixMarkedFiles[0]}')`));
  assert.ok(!prefixMarking.includes(`('${plan.decisions.find((d) => d.status === "marked" && !plan.prefixMarkedFiles.includes(d.file)).file}')`), "prefix mode must not mark behind new work");

  // Apply the marking to a COPY of the fixture (what --write-all-marked does),
  // then run the REAL chain from the first unmarked file — no exclusions.
  const upgradedPath = join(work, "upgraded.sqlite");
  copyFileSync(fixturePath, upgradedPath);
  const db = new DatabaseSync(upgradedPath);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(marking);
  const trackedRows = db.prepare("SELECT name FROM d1_migrations ORDER BY name").all().map((r) => r.name);
  const markedFiles = plan.decisions.filter((d) => d.status === "marked").map((d) => d.file);
  assert.deepEqual(trackedRows, markedFiles, "exactly the verified-redundant set may be baseline-marked");
  const failures = [];
  for (const file of FILES) {
    if (trackedRows.includes(file)) continue;
    try {
      db.exec(readFileSync(join(DRIZZLE, file), "utf8"));
      db.prepare("INSERT INTO d1_migrations (name) VALUES (?)").run(file);
    } catch (error) {
      failures.push({ file, message: String(error && error.message || error) });
    }
  }
  assert.deepEqual(failures, [], "the full remaining chain must apply with zero failures (0056 and 0060 included)");
  assert.equal(db.prepare("SELECT COUNT(*) c FROM d1_migrations").get().c, FILES.length, "every migration file must end recorded exactly once");
  const sentinel = db.prepare("SELECT entity_json FROM growth_kernel_entities WHERE row_id = 'sentinel-row-1'").get();
  assert.equal(sentinel.entity_json, '{"kind":"sentinel"}', "existing records must survive the whole upgrade");
  // The upgrade preserves the old schema and adds the research workflow and five integrity tables.
  const tableCount = db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != 'd1_migrations'").get().count;
  assert.equal(tableCount, 218, "the upgrade must reach the full schema including the recovery outbox, three delivery operations tables, the engagement blueprints table, the two scan-archive tables, the two business case tables, the three security hardening tables, the five engine host tables, the three lead finder tables and the three voice desk tables");
  const triggers = db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name").all().map((r) => r.name);
  assert.deepEqual(triggers, ["activity_event_chain_no_delete","activity_event_chain_no_update","activity_event_seals_no_delete","activity_event_seals_no_update","activity_events_no_update","activity_events_sealed_no_delete","canonical_scan_delete","canonical_scan_insert","canonical_scan_update","engine_artifacts_no_update","engine_command_approvals_decide_once","engine_runs_plan_final","lead_finder_promoted_final","lead_finder_runs_no_update","lead_finder_site_checks_no_update","rc36_ledger_no_delete","rc36_ledger_no_update","voice_desk_reviews_no_update"]);
  const views = db.prepare("SELECT name FROM sqlite_master WHERE type='view' ORDER BY name").all().map((r) => r.name);
  assert.deepEqual(views, ["canonical_scan_snapshots", "rc40_action_outcome_lineage", "rc40_experiment_lineage", "rc40_twin_field_provenance"]);
  // The append-only rule is live on the upgraded database.
  db.prepare("INSERT INTO rc36_ledger_events (id, seq, at, actor, type, prev_hash, hash) VALUES ('upg-1', 1, '2026-01-01T00:00:00Z', '{}', 'probe', 'p', 'h')").run();
  assert.throws(() => db.prepare("UPDATE rc36_ledger_events SET type='x' WHERE id='upg-1'").run(), /append-only/);
  db.close();

  // CONVERGENCE: a second baseline over the upgraded database must report zero
  // new work and nothing blocked — no migration is replayed or skipped.
  const secondPlan = planBaseline({ liveDbPath: upgradedPath, migrationsDir: DRIZZLE });
  assert.equal(secondPlan.blockedAt, null);
  assert.equal(secondPlan.appliedNewCount, 0, "no new work may remain");
  const trackedCount = secondPlan.decisions.filter((d) => d.status === "tracked").length;
  assert.equal(trackedCount, FILES.length, "every file must be recognized as already tracked");
  assert.equal(secondPlan.prefixMarkedFiles.length, 0, "nothing further to write: the whole chain is already tracked");
  rmSync(work, { recursive: true, force: true });
});

test("splitStatements: breakpoints, semicolons, comment semicolons, string literals, and trigger bodies", () => {
  const drizzleStyle = "CREATE TABLE a(id text);--> statement-breakpoint\nCREATE TABLE b(id text);";
  assert.equal(splitStatements(drizzleStyle).length, 2);
  const plain = "CREATE TABLE c(id text);\nCREATE TABLE d(id text);";
  assert.equal(splitStatements(plain).length, 2);
  const wrapped = "BEGIN TRANSACTION;\nCREATE TABLE e(id text);\nCOMMIT;";
  // Statements are emitted verbatim including their terminator.
  assert.deepEqual(splitStatements(wrapped).filter((s) => !/^BEGIN TRANSACTION;?$/i.test(s) && !/^COMMIT;?$/i.test(s)), ["CREATE TABLE e(id text);"]);

  // F-04: a `;` inside a `--` comment must not split the statement (0057-0059
  // header notes contain these; the comment-blind splitter produced false
  // syntax errors once the fixed chain reached those files).
  const commentSemi = "-- note: this comment; contains a semicolon\nCREATE TABLE f(id text);\n-- trailing note; also a semicolon";
  const commentPieces = splitStatements(commentSemi);
  assert.equal(commentPieces.length, 2, "the comment semicolon must not split; only the real `;` after CREATE TABLE does");
  assert.ok(commentPieces[0].includes("contains a semicolon") && commentPieces[0].includes("CREATE TABLE f(id text)"), "the leading comment stays attached to its statement");
  assert.ok(commentPieces[1].startsWith("-- trailing note"), "the trailing comment is its own harmless piece");
  // A `;` inside a string literal must not split either.
  const stringSemi = "INSERT INTO g VALUES ('a;b');";
  assert.equal(splitStatements(stringSemi).length, 1);
  // Trigger bodies: the `;` inside BEGIN...END does not terminate the statement.
  const triggerSql = [
    "CREATE TABLE h(id text);",
    "CREATE TRIGGER h_guard BEFORE UPDATE ON h",
    "FOR EACH ROW BEGIN",
    "  SELECT RAISE(ABORT, 'append-only (event ' || OLD.id || ' seq ' || OLD.seq || ')');",
    "END;",
    "CREATE TABLE i(id text);",
  ].join("\n");
  const triggerSplit = splitStatements(triggerSql);
  assert.equal(triggerSplit.length, 3, "trigger body semicolons must not split; END; must");
  assert.ok(triggerSplit[1].includes("END;"), "the trigger statement must include its closing END;");
  assert.ok(triggerSplit[1].includes("RAISE(ABORT"), "the trigger statement must include its whole body");
  // CASE...END inside a trigger body must not end the statement early.
  const triggerCase = "CREATE TRIGGER j_guard BEFORE UPDATE ON h FOR EACH ROW BEGIN SELECT CASE WHEN 1 THEN 1 ELSE 0 END; SELECT RAISE(ABORT, 'x'); END;";
  const caseSplit = splitStatements(triggerCase);
  assert.equal(caseSplit.length, 1, "CASE...END inside the body must not close the statement");
  assert.ok(caseSplit[0].endsWith("END;"));
});
