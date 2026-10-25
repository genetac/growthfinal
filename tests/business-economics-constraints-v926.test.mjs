import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("v9.26 persists owner economics separately while canonical claims remain the evidence authority", async () => {
  const [economics, schema, migration, canonical, productData, route] = await Promise.all([
    read("lib/business-economics.ts"),
    read("db/schema.ts"),
    read("drizzle/0021_business_economics_constraints.sql"),
    read("lib/canonical-evidence.ts"),
    read("lib/product-data.ts"),
    read("app/api/economics/route.ts"),
  ]);

  assert.match(schema, /businessEconomicsProfiles/);
  assert.match(schema, /business_economics_profiles/);
  assert.match(migration, /CREATE TABLE `business_economics_profiles`/);
  assert.match(economics, /provenance: "owner-reported"/);
  assert.match(economics, /provider: "business-owner-input"/);
  assert.match(economics, /Null means the owner explicitly left this input unknown/i);
  assert.match(economics, /economics\.averageTransactionValue/);
  assert.match(economics, /economics\.grossProfitPerSale/);
  assert.match(economics, /economics\.currentWeeklyLeads/);
  assert.match(economics, /economics\.weeklyLeadCapacity/);
  assert.match(economics, /economics\.target\.organicCtr/);
  assert.match(productData, /saveBusinessEconomicsAndConstraints/);
  assert.match(productData, /ownerEconomicsClaims\(profile\)/);
  assert.match(productData, /persistEvidenceClaims/);
  assert.match(route, /ownerFromRequest\(request, "operate"\)/);
  assert.match(canonical, /schemaVersion: 13/);
  assert.match(canonical, /economics,/);
  assert.match(canonical, /constraints,/);
});

test("v9.26 calculates transparent economics scenarios only from explicit dependencies", async () => {
  const engine = await read("lib/constraint-engine.ts");
  assert.match(engine, /grossProfitPerSale × leadToSaleRate/);
  assert.match(engine, /grossProfitPerSale × leadToSaleRate × visitorToLeadRate/);
  assert.match(engine, /unusedWeeklyLeadCapacity × leadToSaleRate × grossProfitPerSale/);
  assert.match(engine, /customerLifetimeValue × \(grossProfitPerSale ÷ averageTransactionValue\)/);
  assert.match(engine, /evidenceClaimIds/);
  assert.match(engine, /inputProvenance/);
  assert.match(engine, /not measured profit/i);
  assert.match(engine, /not observed revenue/i);
  assert.match(engine, /does not predict that those leads will arrive/i);
  assert.doesNotMatch(engine, /industry average/i);
  assert.doesNotMatch(engine, /ai-inference/);
});

test("v9.26 constraint engine does not name unknown stages as bottlenecks", async () => {
  const engine = await read("lib/constraint-engine.ts");
  assert.match(engine, /"demand"[\s\S]*"visibility"[\s\S]*"ctr"[\s\S]*"conversion"[\s\S]*"lead-handling"[\s\S]*"sales"[\s\S]*"capacity"[\s\S]*"retention"/);
  assert.match(engine, /status: "sufficient" \| "partial" \| "unknown"/);
  assert.match(engine, /sufficient\.length >= 3/);
  assert.match(engine, /Unknown\/partial stages cannot become the primary bottleneck/i);
  assert.match(engine, /fewer than 3 scored stages/i);
  assert.match(engine, /Growth OS does not invent a desired ranking position/i);
  assert.match(engine, /No industry conversion benchmark is substituted/i);
  assert.match(engine, /currentWeeklyLeads ÷ weeklyLeadCapacity × 100/);
  assert.match(engine, /Search Console CTR ÷ owner target CTR × 100/);
});

test("v9.26 introduces generic first-party-measured provenance for future CRM/POS economics", async () => {
  const [contracts, runtime, canonical] = await Promise.all([
    read("growth-os-core/packages/contracts/src/index.ts"),
    read("growth-os-core/packages/contracts/runtime.mjs"),
    read("lib/canonical-evidence.ts"),
  ]);
  assert.match(contracts, /\| 'first-party-measured'/);
  assert.match(runtime, /first-party-measured/);
  assert.match(canonical, /"first-party-measured": 0\.96/);
});

test("v9.26 keeps economics and constraint execution in Growth OS, not Scout acquisition", async () => {
  const [background, app, economicsRoute, constraintsRoute] = await Promise.all([
    read("background.js"),
    read("app/growth-os-app.tsx"),
    read("app/api/economics/route.ts"),
    read("app/api/constraints/route.ts"),
  ]);
  assert.doesNotMatch(background, /\/api\/economics|\/api\/constraints|growth-os-economics-constraints/);
  assert.match(app, /Business economics \+ constraint engine · v9\.26/);
  assert.match(app, /Save owner economics \+ calculate/);
  assert.match(app, /Recalculate constraints/);
  assert.match(economicsRoute, /saveBusinessEconomicsAndConstraints/);
  assert.match(constraintsRoute, /refreshBusinessConstraints/);
});
