import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("stores stable managed sites and immutable release history", async () => {
  const [schema, bootstrap, migration, types] = await Promise.all([
    read("db/schema.ts"),
    Promise.all([read("db/runtime-schema.ts"),read("db/runtime-schema-upgrades.ts")]).then(parts=>parts.join("\n")),
    read("drizzle/0013_tiresome_cargill.sql"),
    read("lib/types.ts"),
  ]);
  for (const source of [schema, bootstrap, migration]) {
    assert.match(source, /managed_sites/);
    assert.match(source, /managed_site_releases/);
    assert.match(source, /managed_site_public_slug_idx/);
    assert.match(source, /managed_site_release_number_idx/);
    assert.match(source, /active_release_id/);
    assert.match(source, /rollback_of_release_id/);
  }
  assert.match(types, /managedSites: ManagedSite\[\]/);
  assert.match(types, /managedSiteReleases: ManagedSiteRelease\[\]/);
});

test("separates preparation, approval and activation gates", async () => {
  const [productData, route, ui] = await Promise.all([
    read("lib/product-data.ts"),
    read("app/api/site/releases/route.ts"),
    read("app/growth-os-app.tsx"),
  ]);
  assert.match(productData, /prepareManagedSiteRelease/);
  assert.match(productData, /reviewManagedSiteRelease/);
  assert.match(productData, /activateManagedSiteRelease/);
  assert.match(productData, /Only a prepared release can be reviewed/);
  assert.match(productData, /Approve this exact release before activation/);
  assert.match(productData, /Release approval is blocked/);
  assert.match(route, /"approve" \| "reject" \| "activate"/);
  assert.doesNotMatch(route, /rollbackManagedSiteRelease/);
  assert.match(route, /Direct rollback is disabled/);
  assert.match(ui, /Prepare release/);
  assert.match(ui, /Approve release/);
  assert.match(ui, /Activate release/);
  assert.match(ui, /Direct restore is disabled/);
  assert.match(ui, /the public route was not changed/i);
});

test("serves only the active release at the stable indexable route", async () => {
  const [productData, renderer, publicRoute, previewRoute] = await Promise.all([
    read("lib/product-data.ts"),
    read("lib/site-renderer.ts"),
    read("app/managed/[slug]/route.ts"),
    read("app/api/site/[revisionId]/route.ts"),
  ]);
  assert.match(productData, /site\.status !== "live"/);
  assert.match(productData, /release\.status !== "active"/);
  assert.match(productData, /publishHtml\(body/);
  assert.match(productData, /User-agent: \*\\nAllow: \/\\nSitemap:/);
  assert.match(productData, /replaceAll\("{{PUBLIC_SITE_BASE}}"/);
  assert.match(renderer, /noindex,nofollow/);
  assert.match(renderer, /index,follow/);
  assert.doesNotMatch(renderer, /example\.invalid/);
  assert.match(publicRoute, /X-Growth-OS-Release/);
  assert.doesNotMatch(previewRoute, /publishHtml/);
});

test("rollback restores an existing artifact as a new audited release", async () => {
  const productData = await read("lib/product-data.ts");
  const start = productData.indexOf(
    "export async function rollbackManagedSiteRelease",
  );
  const end = productData.indexOf("async function generateContent", start);
  const rollback = productData.slice(start, end);
  assert.ok(start > 0 && end > start);
  assert.match(rollback, /website_revision_id/);
  assert.match(rollback, /rollback_of_release_id/);
  assert.match(rollback, /"rolled_back"/);
  assert.match(rollback, /"active"/);
  assert.match(rollback, /env\.DB\.batch/);
  assert.doesNotMatch(rollback, /buildSiteArtifact/);
});
