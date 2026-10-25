/**
 * BLOCKER 1 (P0) regression — evidence claim persistence must respect the
 * workerd/D1 bound-parameter ceiling (~100 per statement).
 *
 * Defect (2026-10-14 principal-engineering report, live-proven on workerd D1):
 * persistEvidenceClaims chunked 100 rows x 21 columns = 2,100 bound variables
 * per INSERT; any real scan (dozens of claims) failed with HTTP 400, leaving a
 * lying status='complete' scan row, zero evidence, and an unscanned business.
 *
 * node:sqlite (the old test stand-in) accepts thousands of variables, which is
 * why the suite stayed green. This harness emulates the D1 ceiling instead of
 * trusting the stand-in.
 *
 * RED-FIRST: the ceiling test below FAILS against the unmodified chunking
 * (210 bound variables for 10 claims) and PASSES once chunking derives from
 * the column count via lib/d1-limits.ts.
 */
import "./helpers/alias-loader.mjs";

import assert from "node:assert/strict";
import test from "node:test";
import { configureTestDb } from "./helpers/stub-db.mjs";
import { createD1Shim } from "./helpers/d1-shim.mjs";
import { chunkSizeForColumns } from "../lib/d1-limits.ts";

const { persistEvidenceClaims } = await import("../lib/canonical-evidence.ts");
const { RUNTIME_SCHEMA_STATEMENTS } = await import("../db/runtime-schema.ts");

function makeShim() {
  const shim = createD1Shim({ enforceD1Limits: true });
  shim.batch(RUNTIME_SCHEMA_STATEMENTS.map((sql) => shim.prepare(sql)));
  return shim;
}

function makeClaims(count) {
  const provenance = ["first-party-measured", "direct-observation", "external-dataset"];
  return Array.from({ length: count }, (_, index) => ({
    field: `local.fixture_field_${index % 5}`,
    value: `measured fixture value ${index} for the one-business readiness probe`,
    provenance: provenance[index % provenance.length],
    provider: "fixture-provider",
    scope: { fixture: "bind-ceiling", slot: index },
    observedAt: "2026-10-14T00:00:00.000Z",
  }));
}

test("chunkSizeForColumns derives safe chunks from the column count", () => {
  assert.equal(chunkSizeForColumns(21), 4); // evidence_claims: 4 x 21 = 84 <= 100
  assert.equal(chunkSizeForColumns(23), 4); // proven convention: 4 x 23 = 92 <= 100
  assert.equal(chunkSizeForColumns(99), 1);
  assert.equal(chunkSizeForColumns(101), 1);
  // fail-safe degradation
  assert.equal(chunkSizeForColumns(0), 1);
  assert.equal(chunkSizeForColumns(-3), 1);
  assert.equal(chunkSizeForColumns(Number.NaN), 1);
  for (const columns of [1, 7, 21, 23, 50, 99]) {
    assert.ok(
      chunkSizeForColumns(columns) * columns <= 100,
      `chunk for ${columns} columns must stay within the 100-bind ceiling`,
    );
  }
});

test("drizzle-generated evidence_claims INSERT carries 21 binds per row", async () => {
  const shim = makeShim();
  configureTestDb(shim);
  const { getTestDb } = await import("./helpers/stub-db.mjs");
  const { evidenceClaims } = await import("../db/schema.ts");
  const db = getTestDb();
  const row = {
    id: "evc_probe",
    workspaceId: "ws_probe",
    businessId: "biz_probe",
    scanId: "scan_probe",
    field: "local.fixture",
    valueJson: '"x"',
    valueText: "x",
    provenance: "owner-reported",
    qualityState: "supported",
    provider: "fixture",
    sourceUrl: "",
    observedAt: "2026-10-14T00:00:00.000Z",
    confidence: 0.8,
    confidenceComponentsJson: "{}",
    evidenceIdsJson: "[]",
    scopeJson: "{}",
    payloadHash: "hash",
    note: "",
    supersededBy: "",
    createdAt: "2026-10-14T00:00:00.000Z",
    updatedAt: "2026-10-14T00:00:00.000Z",
  };
  const compiled = db.insert(evidenceClaims).values([row, row]).toSQL();
  assert.equal(compiled.params.length, 42, "2 rows x 21 columns = 42 bound variables");
});

test("persistEvidenceClaims keeps every statement within the D1 bind ceiling (RED-first)", async () => {
  const shim = makeShim();
  configureTestDb(shim);

  const rows = await persistEvidenceClaims({
    workspaceId: "ws_bind_ceiling",
    businessId: "biz_bind_ceiling",
    scanId: "scan_bind_ceiling",
    claims: makeClaims(10),
  });
  assert.equal(rows.length, 10, "all 10 claims must build and persist");

  const stored = shim.sqlite.prepare("SELECT COUNT(*) AS n FROM evidence_claims").get();
  assert.equal(stored.n, 10, "all 10 evidence claims must be readable back");

  assert.ok(
    shim.calls.statements >= 3,
    `10 claims x 21 columns must split across multiple statements (saw ${shim.calls.statements})`,
  );
  const worst = Math.max(...shim.calls.bindCounts.filter((n) => n > 0));
  assert.ok(
    worst <= 100,
    `every statement must carry <= 100 bound variables; worst saw ${worst} (bind counts: ${shim.calls.bindCounts.join(", ")})`,
  );
});

test("a real scan-sized claim batch (120 claims) persists under the ceiling", async () => {
  const shim = makeShim();
  configureTestDb(shim);

  const rows = await persistEvidenceClaims({
    workspaceId: "ws_bulk",
    businessId: "biz_bulk",
    scanId: "scan_bulk",
    claims: makeClaims(120),
  });
  assert.equal(rows.length, 120);

  const stored = shim.sqlite.prepare("SELECT COUNT(*) AS n FROM evidence_claims").get();
  assert.equal(stored.n, 120, "every claim must survive the chunked insert");

  const worst = Math.max(...shim.calls.bindCounts.filter((n) => n > 0));
  assert.ok(worst <= 100, `worst statement carried ${worst} bound variables`);
});
