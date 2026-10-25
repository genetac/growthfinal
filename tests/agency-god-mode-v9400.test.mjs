import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const contractUrl = pathToFileURL(
  path.join(root, "lib/agency-command-center-contract.ts"),
).href;

function runContract(script) {
  const run = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "--input-type=module", "-e", script],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(run.status, 0, run.stderr || run.stdout);
}

test("v9.40 persists durable workspace batches and per-business item receipts", () => {
  for (const source of [
    read("db/schema.ts"),
    [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n'),
    read("drizzle/0034_agency_god_mode.sql"),
  ]) {
    assert.match(source, /agency_batches/);
    assert.match(source, /agency_batch_items/);
    assert.match(source, /agency_batch_workspace_idempotency_idx/);
    assert.match(source, /agency_batch_item_batch_business_idx/);
    assert.match(source, /agency_batch_item_due_idx/);
    assert.match(source, /agency_batch_item_lease_idx/);
    assert.match(source, /request_hash/);
    assert.match(source, /result_json/);
  }
});

test("v9.40 health is calculated only from a real baseline and never fills missing state", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    assert.equal(c.AGENCY_GOD_MODE_VERSION,'9.63');
    const missing=c.calculateAgencyHealth({hasBaseline:false,visibility:90,website:80,local:70,authority:60});
    assert.equal(missing.score,null); assert.equal(missing.measuredDimensions,0);
    const real=c.calculateAgencyHealth({hasBaseline:true,visibility:80,website:60,local:40,authority:20,evidenceCoveragePercent:75});
    assert.equal(real.score,50); assert.equal(real.coveragePercent,75); assert.equal(real.measuredDimensions,4);
  `);
});

test("v9.40 portfolio filters are deterministic and economics-aware", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    const value=c.normalizeAgencyExpectedValue({low:900,high:1800,currency:'eur',basis:'owner economics'});
    const flags=c.buildAgencyPortfolioFlags({expectedValue:value,priorityScore:82,confidence:88,risk:.12,effort:.25,policyDecision:'approval-required',workflowState:'not-queued',workflowAuthorizationDecision:'',verificationStatus:'not-requested',criticalRegressionCount:0,hasWebsite:false,gbpConnected:false,hasMeasurement:false,actionBlocked:false,waitingReason:''});
    for (const flag of ['high-value','quick-win','needs-approval','website-missing','gbp-disconnected','no-measurement']) assert.equal(flags.includes(flag),true,flag);
    assert.equal(flags.includes('ready-to-queue'),false);
    const ready=c.buildAgencyPortfolioFlags({expectedValue:value,priorityScore:82,confidence:88,risk:.12,effort:.25,policyDecision:'eligible-after-approval',workflowState:'not-queued',workflowAuthorizationDecision:'',verificationStatus:'verified',criticalRegressionCount:0,hasWebsite:true,gbpConnected:true,hasMeasurement:true,actionBlocked:false,waitingReason:''});
    assert.equal(ready.includes('ready-to-queue'),true);
  `);
});

test("v9.40 marketplace sorting and batch retry delays are stable", () => {
  runContract(`
    import assert from 'node:assert/strict';
    const c=await import(${JSON.stringify(contractUrl)});
    const rows=[
      {businessName:'Zeta',priorityScore:70,expectedValue:{low:0,high:900,currency:'EUR',basis:''}},
      {businessName:'Alpha',priorityScore:80,expectedValue:{low:0,high:500,currency:'EUR',basis:''}},
      {businessName:'Beta',priorityScore:80,expectedValue:{low:0,high:1500,currency:'EUR',basis:''}},
    ].sort(c.compareAgencyMarketplaceRows);
    assert.deepEqual(rows.map(x=>x.businessName),['Beta','Alpha','Zeta']);
    assert.equal(c.agencyBatchRetryDelaySeconds(1),60);
    assert.equal(c.agencyBatchRetryDelaySeconds(2),300);
  `);
});

test("v9.40 portfolio projection applies workspace and member business scope before aggregation", () => {
  const engine = read("lib/agency-command-center.ts");
  assert.match(engine, /assertRequestPermission\(request, "read"\)/);
  assert.match(engine, /access\.businessIds === null/);
  assert.match(engine, /businesses\.workspaceId/);
  assert.match(engine, /latestByBusiness\(compilerRows\)/);
  assert.match(engine, /nextBestActionId/);
  assert.match(engine, /hasBaseline: Boolean\(scan\)/);
  assert.match(engine, /addressableValueByCurrency/);
  assert.match(engine, /visibleBatchRows/);
  assert.match(engine, /requestedBusinessIdsJson/);
  assert.match(engine, /every\(\(businessId\) => allowedBusinessIds\.has\(businessId\)\)/);
  assert.doesNotMatch(engine, /industryAverage|estimatedIndustry|syntheticHealth/);
});

test("v9.40 current execution state is exact-contract bound and first-party measurements count", () => {
  const engine = read("lib/agency-command-center.ts");
  assert.match(engine, /providerMeasurements\.businessId/);
  assert.match(engine, /\[\.\.\.metricRows, \.\.\.providerMeasurementRows\]/);
  assert.match(engine, /lockedActionContractFromRow\(action\)/);
  assert.match(engine, /hashLockedObject/);
  assert.match(engine, /row\.actionContractHash === actionContractHash/);
});

test("v9.40 opportunity marketplace contains only each business current compiler run", () => {
  const engine = read("lib/agency-command-center.ts");
  assert.match(engine, /currentRunIds/);
  assert.match(engine, /growthOpportunities\.compilerRunId/);
  assert.match(engine, /growthActions\.compilerRunId/);
  assert.match(engine, /isNextBest: compiler\?\.nextBestOpportunityId === opportunity\.id/);
  assert.match(engine, /sort\(compareAgencyMarketplaceRows\)/);
});

test("v9.40 batch creation is exact, permission-scoped and atomically persisted", () => {
  const engine = read("lib/agency-command-center.ts");
  assert.match(engine, /businessIds\.length > 100/);
  assert.match(engine, /assertBatchPermission/);
  assert.match(engine, /AGENCY_BATCH_OPERATION_CATALOG\[operation\]\.permission/);
  assert.match(engine, /requestHash = await sha256Hex/);
  assert.match(engine, /already bound to a different operation or business set/);
  assert.match(engine, /getDb\(\)\.batch\(\[/);
  assert.match(engine, /insert\(agencyBatches\)/);
  assert.match(engine, /insert\(agencyBatchItems\)/);
});

test("v9.40 safe operations reuse existing engines and never mass-approve or dispatch", () => {
  const engine = read("lib/agency-command-center.ts");
  const start = engine.indexOf("async function runAgencyBatchItem");
  const end = engine.indexOf("export async function processAgencyBatchQueue", start);
  const segment = engine.slice(start, end);
  assert.match(segment, /compileNextBestAction/);
  assert.match(segment, /evaluateCurrentActionPolicy/);
  assert.match(segment, /runBusinessMonitoringCycleIfDue/);
  assert.match(segment, /enqueueCurrentActionWorkflow/);
  assert.match(segment, /executionDispatched: false/);
  assert.doesNotMatch(segment, /decideCurrentActionApproval|dispatchExecutionWorkflow|executeWorkflowOnce|publish|rollback/);
});

test("v9.40 processor uses atomic leases, bounded retries, recovery and compact terminal receipts", () => {
  const engine = read("lib/agency-command-center.ts");
  assert.match(engine, /leaseToken = id\("agency_lease"\)/);
  assert.match(engine, /eq\(agencyBatchItems\.status, "queued"\)/);
  assert.match(engine, /leaseExpiresAt: new Date/);
  assert.match(engine, /recoverExpiredAgencyBatchLeases/);
  assert.match(engine, /agencyBatchRetryDelaySeconds/);
  assert.match(engine, /claimed\.attemptCount >= claimed\.maxAttempts/);
  assert.match(engine, /status: exhausted \? "failed" : "queued"/);
  assert.match(engine, /resultJson: JSON\.stringify\(outcome\.result\)/);
});

test("v9.40 cancellation cannot destructively interrupt an already leased item", () => {
  const engine = read("lib/agency-command-center.ts");
  const start = engine.indexOf("export async function cancelAgencyBatch");
  const end = engine.indexOf("export async function retryAgencyBatch", start);
  const segment = engine.slice(start, end);
  assert.match(segment, /status: "cancelled"/);
  assert.match(segment, /eq\(agencyBatchItems\.status, "queued"\)/);
  assert.doesNotMatch(segment, /eq\(agencyBatchItems\.status, "running"\)/);
});

test("v9.40 Worker scheduler advances webhooks and a bounded agency batch slice", () => {
  const worker = read("worker/index.ts");
  assert.match(worker, /deliverDueWebhooks\(50\)/);
  assert.match(worker, /processAgencyBatchQueue\(\{ limit: 10 \}\)/);
  assert.match(worker, /Promise\.all/);
  assert.match(read("vite.config.ts"), /crons: \["\* \* \* \* \*"\]/);
});

test("v9.40 UI exposes portfolio filters, selection, batches, failures and marketplace", () => {
  const app = read("app/agency-god-mode.tsx");
  const shell = read("app/growth-os-app.tsx");
  assert.match(shell, /const workspaceNavItems[\s\S]*\["agency", "Portfolio", "⌘"\]/);
  assert.doesNotMatch(shell, /const expertNavItems|const simpleNavItems/);
  assert.match(shell, /<AgencyGodMode/);
  assert.match(app, /See what needs attention and what should happen next/);
  assert.match(app, /Known addressable monthly range/);
  assert.match(app, /Cross-business command center/);
  assert.match(app, /Failure \/ regression center/);
  assert.match(app, /Create durable batch/);
  assert.match(app, /Opportunity marketplace/);
  assert.match(app, /No economics profile/);
  assert.match(app, /batchPolicy\.permission === "approve" \? canApprove : canOperate/);
});

test("v9.40 canonical agency lifecycle events enter signed webhooks", () => {
  const registry = read("growth-os-core/packages/event-system/runtime.mjs");
  const contract = read("lib/public-api-contract.ts");
  const delivery = read("lib/webhook-delivery.ts");
  for (const event of [
    "agency.batch_created",
    "agency.batch_completed",
    "agency.batch_completed_with_errors",
    "agency.batch_item_failed",
  ]) {
    const pattern = new RegExp(event.replaceAll(".", "\\."));
    assert.match(registry, pattern);
    assert.match(contract, pattern);
  }
  assert.match(delivery, /agency-batch-created/);
  assert.match(delivery, /agency-batch-completed-with-errors/);
});

test("v9.40 documentation preserves policy, execution, economics and deployment truth", () => {
  const docs = read("docs/AGENCY_GOD_MODE.md");
  const currentNotes = read("docs/current/RELEASE-NOTES.md");
  assert.match(docs, /There is no mass-approval operation/);
  assert.match(docs, /There is no batch connector-dispatch operation/);
  assert.match(docs, /Expected value is displayed only when/i);
  assert.match(
    docs,
    /does not claim that the D1\s+migration or hosted Worker cron has been deployed/i,
  );
  assert.match(currentNotes, /existing Growth OS agency layer/i);
  assert.match(currentNotes, /Raw evidence never crosses business scope/i);
});

test("rc.30 converges Scout scope without embedding the server agency batch engine", () => {
  const config = JSON.parse(read("product.config.json"));
  assert.match(config.extensionRuntimeVersion, /^\d+\.\d+\.\d+\.\d+$/);
  const scout = read("background.js");
  assert.match(scout, /operatorAccountV1/);
  assert.match(scout, /processScoutAgencyQueueV3000/);
  assert.doesNotMatch(
    scout,
    /agency_batches|agency_batch_items|processAgencyBatchQueue|\/api\/agency/,
  );
});
