import type { CanonicalEvidenceInput } from "./canonical-evidence";

export const WORKFLOW_ENGINE_VERSION = "9.31" as const;
export const WORKFLOW_EXECUTION_BOUNDARY =
  "v9.31 durably coordinates an immutable authorized GrowthAction. A workflow consumes the stored v9.30 authorization snapshot and never silently recomputes policy. Workflow success means the execution step reported completion; it is not independent verification of the external postcondition. Formal verification receipts are deferred to the next phase.";

export type ExecutionWorkflowState =
  | "queued"
  | "running"
  | "waiting-human"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "rollback-requested"
  | "rolled-back"
  | "dead-letter";

export type WorkflowRetrySafety = "safe-auto" | "reconcile-required" | "manual";

export type AuthorizationSnapshot = {
  runId: string;
  policyId: string;
  decision: string;
  autonomyLevel: number;
  actionId: string;
  actionContractHash: string;
  connectorRunId: string;
  connectorId: string;
  approvalId: string;
  futureAutomaticEligibility: boolean;
  gates: unknown[];
  blockers: string[];
  reasons: string[];
  createdAt: string;
};

export type WorkflowBlueprint = {
  schemaVersion: 1;
  engineVersion: typeof WORKFLOW_ENGINE_VERSION;
  workflowId: string;
  correlationId: string;
  businessId: string;
  actionId: string;
  actionType: string;
  actionContractHash: string;
  authorizationRunId: string;
  authorizationSnapshotHash: string;
  connectorRunId: string;
  connectorId: string;
  idempotencyKey: string;
  initialState: ExecutionWorkflowState;
  retrySafety: WorkflowRetrySafety;
  maxAttempts: number;
  waitingReason: string;
  boundary: string;
};

export type WorkflowEvent = {
  workflowId: string;
  sequence: number;
  eventType: string;
  fromState: ExecutionWorkflowState | "";
  toState: ExecutionWorkflowState;
  actor: string;
  note: string;
  payload?: Record<string, unknown>;
  createdAt: string;
};

const executionEligible = new Set(["eligible-after-approval", "automatic-eligible"]);

export function createWorkflowBlueprint(input: {
  businessId: string;
  actionId: string;
  actionType: string;
  actionIdempotencyKey: string;
  actionContractHash: string;
  authorization: AuthorizationSnapshot;
  authorizationSnapshotHash: string;
  connectorMatchState: string;
  connectorId: string;
  retrySafety: WorkflowRetrySafety;
  generatedAt?: string;
}): WorkflowBlueprint {
  const decision = String(input.authorization.decision || "");
  if (["blocked", "approval-required"].includes(decision)) {
    throw new Error(`Policy authorization ${decision} cannot be queued for execution.`);
  }
  const directExecution = executionEligible.has(decision) && input.connectorMatchState === "ready" && input.connectorId !== "manual-operator";
  const manual = decision === "manual-only" || !directExecution;
  const stableKey = `workflow:${input.actionIdempotencyKey}:${input.actionContractHash}`;
  return {
    schemaVersion: 1,
    engineVersion: WORKFLOW_ENGINE_VERSION,
    workflowId: `workflow:${input.businessId}:${input.actionId}:${input.actionContractHash.slice(0, 20)}`,
    correlationId: `corr:${input.businessId}:${input.actionId}:${input.actionContractHash.slice(0, 16)}`,
    businessId: input.businessId,
    actionId: input.actionId,
    actionType: input.actionType,
    actionContractHash: input.actionContractHash,
    authorizationRunId: input.authorization.runId,
    authorizationSnapshotHash: input.authorizationSnapshotHash,
    connectorRunId: input.authorization.connectorRunId,
    connectorId: directExecution ? input.connectorId : "manual-operator",
    idempotencyKey: stableKey,
    initialState: manual ? "waiting-human" : "queued",
    retrySafety: manual ? "manual" : input.retrySafety,
    maxAttempts: manual ? 1 : input.retrySafety === "safe-auto" ? 3 : 1,
    waitingReason: manual
      ? decision === "manual-only"
        ? "Policy permits manual implementation only for the current action."
        : "No current direct ready connector can perform the exact canonical action; durable human handoff created instead."
      : "",
    boundary: WORKFLOW_EXECUTION_BOUNDARY,
  };
}

const allowedTransitions: Record<ExecutionWorkflowState, ExecutionWorkflowState[]> = {
  queued: ["running", "waiting-human", "cancelled"],
  running: ["succeeded", "failed", "waiting-human", "dead-letter", "cancelled"],
  "waiting-human": ["queued", "succeeded", "cancelled"],
  succeeded: ["rollback-requested", "rolled-back"],
  failed: ["queued", "waiting-human", "dead-letter", "cancelled"],
  cancelled: [],
  "rollback-requested": ["rolled-back"],
  "rolled-back": [],
  "dead-letter": ["queued", "waiting-human", "cancelled"],
};

export function assertWorkflowTransition(from: ExecutionWorkflowState, to: ExecutionWorkflowState) {
  if (from === to) return;
  if (!allowedTransitions[from]?.includes(to)) {
    throw new Error(`Workflow transition ${from} → ${to} is not allowed.`);
  }
}

export function stateAfterLeaseExpiry(input: {
  retrySafety: WorkflowRetrySafety;
  attemptCount: number;
  maxAttempts: number;
}): { state: ExecutionWorkflowState; reason: string } {
  if (input.retrySafety === "safe-auto" && input.attemptCount < input.maxAttempts) {
    return { state: "queued", reason: "Execution lease expired before completion; this adapter is classified safe-auto, so the same durable workflow may be reclaimed." };
  }
  if (input.retrySafety === "reconcile-required") {
    return { state: "waiting-human", reason: "Execution lease expired after a connector with possible external side effects. Reconcile the external system before any retry to avoid duplicate side effects." };
  }
  return { state: "waiting-human", reason: "Execution lease expired and automatic retry is not permitted for this workflow." };
}

export function failedStateForAttempt(input: {
  retrySafety: WorkflowRetrySafety;
  attemptCount: number;
  maxAttempts: number;
}): ExecutionWorkflowState {
  if (input.retrySafety === "safe-auto" && input.attemptCount < input.maxAttempts) return "failed";
  if (input.retrySafety === "safe-auto" && input.attemptCount >= input.maxAttempts) return "dead-letter";
  return "failed";
}

export function workflowEvidenceClaims(input: {
  workflow: Record<string, unknown>;
  event?: WorkflowEvent;
}): CanonicalEvidenceInput[] {
  const observedAt = String(input.event?.createdAt || input.workflow.updatedAt || input.workflow.createdAt || new Date().toISOString());
  const workflowId = String(input.workflow.id || input.workflow.workflowId || "");
  const actionId = String(input.workflow.actionId || "");
  const claims: CanonicalEvidenceInput[] = [
    {
      field: "execution.workflow",
      value: input.workflow,
      provenance: "calculated",
      qualityState: "supported",
      provider: "growth-os-workflow-orchestrator",
      observedAt,
      scope: { workflowId, actionId, engineVersion: WORKFLOW_ENGINE_VERSION },
      note: WORKFLOW_EXECUTION_BOUNDARY,
    },
  ];
  if (input.event) {
    claims.push({
      field: "execution.workflow.event",
      value: input.event,
      provenance: "calculated",
      qualityState: "supported",
      provider: "growth-os-workflow-orchestrator",
      observedAt: input.event.createdAt,
      scope: { workflowId, actionId, sequence: input.event.sequence, eventType: input.event.eventType },
      note: "Durable workflow state transition. This records orchestration state, not independent verification of the external result.",
    });
  }
  return claims;
}
