/**
 * R1: the engine's HTTP interface to the Growth OS engine host, served under `/api/v1/engine`.
 *
 * Every route is a thin wrapper. `withPublicApiRead` and `withPublicApiMutation` apply the public API's
 * rules first: the credential and its scope (`actions:read` for reads, `actions:execute` for writes),
 * business scope, quotas and audit, and for writes the HMAC signature, single-use nonce, Idempotency-Key
 * and replay. Each call then resolves the principal again through the host from the same Bearer
 * credential and re-derives the scope from the database. A request only names the workspace, business
 * and delivery project; an actor, tenant, permission or autonomy level in it is never used.
 *
 * Not served here, by design:
 * - approval decisions: people decide in Growth OS, and the engine's credential can never decide one;
 * - secrets: provider keys stay inside the host, and the host built here cannot open the vault;
 * - running a queued plan: execution over HTTP (leases and node results) is a later step.
 */
import { env } from "cloudflare:workers";
import {
  ENGINE_HOST_BOUNDARY,
  ENGINE_HOST_VERSION,
  EngineHostInputError,
  GrowthfinalEngineHost,
  MAX_APPROVAL_TTL_MS,
  MAX_ARTIFACT_BYTES,
  MAX_EVENT_DETAIL_CHARS,
  MAX_NODE_OUTPUT_BYTES,
  MAX_PLAN_BYTES,
  MAX_PLAN_NODES,
} from "./engine-host";
import type { EngineHostDb } from "./engine-host";
import { HostAccessError } from "./engine-host-port";
import type { ArtifactInput, BudgetEstimate, CommandRef, EngineEvent, Principal, ProjectRef, Scope, WorkflowPlan } from "./engine-host-port";
import type { PublicApiScope } from "./public-api-contract";
import { PublicApiError, publicApiPepper } from "./public-api-runtime";
import type { PublicApiPrincipal } from "./public-api-runtime";
import { runtimeValue } from "./runtime";

export const ENGINE_HTTP_VERSION = "growthfinal-engine-http/1";
export const ENGINE_READ_SCOPE: PublicApiScope = "actions:read";
export const ENGINE_WRITE_SCOPE: PublicApiScope = "actions:execute";
/** Request bodies are read with the public API's bound, envelope included. */
export const ENGINE_MAX_REQUEST_BYTES = 262_144;

export const ENGINE_ROUTES = [
  { method: "GET", path: "/api/v1/engine", operation: "manifest" },
  { method: "GET", path: "/api/v1/engine/scope", operation: "resolveScope" },
  { method: "GET", path: "/api/v1/engine/authorize", operation: "authorizeCommand" },
  { method: "POST", path: "/api/v1/engine/approvals", operation: "requestApproval" },
  { method: "GET", path: "/api/v1/engine/approvals/{approvalId}", operation: "getApproval" },
  { method: "POST", path: "/api/v1/engine/reservations", operation: "checkBudget" },
  { method: "POST", path: "/api/v1/engine/runs", operation: "enqueueWorkflow" },
  { method: "GET", path: "/api/v1/engine/runs/{runId}", operation: "getWorkflow" },
  { method: "POST", path: "/api/v1/engine/runs/{runId}/cancel", operation: "cancelWorkflow" },
  { method: "POST", path: "/api/v1/engine/events", operation: "appendEvent" },
  { method: "POST", path: "/api/v1/engine/artifacts", operation: "putArtifact" },
  { method: "GET", path: "/api/v1/engine/artifacts/{artifactId}", operation: "getArtifact" },
] as const;

export const ENGINE_NOT_SERVED = [
  "Approval decisions: people decide in Growth OS, never with the engine's credential.",
  "Secrets: provider keys stay inside the host.",
  "Running a queued plan: execution over HTTP is a later step.",
] as const;

const HOST_ERROR_STATUS = { unauthenticated: 401, scope_denied: 403, conflict: 409 } as const;

type Fields = Record<string, unknown>;
type EngineCall = { host: GrowthfinalEngineHost; principal: Principal; scope: Scope };

function engineHost(): GrowthfinalEngineHost {
  return new GrowthfinalEngineHost({
    db: env.DB as unknown as EngineHostDb,
    credentialPepper: publicApiPepper(),
    // No route opens a secret, and this instance could not open one if asked.
    openSecret: async () => {
      throw new Error("The engine HTTP interface never opens secrets.");
    },
    production: runtimeValue("GROWTH_OS_LOCAL").toLowerCase() !== "true",
  });
}

/**
 * Host refusals become typed API errors, which the public API wrapper may store as the known result of
 * an operation. Any other failure stays untyped, so the wrapper treats its outcome as unknown.
 */
export function engineApiError(error: unknown): unknown {
  if (error instanceof PublicApiError) return error;
  if (error instanceof HostAccessError) return new PublicApiError(HOST_ERROR_STATUS[error.code], `engine_${error.code}`, error.message);
  if (error instanceof EngineHostInputError) return new PublicApiError(400, "engine_invalid_input", error.message);
  return error;
}

async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    throw engineApiError(error);
  }
}

function invalid(message: string): PublicApiError {
  return new PublicApiError(400, "engine_invalid_input", message);
}

function notFound(message: string): PublicApiError {
  return new PublicApiError(404, "engine_not_found", message);
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function refField(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") throw invalid(`${name} must be a string.`);
  return value;
}

function queryFields(request: Request): Fields {
  const query = new URL(request.url).searchParams;
  return Object.fromEntries(["workspaceId", "businessId", "projectId"].map((name) => [name, query.get(name) ?? undefined]));
}

/** The business a request names, for the public API's business-scope check. The host checks it again. */
export function engineBusinessId(source: Request | Fields): string {
  const value = source instanceof Request ? new URL(source.url).searchParams.get("businessId") : source.businessId;
  return typeof value === "string" ? value : "";
}

async function enginePrincipal(request: Request, apiPrincipal: PublicApiPrincipal) {
  const host = engineHost();
  const authorization = request.headers.get("authorization");
  const principal = await host.resolvePrincipal({ headers: { authorization: authorization ?? undefined } });
  // Both layers read the same credential. A mismatch would mean they read different headers.
  if (principal.actorId !== `api:${apiPrincipal.credentialId}` || principal.tenantId !== apiPrincipal.workspaceId) {
    throw new PublicApiError(401, "engine_unauthenticated", "The engine host could not confirm this credential.");
  }
  return { host, principal };
}

async function engineCall(request: Request, apiPrincipal: PublicApiPrincipal, fields: Fields): Promise<EngineCall> {
  const { host, principal } = await enginePrincipal(request, apiPrincipal);
  const businessId = refField(fields.businessId, "businessId");
  const projectId = refField(fields.projectId, "projectId");
  const ref: ProjectRef = {
    workspaceId: refField(fields.workspaceId, "workspaceId") ?? principal.tenantId,
    ...(businessId ? { businessId } : {}),
    ...(projectId ? { projectId } : {}),
  };
  return { host, principal, scope: await host.resolveScope(principal, ref) };
}

export function engineManifest(request: Request, apiPrincipal: PublicApiPrincipal) {
  return guarded(async () => {
    const { host, principal } = await enginePrincipal(request, apiPrincipal);
    return {
      interface: ENGINE_HTTP_VERSION,
      host: { id: host.hostId, version: ENGINE_HOST_VERSION, production: host.production, boundary: ENGINE_HOST_BOUNDARY },
      principal,
      scopes: { read: ENGINE_READ_SCOPE, write: ENGINE_WRITE_SCOPE },
      limits: {
        planNodes: MAX_PLAN_NODES,
        planBytes: MAX_PLAN_BYTES,
        artifactBytes: MAX_ARTIFACT_BYTES,
        nodeOutputBytes: MAX_NODE_OUTPUT_BYTES,
        eventDetailChars: MAX_EVENT_DETAIL_CHARS,
        approvalTtlMs: MAX_APPROVAL_TTL_MS,
        requestBytes: ENGINE_MAX_REQUEST_BYTES,
      },
      routes: ENGINE_ROUTES,
      notServed: ENGINE_NOT_SERVED,
    };
  });
}

export function engineScope(request: Request, apiPrincipal: PublicApiPrincipal) {
  return guarded(async () => (await engineCall(request, apiPrincipal, queryFields(request))).scope);
}

export function engineAuthorize(request: Request, apiPrincipal: PublicApiPrincipal) {
  return guarded(async () => {
    const call = await engineCall(request, apiPrincipal, queryFields(request));
    const query = new URL(request.url).searchParams;
    const flag = query.get("requiresApproval");
    // The host validates the reference and answers deny for a malformed one.
    const command = {
      id: query.get("commandId") ?? "",
      version: query.get("commandVersion") ?? "",
      risk: query.get("risk") ?? "",
      permissions: (query.get("permissions") ?? "").split(",").map((item) => item.trim()).filter(Boolean),
      requiresApproval: flag === "true" ? true : flag === "false" ? false : null,
    } as unknown as CommandRef;
    return call.host.authorizeCommand(call.scope, command, query.get("inputDigest") ?? "");
  });
}

export function engineRequestApproval(request: Request, apiPrincipal: PublicApiPrincipal, body: Fields) {
  return guarded(async () => {
    const call = await engineCall(request, apiPrincipal, body);
    return call.host.requestApproval(call.scope, body.command as CommandRef, text(body.inputDigest), text(body.expiresAt));
  });
}

export function engineApproval(request: Request, apiPrincipal: PublicApiPrincipal, approvalId: string) {
  return guarded(async () => {
    const call = await engineCall(request, apiPrincipal, queryFields(request));
    const record = await call.host.getApproval(call.scope, approvalId);
    if (!record) throw notFound("No approval with this id was requested by this credential in this scope.");
    return record;
  });
}

export function engineReserveBudget(request: Request, apiPrincipal: PublicApiPrincipal, body: Fields) {
  return guarded(async () => {
    const call = await engineCall(request, apiPrincipal, body);
    // The host refuses a malformed estimate with a reason, as the port defines.
    const estimate = {
      costUsd: typeof body.costUsd === "number" ? body.costUsd : Number.NaN,
      commandId: text(body.commandId),
      ...(body.reservationKey !== undefined ? { reservationKey: body.reservationKey } : {}),
    } as BudgetEstimate;
    return call.host.checkBudget(call.scope, estimate);
  });
}

export function engineEnqueueRun(request: Request, apiPrincipal: PublicApiPrincipal, body: Fields) {
  return guarded(async () => {
    const call = await engineCall(request, apiPrincipal, body);
    return call.host.enqueueWorkflow(call.scope, body.plan as WorkflowPlan, text(body.idempotencyKey));
  });
}

export function engineRun(request: Request, apiPrincipal: PublicApiPrincipal, runId: string) {
  return guarded(async () => {
    const call = await engineCall(request, apiPrincipal, queryFields(request));
    const run = await call.host.getWorkflow(call.scope, runId);
    if (!run) throw notFound("No run with this id in this scope.");
    return run;
  });
}

export function engineCancelRun(request: Request, apiPrincipal: PublicApiPrincipal, body: Fields, runId: string) {
  return guarded(async () => {
    const call = await engineCall(request, apiPrincipal, body);
    const run = await call.host.cancelWorkflow(call.scope, runId);
    if (!run) throw notFound("No run with this id in this scope.");
    return run;
  });
}

export function engineAppendEvent(request: Request, apiPrincipal: PublicApiPrincipal, body: Fields) {
  return guarded(async () => {
    const call = await engineCall(request, apiPrincipal, body);
    if (body.runId !== undefined && typeof body.runId !== "string") throw invalid("runId must be a string.");
    const event = {
      type: text(body.type),
      data: body.data,
      ...(typeof body.runId === "string" ? { runId: body.runId } : {}),
    } as EngineEvent;
    return call.host.appendEvent(call.scope, event);
  });
}

export function enginePutArtifact(request: Request, apiPrincipal: PublicApiPrincipal, body: Fields) {
  return guarded(async () => {
    const call = await engineCall(request, apiPrincipal, body);
    const artifact = { kind: text(body.kind), mediaType: body.mediaType, content: body.content } as ArtifactInput;
    return call.host.putArtifact(call.scope, artifact);
  });
}

export function engineArtifact(request: Request, apiPrincipal: PublicApiPrincipal, artifactId: string) {
  return guarded(async () => {
    const call = await engineCall(request, apiPrincipal, queryFields(request));
    const artifact = await call.host.getArtifact(call.scope, artifactId);
    if (!artifact) throw notFound("No artifact with this id in this scope.");
    return artifact;
  });
}
