import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("stores exactly one encrypted main AI route per workspace", async () => {
  const [schema, bootstrap, vault, engine, route, types] = await Promise.all([
    read("db/schema.ts"),
    Promise.all([read("db/runtime-schema.ts"),read("db/runtime-schema-upgrades.ts")]).then(parts=>parts.join("\n")),
    read("lib/credential-vault.ts"),
    read("lib/ai-provider-connections.ts"),
    read("app/api/connections/ai/route.ts"),
    read("lib/types.ts"),
  ]);

  for (const source of [schema, bootstrap]) {
    assert.match(source, /ai_provider_connections/);
    assert.match(source, /secret_encrypted/);
    assert.match(source, /credential_fingerprint/);
  }
  assert.match(schema, /uniqueIndex\("ai_provider_connection_workspace_idx"\)/);
  assert.match(vault, /AES-GCM/);
  assert.match(vault, /SHA-256/);
  assert.match(vault, /slice\(0, 24\)/);
  assert.match(engine, /encryptCredential\(suppliedCredential\)/);
  assert.match(engine, /decryptCredential\(row\.secretEncrypted\)/);
  assert.match(route, /ownerFromRequest\(request, "approve"\)/);
  assert.match(route, /export async function PUT/);
  assert.match(route, /export async function POST/);
  assert.match(route, /export async function DELETE/);
  assert.doesNotMatch(types, /secretEncrypted/);
});

test("uses the task router for plans/content while retaining the compatibility route for provider-specific Search Evidence", async () => {
  const [campaignRoute, campaign, content, productData, site, searchRoute, search] =
    await Promise.all([
      read("app/api/campaign/90-day/route.ts"),
      read("lib/openai-campaign.ts"),
      read("lib/content-production.ts"),
      read("lib/product-data.ts"),
      read("lib/site-studio.ts"),
      read("app/api/search-evidence/route.ts"),
      read("lib/search-evidence.ts"),
    ]);

  assert.match(campaignRoute, /runAITaskText/);
  assert.match(campaignRoute, /taskClass: "reasoning"/);
  assert.match(campaignRoute, /generateNinetyDayCampaignWithAI/);
  assert.match(campaign, /generate: \(system: string, prompt: string, maxTokens: number\)/);
  assert.match(content, /generatePrimaryAIProductionDraft/);
  assert.match(productData, /taskClass: "copywriting"/);
  assert.match(productData, /taskClass: "reasoning"/);
  assert.match(site, /generator = "primary-ai"/);
  assert.match(searchRoute, /resolvePrimaryAIConnection/);
  assert.match(search, /primaryConnection\.providerId/);
  assert.match(search, /Operator-captured Google evidence/);
});

test("shows one connection channel in Growth OS and Scout without exposing raw keys", async () => {
  const [app, snapshot, panel, background, dossier] = await Promise.all([
    read("app/growth-os-app.tsx"),
    read("lib/product-data.ts"),
    read("sidepanel.html"),
    read("background.js"),
    read("dossier.js"),
  ]);

  assert.match(app, /Compatibility main AI connection/);
  assert.match(app, /Open AI Task Router/);
  assert.match(app, /Save main connection/);
  assert.match(app, /Test saved connection/);
  assert.match(app, /Raw keys never appear in dossiers or exports/);
  assert.match(snapshot, /aiProviderConnection:/);
  assert.doesNotMatch(snapshot, /secretEncrypted:/);
  assert.match(panel, /Main AI connection/);
  assert.match(panel, /other engines use only Google evidence you explicitly record/);
  assert.match(background, /fallbackEnabled:\s*false/);
  assert.match(background, /searchEvidenceObservationsV10100/);
  assert.match(dossier, /Record visible Google AI answer/);
  assert.match(dossier, /No second hidden AI connection/);
});
