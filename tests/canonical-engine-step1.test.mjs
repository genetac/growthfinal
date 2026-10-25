import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const root = process.cwd();
const mobile = fs.readFileSync(path.join(root, "lib/mobile-operator.ts"), "utf8");
const engine = fs.readFileSync(path.join(root, "lib/canonical-business-engine.ts"), "utf8");
const selectionSource = fs.readFileSync(path.join(root, "lib/canonical-evidence-selection.ts"), "utf8");

assert.match(mobile, /loadCanonicalBusinessEvidenceSnapshot/);
assert.doesNotMatch(mobile, /from\(evidenceClaims\)[\s\S]{0,220}limit\(50\)/, "mobile canonical evidence must not be truncated to the latest 50 rows");
assert.match(mobile, /canonicalEvidence:\s*\{/);
assert.match(engine, /canonicalEvidenceForBusiness/);
assert.match(engine, /selectedCanonicalClaimIds/);
assert.match(engine, /payloadHash/);

const transpiled = ts.transpileModule(selectionSource, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const tmp = path.join(os.tmpdir(), `canonical-evidence-selection-${process.pid}.mjs`);
fs.writeFileSync(tmp, transpiled);
const mod = await import(`${pathToFileURL(tmp).href}?v=${Date.now()}`);

const resolved = {};
for (let i = 0; i < 75; i += 1) resolved[`field.${i}|{}`] = { claimId: `claim_${i}`, competingClaimIds: [] };
resolved["identity.phone|{}"] = { claimId: "claim_old_but_canonical", competingClaimIds: ["claim_conflict"] };
const ids = mod.selectedCanonicalClaimIds(resolved);
assert.equal(ids.length, 77, "selection must retain all resolved winners plus strong competing claims, even beyond 50 rows");
assert.ok(ids.includes("claim_old_but_canonical"));
assert.ok(ids.includes("claim_conflict"));
console.log("canonical-engine-step1: PASS");
