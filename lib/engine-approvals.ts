/**
 * Engine approvals in the Growth OS workspace: the server side of the approval screen
 * (`/admin?view=approvals`, served by `/api/engine-approvals`).
 *
 * A connected engine asks the engine host for approval before a command that needs one
 * (`requestApproval`, over R1). People decide here; the engine's API credential never can.
 *
 * - Identity: the request's verified workspace identity (`workspaceAccessFromRequest`). The decider
 *   recorded is that person's email, never a display name and never an API credential.
 * - Visibility: every role sees the requests of the businesses it may access. A person limited to
 *   some businesses sees neither other businesses' requests nor requests for the whole workspace.
 * - Decision: only the workspace owner, or an admin whose business scope covers the request. The
 *   decision is bound to the person's current workspace and to the input digest shown on the screen,
 *   and goes through the host's `decideApproval`, which checks the decider again, lets a request be
 *   decided once and records `engine.approval.approved` or `engine.approval.rejected` in the
 *   activity log.
 * - A decision runs nothing. The engine can later run an approved command through its own
 *   credential, on exactly the approved input, in the approved scope and before the approval
 *   expires; the host checks all of that when the plan is queued.
 */
import { env } from "cloudflare:workers";
import { permissionsForRole, workspaceAccessFromRequest, type RequestWorkspaceAccess } from "./access";
import { EngineHostInputError, GrowthfinalEngineHost, type EngineHostDb } from "./engine-host";
import { HostAccessError } from "./engine-host-port";
import { ensureWorkspaceIdentity } from "./product-data";
import { RequestBoundaryError } from "./request-boundary";
import { runtimeValue } from "./runtime";
import type { WorkspaceRole } from "./types";

export const ENGINE_APPROVALS_BOUNDARY =
  "A decision runs nothing and cannot be changed. The engine can later run an approved command through its own credential, on exactly the input shown, in the same scope and before the approval expires.";

/** The most open requests one response lists, soonest expiry first. */
export const MAX_OPEN_APPROVALS = 100;
/** The most recent decisions and expired requests one response lists. */
export const MAX_RECENT_APPROVALS = 25;
export const MAX_DECISION_NOTE_CHARS = 500;

export type EngineApprovalStatus = "pending" | "approved" | "rejected" | "expired";

export type EngineApprovalItem = {
  approvalId: string;
  /** "expired" only for a request that expired while still pending; a decision keeps its status. */
  status: EngineApprovalStatus;
  /** True once the approval's expiry has passed, decided or not. */
  expired: boolean;
  commandId: string;
  commandVersion: string;
  /** The risk level the engine declared for the command, as the contract names it. */
  risk: string;
  /** The permissions the engine declared for the command. */
  permissions: string[];
  inputDigest: string;
  /** null: the request covers the whole workspace. */
  business: { id: string; name: string } | null;
  project: { id: string; key: string } | null;
  /** The engine's API credential that asked. */
  requestedBy: { actorId: string; credentialName: string };
  decidedBy: string;
  decisionNote: string;
  decidedAt: string | null;
  expiresAt: string;
  requestedAt: string;
  /** Whether the person viewing may decide this request now. The host checks again on decide. */
  canDecide: boolean;
};

export type EngineApprovalsState = {
  viewer: { email: string; role: WorkspaceRole; canApprove: boolean; businessScope: "all" | string[] };
  open: EngineApprovalItem[];
  openTotal: number;
  recent: EngineApprovalItem[];
  generatedAt: string;
  boundary: string;
};

export type EngineApprovalDecision = {
  approvalId: string;
  decision: "approved" | "rejected";
  inputDigest: string;
  note: string;
};

/** A refusal with an HTTP status and a message that is safe to show. Nothing was changed. */
export class EngineApprovalError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "EngineApprovalError";
    this.status = status;
  }
}

type ApprovalRow = {
  id: string;
  business_id: string | null;
  project_id: string | null;
  command_id: string;
  command_version: string;
  input_digest: string;
  risk: string;
  permissions_json: string;
  status: "pending" | "approved" | "rejected";
  requested_by: string;
  decided_by: string;
  decision_note: string;
  decided_at: string | null;
  expires_at: string;
  created_at: string;
  business_name: string | null;
  project_key: string | null;
  credential_name: string | null;
};

type Viewer = { access: RequestWorkspaceAccess; workspaceId: string; canApprove: boolean };

const APPROVAL_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/;
const DIGEST = /^[0-9a-f]{64}$/;
const HOST_ERROR_STATUS = { unauthenticated: 401, scope_denied: 403, conflict: 409 } as const;

const SELECT_APPROVALS = `SELECT a.id, a.business_id, a.project_id, a.command_id, a.command_version, a.input_digest, a.risk,
  a.permissions_json, a.status, a.requested_by, a.decided_by, a.decision_note, a.decided_at, a.expires_at, a.created_at,
  b.name AS business_name, p.project_key AS project_key, c.name AS credential_name
FROM engine_command_approvals a
LEFT JOIN businesses b ON b.id = a.business_id AND b.workspace_id = a.workspace_id
LEFT JOIN delivery_projects p ON p.id = a.project_id AND p.workspace_id = a.workspace_id
LEFT JOIN public_api_credentials c ON 'api:' || c.id = a.requested_by AND c.workspace_id = a.workspace_id`;

function db(): EngineHostDb {
  return env.DB as unknown as EngineHostDb;
}

/** The host instance people decide through. It resolves no API credential and opens no secret. */
function engineHost(): GrowthfinalEngineHost {
  return new GrowthfinalEngineHost({
    db: db(),
    credentialPepper: "",
    openSecret: async () => {
      throw new Error("The approval screen never opens secrets.");
    },
    production: runtimeValue("GROWTH_OS_LOCAL").toLowerCase() !== "true",
  });
}

async function viewerFor(request: Request): Promise<Viewer> {
  let access: RequestWorkspaceAccess;
  try {
    access = await workspaceAccessFromRequest(request);
  } catch (error) {
    if (error instanceof RequestBoundaryError) throw error;
    throw new EngineApprovalError(403, error instanceof Error ? error.message : "Sign in to this workspace to see engine approvals.");
  }
  // Local personal mode, and an owner whose workspace the product has not opened yet, have no id here.
  const workspaceId = access.workspaceId || (await ensureWorkspaceIdentity(access.ownerEmail)).id;
  return { access, workspaceId, canApprove: permissionsForRole(access.role).canApprove };
}

/** The business-scope condition for a person: everything, or only the listed businesses. */
function scopeClause(access: RequestWorkspaceAccess): { sql: string; values: unknown[] } {
  if (access.businessIds === null) return { sql: "", values: [] };
  return { sql: " AND a.business_id IN (SELECT value FROM json_each(?))", values: [JSON.stringify(access.businessIds)] };
}

function inScope(access: RequestWorkspaceAccess, businessId: string | null): boolean {
  return access.businessIds === null || (businessId !== null && access.businessIds.includes(businessId));
}

function permissionsOf(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.map((item) => String(item)).slice(0, 20) : [];
  } catch {
    return [];
  }
}

function itemOf(row: ApprovalRow, viewer: Viewer, nowMs: number): EngineApprovalItem {
  const expired = Date.parse(row.expires_at) <= nowMs;
  const status: EngineApprovalStatus = row.status === "pending" && expired ? "expired" : row.status;
  return {
    approvalId: row.id,
    status,
    expired,
    commandId: row.command_id,
    commandVersion: row.command_version,
    risk: row.risk,
    permissions: permissionsOf(row.permissions_json),
    inputDigest: row.input_digest,
    business: row.business_id ? { id: row.business_id, name: row.business_name || row.business_id } : null,
    project: row.project_id ? { id: row.project_id, key: row.project_key || row.project_id } : null,
    requestedBy: { actorId: row.requested_by, credentialName: row.credential_name || "API credential" },
    decidedBy: row.decided_by,
    decisionNote: row.decision_note,
    decidedAt: row.decided_at,
    expiresAt: row.expires_at,
    requestedAt: row.created_at,
    canDecide: status === "pending" && viewer.canApprove && inScope(viewer.access, row.business_id),
  };
}

async function stateFor(viewer: Viewer): Promise<EngineApprovalsState> {
  const now = new Date();
  const nowIso = now.toISOString();
  const scope = scopeClause(viewer.access);
  const open = await db()
    .prepare(`${SELECT_APPROVALS} WHERE a.workspace_id = ?${scope.sql} AND a.status = 'pending' AND a.expires_at > ? ORDER BY a.expires_at ASC, a.id ASC LIMIT ?`)
    .bind(viewer.workspaceId, ...scope.values, nowIso, MAX_OPEN_APPROVALS)
    .all<ApprovalRow>();
  const total = await db()
    .prepare(`SELECT COUNT(*) AS n FROM engine_command_approvals a WHERE a.workspace_id = ?${scope.sql} AND a.status = 'pending' AND a.expires_at > ?`)
    .bind(viewer.workspaceId, ...scope.values, nowIso)
    .first<{ n: number }>();
  const recent = await db()
    .prepare(
      `${SELECT_APPROVALS} WHERE a.workspace_id = ?${scope.sql} AND (a.status <> 'pending' OR a.expires_at <= ?) ORDER BY COALESCE(a.decided_at, a.expires_at) DESC, a.id DESC LIMIT ?`,
    )
    .bind(viewer.workspaceId, ...scope.values, nowIso, MAX_RECENT_APPROVALS)
    .all<ApprovalRow>();
  const nowMs = now.getTime();
  return {
    viewer: {
      email: viewer.access.memberEmail,
      role: viewer.access.role,
      canApprove: viewer.canApprove,
      businessScope: viewer.access.businessIds === null ? "all" : viewer.access.businessIds,
    },
    open: open.results.map((row) => itemOf(row, viewer, nowMs)),
    openTotal: Number(total?.n || 0),
    recent: recent.results.map((row) => itemOf(row, viewer, nowMs)),
    generatedAt: nowIso,
    boundary: ENGINE_APPROVALS_BOUNDARY,
  };
}

/** The engine approvals the signed-in person may see, open requests first. */
export async function engineApprovalsState(request: Request): Promise<EngineApprovalsState> {
  return stateFor(await viewerFor(request));
}

/** Checks a decision's shape. Throws an EngineApprovalError (400) on any defect. */
export function parseEngineApprovalDecision(input: unknown): EngineApprovalDecision {
  const body = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : null;
  if (!body) throw new EngineApprovalError(400, "Send the approval, the decision and the input digest you reviewed.");
  const approvalId = typeof body.approvalId === "string" ? body.approvalId.trim() : "";
  if (!APPROVAL_ID.test(approvalId)) throw new EngineApprovalError(400, "Choose an approval request.");
  if (body.decision !== "approved" && body.decision !== "rejected") throw new EngineApprovalError(400, "Decide with approved or rejected.");
  const inputDigest = typeof body.inputDigest === "string" ? body.inputDigest.trim().toLowerCase() : "";
  if (!DIGEST.test(inputDigest)) throw new EngineApprovalError(400, "Send the input digest of the request you reviewed.");
  if (body.note !== undefined && typeof body.note !== "string") throw new EngineApprovalError(400, "A decision note must be text.");
  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (note.length > MAX_DECISION_NOTE_CHARS) throw new EngineApprovalError(400, `A decision note is at most ${MAX_DECISION_NOTE_CHARS} characters.`);
  return { approvalId, decision: body.decision, inputDigest, note };
}

/**
 * Records the signed-in person's decision on one engine approval request and returns the updated list.
 * Refusals change nothing; the host lets a request be decided only once.
 */
export async function decideEngineApproval(
  request: Request,
  input: unknown,
): Promise<{ decided: { approvalId: string; status: "approved" | "rejected"; decidedBy: string }; state: EngineApprovalsState }> {
  const viewer = await viewerFor(request);
  const decision = parseEngineApprovalDecision(input);
  if (!viewer.canApprove) {
    throw new EngineApprovalError(403, "Only the workspace owner or an admin can decide engine approvals.");
  }
  const row = await db()
    .prepare("SELECT id, business_id, input_digest FROM engine_command_approvals WHERE id = ? AND workspace_id = ?")
    .bind(decision.approvalId, viewer.workspaceId)
    .first<{ id: string; business_id: string | null; input_digest: string }>();
  if (!row) throw new EngineApprovalError(404, "This approval request is not in your workspace.");
  if (!inScope(viewer.access, row.business_id)) {
    throw new EngineApprovalError(403, "This approval request is outside the businesses you are assigned to.");
  }
  if (row.input_digest !== decision.inputDigest) {
    throw new EngineApprovalError(409, "This request does not match the one you reviewed. Reload and review it again.");
  }
  try {
    const record = await engineHost().decideApproval(row.id, decision.decision, viewer.access.memberEmail, decision.note);
    return {
      decided: { approvalId: record.approvalId, status: decision.decision, decidedBy: record.decidedBy || viewer.access.memberEmail },
      state: await stateFor(viewer),
    };
  } catch (error) {
    if (error instanceof HostAccessError) throw new EngineApprovalError(HOST_ERROR_STATUS[error.code], error.message);
    if (error instanceof EngineHostInputError) throw new EngineApprovalError(400, error.message);
    throw error;
  }
}

/** A database that has not been migrated to 0082_engine_host yet (a local database, typically). */
function missingEngineTables(error: unknown): boolean {
  const cause = error instanceof Error ? (error as Error & { cause?: unknown }).cause : undefined;
  const text = [error, cause].map((item) => (item instanceof Error ? item.message : "")).join(" ");
  return /no such table: engine_/i.test(text);
}

/** The HTTP status and safe message for an error from this module or the request boundary. */
export function engineApprovalErrorResponse(error: unknown): { status: number; error: string } {
  if (error instanceof EngineApprovalError || error instanceof RequestBoundaryError) return { status: error.status, error: error.message };
  if (missingEngineTables(error)) {
    return {
      status: 503,
      error: "This database does not have the engine tables yet. Apply the database migrations (0082_engine_host); for a local database, run npm run local:migrate.",
    };
  }
  return { status: 500, error: "Engine approvals could not be loaded or saved. Reload to see the current state." };
}
