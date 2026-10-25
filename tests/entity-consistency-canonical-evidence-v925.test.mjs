import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("v9.25 replaces authoritative GEO scoring with deterministic evidence-linked entity comparisons", async () => {
  const [engine, canonical, productData, route, app] = await Promise.all([
    read("lib/entity-consistency-evidence.ts"),
    read("lib/canonical-evidence.ts"),
    read("lib/product-data.ts"),
    read("app/api/entity-evidence/route.ts"),
    read("app/growth-os-app.tsx"),
  ]);

  assert.match(engine, /"MATCH" \| "MISMATCH" \| "MISSING" \| "UNKNOWN"/);
  assert.match(engine, /entity\.consistency\.\$\{item\.id\}/);
  assert.match(engine, /evidenceIds: item\.evidenceClaimIds/);
  assert.match(engine, /No GEO ranking, AI citation, answer-engine visibility, traffic or causal impact is inferred/i);
  assert.doesNotMatch(engine, /GEO score/i);
  assert.doesNotMatch(engine, /ai-inference/);
  assert.match(engine, /Google Maps name/);
  assert.match(engine, /Website explicit site name/);
  assert.match(engine, /JSON-LD business name/);
  assert.match(engine, /Google-search website suggestion is not upgraded to a confirmed Maps website/i);
  assert.match(engine, /status is UNKNOWN rather than a guessed mismatch/i);

  assert.match(canonical, /schemaVersion: 13/);
  assert.match(canonical, /entity\.consistency\.run/);
  assert.match(canonical, /entityComparisons/);
  assert.match(canonical, /entity,/);

  assert.match(productData, /syncEntityConsistencyEvidence/);
  assert.match(productData, /collectSurgicalWebsiteEvidence\(business\.website\)/);
  assert.match(productData, /buildEntityConsistencyForBusiness/);
  assert.match(productData, /entityConsistencyClaims\(bundle\)/);
  assert.match(route, /ownerFromRequest\(request, "operate"\)/);
  assert.match(app, /Deterministic entity consistency · v9\.25/);
  assert.match(app, /MATCH \/ MISMATCH \/ MISSING \/ UNKNOWN/);
});

test("v9.25 enriches the existing website observer instead of creating a second website crawler", async () => {
  const [providers, types, website] = await Promise.all([
    read("lib/providers.ts"),
    read("lib/types.ts"),
    read("lib/website-evidence.ts"),
  ]);
  assert.match(types, /WebsiteStructuredEntityEvidence/);
  assert.match(types, /visibleAddresses: string\[\]/);
  assert.match(types, /visibleOpeningHours: string\[\]/);
  assert.match(types, /socialProfileLinks: string\[\]/);
  assert.match(types, /structuredEntities: WebsiteStructuredEntityEvidence\[\]/);

  assert.match(providers, /structuredEntitiesFromHtml/);
  assert.match(providers, /JSON\.parse\(raw\)/);
  assert.match(providers, /Invalid JSON-LD remains absent rather than being guessed/i);
  assert.match(providers, /visibleAddressBlocks/);
  assert.match(providers, /visibleHoursBlocks/);
  assert.match(providers, /socialProfileLinksFromHtml/);
  assert.match(website, /website\.schema\.entity/);
  assert.match(website, /website\.entity\.siteName/);
  assert.match(website, /website\.entity\.address/);
  assert.match(website, /website\.entity\.openingHours/);
  assert.match(website, /website\.entity\.socialProfile/);
});

test("v9.25 preserves source boundaries and conservative normalizers", async () => {
  const engine = await read("lib/entity-consistency-evidence.ts");
  assert.match(engine, /provider: "google-maps"/);
  assert.match(engine, /websiteScanId/);
  assert.match(engine, /numeric address tokens must agree/i);
  assert.match(engine, />= 0\.85|>=0\.85/);
  assert.match(engine, /Lithuanian 8\/6-prefixed local forms normalize to \+370/i);
  assert.match(engine, /every observed website social profile is represented in sameAs/i);
  assert.match(engine, /A generic Organization alone is not relabeled as a LocalBusiness subtype/i);
});
