import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("presents services first and preserves the protected unified workspace", async () => {
  const [landing, appPage, auth, billing] = await Promise.all([
    read("app/page.tsx"),
    read("app/app/page.tsx"),
    read("app/chatgpt-auth.ts"),
    read("lib/billing.ts"),
  ]);
  assert.match(landing, /redirect\('\/welcome'\)/);
  const welcome=await read('app/welcome/page.tsx');assert.match(welcome,/WelcomeExperience/);
  const services = await read('app/services/service-experience.tsx');
  assert.match(services, /href="\/app\?view=scan"/);
  assert.match(services, /href="\/admin"/);
  assert.doesNotMatch(landing, /dangerouslySetInnerHTML/);
  assert.match(appPage,/redirect\('\/admin'/);
  const admin=await read('app/admin/page.tsx');assert.match(admin,/GROWTH_OS_REQUIRE_AUTH/);
  assert.match(admin, /chatGPTSignInPath\('\/admin'\)/);
  assert.match(auth, /oai-authenticated-user-email/);
  assert.match(billing, /success_url: `\$\{origin\}\/app\?billing=success`/);
});

test("persists agency membership, invitation and business-scope authorization", async () => {
  const [schema, bootstrap, access, team, teamRoute, types] = await Promise.all([
    read("db/schema.ts"),
    Promise.all([read("db/runtime-schema.ts"),read("db/runtime-schema-upgrades.ts")]).then(parts=>parts.join("\n")),
    read("lib/access.ts"),
    read("lib/team.ts"),
    read("app/api/team/route.ts"),
    read("lib/types.ts"),
  ]);
  assert.match(schema, /workspaceMembers = sqliteTable/);
  assert.match(schema, /workspaceInvitations = sqliteTable/);
  assert.match(bootstrap, /CREATE TABLE IF NOT EXISTS workspace_members/);
  assert.match(types, /"owner" \| "admin" \| "member" \| "viewer"/);
  assert.match(access, /outside your assigned access scope/);
  assert.match(access, /scopeWorkspaceSnapshot/);
  assert.match(team, /createWorkspaceInvitation/);
  assert.match(team, /acceptWorkspaceInvitation/);
  assert.match(team, /teamSeatLimits/);
  assert.match(teamRoute, /export async function DELETE/);
});

test("supports a separately licensed Scout checkout while keeping the same OS handoff", async () => {
  const [billing, licenseRoute, extensionPage, background, panel, launcher] =
    await Promise.all([
      read("lib/billing.ts"),
      read("app/api/extension/license/route.ts"),
      read("app/extension/page.tsx"),
      read("background.js"),
      read("sidepanel.js"),
      read("scripts/start-local.mjs"),
    ]);
  assert.match(billing, /STRIPE_PRICE_SCOUT/);
  assert.match(billing, /growth-os-scout/);
  assert.match(licenseRoute, /productLicenses/);
  assert.match(extensionPage, /Standalone Chrome product/);
  assert.match(background, /`\$\{url\.origin\}\/app`/);
  assert.match(panel, /127\.0\.0\.1:4173\/app/);
  assert.match(launcher, /\$\{port\}\/app\?view=scan/);
});

test("keeps approval and billing privileges server-side", async () => {
  const [access, checkout, release, delivery, content] = await Promise.all([
    read("lib/access.ts"),
    read("app/api/billing/checkout/route.ts"),
    read("app/api/site/releases/route.ts"),
    read("app/api/delivery/actions/route.ts"),
    read("app/api/content/revisions/route.ts"),
  ]);
  assert.match(access, /permission === "billing"/);
  assert.match(access, /role === "owner" \|\| role === "admin"/);
  assert.match(checkout, /ownerFromRequest\(request, "billing"\)/);
  assert.match(release, /ownerFromRequest\(request, "approve"\)/);
  assert.match(delivery, /ownerFromRequest\(request, "approve"\)/);
  assert.match(content, /ownerFromRequest\(request, "approve"\)/);
});
