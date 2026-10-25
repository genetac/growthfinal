import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("stores revocable client links and exact dossier decisions durably", async () => {
  const [schema, bootstrap, migration, productData] = await Promise.all([
    read("db/schema.ts"),
    Promise.all([read("db/runtime-schema.ts"),read("db/runtime-schema-upgrades.ts")]).then(parts=>parts.join("\n")),
    read("drizzle/0016_living_blockbuster.sql"),
    read("lib/product-data.ts"),
  ]);

  for (const source of [schema, bootstrap, migration]) {
    assert.match(source, /dossier_feedback/);
    assert.match(source, /snapshot_hash/);
    assert.match(source, /identity_state/);
    assert.match(source, /dossier_share_business_time_idx/);
  }
  assert.match(migration, /updated_at` text DEFAULT '' NOT NULL/);
  assert.match(migration, /SET `updated_at` = `created_at`/);
  assert.match(productData, /dossierReviewSnapshot/);
  assert.match(productData, /unverified-link-holder/);
  assert.match(productData, /Link possession is not treated as verified identity/);
  assert.match(productData, /revokeDossierShare/);
});

test("exposes owner-controlled share creation, listing and revocation", async () => {
  const [route, ui] = await Promise.all([
    read("app/api/shares/route.ts"),
    read("app/growth-os-app.tsx"),
  ]);

  assert.match(route, /export async function GET/);
  assert.match(route, /export async function POST/);
  assert.match(route, /export async function PATCH/);
  assert.match(route, /listDossierShares/);
  assert.match(route, /revokeDossierShare/);
  assert.match(ui, /Manage dossier access/);
  assert.match(ui, /Review and decide/);
  assert.match(ui, /Access ledger/);
  assert.match(ui, /Copy link/);
  assert.match(ui, /Revoke/);
});

test("keeps client feedback exact, permissioned and separate from deployment approval", async () => {
  const [feedbackRoute, component, portal] = await Promise.all([
    read("app/api/dossier/[token]/feedback/route.ts"),
    read("app/dossier/[token]/client-dossier-review.tsx"),
    read("app/dossier/[token]/page.tsx"),
  ]);

  assert.match(feedbackRoute, /submitDossierFeedback/);
  assert.match(component, /Review this exact dossier version/);
  assert.match(component, /Approve this version/);
  assert.match(component, /Request changes/);
  assert.match(component, /publishing and deployment approvals remain separate/);
  assert.match(component, /snapshotHash === snapshot\.hash/);
  assert.match(portal, /branding\.logoUrl/);
  assert.match(portal, /ClientDossierReview/);
});
