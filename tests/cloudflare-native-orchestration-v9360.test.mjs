import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const moduleUrl = pathToFileURL(path.join(root, "lib/cloudflare-orchestration.ts")).href;

function runModuleScript(script) {
  const run = spawnSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e", script], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
}

test("v9.36 persists a separate immutable dispatch/failure ledger in schema, bootstrap and migration", () => {
  for (const source of [read("db/schema.ts"), [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n'), read("drizzle/0030_cloudflare_native_orchestration.sql")]) {
    assert.match(source, /orchestration_dispatches/);
    assert.match(source, /dispatch_fingerprint/);
    assert.match(source, /native_instance_id/);
    assert.match(source, /coordinator_key/);
    assert.match(source, /expected_attempt_number/);
    assert.match(source, /queue_attempt_count/);
    assert.match(source, /orchestration_dispatch_idempotency_idx/);
    assert.match(source, /orchestration_dispatch_native_instance_idx/);
  }
});

test("v9.36 dispatch identity is deterministic and tamper-evident without carrying secrets", () => {
  runModuleScript(String.raw`
    import assert from 'node:assert/strict';
    import { createExecutionDispatchEnvelope, validateExecutionDispatchEnvelope, verifyExecutionDispatchFingerprint } from ${JSON.stringify(moduleUrl)};
    const input={workspaceId:'ws_1',businessId:'biz_1',workflowId:'workflow:biz_1:act_1:hash',actionId:'act_1',actionType:'website.release.activate',actionContractHash:'a'.repeat(64),authorizationRunId:'auth_1',authorizationSnapshotHash:'b'.repeat(64),connectorId:'growth-os-managed-site',correlationId:'corr_1',workflowIdempotencyKey:'workflow:idem',expectedAttemptNumber:1,requestedBy:'operator@example.test'};
    const one=await createExecutionDispatchEnvelope({...input,requestedAt:'2026-08-17T10:00:00Z'});
    const two=await createExecutionDispatchEnvelope({...input,requestedAt:'2026-08-17T11:00:00Z'});
    assert.equal(one.dispatchId,two.dispatchId);
    assert.equal(one.nativeInstanceId,two.nativeInstanceId);
    assert.equal(one.dispatchFingerprint,two.dispatchFingerprint);
    assert.equal(one.dispatchIdempotencyKey,two.dispatchIdempotencyKey);
    assert.equal((await verifyExecutionDispatchFingerprint(one)).workflowId,input.workflowId);
    assert.equal(validateExecutionDispatchEnvelope(one).coordinatorKey,'business:ws_1:biz_1');
    await assert.rejects(()=>verifyExecutionDispatchFingerprint({...one,actionId:'act_substituted'}),/fingerprint|immutable action lock/i);
    assert.throws(()=>validateExecutionDispatchEnvelope({...one,apiKey:'stolen'}),/credential-like/i);
    assert.throws(()=>validateExecutionDispatchEnvelope({...one,coordinatorKey:'business:ws_other:biz_1'}),/coordinator key/i);
    assert.equal(JSON.stringify(one).includes('password'),false);
  `);
});

test("v9.36 coordinator decisions serialize a business and make at-least-once redelivery idempotent", () => {
  runModuleScript(String.raw`
    import assert from 'node:assert/strict';
    import { createExecutionDispatchEnvelope, evaluateCoordinatorClaim } from ${JSON.stringify(moduleUrl)};
    const base={workspaceId:'ws',businessId:'biz',workflowId:'wf',actionId:'act',actionType:'gbp.post.publish',actionContractHash:'a'.repeat(64),authorizationRunId:'auth',authorizationSnapshotHash:'b'.repeat(64),connectorId:'google-business-profile',correlationId:'corr',workflowIdempotencyKey:'idem',expectedAttemptNumber:1,requestedBy:'owner',requestedAt:'2026-08-17T10:00:00Z'};
    const envelope=await createExecutionDispatchEnvelope(base);
    const accepted=evaluateCoordinatorClaim({envelope,now:'2026-08-17T10:00:00Z'});
    assert.equal(accepted.state,'accepted'); assert.ok(accepted.active);
    assert.equal(evaluateCoordinatorClaim({envelope,active:accepted.active,now:'2026-08-17T10:01:00Z'}).state,'replay');
    const other=await createExecutionDispatchEnvelope({...base,workflowId:'wf_2',actionId:'act_2',actionContractHash:'c'.repeat(64)});
    assert.equal(evaluateCoordinatorClaim({envelope:other,active:accepted.active,now:'2026-08-17T10:01:00Z'}).state,'busy');
    assert.equal(evaluateCoordinatorClaim({envelope:other,active:{...accepted.active,leaseExpiresAt:'2026-08-17T09:59:00Z'},now:'2026-08-17T10:01:00Z'}).state,'accepted');
    const receipt={...accepted.active,status:'completed',completedAt:'2026-08-17T10:02:00Z'};
    assert.equal(evaluateCoordinatorClaim({envelope,receipt,now:'2026-08-17T10:03:00Z'}).state,'duplicate');
    assert.equal(evaluateCoordinatorClaim({envelope,receipt:{...receipt,dispatchFingerprint:'different'},now:'2026-08-17T10:03:00Z'}).state,'conflict');
  `);
});

test("v9.36 reports binding readiness honestly and retries only D1-classified safe failures", () => {
  runModuleScript(String.raw`
    import assert from 'node:assert/strict';
    import { orchestrationBindingHealth, classifyDispatchOutcome } from ${JSON.stringify(moduleUrl)};
    assert.deepEqual(orchestrationBindingHealth({}).mode,'d1-fallback');
    const health=orchestrationBindingHealth({queue:{send(){}},workflow:{create(){}},coordinator:{getByName(){}}});
    assert.equal(health.nativeReady,true); assert.equal(health.mode,'cloudflare-native');
    assert.deepEqual(classifyDispatchOutcome({workflowState:'failed',retrySafety:'safe-auto',attemptCount:1,maxAttempts:3}),{status:'retrying',retryable:true,terminal:false});
    assert.equal(classifyDispatchOutcome({workflowState:'failed',retrySafety:'reconcile-required',attemptCount:1,maxAttempts:1}).retryable,false);
    assert.equal(classifyDispatchOutcome({workflowState:'dead-letter',retrySafety:'safe-auto',attemptCount:3,maxAttempts:3}).status,'dead-letter');
    assert.equal(classifyDispatchOutcome({workflowState:'succeeded',retrySafety:'safe-auto',attemptCount:1,maxAttempts:3}).status,'completed');
  `);
});

test("v9.36 Worker exports Queue, Workflow and one named Durable Object coordinator per business", () => {
  const worker = read("worker/orchestration.ts");
  const entry = read("worker/index.ts");
  assert.match(worker, /class BusinessCoordinator extends DurableObject/);
  assert.match(worker, /class GrowthActionWorkflow extends WorkflowEntrypoint/);
  assert.match(worker, /BUSINESS_COORDINATOR\.getByName\(envelope\.coordinatorKey\)/);
  assert.match(worker, /this\.ctx\.storage\.transaction/);
  assert.match(worker, /txn\.setAlarm/);
  assert.match(worker, /message\.retry/);
  assert.match(worker, /message\.ack/);
  assert.match(worker, /GROWTH_ACTION_WORKFLOW\.create/);
  assert.match(worker, /recoverExistingWorkflowInstance/);
  assert.match(worker, /executeOrchestrationDispatchAttempt/);
  assert.match(worker, /bounded safe retry backoff/);
  assert.match(worker, /renew business coordinator lease/);
  assert.doesNotMatch(worker, /evaluatePolicyAuthorization|refreshConnectorCapabilityFramework|runPrimaryAIText/);
  assert.match(entry, /async queue\(/);
  assert.match(entry, /export \{ BusinessCoordinator, GrowthActionWorkflow \}/);
});

test("v9.36 Cloudflare configuration declares Workflow, Queue plus DLQ, Durable Object migration and tracing", () => {
  const config = read("vite.config.ts");
  for (const token of ["GROWTH_ACTION_WORKFLOW", "growth-os-action-v936", "EXECUTION_QUEUE", "growth-os-execution-v936", "growth-os-execution-v936-dlq", "BUSINESS_COORDINATOR", "BusinessCoordinator", "new_sqlite_classes", "traces"]) {
    assert.match(config, new RegExp(token.replaceAll("-", "\\-")));
  }
  assert.match(config, /max_retries: 5/);
  assert.match(config, /compatibility_date: "2026-08-17"/);
});

test("v9.36 server bridge locks every dispatch back to D1 and uses an explicit fallback", () => {
  const product = read("lib/product-data.ts");
  const route = read("app/api/workflows/route.ts");
  assert.match(product, /dispatchExecutionWorkflow/);
  assert.match(product, /env\.EXECUTION_QUEUE\.send\(storedEnvelope/);
  assert.match(product, /mode: "d1-fallback"/);
  assert.match(product, /mode: "cloudflare-native"/);
  assert.match(product, /dispatch\.actionContractHash === envelope\.actionContractHash/);
  assert.match(product, /workflow\.authorizationSnapshotHash === envelope\.authorizationSnapshotHash/);
  assert.match(product, /workflow\.idempotencyKey === envelope\.workflowIdempotencyKey/);
  assert.match(product, /workspace\.ownerEmail/);
  assert.match(product, /recoverExpiredExecutionLeases/);
  assert.match(product, /executeWorkflowOnce\(resolved\.workspace\.ownerEmail/);
  assert.match(product, /The safe retry remains operator-controlled because Cloudflare native bindings are unavailable/);
  assert.match(route, /operation === "execute-once"[\s\S]*dispatchExecutionWorkflow/);
  assert.doesNotMatch(route, /operation === "execute-once"[\s\S]{0,120}executeWorkflowOnce/);
});

test("v9.36 projects dispatch receipts into the Digital Twin and exposes operator recovery without claiming deployment", () => {
  const canonical = read("lib/canonical-evidence.ts");
  const app = read("app/growth-os-app.tsx");
  assert.match(canonical, /latestResolvedFact\(resolved, "execution\.orchestration\.dispatch"\)/);
  assert.match(canonical, /orchestrationMatchesCurrentWorkflow/);
  assert.match(canonical, /orchestration: orchestrationMatchesCurrentWorkflow/);
  assert.match(app, /Cloudflare-Native Execution Orchestration · v9\.36/);
  assert.match(app, /Dispatch governed execution/);
  assert.match(app, /D1 fallback/);
  assert.match(app, /Re-queue immutable workflow/);
  assert.match(app, /I reconciled the external connector/);
  assert.match(app, /Binding readiness is evaluated when execution is dispatched/);
  assert.doesNotMatch(app, /Cloudflare resources deployed|production resources active/i);
});

test("v9.36 orchestration lifecycle enters the canonical event registry while Scout stays a thin browser runtime", () => {
  const events = read("growth-os-core/packages/event-system/runtime.mjs");
  for (const event of ["workflow.orchestration_queued", "workflow.orchestration_claimed", "workflow.orchestration_started", "workflow.orchestration_retrying", "workflow.orchestration_waiting_human", "workflow.orchestration_completed", "workflow.orchestration_failed", "workflow.orchestration_dead_lettered"]) {
    assert.match(events, new RegExp(event.replaceAll(".", "\\.")));
  }
  for (const file of ["background.js"]) {
    const scout = read(file);
    assert.doesNotMatch(scout, /GROWTH_ACTION_WORKFLOW|BUSINESS_COORDINATOR|growth-os-execution-v936|Cloudflare Workflow/);
  }
});

test("v9.36 artifact validation accepts a Worker with required named Cloudflare exports plus default", () => {
  const validator = read("scripts/validate-artifact.sh");
  const loader = read("tests/support/cloudflare-worker-loader.mjs");
  assert.match(validator, /\[\^}\]\*\\b\\w\+\\s\+as\\s\+default/);
  assert.match(loader, /export class DurableObject/);
  assert.match(loader, /export class WorkflowEntrypoint/);
});
