import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";

const root = path.resolve(import.meta.dirname, "..");
const projection = fs.readFileSync(path.join(root, "lib/canonical-dossier-projection.ts"), "utf8");
const presentation = fs.readFileSync(path.join(root, "lib/dossier-presentation.ts"), "utf8");
const product = fs.readFileSync(path.join(root, "lib/product-data.ts"), "utf8");
const page = fs.readFileSync(path.join(root, "app/dossier/[token]/page.tsx"), "utf8");
const types = fs.readFileSync(path.join(root, "lib/types.ts"), "utf8");

assert.match(projection, /buildCanonicalDossierProjection/);
assert.match(projection, /search\.competitorCandidate/);
assert.match(projection, /canonical-strategy-compiler/);
assert.match(projection, /website\.check\./);
assert.match(projection, /Local", null, "not-measured"/);
assert.match(projection, /Authority", null, "not-measured"/);
assert.match(projection, /filter\(\(row\) => !runId \|\| row\.compilerRunId === runId\)/);

assert.match(presentation, /canonical \? canonical\.findings : data\.findings/);
assert.match(presentation, /canonical \? canonical\.commands : data\.tasks/);
assert.match(presentation, /canonical \? canonical\.competitors : competitorRows/);
assert.match(presentation, /canonical \? canonical\.evidence : \[/);
assert.match(presentation, /compatibility-fallback/);

assert.match(product, /loadCanonicalBusinessEvidenceSnapshot\(business\.id\)/);
assert.match(product, /growthOpportunities\.compilerRunId/);
assert.match(product, /growthActions\.compilerRunId/);
assert.match(product, /canonicalProjection/);
assert.match(product, /canonical: input\.canonical \|\| null/);
assert.match(product, /scores: input\.canonical \? \[\] : \[/);
assert.match(product, /findings: input\.canonical \? \[\] : input\.findings/);
assert.match(product, /commands: input\.canonical \? \[\] : input\.tasks/);

assert.match(page, /canonicalProjection: dossier\.canonicalProjection/);
assert.match(page, /Canonical evidence \+ Strategy Compiler/);
assert.match(page, /Canonical GrowthActions/);
assert.match(page, /Canonical growth opportunities/);
assert.match(types, /state: "canonical" \| "compatibility-fallback"/);

console.log("canonical dossier step2: PASS");
