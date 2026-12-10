import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { aiProviderConnections } from "@/db/schema";
import {
  credentialFingerprint,
  decryptCredential,
  encryptCredential,
} from "./credential-vault";
import type {
  AIProviderConnectionSummary,
  AIProviderId,
} from "./types";
import { assertUsableDeepSeekModel, DEEPSEEK_BASE_URL, DEEPSEEK_DEFAULT_MODEL } from "./deepseek-provider-policy";
import {env} from 'cloudflare:workers';
import {runtimeValue} from './runtime';
import {isLoopbackHost} from './request-boundary';

type ConnectionMode = AIProviderConnectionSummary["mode"];
type AuthType = AIProviderConnectionSummary["authType"];

export type ResolvedAIConnection = {
  providerId: AIProviderId;
  providerLabel: string;
  mode: ConnectionMode;
  model: string;
  baseUrl: string;
  authType: AuthType;
  apiKey: string;
};

type ProviderDefinition = {
  label: string;
  mode: ConnectionMode;
  model: string;
  baseUrl: string;
  authType: AuthType;
  kind: "gemini" | "anthropic" | "ollama" | "openai-compatible";
  credentialRequired: boolean;
};

const definitions: Record<AIProviderId, ProviderDefinition> = {
  gemini: {
    label: "Google Gemini",
    mode: "cloud",
    model: "gemini-3.6-flash",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    authType: "x-api-key",
    kind: "gemini",
    credentialRequired: true,
  },
  openai: {
    label: "OpenAI",
    mode: "cloud",
    model: "gpt-5-mini",
    baseUrl: "https://api.openai.com/v1",
    authType: "bearer",
    kind: "openai-compatible",
    credentialRequired: true,
  },
  anthropic: {
    label: "Anthropic",
    mode: "cloud",
    model: "claude-sonnet-4-5",
    baseUrl: "https://api.anthropic.com/v1",
    authType: "x-api-key",
    kind: "anthropic",
    credentialRequired: true,
  },
  deepseek: {
    label: "DeepSeek",
    mode: "cloud",
    model: DEEPSEEK_DEFAULT_MODEL,
    baseUrl: DEEPSEEK_BASE_URL,
    authType: "bearer",
    kind: "openai-compatible",
    credentialRequired: true,
  },
  groq: {
    label: "Groq",
    mode: "cloud",
    model: "llama-3.3-70b-versatile",
    baseUrl: "https://api.groq.com/openai/v1",
    authType: "bearer",
    kind: "openai-compatible",
    credentialRequired: true,
  },
  openrouter: {
    label: "OpenRouter",
    mode: "cloud",
    model: "openai/gpt-4.1-mini",
    baseUrl: "https://openrouter.ai/api/v1",
    authType: "bearer",
    kind: "openai-compatible",
    credentialRequired: true,
  },
  mistral: {
    label: "Mistral",
    mode: "cloud",
    model: "mistral-small-latest",
    baseUrl: "https://api.mistral.ai/v1",
    authType: "bearer",
    kind: "openai-compatible",
    credentialRequired: true,
  },
  "ollama-cloud": {
    label: "Ollama Cloud",
    mode: "cloud",
    model: "gpt-oss:120b-cloud",
    baseUrl: "https://ollama.com",
    authType: "bearer",
    kind: "ollama",
    credentialRequired: true,
  },
  ollama: {
    label: "Local Ollama",
    mode: "local",
    model: "",
    baseUrl: "http://127.0.0.1:11434",
    authType: "none",
    kind: "ollama",
    credentialRequired: false,
  },
  custom: {
    label: "Custom AI gateway",
    mode: "custom",
    model: "",
    baseUrl: "",
    authType: "bearer",
    kind: "openai-compatible",
    credentialRequired: true,
  },
};

const ids = Object.keys(definitions) as AIProviderId[];

export function supportedAIProviderIds(): AIProviderId[] {
  return [...ids];
}

export function aiProviderMetadata(providerId: AIProviderId) {
  const definition = definitions[providerId];
  if (!definition) throw new Error("Choose a supported AI provider.");
  return {
    label: definition.label,
    mode: definition.mode,
    model: definition.model,
    baseUrl: definition.baseUrl,
    authType: definition.authType,
    kind: definition.kind,
    credentialRequired: definition.credentialRequired,
  };
}
const now = () => new Date().toISOString();
const id = () => `ai_connection_${crypto.randomUUID()}`;
const trimBaseUrl = (value: string) => value.trim().replace(/\/+$/, "");

/** Named providers cannot redirect a stored credential to a user-chosen host.
 * Arbitrary hosted gateways require an isolated DNS-pinning service binding;
 * direct private/LAN access is deliberately unavailable in hosted mode. */
export function assertAIEndpoint(provider: AIProviderId, value: string): URL {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw Error('AI endpoints must be plain http/https base URLs without credentials, query strings or fragments.');
  }
  if (provider !== 'custom' && provider !== 'ollama') {
    const expected = new URL(definitions[provider].baseUrl);
    if (url.origin !== expected.origin || url.pathname.replace(/\/+$/, '') !== expected.pathname.replace(/\/+$/, '')) {
      throw Error('Use the official provider endpoint. Choose Custom AI gateway for an independently configured endpoint.');
    }
    return url;
  }
  if (runtimeValue('GROWTH_OS_LOCAL') === 'true' && isLoopbackHost(url.hostname)) return url;
  if (provider === 'ollama') throw Error('Local Ollama is available only in an explicitly local Growth OS installation.');
  const adapter = (env as unknown as {AI_GATEWAY_FETCHER?: Fetcher}).AI_GATEWAY_FETCHER;
  if (url.protocol !== 'https:' || (url.port && url.port !== '443') || !adapter) {
    throw Error('Hosted custom AI gateways require a configured isolated public-HTTPS egress adapter. Use a supported provider or a local loopback gateway.');
  }
  return url;
}

async function fetchAI(connection: ResolvedAIConnection, target: string, init: RequestInit): Promise<Response> {
  assertAIEndpoint(connection.providerId, connection.baseUrl);
  const adapter = (env as unknown as {AI_GATEWAY_FETCHER?: Fetcher}).AI_GATEWAY_FETCHER;
  const isolated = connection.providerId === 'custom' && !(runtimeValue('GROWTH_OS_LOCAL') === 'true' && isLoopbackHost(new URL(target).hostname));
  const options = {...init, redirect: 'manual' as const};
  const response = isolated ? await adapter!.fetch(target, options) : await fetch(target, options);
  if (response.status >= 300 && response.status < 400) throw Error('AI endpoint redirects are blocked. Save its canonical endpoint instead.');
  return response;
}
const compact = (value: unknown, limit: number) =>
  String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);

function providerId(value: unknown): AIProviderId {
  if (ids.includes(value as AIProviderId)) return value as AIProviderId;
  throw new Error("Choose a supported main AI provider.");
}

function modeFor(provider: AIProviderId, value: unknown): ConnectionMode {
  const definition = definitions[provider];
  const requested = String(value || definition.mode);
  if (!["cloud", "local", "custom"].includes(requested)) return definition.mode;
  if (provider === "ollama" && requested !== "local") {
    throw new Error("Use Ollama Cloud for a hosted Ollama route, or Local Ollama for a local server.");
  }
  if (provider === "custom" && requested !== "custom") {
    throw new Error("Custom gateways use custom connection mode.");
  }
  if (!["ollama", "custom"].includes(provider) && requested !== "cloud") {
    throw new Error(`${definition.label} uses cloud connection mode.`);
  }
  return requested as ConnectionMode;
}

function authTypeFor(provider: AIProviderId, value: unknown): AuthType {
  if (provider !== "custom") return definitions[provider].authType;
  return ["bearer", "x-api-key", "none"].includes(String(value))
    ? (value as AuthType)
    : "bearer";
}

function summary(
  row: typeof aiProviderConnections.$inferSelect,
): AIProviderConnectionSummary {
  const provider = providerId(row.providerId);
  const definition = definitions[provider];
  const connected = row.status === "connected";
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    providerId: provider,
    providerLabel: definition.label,
    mode: row.mode as ConnectionMode,
    model: row.model,
    baseUrl: row.baseUrl,
    authType: row.authType as AuthType,
    hasCredential: Boolean(row.secretEncrypted),
    credentialFingerprint: row.credentialFingerprint,
    status: row.status as AIProviderConnectionSummary["status"],
    lastError: row.lastError,
    connectedBy: row.connectedBy,
    verifiedAt: row.verifiedAt,
    updatedAt: row.updatedAt,
    grounding: provider === "gemini"
      ? {
          available: connected,
          provider: "Gemini",
          detail: connected
            ? "The same main Gemini connection can request attributed Google Search and Maps grounding. Provider quotas still apply."
            : "Save and verify this Gemini route before requesting Search or Maps grounding.",
        }
      : {
          available: false,
          provider: "manual-verification",
          detail: "This main engine can analyze a locked, operator-captured Google or AI Overview result. It does not receive a second hidden Gemini credential.",
        },
  };
}

export async function primaryAIConnectionSummary(workspaceId: string) {
  const row = await getDb().query.aiProviderConnections.findFirst({
    where: eq(aiProviderConnections.workspaceId, workspaceId),
  });
  return row ? summary(row) : null;
}

export async function savePrimaryAIConnection(input: {
  workspaceId: string;
  actor: string;
  providerId: unknown;
  mode?: unknown;
  model?: unknown;
  baseUrl?: unknown;
  authType?: unknown;
  apiKey?: unknown;
}) {
  const provider = providerId(input.providerId);
  const definition = definitions[provider];
  const mode = modeFor(provider, input.mode);
  const authType = authTypeFor(provider, input.authType);
  const model = compact(input.model || definition.model, 180);
  if (provider === "deepseek") assertUsableDeepSeekModel(model);
  const baseUrl = trimBaseUrl(compact(input.baseUrl || definition.baseUrl, 2_000));
  const suppliedCredential = compact(input.apiKey, 8_000);
  if (!model) throw new Error(`Choose a model for ${definition.label}.`);
  if (!baseUrl) throw new Error(`Enter the ${definition.label} base URL.`);
  assertAIEndpoint(provider, baseUrl);
  const existing = await getDb().query.aiProviderConnections.findFirst({
    where: eq(aiProviderConnections.workspaceId, input.workspaceId),
  });
  const mayPreserve = existing?.providerId === provider && existing.baseUrl === baseUrl;
  const existingCredential = mayPreserve ? existing.secretEncrypted : "";
  if (
    definition.credentialRequired &&
    authType !== "none" &&
    !suppliedCredential &&
    !existingCredential
  ) {
    throw new Error(`Paste the ${definition.label} API key before saving.`);
  }
  const encrypted = suppliedCredential
    ? await encryptCredential(suppliedCredential)
    : existingCredential;
  const fingerprint = suppliedCredential
    ? await credentialFingerprint(suppliedCredential)
    : mayPreserve
      ? existing?.credentialFingerprint || ""
      : "";
  const timestamp = now();
  await getDb()
    .insert(aiProviderConnections)
    .values({
      id: existing?.id || id(),
      workspaceId: input.workspaceId,
      providerId: provider,
      mode,
      model,
      baseUrl,
      authType,
      secretEncrypted: encrypted,
      credentialFingerprint: fingerprint,
      status: "saved",
      lastError: "",
      connectedBy: input.actor,
      verifiedAt: null,
      createdAt: existing?.createdAt || timestamp,
      updatedAt: timestamp,
    })
    .onConflictDoUpdate({
      target: aiProviderConnections.workspaceId,
      set: {
        providerId: provider,
        mode,
        model,
        baseUrl,
        authType,
        secretEncrypted: encrypted,
        credentialFingerprint: fingerprint,
        status: "saved",
        lastError: "",
        connectedBy: input.actor,
        verifiedAt: null,
        updatedAt: timestamp,
      },
    });
  const saved = await primaryAIConnectionSummary(input.workspaceId);
  if (!saved) throw new Error("The main AI connection could not be saved.");
  return saved;
}

export async function resolvePrimaryAIConnection(
  workspaceId: string,
  allowUnverified = false,
): Promise<ResolvedAIConnection | null> {
  const row = await getDb().query.aiProviderConnections.findFirst({
    where: eq(aiProviderConnections.workspaceId, workspaceId),
  });
  if (
    !row ||
    row.status === "disconnected" ||
    (!allowUnverified && row.status !== "connected")
  ) return null;
  const provider = providerId(row.providerId);
  return {
    providerId: provider,
    providerLabel: definitions[provider].label,
    mode: row.mode as ConnectionMode,
    model: row.model,
    baseUrl: row.baseUrl,
    authType: row.authType as AuthType,
    apiKey: await decryptCredential(row.secretEncrypted),
  };
}

function responseText(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value
    .map((item) =>
      item && typeof item === "object" && "text" in item
        ? String(item.text || "")
        : "",
    )
    .join("\n");
}

export type PrimaryAITextOptions = {
  jsonOutput?: boolean;
  temperature?: number;
};

export async function runPrimaryAIText(
  connection: ResolvedAIConnection,
  system: string,
  prompt: string,
  maxTokens = 8_000,
  options: PrimaryAITextOptions = {},
) {
  const definition = definitions[connection.providerId];
  assertAIEndpoint(connection.providerId, connection.baseUrl);
  const timeoutMs = maxTokens > 1_000 ? 120_000 : 30_000;
  if (
    definition.credentialRequired &&
    connection.authType !== "none" &&
    !connection.apiKey
  ) {
    throw new Error(`The saved ${definition.label} credential is missing.`);
  }
  if (definition.kind === "gemini") {
    const response = await fetchAI(connection,
      `${trimBaseUrl(connection.baseUrl)}/models/${encodeURIComponent(connection.model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": connection.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { temperature: Number.isFinite(options.temperature) ? options.temperature : 0.2, maxOutputTokens: maxTokens },
        }),
        signal: AbortSignal.timeout(timeoutMs),
      },
    );
    const payload = (await response.json().catch(() => ({}))) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    };
    if (!response.ok) {
      throw new Error(
        `${definition.label} returned HTTP ${response.status}${payload.error?.message ? `: ${payload.error.message}` : ""}.`,
      );
    }
    return responseText(payload.candidates?.[0]?.content?.parts);
  }
  if (definition.kind === "anthropic") {
    const response = await fetchAI(connection, `${trimBaseUrl(connection.baseUrl)}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": connection.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: connection.model,
        max_tokens: maxTokens,
        ...(Number.isFinite(options.temperature) ? { temperature: options.temperature } : {}),
        system,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const payload = (await response.json().catch(() => ({}))) as {
      content?: unknown;
      error?: { message?: string };
    };
    if (!response.ok) {
      throw new Error(
        `${definition.label} returned HTTP ${response.status}${payload.error?.message ? `: ${payload.error.message}` : ""}.`,
      );
    }
    return responseText(payload.content);
  }
  if (definition.kind === "ollama") {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (connection.apiKey) headers.Authorization = `Bearer ${connection.apiKey}`;
    const response = await fetchAI(connection, `${trimBaseUrl(connection.baseUrl)}/api/chat`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: connection.model,
        stream: false,
        ...(Number.isFinite(options.temperature) ? { options: { temperature: options.temperature } } : {}),
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(Math.max(timeoutMs, 180_000)),
    });
    const payload = (await response.json().catch(() => ({}))) as {
      message?: { content?: string };
      error?: string;
    };
    if (!response.ok) {
      throw new Error(
        `${definition.label} returned HTTP ${response.status}${payload.error ? `: ${payload.error}` : ""}.`,
      );
    }
    return payload.message?.content || "";
  }
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (connection.authType === "x-api-key") headers["x-api-key"] = connection.apiKey;
  else if (connection.authType !== "none") {
    headers.Authorization = `Bearer ${connection.apiKey}`;
  }
  if (connection.providerId === "openrouter") {
    headers["X-Title"] = "Growth OS connection verification";
  }
  const response = await fetchAI(connection, `${trimBaseUrl(connection.baseUrl)}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: connection.model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: prompt },
      ],
      max_tokens: maxTokens,
      stream: false,
      ...(Number.isFinite(options.temperature) ? { temperature: options.temperature } : {}),
      ...(options.jsonOutput && connection.providerId === "deepseek" ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const payload = (await response.json().catch(() => ({}))) as {
    choices?: Array<{ message?: { content?: unknown } }>;
    error?: { message?: string } | string;
  };
  if (!response.ok) {
    const detail =
      typeof payload.error === "string" ? payload.error : payload.error?.message;
    throw new Error(
      `${definition.label} returned HTTP ${response.status}${detail ? `: ${detail}` : ""}.`,
    );
  }
  return responseText(payload.choices?.[0]?.message?.content);
}

/** How a provider turns speech into text through the router, or null when it cannot. OpenAI, Groq, Mistral and
 * custom gateways use the OpenAI-style /audio/transcriptions endpoint; Gemini reads the audio inline. */
export function aiTranscriptionSupport(providerId: AIProviderId): "speech-endpoint" | "multimodal" | null {
  if (providerId === "gemini") return "multimodal";
  return ["openai", "groq", "mistral", "custom"].includes(providerId) ? "speech-endpoint" : null;
}

export type AITranscriptionOptions = { mimeType: string; fileName: string; language?: string; prompt?: string };

function base64Bytes(bytes: Uint8Array) {
  let text = "";
  for (let index = 0; index < bytes.length; index += 0x8000) text += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(text);
}

/** One speech-to-text request. The audio goes only to the route's own provider; nothing is stored here. */
export async function runPrimaryAITranscription(connection: ResolvedAIConnection, audio: Uint8Array, options: AITranscriptionOptions): Promise<string> {
  const definition = definitions[connection.providerId];
  assertAIEndpoint(connection.providerId, connection.baseUrl);
  const support = aiTranscriptionSupport(connection.providerId);
  if (!support) throw new Error(`${definition.label} cannot transcribe audio through the AI router.`);
  if (definition.credentialRequired && connection.authType !== "none" && !connection.apiKey) {
    throw new Error(`The saved ${definition.label} credential is missing.`);
  }
  const language = /^[a-z]{2}$/.test(options.language || "") ? String(options.language) : "";
  const hint = compact(options.prompt, 800);
  if (support === "multimodal") {
    const instruction = [
      `Transcribe this recording word for word, in the language spoken${language ? ` (expected: ${language})` : ""}.`,
      "Write numbers, times and phone numbers as digits. Return only the transcript, with no comments or labels.",
      hint ? `Names that may be said: ${hint}` : "",
    ].filter(Boolean).join(" ");
    const response = await fetchAI(connection, `${trimBaseUrl(connection.baseUrl)}/models/${encodeURIComponent(connection.model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": connection.apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ inlineData: { mimeType: options.mimeType, data: base64Bytes(audio) } }, { text: instruction }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 4_000 },
      }),
      signal: AbortSignal.timeout(120_000),
    });
    const payload = (await response.json().catch(() => ({}))) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    };
    if (!response.ok) {
      throw new Error(`${definition.label} returned HTTP ${response.status}${payload.error?.message ? `: ${payload.error.message}` : ""}.`);
    }
    return responseText(payload.candidates?.[0]?.content?.parts).trim();
  }
  const form = new FormData();
  const copy = audio.buffer.slice(audio.byteOffset, audio.byteOffset + audio.byteLength) as ArrayBuffer;
  form.append("file", new Blob([copy], { type: options.mimeType }), options.fileName);
  form.append("model", connection.model);
  if (language) form.append("language", language);
  // Mistral's endpoint takes only the file, model and language.
  if (connection.providerId !== "mistral") {
    form.append("response_format", "json");
    form.append("temperature", "0");
    if (hint) form.append("prompt", hint);
  }
  const headers: Record<string, string> = {};
  if (connection.authType === "x-api-key") headers["x-api-key"] = connection.apiKey;
  else if (connection.authType !== "none") headers.Authorization = `Bearer ${connection.apiKey}`;
  const response = await fetchAI(connection, `${trimBaseUrl(connection.baseUrl)}/audio/transcriptions`, {
    method: "POST", headers, body: form, signal: AbortSignal.timeout(120_000),
  });
  const payload = (await response.json().catch(() => ({}))) as { text?: unknown; error?: { message?: string } | string };
  if (!response.ok) {
    const detail = typeof payload.error === "string" ? payload.error : payload.error?.message;
    throw new Error(`${definition.label} returned HTTP ${response.status}${detail ? `: ${detail}` : ""}.`);
  }
  return typeof payload.text === "string" ? payload.text.trim() : "";
}

export async function testPrimaryAIConnection(workspaceId: string) {
  const connection = await resolvePrimaryAIConnection(workspaceId, true);
  if (!connection) throw new Error("Save one main AI connection before testing it.");
  const timestamp = now();
  try {
    const result = compact(
      await runPrimaryAIText(
        connection,
        "You are a connectivity test.",
        "Reply with OK only.",
        8,
      ),
      200,
    );
    if (!result) throw new Error("The provider returned an empty response.");
    await getDb()
      .update(aiProviderConnections)
      .set({
        status: "connected",
        lastError: "",
        verifiedAt: timestamp,
        updatedAt: timestamp,
      })
      .where(eq(aiProviderConnections.workspaceId, workspaceId));
  } catch (error) {
    const message = compact(
      error instanceof Error ? error.message : "Connection verification failed.",
      1_000,
    );
    await getDb()
      .update(aiProviderConnections)
      .set({
        status: "error",
        lastError: message,
        verifiedAt: null,
        updatedAt: timestamp,
      })
      .where(eq(aiProviderConnections.workspaceId, workspaceId));
    throw new Error(message);
  }
  const verified = await primaryAIConnectionSummary(workspaceId);
  if (!verified) throw new Error("The verified connection could not be reloaded.");
  return verified;
}

export async function disconnectPrimaryAIConnection(workspaceId: string) {
  const timestamp = now();
  await getDb()
    .update(aiProviderConnections)
    .set({
      secretEncrypted: "",
      credentialFingerprint: "",
      status: "disconnected",
      lastError: "",
      verifiedAt: null,
      updatedAt: timestamp,
    })
    .where(eq(aiProviderConnections.workspaceId, workspaceId));
  return primaryAIConnectionSummary(workspaceId);
}
