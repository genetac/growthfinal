import { and, eq, gte, inArray, isNull, lt } from "drizzle-orm";
import { getDb } from "@/db";
import {
  hostedProspectEmailDeliveries,
  workspaceOutreachEmailConnections,
  workspaceOutreachOauthStates,
} from "@/db/schema";
import { assertRequestPermission } from "./access";
import { ensureWorkspaceIdentity } from "./product-data";
import { actorFromRequest, runtimeValue } from "./runtime";

const PROVIDER_ID = "gmail-send";
const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const OIDC_SCOPES = ["openid", "email"];
const AUTHORIZATION_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const USERINFO_ENDPOINT = "https://openidconnect.googleapis.com/v1/userinfo";
const SEND_ENDPOINT = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const OAUTH_STATE_LIFETIME_MS = 10 * 60_000;

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

function bytesToBase64(bytes: Uint8Array) {
  let value = "";
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value);
}

function bytesToBase64Url(bytes: Uint8Array) {
  return bytesToBase64(bytes)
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
      "Add GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY before connecting Gmail outreach.",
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
    throw new Error("Reconnect Gmail outreach; the stored credential is invalid.");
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
      "Reconnect Gmail outreach or restore the original Growth OS credential-encryption key.",
    );
  }
}

function googleRuntime() {
  const clientId = runtimeValue("GOOGLE_OAUTH_CLIENT_ID");
  const clientSecret = runtimeValue("GOOGLE_OAUTH_CLIENT_SECRET");
  const encryptionKeyValue = runtimeValue("GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY");
  const missing = [
    ["GOOGLE_OAUTH_CLIENT_ID", clientId],
    ["GOOGLE_OAUTH_CLIENT_SECRET", clientSecret],
    ["GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY", encryptionKeyValue],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);
  return { clientId, clientSecret, missing };
}

export function gmailOutreachOAuthConfigured() {
  return googleRuntime().missing.length === 0;
}

function safeOrigin(request: Request) {
  const configured = runtimeValue("GROWTH_OS_PUBLIC_ORIGIN");
  const candidate = new URL(configured || request.url);
  const local =
    candidate.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(candidate.hostname);
  if (candidate.protocol !== "https:" && !local) {
    throw new Error(
      "Gmail OAuth requires an HTTPS public origin or localhost loopback origin.",
    );
  }
  return candidate.origin;
}

export function gmailOutreachCallbackUri(request: Request) {
  return `${safeOrigin(request)}/api/connections/gmail-outreach/callback`;
}

async function purgeExpiredStates() {
  await getDb()
    .delete(workspaceOutreachOauthStates)
    .where(lt(workspaceOutreachOauthStates.expiresAt, now()));
}

export async function beginGmailOutreachAuthorization(request: Request) {
  const access = await assertRequestPermission(request, "approve");
  if (access.businessIds !== null) {
    throw new Error("Workspace email sending can only be connected by an unrestricted owner or admin.");
  }
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const runtime = googleRuntime();
  if (runtime.missing.length) {
    throw new Error(
      `Add ${runtime.missing.join(", ")} before connecting Gmail outreach.`,
    );
  }
  await encryptionKey();
  await purgeExpiredStates();
  const state = bytesToBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const redirectUri = gmailOutreachCallbackUri(request);
  const timestamp = now();
  await getDb().insert(workspaceOutreachOauthStates).values({
    id: id("outreach_oauth_state"),
    stateHash: await sha256(state),
    workspaceId: workspace.id,
    providerId: PROVIDER_ID,
    redirectUri,
    expiresAt: new Date(Date.now() + OAUTH_STATE_LIFETIME_MS).toISOString(),
    createdAt: timestamp,
  });
  await getDb()
    .insert(workspaceOutreachEmailConnections)
    .values({
      workspaceId: workspace.id,
      providerId: PROVIDER_ID,
      status: "authorizing",
      connectedBy: actorFromRequest(request),
      dailySendLimit: configuredDailyLimit(),
      updatedAt: timestamp,
    })
    .onConflictDoUpdate({
      target: workspaceOutreachEmailConnections.workspaceId,
      set: {
        status: "authorizing",
        lastError: "",
        connectedBy: actorFromRequest(request),
        dailySendLimit: configuredDailyLimit(),
        updatedAt: timestamp,
      },
    });

  const authorizationUrl = new URL(AUTHORIZATION_ENDPOINT);
  authorizationUrl.search = new URLSearchParams({
    client_id: runtime.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: [...OIDC_SCOPES, GMAIL_SEND_SCOPE].join(" "),
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state,
  }).toString();
  return { authorizationUrl: authorizationUrl.toString(), callbackUri: redirectUri };
}

type GoogleTokenResponse = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
};

async function tokenRequest(parameters: Record<string, string>) {
  const response = await fetch(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(parameters),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(
      `Google rejected the Gmail OAuth token request (HTTP ${response.status}).`,
    );
  }
  return (await response.json()) as GoogleTokenResponse;
}

async function userEmail(accessToken: string) {
  const response = await fetch(USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`Google user identity lookup failed (HTTP ${response.status}).`);
  }
  const payload = (await response.json()) as { email?: string };
  const email = String(payload.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Google did not return a usable sender email address.");
  }
  return email;
}

export async function completeGmailOutreachAuthorization(
  request: Request,
  input: { state: string; code: string },
) {
  const access = await assertRequestPermission(request, "approve");
  if (!input.state || !input.code) {
    throw new Error("Google did not return a complete Gmail authorization response.");
  }
  await purgeExpiredStates();
  const stateRow = await getDb().query.workspaceOutreachOauthStates.findFirst({
    where: and(
      eq(workspaceOutreachOauthStates.stateHash, await sha256(input.state)),
      eq(workspaceOutreachOauthStates.providerId, PROVIDER_ID),
      isNull(workspaceOutreachOauthStates.consumedAt),
    ),
  });
  if (!stateRow || Date.parse(stateRow.expiresAt) <= Date.now()) {
    throw new Error("This Gmail authorization expired or was already used.");
  }
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  if (workspace.id !== stateRow.workspaceId) {
    throw new Error("This Gmail authorization belongs to another workspace.");
  }
  await getDb()
    .update(workspaceOutreachOauthStates)
    .set({ consumedAt: now() })
    .where(eq(workspaceOutreachOauthStates.id, stateRow.id));

  const runtime = googleRuntime();
  if (runtime.missing.length) throw new Error("Google OAuth runtime configuration is incomplete.");
  try {
    const tokens = await tokenRequest({
      client_id: runtime.clientId,
      client_secret: runtime.clientSecret,
      code: input.code,
      grant_type: "authorization_code",
      redirect_uri: stateRow.redirectUri,
    });
    if (!tokens.access_token) throw new Error("Google returned no Gmail access token.");
    const scopes = String(tokens.scope || "").split(/\s+/).filter(Boolean);
    if (!scopes.includes(GMAIL_SEND_SCOPE)) {
      throw new Error("Google did not grant the required gmail.send scope.");
    }
    const senderEmail = await userEmail(tokens.access_token);
    const timestamp = now();
    const existing = await getDb().query.workspaceOutreachEmailConnections.findFirst({
      where: eq(workspaceOutreachEmailConnections.workspaceId, workspace.id),
    });
    const refreshTokenEncrypted = tokens.refresh_token
      ? await encryptSecret(tokens.refresh_token)
      : existing?.refreshTokenEncrypted || "";
    if (!refreshTokenEncrypted) {
      throw new Error("Google returned no refresh token. Reconnect and approve offline access.");
    }
    await getDb()
      .insert(workspaceOutreachEmailConnections)
      .values({
        workspaceId: workspace.id,
        providerId: PROVIDER_ID,
        status: "connected",
        senderEmail,
        accessTokenEncrypted: await encryptSecret(tokens.access_token),
        refreshTokenEncrypted,
        accessTokenExpiresAt: new Date(
          Date.now() + Math.max(60, Number(tokens.expires_in || 3600)) * 1000,
        ).toISOString(),
        scopesJson: JSON.stringify(scopes),
        tokenType: tokens.token_type || "Bearer",
        dailySendLimit: existing?.dailySendLimit || configuredDailyLimit(),
        lastError: "",
        connectedBy: actorFromRequest(request),
        connectedAt: timestamp,
        refreshedAt: timestamp,
        revokedAt: null,
        updatedAt: timestamp,
      })
      .onConflictDoUpdate({
        target: workspaceOutreachEmailConnections.workspaceId,
        set: {
          status: "connected",
          senderEmail,
          accessTokenEncrypted: await encryptSecret(tokens.access_token),
          refreshTokenEncrypted,
          accessTokenExpiresAt: new Date(
            Date.now() + Math.max(60, Number(tokens.expires_in || 3600)) * 1000,
          ).toISOString(),
          scopesJson: JSON.stringify(scopes),
          tokenType: tokens.token_type || "Bearer",
          lastError: "",
          connectedBy: actorFromRequest(request),
          connectedAt: timestamp,
          refreshedAt: timestamp,
          revokedAt: null,
          updatedAt: timestamp,
        },
      });
    return gmailOutreachConnectionStatus(request);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gmail OAuth failed.";
    await getDb()
      .update(workspaceOutreachEmailConnections)
      .set({ status: "error", lastError: message, updatedAt: now() })
      .where(eq(workspaceOutreachEmailConnections.workspaceId, workspace.id));
    throw error;
  }
}

function configuredDailyLimit() {
  const value = Number(runtimeValue("GROWTH_OS_OUTREACH_DAILY_SEND_LIMIT") || "15");
  return Number.isFinite(value) ? Math.max(1, Math.min(100, Math.round(value))) : 15;
}

async function refreshAccessToken(
  row: typeof workspaceOutreachEmailConnections.$inferSelect,
) {
  const runtime = googleRuntime();
  if (runtime.missing.length) throw new Error("Google OAuth runtime configuration is incomplete.");
  if (!row.refreshTokenEncrypted) throw new Error("Reconnect Gmail outreach; no refresh token is stored.");
  try {
    const tokens = await tokenRequest({
      client_id: runtime.clientId,
      client_secret: runtime.clientSecret,
      refresh_token: await decryptSecret(row.refreshTokenEncrypted),
      grant_type: "refresh_token",
    });
    if (!tokens.access_token) throw new Error("Google returned no refreshed Gmail access token.");
    const timestamp = now();
    await getDb()
      .update(workspaceOutreachEmailConnections)
      .set({
        status: "connected",
        accessTokenEncrypted: await encryptSecret(tokens.access_token),
        ...(tokens.refresh_token
          ? { refreshTokenEncrypted: await encryptSecret(tokens.refresh_token) }
          : {}),
        accessTokenExpiresAt: new Date(
          Date.now() + Math.max(60, Number(tokens.expires_in || 3600)) * 1000,
        ).toISOString(),
        scopesJson: tokens.scope
          ? JSON.stringify(String(tokens.scope).split(/\s+/).filter(Boolean))
          : row.scopesJson,
        lastError: "",
        refreshedAt: timestamp,
        updatedAt: timestamp,
      })
      .where(eq(workspaceOutreachEmailConnections.workspaceId, row.workspaceId));
    return tokens.access_token;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gmail token refresh failed.";
    await getDb()
      .update(workspaceOutreachEmailConnections)
      .set({ status: "error", lastError: message, updatedAt: now() })
      .where(eq(workspaceOutreachEmailConnections.workspaceId, row.workspaceId));
    throw error;
  }
}

async function managedAccessToken(workspaceId: string) {
  const row = await getDb().query.workspaceOutreachEmailConnections.findFirst({
    where: eq(workspaceOutreachEmailConnections.workspaceId, workspaceId),
  });
  if (!row || row.status !== "connected") {
    throw new Error("Connect Gmail outreach before sending from Growth OS.");
  }
  const expiresAt = Date.parse(row.accessTokenExpiresAt || "");
  const accessToken =
    !Number.isFinite(expiresAt) || expiresAt <= Date.now() + 60_000
      ? await refreshAccessToken(row)
      : await decryptSecret(row.accessTokenEncrypted);
  return { row, accessToken };
}

function encodedSubject(subject: string) {
  const encoded = bytesToBase64(new TextEncoder().encode(subject));
  return `=?UTF-8?B?${encoded}?=`;
}

function rawMessage(input: { to: string; subject: string; body: string }) {
  const lines = [
    `To: ${input.to}`,
    `Subject: ${encodedSubject(input.subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit",
    "",
    input.body,
  ];
  return bytesToBase64Url(new TextEncoder().encode(lines.join("\r\n")));
}

export async function sendGmailOutreachMessage(input: {
  workspaceId: string;
  recipientEmail: string;
  subject: string;
  body: string;
}) {
  const { row, accessToken } = await managedAccessToken(input.workspaceId);
  const response = await fetch(SEND_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      raw: rawMessage({
        to: input.recipientEmail,
        subject: input.subject,
        body: input.body,
      }),
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(
      `Gmail send request failed (HTTP ${response.status})${text ? `: ${text.slice(0, 300)}` : ""}.`,
    );
  }
  const payload = (await response.json()) as { id?: string; threadId?: string; labelIds?: string[] };
  if (!payload.id) throw new Error("Gmail accepted no durable message ID.");
  return {
    provider: PROVIDER_ID,
    senderEmail: row.senderEmail,
    messageId: payload.id,
    threadId: payload.threadId || "",
    acceptedAt: now(),
  };
}

export async function gmailOutreachConnectionStatus(request: Request) {
  const access = await assertRequestPermission(request, "read");
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const row = await getDb().query.workspaceOutreachEmailConnections.findFirst({
    where: eq(workspaceOutreachEmailConnections.workspaceId, workspace.id),
  });
  const limit = row?.dailySendLimit || configuredDailyLimit();
  const dayStart = new Date();
  dayStart.setUTCHours(0, 0, 0, 0);
  const committed = await getDb().select({ id: hostedProspectEmailDeliveries.id })
    .from(hostedProspectEmailDeliveries)
    .where(and(
      eq(hostedProspectEmailDeliveries.workspaceId, workspace.id),
      inArray(hostedProspectEmailDeliveries.status, ["pending", "accepted"]),
      gte(hostedProspectEmailDeliveries.requestedAt, dayStart.toISOString()),
    ));
  return {
    configured: gmailOutreachOAuthConfigured(),
    connected: row?.status === "connected",
    status: row?.status || "disconnected",
    senderEmail: row?.senderEmail || "",
    dailySendLimit: limit,
    sentOrCommittedToday: committed.length,
    remainingToday: Math.max(0, limit - committed.length),
    lastError: row?.lastError || "",
    connectedAt: row?.connectedAt || null,
    callbackUri: gmailOutreachCallbackUri(request),
    scopeBoundary: "gmail.send only; Growth OS does not read mailbox contents",
  };
}

export async function disconnectGmailOutreach(request: Request) {
  const access = await assertRequestPermission(request, "approve");
  if (access.businessIds !== null) {
    throw new Error("Workspace email sending can only be disconnected by an unrestricted owner or admin.");
  }
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const timestamp = now();
  await getDb()
    .update(workspaceOutreachEmailConnections)
    .set({
      status: "disconnected",
      senderEmail: "",
      accessTokenEncrypted: "",
      refreshTokenEncrypted: "",
      accessTokenExpiresAt: null,
      scopesJson: "[]",
      lastError: "",
      connectedAt: null,
      refreshedAt: null,
      revokedAt: timestamp,
      updatedAt: timestamp,
    })
    .where(eq(workspaceOutreachEmailConnections.workspaceId, workspace.id));
  return { disconnected: true };
}
