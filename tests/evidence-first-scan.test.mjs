import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

const [providers, types, bootstrap, productData, dossier, app, client, pdf, registryRoute] = await Promise.all([
  read("lib/providers.ts"),
  read("lib/types.ts"),
  Promise.all([read("db/runtime-schema.ts"),read("db/runtime-schema-upgrades.ts")]).then(parts=>parts.join("\n")),
  read("lib/product-data.ts"),
  read("lib/dossier-presentation.ts"),
  read("app/dossier/dossier-view.tsx"),
  read("app/dossier/[token]/page.tsx"),
  read("lib/dossier-pdf.mjs"),
  read("app/api/registry/evidence/route.ts"),
]);

assert.match(providers, /slice\(0, 4\)/, "the home page may add at most four secondary pages");
assert.match(providers, /pageRecords\.length >= 5/, "the public website scan must stop at five pages");
assert.match(providers, /robotsAllows/, "public multi-page collection must apply robots rules");
assert.match(providers, /Public general business email/, "observed general business emails must be classified");
assert.match(providers, /ownership not inferred/, "non-generic public emails must retain unknown ownership");
assert.match(providers, /REKVIZITAI_API_URL/);
assert.match(providers, /REKVIZITAI_API_KEY/);
assert.match(providers, /licensed-connector-required/);
assert.match(types, /schemaVersion: "2\.0"/);
assert.match(types, /implementationPacks/);
assert.match(bootstrap, /evidence_hash/);
assert.match(productData, /confirmLithuanianRegistryEvidence/);
assert.match(dossier, /Technical \+ platform/);
assert.match(dossier, /Entity \+ local trust/);
assert.match(dossier, /Content \+ authority/);
assert.match(app, /Export dossier/);
assert.match(app, /download="growth-os-unified-dossier.json"/);
assert.match(registryRoute, /ownerFromRequest/);
assert.match(client, /What matters now—in plain language/);
assert.match(client, /Download PDF/);
assert.match(pdf, /Preflight and evidence/);
assert.match(registryRoute, /confirmLithuanianRegistryEvidence/);

console.log("Evidence-first scan, registry, dossier, and validation checks passed.");
