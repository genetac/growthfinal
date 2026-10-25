import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('v9.31 creates durable workflow/attempt/event/outbox/ingress persistence with idempotency and leases', () => {
  const schema = read('db/schema.ts');
  const migration = read('drizzle/0025_durable_workflow_orchestration.sql');
  const bootstrap = [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n');
  for (const source of [schema, migration, bootstrap]) {
    assert.match(source, /execution_workflows/);
    assert.match(source, /execution_attempts/);
    assert.match(source, /execution_events/);
    assert.match(source, /execution_outbox/);
    assert.match(source, /workflow_ingress_events/);
  }
  assert.match(schema, /idempotencyKey/);
  assert.match(schema, /leaseToken/);
  assert.match(schema, /leaseExpiresAt/);
  assert.match(schema, /authorizationSnapshotHash/);
  assert.match(schema, /correlationId/);
});

test('v9.31 workflow blueprint preserves the authorization gate and deterministic idempotency', () => {
  const moduleUrl = pathToFileURL(path.join(root, 'lib/workflow-orchestrator.ts')).href;
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { createWorkflowBlueprint } from ${JSON.stringify(moduleUrl)};
    const auth = {runId:'auth1',policyId:'p1',decision:'eligible-after-approval',autonomyLevel:3,actionId:'a1',actionContractHash:'hash1234567890abcdef',connectorRunId:'c1',connectorId:'growth-os-managed-site',approvalId:'ap1',futureAutomaticEligibility:false,gates:[],blockers:[],reasons:[],createdAt:'2026-08-16T00:00:00Z'};
    const base = {businessId:'b1',actionId:'a1',actionType:'website.release.activate',actionIdempotencyKey:'action:b1:activate:r1',actionContractHash:auth.actionContractHash,authorization:auth,authorizationSnapshotHash:'authhash',connectorMatchState:'ready',connectorId:'growth-os-managed-site',retrySafety:'safe-auto'};
    const one = createWorkflowBlueprint(base);
    const two = createWorkflowBlueprint(base);
    assert.equal(one.initialState,'queued');
    assert.equal(one.retrySafety,'safe-auto');
    assert.equal(one.maxAttempts,3);
    assert.equal(one.idempotencyKey,two.idempotencyKey);
    assert.equal(one.workflowId,two.workflowId);
    const manual = createWorkflowBlueprint({...base, authorization:{...auth,decision:'manual-only'}, connectorId:'manual-operator'});
    assert.equal(manual.initialState,'waiting-human');
    assert.equal(manual.retrySafety,'manual');
    assert.equal(manual.maxAttempts,1);
    assert.throws(()=>createWorkflowBlueprint({...base,authorization:{...auth,decision:'approval-required'}}),/cannot be queued/i);
    assert.throws(()=>createWorkflowBlueprint({...base,authorization:{...auth,decision:'blocked'}}),/cannot be queued/i);
  `;
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', script], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
});

test('v9.31 state machine retries only safe leases and requires reconciliation for ambiguous external writes', () => {
  const moduleUrl = pathToFileURL(path.join(root, 'lib/workflow-orchestrator.ts')).href;
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { assertWorkflowTransition, stateAfterLeaseExpiry, failedStateForAttempt } from ${JSON.stringify(moduleUrl)};
    assert.deepEqual(stateAfterLeaseExpiry({retrySafety:'safe-auto',attemptCount:1,maxAttempts:3}).state,'queued');
    assert.deepEqual(stateAfterLeaseExpiry({retrySafety:'reconcile-required',attemptCount:1,maxAttempts:1}).state,'waiting-human');
    assert.match(stateAfterLeaseExpiry({retrySafety:'reconcile-required',attemptCount:1,maxAttempts:1}).reason,/Reconcile/i);
    assert.equal(failedStateForAttempt({retrySafety:'safe-auto',attemptCount:3,maxAttempts:3}),'dead-letter');
    assert.equal(failedStateForAttempt({retrySafety:'safe-auto',attemptCount:1,maxAttempts:3}),'failed');
    assert.doesNotThrow(()=>assertWorkflowTransition('queued','running'));
    assert.doesNotThrow(()=>assertWorkflowTransition('running','dead-letter'));
    assert.throws(()=>assertWorkflowTransition('succeeded','running'),/not allowed/i);
  `;
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', script], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
});

test('v9.31 adapters reuse only existing exact execution surfaces and classify external ambiguity conservatively', () => {
  const moduleUrl = pathToFileURL(path.join(root, 'lib/execution-adapters.ts')).href;
  const script = String.raw`
    import assert from 'node:assert/strict';
    import { resolveExecutionAdapterPlan } from ${JSON.stringify(moduleUrl)};
    let plan = resolveExecutionAdapterPlan('growth-os-managed-site','website.release.activate');
    assert.equal(plan.supported,true); assert.equal(plan.retrySafety,'safe-auto'); assert.deepEqual(plan.requiredRefs,['releaseId']);
    plan = resolveExecutionAdapterPlan('wordpress','website.post.draft.create');
    assert.equal(plan.supported,true); assert.equal(plan.retrySafety,'reconcile-required'); assert.deepEqual(plan.requiredRefs,['deliveryJobId']);
    plan = resolveExecutionAdapterPlan('google-business-profile','gbp.post.publish');
    assert.equal(plan.supported,true); assert.equal(plan.retrySafety,'reconcile-required');
    plan = resolveExecutionAdapterPlan('google-business-profile','gbp.review.reply.publish');
    assert.equal(plan.supported,true); assert.equal(plan.retrySafety,'reconcile-required');
    plan = resolveExecutionAdapterPlan('wordpress','website.page.fix-h1');
    assert.equal(plan.supported,false); assert.equal(plan.operation,'unsupported');
    plan = resolveExecutionAdapterPlan('manual-operator','anything');
    assert.equal(plan.operation,'manual-handoff'); assert.equal(plan.retrySafety,'manual');
  `;
  const run = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', script], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
});

test('v9.31 executor consumes the stored authorization snapshot and never recomputes policy while executing', () => {
  const product = read('lib/product-data.ts');
  const start = product.indexOf('export async function executeWorkflowOnce');
  const end = product.indexOf('export async function updateExecutionWorkflowInput', start);
  assert.ok(start >= 0 && end > start);
  const segment = product.slice(start, end);
  assert.match(segment, /actionContractHash/);
  assert.match(segment, /leaseToken/);
  assert.match(segment, /executionAttempts/);
  assert.match(segment, /executeWorkflowAdapter/);
  assert.doesNotMatch(segment, /evaluatePolicyAuthorization|currentPolicyAuthorizationContext|refreshConnectorCapabilityFramework/);
  const adapterStart = product.indexOf('async function executeWorkflowAdapter');
  const adapterEnd = product.indexOf('export async function executeWorkflowOnce', adapterStart);
  const adapter = product.slice(adapterStart, adapterEnd);
  assert.match(adapter, /prepareManagedSiteRelease/);
  assert.match(adapter, /activateManagedSiteRelease/);
  assert.match(adapter, /rollbackManagedSiteRelease/);
  assert.match(adapter, /runDeliveryAction/);
  assert.match(adapter, /runGoogleBusinessProfilePostAction/);
  assert.match(adapter, /runGoogleBusinessProfileReviewReplyAction/);
  assert.doesNotMatch(adapter, /publishWordPressDraft\(/);
});

test('v9.31 refuses to persist credential-like execution input and preserves reconcile-before-retry', () => {
  const product = read('lib/product-data.ts');
  assert.match(product, /token\|secret\|password\|credential\|api\.\?key/i);
  assert.match(product, /Use the existing server-side connector credential store/);
  assert.match(product, /reconciliationRequired/);
  assert.match(product, /explicitly confirm reconciliation before retrying/i);
  assert.match(product, /possible external side-effect ambiguity/i);
});

test('v9.31 workflow API separates operate operations from execution/approval mutations', () => {
  const route = read('app/api/workflows/route.ts');
  assert.match(route, /enqueue-current/);
  assert.match(route, /execute-once/);
  assert.match(route, /complete-human/);
  assert.match(route, /request-rollback/);
  assert.match(route, /heartbeat/);
  assert.match(route, /privileged = new Set\(\["execute-once", "complete-human", "resume", "cancel", "request-rollback", "ack-outbox"\]\)/);
  assert.match(route, /privileged\.has\(operation\) \? "approve" : "operate"/);
});

test('v9.31 canonical evidence and Digital Twin v11 keep execution distinct from verification', () => {
  const workflow = read('lib/workflow-orchestrator.ts');
  const canonical = read('lib/canonical-evidence.ts');
  assert.match(workflow, /field: "execution\.workflow"/);
  assert.match(workflow, /field: "execution\.workflow\.event"/);
  assert.match(workflow, /not independent verification/i);
  assert.match(canonical, /latestResolvedFact\(resolved, "execution\.workflow"\)/);
  assert.match(canonical, /executionStaleForCurrentAction/);
  assert.match(canonical, /verificationRequired/);
  assert.match(canonical, /schemaVersion: 13/);
});

test('v9.31 Scout outbox persists scan-completion events and ACKs only after Growth OS server ingestion', () => {
  const scout = read('background.js');
  const app = read('app/hosted-prospect-queue.tsx');
  const ingest = read('app/api/workflows/events/route.ts');
  assert.match(scout, /SCOUT_WORKFLOW_OUTBOX_KEY_V9310/);
  assert.match(scout, /queueScoutWorkflowEventV9310\('scout\.scan\.completed'/);
  assert.match(scout, /growth-os-pull-outbox-v9310/);
  assert.match(scout, /growth-os-ack-outbox-v9310/);
  assert.match(app, /growth-os-pull-outbox-v9310/);
  assert.match(app, /fetch\("\/api\/workflows\/events"/);
  const postIndex = app.indexOf('fetch("/api/workflows/events"');
  const ackIndex = app.indexOf('growth-os-ack-outbox-v9310', postIndex);
  assert.ok(postIndex >= 0 && ackIndex > postIndex, 'Scout ACK must occur after server ingestion call');
  assert.match(ingest, /ingestScoutWorkflowEvents/);
  assert.doesNotMatch(scout, /\/api\/workflows(?:["'`/?]|$)/);
});

test('v9.31 adds lifecycle events and durable rollback intent without claiming rollback verification', () => {
  const runtime = read('growth-os-core/packages/event-system/runtime.mjs');
  const product = read('lib/product-data.ts');
  for (const event of ['workflow.queued','workflow.started','workflow.waiting_human','workflow.succeeded','workflow.failed','workflow.cancelled','workflow.rollback_requested','workflow.dead_lettered','workflow.lease_expired','outbox.acked','scout.event_received']) {
    assert.match(runtime, new RegExp(event.replaceAll('.', '\\.'), 'i'));
  }
  assert.match(product, /rollback intent recorded/i);
  assert.match(product, /no automatic rollback was executed/i);
});

test('v9.31 UI exposes durable workflow state but labels success as still needing verification', () => {
  const app = read('app/growth-os-app.tsx');
  assert.match(app, /Durable Workflow \+ Execution Orchestration · v9\.31/);
  assert.match(app, /Run one leased execution attempt/);
  assert.match(app, /Record manual execution/);
  assert.match(app, /Request rollback/);
  assert.match(app, /success ≠ verified postcondition|Independent verification/i);
});
