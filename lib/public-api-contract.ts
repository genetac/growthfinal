export const PUBLIC_API_VERSION = "v1" as const;
export const PUBLIC_API_ENGINE_VERSION = "9.55" as const;
export const PUBLIC_API_SIGNATURE_VERSION = "v1" as const;
export const PUBLIC_API_MAX_CLOCK_SKEW_SECONDS = 300;
export const PUBLIC_API_IDEMPOTENCY_TTL_HOURS = 24;

export const PUBLIC_API_SCOPES = [
  "businesses:read",
  "businesses:write",
  "scans:read",
  "scans:write",
  "evidence:read",
  "opportunities:read",
  "actions:read",
  "actions:approve",
  "actions:execute",
  "metrics:read",
  "outcomes:read",
  "outcomes:write",
  "scenarios:read",
  "scenarios:write",
  "webhooks:manage",
] as const;

export type PublicApiScope = (typeof PUBLIC_API_SCOPES)[number];

export const PUBLIC_WEBHOOK_EVENT_TYPES = [
  "business.created",
  "business.updated",
  "business.lifecycle_updated",
  "prospect.converted",
  "agency.service_catalog_updated",
  "proposal.created",
  "proposal.sent",
  "proposal.accepted",
  "proposal.declined",
  "proposal.withdrawn",
  "order.portal_updated",
  "order.portal_activated",
  "order.portal_revoked",
  "order.received",
  "order.qualified",
  "order.linked",
  "order.prospect_created",
  "order.proposal_compiled",
  "order.closed",
  "scan.requested",
  "scan.completed",
  "scan.failed",
  "evidence.captured",
  "opportunity.discovered",
  "action.ready",
  "action.approved",
  "action.approval_revoked",
  "action.execution_requested",
  "workflow.queued",
  "workflow.started",
  "workflow.waiting_human",
  "workflow.succeeded",
  "workflow.failed",
  "workflow.cancelled",
  "workflow.rolled_back",
  "workflow.dead_lettered",
  "verification.requested",
  "verification.verified",
  "verification.failed",
  "verification.inconclusive",
  "monitoring.run_completed",
  "monitoring.change_detected",
  "monitoring.regression_detected",
  "monitoring.recovery_detected",
  "autopilot.reacted",
  "autopilot.approval_required",
  "autopilot.dispatched",
  "autopilot.blocked",
  "experiment.created",
  "experiment.winner",
  "experiment.neutral",
  "experiment.regression",
  "experiment.inconclusive",
  "business.outcome.recorded",
  "business.outcome.voided",
  "business.outcome.summary_updated",
  "resource.allocation.compiled",
  "outcome.learning_recorded",
  "playbook.recommendation_created",
  "market.memory_refreshed",
  "agency.batch_created",
  "agency.batch_completed",
  "agency.batch_completed_with_errors",
  "agency.batch_item_failed",
] as const;

export type PublicWebhookEventType =
  (typeof PUBLIC_WEBHOOK_EVENT_TYPES)[number];

const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function bytesToBase64Url(bytes: Uint8Array) {
  let value = "";
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/g, "");
}

export function randomBase64Url(byteLength = 32) {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

export async function sha256Hex(value: string) {
  return bytesToHex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", encoder.encode(value)),
    ),
  );
}

async function hmacHex(secret: string, value: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return bytesToHex(
    new Uint8Array(
      await crypto.subtle.sign("HMAC", key, encoder.encode(value)),
    ),
  );
}

export function constantTimeEqual(left: string, right: string) {
  const a = String(left || "");
  const b = String(right || "");
  const length = Math.max(a.length, b.length);
  let mismatch = a.length ^ b.length;
  for (let index = 0; index < length; index += 1) {
    mismatch |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  }
  return mismatch === 0;
}

export function normalizePublicApiScopes(value: unknown): PublicApiScope[] {
  if (!Array.isArray(value)) return [];
  const allowed = new Set<string>(PUBLIC_API_SCOPES);
  const scopes = value
    .map((item) => String(item || "").trim())
    .filter((item): item is PublicApiScope => allowed.has(item));
  return Array.from(new Set(scopes)).sort();
}

export function normalizeBusinessScope(value: unknown) {
  if (!Array.isArray(value)) return [];
  const ids = value
    .map((item) => String(item || "").trim())
    .filter((item) => item === "*" || /^biz_[a-z0-9-]+$/i.test(item));
  return ids.includes("*") ? ["*"] : Array.from(new Set(ids)).sort();
}

export function createPublicApiCredentialToken(
  keyId: string,
  mode: "live" | "test" = "live",
) {
  if (!/^pak_[a-z0-9-]+$/i.test(keyId)) {
    throw new Error("Public API credential IDs must use the pak_ prefix.");
  }
  const secret = randomBase64Url(32);
  return {
    keyId,
    mode,
    secret,
    token: `gos_${mode}.${keyId}.${secret}`,
  };
}

export function parsePublicApiCredentialToken(value: string) {
  const match = String(value || "").trim().match(
    /^gos_(live|test)\.(pak_[a-z0-9-]+)\.([a-z0-9_-]{40,})$/i,
  );
  if (!match) return null;
  return {
    mode: match[1].toLowerCase() as "live" | "test",
    keyId: match[2],
    secret: match[3],
  };
}

export async function hashPublicApiSecret(secret: string, pepper: string) {
  if (!pepper) {
    throw new Error(
      "The public API key pepper is not configured. Set GROWTH_OS_PUBLIC_API_KEY_PEPPER or the credential-encryption key.",
    );
  }
  return hmacHex(pepper, `growth-os-public-api-key\n${secret}`);
}

export function canonicalPublicApiRequest(input: {
  timestamp: string;
  nonce: string;
  method: string;
  pathWithQuery: string;
  bodyHash: string;
}) {
  return [
    PUBLIC_API_SIGNATURE_VERSION,
    input.timestamp,
    input.nonce,
    input.method.toUpperCase(),
    input.pathWithQuery,
    input.bodyHash,
  ].join("\n");
}

export async function signPublicApiRequest(input: {
  secret: string;
  timestamp: string;
  nonce: string;
  method: string;
  pathWithQuery: string;
  body: string;
}) {
  const bodyHash = await sha256Hex(input.body);
  const canonical = canonicalPublicApiRequest({ ...input, bodyHash });
  return `${PUBLIC_API_SIGNATURE_VERSION}=${await hmacHex(input.secret, canonical)}`;
}

export async function verifyPublicApiRequestSignature(input: {
  secret: string;
  suppliedSignature: string;
  timestamp: string;
  nonce: string;
  method: string;
  pathWithQuery: string;
  body: string;
  nowMs?: number;
}) {
  if (!/^\d{10}$/.test(input.timestamp)) {
    return { valid: false, reason: "invalid-timestamp", bodyHash: "" } as const;
  }
  if (!/^[a-z0-9_-]{16,128}$/i.test(input.nonce)) {
    return { valid: false, reason: "invalid-nonce", bodyHash: "" } as const;
  }
  const requestSeconds = Number(input.timestamp);
  const nowSeconds = Math.floor((input.nowMs ?? Date.now()) / 1000);
  if (
    !Number.isFinite(requestSeconds) ||
    Math.abs(nowSeconds - requestSeconds) > PUBLIC_API_MAX_CLOCK_SKEW_SECONDS
  ) {
    return { valid: false, reason: "expired-timestamp", bodyHash: "" } as const;
  }
  const expected = await signPublicApiRequest(input);
  const bodyHash = await sha256Hex(input.body);
  return constantTimeEqual(expected, input.suppliedSignature)
    ? ({ valid: true, reason: "verified", bodyHash } as const)
    : ({ valid: false, reason: "signature-mismatch", bodyHash } as const);
}

export async function publicApiRequestHash(input: {
  credentialId: string;
  method: string;
  pathWithQuery: string;
  body: string;
}) {
  return sha256Hex(
    [
      PUBLIC_API_VERSION,
      input.credentialId,
      input.method.toUpperCase(),
      input.pathWithQuery,
      await sha256Hex(input.body),
    ].join("\n"),
  );
}

export function createWebhookSigningSecret() {
  return `whsec_${randomBase64Url(32)}`;
}

export async function signWebhookPayload(input: {
  secret: string;
  timestamp: string;
  body: string;
}) {
  const signature = await hmacHex(
    input.secret,
    `${input.timestamp}.${input.body}`,
  );
  return `${PUBLIC_API_SIGNATURE_VERSION}=${signature}`;
}

export async function verifyWebhookPayloadSignature(input: {
  secret: string;
  timestamp: string;
  body: string;
  suppliedSignature: string;
}) {
  return constantTimeEqual(
    await signWebhookPayload(input),
    input.suppliedSignature,
  );
}

export function normalizeWebhookEventTypes(value: unknown) {
  if (!Array.isArray(value)) return [];
  const allowed = new Set<string>(PUBLIC_WEBHOOK_EVENT_TYPES);
  return Array.from(
    new Set(
      value
        .map((item) => String(item || "").trim())
        .filter((item): item is PublicWebhookEventType => allowed.has(item)),
    ),
  ).sort();
}

function isPrivateIpv4(hostname: string) {
  const parts = hostname.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) {
    return false;
  }
  return (
    parts[0] === 10 ||
    parts[0] === 127 ||
    (parts[0] === 169 && parts[1] === 254) ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
    (parts[0] === 192 && parts[1] === 168) ||
    parts[0] === 0
  );
}

function isPrivateIpv6(hostname: string) {
  const normalized = hostname.toLowerCase();
  return (
    normalized === "::" ||
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    /^fe[89ab]/.test(normalized) ||
    normalized.startsWith("::ffff:127.") ||
    normalized.startsWith("::ffff:10.") ||
    normalized.startsWith("::ffff:192.168.")
  );
}

export function validateWebhookEndpoint(
  value: string,
  options: { allowLoopback?: boolean } = {},
) {
  let url: URL;
  try {
    url = new URL(String(value || "").trim());
  } catch {
    throw new Error("Webhook endpoint must be a valid absolute URL.");
  }
  if (url.protocol !== "https:") {
    const loopback = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
    if (!(options.allowLoopback && loopback && url.protocol === "http:")) {
      throw new Error("Webhook endpoints must use HTTPS.");
    }
  }
  if (url.username || url.password || url.hash) {
    throw new Error(
      "Webhook endpoints cannot contain credentials or URL fragments.",
    );
  }
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const blockedName =
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal");
  if (
    !options.allowLoopback &&
    (blockedName || isPrivateIpv4(hostname) || isPrivateIpv6(hostname))
  ) {
    throw new Error(
      "Webhook endpoints cannot target loopback, private, link-local or internal hosts.",
    );
  }
  return url.toString();
}

export const WEBHOOK_RETRY_DELAYS_SECONDS = [60, 300, 1_800, 7_200, 43_200];

export function nextWebhookAttemptAt(attemptCount: number, nowMs = Date.now()) {
  const delay = WEBHOOK_RETRY_DELAYS_SECONDS[attemptCount - 1];
  return delay === undefined
    ? null
    : new Date(nowMs + delay * 1_000).toISOString();
}
