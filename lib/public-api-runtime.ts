import {env} from "cloudflare:workers";
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  businesses,
  publicApiAuditEvents,
  publicApiCredentials,
  publicApiIdempotencyRecords,
  publicApiNonces,
  publicApiRateWindows,
  publicApiUsageMonthly,
  workspaces,
} from "@/db/schema";
import { credentialFingerprint } from "./credential-vault";
import {
  PUBLIC_API_ENGINE_VERSION,
  PUBLIC_API_IDEMPOTENCY_TTL_HOURS,
  PUBLIC_API_SCOPES,
  PUBLIC_API_VERSION,
  constantTimeEqual,
  createPublicApiCredentialToken,
  hashPublicApiSecret,
  normalizeBusinessScope,
  normalizePublicApiScopes,
  parsePublicApiCredentialToken,
  publicApiRequestHash,
  sha256Hex,
  verifyPublicApiRequestSignature,
  type PublicApiScope,
  type PublicWebhookEventType,
} from "./public-api-contract";
import { ensureWorkspaceIdentity } from "./product-data";
import { runtimeValue } from "./runtime";
import {readBoundedText, RequestBoundaryError} from './request-boundary';
import {commitApiResponse, processApiReceiptOutbox, type ApiAuditIntent} from './public-api-receipts';
import {
  createWebhookSubscription,
  deliverDueWebhooks,
  enqueueWebhookEvent,
  enqueueWebhookTestEvent,
  listWebhookControlState,
  rotateWebhookSigningSecret,
  setWebhookSubscriptionStatus,
} from "./webhook-delivery";

export class PublicApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "PublicApiError";
    this.status = status;
    this.code = code;
  }
}

export type PublicApiPrincipal = {
  requestId: string;
  credentialId: string;
  credentialName: string;
  workspaceId: string;
  ownerEmail: string;
  scopes: PublicApiScope[];
  businessIds: string[] | null;
  rate: {
    limit: number;
    remaining: number;
    resetAt: string;
    monthlyRequestLimit: number;
    monthlyRequestsRemaining: number;
    monthlyCostLimit: number;
    monthlyCostRemaining: number;
  };
};

type PublicApiHandlerResult = {
  data: unknown;
  status?: number;
  meta?: Record<string, unknown>;
  event?: {
    type: PublicWebhookEventType;
    businessId?: string | null;
    data: Record<string, unknown>;
  };
};

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

function safeJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

/** Pepper of the credential secret hashes. Exported so the engine host checks credentials with the same value. */
export function publicApiPepper() {
  return (
    runtimeValue("GROWTH_OS_PUBLIC_API_KEY_PEPPER") ||
    runtimeValue("GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY")
  );
}

function pathWithQuery(request: Request) {
  const url = new URL(request.url);
  return `${url.pathname}${url.search}`;
}

function bearerToken(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    throw new PublicApiError(
      401,
      "missing_api_key",
      "Supply a Growth OS API credential as an Authorization Bearer token.",
    );
  }
  return match[1].trim();
}

function parseStoredBusinessScope(value: string) {
  const parsed = normalizeBusinessScope(safeJson<unknown>(value, []));
  return parsed.includes("*") ? null : parsed;
}

function monthStart(date = new Date()) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1),
  ).toISOString();
}

function minuteWindow(date = new Date()) {
  return new Date(Math.floor(date.getTime() / 60_000) * 60_000).toISOString();
}

function rateReset(windowStart: string) {
  return new Date(new Date(windowStart).getTime() + 60_000).toISOString();
}

async function consumeCredentialQuota(
  credential: typeof publicApiCredentials.$inferSelect,
  costUnits: number,
) {
  const timestamp=now(),windowStart=minuteWindow(),periodStart=monthStart(),guard='api-quota:'+crypto.randomUUID();
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO research_commit_checks(id,allowed) VALUES(?,CASE WHEN
       COALESCE((SELECT request_count FROM public_api_rate_windows WHERE credential_id=? AND window_start=?),0)<?
       AND COALESCE((SELECT request_count FROM public_api_usage_monthly WHERE credential_id=? AND period_start=?),0)<?
       AND COALESCE((SELECT cost_units FROM public_api_usage_monthly WHERE credential_id=? AND period_start=?),0)+?<=?
       THEN 1 ELSE NULL END)`).bind(guard,credential.id,windowStart,credential.rateLimitPerMinute,credential.id,periodStart,credential.monthlyRequestQuota,credential.id,periodStart,costUnits,credential.monthlyCostQuotaUnits),
      env.DB.prepare(`INSERT INTO public_api_rate_windows(id,credential_id,window_start,request_count,cost_units,updated_at) VALUES(?,?,?,1,?,?) ON CONFLICT(credential_id,window_start) DO UPDATE SET request_count=request_count+1,cost_units=cost_units+excluded.cost_units,updated_at=excluded.updated_at`).bind(`rate:${credential.id}:${windowStart}`,credential.id,windowStart,costUnits,timestamp),
      env.DB.prepare(`INSERT INTO public_api_usage_monthly(id,workspace_id,credential_id,period_start,request_count,cost_units,updated_at) VALUES(?,?,?,?,1,?,?) ON CONFLICT(credential_id,period_start) DO UPDATE SET request_count=request_count+1,cost_units=cost_units+excluded.cost_units,updated_at=excluded.updated_at`).bind(`usage:${credential.id}:${periodStart}`,credential.workspaceId,credential.id,periodStart,costUnits,timestamp),
      env.DB.prepare('UPDATE public_api_credentials SET last_used_at=?,updated_at=? WHERE id=?').bind(timestamp,timestamp,credential.id),
      env.DB.prepare('DELETE FROM research_commit_checks WHERE id=?').bind(guard),
    ]);
  }catch(error){
    if(String(error).includes('NOT NULL')||String(error).includes('constraint'))throw new PublicApiError(429,'quota_exhausted','This credential reached its request or cost quota.');throw error;
  }
  const rate=await env.DB.prepare('SELECT request_count FROM public_api_rate_windows WHERE credential_id=? AND window_start=?').bind(credential.id,windowStart).first<{request_count:number}>();
  const usage=await env.DB.prepare('SELECT request_count,cost_units FROM public_api_usage_monthly WHERE credential_id=? AND period_start=?').bind(credential.id,periodStart).first<{request_count:number;cost_units:number}>();
  return {limit:credential.rateLimitPerMinute,remaining:Math.max(0,credential.rateLimitPerMinute-(rate?.request_count||0)),resetAt:rateReset(windowStart),monthlyRequestLimit:credential.monthlyRequestQuota,monthlyRequestsRemaining:Math.max(0,credential.monthlyRequestQuota-(usage?.request_count||0)),monthlyCostLimit:credential.monthlyCostQuotaUnits,monthlyCostRemaining:Math.max(0,credential.monthlyCostQuotaUnits-(usage?.cost_units||0))};

}

async function persistNonce(input: {
  credentialId: string;
  nonce: string;
  requestTimestamp: string;
}) {
  const db = getDb();
  const timestamp = now();
  await db.delete(publicApiNonces).where(lt(publicApiNonces.expiresAt, timestamp));
  const nonceHash = await sha256Hex(input.nonce);
  const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
  const inserted = await db
    .insert(publicApiNonces)
    .values({
      id: `nonce:${input.credentialId}:${nonceHash}`,
      credentialId: input.credentialId,
      nonceHash,
      requestTimestamp: input.requestTimestamp,
      expiresAt,
    })
    .onConflictDoNothing()
    .returning({ id: publicApiNonces.id });
  if (!inserted.length) {
    throw new PublicApiError(
      409,
      "replayed_request",
      "This signed request nonce has already been consumed.",
    );
  }
}

async function authenticatePublicApiRequest(input: {
  request: Request;
  requiredScope: PublicApiScope;
  body: string;
  signed: boolean;
  costUnits: number;
  requestId: string;
  businessId?: string;
}) {
  await ensureRuntimeSchema();
  const tokenValue = bearerToken(input.request);
  const token = parsePublicApiCredentialToken(tokenValue);
  if (!token) {
    throw new PublicApiError(
      401,
      "invalid_api_key",
      "The Growth OS API credential format is invalid.",
    );
  }
  const db = getDb();
  const credential = await db.query.publicApiCredentials.findFirst({
    where: eq(publicApiCredentials.id, token.keyId),
  });
  const invalid = () =>
    new PublicApiError(
      401,
      "invalid_api_key",
      "The Growth OS API credential is invalid, expired or revoked.",
    );
  if (!credential || credential.mode !== token.mode) throw invalid();
  if (!['active', 'rotating'].includes(credential.status)) throw invalid();
  if (credential.expiresAt && credential.expiresAt <= now()) throw invalid();
  const suppliedHash = await hashPublicApiSecret(token.secret, publicApiPepper());
  if (!constantTimeEqual(suppliedHash, credential.secretHash)) throw invalid();

  const scopes = normalizePublicApiScopes(
    safeJson<unknown>(credential.scopesJson, []),
  );
  if (!scopes.includes(input.requiredScope)) {
    throw new PublicApiError(
      403,
      "insufficient_scope",
      `This operation requires the ${input.requiredScope} scope.`,
    );
  }
  const businessIds = parseStoredBusinessScope(credential.businessScopeJson);
  if (
    input.businessId &&
    businessIds !== null &&
    !businessIds.includes(input.businessId)
  ) {
    throw new PublicApiError(
      403,
      "business_scope_denied",
      "The requested business is outside this credential's business scope.",
    );
  }
  const workspace = await db.query.workspaces.findFirst({
    where: eq(workspaces.id, credential.workspaceId),
  });
  if (!workspace) throw invalid();

  if (input.signed) {
    const timestamp = input.request.headers.get("x-growthos-timestamp") || "";
    const nonce = input.request.headers.get("x-growthos-nonce") || "";
    const suppliedSignature =
      input.request.headers.get("x-growthos-signature") || "";
    const verification = await verifyPublicApiRequestSignature({
      secret: token.secret,
      suppliedSignature,
      timestamp,
      nonce,
      method: input.request.method,
      pathWithQuery: pathWithQuery(input.request),
      body: input.body,
    });
    if (!verification.valid) {
      throw new PublicApiError(
        401,
        "invalid_request_signature",
        `The signed request was rejected (${verification.reason}).`,
      );
    }
    await persistNonce({
      credentialId: credential.id,
      nonce,
      requestTimestamp: timestamp,
    });
  }

  const rate = await consumeCredentialQuota(
    credential,
    Math.max(1, Math.floor(input.costUnits)),
  );
  return {
    requestId: input.requestId,
    credentialId: credential.id,
    credentialName: credential.name,
    workspaceId: credential.workspaceId,
    ownerEmail: workspace.ownerEmail,
    scopes,
    businessIds,
    rate,
  } satisfies PublicApiPrincipal;
}

export function assertPublicApiBusinessAccess(
  principal: PublicApiPrincipal,
  businessId: string,
) {
  if (
    principal.businessIds !== null &&
    !principal.businessIds.includes(businessId)
  ) {
    throw new PublicApiError(
      403,
      "business_scope_denied",
      "The requested business is outside this credential's business scope.",
    );
  }
}

function publicHeaders(principal?: PublicApiPrincipal) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-GrowthOS-API-Version": PUBLIC_API_VERSION,
  };
  if (principal) {
    headers["X-Request-Id"] = principal.requestId;
    headers["X-RateLimit-Limit"] = String(principal.rate.limit);
    headers["X-RateLimit-Remaining"] = String(principal.rate.remaining);
    headers["X-RateLimit-Reset"] = principal.rate.resetAt;
  }
  return headers;
}

function successBody(
  principal: PublicApiPrincipal,
  result: PublicApiHandlerResult,
) {
  return JSON.stringify({
    data: result.data,
    meta: {
      api_version: PUBLIC_API_VERSION,
      engine_version: PUBLIC_API_ENGINE_VERSION,
      request_id: principal.requestId,
      ...result.meta,
    },
  });
}

function publicApiError(error: unknown, requestId: string) {
  const typed = error instanceof PublicApiError || error instanceof RequestBoundaryError;
  const status = typed ? error.status : 500;
  const code =
    typed ? error.code : "internal_error";
  const message =
    typed ? error.message : "The service could not complete this request. Retry using the same operation key.";
  return {
    status,
    code,
    body: JSON.stringify({
      error: { code, message, request_id: requestId },
    }),
  };
}

async function requestIpHash(request: Request) {
  const ip =
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  return sha256Hex(`${publicApiPepper()}\n${ip}`);
}

async function auditPublicApiRequest(input: {
  request: Request;
  principal: PublicApiPrincipal;
  businessId?: string;
  requiredScope: PublicApiScope;
  outcome: string;
  statusCode: number;
  idempotencyKey?: string;
  requestHash?: string;
  detail?: string;
}) {
  await getDb()
    .insert(publicApiAuditEvents)
    .values({
      id: id("paudit"),
      requestId: input.principal.requestId,
      workspaceId: input.principal.workspaceId,
      credentialId: input.principal.credentialId,
      businessId: input.businessId || null,
      actor: `api-key:${input.principal.credentialId}`,
      method: input.request.method.toUpperCase(),
      path: pathWithQuery(input.request).slice(0, 500),
      requiredScope: input.requiredScope,
      outcome: input.outcome,
      statusCode: input.statusCode,
      idempotencyKey: input.idempotencyKey?.slice(0, 200) || "",
      requestHash: input.requestHash || "",
      ipHash: await requestIpHash(input.request),
      userAgent: (input.request.headers.get("user-agent") || "").slice(0, 300),
      detail: String(input.detail || "").slice(0, 1_000),
    })
    .onConflictDoNothing();
}

async function beginIdempotentRequest(input: {
  principal: PublicApiPrincipal;
  request: Request;
  body: string;
}) {
  const key = input.request.headers.get("idempotency-key")?.trim() || "";
  if (!/^[a-z0-9][a-z0-9_.:-]{7,199}$/i.test(key)) {
    throw new PublicApiError(
      400,
      "missing_idempotency_key",
      "Mutating requests require an Idempotency-Key of 8–200 safe characters.",
    );
  }
  const requestHash = await publicApiRequestHash({
    credentialId: input.principal.credentialId,
    method: input.request.method,
    pathWithQuery: pathWithQuery(input.request),
    body: input.body,
  });
  const db = getDb();
  const existing = await db.query.publicApiIdempotencyRecords.findFirst({
    where: and(
      eq(publicApiIdempotencyRecords.credentialId, input.principal.credentialId),
      eq(publicApiIdempotencyRecords.idempotencyKey, key),
    ),
  });
  if (existing) {
    if (existing.workspaceId !== input.principal.workspaceId) throw new PublicApiError(409, 'idempotency_scope_conflict', 'This operation belongs to another workspace context.');
    if (existing.requestHash !== requestHash) {
      throw new PublicApiError(
        409,
        "idempotency_conflict",
        "This Idempotency-Key was already used with a different request.",
      );
    }
    if (existing.state === "completed" && existing.responseStatus !== null) {
      return { key, requestHash, replay: existing } as const;
    }
    const expired = (existing.leaseExpiresAt || existing.expiresAt) <= now();
    if (existing.state === 'accepted' && expired) {
      const token = crypto.randomUUID(), at = now();
      const claimed = await env.DB.prepare(`UPDATE public_api_idempotency_records SET lease_token=?,lease_expires_at=?,updated_at=? WHERE id=? AND state='accepted' AND COALESCE(lease_expires_at,expires_at)<=? RETURNING id`).bind(token, new Date(Date.now() + 300_000).toISOString(), at, existing.id, at).all();
      if (claimed.results?.length) return {key, requestHash, recordId: existing.id, token, replay: null} as const;
    }
    if (existing.state === 'review-needed' || (existing.state === 'processing' && expired)) {
      await env.DB.prepare(`UPDATE public_api_idempotency_records SET state='review-needed',error_code='operation_review_required',updated_at=? WHERE id=? AND state='processing' AND COALESCE(lease_expires_at,expires_at)<=?`).bind(now(), existing.id, now()).run();
      throw new PublicApiError(409, 'operation_review_required', 'This interrupted operation needs reconciliation. Its outcome is unknown; do not create a new operation key. Review it in API controls.');
    }
    throw new PublicApiError(
      409,
      "request_in_progress",
      "An identical request with this Idempotency-Key is still processing.",
    );
  }
  const timestamp = now();
  const expiresAt = new Date(
    Date.now() + PUBLIC_API_IDEMPOTENCY_TTL_HOURS * 3_600_000,
  ).toISOString();
  const recordId = id("pidem");
  const token = crypto.randomUUID();
  const inserted = await db
    .insert(publicApiIdempotencyRecords)
    .values({
      id: recordId,
      workspaceId: input.principal.workspaceId,
      credentialId: input.principal.credentialId,
      idempotencyKey: key,
      method: input.request.method.toUpperCase(),
      path: pathWithQuery(input.request),
      requestHash,
      state: "accepted",
      leaseToken: token,
      leaseExpiresAt: new Date(Date.now() + 300_000).toISOString(),
      expiresAt,
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    .onConflictDoNothing()
    .returning({ id: publicApiIdempotencyRecords.id });
  if (!inserted.length) {
    throw new PublicApiError(
      409,
      "request_in_progress",
      "An identical idempotent request won the write race and is processing.",
    );
  }
  return { key, requestHash, recordId, token, replay: null } as const;
}

async function apiAuditIntent(input: Parameters<typeof auditPublicApiRequest>[0]): Promise<ApiAuditIntent> {
  return {id: id('paudit'), requestId: input.principal.requestId, workspaceId: input.principal.workspaceId,
    credentialId: input.principal.credentialId, businessId: input.businessId || null, actor: `api-key:${input.principal.credentialId}`,
    method: input.request.method.toUpperCase(), path: pathWithQuery(input.request).slice(0,500), requiredScope: input.requiredScope,
    outcome: input.outcome, statusCode: input.statusCode, idempotencyKey: input.idempotencyKey || '', requestHash: input.requestHash || '',
    ipHash: await requestIpHash(input.request), userAgent: (input.request.headers.get('user-agent') || '').slice(0,300), detail: '', createdAt: now()};
}

export async function withPublicApiRead(input: {
  request: Request;
  requiredScope: PublicApiScope;
  businessId?: string;
  costUnits?: number;
  handler: (principal: PublicApiPrincipal) => Promise<PublicApiHandlerResult>;
}) {
  const requestId = id("req");
  let principal: PublicApiPrincipal | undefined;
  try {
    principal = await authenticatePublicApiRequest({
      request: input.request,
      requiredScope: input.requiredScope,
      body: "",
      signed: false,
      costUnits: input.costUnits || 1,
      requestId,
      businessId: input.businessId,
    });
    const result = await input.handler(principal);
    const status = result.status || 200;
    const body = successBody(principal, result);
    await auditPublicApiRequest({
      request: input.request,
      principal,
      businessId: input.businessId,
      requiredScope: input.requiredScope,
      outcome: "succeeded",
      statusCode: status,
    }).catch(() => undefined);
    return new Response(body, { status, headers: publicHeaders(principal) });
  } catch (error) {
    const failure = publicApiError(error, requestId);
    if (principal) {
      await auditPublicApiRequest({
        request: input.request,
        principal,
        businessId: input.businessId,
        requiredScope: input.requiredScope,
        outcome: failure.code,
        statusCode: failure.status,
        detail: error instanceof Error ? error.message : "",
      }).catch(() => null);
    }
    return new Response(failure.body, {
      status: failure.status,
      headers: publicHeaders(principal),
    });
  }
}

export async function withPublicApiMutation(input: {
  request: Request;
  requiredScope: PublicApiScope;
  businessId?: (body: Record<string, unknown>) => string;
  costUnits?: number;
  handler: (
    principal: PublicApiPrincipal,
    body: Record<string, unknown>,
  ) => Promise<PublicApiHandlerResult>;
}) {
  const requestId = id("req");
  let rawBody = '';
  let parsed: Record<string, unknown> = {};
  let principal: PublicApiPrincipal | undefined;
  let idempotency:
    | Awaited<ReturnType<typeof beginIdempotentRequest>>
    | undefined;
  let businessId = "";
  let executionStarted = false;
  try {
    // Reject missing/invalid credential syntax before consuming an upload.
    if (!parsePublicApiCredentialToken(bearerToken(input.request))) throw new PublicApiError(401, 'invalid_api_key', 'Supply a valid Growth OS API credential.');
    if ((input.request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() !== 'application/json') throw new PublicApiError(415, 'unsupported_media_type', 'Use application/json for signed mutations.');
    rawBody = await readBoundedText(input.request);
    try {
      parsed = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
    } catch {
      throw new PublicApiError(
        400,
        "invalid_json",
        "The request body must be valid JSON.",
      );
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new PublicApiError(
        400,
        "invalid_json",
        "The request body must be a JSON object.",
      );
    }
    businessId = input.businessId?.(parsed) || "";
    principal = await authenticatePublicApiRequest({
      request: input.request,
      requiredScope: input.requiredScope,
      body: rawBody,
      signed: true,
      costUnits: input.costUnits || 1,
      requestId,
      businessId,
    });
    if (!businessId && principal.businessIds !== null) {
      throw new PublicApiError(
        403,
        "workspace_scope_denied",
        "A business-scoped credential cannot create workspace-wide resources.",
      );
    }
    idempotency = await beginIdempotentRequest({
      principal,
      request: input.request,
      body: rawBody,
    });
    if (idempotency.replay) {
      const headers = {
        ...publicHeaders(principal),
        ...safeJson<Record<string, string>>(
          idempotency.replay.responseHeadersJson,
          {},
        ),
        "Idempotent-Replayed": "true",
      };
      await auditPublicApiRequest({
        request: input.request,
        principal,
        businessId,
        requiredScope: input.requiredScope,
        outcome: "idempotent_replay",
        statusCode: idempotency.replay.responseStatus || 200,
        idempotencyKey: idempotency.key,
        requestHash: idempotency.requestHash,
      }).catch(() => undefined);
      return new Response(idempotency.replay.responseBody, {
        status: idempotency.replay.responseStatus || 200,
        headers,
      });
    }

    const claimed = await env.DB.prepare(`UPDATE public_api_idempotency_records SET state='processing',updated_at=? WHERE id=? AND lease_token=? AND state='accepted' AND lease_expires_at>? RETURNING id`).bind(now(), idempotency.recordId, idempotency.token, now()).all();
    if (!claimed.results?.length) throw new PublicApiError(409, 'operation_lease_lost', 'This operation changed. Retry with the same operation key.');
    executionStarted = true;
    const result = await input.handler(principal, parsed);
    const status = result.status || 200;
    const body = successBody(principal, result);
    const headers = publicHeaders(principal);
    const audit = await apiAuditIntent({request: input.request, principal, businessId, requiredScope: input.requiredScope,
      outcome: 'succeeded', statusCode: status, idempotencyKey: idempotency.key, requestHash: idempotency.requestHash});
    await commitApiResponse({
      recordId: idempotency.recordId,
      token: idempotency.token,
      workspaceId: principal.workspaceId,
      status,
      headers,
      body,
      audit,
      event: result.event,
    });
    // This is delivery of committed intent, never a condition for API success.
    await processApiReceiptOutbox(5, principal.workspaceId).catch(() => undefined);
    return new Response(body, { status, headers });
  } catch (error) {
    // A typed 4xx is an explicit pre-effect validation/permission decision.
    // Persist that known result; untyped failures may hide a committed effect.
    if (executionStarted && error instanceof PublicApiError && error.status >= 400 && error.status < 500 && principal && idempotency && !idempotency.replay && 'recordId' in idempotency) {
      const known = publicApiError(error, requestId), headers = publicHeaders(principal);
      try {
        const audit = await apiAuditIntent({request: input.request, principal, businessId, requiredScope: input.requiredScope, outcome: known.code, statusCode: known.status, idempotencyKey: idempotency.key, requestHash: idempotency.requestHash});
        await commitApiResponse({recordId: idempotency.recordId, token: idempotency.token, workspaceId: principal.workspaceId, status: known.status, headers, body: known.body, errorCode: known.code, audit});
        await processApiReceiptOutbox(5, principal.workspaceId).catch(() => undefined);
        return new Response(known.body, {status: known.status, headers});
      } catch { /* The typed result could not be saved; preserve review state. */ }
    }
    const failure = publicApiError(executionStarted ? new PublicApiError(503, 'operation_review_required', 'This operation may have completed. Its result needs reconciliation in API controls; keep the same operation key.') : error, requestId);
    const headers = publicHeaders(principal);
    if (executionStarted && principal && idempotency && !idempotency.replay && 'recordId' in idempotency) {
      // The handler may already have committed an effect. Preserve ambiguity
      // instead of caching an invented failure or allowing a duplicate replay.
      try {await env.DB.prepare(`UPDATE public_api_idempotency_records SET state='review-needed',error_code='operation_review_required',updated_at=? WHERE id=? AND lease_token=? AND state='processing'`).bind(now(), idempotency.recordId, idempotency.token).run();} catch { /* Original failure remains structured; reconcile the lease when storage recovers. */ }
    }
    if (principal) {
      await auditPublicApiRequest({
        request: input.request,
        principal,
        businessId,
        requiredScope: input.requiredScope,
        outcome: failure.code,
        statusCode: failure.status,
        idempotencyKey: idempotency?.key,
        requestHash: idempotency?.requestHash,
        detail: error instanceof Error ? error.message : "",
      }).catch(() => null);
    }
    return new Response(failure.body, {
      status: failure.status,
      headers,
    });
  }
}

function credentialView(row: typeof publicApiCredentials.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    mode: row.mode,
    tokenHint: `${row.tokenPrefix}…${row.tokenLastFour}`,
    secretFingerprint: row.secretFingerprint,
    scopes: normalizePublicApiScopes(safeJson<unknown>(row.scopesJson, [])),
    businessScope: parseStoredBusinessScope(row.businessScopeJson) || "all",
    status: row.status,
    rateLimitPerMinute: row.rateLimitPerMinute,
    monthlyRequestQuota: row.monthlyRequestQuota,
    monthlyCostQuotaUnits: row.monthlyCostQuotaUnits,
    predecessorCredentialId: row.predecessorCredentialId || null,
    successorCredentialId: row.successorCredentialId || null,
    expiresAt: row.expiresAt,
    lastUsedAt: row.lastUsedAt,
    rotatedAt: row.rotatedAt,
    revokedAt: row.revokedAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function validateManagedBusinessScope(workspaceId: string, value: unknown) {
  const scope = normalizeBusinessScope(value);
  if (!scope.length) throw new Error("Choose at least one business or all businesses.");
  if (scope.includes("*")) return ["*"];
  const rows = await getDb()
    .select({ id: businesses.id })
    .from(businesses)
    .where(
      and(
        eq(businesses.workspaceId, workspaceId),
        inArray(businesses.id, scope),
      ),
    );
  if (rows.length !== scope.length) {
    throw new Error("One or more businesses are outside this workspace.");
  }
  return scope;
}

export async function createPublicApiCredential(input: {
  ownerEmail: string;
  actor: string;
  name: string;
  mode?: "live" | "test";
  scopes: unknown;
  businessScope: unknown;
  expiresInDays?: number | null;
  rateLimitPerMinute?: number;
  monthlyRequestQuota?: number;
  monthlyCostQuotaUnits?: number;
  predecessorCredentialId?: string;
}) {
  await ensureRuntimeSchema();
  const workspace = await ensureWorkspaceIdentity(input.ownerEmail);
  const scopes = normalizePublicApiScopes(input.scopes);
  if (!scopes.length) throw new Error("Choose at least one public API scope.");
  const businessScope = await validateManagedBusinessScope(
    workspace.id,
    input.businessScope,
  );
  const credentialId = id("pak");
  const token = createPublicApiCredentialToken(
    credentialId,
    input.mode || "live",
  );
  const timestamp = now();
  const requestedExpiry = Number(input.expiresInDays);
  const expiresInDays =
    input.expiresInDays === null || input.expiresInDays === undefined
      ? 90
      : Number.isFinite(requestedExpiry)
        ? Math.max(1, Math.min(730, Math.floor(requestedExpiry)))
        : 90;
  const expiresAt = new Date(
    Date.now() + expiresInDays * 86_400_000,
  ).toISOString();
  const requestedRate = Number(input.rateLimitPerMinute);
  const rateLimitPerMinute = Math.max(
    1,
    Math.min(1_000, Number.isFinite(requestedRate) ? Math.floor(requestedRate) : 120),
  );
  const requestedMonthlyRequests = Number(input.monthlyRequestQuota);
  const monthlyRequestQuota = Math.max(
    1,
    Math.min(
      10_000_000,
      Number.isFinite(requestedMonthlyRequests)
        ? Math.floor(requestedMonthlyRequests)
        : 10_000,
    ),
  );
  const requestedMonthlyCost = Number(input.monthlyCostQuotaUnits);
  const monthlyCostQuotaUnits = Math.max(
    1,
    Math.min(
      100_000_000,
      Number.isFinite(requestedMonthlyCost)
        ? Math.floor(requestedMonthlyCost)
        : 25_000,
    ),
  );
  await getDb().insert(publicApiCredentials).values({
    id: credentialId,
    workspaceId: workspace.id,
    name: String(input.name || "API integration").trim().slice(0, 120),
    mode: token.mode,
    secretHash: await hashPublicApiSecret(token.secret, publicApiPepper()),
    secretFingerprint: await credentialFingerprint(token.secret),
    tokenPrefix: `gos_${token.mode}.${credentialId}`,
    tokenLastFour: token.secret.slice(-4),
    scopesJson: JSON.stringify(scopes),
    businessScopeJson: JSON.stringify(businessScope),
    status: "active",
    rateLimitPerMinute,
    monthlyRequestQuota,
    monthlyCostQuotaUnits,
    predecessorCredentialId: input.predecessorCredentialId || "",
    expiresAt,
    createdBy: input.actor,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  const row = await getDb().query.publicApiCredentials.findFirst({
    where: eq(publicApiCredentials.id, credentialId),
  });
  if (!row) throw new Error("Public API credential could not be created.");
  return {
    credential: credentialView(row),
    apiKey: token.token,
    secretShownOnce: true,
  };
}

export async function rotatePublicApiCredential(input: {
  ownerEmail: string;
  actor: string;
  credentialId: string;
  graceHours?: number;
}) {
  const workspace = await ensureWorkspaceIdentity(input.ownerEmail);
  const row = await getDb().query.publicApiCredentials.findFirst({
    where: and(
      eq(publicApiCredentials.id, input.credentialId),
      eq(publicApiCredentials.workspaceId, workspace.id),
    ),
  });
  if (!row || row.status === "revoked") {
    throw new Error("Active public API credential was not found.");
  }
  const created = await createPublicApiCredential({
    ownerEmail: input.ownerEmail,
    actor: input.actor,
    name: `${row.name} · rotated`,
    mode: row.mode === "test" ? "test" : "live",
    scopes: safeJson<unknown>(row.scopesJson, []),
    businessScope: safeJson<unknown>(row.businessScopeJson, []),
    expiresInDays: row.expiresAt
      ? Math.max(
          1,
          Math.ceil((new Date(row.expiresAt).getTime() - Date.now()) / 86_400_000),
        )
      : 90,
    rateLimitPerMinute: row.rateLimitPerMinute,
    monthlyRequestQuota: row.monthlyRequestQuota,
    monthlyCostQuotaUnits: row.monthlyCostQuotaUnits,
    predecessorCredentialId: row.id,
  });
  const graceHours = Math.max(0, Math.min(168, input.graceHours ?? 24));
  const timestamp = now();
  await getDb()
    .update(publicApiCredentials)
    .set({
      status: graceHours ? "rotating" : "revoked",
      successorCredentialId: created.credential.id,
      expiresAt: graceHours
        ? new Date(Date.now() + graceHours * 3_600_000).toISOString()
        : timestamp,
      rotatedAt: timestamp,
      revokedAt: graceHours ? null : timestamp,
      updatedAt: timestamp,
    })
    .where(eq(publicApiCredentials.id, row.id));
  return { ...created, graceHours, predecessorCredentialId: row.id };
}

export async function revokePublicApiCredential(input: {
  ownerEmail: string;
  credentialId: string;
}) {
  const workspace = await ensureWorkspaceIdentity(input.ownerEmail);
  const timestamp = now();
  const rows = await getDb()
    .update(publicApiCredentials)
    .set({
      status: "revoked",
      revokedAt: timestamp,
      expiresAt: timestamp,
      updatedAt: timestamp,
    })
    .where(
      and(
        eq(publicApiCredentials.id, input.credentialId),
        eq(publicApiCredentials.workspaceId, workspace.id),
      ),
    )
    .returning();
  if (!rows.length) throw new Error("Public API credential was not found.");
  return credentialView(rows[0]);
}

async function apiRecoveryForWorkspace(workspaceId: string) {
  const at=now();
  const [recovery,receiptDelivery,totals]=await Promise.all([
    env.DB.prepare(`SELECT id,idempotency_key,method,path,state,error_code,lease_expires_at,updated_at FROM public_api_idempotency_records WHERE workspace_id=? AND (state='review-needed' OR (state IN ('accepted','processing') AND COALESCE(lease_expires_at,expires_at)<=?)) ORDER BY updated_at DESC LIMIT 50`).bind(workspaceId,at).all<{id:string;idempotency_key:string;method:string;path:string;state:string;error_code:string;lease_expires_at:string|null;updated_at:string}>(),
    env.DB.prepare(`SELECT id,state,attempts,last_error,updated_at FROM public_api_receipt_outbox WHERE workspace_id=? AND state!='complete' ORDER BY updated_at DESC LIMIT 50`).bind(workspaceId).all(),
    env.DB.prepare(`SELECT (SELECT COUNT(*) FROM public_api_idempotency_records WHERE workspace_id=? AND (state='review-needed' OR (state IN ('accepted','processing') AND COALESCE(lease_expires_at,expires_at)<=?))) AS recoveryTotal,(SELECT COUNT(*) FROM public_api_receipt_outbox WHERE workspace_id=? AND state!='complete') AS receiptDeliveryTotal`).bind(workspaceId,at,workspaceId).first<{recoveryTotal:number;receiptDeliveryTotal:number}>(),
  ]);
  return {
    recovery: (recovery.results || []).map(row=>({id:row.id,operationKey:row.idempotency_key,method:row.method,path:row.path,state:row.state==='processing'?'review-needed':row.state,
      detail:row.state==='accepted'?'Accepted before execution; retry the exact same request with its original key.':'Check the saved business or provider result before resolving this interrupted operation. Keep its original key.',updatedAt:row.updated_at})),
    receiptDelivery:receiptDelivery.results||[],recoveryTotal:totals?.recoveryTotal||0,receiptDeliveryTotal:totals?.receiptDeliveryTotal||0,
  };
}

export async function getApiRecoveryState(ownerEmail: string) {
  await ensureRuntimeSchema();
  return apiRecoveryForWorkspace((await ensureWorkspaceIdentity(ownerEmail)).id);
}

export async function getPublicApiControlState(ownerEmail: string) {
  await ensureRuntimeSchema();
  const workspace = await ensureWorkspaceIdentity(ownerEmail);
  const periodStart = monthStart();
  const [credentials, usage, audit, webhooks] = await Promise.all([
    getDb()
      .select()
      .from(publicApiCredentials)
      .where(eq(publicApiCredentials.workspaceId, workspace.id))
      .orderBy(desc(publicApiCredentials.updatedAt)),
    getDb()
      .select()
      .from(publicApiUsageMonthly)
      .where(
        and(
          eq(publicApiUsageMonthly.workspaceId, workspace.id),
          eq(publicApiUsageMonthly.periodStart, periodStart),
        ),
      ),
    getDb()
      .select()
      .from(publicApiAuditEvents)
      .where(eq(publicApiAuditEvents.workspaceId, workspace.id))
      .orderBy(desc(publicApiAuditEvents.createdAt))
      .limit(100),
    listWebhookControlState(workspace.id),
  ]);
  const recoveryState=await apiRecoveryForWorkspace(workspace.id);
  return {
    engineVersion: PUBLIC_API_ENGINE_VERSION,
    apiVersion: PUBLIC_API_VERSION,
    scopes: [...PUBLIC_API_SCOPES],
    credentials: credentials.map(credentialView),
    usage: usage.map((row) => ({
      credentialId: row.credentialId,
      periodStart: row.periodStart,
      requestCount: row.requestCount,
      costUnits: row.costUnits,
      updatedAt: row.updatedAt,
    })),
    audit: audit.map((row) => ({
      id: row.id,
      requestId: row.requestId,
      credentialId: row.credentialId,
      businessId: row.businessId,
      actor: row.actor,
      method: row.method,
      path: row.path,
      requiredScope: row.requiredScope,
      outcome: row.outcome,
      statusCode: row.statusCode,
      idempotencyKey: row.idempotencyKey,
      requestHash: row.requestHash,
      detail: row.detail,
      createdAt: row.createdAt,
    })),
    webhooks,
    ...recoveryState,
    securityBoundary:
      "API secrets are displayed once and stored only as peppered hashes. Every mutation requires HMAC request signing, a replay-safe nonce and an idempotency key. Webhook secrets are encrypted at rest and displayed once.",
  };
}

export async function runPublicApiControlOperation(input: {
  ownerEmail: string;
  actor: string;
  operation: string;
  body: Record<string, unknown>;
}) {
  const workspace = await ensureWorkspaceIdentity(input.ownerEmail);
  if (input.operation === 'retry-api-receipts') {
    await env.DB.prepare(`UPDATE public_api_receipt_outbox SET state='pending',attempts=0,next_attempt_at=?,last_error='',lease_token='',lease_expires_at=NULL WHERE workspace_id=? AND state='failed'`).bind(now(), workspace.id).run();
    return processApiReceiptOutbox(25, workspace.id);
  }
  if (input.operation === "create-key") {
    return createPublicApiCredential({
      ownerEmail: input.ownerEmail,
      actor: input.actor,
      name: String(input.body.name || "API integration"),
      mode: input.body.mode === "test" ? "test" : "live",
      scopes: input.body.scopes,
      businessScope: input.body.businessScope,
      expiresInDays: Number(input.body.expiresInDays || 90),
      rateLimitPerMinute: Number(input.body.rateLimitPerMinute || 120),
      monthlyRequestQuota: Number(input.body.monthlyRequestQuota || 10_000),
      monthlyCostQuotaUnits: Number(input.body.monthlyCostQuotaUnits || 25_000),
    });
  }
  if (input.operation === "rotate-key") {
    return rotatePublicApiCredential({
      ownerEmail: input.ownerEmail,
      actor: input.actor,
      credentialId: String(input.body.credentialId || ""),
      graceHours: Number(input.body.graceHours ?? 24),
    });
  }
  if (input.operation === "revoke-key") {
    return revokePublicApiCredential({
      ownerEmail: input.ownerEmail,
      credentialId: String(input.body.credentialId || ""),
    });
  }
  if (input.operation === "create-webhook") {
    return createWebhookSubscription({
      workspaceId: workspace.id,
      actor: input.actor,
      name: String(input.body.name || "Webhook"),
      endpointUrl: String(input.body.endpointUrl || ""),
      eventTypes: input.body.eventTypes,
    });
  }
  if (input.operation === "rotate-webhook-secret") {
    return rotateWebhookSigningSecret({
      workspaceId: workspace.id,
      subscriptionId: String(input.body.subscriptionId || ""),
    });
  }
  if (input.operation === "set-webhook-status") {
    return setWebhookSubscriptionStatus({
      workspaceId: workspace.id,
      subscriptionId: String(input.body.subscriptionId || ""),
      status: input.body.status === "active" ? "active" : "disabled",
    });
  }
  if (input.operation === "test-webhook") {
    return enqueueWebhookTestEvent({
      workspaceId: workspace.id,
      subscriptionId: String(input.body.subscriptionId || ""),
    });
  }
  if (input.operation === "deliver-due-webhooks") {
    return deliverDueWebhooks(25, workspace.id);
  }
  throw new Error("Unsupported public API control operation.");
}
