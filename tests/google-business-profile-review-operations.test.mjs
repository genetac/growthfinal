import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("syncs only real GBP reviews into a temporary evidence cache", async () => {
  const [providers, productData, schema, bootstrap, route, ui] =
    await Promise.all([
      read("lib/providers.ts"),
      read("lib/product-data.ts"),
      read("db/schema.ts"),
      Promise.all([read("db/runtime-schema.ts"),read("db/runtime-schema-upgrades.ts")]).then(parts=>parts.join("\n")),
      read("app/api/local-profile/reviews/route.ts"),
      read("app/growth-os-app.tsx"),
    ]);

  assert.match(
    providers,
    /https:\/\/mybusiness\.googleapis\.com\/v4\/\$\{locationName\}\/reviews\?\$\{params\}/,
  );
  assert.match(providers, /pageSize: "50"/);
  assert.match(providers, /orderBy: "updateTime desc"/);
  assert.match(providers, /const maximumPages = 5/);
  assert.match(providers, /truncated: Boolean\(pageToken\)/);
  assert.match(schema, /business_profile_reviews/);
  assert.match(schema, /expiresAt: text\("expires_at"\)\.notNull\(\)/);
  assert.match(bootstrap, /business_profile_review_expiry_idx/);
  assert.match(productData, /profileReviewRetentionMs = 30 \* 86_400_000/);
  assert.match(productData, /lt\(businessProfileReviews\.expiresAt, observedAt\)/);
  assert.match(route, /operation\?: "sync" \| "prepare"/);
  assert.match(ui, /Sync real reviews/);
  assert.match(ui, /Review samples are never generated/);
});

test("requires prepare, approval and a separate per-review publish action", async () => {
  const [providers, productData, route, ui] = await Promise.all([
    read("lib/providers.ts"),
    read("lib/product-data.ts"),
    read("app/api/local-profile/reviews/route.ts"),
    read("app/growth-os-app.tsx"),
  ]);

  assert.match(
    providers,
    /https:\/\/mybusiness\.googleapis\.com\/v4\/\$\{reviewName\}\/reply/,
  );
  assert.match(providers, /method: "PUT"/);
  assert.match(providers, /JSON\.stringify\(\{ comment: exactComment \}\)/);
  assert.match(providers, /1–4096 UTF-8 bytes/);

  const prepareStart = productData.indexOf(
    "export async function prepareGoogleBusinessProfileReviewReply",
  );
  const actionStart = productData.indexOf(
    "export async function runGoogleBusinessProfileReviewReplyAction",
  );
  const prepare = productData.slice(prepareStart, actionStart);
  const action = productData.slice(
    actionStart,
    productData.indexOf("function validatedPublisherUrl", actionStart),
  );
  assert.ok(prepareStart > 0 && actionStart > prepareStart);
  assert.doesNotMatch(prepare, /publishGoogleBusinessProfileReviewReply\(/);
  assert.match(prepare, /draftStatus: "awaiting_approval"/);
  assert.match(prepare, /draftPayloadHash: payloadHash/);
  assert.match(prepare, /sourceReviewHash/);
  assert.match(action, /Approve this exact review reply before publishing it/);
  assert.match(action, /currentPayloadHash !== review\.draftPayloadHash/);
  assert.match(action, /currentSourceHash !== review\.sourceReviewHash/);
  assert.match(
    action,
    /publishGoogleBusinessProfileReviewReply\(\s*review\.providerReviewName,\s*comment/,
  );
  assert.match(action, /draftStatus: "published"/);

  assert.match(route, /export async function PATCH/);
  assert.match(route, /"approve" \| "reject" \| "publish"/);
  assert.match(ui, /Prepare exact reply for approval/);
  assert.match(ui, /Approve this reply/);
  assert.match(ui, /Publish approved reply to Google/);
  assert.doesNotMatch(ui, /Reply all reviews/);
});

test("surfaces Google authorization and retention boundaries", async () => {
  const [providers, ui] = await Promise.all([
    read("lib/providers.ts"),
    read("app/growth-os-app.tsx"),
  ]);
  assert.match(providers, /you own or are authorized to manage/);
  assert.match(ui, /Use only for a Business Profile you own or are authorized/);
  assert.match(ui, /retained for no more than 30 days/);
  assert.match(ui, /Each customer must use their own approved Google API project/);
  assert.match(ui, /Preparing resets any earlier approval and does not call/);
});
