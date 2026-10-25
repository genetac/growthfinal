import { and, eq, isNull, lt } from "drizzle-orm";
import { getDb } from "@/db";
import { businesses, providerConnections, providerOauthStates, workspaces } from "@/db/schema";
import { decryptCredential, encryptCredential } from "./credential-vault";
import { runtimeValue } from "./runtime";

const providerId = "search-console";
const readonlyScope = "https://www.googleapis.com/auth/webmasters.readonly";
const authorizationEndpoint = "https://accounts.google.com/o/oauth2/v2/auth";
const tokenEndpoint = "https://oauth2.googleapis.com/token";
const sitesEndpoint = "https://searchconsole.googleapis.com/webmasters/v3/sites";
const oauthStateLifetimeMs = 10 * 60_000;
const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

function bytesToBase64Url(bytes: Uint8Array) {
  let value = "";
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return bytesToBase64Url(new Uint8Array(digest));
}

function googleOauthRuntime() {
  const clientId = runtimeValue("GOOGLE_OAUTH_CLIENT_ID");
  const clientSecret = runtimeValue("GOOGLE_OAUTH_CLIENT_SECRET");
  const encryptionKey = runtimeValue("GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY");
  const missing = [
    ["GOOGLE_OAUTH_CLIENT_ID", clientId],
    ["GOOGLE_OAUTH_CLIENT_SECRET", clientSecret],
    ["GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY", encryptionKey],
  ].filter(([, value]) => !value).map(([name]) => name);
  return { clientId, clientSecret, missing };
}

export function googleSearchConsoleOAuthConfigured() {
  return googleOauthRuntime().missing.length === 0;
}

function safeOrigin(request: Request) {
  const configured = runtimeValue("GROWTH_OS_PUBLIC_ORIGIN");
  const candidate = new URL(configured || request.url);
  const local = candidate.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(candidate.hostname);
  if (candidate.protocol !== "https:" && !local) {
    throw new Error("Google OAuth requires an HTTPS public origin or a localhost loopback origin.");
  }
  return candidate.origin;
}

export function googleSearchConsoleCallbackUri(request: Request) {
  return `${safeOrigin(request)}/api/connections/google-search-console/callback`;
}

async function assertConnectionOwner(ownerEmail: string, workspaceId: string, businessId: string) {
  const db = getDb();
  const [workspace, business] = await Promise.all([
    db.query.workspaces.findFirst({ where: and(eq(workspaces.id, workspaceId), eq(workspaces.ownerEmail, ownerEmail)) }),
    db.query.businesses.findFirst({ where: and(eq(businesses.id, businessId), eq(businesses.workspaceId, workspaceId)) }),
  ]);
  if (!workspace || !business) throw new Error("This Google authorization does not belong to this workspace.");
}

async function purgeExpiredOauthStates() {
  await getDb().delete(providerOauthStates).where(lt(providerOauthStates.expiresAt, now()));
}

type GoogleTokenResponse = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
};

async function tokenRequest(parameters: Record<string, string>) {
  const response = await fetch(tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(parameters),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`Google rejected the OAuth token request (HTTP ${response.status}). Restart the Search Console connection and confirm the redirect URI.`);
  return (await response.json()) as GoogleTokenResponse;
}

async function markConnectionError(workspaceId: string, businessId: string, message: string) {
  const row = await getDb().query.providerConnections.findFirst({
    where: and(eq(providerConnections.workspaceId, workspaceId), eq(providerConnections.businessId, businessId), eq(providerConnections.providerId, providerId)),
  });
  if (!row) return;
  await getDb().update(providerConnections).set({ status: "error", lastError: message, updatedAt: now() }).where(eq(providerConnections.id, row.id));
}

export async function beginGoogleSearchConsoleAuthorization(input: { workspaceId: string; businessId: string; redirectUri: string; actor: string }) {
  const runtime = googleOauthRuntime();
  if (runtime.missing.length) throw new Error(`Add ${runtime.missing.join(", ")} before connecting Search Console.`);
  await purgeExpiredOauthStates();
  const state = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const timestamp = now();
  await getDb().insert(providerOauthStates).values({
    id: id("oauth_state"),
    stateHash: await sha256(state),
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    providerId,
    redirectUri: input.redirectUri,
    expiresAt: new Date(Date.now() + oauthStateLifetimeMs).toISOString(),
    createdAt: timestamp,
  });
  const existing = await getDb().query.providerConnections.findFirst({
    where: and(eq(providerConnections.workspaceId, input.workspaceId), eq(providerConnections.businessId, input.businessId), eq(providerConnections.providerId, providerId)),
  });
  if (!existing) {
    await getDb().insert(providerConnections).values({
      id: id("provider_connection"), workspaceId: input.workspaceId, businessId: input.businessId, providerId,
      status: "authorizing", connectedBy: input.actor, createdAt: timestamp, updatedAt: timestamp,
    });
  }
  const url = new URL(authorizationEndpoint);
  url.search = new URLSearchParams({
    client_id: runtime.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: readonlyScope,
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state,
  }).toString();
  return url.toString();
}

export async function completeGoogleSearchConsoleAuthorization(input: { ownerEmail: string; actor: string; state: string; code: string }) {
  if (!input.state || !input.code) throw new Error("Google did not return a complete Search Console authorization response.");
  await purgeExpiredOauthStates();
  const stateRow = await getDb().query.providerOauthStates.findFirst({
    where: and(eq(providerOauthStates.stateHash, await sha256(input.state)), eq(providerOauthStates.providerId, providerId), isNull(providerOauthStates.consumedAt)),
  });
  if (!stateRow || Date.parse(stateRow.expiresAt) <= Date.now()) throw new Error("This Search Console authorization expired or was already used. Start a new connection.");
  await assertConnectionOwner(input.ownerEmail, stateRow.workspaceId, stateRow.businessId);
  await getDb().update(providerOauthStates).set({ consumedAt: now() }).where(eq(providerOauthStates.id, stateRow.id));
  const runtime = googleOauthRuntime();
  if (runtime.missing.length) throw new Error("Google OAuth runtime configuration is incomplete.");
  try {
    const tokens = await tokenRequest({
      client_id: runtime.clientId,
      client_secret: runtime.clientSecret,
      code: input.code,
      grant_type: "authorization_code",
      redirect_uri: stateRow.redirectUri,
    });
    if (!tokens.access_token || !tokens.expires_in) throw new Error("Google did not return a usable Search Console access token.");
    const scopes = (tokens.scope || "").split(/\s+/).map((scope) => scope.trim()).filter(Boolean);
    if (!scopes.includes(readonlyScope)) throw new Error("The Google account did not grant the required Search Console read-only scope.");
    if (!tokens.refresh_token) throw new Error("Google did not return offline access. Reconnect and grant consent again.");
    const db = getDb();
    const existing = await db.query.providerConnections.findFirst({
      where: and(eq(providerConnections.workspaceId, stateRow.workspaceId), eq(providerConnections.businessId, stateRow.businessId), eq(providerConnections.providerId, providerId)),
    });
    const timestamp = now();
    const values = {
      status: "needs_property",
      accessTokenEncrypted: await encryptCredential(tokens.access_token),
      refreshTokenEncrypted: await encryptCredential(tokens.refresh_token),
      accessTokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1_000).toISOString(),
      scopesJson: JSON.stringify(scopes), tokenType: tokens.token_type || "Bearer",
      externalAccountId: "", externalLocationName: "", externalLocationLabel: "", lastError: "",
      connectedBy: input.actor, connectedAt: null, refreshedAt: timestamp, revokedAt: null, updatedAt: timestamp,
    } as const;
    if (existing) await db.update(providerConnections).set(values).where(eq(providerConnections.id, existing.id));
    else await db.insert(providerConnections).values({ id: id("provider_connection"), workspaceId: stateRow.workspaceId, businessId: stateRow.businessId, providerId, ...values, createdAt: timestamp });
    return { businessId: stateRow.businessId, status: "needs_property" as const };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Search Console authorization failed.";
    await markConnectionError(stateRow.workspaceId, stateRow.businessId, message);
    throw error;
  }
}

async function refreshAccessToken(connection: typeof providerConnections.$inferSelect) {
  const runtime = googleOauthRuntime();
  if (!runtime.clientId || !runtime.clientSecret) throw new Error("Google OAuth client credentials are unavailable.");
  if (!connection.refreshTokenEncrypted) throw new Error("This Search Console connection has no refresh token. Reconnect it.");
  const tokens = await tokenRequest({
    client_id: runtime.clientId,
    client_secret: runtime.clientSecret,
    refresh_token: await decryptCredential(connection.refreshTokenEncrypted),
    grant_type: "refresh_token",
  });
  if (!tokens.access_token || !tokens.expires_in) throw new Error("Google did not return a refreshed Search Console access token.");
  const timestamp = now();
  await getDb().update(providerConnections).set({
    accessTokenEncrypted: await encryptCredential(tokens.access_token),
    accessTokenExpiresAt: new Date(Date.now() + tokens.expires_in * 1_000).toISOString(),
    ...(tokens.refresh_token ? { refreshTokenEncrypted: await encryptCredential(tokens.refresh_token) } : {}),
    tokenType: tokens.token_type || connection.tokenType || "Bearer",
    status: connection.externalLocationName ? "connected" : "needs_property",
    lastError: "", refreshedAt: timestamp, updatedAt: timestamp,
  }).where(eq(providerConnections.id, connection.id));
  return tokens.access_token;
}

async function managedAccessToken(workspaceId: string, businessId: string) {
  const connection = await getDb().query.providerConnections.findFirst({
    where: and(eq(providerConnections.workspaceId, workspaceId), eq(providerConnections.businessId, businessId), eq(providerConnections.providerId, providerId)),
  });
  if (!connection || ["disconnected", "authorizing"].includes(connection.status)) throw new Error("Connect Search Console for this business first.");
  const expiresAt = Date.parse(connection.accessTokenExpiresAt || "");
  const accessToken = !Number.isFinite(expiresAt) || expiresAt <= Date.now() + 60_000
    ? await refreshAccessToken(connection)
    : await decryptCredential(connection.accessTokenEncrypted);
  return { connection, accessToken };
}

export type SearchConsolePropertyOption = { property: string; permissionLevel: string };

export async function listGoogleSearchConsoleProperties(workspaceId: string, businessId: string): Promise<SearchConsolePropertyOption[]> {
  const { connection, accessToken } = await managedAccessToken(workspaceId, businessId);
  const response = await fetch(sitesEndpoint, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Search Console returned HTTP ${response.status}. Confirm API access and property permissions.`);
  const payload = (await response.json()) as { siteEntry?: Array<{ siteUrl?: string; permissionLevel?: string }> };
  const properties = (payload.siteEntry || [])
    .filter((row) => row.siteUrl && row.permissionLevel !== "siteUnverifiedUser")
    .map((row) => ({ property: String(row.siteUrl), permissionLevel: String(row.permissionLevel || "unknown") }))
    .sort((a, b) => a.property.localeCompare(b.property));
  await getDb().update(providerConnections).set({ status: connection.externalLocationName ? "connected" : "needs_property", lastError: "", updatedAt: now() }).where(eq(providerConnections.id, connection.id));
  return properties;
}

export async function selectGoogleSearchConsoleProperty(input: { workspaceId: string; businessId: string; property: string; actor: string }) {
  const properties = await listGoogleSearchConsoleProperties(input.workspaceId, input.businessId);
  const selected = properties.find((row) => row.property === input.property);
  if (!selected) throw new Error("Choose a Search Console property returned by the authorized Google account. Growth OS will not guess property ownership.");
  const connection = await getDb().query.providerConnections.findFirst({
    where: and(eq(providerConnections.workspaceId, input.workspaceId), eq(providerConnections.businessId, input.businessId), eq(providerConnections.providerId, providerId)),
  });
  if (!connection) throw new Error("Search Console connection not found.");
  const timestamp = now();
  await getDb().update(providerConnections).set({
    status: "connected", externalLocationName: selected.property, externalLocationLabel: selected.property,
    lastError: "", connectedBy: input.actor, connectedAt: timestamp, revokedAt: null, updatedAt: timestamp,
  }).where(eq(providerConnections.id, connection.id));
  return selected;
}

export async function disconnectGoogleSearchConsole(input: { workspaceId: string; businessId: string }) {
  const connection = await getDb().query.providerConnections.findFirst({
    where: and(eq(providerConnections.workspaceId, input.workspaceId), eq(providerConnections.businessId, input.businessId), eq(providerConnections.providerId, providerId)),
  });
  if (!connection) return false;
  const timestamp = now();
  await getDb().update(providerConnections).set({
    status: "disconnected", accessTokenEncrypted: "", refreshTokenEncrypted: "", accessTokenExpiresAt: null,
    scopesJson: "[]", externalAccountId: "", externalLocationName: "", externalLocationLabel: "", lastError: "",
    connectedAt: null, refreshedAt: null, revokedAt: timestamp, updatedAt: timestamp,
  }).where(eq(providerConnections.id, connection.id));
  return true;
}

export async function resolveGoogleSearchConsoleCredential(workspaceId: string, businessId: string) {
  const connection = await getDb().query.providerConnections.findFirst({
    where: and(eq(providerConnections.workspaceId, workspaceId), eq(providerConnections.businessId, businessId), eq(providerConnections.providerId, providerId)),
  });
  if (connection && !["disconnected", "authorizing"].includes(connection.status)) {
    if (connection.status === "needs_property" || !connection.externalLocationName) throw new Error("Choose the exact Search Console property for this business.");
    const { accessToken } = await managedAccessToken(workspaceId, businessId);
    return { credential: { accessToken, property: connection.externalLocationName }, mode: "managed-oauth" as const };
  }
  const accessToken = runtimeValue("SEARCH_CONSOLE_ACCESS_TOKEN");
  if (!accessToken) throw new Error("Connect Search Console for this business or configure SEARCH_CONSOLE_ACCESS_TOKEN for local fallback use.");
  return { credential: { accessToken, property: runtimeValue("SEARCH_CONSOLE_SITE_URL") || "" }, mode: "local-environment" as const };
}
