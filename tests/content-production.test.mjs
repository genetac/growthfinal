import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("stores immutable numbered content production revisions", async () => {
  const [schema, bootstrap, types] = await Promise.all([
    read("db/schema.ts"),
    Promise.all([read("db/runtime-schema.ts"),read("db/runtime-schema-upgrades.ts")]).then(parts=>parts.join("\n")),
    read("lib/types.ts"),
  ]);
  for (const source of [schema, bootstrap]) {
    assert.match(source, /content_revisions/);
    assert.match(source, /content_revision_number_idx/);
    assert.match(source, /content_revision_id/);
    assert.match(source, /delivery_revision_channel_idx/);
  }
  assert.match(types, /ContentProductionDocument/);
  assert.match(types, /ContentQualityCheck/);
  assert.match(types, /contentRevisions: ContentRevision\[\]/);
});

test("uses strict server-side OpenAI output and preserves a no-key fallback", async () => {
  const production = await read("lib/content-production.ts");
  assert.match(production, /https:\/\/api\.openai\.com\/v1\/responses/);
  assert.match(production, /store: false/);
  assert.match(production, /type: "json_schema"/);
  assert.match(production, /strict: true/);
  assert.match(production, /Never invent rankings, traffic, backlinks, reviews/);
  assert.match(production, /buildLocalProductionDraft/);
  assert.match(production, /local structure only/);
  assert.match(production, /escapeHtml/);
  assert.match(production, /data-growth-os-proof-gate/);
});

test("requires an approved exact production revision before WordPress delivery", async () => {
  const [productData, route] = await Promise.all([
    read("lib/product-data.ts"),
    read("app/api/content/revisions/route.ts"),
  ]);
  assert.match(productData, /createContentRevision/);
  assert.match(productData, /reviewContentRevision/);
  assert.match(productData, /Resolve every failed production quality gate/);
  assert.match(
    productData,
    /Generate and approve a production revision before preparing WordPress delivery/,
  );
  assert.match(productData, /sourceContentRevisionId/);
  assert.match(productData, /sourceRevision\.status !== "approved"/);
  assert.match(route, /export async function POST/);
  assert.match(route, /export async function PATCH/);
});

test("exposes the production studio without overstating human verification", async () => {
  const ui = await read("app/growth-os-app.tsx");
  assert.match(ui, /Generate production draft/);
  assert.match(ui, /Approve production draft/);
  assert.match(ui, /Preview exact production draft/);
  assert.match(ui, /Structure-only local draft/);
  assert.match(ui, /Record completion/);
  assert.doesNotMatch(ui, /Mark verified/);
});

