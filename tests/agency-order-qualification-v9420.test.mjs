import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const contractUrl = pathToFileURL(
  path.join(root, "lib/agency-order-contract.ts"),
).href;

function runContract(script) {
  const run = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "--input-type=module", "-e", script],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(run.status, 0, run.stderr || run.stdout);
}

const intakeFactory = `
  const intake=(overrides={})=>({
    idempotencyKey:'order:1234567890', contactName:'Ada Owner',
    contactEmail:'ada@example.com', contactPhone:'', businessName:'Alma Chaab',
    category:'Restaurant', city:'Kėdainiai', country:'Lithuania',
    website:'https://almachaab.lt', goal:'more-bookings', goalDetail:'',
    budgetAmount:700, budgetCurrency:'EUR', budgetCadence:'monthly',
    autonomyPreference:'approve-before-changes', selectedServiceIds:['svc'],
    desiredStart:'this-month', capacityNote:'', consentVersion:'agency-order-v1',
    ...overrides,
  });
`;

test("v9.42 persists portal, immutable intake and qualification receipts in schema parity", () => {
  for (const source of [
    read("db/schema.ts"),
    [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n'),
    read("drizzle/0036_agency_order_qualification.sql"),
  ]) {
    for (const table of [
      "agency_order_portals",
      "agency_order_requests",
      "agency_order_qualification_runs",
    ]) {
      assert.match(source, new RegExp(table));
    }
    for (const index of [
      "agency_order_portal_share_token_idx",
      "agency_order_request_portal_idempotency_idx",
      "agency_order_request_reference_idx",
      "agency_order_request_business_idx",
      "agency_order_qualification_request_input_idx",
    ]) {
      assert.match(source, new RegExp(index));
    }
    assert.match(source, /intake_(snapshot_json|SnapshotJson)/);
    assert.match(source, /intake_(hash|Hash)/);
    assert.match(source, /qualification_(hash|Hash)/);
  }
});

test("v9.42 normalizes only safe public websites and explicit orderability", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    assert.equal(c.AGENCY_ORDER_VERSION,'9.42');
    assert.equal(c.normalizePublicWebsite('almachaab.lt'),'https://almachaab.lt');
    assert.equal(c.normalizePublicWebsite('https://example.com/a#secret'),'https://example.com/a');
    assert.throws(()=>c.normalizePublicWebsite('javascript:alert(1)'),/HTTP or HTTPS/);
    assert.throws(()=>c.normalizePublicWebsite('https://user:pass@example.com'),/HTTP or HTTPS/);
    assert.equal(c.normalizeAgencyServiceEligibility({}).orderable,false);
    const rules=c.normalizeAgencyServiceEligibility({orderable:true,minimumBudget:'500',websiteState:'present',goals:['more-bookings','invented']});
    assert.equal(rules.orderable,true);
    assert.equal(rules.minimumBudget,500);
    assert.equal(rules.websiteState,'present');
    assert.deepEqual(rules.goals,['more-bookings']);
  `);
});

test("v9.42 portal input is bounded, deterministic and requires a public service", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    assert.throws(()=>c.normalizeAgencyOrderPortalInput({catalogItemIds:[]}),/at least one/);
    const value=c.normalizeAgencyOrderPortalInput({name:'  Client   growth  ',catalogItemIds:['z','a','z'],validDays:14});
    assert.equal(value.name,'Client growth');
    assert.deepEqual(value.catalogItemIds,['a','z']);
    assert.equal(value.validDays,14);
  `);
});

test("v9.42 intake requires consent, honeypot silence and portal-selected services", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    const base={idempotencyKey:'order:1234567890',contactName:'Ada',contactEmail:'ADA@EXAMPLE.COM',businessName:'Alma',category:'Restaurant',city:'Kėdainiai',country:'Lithuania',website:'almachaab.lt',goal:'more-bookings',selectedServiceIds:['svc'],consent:true};
    const value=c.normalizeAgencyOrderIntake(base,['svc']);
    assert.equal(value.contactEmail,'ada@example.com');
    assert.equal(value.website,'https://almachaab.lt');
    assert.equal(value.consentVersion,'agency-order-v1');
    assert.throws(()=>c.normalizeAgencyOrderIntake({...base,consent:false},['svc']),/privacy notice/);
    assert.throws(()=>c.normalizeAgencyOrderIntake({...base,company:'bot'},['svc']),/rejected/);
    assert.throws(()=>c.normalizeAgencyOrderIntake({...base,selectedServiceIds:['other']},['svc']),/available in this order portal/);
    assert.throws(()=>c.normalizeAgencyOrderIntake({...base,idempotencyKey:'short'},['svc']),/submission key/);
  `);
});

test("v9.42 qualifies an explicit fit and requires Twin plus current actions for proposal readiness", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    ${intakeFactory}
    const service={id:'svc',name:'Local Capture',currency:'EUR',priceType:'fixed',amount:500,billingCadence:'monthly',eligibility:{orderable:true,countries:['Lithuania'],categories:['Restaurant'],goals:['more-bookings'],websiteState:'present',minimumBudget:500,budgetCadence:'monthly'}};
    const waiting=c.qualifyAgencyOrder({intake:intake(),services:[service]});
    assert.equal(waiting.outcome,'qualified');
    assert.equal(waiting.proposalReady,false);
    assert.deepEqual(waiting.missingPrerequisites,['digital-twin-link','current-evidence-backed-actions']);
    const ready=c.qualifyAgencyOrder({intake:intake(),services:[service],linkedBusinessId:'business_1',currentActionCount:2});
    assert.equal(ready.outcome,'qualified');
    assert.equal(ready.proposalReady,true);
    assert.deepEqual(ready.recommendedServiceIds,['svc']);
    assert.match(ready.boundary,/not a contract/);
  `);
});

test("v9.42 sends unknown budget and custom prices to manual review", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    ${intakeFactory}
    const service={id:'svc',name:'Custom',currency:'EUR',priceType:'custom',amount:null,billingCadence:'monthly',eligibility:{orderable:true,countries:[],categories:[],goals:[],websiteState:'any',minimumBudget:null,budgetCadence:'any'}};
    const result=c.qualifyAgencyOrder({intake:intake({budgetAmount:null}),services:[service]});
    assert.equal(result.outcome,'manual-review');
    assert.deepEqual(result.serviceResults[0].reviewReasons,['budget-not-reported','custom-price-needs-review']);
    assert.deepEqual(result.recommendedServiceIds,['svc']);
  `);
});

test("v9.42 distinguishes partial fit and hard not-fit rules", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    ${intakeFactory}
    const service=(id,eligibility)=>({id,name:id,currency:'EUR',priceType:'fixed',amount:500,billingCadence:'monthly',eligibility:{orderable:true,countries:[],categories:[],goals:[],websiteState:'any',minimumBudget:0,budgetCadence:'any',...eligibility}});
    const partial=c.qualifyAgencyOrder({intake:intake(),services:[service('ok',{}),service('blocked',{countries:['Latvia']})]});
    assert.equal(partial.outcome,'partial-fit');
    assert.deepEqual(partial.recommendedServiceIds,['ok']);
    assert.deepEqual(partial.serviceResults[1].blockers,['country-outside-service-scope']);
    const noWebsite=c.qualifyAgencyOrder({intake:intake({website:''}),services:[service('web',{websiteState:'present'})]});
    assert.equal(noWebsite.outcome,'not-fit');
    assert.deepEqual(noWebsite.serviceResults[0].blockers,['service-requires-existing-website']);
    const lowBudget=c.qualifyAgencyOrder({intake:intake({budgetAmount:100}),services:[service('budget',{minimumBudget:500})]});
    assert.equal(lowBudget.outcome,'not-fit');
    assert.deepEqual(lowBudget.serviceResults[0].blockers,['reported-budget-below-explicit-minimum']);
  `);
});

test("v9.42 treats currency, cadence, category and goal differences as reviewable—not invented matches", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    ${intakeFactory}
    const service={id:'svc',name:'Review',currency:'USD',priceType:'fixed',amount:500,billingCadence:'one-time',eligibility:{orderable:true,countries:[],categories:['Dentist'],goals:['more-sales'],websiteState:'any',minimumBudget:0,budgetCadence:'one-time'}};
    const result=c.qualifyAgencyOrder({intake:intake(),services:[service]});
    assert.equal(result.outcome,'manual-review');
    assert.deepEqual(result.serviceResults[0].reviewReasons,['budget-currency-needs-review','category-needs-operator-match','goal-needs-operator-match']);
    const cadence=c.qualifyAgencyOrder({intake:intake(),services:[{...service,currency:'EUR',billingCadence:'monthly',eligibility:{...service.eligibility,categories:[],goals:[],budgetCadence:'one-time'}}]});
    assert.deepEqual(cadence.serviceResults[0].reviewReasons,['budget-cadence-needs-review']);
    assert.equal(cadence.serviceResults[0].requiredBudgetCadence,'one-time');
  `);
});

test("v9.42 candidate matching is deterministic, ranked and capped", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    const input={businessName:'Alma Chaab',city:'Kėdainiai',country:'Lithuania',website:'https://www.almachaab.lt/menu'};
    const rows=[
      {id:'name',name:'Alma Chaab',city:'Vilnius',country:'Latvia',website:''},
      {id:'country',name:'Alma Chaab',city:'Vilnius',country:'Lithuania',website:''},
      {id:'city',name:'Alma Chaab',city:'Kedainiai',country:'Latvia',website:''},
      {id:'host',name:'Other',city:'Other',country:'Other',website:'https://almachaab.lt'},
      {id:'none',name:'Different',city:'Kėdainiai',country:'Lithuania',website:''},
    ];
    const matches=c.matchAgencyOrderCandidates(input,rows);
    assert.deepEqual(matches.map(x=>[x.id,x.score,x.reason]),[
      ['host',100,'exact-website'],['city',90,'exact-name-city'],
      ['country',75,'exact-name-country'],['name',60,'exact-name'],
    ]);
  `);
});

test("v9.42 stable order JSON is independent of object key insertion order", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    assert.equal(c.stableAgencyOrderJson({b:2,a:{d:4,c:3}}),c.stableAgencyOrderJson({a:{c:3,d:4},b:2}));
  `);
});

test("v9.42 state query excludes unlinked intake before projection for restricted readers", () => {
  const engine = read("lib/agency-order-engine.ts");
  const start = engine.indexOf("export async function getAgencyOrderState");
  const end = engine.indexOf("export async function saveAgencyOrderPortal", start);
  const segment = engine.slice(start, end);
  assert.match(segment, /canManageWorkspaceOrders/);
  assert.match(segment, /isNotNull\(agencyOrderRequests\.linkedBusinessId\)/);
  assert.match(segment, /inArray\(\s*agencyOrderRequests\.linkedBusinessId,\s*access\.businessIds/s);
  assert.match(segment, /Promise\.resolve\(\s*\[\] as Array/);
  assert.match(segment, /unlinkedRequests/);
  assert.match(segment, /!order\.linkedBusinessId && order\.status !== "closed"/);
});

test("v9.42 portal control is unrestricted, active-service-only and explicitly orderable", () => {
  const contract = read("lib/agency-order-contract.ts");
  const engine = read("lib/agency-order-engine.ts");
  const start = engine.indexOf("export async function saveAgencyOrderPortal");
  const end = engine.indexOf("export async function issueAgencyOrderPortal", start);
  const segment = engine.slice(start, end);
  assert.match(contract, /orderable: record\.orderable === true/);
  assert.match(segment, /unrestrictedOrderAccess\(request\)/);
  assert.match(segment, /eq\(agencyServiceCatalogItems\.status, "active"\)/);
  assert.match(segment, /normalizeAgencyServiceEligibility/);
  assert.match(segment, /explicitly available for public ordering/);
  assert.match(segment, /status: "draft"/);
});

test("v9.42 portal links are one-time-visible, hash-only, replaceable and revocable", () => {
  const schema = read("drizzle/0036_agency_order_qualification.sql");
  const engine = read("lib/agency-order-engine.ts");
  const start = engine.indexOf("export async function issueAgencyOrderPortal");
  const end = engine.indexOf("export async function getPublicAgencyOrderPortal", start);
  const segment = engine.slice(start, end);
  assert.match(schema, /`share_token_hash` text/);
  assert.doesNotMatch(schema, /`share_token` text/);
  assert.match(segment, /randomBase64Url\(48\)/);
  assert.match(segment, /shareTokenHash: await sha256Hex\(token\)/);
  assert.match(segment, /portal\.status === "active"/);
  assert.match(segment, /shareTokenHash: null/);
  assert.match(segment, /return \{\s*token,/);
  assert.doesNotMatch(segment, /detail: `[^`]*\$\{token\}/);
});

test("v9.42 public submission locks exact intake, idempotency and bounded abuse controls", () => {
  const engine = read("lib/agency-order-engine.ts");
  const start = engine.indexOf("export async function submitPublicAgencyOrder");
  const end = engine.indexOf("export async function rerunAgencyOrderQualification", start);
  const segment = engine.slice(start, end);
  assert.match(segment, /const snapshot = \{/);
  assert.match(segment, /intake: normalized/);
  assert.match(segment, /services,/);
  assert.match(segment, /intakeHash = await sha256Hex\(stableAgencyOrderJson\(snapshot\)\)/);
  assert.match(segment, /submission key is already bound to different intake data/i);
  assert.match(segment, /recentPortalRequests\.length >= 100/);
  assert.match(segment, /\.length >= 5/);
  assert.match(segment, /eq\(agencyServiceCatalogItems\.status, "active"\)/);
  assert.match(segment, /service\.eligibility\.orderable/);
  assert.match(segment, /actor: "public-order-portal"/);
  assert.match(segment, /status: "received"/);
  assert.doesNotMatch(segment, /actor: normalized\.contactEmail/);
});

test("v9.42 deterministic qualification uses locked snapshots and no AI/provider calls", () => {
  const engine = read("lib/agency-order-engine.ts");
  const start = engine.indexOf("async function persistQualification");
  const end = engine.indexOf("export async function submitPublicAgencyOrder", start);
  const segment = engine.slice(start, end);
  assert.match(segment, /snapshot\.services/);
  assert.match(segment, /intakeHash: order\.intakeHash/);
  assert.match(segment, /compilerId,/);
  assert.match(segment, /actionIds,/);
  assert.match(segment, /qualificationHash = await sha256Hex\(stableAgencyOrderJson\(result\)\)/);
  assert.match(segment, /agencyOrderQualificationRuns\.orderRequestId/);
  assert.match(segment, /agencyOrderQualificationRuns\.inputHash/);
  assert.doesNotMatch(segment, /openai|anthropic|gemini|DataForSEO|fetch\(/i);
});

test("v9.42 public intake cannot create a Twin, evidence, policy, workflow or execution", () => {
  const engine = read("lib/agency-order-engine.ts");
  const start = engine.indexOf("export async function submitPublicAgencyOrder");
  const end = engine.indexOf("export async function rerunAgencyOrderQualification", start);
  const segment = engine.slice(start, end);
  assert.doesNotMatch(segment, /createBusiness|markBusinessAsProspect|insert\(businesses\)|insert\(evidenceClaims\)/);
  assert.doesNotMatch(segment, /growthPolicies|executionWorkflows|dispatchExecution|connectorCredentials/);
  assert.match(segment, /persistQualification\(order, "deterministic-order-engine"\)/);
});

test("v9.42 linking is explicit, scope-checked and does not overwrite canonical facts", () => {
  const engine = read("lib/agency-order-engine.ts");
  const start = engine.indexOf("async function linkOrder");
  const end = engine.indexOf("export async function createProspectFromAgencyOrder", start);
  const segment = engine.slice(start, end);
  assert.match(segment, /assertRequestPermission\(request, "approve", businessId\)/);
  assert.match(segment, /order\.linkedBusinessId && order\.linkedBusinessId !== businessId/);
  assert.match(segment, /Re-linking requires a dedicated correction workflow/);
  assert.match(segment, /order\.linkedBusinessId === businessId/);
  assert.match(segment, /markBusinessAsProspect/);
  assert.doesNotMatch(segment, /update\(businesses\)|insert\(evidenceClaims\)|ownerEconomics/);
});

test("v9.42 prospect creation blocks deterministic duplicates and never promotes contact phone", () => {
  const engine = read("lib/agency-order-engine.ts");
  const start = engine.indexOf("export async function createProspectFromAgencyOrder");
  const end = engine.indexOf("export async function closeAgencyOrderRequest", start);
  const segment = engine.slice(start, end);
  assert.match(segment, /unrestrictedOrderAccess\(request\)/);
  assert.match(segment, /candidate\.score >= 90/);
  assert.match(segment, /instead of creating a duplicate Digital Twin/);
  assert.match(segment, /createBusiness\(access\.ownerEmail, actor/);
  assert.match(segment, /primaryGoal: order\.goal/);
  assert.doesNotMatch(segment, /phone: order\.contactPhone|contactPhone: order\.contactPhone/);
});

test("v9.42 proposal handoff reuses v9.41 evidence compiler and remains a draft", () => {
  const engine = read("lib/agency-order-engine.ts");
  const start = engine.indexOf("export async function compileAgencyOrderProposal");
  const segment = engine.slice(start);
  assert.match(engine, /import \{[\s\S]*createAgencyProposal,[\s\S]*\} from "\.\/agency-sales-pipeline"/);
  assert.match(segment, /if \(order\.proposalId\)/);
  assert.match(segment, /qualification\?\.proposalReady/);
  assert.match(segment, /recommended\.has\(serviceId\)/);
  assert.match(segment, /Select between 1 and 8 current evidence-backed opportunities/);
  assert.match(segment, /await createAgencyProposal\(request/);
  assert.match(segment, /status: "proposal-draft"/);
  assert.doesNotMatch(segment, /issueAgencyProposal|submitAgencyProposalResponse|dispatchExecutionWorkflow|decideCurrentActionApproval/);
});

test("v9.42 public page is private-by-default and collects consent without eligibility leakage", () => {
  const page = read("app/grow/[token]/page.tsx");
  const form = read("app/grow/[token]/order-form.tsx");
  const engine = read("lib/agency-order-engine.ts");
  const start = engine.indexOf("export async function getPublicAgencyOrderPortal");
  const end = engine.indexOf("function serviceSnapshotFromPublic", start);
  const publicSegment = engine.slice(start, end);
  assert.match(page, /robots: \{ index: false, follow: false \}/);
  assert.match(page, /referrer: "no-referrer"/);
  assert.match(page, /referrerPolicy="no-referrer"/);
  assert.match(form, /agency-order-honeypot/);
  assert.match(form, /privacyNotice/);
  assert.match(form, /disabled=\{busy \|\| !consent \|\| !selectedServiceIds\.length\}/);
  assert.match(form, /Nothing[\s\S]*purchased, approved, published or changed/);
  assert.doesNotMatch(publicSegment, /eligibility:/);
});

test("v9.42 Agency UI provides portal, intake, matching and governed proposal controls", () => {
  const app = read("app/agency-order-center.tsx");
  const commandCenter = read("app/agency-god-mode.tsx");
  assert.match(app, /Client Order & Qualification · v\{state\.engineVersion\}/);
  assert.match(app, /Order → qualify → match Digital Twin → compile proposal/);
  assert.match(app, /Unlinked intake/);
  assert.match(app, /Create private link|Replace private link/);
  assert.match(app, /Create new canonical prospect/);
  assert.match(app, /Compile immutable proposal draft/);
  assert.match(app, /Intake hash/);
  assert.match(app, /Qualification hash/);
  assert.match(commandCenter, /<AgencyOrderCenter/);
});

test("v9.42 API separates authenticated order control from public submission", () => {
  const agencyRoute = read("app/api/agency/orders/route.ts");
  const publicRoute = read("app/api/orders/submit/route.ts");
  for (const command of [
    "save-portal",
    "issue-portal",
    "revoke-portal",
    "qualify-order",
    "link-business",
    "create-prospect",
    "compile-proposal",
    "close-order",
  ]) {
    assert.match(agencyRoute, new RegExp(command));
  }
  assert.match(agencyRoute, /Cache-Control": "no-store"/);
  assert.match(publicRoute, /submitPublicAgencyOrder/);
  assert.match(publicRoute, /Cache-Control": "no-store"/);
  assert.doesNotMatch(publicRoute, /linkAgencyOrderToBusiness|createProspectFromAgencyOrder|compileAgencyOrderProposal/);
});

test("v9.42 order lifecycle events enter the canonical signed-webhook path", () => {
  const registry = read("growth-os-core/packages/event-system/runtime.mjs");
  const contract = read("lib/public-api-contract.ts");
  const delivery = read("lib/webhook-delivery.ts");
  for (const event of [
    "order.portal_updated",
    "order.portal_activated",
    "order.portal_revoked",
    "order.received",
    "order.qualified",
    "order.linked",
    "order.prospect_created",
    "order.proposal_compiled",
    "order.closed",
  ]) {
    const pattern = new RegExp(event.replaceAll(".", "\\."));
    assert.match(registry, pattern);
    assert.match(contract, pattern);
  }
  for (const action of [
    "agency-order-portal-link-rotated",
    "agency-order-received",
    "agency-order-qualified",
    "agency-order-proposal-compiled",
  ]) {
    assert.match(delivery, new RegExp(action));
  }
});

test("v9.42 docs preserve identity, economics, execution and deployment truth", () => {
  const docs = read("docs/AGENCY_ORDER_QUALIFICATION.md");
  const currentNotes = read("docs/current/RELEASE-NOTES.md");
  assert.match(docs, /order request is not a contract, invoice, payment/i);
  assert.match(docs, /Public intake never links itself/);
  assert.match(docs, /Contact\s+phone is not copied into the business phone field/i);
  assert.match(docs, /calls the v9\.41 proposal compiler/);
  assert.match(docs, /does not claim the migration, hosted\s+routes, Worker or DNS has been deployed/i);
  assert.match(currentNotes, /self mode remains backward-compatible/i);
});

test("rc.30 Scout convergence still contains no client-order authority", () => {
  const config = JSON.parse(read("product.config.json"));
  assert.equal(config.unifiedVersion, JSON.parse(read("package.json")).version);
  assert.match(config.extensionRuntimeVersion, /^\d+\.\d+\.\d+\.\d+$/);
  const scout = read("background.js");
  assert.doesNotMatch(
    scout,
    /agency_order_|agencyOrder|\/api\/orders\/submit|\/api\/agency\/orders|\/grow\//,
  );
});
