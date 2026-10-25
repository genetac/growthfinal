import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  assertProgramVerificationEligibility,
  assertProgramVerificationSafety,
  compileProgramVerificationReceipt,
  computeProgramCommitmentVerificationProgress,
  PROGRAM_VERIFICATION_BOUNDARY,
} from "../lib/program-verification-receipts.ts";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

function commitment(overrides = {}) {
  return {
    id: "commitment_1", programId: "program_1", businessId: "business_1", sourceId: "source_1",
    kind: "approved-plan", workstream: "website", title: "Improve booking path", description: "Improve booking path",
    deliverableType: "website-improvement", required: true, minimumQuantity: 1, unit: "item", priority: "P0", state: "awaiting-verification",
    earliestStartAt: null, targetStartAt: null, targetEndAt: null, deadlineAt: null, dependencyIdsJson: "[]", accessRequirementsJson: "[]",
    evidenceRequirementsJson: "[]", successMetricKeysJson: '["bookings"]', executionPolicy: "canonical-growth-action-only",
    verificationPolicy: "human-review-and-independent-observation-before-complete", createdAt: "2026-08-20T00:00:00Z", updatedAt: "2026-08-20T00:00:00Z",
    ...overrides,
  };
}
function compilation(overrides = {}) {
  return {
    id: "comp_1", workspaceId: "workspace_1", businessId: "business_1", programId: "program_1", commitmentId: "commitment_1",
    opportunityId: "opp_1", compilerRunId: "run_1", actionId: "action_1", actionType: "website.conversion.optimize", actionContractHash: "a".repeat(64),
    bindingHash: "b".repeat(64), executionWindow: "now", planningPriorityScore: 90, evidenceClaimIds: ["claim_1"], actionSnapshot: {},
    compiledBy: "owner", compiledAt: "2026-08-20T01:00:00Z", status: "compiled", boundary: "compiled only", ...overrides,
  };
}
function workflow(overrides = {}) {
  return { id: "workflow_1", businessId: "business_1", actionId: "action_1", actionType: "website.conversion.optimize", actionContractHash: "a".repeat(64), authorizationSnapshotHash: "auth_1", state: "succeeded", completedAt: "2026-08-20T02:00:00Z", ...overrides };
}
function verification(overrides = {}) {
  return { id: "verify_1", businessId: "business_1", workflowId: "workflow_1", executionAttemptId: "execution_1", actionId: "action_1", actionContractHash: "a".repeat(64), authorizationSnapshotHash: "auth_1", status: "verified", measurement: { status: "collecting" }, evidenceClaimIds: ["claim_verify"], checkedAt: "2026-08-20T02:05:00Z", ...overrides };
}
function attempt(overrides = {}) {
  return { id: "attempt_1", receiptId: "verify_1", workflowId: "workflow_1", businessId: "business_1", attemptNumber: 1, status: "verified", observationHash: "c".repeat(64), evidenceClaimIds: ["claim_observation"], completedAt: "2026-08-20T02:05:00Z", ...overrides };
}

test("Phase 7 mints Program proof only from exact independent VERIFIED execution proof", async () => {
  assertProgramVerificationEligibility({ commitment: commitment(), compilation: compilation(), workflow: workflow(), verificationReceipt: verification(), verificationAttempt: attempt() });
  const receipt = await compileProgramVerificationReceipt({ workspaceId: "workspace_1", actor: "owner", commitment: commitment(), compilation: compilation(), workflow: workflow(), verificationReceipt: verification(), verificationAttempt: attempt() });
  assert.equal(receipt.verifiedUnits, 1);
  assert.equal(receipt.actionId, "action_1");
  assert.equal(receipt.verificationReceiptId, "verify_1");
  assert.equal(receipt.verificationObservationHash, "c".repeat(64));
  assert.equal(receipt.receiptHash.length, 64);
  assert.match(receipt.boundary, /workflow success/i);
});

test("Phase 7 rejects workflow success, mismatched hashes, and non-verified observation as completion proof", () => {
  assert.throws(() => assertProgramVerificationEligibility({ commitment: commitment(), compilation: compilation(), workflow: workflow(), verificationReceipt: verification({ status: "pending" }), verificationAttempt: attempt() }), /VERIFIED/i);
  assert.throws(() => assertProgramVerificationEligibility({ commitment: commitment(), compilation: compilation(), workflow: workflow({ actionContractHash: "d".repeat(64) }), verificationReceipt: verification(), verificationAttempt: attempt() }), /hash/i);
  assert.throws(() => assertProgramVerificationEligibility({ commitment: commitment(), compilation: compilation(), workflow: workflow(), verificationReceipt: verification(), verificationAttempt: attempt({ observationHash: "" }) }), /observation hash/i);
});

test("Phase 7 workflow success alone becomes awaiting-verification and never completed", () => {
  const progress = computeProgramCommitmentVerificationProgress({ commitment: commitment(), receipts: [], currentVerificationReceipts: [], workflowSucceededWithoutVerifiedReceipt: true });
  assert.equal(progress.state, "awaiting-verification");
  assert.equal(progress.complete, false);
  assert.equal(progress.verifiedUnits, 0);
  assertProgramVerificationSafety(progress);
});

test("Phase 7 quantity commitments count distinct verified canonical actions only", async () => {
  const c = commitment({ minimumQuantity: 3 });
  const r1 = await compileProgramVerificationReceipt({ workspaceId: "workspace_1", actor: "owner", commitment: c, compilation: compilation(), workflow: workflow(), verificationReceipt: verification(), verificationAttempt: attempt() });
  const r1Duplicate = { ...r1, id: "duplicate_attempt_same_action", verificationAttemptId: "attempt_2", verifiedAt: "2026-08-20T02:06:00Z" };
  const r2 = { ...r1, id: "program-verification:comp_2:action_2", compilationId: "comp_2", actionId: "action_2", verificationReceiptId: "verify_2", verificationAttemptId: "attempt_3", verifiedAt: "2026-08-20T03:00:00Z" };
  const progress = computeProgramCommitmentVerificationProgress({
    commitment: c,
    receipts: [r1, r1Duplicate, r2],
    currentVerificationReceipts: [
      { id: "verify_1", actionId: "action_1", actionContractHash: "a".repeat(64), status: "verified", measurement: { status: "collecting" } },
      { id: "verify_2", actionId: "action_2", actionContractHash: "a".repeat(64), status: "verified", measurement: { status: "observed" } },
    ],
  });
  assert.equal(progress.verifiedUnits, 2);
  assert.equal(progress.remainingUnits, 1);
  assert.equal(progress.complete, false);
  assert.equal(progress.state, "partially-verified");
  assert.equal(progress.measurement.status, "mixed");
});

test("Phase 7 verification regression removes current progress instead of preserving stale completion", async () => {
  const r1 = await compileProgramVerificationReceipt({ workspaceId: "workspace_1", actor: "owner", commitment: commitment(), compilation: compilation(), workflow: workflow(), verificationReceipt: verification(), verificationAttempt: attempt() });
  const completed = computeProgramCommitmentVerificationProgress({ commitment: commitment(), receipts: [r1], currentVerificationReceipts: [{ id: "verify_1", actionId: "action_1", actionContractHash: "a".repeat(64), status: "verified", measurement: { status: "observed" } }] });
  assert.equal(completed.complete, true);
  const regressed = computeProgramCommitmentVerificationProgress({ commitment: commitment({ state: "completed" }), receipts: [r1], currentVerificationReceipts: [{ id: "verify_1", actionId: "action_1", actionContractHash: "a".repeat(64), status: "failed", measurement: { status: "observed" } }], currentVerificationFailed: true });
  assert.equal(regressed.complete, false);
  assert.equal(regressed.verifiedUnits, 0);
  assert.equal(regressed.state, "verification-regressed");
  assert.equal(regressed.regressionDetected, true);
});

test("Phase 7 persists immutable Program verification receipts without creating a second execution or verification engine", () => {
  const schema = read("db/schema.ts");
  const bootstrap = [read('db/runtime-schema.ts'),read('db/runtime-schema-upgrades.ts')].join('\n');
  const migration = read("drizzle/0049_program_verification_receipts.sql");
  for (const source of [schema, bootstrap, migration]) {
    assert.match(source, /program_verification_receipts/);
    assert.match(source, /verification_observation_hash/);
    assert.match(source, /receipt_hash/);
    assert.match(source, /verified_units/);
  }
  assert.doesNotMatch(migration, /CREATE TABLE IF NOT EXISTS execution_workflows_v2|CREATE TABLE IF NOT EXISTS verification_receipts_v2/i);
});

test("Phase 7 wires execution success → awaiting verification → independent proof → Program reconciliation", () => {
  const product = read("lib/product-data.ts");
  assert.match(product, /markProgramCommitmentAwaitingVerificationForWorkflow/);
  assert.match(product, /reconcileProgramVerificationFromWorkflow/);
  assert.match(product, /reconcileProgramVerificationMeasurement/);
  assert.match(product, /Workflow success is not independent verification/);
  const state = read("lib/program-verification-state.ts");
  assert.match(state, /program\.commitment\.verification-gate/);
  assert.match(state, /program\.commitment\.verification\.receipt/);
  assert.match(state, /program\.commitment\.verification\.progress/);
  assert.match(state, /state: "awaiting-verification"/);
});

test("Phase 7 prevents duplicate scheduling while execution is waiting for proof", () => {
  const windows = read("lib/growth-program-execution-windows.ts");
  assert.match(windows, /awaiting-verification/);
  assert.match(windows, /do not schedule a duplicate action/i);
});

test("Phase 7 exposes Program verification state to phone operator without adding phone-side verification authority", () => {
  const mobile = read("app/mobile-operator-workspace.tsx");
  const api = read("app/api/program-verifications/route.ts");
  assert.match(mobile, /Program verification/);
  assert.match(mobile, /workflow success alone never completes/i);
  assert.match(mobile, /Open execution \/ verification in Full OS/);
  assert.match(api, /reconcileProgramVerificationFromWorkflow/);
  assert.doesNotMatch(mobile, /verifyProgramDirectly|completeProgramWithoutVerification/);
  assert.match(PROGRAM_VERIFICATION_BOUNDARY, /never proves causality/i);
});
