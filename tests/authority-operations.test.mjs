import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("stores real authority candidates, follow-ups and placement evidence", async () => {
  const [schema, bootstrap, types, migration] = await Promise.all([
    read("db/schema.ts"),
    Promise.all([read("db/runtime-schema.ts"),read("db/runtime-schema-upgrades.ts")]).then(parts=>parts.join("\n")),
    read("lib/types.ts"),
    read("drizzle/0012_nosy_thing.sql"),
  ]);
  for (const source of [schema, bootstrap, migration]) {
    assert.match(source, /authority_targets/);
    assert.match(source, /authority_placements/);
    assert.match(source, /authority_follow_ups/);
    assert.match(source, /authority_target_business_url_idx/);
    assert.match(source, /authority_placement_evidence_idx/);
    assert.match(source, /authority_follow_up_sequence_idx/);
  }
  assert.match(bootstrap, /ALTER TABLE outreach_drafts ADD COLUMN authority_target_id/);
  assert.match(types, /AuthorityQualification/);
  assert.match(types, /authorityTargets: AuthorityTarget\[\]/);
  assert.match(types, /authorityPlacements: AuthorityPlacement\[\]/);
  assert.match(types, /authorityFollowUps: AuthorityFollowUp\[\]/);
});

test("requires a complete human qualification gate before outreach", async () => {
  const [productData, targetRoute, outreachRoute] = await Promise.all([
    read("lib/product-data.ts"),
    read("app/api/authority/targets/route.ts"),
    read("app/api/outreach/drafts/route.ts"),
  ]);
  for (const key of [
    "audienceRelevant",
    "recentlyActive",
    "legitimateOwnership",
    "contactVerified",
    "manipulativeTermsRejected",
  ]) {
    assert.match(productData, new RegExp(key));
  }
  assert.match(productData, /target\.status !== "qualified"/);
  assert.match(productData, /Complete the publisher qualification gate before outreach/);
  assert.match(targetRoute, /"qualify" \| "reject"/);
  assert.match(outreachRoute, /authorityTargetId/);
  assert.doesNotMatch(outreachRoute, /publisherName\?:/);
});

test("verifies backlinks and entity evidence from the exact live page", async () => {
  const [productData, placementRoute] = await Promise.all([
    read("lib/product-data.ts"),
    read("app/api/authority/placements/route.ts"),
  ]);
  assert.match(productData, /fetchPublicEvidencePage/);
  assert.match(productData, /fetchPublicWebsite\(current\)/);
  assert.match(productData, /readLimitedBody/);
  assert.match(productData, /exactLinkFound/);
  assert.match(productData, /businessNameFound/);
  assert.match(productData, /matchedLocalSignals/);
  assert.match(productData, /status = result\.verified \? "verified" : "missing"/);
  assert.match(placementRoute, /"backlink" \| "citation" \| "mention"/);
  assert.match(placementRoute, /placementId/);
});

test("schedules only manual follow-ups and exposes the unified authority workspace", async () => {
  const [productData, followUpRoute, ui, portal] = await Promise.all([
    read("lib/product-data.ts"),
    read("app/api/authority/follow-ups/route.ts"),
    read("app/growth-os-app.tsx"),
    read("app/dossier/[token]/page.tsx"),
  ]);
  const outreachStart = productData.indexOf("export async function createOutreachDraft");
  const outreachEnd = productData.indexOf("export async function getWorkspaceSnapshot");
  const outreach = productData.slice(outreachStart, outreachEnd);
  assert.doesNotMatch(outreach, /fetch\(/);
  assert.match(outreach, /ensureOutreachFollowUps/);
  assert.match(outreach, /status: "planned"/);
  assert.match(outreach, /status: input\.action === "mark-sent-manual"/);
  assert.match(followUpRoute, /"mark-sent-manual" \| "skip"/);
  assert.match(ui, /Authority Operations/);
  assert.match(ui, /candidate → qualified → approved → manually sent → verified live/);
  assert.match(ui, /Check live evidence now/);
  assert.match(ui, /never auto-sent/i);
  assert.match(productData, /verifiedAuthority/);
  assert.match(portal, /Placements verified on the live publisher page/);
});
