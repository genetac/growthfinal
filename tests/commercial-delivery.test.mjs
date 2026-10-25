import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("uses one durable usage ledger for plan enforcement and display", async () => {
  const [schema, bootstrap, entitlements, productData, ui] = await Promise.all([
    read("db/schema.ts"),
    Promise.all([read("db/runtime-schema.ts"),read("db/runtime-schema-upgrades.ts")]).then(parts=>parts.join("\n")),
    read("lib/entitlements.ts"),
    read("lib/product-data.ts"),
    read("app/growth-os-app.tsx"),
  ]);

  for (const source of [schema, bootstrap]) {
    assert.match(source, /usage_events/);
    assert.match(source, /usage_reference_meter_idx/);
    assert.match(source, /delivery_jobs/);
    assert.match(source, /outreach_drafts/);
  }
  assert.match(entitlements, /monthlyPriceEur: 39/);
  assert.match(entitlements, /monthlyPriceEur: 149/);
  assert.match(entitlements, /monthlyPriceEur: 499/);
  assert.match(entitlements, /@growth-os\.local/);
  assert.match(entitlements, /GROWTH_OS_PERSONAL_MODE/);
  assert.match(productData, /assertWorkspaceEntitlement/);
  assert.match(productData, /onConflictDoNothing/);
  assert.match(ui, /Usage and billing use the same durable ledger/);
  assert.match(ui, /Local personal · unlimited/);
});

test("supports three Stripe plans and preserves the selected entitlement", async () => {
  const [billing, checkout, envExample] = await Promise.all([
    read("lib/billing.ts"),
    read("app/api/billing/checkout/route.ts"),
    read(".env.example"),
  ]);

  for (const variable of [
    "STRIPE_PRICE_STARTER",
    "STRIPE_PRICE_PRO",
    "STRIPE_PRICE_AGENCY",
  ]) {
    assert.match(billing, new RegExp(variable));
    assert.match(envExample, new RegExp(`${variable}=`));
  }
  assert.match(billing, /metadata\]\[plan/);
  assert.match(billing, /object\.metadata\?\.plan/);
  assert.match(checkout, /isCheckoutPlan/);
});

test("publishes only approved private WordPress drafts", async () => {
  const [providers, productData, actionRoute, ui] = await Promise.all([
    read("lib/providers.ts"),
    read("lib/product-data.ts"),
    read("app/api/delivery/actions/route.ts"),
    read("app/growth-os-app.tsx"),
  ]);

  const publisher = providers.slice(providers.indexOf("publishWordPressDraft"));
  assert.match(publisher, /status: "draft"/);
  assert.doesNotMatch(publisher, /status: "publish"/);
  assert.match(productData, /Approve this exact WordPress draft/);
  assert.match(productData, /status: "draft_published"/);
  assert.match(actionRoute, /"approve" \| "reject" \| "publish-draft"/);
  assert.match(ui, /Public publishing remains inside the/);
});

test("keeps outreach manual and never claims a placement", async () => {
  const [productData, actionRoute, ui] = await Promise.all([
    read("lib/product-data.ts"),
    read("app/api/outreach/actions/route.ts"),
    read("app/growth-os-app.tsx"),
  ]);

  const outreachStart = productData.indexOf("export async function createOutreachDraft");
  const outreachEnd = productData.indexOf("export async function getWorkspaceSnapshot");
  const outreach = productData.slice(outreachStart, outreachEnd);
  assert.ok(outreachStart > 0 && outreachEnd > outreachStart);
  assert.doesNotMatch(outreach, /fetch\(/);
  assert.match(outreach, /placementState: "not-claimed"/);
  assert.match(outreach, /status: "sent_manual"/);
  assert.match(actionRoute, /mark-sent-manual/);
  assert.match(ui, /Mark sent manually/);
  assert.match(ui, /no placement claimed/i);
});
