import type { CanonicalEvidenceInput } from "./canonical-evidence";

export const CLOUDFLARE_ORCHESTRATION_VERSION = "9.36" as const;
export const EXECUTION_DISPATCH_SCHEMA_VERSION = 1 as const;
export const EXECUTION_QUEUE_NAME = "growth-os-execution-v936" as const;
export const EXECUTION_DLQ_NAME = "growth-os-execution-v936-dlq" as const;
export const EXECUTION_WORKFLOW_NAME = "growth-os-action-v936" as const;
export const BUSINESS_COORDINATOR_CLASS = "BusinessCoordinator" as const;
export const BUSINESS_COORDINATOR_LEASE_MS = 15 * 60 * 1_000;
export const CLOUDFLARE_ORCHESTRATION_BOUNDARY =
  "v9.36 adds an optional Cloudflare-native delivery plane around the existing D1 execution ledger. Queue delivery is at-least-once, one named Durable Object serializes each business, and a Workflow performs only bounded retries allowed by the immutable D1 action/authorization contract. Binding presence is runtime readiness, not proof that production resources were deployed. When the complete native binding set is unavailable, Growth OS uses the existing D1 executor explicitly and reports that fallback.";

export type ExecutionDispatchMode = "cloudflare-native" | "d1-fallback";
export type ExecutionDispatchStatus =
  | "created"
  | "queueing"
  | "queued"
  | "coordinator-claimed"
  | "workflow-started"
  | "retrying"
  | "waiting-human"
  | "completed"
  | "cancelled"
  | "failed"
  | "dead-letter"
  | "duplicate"
  | "binding-unavailable";

export type ExecutionDispatchEnvelope = {
  schemaVersion: typeof EXECUTION_DISPATCH_SCHEMA_VERSION;
  orchestratorVersion: typeof CLOUDFLARE_ORCHESTRATION_VERSION;
  command: "execution.run";
  dispatchId: string;
  dispatchIdempotencyKey: string;
  dispatchFingerprint: string;
  nativeInstanceId: string;
  coordinatorKey: string;
  workspaceId: string;
  businessId: string;
  workflowId: string;
  actionId: string;
  actionType: string;
  actionContractHash: string;
  authorizationRunId: string;
  authorizationSnapshotHash: string;
  connectorId: string;
  correlationId: string;
  workflowIdempotencyKey: string;
  expectedAttemptNumber: number;
  requestedBy: string;
  requestedAt: string;
};

export type CoordinatorActiveDispatch = {
  dispatchId: string;
  dispatchFingerprint: string;
  workflowId: string;
  nativeInstanceId: string;
  claimedAt: string;
  leaseExpiresAt: string;
};

export type CoordinatorDispatchReceipt = CoordinatorActiveDispatch & {
  status: "claimed" | "workflow-started" | "completed" | "waiting-human" | "cancelled" | "failed" | "dead-letter" | "stale";
  completedAt?: string;
  result?: Record<string, unknown>;
};

export type CoordinatorClaimDecision = {
  state: "accepted" | "replay" | "duplicate" | "busy" | "conflict";
  note: string;
  active: CoordinatorActiveDispatch | null;
};

export type OrchestrationBindingHealth = {
  version: typeof CLOUDFLARE_ORCHESTRATION_VERSION;
  queueBinding: boolean;
  workflowBinding: boolean;
  coordinatorBinding: boolean;
  nativeReady: boolean;
  mode: ExecutionDispatchMode;
  boundary: string;
};

const REQUIRED_STRING_FIELDS = [
  "dispatchId",
  "dispatchIdempotencyKey",
  "dispatchFingerprint",
  "nativeInstanceId",
  "coordinatorKey",
  "workspaceId",
  "businessId",
  "workflowId",
  "actionId",
  "actionType",
  "actionContractHash",
  "authorizationRunId",
  "authorizationSnapshotHash",
  "connectorId",
  "correlationId",
  "workflowIdempotencyKey",
  "requestedBy",
  "requestedAt",
] as const;

const SECRET_LIKE = /token|secret|password|credential|api.?key/i;

function cleanIdentityPart(value: string, max = 24) {
  const clean = value.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return (clean || "unknown").slice(0, max);
}

function isoTime(value: unknown) {
  const date = new Date(String(value || ""));
  if (!Number.isFinite(date.getTime())) throw new Error("Execution dispatch requestedAt must be an ISO date-time.");
  return date.toISOString();
}

export function businessCoordinatorKey(workspaceId: string, businessId: string) {
  if (!workspaceId || !businessId) throw new Error("A workspace and business are required for the business coordinator.");
  return `business:${workspaceId}:${businessId}`;
}

export function executionDispatchId(workflowId: string, expectedAttemptNumber: number, actionContractHash: string) {
  return `dispatch:${workflowId}:attempt:${expectedAttemptNumber}:${actionContractHash.slice(0, 16)}`;
}

export function executionNativeInstanceId(input: {
  businessId: string;
  actionId: string;
  expectedAttemptNumber: number;
  actionContractHash: string;
}) {
  return [
    "growth",
    cleanIdentityPart(input.businessId, 20),
    cleanIdentityPart(input.actionId, 20),
    `a${input.expectedAttemptNumber}`,
    cleanIdentityPart(input.actionContractHash, 16),
  ].join("-").slice(0, 100);
}

export function dispatchLock(input: {
  workspaceId: string;
  businessId: string;
  workflowId: string;
  actionId: string;
  actionType: string;
  actionContractHash: string;
  authorizationRunId: string;
  authorizationSnapshotHash: string;
  connectorId: string;
  correlationId: string;
  workflowIdempotencyKey: string;
  expectedAttemptNumber: number;
}) {
  return {
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    workflowId: input.workflowId,
    actionId: input.actionId,
    actionType: input.actionType,
    actionContractHash: input.actionContractHash,
    authorizationRunId: input.authorizationRunId,
    authorizationSnapshotHash: input.authorizationSnapshotHash,
    connectorId: input.connectorId,
    correlationId: input.correlationId,
    workflowIdempotencyKey: input.workflowIdempotencyKey,
    expectedAttemptNumber: input.expectedAttemptNumber,
  };
}

export async function executionDispatchFingerprint(input: Parameters<typeof dispatchLock>[0]) {
  const bytes = new TextEncoder().encode(JSON.stringify(dispatchLock(input)));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function createExecutionDispatchEnvelope(input: Parameters<typeof dispatchLock>[0] & {
  requestedBy: string;
  requestedAt?: string;
}): Promise<ExecutionDispatchEnvelope> {
  if (!Number.isInteger(input.expectedAttemptNumber) || input.expectedAttemptNumber < 1 || input.expectedAttemptNumber > 100) {
    throw new Error("Execution dispatch expectedAttemptNumber must be an integer from 1 to 100.");
  }
  for (const [key, value] of Object.entries(dispatchLock(input))) {
    if (key === "expectedAttemptNumber") continue;
    if (!String(value || "").trim()) throw new Error(`Execution dispatch ${key} is required.`);
  }
  const dispatchFingerprint = await executionDispatchFingerprint(input);
  const dispatchId = executionDispatchId(input.workflowId, input.expectedAttemptNumber, input.actionContractHash);
  return {
    schemaVersion: EXECUTION_DISPATCH_SCHEMA_VERSION,
    orchestratorVersion: CLOUDFLARE_ORCHESTRATION_VERSION,
    command: "execution.run",
    dispatchId,
    dispatchIdempotencyKey: `${dispatchId}:${dispatchFingerprint}`,
    dispatchFingerprint,
    nativeInstanceId: executionNativeInstanceId(input),
    coordinatorKey: businessCoordinatorKey(input.workspaceId, input.businessId),
    ...dispatchLock(input),
    requestedBy: String(input.requestedBy || "system").trim().slice(0, 254) || "system",
    requestedAt: isoTime(input.requestedAt || new Date().toISOString()),
  };
}

export function validateExecutionDispatchEnvelope(raw: unknown): ExecutionDispatchEnvelope {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Execution dispatch envelope must be an object.");
  const record = raw as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (SECRET_LIKE.test(key)) throw new Error(`Execution dispatch envelope cannot contain credential-like field “${key}”.`);
  }
  if (record.schemaVersion !== EXECUTION_DISPATCH_SCHEMA_VERSION) throw new Error("Unsupported execution dispatch schema version.");
  if (record.orchestratorVersion !== CLOUDFLARE_ORCHESTRATION_VERSION) throw new Error("Unsupported execution orchestrator version.");
  if (record.command !== "execution.run") throw new Error("Unsupported execution dispatch command.");
  for (const key of REQUIRED_STRING_FIELDS) {
    const value = record[key];
    if (typeof value !== "string" || !value.trim() || value.length > 2_000) throw new Error(`Execution dispatch ${key} is invalid.`);
  }
  const expectedAttemptNumber = Number(record.expectedAttemptNumber);
  if (!Number.isInteger(expectedAttemptNumber) || expectedAttemptNumber < 1 || expectedAttemptNumber > 100) {
    throw new Error("Execution dispatch expectedAttemptNumber is invalid.");
  }
  const envelope = {
    schemaVersion: EXECUTION_DISPATCH_SCHEMA_VERSION,
    orchestratorVersion: CLOUDFLARE_ORCHESTRATION_VERSION,
    command: "execution.run" as const,
    dispatchId: String(record.dispatchId),
    dispatchIdempotencyKey: String(record.dispatchIdempotencyKey),
    dispatchFingerprint: String(record.dispatchFingerprint),
    nativeInstanceId: String(record.nativeInstanceId),
    coordinatorKey: String(record.coordinatorKey),
    workspaceId: String(record.workspaceId),
    businessId: String(record.businessId),
    workflowId: String(record.workflowId),
    actionId: String(record.actionId),
    actionType: String(record.actionType),
    actionContractHash: String(record.actionContractHash),
    authorizationRunId: String(record.authorizationRunId),
    authorizationSnapshotHash: String(record.authorizationSnapshotHash),
    connectorId: String(record.connectorId),
    correlationId: String(record.correlationId),
    workflowIdempotencyKey: String(record.workflowIdempotencyKey),
    expectedAttemptNumber,
    requestedBy: String(record.requestedBy),
    requestedAt: isoTime(record.requestedAt),
  } satisfies ExecutionDispatchEnvelope;
  if (envelope.coordinatorKey !== businessCoordinatorKey(envelope.workspaceId, envelope.businessId)) {
    throw new Error("Execution dispatch coordinator key does not match its workspace/business lock.");
  }
  if (envelope.dispatchId !== executionDispatchId(envelope.workflowId, envelope.expectedAttemptNumber, envelope.actionContractHash)) {
    throw new Error("Execution dispatch ID does not match its immutable workflow attempt lock.");
  }
  if (envelope.nativeInstanceId !== executionNativeInstanceId(envelope)) {
    throw new Error("Execution dispatch native instance ID does not match its immutable action lock.");
  }
  if (envelope.dispatchIdempotencyKey !== `${envelope.dispatchId}:${envelope.dispatchFingerprint}`) {
    throw new Error("Execution dispatch idempotency key does not match its fingerprint.");
  }
  return envelope;
}

export async function verifyExecutionDispatchFingerprint(raw: unknown) {
  const envelope = validateExecutionDispatchEnvelope(raw);
  const expected = await executionDispatchFingerprint(envelope);
  if (expected !== envelope.dispatchFingerprint) throw new Error("Execution dispatch fingerprint does not match its immutable lock.");
  return envelope;
}

const RECEIPT_TERMINAL = new Set(["completed", "waiting-human", "cancelled", "failed", "dead-letter", "stale"]);

export function evaluateCoordinatorClaim(input: {
  envelope: ExecutionDispatchEnvelope;
  active?: CoordinatorActiveDispatch | null;
  receipt?: CoordinatorDispatchReceipt | null;
  now?: string;
}): CoordinatorClaimDecision {
  const now = isoTime(input.now || new Date().toISOString());
  const { envelope } = input;
  if (input.receipt) {
    if (input.receipt.dispatchFingerprint !== envelope.dispatchFingerprint) {
      return { state: "conflict", note: "The dispatch ID already has a different immutable fingerprint.", active: input.active || null };
    }
    if (RECEIPT_TERMINAL.has(input.receipt.status)) {
      return { state: "duplicate", note: `Dispatch already reached terminal coordinator state ${input.receipt.status}.`, active: input.active || null };
    }
  }
  if (input.active) {
    if (input.active.dispatchId === envelope.dispatchId) {
      if (input.active.dispatchFingerprint !== envelope.dispatchFingerprint) {
        return { state: "conflict", note: "The active dispatch ID has a different immutable fingerprint.", active: input.active };
      }
      return { state: "replay", note: "At-least-once redelivery matches the active immutable dispatch and may safely recover native Workflow creation.", active: input.active };
    }
    if (Date.parse(input.active.leaseExpiresAt) > Date.parse(now)) {
      return { state: "busy", note: `Business coordinator is serializing active dispatch ${input.active.dispatchId}.`, active: input.active };
    }
  }
  const claimedAt = now;
  return {
    state: "accepted",
    note: "Business coordinator accepted the immutable dispatch.",
    active: {
      dispatchId: envelope.dispatchId,
      dispatchFingerprint: envelope.dispatchFingerprint,
      workflowId: envelope.workflowId,
      nativeInstanceId: envelope.nativeInstanceId,
      claimedAt,
      leaseExpiresAt: new Date(Date.parse(claimedAt) + BUSINESS_COORDINATOR_LEASE_MS).toISOString(),
    },
  };
}

export function classifyDispatchOutcome(input: {
  workflowState: string;
  retrySafety: string;
  attemptCount: number;
  maxAttempts: number;
}): { status: ExecutionDispatchStatus; retryable: boolean; terminal: boolean } {
  if (["succeeded", "rolled-back", "rollback-requested"].includes(input.workflowState)) return { status: "completed", retryable: false, terminal: true };
  if (input.workflowState === "waiting-human") return { status: "waiting-human", retryable: false, terminal: true };
  if (input.workflowState === "cancelled") return { status: "cancelled", retryable: false, terminal: true };
  if (input.workflowState === "dead-letter") return { status: "dead-letter", retryable: false, terminal: true };
  if (input.workflowState === "failed" && input.retrySafety === "safe-auto" && input.attemptCount < input.maxAttempts) {
    return { status: "retrying", retryable: true, terminal: false };
  }
  if (input.workflowState === "failed") return { status: "failed", retryable: false, terminal: true };
  return { status: "workflow-started", retryable: false, terminal: false };
}

export function orchestrationBindingHealth(bindings: {
  queue?: unknown;
  workflow?: unknown;
  coordinator?: unknown;
}): OrchestrationBindingHealth {
  const queueBinding = Boolean(bindings.queue && typeof (bindings.queue as { send?: unknown }).send === "function");
  const workflowBinding = Boolean(bindings.workflow && typeof (bindings.workflow as { create?: unknown }).create === "function");
  const coordinatorBinding = Boolean(bindings.coordinator && typeof (bindings.coordinator as { getByName?: unknown }).getByName === "function");
  const nativeReady = queueBinding && workflowBinding && coordinatorBinding;
  return {
    version: CLOUDFLARE_ORCHESTRATION_VERSION,
    queueBinding,
    workflowBinding,
    coordinatorBinding,
    nativeReady,
    mode: nativeReady ? "cloudflare-native" : "d1-fallback",
    boundary: CLOUDFLARE_ORCHESTRATION_BOUNDARY,
  };
}

export function orchestrationDispatchEvidenceClaims(input: {
  dispatch: Record<string, unknown>;
  observedAt?: string;
}): CanonicalEvidenceInput[] {
  const observedAt = isoTime(input.observedAt || input.dispatch.updatedAt || input.dispatch.createdAt || new Date().toISOString());
  const workflowId = String(input.dispatch.workflowId || "");
  const dispatchId = String(input.dispatch.id || input.dispatch.dispatchId || "");
  return [{
    field: "execution.orchestration.dispatch",
    value: input.dispatch,
    provenance: "calculated",
    qualityState: "supported",
    provider: "growth-os-cloudflare-orchestration",
    observedAt,
    scope: {
      workflowId,
      dispatchId,
      orchestratorVersion: CLOUDFLARE_ORCHESTRATION_VERSION,
    },
    note: CLOUDFLARE_ORCHESTRATION_BOUNDARY,
  }];
}
