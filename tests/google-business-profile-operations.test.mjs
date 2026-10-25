import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("prepares, approves and explicitly publishes an exact GBP payload", async () => {
  const [providers, productData, route, ui, types, envExample] =
    await Promise.all([
      read("lib/providers.ts"),
      read("lib/product-data.ts"),
      read("app/api/local-profile/posts/route.ts"),
      read("app/growth-os-app.tsx"),
      read("lib/types.ts"),
      read(".env.example"),
    ]);

  assert.match(
    providers,
    /https:\/\/mybusiness\.googleapis\.com\/v4\/\$\{locationName\}\/localPosts/,
  );
  assert.match(providers, /GOOGLE_BUSINESS_PROFILE_ACCESS_TOKEN/);
  assert.match(providers, /GOOGLE_BUSINESS_PROFILE_LOCATION_NAME/);
  assert.match(envExample, /accounts\/123\/locations\/456/);
  assert.match(types, /"google-business-profile"/);
  assert.match(types, /\| "published"/);

  const prepareStart = productData.indexOf(
    "export async function prepareGoogleBusinessProfilePost",
  );
  const actionStart = productData.indexOf(
    "export async function runGoogleBusinessProfilePostAction",
  );
  const prepare = productData.slice(prepareStart, actionStart);
  const action = productData.slice(
    actionStart,
    productData.indexOf("function validatedPublisherUrl", actionStart),
  );
  assert.ok(prepareStart > 0 && actionStart > prepareStart);
  assert.doesNotMatch(prepare, /publishGoogleBusinessProfilePost\(/);
  assert.match(prepare, /status: "awaiting_approval"/);
  assert.match(prepare, /payloadHash/);
  assert.match(prepare, /sourceBriefHash/);
  assert.match(action, /Approve this exact profile post before publishing it/);
  assert.match(
    action,
    /publishGoogleBusinessProfilePost\(\s*payload,\s*credential/,
  );
  assert.match(action, /status: "published"/);

  assert.match(route, /export async function POST/);
  assert.match(route, /export async function PATCH/);
  assert.match(route, /"approve" \| "reject" \| "publish"/);
  assert.match(ui, /Prepare profile post for approval/);
  assert.match(ui, /Approve exact payload/);
  assert.match(ui, /Publish approved payload to Google/);
  assert.match(ui, /No generation-to-publish shortcut/);
});
