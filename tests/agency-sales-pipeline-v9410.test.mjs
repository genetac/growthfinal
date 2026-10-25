import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const contractUrl = pathToFileURL(
  path.join(root, "lib/agency-sales-contract.ts"),
).href;

function runContract(script) {
  const run = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "--input-type=module", "-e", script],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(run.status, 0, run.stderr || run.stdout);
}

test("v9.41 persists lifecycle, catalog, immutable proposals and one response receipt", () => {
  for (const source of [
    read("db/schema.ts"),
    [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n'),
    read("drizzle/0035_agency_sales_pipeline.sql"),
  ]) {
    for (const table of [
      "business_lifecycle_profiles",
      "agency_service_catalog_items",
      "agency_proposals",
      "agency_proposal_responses",
    ]) {
      assert.match(source, new RegExp(table));
    }
    assert.match(source, /agency_proposal_workspace_idempotency_idx/);
    assert.match(source, /agency_proposal_share_token_idx/);
    assert.match(source, /agency_proposal_response_proposal_idx/);
    assert.match(source, /snapshot_hash/);
    assert.match(source, /proposal_snapshot_hash/);
  }
});

test("v9.41 lifecycle transitions protect the shared Digital Twin", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    assert.equal(c.AGENCY_SALES_VERSION,'9.41');
    assert.equal(c.assertLifecycleTransition('unclassified','prospect'),true);
    assert.equal(c.assertLifecycleTransition('prospect','managed-client'),true);
    assert.throws(()=>c.assertLifecycleTransition('prospect','unclassified'),/cannot be reset/i);
    assert.throws(()=>c.assertLifecycleTransition('managed-client','prospect'),/cannot be silently downgraded/i);
  `);
});

test("v9.41 prospect evidence accepts only public roots and public-derived calculations", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    const claims=[
      {id:'direct',provenance:'direct-observation',provider:'scout',qualityState:'verified',evidenceIds:[]},
      {id:'external',provenance:'external-dataset',provider:'serp',qualityState:'verified',evidenceIds:[]},
      {id:'calculated',provenance:'calculated',provider:'growth-os',qualityState:'verified',evidenceIds:['direct','external']},
    ];
    const result=c.resolveProposalEvidenceAccess({audience:'prospect',rootEvidenceIds:['calculated'],claims});
    assert.equal(result.eligible,true);
    assert.deepEqual(result.allowedEvidenceIds,['calculated','direct','external']);
    assert.deepEqual(result.blockedEvidence,[]);
  `);
});

test("v9.41 prospect evidence blocks private facts and AI while managed clients may use authorized facts", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    const base=(id,provenance)=>({id,provenance,provider:'provider',qualityState:'verified',evidenceIds:[]});
    for (const provenance of ['owner-reported','first-party-measured','google-first-party']) {
      const prospect=c.resolveProposalEvidenceAccess({audience:'prospect',rootEvidenceIds:[provenance],claims:[base(provenance,provenance)]});
      assert.equal(prospect.eligible,false,provenance);
      const managed=c.resolveProposalEvidenceAccess({audience:'managed-client',rootEvidenceIds:[provenance],claims:[base(provenance,provenance)]});
      assert.equal(managed.eligible,true,provenance);
    }
    for (const audience of ['prospect','managed-client']) {
      const ai=c.resolveProposalEvidenceAccess({audience,rootEvidenceIds:['ai'],claims:[base('ai','ai-inference')]});
      assert.equal(ai.eligible,false,audience);
      assert.match(ai.blockedEvidence[0].reason,/ai-inference/);
    }
  `);
});

test("v9.41 missing, cyclic and unsupported evidence fail closed", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    const missing=c.resolveProposalEvidenceAccess({audience:'prospect',rootEvidenceIds:['missing'],claims:[]});
    assert.equal(missing.eligible,false);
    assert.match(missing.blockedEvidence[0].reason,/unavailable/);
    const cyclic=c.resolveProposalEvidenceAccess({audience:'prospect',rootEvidenceIds:['a'],claims:[
      {id:'a',provenance:'calculated',provider:'growth-os',qualityState:'verified',evidenceIds:['b']},
      {id:'b',provenance:'calculated',provider:'growth-os',qualityState:'verified',evidenceIds:['a']},
    ]});
    assert.equal(cyclic.eligible,false);
    assert.equal(cyclic.blockedEvidence.some(x=>x.reason==='cyclic-evidence-dependency'),true);
    const inferred=c.resolveProposalEvidenceAccess({audience:'managed-client',rootEvidenceIds:['x'],claims:[
      {id:'x',provenance:'direct-observation',provider:'scout',qualityState:'inferred',evidenceIds:[]},
    ]});
    assert.equal(inferred.eligible,false);
  `);
});

test("v9.41 proposal pricing is explicit, cadence-aware and rejects mixed currencies", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    const line=(id,currency,priceType,amount,billingCadence)=>({catalogItemId:id,code:id,name:id,description:'',currency,priceType,amount,billingCadence,deliverables:[]});
    const pricing=c.compileAgencyProposalPricing([
      line('fixed','EUR','fixed',500,'one-time'),
      line('from','EUR','from',200,'monthly'),
      line('custom','EUR','custom',null,'monthly'),
    ]);
    assert.equal(pricing.currency,'EUR');
    assert.equal(pricing.oneTime.exact,500);
    assert.equal(pricing.monthly.minimum,200);
    assert.equal(pricing.monthly.exact,null);
    assert.equal(pricing.monthly.hasFromPricing,true);
    assert.equal(pricing.monthly.hasCustomPricing,true);
    assert.equal(pricing.taxIncluded,null);
    assert.throws(()=>c.compileAgencyProposalPricing([
      line('eur','EUR','fixed',100,'one-time'),
      line('usd','USD','fixed',100,'one-time'),
    ]),/different currencies/i);
  `);
});

test("v9.41 expected value stays separate by currency and proposal statuses are terminal", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    const value=c.aggregateAgencyExpectedValue([
      {low:100,high:300,currency:'eur'},
      {low:50,high:100,currency:'EUR'},
      {low:20,high:40,currency:'USD'},
    ]);
    assert.deepEqual(value.EUR,{low:150,high:400,knownRanges:2,basis:'selected-action-scenarios-not-guarantees'});
    assert.deepEqual(value.USD,{low:20,high:40,knownRanges:1,basis:'selected-action-scenarios-not-guarantees'});
    assert.equal(c.assertAgencyProposalTransition('draft','sent'),true);
    assert.equal(c.assertAgencyProposalTransition('sent','accepted'),true);
    assert.throws(()=>c.assertAgencyProposalTransition('accepted','sent'),/cannot transition/i);
    assert.match(c.AGENCY_PROPOSAL_BOUNDARY,/never approves a Growth Action/i);
  `);
});

test("v9.41 sales state applies exact business scope before catalog and proposal projection", () => {
  const engine = read("lib/agency-sales-pipeline.ts");
  assert.match(engine, /assertRequestPermission\(request, "read"\)/);
  assert.match(engine, /access\.businessIds === null/);
  assert.match(engine, /access\.businessIds!\.includes\(business\.id\)/);
  assert.match(engine, /inArray\(agencyProposals\.businessId, businessIds\)/);
  assert.match(engine, /permissionsForRole\(access\.role\)\.canApprove && access\.businessIds === null/);
  assert.match(engine, /engineVersion: AGENCY_SALES_VERSION/);
});

test("v9.41 compiler binds only latest opportunities, exact actions and recursive evidence", () => {
  const engine = read("lib/agency-sales-pipeline.ts");
  assert.match(engine, /orderBy: \[desc\(strategyCompilerRuns\.updatedAt\)\]/);
  assert.match(engine, /eq\(growthOpportunities\.compilerRunId, compiler\.id\)/);
  assert.match(engine, /eq\(growthActions\.compilerRunId, compiler\.id\)/);
  assert.match(engine, /Opportunity .* has no current Growth Action contract/);
  assert.match(engine, /async function loadEvidenceClosure/);
  assert.match(engine, /depth < 10/);
  assert.match(engine, /resolveProposalEvidenceAccess/);
  assert.match(engine, /hashLockedObject\(\s*lockedActionContractFromRow\(action\)/);
});

test("v9.41 proposal creation locks a deterministic snapshot and idempotency binding", () => {
  const engine = read("lib/agency-sales-pipeline.ts");
  const start = engine.indexOf("export async function createAgencyProposal");
  const end = engine.indexOf("async function proposalForRequest", start);
  const segment = engine.slice(start, end);
  assert.match(segment, /const snapshot = \{/);
  assert.match(segment, /serviceLines,/);
  assert.match(segment, /opportunityLines,/);
  assert.match(segment, /evidenceSnapshot,/);
  assert.match(segment, /pricing,/);
  assert.match(segment, /expectedValue,/);
  assert.match(segment, /snapshotHash = await sha256Hex\(stableAgencyProposalJson\(snapshot\)\)/);
  assert.match(segment, /idempotency key is already bound to a different immutable proposal snapshot/i);
  assert.match(segment, /status: "draft"/);
  assert.doesNotMatch(segment, /dispatchExecutionWorkflow|decideCurrentActionApproval|executeWorkflowOnce/);
});

test("v9.41 review links are revocable and persist only their SHA-256 hash", () => {
  const schema = read("drizzle/0035_agency_sales_pipeline.sql");
  const engine = read("lib/agency-sales-pipeline.ts");
  const start = engine.indexOf("export async function issueAgencyProposal");
  const end = engine.indexOf("export async function withdrawAgencyProposal", start);
  const segment = engine.slice(start, end);
  assert.match(schema, /`share_token_hash` text/);
  assert.doesNotMatch(schema, /`share_token` text/);
  assert.match(segment, /randomBase64Url\(48\)/);
  assert.match(segment, /shareTokenHash: await sha256Hex\(token\)/);
  assert.match(segment, /eq\(agencyProposals\.status, proposal\.status\)/);
  assert.match(segment, /return \{\s*token,/);
  assert.match(segment, /replacement/);
});

test("v9.41 proposal response is exact-token, exact-snapshot and one-receipt bound", () => {
  const engine = read("lib/agency-sales-pipeline.ts");
  const start = engine.indexOf("export async function submitAgencyProposalResponse");
  const segment = engine.slice(start);
  assert.match(segment, /eq\(agencyProposals\.status, "sent"\)/);
  assert.match(segment, /eq\(agencyProposals\.shareTokenHash, tokenHash\)/);
  assert.match(segment, /eq\(agencyProposals\.snapshotHash, proposal\.snapshotHash\)/);
  assert.match(segment, /proposalSnapshotHash: proposal\.snapshotHash/);
  assert.match(segment, /already received a response/);
  assert.match(segment, /return \{ duplicate: true/);
  assert.doesNotMatch(segment, /dispatchExecutionWorkflow|decideCurrentActionApproval|executeWorkflowOnce|connectorCredentials/);
});

test("v9.41 conversion retains the same business and grants no execution authority", () => {
  const engine = read("lib/agency-sales-pipeline.ts");
  const start = engine.indexOf("export async function convertProspectToManagedClient");
  const end = engine.indexOf("export async function getSharedAgencyProposal", start);
  const segment = engine.slice(start, end);
  assert.match(segment, /eq\(agencyProposals\.status, "accepted"\)/);
  assert.match(segment, /confirmationNote\.length < 12/);
  assert.match(segment, /mode: "managed-client"/);
  assert.match(segment, /stage: "active"/);
  assert.match(segment, /business ID .* evidence, opportunities and history were retained/i);
  assert.match(segment, /source: acceptedProposal[\s\S]*: "operator-confirmation"/);
  assert.doesNotMatch(segment, /operator-confirmation:\$\{confirmationNote\}/);
  assert.doesNotMatch(segment, /insert\(businesses\)|growthPolicies|executionWorkflows|dispatchExecution/);
});

test("v9.41 public proposal is private-by-default and does not render evidence values", () => {
  const page = read("app/proposal/[token]/page.tsx");
  const response = read("app/proposal/[token]/proposal-response.tsx");
  assert.match(page, /robots: \{ index: false, follow: false \}/);
  assert.match(page, /referrer: "no-referrer"/);
  assert.match(page, /referrerPolicy="no-referrer"/);
  assert.match(page, /rel="noreferrer"/);
  assert.match(page, /Evidence receipt/);
  assert.doesNotMatch(page, /claim\.value|EvidenceLine[\s\S]*value:/);
  assert.match(response, /does not authorize payment, website changes/);
  assert.match(response, /Separate service,[\s\S]*payment,[\s\S]*access and implementation approvals/);
});

test("v9.41 Agency UI exposes classification, catalog, immutable proposal and explicit conversion", () => {
  const app = read("app/agency-sales-pipeline.tsx");
  const commandCenter = read("app/agency-god-mode.tsx");
  assert.match(app, /Agency Sales Pipeline · v\{state\.engineVersion\}/);
  assert.match(app, /Prospect → evidence-backed proposal → managed client/);
  assert.match(app, /No service catalog items yet/);
  assert.match(app, /Bind current actions to explicit commercial scope/);
  assert.match(app, /Prospect proposal: only public direct observations/);
  assert.match(app, /Hash-bound commercial receipts/);
  assert.match(app, /Replace review link/);
  assert.match(app, /Convert to managed client/);
  assert.match(commandCenter, /<AgencySalesPipeline/);
  for (const filter of ["prospect", "managed-client", "unclassified", "proposal-accepted"]) {
    assert.match(commandCenter, new RegExp(`"?${filter}"?`));
  }
});

test("v9.41 API commands separate authenticated control from public response", () => {
  const agencyRoute = read("app/api/agency/sales/route.ts");
  const publicRoute = read("app/api/proposals/respond/route.ts");
  for (const command of [
    "mark-prospect",
    "save-service",
    "create-proposal",
    "issue-proposal",
    "withdraw-proposal",
    "convert-client",
  ]) {
    assert.match(agencyRoute, new RegExp(command));
  }
  assert.match(agencyRoute, /Cache-Control": "no-store"/);
  assert.match(publicRoute, /submitAgencyProposalResponse/);
  assert.doesNotMatch(publicRoute, /convertProspectToManagedClient|issueAgencyProposal|withdrawAgencyProposal/);
});

test("v9.41 sales lifecycle events enter the canonical signed-webhook path", () => {
  const registry = read("growth-os-core/packages/event-system/runtime.mjs");
  const contract = read("lib/public-api-contract.ts");
  const delivery = read("lib/webhook-delivery.ts");
  for (const event of [
    "business.lifecycle_updated",
    "prospect.converted",
    "agency.service_catalog_updated",
    "proposal.created",
    "proposal.sent",
    "proposal.accepted",
    "proposal.declined",
    "proposal.withdrawn",
  ]) {
    const pattern = new RegExp(event.replaceAll(".", "\\."));
    assert.match(registry, pattern);
    assert.match(contract, pattern);
  }
  assert.match(delivery, /business-marked-prospect/);
  assert.match(delivery, /prospect-converted-to-managed-client/);
  assert.match(delivery, /agency-proposal-link-rotated/);
  assert.match(delivery, /agency-proposal-withdrawn/);
});

test("v9.41 docs preserve public evidence, price, execution and deployment truth", () => {
  const docs = read("docs/AGENCY_SALES_PIPELINE.md");
  const currentNotes = read("docs/current/RELEASE-NOTES.md");
  assert.match(docs, /One Digital Twin/);
  assert.match(docs, /public-evidence-only/i);
  assert.match(docs, /never derives agency price from expected value/i);
  assert.match(docs, /does not.*Growth Action was approved/is);
  assert.match(docs, /does not claim that the migration or hosted application has been deployed/i);
  assert.match(currentNotes, /existing Growth OS Agency Command Center/i);
});

test("rc.30 Scout convergence still contains no sales-pipeline authority", () => {
  const config = JSON.parse(read("product.config.json"));
  assert.equal(config.unifiedVersion, JSON.parse(read("package.json")).version);
  assert.match(config.extensionRuntimeVersion, /^\d+\.\d+\.\d+\.\d+$/);
  const scout = read("background.js");
  assert.doesNotMatch(
    scout,
    /agency_proposals|agency_service_catalog|business_lifecycle_profiles|\/api\/agency\/sales|\/proposal\//,
  );
});
