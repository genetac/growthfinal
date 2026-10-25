import { and, eq, isNull, lt } from "drizzle-orm";
import { getDb } from "@/db";
import {
  businesses,
  providerConnections,
  providerOauthStates,
  workspaces,
} from "@/db/schema";
import { runtimeValue } from "./runtime";
import type {
  GoogleBusinessProfileLocationOption,
  ProviderConnectionSummary,
} from "./types";

const providerId = "business-profile";
const businessManageScope =
  "https://www.googleapis.com/auth/business.manage";
const authorizationEndpoint = "https://accounts.google.com/o/oauth2/v2/auth";
const tokenEndpoint = "https://oauth2.googleapis.com/token";
const accountEndpoint =
  "https://mybusinessaccountmanagement.googleapis.com/v1/accounts";
const locationEndpoint =
  "https://mybusinessbusinessinformation.googleapis.com/v1";
const oauthStateLifetimeMs = 10 * 60_000;

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

function bytesToBase64Url(bytes: Uint8Array) {
  let value = "";
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/g, "");
}

function base64UrlToBytes(value: string) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  const decoded = atob(padded);
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return bytesToBase64Url(new Uint8Array(digest));
}

async function encryptionKey() {
  const encoded = runtimeValue("GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY");
  if (!encoded) {
    throw new Error(
      "Add GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY before connecting Google Business Profile.",
    );
  }
  let bytes: Uint8Array;
  try {
    bytes = base64UrlToBytes(encoded);
  } catch {
    throw new Error(
      "GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY must be a base64 or base64url-encoded 32-byte key.",
    );
  }
  if (bytes.byteLength !== 32) {
    throw new Error(
      "GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY must decode to exactly 32 bytes.",
    );
  }
  return crypto.subtle.importKey(
    "raw",
    Uint8Array.from(bytes).buffer,
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptSecret(value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await encryptionKey(),
    new TextEncoder().encode(value),
  );
  return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(
    new Uint8Array(encrypted),
  )}`;
}

async function decryptSecret(value: string) {
  const [version, iv, encrypted] = value.split(".");
  if (version !== "v1" || !iv || !encrypted) {
    throw new Error(
      "The stored provider credential cannot be decrypted. Reconnect this business.",
    );
  }
  try {
    const clear = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64UrlToBytes(iv) },
      await encryptionKey(),
      base64UrlToBytes(encrypted),
    );
    return new TextDecoder().decode(clear);
  } catch {
    throw new Error(
      "The stored provider credential cannot be decrypted. Restore the original encryption key or reconnect this business.",
    );
  }
}

function googleOauthRuntime() {
  const clientId = runtimeValue("GOOGLE_OAUTH_CLIENT_ID");
  const clientSecret = runtimeValue("GOOGLE_OAUTH_CLIENT_SECRET");
  const encryptionKeyValue = runtimeValue(
    "GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY",
  );
  const missing = [
    ["GOOGLE_OAUTH_CLIENT_ID", clientId],
    ["GOOGLE_OAUTH_CLIENT_SECRET", clientSecret],
    ["GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY", encryptionKeyValue],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
  return { clientId, clientSecret, missing };
}

export function googleBusinessProfileOAuthConfigured() {
  return googleOauthRuntime().missing.length === 0;
}

function safeOrigin(request: Request) {
  const configured = runtimeValue("GROWTH_OS_PUBLIC_ORIGIN");
  const candidate = new URL(configured || request.url);
  const local =
    candidate.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(candidate.hostname);
  if (candidate.protocol !== "https:" && !local) {
    throw new Error(
      "Google OAuth requires an HTTPS public origin or a localhost loopback origin.",
    );
  }
  return candidate.origin;
}

export function googleBusinessProfileCallbackUri(request: Request) {
  return `${safeOrigin(request)}/api/connections/google-business-profile/callback`;
}

async function assertConnectionOwner(
  ownerEmail: string,
  workspaceId: string,
  businessId: string,
) {
  const db = getDb();
  const workspace = await db.query.workspaces.findFirst({
    where: and(
      eq(workspaces.id, workspaceId),
      eq(workspaces.ownerEmail, ownerEmail),
    ),
  });
  const business = await db.query.businesses.findFirst({
    where: and(
      eq(businesses.id, businessId),
      eq(businesses.workspaceId, workspaceId),
    ),
  });
  if (!workspace || !business) {
    throw new Error("This Google authorization does not belong to this workspace.");
  }
}

async function purgeExpiredOauthStates() {
  await getDb()
    .delete(providerOauthStates)
    .where(lt(providerOauthStates.expiresAt, now()));
}

export async function beginGoogleBusinessProfileAuthorization(input: {
  workspaceId: string;
  businessId: string;
  redirectUri: string;
  actor: string;
}) {
  const runtime = googleOauthRuntime();
  if (runtime.missing.length) {
    throw new Error(
      `Add ${runtime.missing.join(", ")} to the private runtime before connecting Google Business Profile.`,
    );
  }
  await encryptionKey();
  await purgeExpiredOauthStates();
  const stateBytes = crypto.getRandomValues(new Uint8Array(32));
  const state = bytesToBase64Url(stateBytes);
  const timestamp = now();
  const expiresAt = new Date(Date.now() + oauthStateLifetimeMs).toISOString();
  await getDb().insert(providerOauthStates).values({
    id: id("oauth_state"),
    stateHash: await sha256(state),
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    providerId,
    redirectUri: input.redirectUri,
    expiresAt,
    createdAt: timestamp,
  });
  const existing = await getDb().query.providerConnections.findFirst({
    where: and(
      eq(providerConnections.workspaceId, input.workspaceId),
      eq(providerConnections.businessId, input.businessId),
      eq(providerConnections.providerId, providerId),
    ),
  });
  if (!existing) {
    await getDb().insert(providerConnections).values({
      id: id("provider_connection"),
      workspaceId: input.workspaceId,
      businessId: input.businessId,
      providerId,
      status: "authorizing",
      connectedBy: input.actor,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  }
  const authorizationUrl = new URL(authorizationEndpoint);
  authorizationUrl.search = new URLSearchParams({
    client_id: runtime.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: businessManageScope,
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state,
  }).toString();
  return authorizationUrl.toString();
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
  if (!response.ok) {
    throw new Error(
      `Google rejected the OAuth token request (HTTP ${response.status}). Restart the connection and confirm the redirect URI.`,
    );
  }
  return (await response.json()) as GoogleTokenResponse;
}

async function markConnectionError(
  workspaceId: string,
  businessId: string,
  message: string,
) {
  const existing = await getDb().query.providerConnections.findFirst({
    where: and(
      eq(providerConnections.workspaceId, workspaceId),
      eq(providerConnections.businessId, businessId),
      eq(providerConnections.providerId, providerId),
    ),
  });
  if (!existing) return;
  await getDb()
    .update(providerConnections)
    .set({ status: "error", lastError: message, updatedAt: now() })
    .where(eq(providerConnections.id, existing.id));
}

export async function completeGoogleBusinessProfileAuthorization(input: {
  ownerEmail: string;
  actor: string;
  state: string;
  code: string;
}) {
  if (!input.state || !input.code) {
    throw new Error("Google did not return a complete authorization response.");
  }
  await purgeExpiredOauthStates();
  const stateRow = await getDb().query.providerOauthStates.findFirst({
    where: and(
      eq(providerOauthStates.stateHash, await sha256(input.state)),
      eq(providerOauthStates.providerId, providerId),
      isNull(providerOauthStates.consumedAt),
    ),
  });
  if (!stateRow || Date.parse(stateRow.expiresAt) <= Date.now()) {
    throw new Error(
      "This Google authorization expired or was already used. Start a new connection.",
    );
  }
  await assertConnectionOwner(
    input.ownerEmail,
    stateRow.workspaceId,
    stateRow.businessId,
  );
  await getDb()
    .update(providerOauthStates)
    .set({ consumedAt: now() })
    .where(eq(providerOauthStates.id, stateRow.id));
  const runtime = googleOauthRuntime();
  if (runtime.missing.length) {
    throw new Error("Google OAuth runtime configuration is incomplete.");
  }
  try {
    const tokens = await tokenRequest({
      client_id: runtime.clientId,
      client_secret: runtime.clientSecret,
      code: input.code,
      grant_type: "authorization_code",
      redirect_uri: stateRow.redirectUri,
    });
    if (!tokens.access_token || !tokens.expires_in) {
      throw new Error("Google did not return a usable access token.");
    }
    const scopes = (tokens.scope || "")
      .split(/\s+/)
      .map((scope) => scope.trim())
      .filter(Boolean);
    if (!scopes.includes(businessManageScope)) {
      throw new Error(
        "The Google account did not grant the required business.manage scope.",
      );
    }
    const db = getDb();
    const existing = await db.query.providerConnections.findFirst({
      where: and(
        eq(providerConnections.workspaceId, stateRow.workspaceId),
        eq(providerConnections.businessId, stateRow.businessId),
        eq(providerConnections.providerId, providerId),
      ),
    });
    const refreshTokenEncrypted = tokens.refresh_token
      ? await encryptSecret(tokens.refresh_token)
      : "";
    if (!refreshTokenEncrypted) {
      throw new Error(
        "Google did not return offline access. Reconnect and grant consent again.",
      );
    }
    const timestamp = now();
    const values = {
      status: "needs_location",
      accessTokenEncrypted: await encryptSecret(tokens.access_token),
      refreshTokenEncrypted,
      accessTokenExpiresAt: new Date(
        Date.now() + tokens.expires_in * 1_000,
      ).toISOString(),
      scopesJson: JSON.stringify(scopes),
      tokenType: tokens.token_type || "Bearer",
      externalAccountId: "",
      externalLocationName: "",
      externalLocationLabel: "",
      lastError: "",
      connectedBy: input.actor,
      connectedAt: null,
      refreshedAt: timestamp,
      revokedAt: null,
      updatedAt: timestamp,
    } as const;
    if (existing) {
      await db
        .update(providerConnections)
        .set(values)
        .where(eq(providerConnections.id, existing.id));
    } else {
      await db.insert(providerConnections).values({
        id: id("provider_connection"),
        workspaceId: stateRow.workspaceId,
        businessId: stateRow.businessId,
        providerId,
        ...values,
        createdAt: timestamp,
      });
    }
    return {
      businessId: stateRow.businessId,
      status: "needs_location" as const,
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Google Business Profile authorization failed.";
    await markConnectionError(
      stateRow.workspaceId,
      stateRow.businessId,
      message,
    );
    throw error;
  }
}

async function refreshAccessToken(
  connection: typeof providerConnections.$inferSelect,
) {
  const runtime = googleOauthRuntime();
  if (!runtime.clientId || !runtime.clientSecret) {
    throw new Error(
      "Google OAuth client credentials are unavailable. Restore the runtime configuration.",
    );
  }
  if (!connection.refreshTokenEncrypted) {
    throw new Error("This connection has no refresh token. Reconnect it.");
  }
  try {
    const tokens = await tokenRequest({
      client_id: runtime.clientId,
      client_secret: runtime.clientSecret,
      refresh_token: await decryptSecret(connection.refreshTokenEncrypted),
      grant_type: "refresh_token",
    });
    if (!tokens.access_token || !tokens.expires_in) {
      throw new Error("Google did not return a refreshed access token.");
    }
    const timestamp = now();
    const accessTokenEncrypted = await encryptSecret(tokens.access_token);
    await getDb()
      .update(providerConnections)
      .set({
        accessTokenEncrypted,
        accessTokenExpiresAt: new Date(
          Date.now() + tokens.expires_in * 1_000,
        ).toISOString(),
        ...(tokens.refresh_token
          ? { refreshTokenEncrypted: await encryptSecret(tokens.refresh_token) }
          : {}),
        tokenType: tokens.token_type || connection.tokenType || "Bearer",
        status: connection.externalLocationName ? "connected" : "needs_location",
        lastError: "",
        refreshedAt: timestamp,
        updatedAt: timestamp,
      })
      .where(eq(providerConnections.id, connection.id));
    return tokens.access_token;
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Google access-token refresh failed.";
    await markConnectionError(
      connection.workspaceId,
      connection.businessId,
      message,
    );
    throw error;
  }
}

async function managedAccessToken(
  workspaceId: string,
  businessId: string,
) {
  const connection = await getDb().query.providerConnections.findFirst({
    where: and(
      eq(providerConnections.workspaceId, workspaceId),
      eq(providerConnections.businessId, businessId),
      eq(providerConnections.providerId, providerId),
    ),
  });
  if (
    !connection ||
    !["needs_location", "connected", "error"].includes(connection.status) ||
    !connection.accessTokenEncrypted
  ) {
    throw new Error(
      "Connect Google Business Profile for this business before loading locations.",
    );
  }
  const expiresAt = Date.parse(connection.accessTokenExpiresAt || "");
  const accessToken =
    !Number.isFinite(expiresAt) || expiresAt <= Date.now() + 60_000
      ? await refreshAccessToken(connection)
      : await decryptSecret(connection.accessTokenEncrypted);
  return { connection, accessToken };
}

async function googleJson<T>(url: string, accessToken: string) {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(
      `Google Business Profile returned HTTP ${response.status}. Confirm API access and account permissions.`,
    );
  }
  return (await response.json()) as T;
}

function addressLabel(value: unknown) {
  if (!value || typeof value !== "object") return "Address not returned";
  const address = value as {
    addressLines?: string[];
    locality?: string;
    administrativeArea?: string;
    postalCode?: string;
    regionCode?: string;
  };
  return [
    ...(address.addressLines || []),
    address.locality,
    address.administrativeArea,
    address.postalCode,
    address.regionCode,
  ]
    .filter(Boolean)
    .join(", ");
}

export async function listGoogleBusinessProfileLocations(
  workspaceId: string,
  businessId: string,
): Promise<GoogleBusinessProfileLocationOption[]> {
  const { connection, accessToken } = await managedAccessToken(
    workspaceId,
    businessId,
  );
  try {
    const accounts: Array<{
      name?: string;
      accountName?: string;
      type?: string;
      role?: string;
    }> = [];
    let accountPageToken = "";
    for (let page = 0; page < 5; page += 1) {
      const params = new URLSearchParams({
        pageSize: "20",
        ...(accountPageToken ? { pageToken: accountPageToken } : {}),
      });
      const payload = await googleJson<{
        accounts?: typeof accounts;
        nextPageToken?: string;
      }>(`${accountEndpoint}?${params}`, accessToken);
      accounts.push(...(payload.accounts || []));
      accountPageToken = payload.nextPageToken || "";
      if (!accountPageToken) break;
    }
    const locations: GoogleBusinessProfileLocationOption[] = [];
    const seen = new Set<string>();
    for (const account of accounts) {
      if (!account.name?.startsWith("accounts/")) continue;
      let locationPageToken = "";
      for (let page = 0; page < 5; page += 1) {
        const params = new URLSearchParams({
          pageSize: "100",
          readMask:
            "name,title,storeCode,storefrontAddress,websiteUri",
          orderBy: "title",
          ...(locationPageToken ? { pageToken: locationPageToken } : {}),
        });
        const payload = await googleJson<{
          locations?: Array<{
            name?: string;
            title?: string;
            storeCode?: string;
            storefrontAddress?: unknown;
            websiteUri?: string;
          }>;
          nextPageToken?: string;
        }>(
          `${locationEndpoint}/${account.name}/locations?${params}`,
          accessToken,
        );
        for (const location of payload.locations || []) {
          const suffix = location.name?.replace(/^\/+/, "") || "";
          const name = suffix.startsWith("accounts/")
            ? suffix
            : `${account.name}/${suffix}`;
          if (
            !/^accounts\/[^/]+\/locations\/[^/]+$/.test(name) ||
            seen.has(name)
          ) {
            continue;
          }
          seen.add(name);
          locations.push({
            name,
            title: location.title || "Untitled Business Profile location",
            accountName: account.name,
            accountLabel: account.accountName || account.name,
            accountType: account.type || "",
            role: account.role || "",
            address: addressLabel(location.storefrontAddress),
            websiteUri: location.websiteUri || "",
            storeCode: location.storeCode || "",
          });
        }
        locationPageToken = payload.nextPageToken || "";
        if (!locationPageToken) break;
      }
    }
    await getDb()
      .update(providerConnections)
      .set({
        status: connection.externalLocationName ? "connected" : "needs_location",
        lastError: "",
        updatedAt: now(),
      })
      .where(eq(providerConnections.id, connection.id));
    return locations;
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Google Business Profile locations could not be loaded.";
    await getDb()
      .update(providerConnections)
      .set({ lastError: message, updatedAt: now() })
      .where(eq(providerConnections.id, connection.id));
    throw error;
  }
}


export type GoogleBusinessProfileObservedLocationState = {
  locationName: string;
  title: string;
  phoneNumbers: { primaryPhone: string; additionalPhones: string[] };
  websiteUri: string;
  storefrontAddress: Record<string, unknown>;
  categories: Record<string, unknown>;
  regularHours: Record<string, unknown>;
  specialHours: Record<string, unknown>;
  serviceArea: Record<string, unknown>;
  openInfo: Record<string, unknown>;
  observedAt: string;
};

function stableRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const input = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(input)
      .sort()
      .filter((key) => input[key] !== undefined && input[key] !== null)
      .map((key) => {
        const current = input[key];
        if (Array.isArray(current)) {
          return [key, current.map((item) => (item && typeof item === "object" && !Array.isArray(item) ? stableRecord(item) : item))];
        }
        return [key, current && typeof current === "object" ? stableRecord(current) : current];
      }),
  );
}

export async function observeGoogleBusinessProfileLocationState(credential: {
  accessToken: string;
  locationName: string;
}): Promise<GoogleBusinessProfileObservedLocationState> {
  const match = credential.locationName.replace(/^\/+|\/+$/g, "").match(/(?:^|\/)locations\/([^/]+)$/);
  if (!match?.[1]) throw new Error("The selected Google Business Profile location identifier is invalid.");
  const locationId = encodeURIComponent(match[1]);
  const readMask = [
    "name",
    "title",
    "phoneNumbers",
    "categories",
    "storefrontAddress",
    "websiteUri",
    "regularHours",
    "specialHours",
    "serviceArea",
    "openInfo",
  ].join(",");
  const payload = await googleJson<{
    name?: string;
    title?: string;
    phoneNumbers?: { primaryPhone?: string; additionalPhones?: string[] };
    websiteUri?: string;
    storefrontAddress?: unknown;
    categories?: unknown;
    regularHours?: unknown;
    specialHours?: unknown;
    serviceArea?: unknown;
    openInfo?: unknown;
  }>(`${locationEndpoint}/locations/${locationId}?${new URLSearchParams({ readMask })}`, credential.accessToken);
  return {
    locationName: String(payload.name || `locations/${match[1]}`),
    title: String(payload.title || ""),
    phoneNumbers: {
      primaryPhone: String(payload.phoneNumbers?.primaryPhone || ""),
      additionalPhones: Array.from(new Set((payload.phoneNumbers?.additionalPhones || []).map(String).filter(Boolean))).sort(),
    },
    websiteUri: String(payload.websiteUri || ""),
    storefrontAddress: stableRecord(payload.storefrontAddress),
    categories: stableRecord(payload.categories),
    regularHours: stableRecord(payload.regularHours),
    specialHours: stableRecord(payload.specialHours),
    serviceArea: stableRecord(payload.serviceArea),
    openInfo: stableRecord(payload.openInfo),
    observedAt: now(),
  };
}

export async function selectGoogleBusinessProfileLocation(input: {
  workspaceId: string;
  businessId: string;
  locationName: string;
  actor: string;
}) {
  const locations = await listGoogleBusinessProfileLocations(
    input.workspaceId,
    input.businessId,
  );
  const selected = locations.find(
    (location) => location.name === input.locationName,
  );
  if (!selected) {
    throw new Error(
      "Choose a location returned by the authorized Google account. Growth OS will not guess or accept an unverified resource name.",
    );
  }
  const connection = await getDb().query.providerConnections.findFirst({
    where: and(
      eq(providerConnections.workspaceId, input.workspaceId),
      eq(providerConnections.businessId, input.businessId),
      eq(providerConnections.providerId, providerId),
    ),
  });
  if (!connection) throw new Error("Google Business Profile connection not found.");
  const timestamp = now();
  await getDb()
    .update(providerConnections)
    .set({
      status: "connected",
      externalAccountId: selected.accountName,
      externalLocationName: selected.name,
      externalLocationLabel: selected.title,
      lastError: "",
      connectedBy: input.actor,
      connectedAt: timestamp,
      revokedAt: null,
      updatedAt: timestamp,
    })
    .where(eq(providerConnections.id, connection.id));
  return selected;
}

export async function disconnectGoogleBusinessProfile(input: {
  workspaceId: string;
  businessId: string;
}) {
  const connection = await getDb().query.providerConnections.findFirst({
    where: and(
      eq(providerConnections.workspaceId, input.workspaceId),
      eq(providerConnections.businessId, input.businessId),
      eq(providerConnections.providerId, providerId),
    ),
  });
  if (!connection) return false;
  const timestamp = now();
  await getDb()
    .update(providerConnections)
    .set({
      status: "disconnected",
      accessTokenEncrypted: "",
      refreshTokenEncrypted: "",
      accessTokenExpiresAt: null,
      scopesJson: "[]",
      externalAccountId: "",
      externalLocationName: "",
      externalLocationLabel: "",
      lastError: "",
      connectedAt: null,
      refreshedAt: null,
      revokedAt: timestamp,
      updatedAt: timestamp,
    })
    .where(eq(providerConnections.id, connection.id));
  return true;
}

export async function resolveGoogleBusinessProfileCredential(
  workspaceId: string,
  businessId: string,
) {
  const connection = await getDb().query.providerConnections.findFirst({
    where: and(
      eq(providerConnections.workspaceId, workspaceId),
      eq(providerConnections.businessId, businessId),
      eq(providerConnections.providerId, providerId),
    ),
  });
  if (connection && !["disconnected", "authorizing"].includes(connection.status)) {
    if (connection.status === "needs_location" || !connection.externalLocationName) {
      throw new Error(
        "Choose the exact Google Business Profile location for this business in Controls.",
      );
    }
    const { accessToken } = await managedAccessToken(workspaceId, businessId);
    return {
      credential: {
        accessToken,
        locationName: connection.externalLocationName,
      },
      mode: "managed-oauth" as const,
    };
  }
  const accessToken = runtimeValue("GOOGLE_BUSINESS_PROFILE_ACCESS_TOKEN");
  const locationName = runtimeValue(
    "GOOGLE_BUSINESS_PROFILE_LOCATION_NAME",
  ).replace(/^\/+|\/+$/g, "");
  if (!accessToken || !locationName) {
    throw new Error(
      "Connect Google Business Profile for this business in Controls, or configure the local access-token fallback.",
    );
  }
  if (!/^accounts\/[^/]+\/locations\/[^/]+$/.test(locationName)) {
    throw new Error(
      "GOOGLE_BUSINESS_PROFILE_LOCATION_NAME must use accounts/{accountId}/locations/{locationId}.",
    );
  }
  return {
    credential: { accessToken, locationName },
    mode: "local-environment" as const,
  };
}

function connectionSummary(
  row: typeof providerConnections.$inferSelect,
): ProviderConnectionSummary {
  let scopes: string[] = [];
  try {
    const parsed = JSON.parse(row.scopesJson) as unknown;
    scopes = Array.isArray(parsed)
      ? parsed.filter((scope): scope is string => typeof scope === "string")
      : [];
  } catch {
    scopes = [];
  }
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    providerId: row.providerId,
    status: row.status as ProviderConnectionSummary["status"],
    mode: "managed-oauth",
    externalAccountId: row.externalAccountId,
    externalLocationName: row.externalLocationName,
    externalLocationLabel: row.externalLocationLabel,
    scopes,
    hasRefreshToken: Boolean(row.refreshTokenEncrypted),
    accessTokenExpiresAt: row.accessTokenExpiresAt,
    lastError: row.lastError,
    connectedBy: row.connectedBy,
    connectedAt: row.connectedAt,
    refreshedAt: row.refreshedAt,
    revokedAt: row.revokedAt,
    updatedAt: row.updatedAt,
  };
}

export async function providerConnectionSummaries(workspaceId: string) {
  const rows = await getDb()
    .select()
    .from(providerConnections)
    .where(eq(providerConnections.workspaceId, workspaceId));
  return rows.map(connectionSummary);
}
