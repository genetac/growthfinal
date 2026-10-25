import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("stores per-business Google OAuth credentials encrypted and exposes summaries only", async () => {
  const [connections, schema, bootstrap, types, productData] = await Promise.all([
    read("lib/google-business-profile-connections.ts"),
    read("db/schema.ts"),
    Promise.all([read("db/runtime-schema.ts"),read("db/runtime-schema-upgrades.ts")]).then(parts=>parts.join("\n")),
    read("lib/types.ts"),
    read("lib/product-data.ts"),
  ]);

  for (const source of [schema, bootstrap]) {
    assert.match(source, /provider_connections/);
    assert.match(source, /provider_oauth_states/);
    assert.match(source, /provider_connection_business_provider_idx/);
    assert.match(source, /provider_oauth_state_hash_idx/);
  }
  assert.match(connections, /AES-GCM/);
  assert.match(connections, /crypto\.getRandomValues\(new Uint8Array\(12\)\)/);
  assert.match(connections, /GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY/);
  assert.match(connections, /stateHash: await sha256\(state\)/);
  assert.match(connections, /isNull\(providerOauthStates\.consumedAt\)/);
  assert.match(connections, /\.set\(\{ consumedAt: now\(\) \}\)/);
  assert.match(types, /ProviderConnectionSummary/);
  assert.match(types, /hasRefreshToken: boolean/);
  assert.doesNotMatch(types, /ProviderConnectionSummary[\s\S]{0,900}accessTokenEncrypted/);
  assert.match(productData, /providerConnectionSummaries\(workspace\.id\)/);
});

test("uses the official offline OAuth and account-location discovery flow", async () => {
  const [connections, startRoute, callbackRoute, locationsRoute, envExample] =
    await Promise.all([
      read("lib/google-business-profile-connections.ts"),
      read("app/api/connections/google-business-profile/start/route.ts"),
      read("app/api/connections/google-business-profile/callback/route.ts"),
      read("app/api/connections/google-business-profile/locations/route.ts"),
      read(".env.example"),
    ]);

  assert.match(connections, /https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth/);
  assert.match(connections, /https:\/\/oauth2\.googleapis\.com\/token/);
  assert.match(connections, /https:\/\/www\.googleapis\.com\/auth\/business\.manage/);
  assert.match(connections, /access_type: "offline"/);
  assert.match(connections, /include_granted_scopes: "true"/);
  assert.match(connections, /prompt: "consent"/);
  assert.match(connections, /grant_type: "refresh_token"/);
  assert.match(connections, /mybusinessaccountmanagement\.googleapis\.com\/v1\/accounts/);
  assert.match(connections, /mybusinessbusinessinformation\.googleapis\.com\/v1/);
  assert.match(connections, /readMask:/);
  assert.match(connections, /Choose a location returned by the authorized Google account/);
  assert.match(startRoute, /googleBusinessProfileCallbackUri/);
  assert.match(callbackRoute, /finishGoogleBusinessProfileConnection/);
  assert.match(locationsRoute, /export async function GET/);
  assert.match(locationsRoute, /export async function POST/);
  assert.match(locationsRoute, /export async function DELETE/);
  assert.match(envExample, /GOOGLE_OAUTH_CLIENT_ID=/);
  assert.match(envExample, /GOOGLE_OAUTH_CLIENT_SECRET=/);
  assert.match(envExample, /GROWTH_OS_PUBLIC_ORIGIN=/);
});

test("routes profile reads and explicit publishes through the selected business credential", async () => {
  const [providers, productData, ui] = await Promise.all([
    read("lib/providers.ts"),
    read("lib/product-data.ts"),
    read("app/growth-os-app.tsx"),
  ]);

  assert.match(providers, /GoogleBusinessProfileCredential/);
  assert.match(productData, /resolveGoogleBusinessProfileCredential/);
  assert.match(productData, /syncGoogleBusinessProfileReviews\(credential\)/);
  assert.match(
    productData,
    /publishGoogleBusinessProfilePost\(\s*payload,\s*credential/,
  );
  assert.match(
    productData,
    /publishGoogleBusinessProfileReviewReply\([\s\S]*?\)\.credential/,
  );
  assert.match(ui, /Connect Google/);
  assert.match(ui, /Load locations/);
  assert.match(ui, /Use this location/);
  assert.match(ui, /Disconnect/);
  assert.match(ui, /Growth OS never chooses a profile automatically/);
  assert.doesNotMatch(ui, /GOOGLE_OAUTH_CLIENT_SECRET/);
  assert.doesNotMatch(ui, /accessTokenEncrypted/);
});
