/**
 * Engine Host Integration Port, version 1 — the Growth OS copy of the contract.
 *
 * Source: Survibe engine core `packages/core/src/host-port.ts` (SHA-256
 * 1c448a4593000e4ec7aca92b04e2bd46aa684c7ef93c39b4ecf6ad02fb37b6d7) and
 * `packages/core/src/canonical.ts` (SHA-256
 * db1704ed766d975972fd0688471766d4b179651f20eb3af222daddb75a5b6634), as shipped
 * in the Survibe Connect 0.3.0 package of 8 December 2026. The engine package is
 * not published, so the contract is copied here instead of imported. Keep the
 * types and helpers identical to that source; `tests/pairs/engine-host-port`
 * runs the engine's own conformance cases against the Growth OS host.
 *
 * Division of authority: the engine owns routing, capability semantics, command
 * contracts, planning and verification definitions. The host (Growth OS) owns who
 * is acting, which workspace and business they may touch, whether an action is
 * approved, what it may cost, where run state lives, and the authoritative event,
 * artifact and secret records. Exactly one host is active per installation.
 *
 * Written for Node type stripping: no enums and no constructor parameter
 * properties.
 */

export type AdapterRisk = "read-only" | "external-cost" | "writes-data" | "publishes" | "destructive";

export const ADAPTER_RISKS: readonly AdapterRisk[] = ["read-only", "external-cost", "writes-data", "publishes", "destructive"];

/** The inbound request as the host received it. The engine never reads identity from the task body. */
export interface HostRequest {
  headers: Record<string, string | undefined>;
}

export interface Principal {
  actorId: string;
  tenantId: string;
  kind: "user" | "service";
  roles: string[];
  /** Scopes granted to the credential itself (API key, token). */
  credentialScopes: string[];
}

/** References a caller may name. The host resolves and authorises them; they are never trusted as given. */
export interface ProjectRef {
  workspaceId: string;
  businessId?: string;
  projectId?: string;
}

export type AutonomyLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface Scope {
  tenantId: string;
  workspaceId: string;
  businessId?: string;
  projectId?: string;
  actorId: string;
  permissions: string[];
  autonomyLevel: AutonomyLevel;
}

export interface CommandRef {
  id: string;
  version: string;
  risk: AdapterRisk;
  permissions: string[];
  requiresApproval: boolean;
}

export type AuthorizationDecision =
  | { decision: "allow"; reason: string; approvalId?: string }
  | { decision: "deny"; reason: string }
  | { decision: "approval-required"; reason: string };

export interface ApprovalRecord {
  approvalId: string;
  status: "pending" | "approved" | "rejected" | "expired";
  commandId: string;
  commandVersion: string;
  inputDigest: string;
  /** Canonical key of the scope the approval applies to (tenant, workspace, business, project). */
  scopeKey: string;
  requestedBy: string;
  decidedBy?: string;
  expiresAt: string;
}

export interface BudgetEstimate {
  costUsd: number;
  commandId: string;
  /** Stable run reservation key: idempotent retries must not reserve twice. */
  reservationKey?: string;
}

export type BudgetDecision =
  | { allowed: true; reservationId: string }
  | { allowed: false; reason: string };

export interface PlanNode {
  nodeId: string;
  commandId: string;
  commandVersion: string;
  input: Record<string, unknown>;
  inputDigest: string;
  dependsOn: string[];
  risk: AdapterRisk;
  /** Set by the engine after host authorisation; the executor refuses nodes without it. */
  authorization: { decision: "allow"; approvalId?: string };
}

export interface WorkflowPlan {
  planId: string;
  planDigest: string;
  taskDigest: string;
  nodes: PlanNode[];
}

export type NodeState = "pending" | "running" | "succeeded" | "failed" | "blocked" | "cancelled";

export interface NodeResult {
  nodeId: string;
  status: "succeeded" | "failed" | "blocked";
  output?: unknown;
  outputDigest?: string;
  error?: string;
  issues?: Array<{ path: string; message: string }>;
  verification: Array<{ id: string; label: string; status: "passed" | "warning" | "failed" | "not_run"; evidence: string }>;
  latencyMs: number;
}

export type RunState = "queued" | "running" | "succeeded" | "failed" | "cancelled";

export interface RunRecord {
  runId: string;
  state: RunState;
  idempotencyKey: string;
  planDigest: string;
  plan: WorkflowPlan;
  results: NodeResult[];
  createdAt: string;
  updatedAt: string;
}

export interface EngineEvent {
  type: string;
  runId?: string;
  data: Record<string, unknown>;
}

export interface EventReceipt {
  eventId: string;
  sequence: number;
  hash: string;
}

export interface ArtifactInput {
  kind: string;
  mediaType: "application/json";
  content: string;
}

export interface ArtifactRef {
  artifactId: string;
  sha256: string;
  kind: string;
  size: number;
}

/** Supplied by the engine; the host's workflow backend calls it to run each node. */
export interface WorkflowExecutor {
  executeNode(scope: Scope, node: PlanNode): Promise<NodeResult>;
}

export type HostAccessErrorCode = "unauthenticated" | "scope_denied" | "conflict";

/** Thrown by a host when identity or scope cannot be established. Its message is safe to show. */
export class HostAccessError extends Error {
  readonly code: HostAccessErrorCode;

  constructor(code: HostAccessErrorCode, message: string) {
    super(message);
    this.name = "HostAccessError";
    this.code = code;
  }
}

export interface HostPort {
  readonly hostId: string;
  /** Whether this host may serve production traffic. The local development host returns false. */
  readonly production: boolean;
  resolvePrincipal(request: HostRequest): Promise<Principal>;
  resolveScope(principal: Principal, ref: ProjectRef): Promise<Scope>;
  authorizeCommand(scope: Scope, command: CommandRef, inputDigest: string): Promise<AuthorizationDecision>;
  requestApproval(scope: Scope, command: CommandRef, inputDigest: string, expiresAt: string): Promise<ApprovalRecord>;
  checkBudget(scope: Scope, estimate: BudgetEstimate): Promise<BudgetDecision>;
  enqueueWorkflow(scope: Scope, plan: WorkflowPlan, idempotencyKey: string): Promise<RunRecord>;
  getWorkflow(scope: Scope, runId: string): Promise<RunRecord | null>;
  cancelWorkflow(scope: Scope, runId: string): Promise<RunRecord | null>;
  appendEvent(scope: Scope, event: EngineEvent): Promise<EventReceipt>;
  putArtifact(scope: Scope, artifact: ArtifactInput): Promise<ArtifactRef>;
  getArtifact(scope: Scope, artifactId: string): Promise<{ ref: ArtifactRef; content: string } | null>;
  getSecret(scope: Scope, providerRef: string): Promise<string | null>;
  attachExecutor(executor: WorkflowExecutor): void;
}

/** The method names every HostPort implementation provides, in contract order. */
export const HOST_PORT_METHODS = [
  "resolvePrincipal", "resolveScope", "authorizeCommand", "requestApproval", "checkBudget",
  "enqueueWorkflow", "getWorkflow", "cancelWorkflow", "appendEvent", "putArtifact", "getArtifact",
  "getSecret", "attachExecutor",
] as const;

export function scopeKey(scope: Pick<Scope, "tenantId" | "workspaceId" | "businessId" | "projectId">): string {
  return JSON.stringify([scope.tenantId, scope.workspaceId, scope.businessId ?? null, scope.projectId ?? null]);
}

/** JSON with object keys sorted; `undefined` members dropped as JSON does. Same digest in Workers, Bun and Node. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => (item === undefined ? null : sortKeys(item)));
  if (value && typeof value === "object" && (value as object).constructor === Object) {
    const record = value as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(record).sort().filter((key) => record[key] !== undefined).map((key) => [key, sortKeys(record[key])]),
    );
  }
  return value;
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function digestOf(value: unknown): Promise<string> {
  return sha256Hex(canonicalJson(value));
}
