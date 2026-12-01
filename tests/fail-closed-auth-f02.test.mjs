import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as boundary from "../lib/request-boundary.ts";
import * as localSession from "../lib/local-session.ts";

// F-02 route-level regression: fail-closed authentication and authorization.
// Loads the REAL lib/runtime.ts and lib/access.ts (plus real route handlers)
// against a stubbed database, then proves:
//  - a forged identity header can never establish a workspace owner,
//  - strict mode (GROWTH_OS_REQUIRE_AUTH=true) fails closed without a verified
//    identity even when identity headers are present,
//  - verified identities resolve to their actual workspace membership/role,
//  - cross-workspace reads and writes are rejected without disclosure, and
//  - legitimately public endpoints stay public.

const WORKER_UA = { navigator: { userAgent: "Cloudflare-Workers" } };

function makeContext(globals = {}) {
  // One shared context per world: every module of a scenario must live in the
  // same vm realm so thrown Errors are `instanceof Error` inside route catch
  // blocks, exactly as in the real single-realm worker runtime.
  return vm.createContext({ Request, Response, Headers, URL, URLSearchParams, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, AbortSignal, atob, crypto: webcrypto, console, ...globals });
}

function loadTsInto(context, path, imports, lazy = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const wrapper = vm.runInContext(`(function (exports, require, moduleExports, __filename, __dirname) {\n${compiled}\n})`, context, { filename: path });
  const exports = {};
  const moduleExports = { exports };
  const require = (name) => {
    if (Object.hasOwn(lazy, name)) return lazy[name]();
    assert.ok(Object.hasOwn(imports, name), `Unexpected import ${name}`);
    return imports[name];
  };
  wrapper(exports, require, moduleExports, path, path);
  return moduleExports.exports;
}

const column = (name) => ({ name });
const matches = (where, row) => {
  if (!where) return true;
  const parts = Array.isArray(where) ? where : [where];
  return parts.every((part) => (part && part.col && part.col.name ? row[part.col.name] === part.val : true));
};

function makeWorld({
  requireAuth = "false",
  teamDomain = "",
  aud = "",
  onWorkers = false,
  localOwnerEmail = "",
  local = false,
  deploymentMode = '',
  bridgeEmail = '',
  bridgeWorkspaceEmail = '',
  workspaces = [],
  members = [],
  licenses = [],
} = {}) {
  const env = {
    GROWTH_OS_REQUIRE_AUTH: requireAuth,
    GROWTH_OS_LOCAL: local ? "true" : "false",
    GROWTH_OS_DEPLOYMENT_MODE: deploymentMode,
    GROWTH_OS_SITES_OWNER_EMAIL: bridgeEmail,
    GROWTH_OS_SITES_OWNER_WORKSPACE_EMAIL: bridgeWorkspaceEmail,
    GROWTH_OS_CLOUDFLARE_ACCESS_TEAM_DOMAIN: teamDomain,
    GROWTH_OS_CLOUDFLARE_ACCESS_AUD: aud,
    ...(localOwnerEmail ? { GROWTH_OS_LOCAL_OWNER_EMAIL: localOwnerEmail } : {}),
  };
  const context = makeContext(onWorkers ? WORKER_UA : {});
  let access;
  const runtime = loadTsInto(context, "../lib/runtime.ts", { "cloudflare:workers": { env }, "./request-boundary.ts": boundary }, { "./access": () => access });
  const schema = {
    workspaces: { ownerEmail: column("ownerEmail"), id: column("id") },
    workspaceMembers: { workspaceId: column("workspaceId"), email: column("email"), status: column("status") },
    productLicenses: { email: column("email"), product: column("product"), status: column("status") },
  };
  const db = {
    query: {
      workspaces: { findFirst: async ({ where }) => workspaces.find((row) => matches(where, row)) || null },
      workspaceMembers: { findFirst: async ({ where }) => members.find((row) => matches(where, row)) || null },
      productLicenses: { findFirst: async ({ where }) => licenses.find((row) => matches(where, row)) || null },
    },
  };
  const accessModule = loadTsInto(context, "../lib/access.ts", {
    "drizzle-orm": { and: (...parts) => parts, eq: (col, val) => ({ col, val }), desc: (col) => ({ desc: col }) },
    "@/db": { getDb: () => db },
    "@/db/bootstrap": { ensureRuntimeSchema: async () => {} },
    "@/db/schema": schema,
    "./runtime": runtime,
  });
  access = accessModule;
  const snapshotCalls = [];
  const brandingCalls = [];
  const createCalls = [];
  const workspaceRoute = loadTsInto(context, "../app/api/workspace/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/product-data": {
      getWorkspaceSnapshot: async (owner, request) => {
        snapshotCalls.push({ owner, request });
        return { ownerEmail: owner, businesses: [], marker: "snapshot" };
      },
      updateWorkspaceBranding: async (...args) => {
        brandingCalls.push(args);
        return {};
      },
    },
    "@/lib/runtime": runtime,
  });
  const businessesRoute = loadTsInto(context, "../app/api/businesses/route.ts", {
    "next/server": { NextResponse: Response },
    "@/lib/product-data": {
      createBusiness: async (...args) => {
        createCalls.push({ owner: args[0], actor: args[1], input: args[2] });
        return "biz_new";
      },
      getWorkspaceSnapshot: async (owner) => ({ ownerEmail: owner, businesses: [], marker: "snapshot" }),
    },
    "@/lib/runtime": runtime,
  });
  const licenseRoute = loadTsInto(context, "../app/api/extension/license/route.ts", {
    "next/server": { NextResponse: Response },
    "drizzle-orm": { and: (...parts) => parts, eq: (col, val) => ({ col, val }), desc: (col) => ({ desc: col }) },
    "@/db": { getDb: () => db },
    "@/db/bootstrap": { ensureRuntimeSchema: async () => {} },
    "@/db/schema": schema,
    "@/lib/runtime": runtime,
  });
  return { runtime, access, workspaceRoute, businessesRoute, licenseRoute, snapshotCalls, brandingCalls, createCalls };
}

const jsonHeaders = { "content-type": "application/json" };

test("unconfigured hosted mode ignores forged identity and denies all owner fallback", async () => {
  const world = makeWorld({requireAuth: "false", workspaces: [{id:"ws_victim",ownerEmail:"owner@victim.example"}]});
  const forged = {"oai-authenticated-user-email":"owner@victim.example"};
  const read = await world.workspaceRoute.GET(new Request("https://growth.test/api/workspace",{headers:forged}));
  assert.equal(read.status,500); assert.equal(world.snapshotCalls.length,0);
  const write = await world.businessesRoute.POST(new Request("https://growth.test/api/businesses",{method:"POST",headers:{...forged,...jsonHeaders},body:JSON.stringify({name:"Denied"})}));
  assert.equal(write.status,400); assert.equal(world.createCalls.length,0);
  assert.throws(()=>world.runtime.actorFromRequest(new Request("https://growth.test/api/workspace",{headers:forged})),/Authentication is required/);
});

test("strict mode fails closed on forged headers with no data disclosure or side effects", async () => {
  const world = makeWorld({ requireAuth: "true" });
  const forged = { "oai-authenticated-user-email": "owner@victim.example" };

  const read = await world.workspaceRoute.GET(new Request("https://growth.test/api/workspace", { headers: forged }));
  assert.equal(read.status, 500);
  assert.match((await read.json()).error, /Authentication is required/);
  assert.equal(world.snapshotCalls.length, 0, "no workspace data is touched");

  const write = await world.businessesRoute.POST(new Request("https://growth.test/api/businesses", { method: "POST", headers: { ...forged, ...jsonHeaders }, body: JSON.stringify({ name: "Evil insert" }) }));
  assert.equal(write.status, 400);
  assert.match((await write.json()).error, /Authentication is required/);
  assert.equal(world.createCalls.length, 0, "no side effects");

  const license = await world.licenseRoute.GET(new Request("https://growth.test/api/extension/license", { headers: forged }));
  assert.equal(license.status, 400);
  assert.match((await license.json()).error, /Authentication is required/);
});

test("unverified duplicate or combined identity header values never select an identity", async () => {
  const world = makeWorld({ requireAuth: "true", teamDomain: "team.cloudflareaccess.com", aud: "app" });
  const mixed = new Request("https://growth.test/api/workspace", { headers: { "oai-authenticated-user-email": "owner@victim.example" } });
  mixed.headers.append("OAI-Authenticated-User-Email", "second@attacker.example");

  const read = await world.workspaceRoute.GET(mixed);
  assert.equal(read.status, 500);
  assert.match((await read.json()).error, /Authentication is required/, "combined header values are not a single verified email");
  assert.equal(world.snapshotCalls.length, 0);

  const lenient = makeWorld({ requireAuth: "false", teamDomain: "team.cloudflareaccess.com", aud: "app" });
  const mixedLenient = new Request("https://growth.test/api/workspace", { headers: { "oai-authenticated-user-email": "owner@victim.example" } });
  mixedLenient.headers.append("OAI-Authenticated-User-Email", "second@attacker.example");
  const response = await lenient.workspaceRoute.GET(mixedLenient);
  assert.equal(response.status, 500);
  assert.equal(lenient.snapshotCalls.length, 0, "combined headers cannot establish an identity or local fallback");
});

test("verified identity reaches its authorized workspace and receives owner permissions", async () => {
  const world = makeWorld({
    requireAuth: "true",
    teamDomain: "team.cloudflareaccess.com",
    aud: "app",
    onWorkers: true,
    workspaces: [{ id: "ws_owner", ownerEmail: "owner@example.com" }],
  });
  const verified = { "oai-authenticated-user-email": "owner@example.com", "oai-authenticated-user-full-name": "Verified%20Owner" };

  const read = await world.workspaceRoute.GET(new Request("https://growth.test/api/workspace", { headers: verified }));
  assert.equal(read.status, 200);
  assert.equal(world.snapshotCalls.at(-1).owner, "owner@example.com");

  const write = await world.businessesRoute.POST(new Request("https://growth.test/api/businesses", { method: "POST", headers: { ...verified, ...jsonHeaders }, body: JSON.stringify({ name: "New business" }) }));
  assert.equal(write.status, 200);
  assert.equal(world.createCalls.at(-1).owner, "owner@example.com");
  assert.deepEqual(await write.json(), { businessId: "biz_new", snapshot: { ownerEmail: "owner@example.com", businesses: [], marker: "snapshot" } });

  const branding = await world.workspaceRoute.PATCH(new Request("https://growth.test/api/workspace", { method: "PATCH", headers: { ...verified, ...jsonHeaders }, body: JSON.stringify({ primary: "#123456" }) }));
  assert.equal(branding.status, 200);
  assert.equal(world.brandingCalls.at(-1)[0], "owner@example.com", "owner may manage workspace branding");
});

test('Sites identity requires a platform subject; the explicit private-owner cutover preserves only its mapped workspace',async()=>{
  const world=makeWorld({onWorkers:true,requireAuth:'true',deploymentMode:'sites',bridgeEmail:'owner@example.test',bridgeWorkspaceEmail:'local-owner@growth-os.local',workspaces:[{id:'ws_legacy',ownerEmail:'local-owner@growth-os.local'}]});
  const verified={'oai-authenticated-user-id':'opaque:site:subject','oai-authenticated-user-email':'owner@example.test'};
  const own=await world.workspaceRoute.GET(new Request('https://growth.test/api/workspace',{headers:verified}));assert.equal(own.status,200);assert.equal(world.snapshotCalls.at(-1).owner,'local-owner@growth-os.local');
  const outsider=await world.workspaceRoute.GET(new Request('https://growth.test/api/workspace',{headers:{...verified,'oai-authenticated-user-id':'different-subject','oai-authenticated-user-email':'other@example.test','x-growth-os-workspace-id':'ws_legacy'}}));assert.equal(outsider.status,500);assert.equal(world.snapshotCalls.length,1);
  const missing=await world.workspaceRoute.GET(new Request('https://growth.test/api/workspace',{headers:{'oai-authenticated-user-email':'owner@example.test'}}));assert.equal(missing.status,500);assert.equal(world.snapshotCalls.length,1);
});

test("an authenticated outsider cannot read or mutate another workspace", async () => {
  const world = makeWorld({
    requireAuth: "true",
    teamDomain: "team.cloudflareaccess.com",
    aud: "app",
    onWorkers: true,
    workspaces: [{ id: "ws_victim", ownerEmail: "owner@victim.example" }],
  });
  const outsider = { "oai-authenticated-user-email": "outsider@example.com", "x-growth-os-workspace-id": "ws_victim" };

  const read = await world.workspaceRoute.GET(new Request("https://growth.test/api/workspace", { headers: outsider }));
  assert.equal(read.status, 500, "an explicit foreign workspace is denied");
  assert.equal(world.snapshotCalls.length, 0);

  const write = await world.businessesRoute.POST(new Request("https://growth.test/api/businesses", { method: "POST", headers: { ...outsider, ...jsonHeaders }, body: JSON.stringify({ name: "Evil insert" }) }));
  assert.equal(write.status, 400);
  assert.equal(world.createCalls.length, 0);
});

test("workspace roles receive only their assigned permissions and business scope", async () => {
  const base = {
    requireAuth: "true",
    teamDomain: "team.cloudflareaccess.com",
    aud: "app",
    onWorkers: true,
    workspaces: [{ id: "ws_shared", ownerEmail: "owner@example.com" }],
  };

  const viewerWorld = makeWorld({
    ...base,
    members: [{ workspaceId: "ws_shared", email: "viewer@example.com", status: "active", role: "viewer", businessScopeJson: '["biz_1"]' }],
  });
  const viewer = { "oai-authenticated-user-email": "viewer@example.com" };
  const viewerRead = await viewerWorld.workspaceRoute.GET(new Request("https://growth.test/api/workspace", { headers: viewer }));
  assert.equal(viewerRead.status, 200, "viewer may read");
  assert.equal(viewerWorld.snapshotCalls.at(-1).owner, "owner@example.com", "viewer reads resolve to the shared workspace owner context");
  const viewerWrite = await viewerWorld.businessesRoute.POST(new Request("https://growth.test/api/businesses", { method: "POST", headers: { ...viewer, ...jsonHeaders }, body: JSON.stringify({ name: "Nope", businessId: "biz_1" }) }));
  assert.equal(viewerWrite.status, 400);
  assert.match((await viewerWrite.json()).error, /read-only/);
  assert.equal(viewerWorld.createCalls.length, 0, "viewer cannot mutate");

  const memberWorld = makeWorld({
    ...base,
    members: [{ workspaceId: "ws_shared", email: "member@example.com", status: "active", role: "member", businessScopeJson: '["biz_1"]' }],
  });
  const member = { "oai-authenticated-user-email": "member@example.com" };
  const memberRequest = new Request("https://growth.test/api/businesses?businessId=biz_1", { headers: member });
  await memberWorld.access.assertRequestPermission(memberRequest, "operate");
  await assert.rejects(() => memberWorld.access.assertRequestPermission(memberRequest, "approve"), /owner or admin/);
  await assert.rejects(() => memberWorld.access.assertRequestPermission(memberRequest, "billing"), /Only the workspace owner/);
  await assert.rejects(
    () => memberWorld.access.assertRequestPermission(new Request("https://growth.test/api/businesses?businessId=biz_2", { headers: member }), "operate"),
    /outside your assigned access scope/,
    "members are confined to their assigned business scope",
  );

  const adminWorld = makeWorld({
    ...base,
    members: [{ workspaceId: "ws_shared", email: "admin@example.com", status: "active", role: "admin", businessScopeJson: '["*"]' }],
  });
  const admin = { "oai-authenticated-user-email": "admin@example.com" };
  await adminWorld.access.assertRequestPermission(new Request("https://growth.test/api/businesses", { headers: admin }), "operate");
  await adminWorld.access.assertRequestPermission(new Request("https://growth.test/api/businesses", { headers: admin }), "approve");
  await adminWorld.access.assertRequestPermission(new Request("https://growth.test/api/businesses", { headers: admin }), "manage-team");
  await assert.rejects(() => adminWorld.access.assertRequestPermission(new Request("https://growth.test/api/businesses", { headers: admin }), "billing"), /Only the workspace owner/);

  const scopedSnapshot = {
    businesses: [{ id: "biz_1" }, { id: "biz_2" }],
    scans: [{ businessId: "biz_1" }, { businessId: "biz_2" }],
    findings: [], tasks: [], strategies: [], websites: [], managedSites: [], managedSiteReleases: [], content: [], contentRevisions: [],
    authority: [], authorityTargets: [], authorityPlacements: [], authorityFollowUps: [], campaigns: [], campaignAssets: [], campaignTasks: [],
    campaignApprovals: [], campaignExecutions: [], metrics: [], connectionChecks: [], providerConnections: [], providerMeasurements: [],
    usage: [], deliveryJobs: [], businessProfileReviews: [], outreachDrafts: [], analytics: [], activity: [], subscription: null, access: null,
  };
  const scoped = await viewerWorld.access.scopeWorkspaceSnapshot(new Request("https://growth.test/api/workspace", { headers: viewer }), scopedSnapshot);
  assert.deepEqual(scoped.businesses.map((row) => row.id), ["biz_1"], "snapshot scoping hides businesses outside the assigned scope");
  assert.deepEqual(scoped.scans.map((row) => row.businessId), ["biz_1"]);
  assert.equal(scoped.access.role, "viewer");
});

test("local-personal licensing survives while forged hosted identities are ignored", async () => {
  const localWorld = makeWorld({ requireAuth: "false", local: true });
  const local = await localWorld.licenseRoute.GET(new Request("http://localhost/api/extension/license", { headers: { "oai-authenticated-user-email": "owner@victim.example" } }));
  assert.deepEqual(await local.json(), { licensed: true, mode: "local-personal" }, "explicit local mode keeps its license shortcut");

  const hostedWorld = makeWorld({
    requireAuth: "true",
    teamDomain: "team.cloudflareaccess.com",
    aud: "app",
    onWorkers: true,
    licenses: [{ email: "owner@example.com", product: "growth-os-scout", status: "active" }],
  });
  const licensed = await hostedWorld.licenseRoute.GET(new Request("https://growth.test/api/extension/license", { headers: { "oai-authenticated-user-email": "owner@example.com" } }));
  assert.deepEqual(await licensed.json(), { licensed: true, issuedAt: null }, "verified identities check their own license");

  const unlicensed = await hostedWorld.licenseRoute.GET(new Request("https://growth.test/api/extension/license", { headers: { "oai-authenticated-user-email": "someone.else@example.com" } }));
  assert.deepEqual(await unlicensed.json(), { licensed: false, issuedAt: null });
});

test("legitimately public endpoints remain public even in locked strict deployments", async () => {
  const downstream = [];
  const lockedContext = makeContext();
  const worker = loadTsInto(lockedContext, "../worker/index.ts", {
    "vinext/server/image-optimization": {},
    "vinext/server/app-router-entry": { fetch: async (req) => { downstream.push(req); return Response.json({ email: req.headers.get("oai-authenticated-user-email") }); } },
    "./orchestration": {}, "../lib/webhook-delivery": {}, "../lib/agency-command-center": {}, "../lib/product-data": {}, "../lib/research-requests": {}, "../lib/welcome-intake": {},
    "../lib/cloudflare-access": loadTsInto(lockedContext, "../lib/cloudflare-access.ts", {}),
    "../lib/request-auth-policy": loadTsInto(lockedContext, "../lib/request-auth-policy.ts", {}),
    "../lib/request-boundary": boundary, "../lib/local-session": localSession, "../lib/public-api-receipts": {},
    "../lib/security-headers": loadTsInto(lockedContext, "../lib/security-headers.ts", {}),
    "../lib/public-write-guard": loadTsInto(lockedContext, "../lib/public-write-guard.ts", {}),
    "../lib/activity-seal": {},
  }).default;
  const lockedEnv = { GROWTH_OS_REQUIRE_AUTH: "true", ASSETS: { fetch: async () => new Response("missing", { status: 404 }) } };

  const health = await worker.fetch(new Request("https://growth.test/_health/live"), lockedEnv, {});
  assert.equal(health.status, 200);
  assert.equal((await health.json()).ok, true, "liveness probe stays public");
  assert.equal(health.headers.get("x-content-type-options"), "nosniff", "public responses carry the security headers");

  const openapi = await worker.fetch(new Request("https://growth.test/api/v1/openapi.json"), lockedEnv, {});
  assert.equal(openapi.status, 200);
  assert.equal(downstream.length, 1, "public API schema is served without workspace authentication");
  assert.equal((await openapi.json()).email, null);
});
