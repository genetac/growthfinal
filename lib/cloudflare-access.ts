type AccessEnv = {
  GROWTH_OS_CLOUDFLARE_ACCESS_TEAM_DOMAIN?: string;
  GROWTH_OS_CLOUDFLARE_ACCESS_AUD?: string;
};

type AccessPayload = {
  aud?: string | string[];
  email?: string;
  exp?: number;
  iat?: number;
  iss?: string;
  name?: string;
  nbf?: number;
  sub?: string;
};

type AccessJwk = JsonWebKey & { kid?: string; alg?: string; use?: string };

export type VerifiedCloudflareAccessIdentity =
  | { kind: "user"; email: string; name: string; subject: string }
  | { kind: "service"; email: ""; name: string; subject: string };

const encoder = new TextEncoder();
let jwksCache: { url: string; expiresAt: number; keys: AccessJwk[] } | null = null;

function base64UrlBytes(value: string) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const decoded = atob(padded);
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

function base64UrlJson<T>(value: string): T {
  return JSON.parse(new TextDecoder().decode(base64UrlBytes(value))) as T;
}

function normalizedTeamDomain(value: string) {
  const raw = value.trim().replace(/\/+$/g, "");
  if (!raw) return "";
  const candidate = raw.includes("://") ? raw : `https://${raw}`;
  const url = new URL(candidate);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".cloudflareaccess.com")) {
    throw new Error("Cloudflare Access team domain must be an https://*.cloudflareaccess.com URL.");
  }
  return url.origin;
}

async function accessJwks(teamDomain: string) {
  const url = `${teamDomain}/cdn-cgi/access/certs`;
  if (jwksCache?.url === url && jwksCache.expiresAt > Date.now()) return jwksCache.keys;
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Cloudflare Access certificate lookup failed (HTTP ${response.status}).`);
  const payload = await response.json() as { keys?: AccessJwk[] };
  const keys = Array.isArray(payload.keys) ? payload.keys : [];
  if (!keys.length) throw new Error("Cloudflare Access returned no signing keys.");
  jwksCache = { url, expiresAt: Date.now() + 5 * 60_000, keys };
  return keys;
}

async function verifyRs256(signingInput: string, signature: Uint8Array, jwk: AccessJwk) {
  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signatureBuffer = new ArrayBuffer(signature.byteLength);
  new Uint8Array(signatureBuffer).set(signature);
  return crypto.subtle.verify(
    { name: "RSASSA-PKCS1-v1_5" },
    key,
    signatureBuffer,
    encoder.encode(signingInput),
  );
}

function audienceMatches(actual: AccessPayload["aud"], expected: string) {
  return Array.isArray(actual) ? actual.includes(expected) : actual === expected;
}

/**
 * Validates a Cloudflare Access application token at the Worker boundary.
 * Returns null when Access is not configured for this deployment.
 */
export async function verifiedCloudflareAccessIdentity(request: Request, env: AccessEnv) {
  const configuredTeam = String(env.GROWTH_OS_CLOUDFLARE_ACCESS_TEAM_DOMAIN || "").trim();
  const audience = String(env.GROWTH_OS_CLOUDFLARE_ACCESS_AUD || "").trim();
  if (!configuredTeam && !audience) return null;
  if (!configuredTeam || !audience) {
    throw new Error("Cloudflare Access requires both team domain and application audience configuration.");
  }

  const teamDomain = normalizedTeamDomain(configuredTeam);
  const token = request.headers.get("cf-access-jwt-assertion")?.trim() || "";
  if (!token) throw new Error("Missing Cloudflare Access JWT.");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid Cloudflare Access JWT format.");

  const header = base64UrlJson<{ alg?: string; kid?: string }>(parts[0]);
  const payload = base64UrlJson<AccessPayload>(parts[1]);
  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported Cloudflare Access JWT signing algorithm.");
  const key = (await accessJwks(teamDomain)).find((candidate) => candidate.kid === header.kid);
  if (!key) throw new Error("Cloudflare Access signing key was not found.");
  const verified = await verifyRs256(`${parts[0]}.${parts[1]}`, base64UrlBytes(parts[2]), key);
  if (!verified) throw new Error("Cloudflare Access JWT signature is invalid.");

  const current = Math.floor(Date.now() / 1000);
  if (payload.iss !== teamDomain) throw new Error("Cloudflare Access JWT issuer does not match this deployment.");
  if (!audienceMatches(payload.aud, audience)) throw new Error("Cloudflare Access JWT audience does not match this application.");
  if (!payload.exp || payload.exp <= current) throw new Error("Cloudflare Access session has expired.");
  if (payload.nbf && payload.nbf > current + 30) throw new Error("Cloudflare Access session is not active yet.");

  const email = String(payload.email || "").trim().toLowerCase();
  const subject = String(payload.sub || "").trim();
  const name = String(payload.name || "").trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { kind: "user", email, name, subject } satisfies VerifiedCloudflareAccessIdentity;
  }
  // Cloudflare Access service-token sessions do not necessarily carry a user
  // email. A signed, audience-bound Access token without a usable email is
  // treated as a machine identity only; the Worker permits it solely through
  // the certification-only /api/launch/* boundary and requires a second
  // Growth OS certification secret there.
  return { kind: "service", email: "", name: name || "Cloudflare Access service", subject: subject || "access-service" } satisfies VerifiedCloudflareAccessIdentity;
}

export function requestWithVerifiedCloudflareIdentity(request: Request, identity: { email: string; name?: string }) {
  const headers = new Headers(request.headers);
  headers.set("oai-authenticated-user-email", identity.email);
  headers.delete("oai-authenticated-user-full-name");
  headers.delete("oai-authenticated-user-full-name-encoding");
  if (identity.name) {
    headers.set("oai-authenticated-user-full-name", encodeURIComponent(identity.name));
    headers.set("oai-authenticated-user-full-name-encoding", "percent-encoded-utf-8");
  }
  return new Request(request, { headers });
}
