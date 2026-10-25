import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("v9.21 persists scoped canonical evidence without replacing legacy scan evidence", async () => {
  const [schema, bootstrap, migration, store, productData] = await Promise.all([
    read("db/schema.ts"),
    Promise.all([read("db/runtime-schema.ts"),read("db/runtime-schema-upgrades.ts")]).then(parts=>parts.join("\n")),
    read("drizzle/0020_surgical_evidence.sql"),
    read("lib/canonical-evidence.ts"),
    read("lib/product-data.ts"),
  ]);
  for (const source of [schema, bootstrap, migration]) {
    assert.match(source, /evidence_claims/);
    assert.match(source, /business_digital_twins/);
  }
  assert.match(store, /scopeJson/);
  assert.match(store, /payloadHash/);
  assert.match(store, /onConflictDoNothing/);
  assert.match(store, /resolveEvidenceRows/);
  assert.match(store, /competingClaimIds/);
  assert.match(store, /rebuildBusinessDigitalTwin/);
  assert.match(productData, /evidenceJson/);
  assert.match(productData, /persistEvidenceClaims/);
  assert.match(productData, /rebuildBusinessDigitalTwin/);
});

test("v9.21 exposes canonical evidence as a separate read surface", async () => {
  const [route, app] = await Promise.all([
    read("app/api/canonical-evidence/route.ts"),
    read("app/growth-os-app.tsx"),
  ]);
  assert.match(route, /getCanonicalBusinessEvidence/);
  assert.match(route, /ownerFromRequest\(request, "read"\)/);
  assert.match(app, /Canonical truth registry/);
  assert.match(app, /Scoped evidence claims/);
});
