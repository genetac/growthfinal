/**
 * Growth OS engine host: Growth OS as the production host for the engine's
 * Host Integration Port (`lib/engine-host-port.ts`).
 *
 * The engine (Survibe core with its Web & Growth, Communications and
 * Engineering packs) plans and routes. Growth OS decides who is acting and what
 * they may touch, and keeps every record:
 *
 * - Identity: a Growth OS public API credential (`Authorization: Bearer
 *   gos_…`), checked against `public_api_credentials` with the same peppered
 *   hash and constant-time comparison as `/api/v1`. The principal is the
 *   credential (`api:<credential id>`); its workspace is the tenant.
 * - Scope: workspace, business and delivery project are resolved here from the
 *   database on every call. Permissions, business scope and autonomy are
 *   recomputed from the credential and `growth_policies`, never taken from the
 *   scope object the engine passes back.
 * - Approvals: `engine_command_approvals`, bound to scope, requesting
 *   credential, command id, command version and the exact input digest, with an
 *   expiry. Only a workspace owner, or an admin with access to the business,
 *   decides; never the requester. A database trigger keeps a decided approval
 *   and its binding unchangeable.
 * - Budget: `engine_budgets` (per-run and monthly limits, owner-set) and
 *   `engine_budget_reservations` (idempotent by reservation key, atomic total
 *   check).
 * - Runs: `engine_runs`, idempotent per workspace and key. At enqueue the host
 *   recomputes each node's input digest and requires a live approval for every
 *   node that is not read-only; it checks the approval again before running.
 * - Events: the shared activity log through `lib/activity-log.ts`, so engine
 *   receipts are sealed with every other activity event.
 * - Artifacts: `engine_artifacts` (JSON up to 256 KB, SHA-256 checked on read).
 * - Secrets: the workspace's own AI provider connections in the credential
 *   vault (`ai:<provider id>`). Never the process environment.
 *
 * The engine reaches this host over HTTP through `lib/engine-host-api.ts`
 * (`/api/v1/engine`, R1), which keeps the public API's credential, signature,
 * nonce, idempotency and quota rules.
 *
 * Not built yet: human workspace sessions as principals, settling reservations
 * against measured provider cost, running queued plans over HTTP, and moving
 * runs into `execution_workflows` (owner decision U-2). See
 * docs/current/UNIFIED-PLATFORM-PLAN.md.
 */
import { appendActivityEvent } from "./activity-log";
import { ADAPTER_RISKS, HostAccessError, canonicalJson, digestOf, scopeKey, sha256Hex } from "./engine-host-port";
import type {
  ApprovalRecord,
  ArtifactInput,
  ArtifactRef,
  AuthorizationDecision,
  AutonomyLevel,
  BudgetDecision,
  BudgetEstimate,
  CommandRef,
  EngineEvent,
  EventReceipt,
  HostPort,
  HostRequest,
  NodeResult,
  PlanNode,
  Principal,
  ProjectRef,
  RunRecord,
  RunState,
  Scope,
  WorkflowExecutor,
  WorkflowPlan,
} from "./engine-host-port";
import {
  constantTimeEqual,
  hashPublicApiSecret,
  normalizeBusinessScope,
  normalizePublicApiScopes,
  parsePublicApiCredentialToken,
} from "./public-api-contract";

export const ENGINE_HOST_VERSION = "growthfinal-engine-host/1";
export const ENGINE_HOST_BOUNDARY =
  "Growth OS hosts engine commands for API credentials only. Write, publish, paid and destructive commands always need an approval bound to the exact input; nothing runs on a live client system from this host without a separate, approved connector.";

export const MAX_APPROVAL_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_PLAN_NODES = 50;
export const MAX_PLAN_BYTES = 256 * 1024;
export const MAX_ARTIFACT_BYTES = 256 * 1024;
export const MAX_NODE_OUTPUT_BYTES = 64 * 1024;
export const MAX_EVENT_DETAIL_CHARS = 6_000;
const MAX_ESTIMATE_USD = 100_000;
const MICROS_PER_USD = 1_000_000;

const DIGEST = /^[0-9a-f]{64}$/;
const KEY = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,39}$/;
const EVENT_TYPE = /^[a-z0-9][a-z0-9._-]{0,79}$/i;
const ARTIFACT_KIND = /^[a-z0-9][a-z0-9._-]{0,63}$/i;
const PROVIDER_REF = /^ai:([a-z0-9][a-z0-9_-]{0,63})$/i;

export type EngineHostStatement = {
  bind(...values: unknown[]): EngineHostStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
};

/** The D1 surface the host needs; `env.DB` in Workers, the D1 shim in tests. */
export type EngineHostDb = {
  prepare(query: string): EngineHostStatement;
  batch(statements: EngineHostStatement[]): Promise<unknown>;
};

export type GrowthfinalEngineHostOptions = {
  db: EngineHostDb;
  /** Pepper of the public API credential hashes: GROWTH_OS_PUBLIC_API_KEY_PEPPER, else the vault key. */
  credentialPepper: string;
  /** Opens a stored credential-vault value; `decryptCredential` from lib/credential-vault.ts in Workers. */
  openSecret: (stored: string) => Promise<string>;
  /** True only on a hosted deployment that enforces identity. The engine cannot set it. */
  production: boolean;
  now?: () => Date;
  hostId?: string;
};

type CredentialRow = {
  id: string;
  workspaceId: string;
  scopes: string[];
  /** null means every business in the workspace. */
  businessIds: string[] | null;
};

type RawCredential = {
  id: string;
  workspace_id: string;
  mode: string;
  status: string;
  expires_at: string | null;
  secret_hash: string;
  scopes_json: string;
  business_scope_json: string;
};

type ApprovalRow = {
  id: string;
  workspace_id: string;
  business_id: string | null;
  scope_key: string;
  command_id: string;
  command_version: string;
  input_digest: string;
  status: "pending" | "approved" | "rejected";
  requested_by: string;
  decided_by: string;
  expires_at: string;
};

type ReservationRow = { id: string; command_id: string; cost_usd_micros: number; scope_key: string };

type RunRow = {
  id: string;
  workspace_id: string;
  scope_key: string;
  idempotency_key: string;
  plan_digest: string;
  plan_json: string;
  state: RunState;
  results_json: string;
  lease_token: string;
  created_at: string;
  updated_at: string;
};

/**
 * A request this host refused before changing anything. The message is safe to show. Host-specific: the
 * port's `HostAccessError` covers identity, scope and conflicts, so callers such as the HTTP interface can
 * tell a refused input from a failure whose effect is unknown.
 */
export class EngineHostInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EngineHostInputError";
  }
}

const deny = (reason: string): AuthorizationDecision => ({ decision: "deny", reason });

function safeJson<T>(value: string | null | undefined, fallback: T): T {
  try {
    return JSON.parse(String(value)) as T;
  } catch {
    return fallback;
  }
}

function changes(result: unknown): number {
  const meta = (result as { meta?: { changes?: number } } | null)?.meta;
  return Number(meta?.changes || 0);
}

function byteLength(text: string) {
  return new TextEncoder().encode(text).length;
}

function cleanId(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  return KEY.test(text) ? text : "";
}

function normalizeEmail(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function actorFor(credentialId: string) {
  return `api:${credentialId}`;
}

function monthStartIso(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString();
}

function safeMessage(error: unknown) {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, 500) || "The command failed.";
}

/** Engine permissions a Growth OS API credential carries. Administration is never delegated to a credential. */
export function enginePermissionsForScopes(scopes: readonly string[]): string[] {
  const permissions: string[] = [];
  if (scopes.includes("actions:read") || scopes.includes("businesses:read")) permissions.push("read");
  if (scopes.includes("actions:execute")) permissions.push("operate");
  if (scopes.includes("actions:approve")) permissions.push("approve");
  return permissions;
}

function commandProblem(command: CommandRef | null | undefined): string {
  if (!command || typeof command !== "object") return "A command reference is required.";
  if (typeof command.id !== "string" || !KEY.test(command.id)) return "The command id is not valid.";
  if (typeof command.version !== "string" || !VERSION.test(command.version)) return "The command version is not valid.";
  if (!ADAPTER_RISKS.includes(command.risk)) return "The command risk is not one of the contract's risk levels.";
  if (!Array.isArray(command.permissions) || command.permissions.length > 20 || command.permissions.some((item) => typeof item !== "string" || !item)) {
    return "The command permissions must be a list of names.";
  }
  if (typeof command.requiresApproval !== "boolean") return "The command must state whether it requires approval.";
  return "";
}

function approvalRecord(row: ApprovalRow, nowMs: number): ApprovalRecord {
  const expired = Date.parse(row.expires_at) <= nowMs;
  return {
    approvalId: row.id,
    status: expired && row.status !== "rejected" ? "expired" : row.status,
    commandId: row.command_id,
    commandVersion: row.command_version,
    inputDigest: row.input_digest,
    scopeKey: row.scope_key,
    requestedBy: row.requested_by,
    ...(row.decided_by ? { decidedBy: row.decided_by } : {}),
    expiresAt: row.expires_at,
  };
}

function runRecord(row: RunRow): RunRecord {
  return {
    runId: row.id,
    state: row.state,
    idempotencyKey: row.idempotency_key,
    planDigest: row.plan_digest,
    plan: JSON.parse(row.plan_json) as WorkflowPlan,
    results: safeJson<NodeResult[]>(row.results_json, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Validates a plan's shape and returns its node ids in dependency order. Throws on any defect. */
export function planOrder(plan: WorkflowPlan): string[] {
  if (!plan || typeof plan !== "object") throw new EngineHostInputError("A workflow plan is required.");
  if (typeof plan.planId !== "string" || !KEY.test(plan.planId)) throw new EngineHostInputError("The plan id is not valid.");
  if (!DIGEST.test(String(plan.planDigest)) || !DIGEST.test(String(plan.taskDigest))) throw new EngineHostInputError("The plan and task digests must be SHA-256 hex digests.");
  if (!Array.isArray(plan.nodes) || !plan.nodes.length || plan.nodes.length > MAX_PLAN_NODES) {
    throw new EngineHostInputError(`A plan has between 1 and ${MAX_PLAN_NODES} nodes.`);
  }
  const ids = new Set<string>();
  for (const node of plan.nodes) {
    if (!node || typeof node !== "object" || typeof node.nodeId !== "string" || !KEY.test(node.nodeId)) throw new EngineHostInputError("Every node needs a valid id.");
    if (ids.has(node.nodeId)) throw new EngineHostInputError(`Node ${node.nodeId} appears twice.`);
    ids.add(node.nodeId);
    if (typeof node.commandId !== "string" || !KEY.test(node.commandId)) throw new EngineHostInputError(`Node ${node.nodeId} has no valid command id.`);
    if (typeof node.commandVersion !== "string" || !VERSION.test(node.commandVersion)) throw new EngineHostInputError(`Node ${node.nodeId} has no valid command version.`);
    if (!node.input || typeof node.input !== "object" || Array.isArray(node.input)) throw new EngineHostInputError(`Node ${node.nodeId} needs an input object.`);
    if (!DIGEST.test(String(node.inputDigest))) throw new EngineHostInputError(`Node ${node.nodeId} needs a SHA-256 input digest.`);
    if (!ADAPTER_RISKS.includes(node.risk)) throw new EngineHostInputError(`Node ${node.nodeId} has an unknown risk level.`);
    if (!node.authorization || node.authorization.decision !== "allow") throw new EngineHostInputError(`Node ${node.nodeId} was not authorised by the host.`);
    if (!Array.isArray(node.dependsOn)) throw new EngineHostInputError(`Node ${node.nodeId} needs a dependency list.`);
  }
  for (const node of plan.nodes) {
    for (const dependency of node.dependsOn) {
      if (dependency === node.nodeId || !ids.has(dependency)) throw new EngineHostInputError(`Node ${node.nodeId} depends on an unknown node.`);
    }
  }
  const remaining = new Map(plan.nodes.map((node) => [node.nodeId, new Set(node.dependsOn)]));
  const order: string[] = [];
  while (remaining.size) {
    const ready = [...remaining].filter(([, dependencies]) => [...dependencies].every((dependency) => order.includes(dependency))).map(([id]) => id);
    if (!ready.length) throw new EngineHostInputError("The plan's dependencies form a cycle.");
    for (const id of ready) {
      order.push(id);
      remaining.delete(id);
    }
  }
  return order;
}

export class GrowthfinalEngineHost implements HostPort {
  readonly hostId: string;
  readonly production: boolean;
  private readonly db: EngineHostDb;
  private readonly pepper: string;
  private readonly openSecret: (stored: string) => Promise<string>;
  private readonly clock: () => Date;
  private executor: WorkflowExecutor | null = null;

  constructor(options: GrowthfinalEngineHostOptions) {
    if (!options?.db) throw new Error("The engine host needs the Growth OS database.");
    if (typeof options.openSecret !== "function") throw new Error("The engine host needs the credential vault.");
    this.db = options.db;
    this.pepper = String(options.credentialPepper || "");
    this.openSecret = options.openSecret;
    this.production = options.production === true;
    this.clock = options.now || (() => new Date());
    this.hostId = options.hostId || "growthfinal";
  }

  private nowIso() {
    return this.clock().toISOString();
  }

  // ---- identity and scope -------------------------------------------------

  async resolvePrincipal(request: HostRequest): Promise<Principal> {
    const header = this.authorizationHeader(request);
    const match = header.match(/^Bearer\s+(\S+)$/i);
    const token = match ? parsePublicApiCredentialToken(match[1]) : null;
    if (!token) throw new HostAccessError("unauthenticated", "Supply a valid Growth OS API credential as a Bearer token.");
    if (!this.pepper) throw new HostAccessError("unauthenticated", "API credentials are not configured on this host.");
    const raw = await this.db
      .prepare(
        "SELECT c.id, c.workspace_id, c.mode, c.status, c.expires_at, c.secret_hash, c.scopes_json, c.business_scope_json FROM public_api_credentials c JOIN workspaces w ON w.id = c.workspace_id WHERE c.id = ?",
      )
      .bind(token.keyId)
      .first<RawCredential>();
    const supplied = await hashPublicApiSecret(token.secret, this.pepper);
    const credential = raw && raw.mode === token.mode && constantTimeEqual(supplied, raw.secret_hash) ? this.liveCredential(raw) : null;
    if (!credential) throw new HostAccessError("unauthenticated", "The Growth OS API credential is invalid, expired or revoked.");
    return { actorId: actorFor(credential.id), tenantId: credential.workspaceId, kind: "service", roles: ["service"], credentialScopes: credential.scopes };
  }

  async resolveScope(principal: Principal, ref: ProjectRef): Promise<Scope> {
    const credential = await this.credentialForActor(principal?.actorId);
    if (principal.tenantId !== credential.workspaceId) throw new HostAccessError("unauthenticated", "The principal does not match its credential.");
    return this.scopeFor(credential, ref);
  }

  private authorizationHeader(request: HostRequest): string {
    const headers = request && typeof request.headers === "object" && request.headers ? request.headers : {};
    const values = Object.entries(headers).filter(([name, value]) => name.toLowerCase() === "authorization" && typeof value === "string");
    // Two spellings of one header are ambiguous; refuse rather than pick one.
    return values.length === 1 ? String(values[0][1]).trim() : "";
  }

  private liveCredential(raw: RawCredential): CredentialRow | null {
    if (!["active", "rotating"].includes(raw.status)) return null;
    if (raw.expires_at && Date.parse(raw.expires_at) <= this.clock().getTime()) return null;
    const scope = normalizeBusinessScope(safeJson<unknown>(raw.business_scope_json, []));
    return {
      id: raw.id,
      workspaceId: raw.workspace_id,
      scopes: normalizePublicApiScopes(safeJson<unknown>(raw.scopes_json, [])),
      businessIds: scope.includes("*") ? null : scope,
    };
  }

  private async credentialForActor(actorId: unknown): Promise<CredentialRow> {
    const credentialId = typeof actorId === "string" && actorId.startsWith("api:") ? cleanId(actorId.slice(4)) : "";
    const raw = credentialId
      ? await this.db
          .prepare(
            "SELECT c.id, c.workspace_id, c.mode, c.status, c.expires_at, c.secret_hash, c.scopes_json, c.business_scope_json FROM public_api_credentials c JOIN workspaces w ON w.id = c.workspace_id WHERE c.id = ?",
          )
          .bind(credentialId)
          .first<RawCredential>()
      : null;
    const credential = raw ? this.liveCredential(raw) : null;
    if (!credential) throw new HostAccessError("unauthenticated", "The credential behind this principal is not valid.");
    return credential;
  }

  private async scopeFor(credential: CredentialRow, ref: ProjectRef): Promise<Scope> {
    const workspaceId = cleanId(ref?.workspaceId);
    if (!workspaceId || workspaceId !== credential.workspaceId) {
      throw new HostAccessError("scope_denied", "This workspace is outside the credential's tenant.");
    }
    const namedBusiness = ref.businessId !== undefined && ref.businessId !== null && ref.businessId !== "";
    const businessId = namedBusiness ? cleanId(ref.businessId) : "";
    if (namedBusiness) {
      const business = businessId
        ? await this.db.prepare("SELECT id FROM businesses WHERE id = ? AND workspace_id = ?").bind(businessId, workspaceId).first()
        : null;
      if (!business) throw new HostAccessError("scope_denied", "This business is not in the workspace.");
      if (credential.businessIds !== null && !credential.businessIds.includes(businessId)) {
        throw new HostAccessError("scope_denied", "This business is outside the credential's business scope.");
      }
    } else if (credential.businessIds !== null) {
      throw new HostAccessError("scope_denied", "This credential is limited to specific businesses; name one.");
    }
    const namedProject = ref.projectId !== undefined && ref.projectId !== null && ref.projectId !== "";
    const projectId = namedProject ? cleanId(ref.projectId) : "";
    if (namedProject) {
      const project = projectId
        ? await this.db.prepare("SELECT id FROM delivery_projects WHERE id = ? AND workspace_id = ?").bind(projectId, workspaceId).first()
        : null;
      if (!project) throw new HostAccessError("scope_denied", "This delivery project is not in the workspace.");
    }
    return {
      tenantId: workspaceId,
      workspaceId,
      ...(businessId ? { businessId } : {}),
      ...(projectId ? { projectId } : {}),
      actorId: actorFor(credential.id),
      permissions: enginePermissionsForScopes(credential.scopes),
      autonomyLevel: businessId ? await this.autonomyFor(workspaceId, businessId) : 0,
    };
  }

  private async autonomyFor(workspaceId: string, businessId: string): Promise<AutonomyLevel> {
    const row = await this.db
      .prepare("SELECT autonomy_level FROM growth_policies WHERE workspace_id = ? AND business_id = ? ORDER BY updated_at DESC LIMIT 1")
      .bind(workspaceId, businessId)
      .first<{ autonomy_level: number }>();
    const level = Math.trunc(Number(row?.autonomy_level ?? 0));
    return (Number.isFinite(level) ? Math.min(5, Math.max(0, level)) : 0) as AutonomyLevel;
  }

  /** Re-derives the scope from the database. Whatever the engine passed back is only a reference. */
  private async liveScope(scope: Scope): Promise<Scope> {
    const credential = await this.credentialForActor(scope?.actorId);
    if (scope.tenantId !== credential.workspaceId) throw new HostAccessError("scope_denied", "This scope is outside the credential's tenant.");
    return this.scopeFor(credential, { workspaceId: scope.workspaceId, businessId: scope.businessId, projectId: scope.projectId });
  }

  // ---- authorization and approvals ------------------------------------------

  async authorizeCommand(scope: Scope, command: CommandRef, inputDigest: string): Promise<AuthorizationDecision> {
    const live = await this.liveScope(scope);
    const problem = commandProblem(command);
    if (problem) return deny(problem);
    if (!DIGEST.test(String(inputDigest))) return deny("The input digest must be a SHA-256 hex digest.");
    const missing = command.permissions.filter((permission) => !live.permissions.includes(permission));
    if (missing.length) return deny(`This credential lacks the ${missing.join(", ")} permission.`);
    if (command.risk === "read-only" && !command.requiresApproval) {
      return { decision: "allow", reason: "A read-only command within the credential's permissions." };
    }
    const approval = await this.liveApproval(live, { commandId: command.id, commandVersion: command.version, inputDigest });
    if (approval) return { decision: "allow", reason: "Approved for this exact input, command version and scope.", approvalId: approval.id };
    return {
      decision: "approval-required",
      reason: command.risk === "read-only"
        ? "This command requires an approval for this exact input."
        : `A ${command.risk} command needs an approval bound to this exact input, command version and scope.`,
    };
  }

  private async liveApproval(
    live: Scope,
    binding: { commandId: string; commandVersion: string; inputDigest: string; approvalId?: string },
  ): Promise<{ id: string } | null> {
    // Bound to the scope, the command version, the exact input and the credential that asked for it.
    return this.db
      .prepare(
        `SELECT id FROM engine_command_approvals WHERE workspace_id = ? AND scope_key = ? AND requested_by = ? AND command_id = ? AND command_version = ? AND input_digest = ? AND status = 'approved' AND expires_at > ?${binding.approvalId ? " AND id = ?" : ""} ORDER BY decided_at DESC, id LIMIT 1`,
      )
      .bind(
        live.workspaceId, scopeKey(live), live.actorId, binding.commandId, binding.commandVersion, binding.inputDigest, this.nowIso(),
        ...(binding.approvalId ? [binding.approvalId] : []),
      )
      .first<{ id: string }>();
  }

  async requestApproval(scope: Scope, command: CommandRef, inputDigest: string, expiresAt: string): Promise<ApprovalRecord> {
    const live = await this.liveScope(scope);
    const problem = commandProblem(command);
    if (problem) throw new EngineHostInputError(problem);
    if (!DIGEST.test(String(inputDigest))) throw new EngineHostInputError("The input digest must be a SHA-256 hex digest.");
    const missing = command.permissions.filter((permission) => !live.permissions.includes(permission));
    if (missing.length) throw new HostAccessError("scope_denied", `This credential lacks the ${missing.join(", ")} permission.`);
    const nowMs = this.clock().getTime();
    const expiry = Date.parse(expiresAt);
    if (!Number.isFinite(expiry) || expiry <= nowMs) throw new EngineHostInputError("An approval request must expire in the future.");
    if (expiry - nowMs > MAX_APPROVAL_TTL_MS) throw new EngineHostInputError("An approval request can stay open for at most seven days.");
    const key = scopeKey(live);
    // A repeated request returns the open record for the same binding: pending, approved or rejected.
    const existing = await this.db
      .prepare(
        "SELECT * FROM engine_command_approvals WHERE workspace_id = ? AND scope_key = ? AND requested_by = ? AND command_id = ? AND command_version = ? AND input_digest = ? AND expires_at > ? ORDER BY created_at DESC, id DESC LIMIT 1",
      )
      .bind(live.workspaceId, key, live.actorId, command.id, command.version, inputDigest, new Date(nowMs).toISOString())
      .first<ApprovalRow>();
    if (existing) return approvalRecord(existing, nowMs);
    const row: ApprovalRow = {
      id: `eap_${crypto.randomUUID()}`,
      workspace_id: live.workspaceId,
      business_id: live.businessId ?? null,
      scope_key: key,
      command_id: command.id,
      command_version: command.version,
      input_digest: inputDigest,
      status: "pending",
      requested_by: live.actorId,
      decided_by: "",
      expires_at: new Date(expiry).toISOString(),
    };
    await this.db
      .prepare(
        "INSERT INTO engine_command_approvals (id, workspace_id, business_id, project_id, scope_key, command_id, command_version, input_digest, risk, permissions_json, status, requested_by, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)",
      )
      .bind(
        row.id, row.workspace_id, row.business_id, live.projectId ?? null, key, row.command_id, row.command_version, row.input_digest,
        command.risk, JSON.stringify(command.permissions), row.requested_by, row.expires_at, new Date(nowMs).toISOString(),
      )
      .run();
    await this.record(live, "engine.approval.requested", {
      approvalId: row.id, commandId: command.id, commandVersion: command.version, inputDigest, risk: command.risk, expiresAt: row.expires_at,
    });
    return approvalRecord(row, nowMs);
  }

  /**
   * Host-side decision on an engine approval, for the Growth OS approval screen or API. The decider is
   * checked here: the workspace owner, or an active admin whose business scope covers the approval.
   */
  async decideApproval(approvalId: string, decision: "approved" | "rejected", decidedBy: string, note = ""): Promise<ApprovalRecord> {
    if (decision !== "approved" && decision !== "rejected") throw new EngineHostInputError("Decide with approved or rejected.");
    const row = await this.db.prepare("SELECT * FROM engine_command_approvals WHERE id = ?").bind(String(approvalId || "")).first<ApprovalRow>();
    if (!row) throw new HostAccessError("scope_denied", "This approval does not exist.");
    const nowMs = this.clock().getTime();
    if (row.status !== "pending") throw new HostAccessError("conflict", "This approval was already decided.");
    if (Date.parse(row.expires_at) <= nowMs) throw new HostAccessError("conflict", "This approval request has expired.");
    const decider = normalizeEmail(decidedBy);
    if (!decider || decider === row.requested_by.trim().toLowerCase()) {
      throw new HostAccessError("scope_denied", "The requester cannot decide their own approval.");
    }
    if (!(await this.mayDecide(row.workspace_id, row.business_id, decider))) {
      throw new HostAccessError("scope_denied", "Only the workspace owner, or an admin with access to this business, can decide engine approvals.");
    }
    const decidedAt = new Date(nowMs).toISOString();
    const result = await this.db
      .prepare("UPDATE engine_command_approvals SET status = ?, decided_by = ?, decision_note = ?, decided_at = ? WHERE id = ? AND status = 'pending'")
      .bind(decision, decider, String(note || "").slice(0, 500), decidedAt, row.id)
      .run();
    if (changes(result) !== 1) throw new HostAccessError("conflict", "This approval was decided at the same time by someone else.");
    await this.appendRecord(row.workspace_id, row.business_id, decider, `engine.approval.${decision}`, {
      approvalId: row.id, commandId: row.command_id, commandVersion: row.command_version, inputDigest: row.input_digest,
    });
    return approvalRecord({ ...row, status: decision, decided_by: decider }, nowMs);
  }

  private async mayDecide(workspaceId: string, businessId: string | null, email: string): Promise<boolean> {
    const owner = await this.db.prepare("SELECT id FROM workspaces WHERE id = ? AND lower(owner_email) = ?").bind(workspaceId, email).first();
    if (owner) return true;
    const member = await this.db
      .prepare("SELECT role, business_scope_json FROM workspace_members WHERE workspace_id = ? AND lower(email) = ? AND status = 'active'")
      .bind(workspaceId, email)
      .first<{ role: string; business_scope_json: string }>();
    if (!member || member.role !== "admin") return false;
    const scope = safeJson<unknown>(member.business_scope_json, []);
    const ids = Array.isArray(scope) ? scope.map((item) => String(item || "").trim()) : [];
    return ids.includes("*") || (businessId !== null && ids.includes(businessId));
  }

  /**
   * One approval, for the credential that requested it and in the scope it was requested for; null for
   * anything else. Host-specific (not in the port): the HTTP interface uses it to report a decision.
   */
  async getApproval(scope: Scope, approvalId: string): Promise<ApprovalRecord | null> {
    const live = await this.liveScope(scope);
    const id = cleanId(approvalId);
    if (!id) return null;
    const row = await this.db
      .prepare("SELECT * FROM engine_command_approvals WHERE id = ? AND workspace_id = ? AND scope_key = ? AND requested_by = ?")
      .bind(id, live.workspaceId, scopeKey(live), live.actorId)
      .first<ApprovalRow>();
    return row ? approvalRecord(row, this.clock().getTime()) : null;
  }

  // ---- budget ---------------------------------------------------------------

  async checkBudget(scope: Scope, estimate: BudgetEstimate): Promise<BudgetDecision> {
    const live = await this.liveScope(scope);
    const cost = Number(estimate?.costUsd);
    if (!Number.isFinite(cost) || cost < 0 || cost > MAX_ESTIMATE_USD) return { allowed: false, reason: "The cost estimate must be a non-negative amount in USD." };
    const commandId = typeof estimate.commandId === "string" ? estimate.commandId.trim() : "";
    if (!KEY.test(commandId)) return { allowed: false, reason: "The cost estimate must name a command." };
    if (estimate.reservationKey !== undefined && (typeof estimate.reservationKey !== "string" || !KEY.test(estimate.reservationKey))) {
      return { allowed: false, reason: "A reservation key is 1-200 letters, digits, dots, colons, dashes or underscores." };
    }
    const micros = Math.round(cost * MICROS_PER_USD);
    const budget = await this.db
      .prepare("SELECT per_run_usd_micros, period_total_usd_micros FROM engine_budgets WHERE workspace_id = ?")
      .bind(live.workspaceId)
      .first<{ per_run_usd_micros: number; period_total_usd_micros: number }>();
    if (micros > 0 && !budget) return { allowed: false, reason: "No engine budget is set for this workspace." };
    if (budget && micros > budget.per_run_usd_micros) return { allowed: false, reason: "The estimate exceeds the workspace's per-run limit." };
    const key = estimate.reservationKey || `auto:${crypto.randomUUID()}`;
    const ownKey = scopeKey(live);
    const matches = (row: ReservationRow) => row.command_id === commandId && Number(row.cost_usd_micros) === micros && row.scope_key === ownKey;
    const existing = await this.reservation(live.workspaceId, key);
    if (existing) {
      return matches(existing)
        ? { allowed: true, reservationId: existing.id }
        : { allowed: false, reason: "This reservation key was already used for a different command, amount or scope." };
    }
    const period = monthStartIso(this.clock());
    const id = `ebr_${crypto.randomUUID()}`;
    // Free commands are recorded for idempotency but never limited by the total.
    const ceiling = micros === 0 ? Number.MAX_SAFE_INTEGER : Number(budget?.period_total_usd_micros || 0);
    const inserted = await this.db
      .prepare(
        `INSERT INTO engine_budget_reservations (id, workspace_id, business_id, scope_key, reservation_key, command_id, cost_usd_micros, period_start, status, created_by, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'reserved', ?, ?
         WHERE (SELECT COALESCE(SUM(cost_usd_micros), 0) FROM engine_budget_reservations WHERE workspace_id = ? AND period_start = ? AND status IN ('reserved', 'settled')) + ? <= ?
         ON CONFLICT (workspace_id, reservation_key) DO NOTHING`,
      )
      .bind(id, live.workspaceId, live.businessId ?? null, ownKey, key, commandId, micros, period, live.actorId, this.nowIso(), live.workspaceId, period, micros, ceiling)
      .run();
    if (changes(inserted) === 1) return { allowed: true, reservationId: id };
    const raced = await this.reservation(live.workspaceId, key);
    if (raced) {
      return matches(raced)
        ? { allowed: true, reservationId: raced.id }
        : { allowed: false, reason: "This reservation key was already used for a different command, amount or scope." };
    }
    return { allowed: false, reason: "The workspace's engine budget for this month would be exceeded." };
  }

  private reservation(workspaceId: string, key: string) {
    return this.db
      .prepare("SELECT id, command_id, cost_usd_micros, scope_key FROM engine_budget_reservations WHERE workspace_id = ? AND reservation_key = ?")
      .bind(workspaceId, key)
      .first<ReservationRow>();
  }

  // ---- runs -----------------------------------------------------------------

  attachExecutor(executor: WorkflowExecutor): void {
    if (!executor || typeof executor.executeNode !== "function") throw new Error("An executor provides executeNode.");
    this.executor = executor;
  }

  async enqueueWorkflow(scope: Scope, plan: WorkflowPlan, idempotencyKey: string): Promise<RunRecord> {
    const live = await this.liveScope(scope);
    if (typeof idempotencyKey !== "string" || !KEY.test(idempotencyKey)) {
      throw new EngineHostInputError("An idempotency key is 1-200 letters, digits, dots, colons, dashes or underscores.");
    }
    planOrder(plan);
    const planJson = canonicalJson(plan);
    if (byteLength(planJson) > MAX_PLAN_BYTES) throw new EngineHostInputError("A plan is at most 256 KB.");
    const ownKey = scopeKey(live);
    const existing = await this.runByKey(live.workspaceId, idempotencyKey);
    if (existing) return this.sameRun(existing, planJson, ownKey);
    for (const node of plan.nodes) {
      if ((await digestOf(node.input)) !== node.inputDigest) {
        throw new HostAccessError("scope_denied", `Node ${node.nodeId}'s input does not match its digest.`);
      }
      if (node.risk === "read-only") continue;
      const approved = node.authorization.approvalId
        ? await this.liveApproval(live, { commandId: node.commandId, commandVersion: node.commandVersion, inputDigest: node.inputDigest, approvalId: node.authorization.approvalId })
        : null;
      if (!approved) throw new HostAccessError("scope_denied", `Node ${node.nodeId} needs a live approval for its exact input.`);
    }
    const id = `ern_${crypto.randomUUID()}`;
    const at = this.nowIso();
    const inserted = await this.db
      .prepare(
        "INSERT INTO engine_runs (id, workspace_id, business_id, project_id, scope_key, idempotency_key, plan_id, plan_digest, task_digest, plan_json, state, results_json, requested_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', '[]', ?, ?, ?) ON CONFLICT (workspace_id, idempotency_key) DO NOTHING",
      )
      .bind(id, live.workspaceId, live.businessId ?? null, live.projectId ?? null, ownKey, idempotencyKey, plan.planId, plan.planDigest, plan.taskDigest, planJson, live.actorId, at, at)
      .run();
    if (changes(inserted) !== 1) {
      const raced = await this.runByKey(live.workspaceId, idempotencyKey);
      if (raced) return this.sameRun(raced, planJson, ownKey);
      throw new Error("The run was not recorded.");
    }
    await this.record(live, "engine.run.queued", { runId: id, planId: plan.planId, planDigest: plan.planDigest, nodes: plan.nodes.length });
    const row = await this.runById(live, id);
    if (!row) throw new Error("The run was not recorded.");
    return runRecord(row);
  }

  private sameRun(row: RunRow, planJson: string, ownKey: string): RunRecord {
    if (row.scope_key !== ownKey || row.plan_json !== planJson) {
      throw new HostAccessError("conflict", "This idempotency key was already used for a different plan or scope.");
    }
    return runRecord(row);
  }

  private runByKey(workspaceId: string, idempotencyKey: string) {
    return this.db.prepare("SELECT * FROM engine_runs WHERE workspace_id = ? AND idempotency_key = ?").bind(workspaceId, idempotencyKey).first<RunRow>();
  }

  private runById(live: Scope, runId: string) {
    const id = cleanId(runId);
    if (!id) return Promise.resolve(null);
    return this.db
      .prepare("SELECT * FROM engine_runs WHERE id = ? AND workspace_id = ? AND scope_key = ?")
      .bind(id, live.workspaceId, scopeKey(live))
      .first<RunRow>();
  }

  async getWorkflow(scope: Scope, runId: string): Promise<RunRecord | null> {
    const live = await this.liveScope(scope);
    const row = await this.runById(live, runId);
    return row ? runRecord(row) : null;
  }

  async cancelWorkflow(scope: Scope, runId: string): Promise<RunRecord | null> {
    const live = await this.liveScope(scope);
    const row = await this.runById(live, runId);
    if (!row) return null;
    if (row.state === "queued" || row.state === "running") {
      const at = this.nowIso();
      const result = await this.db
        .prepare("UPDATE engine_runs SET state = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ? AND state IN ('queued', 'running')")
        .bind(at, at, row.id)
        .run();
      if (changes(result) === 1) await this.record(live, "engine.run.cancelled", { runId: row.id });
    }
    const current = await this.runById(live, row.id);
    return current ? runRecord(current) : null;
  }

  /**
   * Runs a queued plan with the attached executor, in dependency order, once. A queue consumer or a
   * request handler calls this; a second caller finds the run already claimed and gets its record.
   * Approvals are checked again before each write node, so an approval that expired in the queue blocks it.
   */
  async executeRun(scope: Scope, runId: string): Promise<RunRecord | null> {
    const live = await this.liveScope(scope);
    const executor = this.executor;
    if (!executor) throw new Error("No workflow executor is attached to this host.");
    const row = await this.runById(live, runId);
    if (!row) return null;
    if (row.state !== "queued") return runRecord(row);
    const lease = `lease_${crypto.randomUUID()}`;
    const startedAt = this.nowIso();
    const claimed = await this.db
      .prepare("UPDATE engine_runs SET state = 'running', lease_token = ?, started_at = ?, updated_at = ? WHERE id = ? AND state = 'queued'")
      .bind(lease, startedAt, startedAt, row.id)
      .run();
    if (changes(claimed) !== 1) {
      const current = await this.runById(live, row.id);
      return current ? runRecord(current) : null;
    }
    await this.record(live, "engine.run.started", { runId: row.id });
    const plan = JSON.parse(row.plan_json) as WorkflowPlan;
    const nodes = new Map(plan.nodes.map((node) => [node.nodeId, node]));
    const statuses = new Map<string, NodeResult["status"]>();
    const results: NodeResult[] = [];
    for (const nodeId of planOrder(plan)) {
      const state = await this.db.prepare("SELECT state FROM engine_runs WHERE id = ?").bind(row.id).first<{ state: RunState }>();
      if (state?.state !== "running") break;
      const node = nodes.get(nodeId) as PlanNode;
      const result = await this.runNode(live, executor, node, statuses);
      results.push(result);
      statuses.set(nodeId, result.status);
      await this.db
        .prepare("UPDATE engine_runs SET results_json = ?, updated_at = ? WHERE id = ? AND state = 'running' AND lease_token = ?")
        .bind(JSON.stringify(results), this.nowIso(), row.id, lease)
        .run();
    }
    const finalState: RunState = results.length === plan.nodes.length && results.every((result) => result.status === "succeeded") ? "succeeded" : "failed";
    const finishedAt = this.nowIso();
    const finished = await this.db
      .prepare("UPDATE engine_runs SET state = ?, completed_at = ?, updated_at = ? WHERE id = ? AND state = 'running' AND lease_token = ?")
      .bind(finalState, finishedAt, finishedAt, row.id, lease)
      .run();
    if (changes(finished) === 1) {
      await this.record(live, `engine.run.${finalState}`, { runId: row.id, results: results.map((result) => ({ nodeId: result.nodeId, status: result.status })) });
    }
    const current = await this.runById(live, row.id);
    return current ? runRecord(current) : null;
  }

  private async runNode(live: Scope, executor: WorkflowExecutor, node: PlanNode, statuses: Map<string, NodeResult["status"]>): Promise<NodeResult> {
    const blocked = (error: string): NodeResult => ({ nodeId: node.nodeId, status: "blocked", error, verification: [], latencyMs: 0 });
    const waitingOn = node.dependsOn.find((dependency) => statuses.get(dependency) !== "succeeded");
    if (waitingOn) return blocked(`Dependency ${waitingOn} did not succeed.`);
    if (node.risk !== "read-only") {
      const approved = node.authorization.approvalId
        ? await this.liveApproval(live, { commandId: node.commandId, commandVersion: node.commandVersion, inputDigest: node.inputDigest, approvalId: node.authorization.approvalId })
        : null;
      if (!approved) return blocked("The approval for this node expired or was withdrawn before it ran.");
    }
    const started = Date.now();
    try {
      const result = await executor.executeNode(live, node);
      const output = result?.output;
      if (output !== undefined && byteLength(canonicalJson(output)) > MAX_NODE_OUTPUT_BYTES) {
        return { nodeId: node.nodeId, status: "failed", error: "The node output is larger than 64 KB; store large outputs as artifacts.", verification: [], latencyMs: Date.now() - started };
      }
      const status = result && ["succeeded", "failed", "blocked"].includes(result.status) ? result.status : "failed";
      return {
        nodeId: node.nodeId,
        status,
        ...(output !== undefined ? { output, outputDigest: await digestOf(output) } : {}),
        ...(result?.error ? { error: String(result.error).slice(0, 500) } : {}),
        ...(Array.isArray(result?.issues) ? { issues: result.issues.slice(0, 50) } : {}),
        verification: Array.isArray(result?.verification) ? result.verification.slice(0, 50) : [],
        latencyMs: Date.now() - started,
      };
    } catch (error) {
      return { nodeId: node.nodeId, status: "failed", error: safeMessage(error), verification: [], latencyMs: Date.now() - started };
    }
  }

  // ---- events, artifacts and secrets ------------------------------------------

  async appendEvent(scope: Scope, event: EngineEvent): Promise<EventReceipt> {
    const live = await this.liveScope(scope);
    const type = typeof event?.type === "string" ? event.type.trim() : "";
    if (!EVENT_TYPE.test(type)) throw new EngineHostInputError("An event type is 1-80 letters, digits, dots, dashes or underscores.");
    if (!event.data || typeof event.data !== "object" || Array.isArray(event.data)) throw new EngineHostInputError("Event data must be an object.");
    if (event.runId !== undefined && !(await this.runById(live, event.runId))) {
      throw new HostAccessError("scope_denied", "This run is outside the scope.");
    }
    return this.record(live, `engine.${type}`, { ...(event.runId !== undefined ? { runId: event.runId } : {}), data: event.data });
  }

  private record(live: Scope, action: string, payload: Record<string, unknown>): Promise<EventReceipt> {
    return this.appendRecord(live.workspaceId, live.businessId ?? null, live.actorId, action, { ...(live.projectId ? { projectId: live.projectId } : {}), ...payload });
  }

  private async appendRecord(workspaceId: string, businessId: string | null, actor: string, action: string, payload: Record<string, unknown>): Promise<EventReceipt> {
    const detail = canonicalJson({ host: ENGINE_HOST_VERSION, ...payload });
    if (detail.length > MAX_EVENT_DETAIL_CHARS) throw new EngineHostInputError(`Engine event data is at most ${MAX_EVENT_DETAIL_CHARS} characters; store more as an artifact.`);
    const receipt = await appendActivityEvent(this.db, { workspaceId, businessId, actor, action, detail, createdAt: this.nowIso() });
    return { eventId: receipt.eventId, sequence: receipt.sequence, hash: receipt.hash };
  }

  async putArtifact(scope: Scope, artifact: ArtifactInput): Promise<ArtifactRef> {
    const live = await this.liveScope(scope);
    const kind = typeof artifact?.kind === "string" ? artifact.kind.trim() : "";
    if (!ARTIFACT_KIND.test(kind)) throw new EngineHostInputError("An artifact kind is 1-64 letters, digits, dots, dashes or underscores.");
    if (artifact.mediaType !== "application/json") throw new EngineHostInputError("Engine artifacts are application/json.");
    if (typeof artifact.content !== "string") throw new EngineHostInputError("Artifact content is text.");
    const size = byteLength(artifact.content);
    if (size > MAX_ARTIFACT_BYTES) throw new EngineHostInputError("An engine artifact is at most 256 KB.");
    try {
      JSON.parse(artifact.content);
    } catch {
      throw new EngineHostInputError("Artifact content must be valid JSON.");
    }
    const ref: ArtifactRef = { artifactId: `eart_${crypto.randomUUID()}`, sha256: await sha256Hex(artifact.content), kind, size };
    await this.db
      .prepare(
        "INSERT INTO engine_artifacts (id, workspace_id, business_id, project_id, scope_key, kind, media_type, sha256, size_bytes, content, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, 'application/json', ?, ?, ?, ?, ?)",
      )
      .bind(ref.artifactId, live.workspaceId, live.businessId ?? null, live.projectId ?? null, scopeKey(live), kind, ref.sha256, size, artifact.content, live.actorId, this.nowIso())
      .run();
    return ref;
  }

  async getArtifact(scope: Scope, artifactId: string): Promise<{ ref: ArtifactRef; content: string } | null> {
    const live = await this.liveScope(scope);
    const id = cleanId(artifactId);
    if (!id) return null;
    const row = await this.db
      .prepare("SELECT id, kind, sha256, size_bytes, content FROM engine_artifacts WHERE id = ? AND workspace_id = ? AND scope_key = ?")
      .bind(id, live.workspaceId, scopeKey(live))
      .first<{ id: string; kind: string; sha256: string; size_bytes: number; content: string }>();
    if (!row) return null;
    if ((await sha256Hex(row.content)) !== row.sha256) throw new Error("The stored artifact failed its integrity check.");
    return { ref: { artifactId: row.id, sha256: row.sha256, kind: row.kind, size: Number(row.size_bytes) }, content: row.content };
  }

  async getSecret(scope: Scope, providerRef: string): Promise<string | null> {
    const live = await this.liveScope(scope);
    const match = typeof providerRef === "string" ? providerRef.trim().match(PROVIDER_REF) : null;
    if (!match) return null;
    const providerId = match[1].toLowerCase();
    const row = await this.db
      .prepare(
        "SELECT secret_encrypted FROM ai_provider_connections WHERE workspace_id = ? AND lower(provider_id) = ? AND status IN ('connected', 'saved') AND secret_encrypted <> '' ORDER BY updated_at DESC LIMIT 1",
      )
      .bind(live.workspaceId, providerId)
      .first<{ secret_encrypted: string }>();
    if (!row) return null;
    const value = await this.openSecret(row.secret_encrypted);
    if (!value) return null;
    await this.record(live, "engine.secret.used", { providerRef: `ai:${providerId}` });
    return value;
  }
}

/**
 * Sets a workspace's engine budget. The caller has already checked the workspace `billing`
 * permission (the owner); this function does not authenticate.
 */
export async function setEngineBudget(
  db: EngineHostDb,
  input: { workspaceId: string; perRunUsd: number; monthlyTotalUsd: number; updatedBy: string; now?: Date },
): Promise<{ perRunUsd: number; monthlyTotalUsd: number }> {
  const workspaceId = cleanId(input.workspaceId);
  if (!workspaceId) throw new Error("A workspace is required.");
  const perRun = Number(input.perRunUsd);
  const total = Number(input.monthlyTotalUsd);
  if (![perRun, total].every((value) => Number.isFinite(value) && value >= 0 && value <= MAX_ESTIMATE_USD)) {
    throw new Error("Budget limits are amounts in USD between 0 and 100,000.");
  }
  if (perRun > total) throw new Error("The per-run limit cannot exceed the monthly total.");
  const at = (input.now || new Date()).toISOString();
  await db
    .prepare(
      "INSERT INTO engine_budgets (workspace_id, per_run_usd_micros, period_total_usd_micros, updated_by, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (workspace_id) DO UPDATE SET per_run_usd_micros = excluded.per_run_usd_micros, period_total_usd_micros = excluded.period_total_usd_micros, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
    )
    .bind(workspaceId, Math.round(perRun * MICROS_PER_USD), Math.round(total * MICROS_PER_USD), String(input.updatedBy || "").slice(0, 320), at)
    .run();
  return { perRunUsd: perRun, monthlyTotalUsd: total };
}
