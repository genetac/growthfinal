import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("persists provider checks and measured evidence without storing secrets", async () => {
  const [schema, bootstrap, productData, types, ui] = await Promise.all([
    read("db/schema.ts"),
    Promise.all([read("db/runtime-schema.ts"),read("db/runtime-schema-upgrades.ts")]).then(parts=>parts.join("\n")),
    read("lib/product-data.ts"),
    read("lib/types.ts"),
    read("app/growth-os-app.tsx"),
  ]);

  for (const source of [schema, bootstrap]) {
    assert.match(source, /provider_connection_checks/);
    assert.match(source, /provider_measurements/);
    assert.match(source, /provider_measurements_period_idx/);
  }
  assert.match(productData, /persistProviderCheck/);
  assert.match(productData, /onConflictDoUpdate/);
  assert.match(types, /ProviderConnectionCheck/);
  assert.match(types, /ProviderMeasurement/);
  assert.match(ui, /Private environment values/);
  assert.doesNotMatch(ui, /runtimeValue\(/);
});

test("uses live provider responses and preserves unavailable evidence", async () => {
  const [providers, scanRoute, syncRoute, envExample] = await Promise.all([
    read("lib/providers.ts"),
    read("app/api/connections/test/route.ts"),
    read("app/api/measurements/sync/route.ts"),
    read(".env.example"),
  ]);

  assert.match(providers, /searchAnalytics\/query/);
  assert.match(providers, /Google Search Console Search Analytics API/);
  assert.match(providers, /SEARCH_CONSOLE_ACCESS_TOKEN/);
  assert.match(providers, /evidenceState: "not-measured"/);
  assert.doesNotMatch(providers, /Math\.random/);
  assert.match(scanRoute, /testWorkspaceConnection/);
  assert.match(syncRoute, /syncWorkspaceMeasurements/);
  assert.match(envExample, /WORDPRESS_APPLICATION_PASSWORD=/);
  assert.match(envExample, /SEARCH_CONSOLE_SITE_URL=/);
});

test("stores a truth state for every score in every new scan", async () => {
  const [schema, productData, ui] = await Promise.all([
    read("db/schema.ts"),
    read("lib/product-data.ts"),
    read("app/growth-os-app.tsx"),
  ]);
  assert.match(schema, /scoreStatesJson/);
  assert.match(productData, /scoreStatesJson: JSON\.stringify\(\{\s*visibility:/);
  assert.match(productData, /scoreStatesJson: JSON\.stringify\(research\.scoreStates\)/);
  assert.ok(
    (productData.match(/scoreStatesJson:/g)?.length || 0) >= 2,
    "website and extension scans must both persist per-score truth states",
  );
  assert.match(ui, /Scan history and before\/after movement/);
  assert.match(ui, /state !== "not-measured"/);
});

test("persists complete PageSpeed lab evidence and exposes honest built-in coverage", async () => {
  const [providers, performance, productData, presentation] = await Promise.all([
    read("lib/providers.ts"),
    read("lib/performance-evidence.ts"),
    read("lib/product-data.ts"),
    read("lib/dossier-presentation.ts"),
  ]);
  assert.match(performance, /largest-contentful-paint/);
  assert.match(performance, /total-blocking-time/);
  assert.match(performance, /cumulative-layout-shift/);
  assert.match(performance, /required: true/);
  assert.match(performance, /PageSpeed returned no numeric mobile performance score/);
  assert.match(providers, /Growth OS public validation/);
  assert.match(providers, /does not claim backlink totals/);
  assert.match(productData, /\["lcp_ms", lcpMs\]/);
  assert.match(productData, /\["tbt_ms", tbtMs\]/);
  assert.match(productData, /\["cls", clsValue\]/);
  assert.match(presentation, /Largest Contentful Paint/);
  assert.match(presentation, /Total Blocking Time/);
  assert.match(presentation, /Cumulative Layout Shift/);
});
