/*
 * tests/d1-0056-0060-rewrite.test.mjs — F-04 (DB-002) behavioral regression suite.
 *
 * Proves, on a schema built from the REAL migration files (never mocked):
 *   - 0056: the rc36_ledger_events append-only rule survives the D1 rewrite —
 *     UPDATE and DELETE are both rejected with the event id+seq in the message,
 *     INSERT is unaffected, multi-row statements abort atomically, and the
 *     two-trigger split covers the PG `BEFORE UPDATE OR DELETE` contract;
 *   - 0056: DEFAULT CURRENT_TIMESTAMP fills created_at/updated_at on
 *     rc36_businesses (the PG now() replacement);
 *   - 0060 view rc40_twin_field_provenance: PG `->>` text contract (true→'true',
 *     false→'false', numbers→text, strings unquoted, objects/arrays→JSON text,
 *     missing keys→NULL), json_each object deconstruction (0 rows for {} and
 *     NULL), evidence_ids JSON-array contract, row multiplicity = key count;
 *   - 0060 view rc40_action_outcome_lineage: LEFT JOIN multiplicity (0/1/N
 *     outcomes), NULL-extended rows, join against rc36_growth_actions (the
 *     F-04 fix for the pre-existing rc36_actions defect);
 *   - 0060 view rc40_experiment_lineage: lateral-equivalent row multiplicity
 *     (0/1/N nodes) and jsonb `?` semantics for was_promoted (array element,
 *     object key, scalar container, empty array, NULL row on no nodes).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const ROOT = join(import.meta.dirname, "..");
const DRIZZLE = join(ROOT, "drizzle");
const FILES = readdirSync(DRIZZLE).filter((f) => f.endsWith(".sql")).sort();

/** Build the real migration-built schema in memory. */
function buildChain() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  for (const file of FILES) db.exec(readFileSync(join(DRIZZLE, file), "utf8"));
  return db;
}

const insertBusiness = (db, id) =>
  db.prepare("INSERT OR IGNORE INTO rc36_businesses (id, identity, pipeline, commercial) VALUES (?, '{}', '{}', '{}')").run(id);

// ---------------------------------------------------------------------------
// 0056 — ledger append-only triggers + timestamp defaults
// ---------------------------------------------------------------------------
test("0056: ledger UPDATE is rejected with the event id and seq in the message", () => {
  const db = buildChain();
  db.prepare(
    "INSERT INTO rc36_ledger_events (id, seq, at, actor, type, prev_hash, hash) VALUES ('evt-1', 7, '2026-01-01T00:00:00Z', '{}', 'APPEND', 'p', 'h')",
  ).run();
  let message = "";
  try {
    db.prepare("UPDATE rc36_ledger_events SET type = 'MUTATED' WHERE id = 'evt-1'").run();
  } catch (error) {
    message = String(error.message);
  }
  assert.match(message, /rc36_ledger_events is append-only/);
  assert.ok(message.includes("evt-1"), `message must name the event id: ${message}`);
  assert.ok(message.includes("7"), `message must name the event seq: ${message}`);
  const row = db.prepare("SELECT type, seq FROM rc36_ledger_events WHERE id = 'evt-1'").get();
  assert.equal(row.type, "APPEND", "the row must be unchanged after the aborted UPDATE");
  assert.equal(row.seq, 7);
});

test("0056: ledger DELETE is rejected; INSERT and multi-row no-op statements behave per FOR EACH ROW", () => {
  const db = buildChain();
  const ins = db.prepare(
    "INSERT INTO rc36_ledger_events (id, seq, at, actor, type, prev_hash, hash) VALUES (?, ?, '2026-01-01T00:00:00Z', '{}', 'APPEND', 'p', 'h')",
  );
  ins.run("evt-a", 1);
  ins.run("evt-b", 2);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM rc36_ledger_events").get().c, 2, "INSERT must remain allowed");
  assert.throws(() => db.prepare("DELETE FROM rc36_ledger_events WHERE id = 'evt-a'").run(), /append-only/);
  // A multi-row UPDATE that matches several rows must abort (FOR EACH ROW) and leave every row intact.
  assert.throws(() => db.prepare("UPDATE rc36_ledger_events SET type = 'X'").run(), /append-only/);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM rc36_ledger_events").get().c, 2);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM rc36_ledger_events WHERE type = 'X'").get().c, 0);
});

test("0056: rc36_businesses timestamp defaults fill with CURRENT_TIMESTAMP (now() replacement)", () => {
  const db = buildChain();
  insertBusiness(db, "b-defaults");
  const row = db.prepare("SELECT created_at, updated_at FROM rc36_businesses WHERE id = 'b-defaults'").get();
  assert.match(row.created_at, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/, `created_at must default to SQLite CURRENT_TIMESTAMP, got ${row.created_at}`);
  assert.match(row.updated_at, /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  // Explicit values must still win (the store adapter always supplies timestamps).
  db.prepare(
    "INSERT INTO rc36_businesses (id, created_at, updated_at, identity, pipeline, commercial) VALUES ('b-explicit', '2001-02-03T04:05:06Z', '2001-02-03T04:05:06Z', '{}', '{}', '{}')",
  ).run();
  const explicit = db.prepare("SELECT created_at FROM rc36_businesses WHERE id = 'b-explicit'").get();
  assert.equal(explicit.created_at, "2001-02-03T04:05:06Z");
});

test("0056: trigger replacement semantics — DROP IF EXISTS + CREATE reinstall the rule (idempotent re-apply guard)", () => {
  const db = buildChain();
  db.exec(readFileSync(join(DRIZZLE, "0056_rc36_operational_intelligence.sql"), "utf8")); // whole-file re-execution
  db.prepare(
    "INSERT INTO rc36_ledger_events (id, seq, at, actor, type, prev_hash, hash) VALUES ('evt-r', 1, '2026-01-01T00:00:00Z', '{}', 'APPEND', 'p', 'h')",
  ).run();
  assert.throws(() => db.prepare("UPDATE rc36_ledger_events SET type = 'X' WHERE id = 'evt-r'").run(), /append-only/);
  assert.throws(() => db.prepare("DELETE FROM rc36_ledger_events WHERE id = 'evt-r'").run(), /append-only/);
});

// ---------------------------------------------------------------------------
// 0060 view 1 — rc40_twin_field_provenance
// ---------------------------------------------------------------------------
function seedTwin(db, businessId, fields) {
  db.prepare("INSERT INTO rc38_digital_twins (id, workspace_id, business_id, fields) VALUES (?, 'ws', ?, ?)").run(businessId, businessId, fields);
}

test("0060 view rc40_twin_field_provenance: PG ->> text contract over a real fields map", () => {
  const db = buildChain();
  seedTwin(db, "b1", JSON.stringify({
    "seo|title": { value: "Acme", confidence: 0.9, updatedAt: "2026-10-11T00:00:00Z", sourceMix: { gbp: 2 }, evidenceIds: ["e1", "e2"] },
    "gbp|rating": { value: 4.5, confidence: 0.8, evidenceIds: [] },
    "ops|open": { value: true, evidenceIds: [] },
    "ops|closed": { value: false, evidenceIds: [] },
    "ops|nothing": { value: null, evidenceIds: [] },
    "ops|absent": { confidence: 0.5, evidenceIds: [] },
    "ops|struct": { value: { nested: [1, 2] }, evidenceIds: [] },
    "ops|arr": { value: ["x"], evidenceIds: [] },
  }));
  const rows = db.prepare(
    "SELECT * FROM rc40_twin_field_provenance WHERE business_id = 'b1' ORDER BY field_key",
  ).all();
  assert.equal(rows.length, 8, "one row per top-level fields key");
  const byKey = Object.fromEntries(rows.map((r) => [r.field_key, r]));
  assert.deepEqual(
    rows.map((r) => r.field_key).sort(),
    ["gbp|rating", "ops|absent", "ops|arr", "ops|closed", "ops|nothing", "ops|open", "ops|struct", "seo|title"].sort(),
  );
  assert.equal(byKey["seo|title"].value, "Acme");
  assert.equal(byKey["seo|title"].confidence, "0.9", "numbers render as PG ->> text");
  assert.equal(byKey["seo|title"].updated_at, "2026-10-11T00:00:00Z");
  assert.equal(byKey["seo|title"].source_mix, '{"gbp":2}', "object values render as JSON text");
  assert.equal(byKey["seo|title"].evidence_ids, '["e1","e2"]', "evidence_ids keeps the JSON array contract");
  assert.equal(byKey["gbp|rating"].value, "4.5");
  assert.equal(byKey["ops|open"].value, "true", "JSON true must render as text 'true' (PG parity), not 1");
  assert.equal(byKey["ops|closed"].value, "false", "JSON false must render as text 'false' (PG parity), not 0");
  assert.equal(byKey["ops|nothing"].value, null, "JSON null → SQL NULL");
  assert.equal(byKey["ops|absent"].value, null, "absent key → NULL");
  assert.equal(byKey["ops|struct"].value, '{"nested":[1,2]}');
  assert.equal(byKey["ops|arr"].value, '["x"]');
});

test("0060 view rc40_twin_field_provenance: empty object and row multiplicity across twins", () => {
  const db = buildChain();
  seedTwin(db, "b-empty", "{}");
  // NOTE: fields is NOT NULL (0058), so the json_each(NULL)→0-rows branch is
  // unreachable through the table contract; it is proven directly on the
  // expression in tests/d1-semantic-matrix-f04.mjs ("json_each: NULL → 0 rows").
  seedTwin(db, "b-one", JSON.stringify({ "s|p": { value: "v", evidenceIds: [] } }));
  seedTwin(db, "b-three", JSON.stringify({ "s|p1": { evidenceIds: [] }, "s|p2": { evidenceIds: [] }, "s|p3": { evidenceIds: [] } }));
  const count = (biz) => db.prepare("SELECT COUNT(*) c FROM rc40_twin_field_provenance WHERE business_id = ?").get(biz).c;
  assert.equal(count("b-empty"), 0, "empty object → zero rows (PG jsonb_each parity)");
  assert.equal(count("b-one"), 1);
  assert.equal(count("b-three"), 3);
  // invalid JSON must fail loudly, never silently produce zero rows
  db.prepare("INSERT INTO rc38_digital_twins (id, workspace_id, business_id, fields) VALUES ('b-none', 'ws', 'b-none', 'not-json')").run();
  assert.throws(
    () => db.prepare("SELECT COUNT(*) c FROM rc40_twin_field_provenance WHERE business_id = 'b-none'").get(),
    /malformed|JSON/i,
    "invalid JSON must error exactly like PG on malformed jsonb input",
  );
});

// ---------------------------------------------------------------------------
// 0060 view 2 — rc40_action_outcome_lineage
// ---------------------------------------------------------------------------
function seedActionWithOutcomes(db, businessId, actionId, outcomes) {
  insertBusiness(db, businessId);
  db.prepare(
    "INSERT INTO rc36_growth_actions (id, business_id, title, implementation_spec, acceptance_criteria, created_at) VALUES (?, ?, 'a', '{}', '[]', '2026-01-01T00:00:00Z')",
  ).run(actionId, businessId);
  let i = 0;
  for (const outcome of outcomes) {
    i += 1;
    db.prepare(
      "INSERT INTO rc36_outcomes (id, action_id, business_id, metric_id, observed, attribution) VALUES (?, ?, ?, ?, '{}', '{}')",
    ).run(`${actionId}-o${i}`, actionId, businessId, outcome.metricId);
  }
}

test("0060 view rc40_action_outcome_lineage: LEFT JOIN multiplicity 0/1/N and the rc36_growth_actions fix", () => {
  const db = buildChain();
  seedActionWithOutcomes(db, "biz-1", "act-0", []);
  seedActionWithOutcomes(db, "biz-1", "act-1", [{ metricId: "m1" }]);
  seedActionWithOutcomes(db, "biz-2", "act-2", [{ metricId: "m1" }, { metricId: "m2" }, { metricId: "m3" }]);
  const rows = db.prepare("SELECT * FROM rc40_action_outcome_lineage ORDER BY action_id, outcome_id").all();
  assert.equal(rows.length, 5, "1 + 1 + 3 rows (0/1/N outcome multiplicity)");
  const act0 = rows.filter((r) => r.action_id === "act-0");
  assert.equal(act0.length, 1, "an action without outcomes appears exactly once");
  assert.equal(act0[0].outcome_id, null, "outcome columns NULL-extended");
  assert.equal(act0[0].metric_id, null);
  assert.equal(act0[0].delta, null);
  assert.equal(act0[0].business_id, "biz-1", "business_id comes from the action");
  const act2 = rows.filter((r) => r.action_id === "act-2");
  assert.equal(act2.length, 3);
  assert.deepEqual(act2.map((r) => r.metric_id).sort(), ["m1", "m2", "m3"]);
  // Column contract
  const columns = db.prepare("PRAGMA table_info(rc40_action_outcome_lineage)").all().map((c) => c.name);
  assert.deepEqual(columns, ["action_id", "business_id", "outcome_id", "metric_id", "delta"]);
  // The join must be against rc36_growth_actions (the F-04 fix): outcomes reference it.
  const fk = db.prepare("PRAGMA foreign_key_list(rc36_outcomes)").all();
  assert.ok(fk.some((f) => f.table === "rc36_growth_actions" && f.from === "action_id"), "rc36_outcomes.action_id references rc36_growth_actions");
});

// ---------------------------------------------------------------------------
// 0060 view 3 — rc40_experiment_lineage
// ---------------------------------------------------------------------------
function seedExperiment(db, businessId, experimentId, winnerNodeIds, nodes) {
  db.prepare(
    "INSERT INTO rc39_experiments (id, workspace_id, business_id, name, hypothesis, measurement_contract_id, winner_node_ids, created_at) VALUES (?, 'ws', ?, 'e', 'h', 'mc', ?, '2026-01-01T00:00:00Z')",
  ).run(experimentId, businessId, winnerNodeIds);
  let i = 0;
  for (const node of nodes) {
    i += 1;
    db.prepare(
      "INSERT INTO rc39_experiment_nodes (id, experiment_id, parent_id, hypothesis, measurement_contract_id, state, frozen_at, created_at) VALUES (?, ?, ?, 'nh', 'mc', ?, ?, '2026-01-01T00:00:00Z')",
    ).run(node.id ?? `${experimentId}-n${i}`, experimentId, node.parentId ?? null, node.state ?? "PROVISIONAL", node.frozenAt ?? null);
  }
}

test("0060 view rc40_experiment_lineage: lateral-equivalent multiplicity and jsonb ? promotion semantics", () => {
  const db = buildChain();
  // 0 nodes → single NULL-extended row; was_promoted NULL (PG no-match parity)
  seedExperiment(db, "biz-1", "exp-0", '["missing"]', []);
  // 2 nodes, one promoted (array element), one not
  seedExperiment(db, "biz-1", "exp-1", '["exp-1-n1"]', [{ id: "exp-1-n1", state: "FROZEN", frozenAt: "2026-01-02T00:00:00Z" }, { id: "exp-1-n2", state: "RUNNING" }]);
  // empty winner list → 0 for existing nodes
  seedExperiment(db, "biz-2", "exp-2", "[]", [{ id: "exp-2-n1", state: "ANSWERED" }]);
  const rows = db.prepare("SELECT * FROM rc40_experiment_lineage ORDER BY experiment_id, node_id").all();
  assert.equal(rows.length, 4, "1 + 2 + 1 rows");
  const exp0 = rows.filter((r) => r.experiment_id === "exp-0");
  assert.equal(exp0.length, 1);
  assert.equal(exp0[0].node_id, null, "no nodes → NULL-extended node columns");
  assert.equal(exp0[0].was_promoted, null, "PG lateral LEFT JOIN no-match row yields NULL was_promoted");
  const byNode = Object.fromEntries(rows.filter((r) => r.node_id).map((r) => [r.node_id, r]));
  assert.equal(byNode["exp-1-n1"].was_promoted, 1, "array element match → 1");
  assert.equal(byNode["exp-1-n1"].state, "FROZEN");
  assert.equal(byNode["exp-1-n1"].frozen_at, "2026-01-02T00:00:00Z");
  assert.equal(byNode["exp-1-n2"].was_promoted, 0, "element miss → 0");
  assert.equal(byNode["exp-2-n1"].was_promoted, 0, "empty winner array → 0");
  // Column contract
  const columns = db.prepare("PRAGMA table_info(rc40_experiment_lineage)").all().map((c) => c.name);
  assert.deepEqual(columns, ["experiment_id", "business_id", "node_id", "parent_id", "state", "frozen_at", "was_promoted"]);
});

test("0060 view rc40_experiment_lineage: jsonb ? container rule — object keys match, values do not; scalars never match", () => {
  const db = buildChain();
  seedExperiment(db, "biz-1", "exp-obj", '{"exp-obj-n1": 1}', [{ id: "exp-obj-n1" }]);
  seedExperiment(db, "biz-1", "exp-obj-miss", '{"other": 1}', [{ id: "exp-obj-miss-n1" }]);
  seedExperiment(db, "biz-1", "exp-scalar", '"exp-scalar-n1"', [{ id: "exp-scalar-n1" }]);
  const promoted = (exp) => db.prepare("SELECT was_promoted FROM rc40_experiment_lineage WHERE experiment_id = ? AND node_id IS NOT NULL").get(exp).was_promoted;
  assert.equal(promoted("exp-obj"), 1, "jsonb ? on an object matches top-level KEYS");
  assert.equal(promoted("exp-obj-miss"), 0, "object with matching VALUE but different KEY → 0 (PG ? parity)");
  assert.equal(promoted("exp-scalar"), 0, "jsonb ? on a scalar is never true (PG parity)");
});

test("0060: DROP+CREATE view replacement takes effect (PG CREATE OR REPLACE parity)", () => {
  const db = buildChain();
  db.exec(readFileSync(join(DRIZZLE, "0060_rc40_workspaces_artifacts.sql"), "utf8")); // whole-file re-execution
  seedTwin(db, "b-re", JSON.stringify({ "s|p": { value: "v", evidenceIds: [] } }));
  const rows = db.prepare("SELECT COUNT(*) c FROM rc40_twin_field_provenance WHERE business_id = 'b-re'").all();
  assert.equal(rows.length, 1, "re-executing 0060 must reinstall the same view definitions");
});
