import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import { aiProviderConnections, aiRouterRoutes, aiTaskRuns } from "@/db/schema";
import {
  credentialFingerprint,
  decryptCredential,
  encryptCredential,
} from "./credential-vault";
import {
  aiProviderMetadata,
  aiTranscriptionSupport,
  assertAIEndpoint,
  runPrimaryAIText,
  runPrimaryAITranscription,
  supportedAIProviderIds,
  type ResolvedAIConnection,
} from "./ai-provider-connections";
import type {
  AIProviderId,
  AIRouterRouteSummary,
  AIRouterSummary,
  AITaskClass,
} from "./types";
import { calculateAIRouteHealth, scoreAIRouteCandidate, type AIRouteHealth } from "./ai-router-policy";
import { assertUsableDeepSeekModel } from "./deepseek-provider-policy";

export const AI_TASK_ROUTER_VERSION = "v0.56.0";
export const AI_TASK_ROUTER_BOUNDARY =
  "Growth OS routes draft/research AI work by explicit task capability, recent route health and operator-declared cost/quality tiers. Routing never changes canonical evidence, action permissions or connector authorization. Missing price/token data is not invented, and independent model verification is supplemental rather than factual proof.";

const TASK_CLASSES: AITaskClass[] = [
  "extraction",
  "classification",
  "reasoning",
  "copywriting",
  "summarization",
  "translation",
  "verification",
  "transcription",
];
/** A route saved without a task list serves every text task, never transcription: audio goes only where a route declares it. */
const TEXT_TASK_CLASSES = TASK_CLASSES.filter((task) => task !== "transcription");

const now = () => new Date().toISOString();
const routeId = () => `ai_route_${crypto.randomUUID()}`;
const runId = () => `ai_task_${crypto.randomUUID()}`;
const compact = (value: unknown, limit: number) =>
  String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);
const trimBaseUrl = (value: string) => value.trim().replace(/\/+$/, "");
const clampTier = (value: unknown) => Math.max(1, Math.min(5, Math.round(Number(value) || 3)));

function parseJson<T>(raw: string, fallback: T): T {
  try { return JSON.parse(raw) as T; } catch { return fallback; }
}

function normalizeTaskClasses(value: unknown): AITaskClass[] {
  const requested = Array.isArray(value) ? value : String(value || "").split(",");
  const set = new Set<AITaskClass>();
  for (const item of requested) {
    const task = String(item || "").trim() as AITaskClass;
    if (TASK_CLASSES.includes(task)) set.add(task);
  }
  return set.size ? [...set] : [...TEXT_TASK_CLASSES];
}

/** Transcription needs a provider that takes audio; a speech-only endpoint (OpenAI-style) takes no text tasks. */
function assertTranscriptionRoute(provider: AIProviderId, label: string, tasks: AITaskClass[]) {
  if (!tasks.includes("transcription")) return;
  const support = aiTranscriptionSupport(provider);
  if (!support) throw new Error(`${label} cannot transcribe audio through the AI router. Use OpenAI, Groq, Mistral, Gemini or a custom OpenAI-compatible speech endpoint.`);
  if (support === "speech-endpoint" && tasks.length > 1) {
    throw new Error("A speech-to-text route takes only the transcription task, because speech models do not write text answers. Save the text tasks on a separate route.");
  }
}

/** Half a second of silence as 16 kHz mono WAV, for testing a transcription route without anyone's voice. */
function silentWav(): Uint8Array {
  const samples = 8_000, bytes = new Uint8Array(44 + samples * 2), view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => { for (let index = 0; index < value.length; index += 1) bytes[offset + index] = value.charCodeAt(index); };
  text(0, "RIFF"); view.setUint32(4, 36 + samples * 2, true); text(8, "WAVE"); text(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, 16_000, true);
  view.setUint32(28, 32_000, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, samples * 2, true);
  return bytes;
}

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function providerId(value: unknown): AIProviderId {
  const id = String(value || "") as AIProviderId;
  if (!supportedAIProviderIds().includes(id)) throw new Error("Choose a supported AI provider.");
  return id;
}

async function ensureLegacyPrimaryRoute(workspaceId: string) {
  const db = getDb();
  const existing = await db.query.aiRouterRoutes.findFirst({
    where: eq(aiRouterRoutes.workspaceId, workspaceId),
  });
  if (existing) return;
  const primary = await db.query.aiProviderConnections.findFirst({
    where: eq(aiProviderConnections.workspaceId, workspaceId),
  });
  if (!primary || primary.status === "disconnected") return;
  const timestamp = now();
  await db.insert(aiRouterRoutes).values({
    id: `ai_route_${primary.id}`,
    workspaceId,
    providerId: primary.providerId,
    mode: primary.mode,
    model: primary.model,
    baseUrl: primary.baseUrl,
    authType: primary.authType,
    secretEncrypted: primary.secretEncrypted,
    credentialFingerprint: primary.credentialFingerprint,
    status: primary.status,
    enabled: 1,
    taskClassesJson: JSON.stringify(TEXT_TASK_CLASSES),
    costTier: 3,
    qualityTier: 3,
    lastError: primary.lastError,
    connectedBy: primary.connectedBy,
    verifiedAt: primary.verifiedAt,
    createdAt: primary.createdAt || timestamp,
    updatedAt: timestamp,
  }).onConflictDoNothing();
}

type RouteHealth = AIRouteHealth;

function summaryFromRow(
  row: typeof aiRouterRoutes.$inferSelect,
  health: RouteHealth,
): AIRouterRouteSummary {
  const id = providerId(row.providerId);
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    providerId: id,
    providerLabel: aiProviderMetadata(id).label,
    mode: row.mode as AIRouterRouteSummary["mode"],
    model: row.model,
    baseUrl: row.baseUrl,
    authType: row.authType as AIRouterRouteSummary["authType"],
    hasCredential: Boolean(row.secretEncrypted),
    credentialFingerprint: row.credentialFingerprint,
    status: row.status as AIRouterRouteSummary["status"],
    enabled: Boolean(row.enabled),
    taskClasses: normalizeTaskClasses(parseJson<unknown[]>(row.taskClassesJson, [])),
    costTier: clampTier(row.costTier),
    qualityTier: clampTier(row.qualityTier),
    lastError: row.lastError,
    connectedBy: row.connectedBy,
    verifiedAt: row.verifiedAt,
    updatedAt: row.updatedAt,
    health,
  };
}

export async function getAIRouterSummary(workspaceId: string): Promise<AIRouterSummary> {
  await ensureRuntimeSchema();
  await ensureLegacyPrimaryRoute(workspaceId);
  const db = getDb();
  const [routes, runs] = await Promise.all([
    db.select().from(aiRouterRoutes).where(eq(aiRouterRoutes.workspaceId, workspaceId)).orderBy(desc(aiRouterRoutes.updatedAt)),
    db.select().from(aiTaskRuns).where(eq(aiTaskRuns.workspaceId, workspaceId)).orderBy(desc(aiTaskRuns.createdAt)).limit(300),
  ]);
  const routeRuns = new Map<string, Array<typeof aiTaskRuns.$inferSelect>>();
  for (const run of runs) {
    const bucket = routeRuns.get(run.routeId) || [];
    if (bucket.length < 30) bucket.push(run);
    routeRuns.set(run.routeId, bucket);
  }
  return {
    engineVersion: AI_TASK_ROUTER_VERSION,
    routes: routes.map((row) => summaryFromRow(row, calculateAIRouteHealth(routeRuns.get(row.id) || []))),
    boundary: AI_TASK_ROUTER_BOUNDARY,
  };
}

export async function saveAIRouterRoute(input: {
  workspaceId: string;
  actor: string;
  id?: unknown;
  providerId: unknown;
  mode?: unknown;
  model?: unknown;
  baseUrl?: unknown;
  authType?: unknown;
  apiKey?: unknown;
  taskClasses?: unknown;
  costTier?: unknown;
  qualityTier?: unknown;
  enabled?: unknown;
}) {
  await ensureRuntimeSchema();
  const db = getDb();
  const idValue = compact(input.id, 240);
  const existing = idValue
    ? await db.query.aiRouterRoutes.findFirst({ where: and(eq(aiRouterRoutes.workspaceId, input.workspaceId), eq(aiRouterRoutes.id, idValue)) })
    : null;
  const provider = providerId(input.providerId);
  const definition = aiProviderMetadata(provider);
  const mode = ["cloud", "local", "custom"].includes(String(input.mode || definition.mode))
    ? String(input.mode || definition.mode) as AIRouterRouteSummary["mode"]
    : definition.mode;
  const model = compact(input.model || definition.model, 180);
  if (provider === "deepseek") assertUsableDeepSeekModel(model);
  const baseUrl = trimBaseUrl(compact(input.baseUrl || definition.baseUrl, 2_000));
  const authType = ["bearer", "x-api-key", "none"].includes(String(input.authType || definition.authType))
    ? String(input.authType || definition.authType) as AIRouterRouteSummary["authType"]
    : definition.authType;
  if (!model) throw new Error("Choose an exact model ID for this route.");
  if (!baseUrl) throw new Error("Enter the AI route base URL.");
  const taskClasses = normalizeTaskClasses(input.taskClasses);
  assertTranscriptionRoute(provider, definition.label, taskClasses);
  assertAIEndpoint(provider, baseUrl);
  const suppliedCredential = compact(input.apiKey, 8_000);
  const mayPreserve = existing?.providerId === provider && existing.baseUrl === baseUrl;
  const existingCredential = mayPreserve ? existing?.secretEncrypted || "" : "";
  if (definition.credentialRequired && authType !== "none" && !suppliedCredential && !existingCredential) {
    throw new Error(`Paste the ${definition.label} API key before saving this route.`);
  }
  const encrypted = suppliedCredential ? await encryptCredential(suppliedCredential) : existingCredential;
  const fingerprint = suppliedCredential
    ? await credentialFingerprint(suppliedCredential)
    : mayPreserve
      ? existing?.credentialFingerprint || ""
      : "";
  const timestamp = now();
  const idFinal = existing?.id || routeId();
  const values = {
    providerId: provider,
    mode,
    model,
    baseUrl,
    authType,
    secretEncrypted: encrypted,
    credentialFingerprint: fingerprint,
    status: "saved",
    enabled: input.enabled === false || input.enabled === "false" ? 0 : 1,
    taskClassesJson: JSON.stringify(taskClasses),
    costTier: clampTier(input.costTier),
    qualityTier: clampTier(input.qualityTier),
    lastError: "",
    connectedBy: input.actor,
    verifiedAt: null,
    updatedAt: timestamp,
  } as const;
  if (existing) {
    await db.update(aiRouterRoutes).set(values).where(eq(aiRouterRoutes.id, existing.id));
  } else {
    await db.insert(aiRouterRoutes).values({ id: idFinal, workspaceId: input.workspaceId, createdAt: timestamp, ...values });
  }
  return getAIRouterSummary(input.workspaceId);
}

async function resolvedRoute(row: typeof aiRouterRoutes.$inferSelect): Promise<ResolvedAIConnection> {
  const provider = providerId(row.providerId);
  return {
    providerId: provider,
    providerLabel: aiProviderMetadata(provider).label,
    mode: row.mode as ResolvedAIConnection["mode"],
    model: row.model,
    baseUrl: row.baseUrl,
    authType: row.authType as ResolvedAIConnection["authType"],
    apiKey: await decryptCredential(row.secretEncrypted),
  };
}

export async function testAIRouterRoute(workspaceId: string, id: string) {
  await ensureRuntimeSchema();
  const db = getDb();
  const row = await db.query.aiRouterRoutes.findFirst({
    where: and(eq(aiRouterRoutes.workspaceId, workspaceId), eq(aiRouterRoutes.id, id)),
  });
  if (!row) throw new Error("AI route not found.");
  const started = Date.now();
  const routeTasks = normalizeTaskClasses(parseJson<unknown[]>(row.taskClassesJson, []));
  const speechOnly = routeTasks.length === 1 && routeTasks[0] === "transcription";
  const testTask: AITaskClass = speechOnly ? "transcription" : "classification";
  try {
    let text: string;
    if (speechOnly) {
      // A speech route is tested with half a second of silence: any successful answer, even an empty transcript, connects it.
      text = await runPrimaryAITranscription(await resolvedRoute(row), silentWav(), { mimeType: "audio/wav", fileName: "route-test.wav" });
      text = `READY ${text}`;
    } else {
      text = await runPrimaryAIText(
        await resolvedRoute(row),
        "Return only the word READY.",
        "Growth OS AI router connection test.",
        32,
      );
    }
    if (!/ready/i.test(text)) throw new Error("The provider responded, but the route test did not return the expected marker.");
    await db.update(aiRouterRoutes).set({ status: "connected", lastError: "", verifiedAt: now(), updatedAt: now() }).where(eq(aiRouterRoutes.id, row.id));
    await db.insert(aiTaskRuns).values({
      id: runId(), workspaceId, businessId: "", taskClass: testTask, riskClass: "low",
      routeId: row.id, providerId: row.providerId, model: row.model, attempt: 1, status: "success",
      validatorState: "passed", latencyMs: Date.now() - started, costTier: row.costTier, qualityTier: row.qualityTier,
      responseHash: await sha256(text), error: "", escalationReason: "connection-test",
      independentVerificationRouteId: "", independentVerificationState: "not-requested", createdAt: now(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "AI route test failed.";
    await db.update(aiRouterRoutes).set({ status: "error", lastError: message, verifiedAt: null, updatedAt: now() }).where(eq(aiRouterRoutes.id, row.id));
    await db.insert(aiTaskRuns).values({
      id: runId(), workspaceId, businessId: "", taskClass: testTask, riskClass: "low",
      routeId: row.id, providerId: row.providerId, model: row.model, attempt: 1, status: "error",
      validatorState: "not-requested", latencyMs: Date.now() - started, costTier: row.costTier, qualityTier: row.qualityTier,
      responseHash: "", error: compact(message, 2_000), escalationReason: "connection-test",
      independentVerificationRouteId: "", independentVerificationState: "not-requested", createdAt: now(),
    });
    throw new Error(message);
  }
  return getAIRouterSummary(workspaceId);
}

export async function disconnectAIRouterRoute(workspaceId: string, id: string) {
  await ensureRuntimeSchema();
  const db = getDb();
  const row = await db.query.aiRouterRoutes.findFirst({ where: and(eq(aiRouterRoutes.workspaceId, workspaceId), eq(aiRouterRoutes.id, id)) });
  if (!row) throw new Error("AI route not found.");
  await db.update(aiRouterRoutes).set({
    status: "disconnected", enabled: 0, secretEncrypted: "", credentialFingerprint: "",
    verifiedAt: null, lastError: "", updatedAt: now(),
  }).where(eq(aiRouterRoutes.id, id));
  return getAIRouterSummary(workspaceId);
}

type Candidate = {
  row: typeof aiRouterRoutes.$inferSelect;
  connection: ResolvedAIConnection;
  health: RouteHealth;
  score: number;
};


async function candidatesFor(workspaceId: string, taskClass: AITaskClass, excludeRouteIds: string[] = []) {
  await ensureLegacyPrimaryRoute(workspaceId);
  const db = getDb();
  const [rows, recent] = await Promise.all([
    db.select().from(aiRouterRoutes).where(eq(aiRouterRoutes.workspaceId, workspaceId)),
    db.select().from(aiTaskRuns).where(eq(aiTaskRuns.workspaceId, workspaceId)).orderBy(desc(aiTaskRuns.createdAt)).limit(300),
  ]);
  const byRoute = new Map<string, Array<typeof aiTaskRuns.$inferSelect>>();
  for (const run of recent) {
    const bucket = byRoute.get(run.routeId) || [];
    if (bucket.length < 30) bucket.push(run);
    byRoute.set(run.routeId, bucket);
  }
  const candidates: Candidate[] = [];
  for (const row of rows) {
    if (!row.enabled || row.status !== "connected" || excludeRouteIds.includes(row.id)) continue;
    const tasks = normalizeTaskClasses(parseJson<unknown[]>(row.taskClassesJson, []));
    if (!tasks.includes(taskClass)) continue;
    const health = calculateAIRouteHealth(byRoute.get(row.id) || []);
    if (health.state === "unhealthy" && rows.length > 1) continue;
    candidates.push({ row, connection: await resolvedRoute(row), health, score: scoreAIRouteCandidate({ taskClass, costTier: row.costTier, qualityTier: row.qualityTier, health }) });
  }
  return candidates.sort((a, b) => b.score - a.score || a.row.id.localeCompare(b.row.id));
}

async function recordTaskRun(input: {
  workspaceId: string; businessId?: string; taskClass: AITaskClass; riskClass: "low" | "normal" | "high";
  candidate: Candidate; attempt: number; status: "success" | "error" | "rejected"; validatorState: string;
  latencyMs: number; responseText?: string; error?: string; escalationReason?: string;
  independentVerificationRouteId?: string; independentVerificationState?: string;
}) {
  await getDb().insert(aiTaskRuns).values({
    id: runId(), workspaceId: input.workspaceId, businessId: input.businessId || "", taskClass: input.taskClass,
    riskClass: input.riskClass, routeId: input.candidate.row.id, providerId: input.candidate.row.providerId,
    model: input.candidate.row.model, attempt: input.attempt, status: input.status,
    validatorState: input.validatorState, latencyMs: input.latencyMs, costTier: input.candidate.row.costTier,
    qualityTier: input.candidate.row.qualityTier, responseHash: input.responseText ? await sha256(input.responseText) : "",
    error: compact(input.error, 2_000), escalationReason: compact(input.escalationReason, 1_000),
    independentVerificationRouteId: input.independentVerificationRouteId || "",
    independentVerificationState: input.independentVerificationState || "not-requested", createdAt: now(),
  });
}

function parseVerifierVerdict(raw: string) {
  const normalized = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const start = normalized.indexOf("{");
  const end = normalized.lastIndexOf("}");
  if (start < 0 || end <= start) return { pass: false, reason: "Verifier did not return readable JSON." };
  try {
    const value = JSON.parse(normalized.slice(start, end + 1)) as Record<string, unknown>;
    return { pass: String(value.verdict || "").toLowerCase() === "pass", reason: compact(value.reason, 1_000) };
  } catch {
    return { pass: false, reason: "Verifier returned unreadable JSON." };
  }
}

export class AiRouteRequiredError extends Error {
  readonly code = "AI_ROUTE_REQUIRED";
  readonly taskClass: string;
  constructor(taskClass: string) {
    super(
      `No verified AI router route is enabled for ${taskClass}. Open AI Router and connect a capable route.`,
    );
    this.name = "AiRouteRequiredError";
    this.taskClass = taskClass;
  }
}

/** The route that would transcribe audio now, without its credential; null when none is connected. */
export async function aiRouteAvailable(workspaceId: string, taskClass: AITaskClass) {
  await ensureRuntimeSchema();
  const rows = await getDb().select().from(aiRouterRoutes).where(eq(aiRouterRoutes.workspaceId, workspaceId));
  const row = rows
    .filter((item) => item.enabled && item.status === "connected" && normalizeTaskClasses(parseJson<unknown[]>(item.taskClassesJson, [])).includes(taskClass))
    .sort((a, b) => b.qualityTier - a.qualityTier || a.id.localeCompare(b.id))[0];
  return row ? { routeId: row.id, providerId: row.providerId, providerLabel: aiProviderMetadata(providerId(row.providerId)).label, model: row.model } : null;
}

/** Speech to text through the router: the same route choice, health and run records as text tasks. */
export async function runAITranscription(input: {
  workspaceId: string;
  businessId?: string;
  audio: Uint8Array;
  mimeType: string;
  fileName: string;
  language?: string;
  prompt?: string;
  maxAttempts?: number;
}) {
  await ensureRuntimeSchema();
  const candidates = await candidatesFor(input.workspaceId, "transcription");
  if (!candidates.length) throw new AiRouteRequiredError("transcription");
  const maxAttempts = Math.max(1, Math.min(2, input.maxAttempts || 1));
  const attempted: Array<{ routeId: string; providerId: string; model: string; status: string; reason: string }> = [];
  let lastError = "";
  for (let index = 0; index < Math.min(maxAttempts, candidates.length); index += 1) {
    const candidate = candidates[index];
    const started = Date.now();
    try {
      const text = await runPrimaryAITranscription(candidate.connection, input.audio, { mimeType: input.mimeType, fileName: input.fileName, language: input.language, prompt: input.prompt });
      const latencyMs = Date.now() - started;
      await recordTaskRun({ workspaceId: input.workspaceId, businessId: input.businessId, taskClass: "transcription", riskClass: "normal", candidate, attempt: index + 1, status: "success", validatorState: "not-requested", latencyMs, responseText: text || " " });
      attempted.push({ routeId: candidate.row.id, providerId: candidate.row.providerId, model: candidate.row.model, status: "success", reason: "" });
      return { text, route: summaryFromRow(candidate.row, candidate.health), attempts: attempted, latencyMs, boundary: AI_TASK_ROUTER_BOUNDARY };
    } catch (error) {
      lastError = error instanceof Error ? error.message : "AI route failed.";
      await recordTaskRun({ workspaceId: input.workspaceId, businessId: input.businessId, taskClass: "transcription", riskClass: "normal", candidate, attempt: index + 1, status: "error", validatorState: "not-requested", latencyMs: Date.now() - started, error: lastError });
      attempted.push({ routeId: candidate.row.id, providerId: candidate.row.providerId, model: candidate.row.model, status: "error", reason: lastError });
    }
  }
  throw new Error(`AI router exhausted ${attempted.length} route attempt(s) for transcription. ${lastError}`.trim());
}

export async function runAITaskText(input: {
  workspaceId: string;
  businessId?: string;
  taskClass: AITaskClass;
  system: string;
  prompt: string;
  maxTokens?: number;
  riskClass?: "low" | "normal" | "high";
  maxAttempts?: number;
  validateText?: (text: string) => void | Promise<void>;
  requireIndependentVerification?: boolean;
  verificationRubric?: string;
  jsonOutput?: boolean;
  temperature?: number;
}) {
  await ensureRuntimeSchema();
  const riskClass = input.riskClass || "normal";
  const candidates = await candidatesFor(input.workspaceId, input.taskClass);
  if (!candidates.length) {
    // Typed shape (BLOCKER 3): every hard-fail AI route maps this to a shared
    // AI_ROUTE_REQUIRED payload so the UI can surface the /ai-router affordance.
    throw new AiRouteRequiredError(input.taskClass);
  }
  const maxAttempts = Math.max(1, Math.min(3, input.maxAttempts || 3));
  const attempted: Array<{ routeId: string; providerId: string; model: string; status: string; reason: string }> = [];
  let lastError = "";
  for (let index = 0; index < Math.min(maxAttempts, candidates.length); index += 1) {
    const candidate = candidates[index];
    const started = Date.now();
    let text = "";
    try {
      text = await runPrimaryAIText(candidate.connection, input.system, input.prompt, input.maxTokens || 8_000, { jsonOutput: input.jsonOutput, temperature: input.temperature });
      if (!text.trim()) throw new Error("The AI route returned an empty response.");
      if (input.validateText) await input.validateText(text);
      let verificationRouteId = "";
      let verificationState = "not-requested";
      if (input.requireIndependentVerification) {
        const verifier = (await candidatesFor(input.workspaceId, "verification", [candidate.row.id]))
          .find((item) => item.row.providerId !== candidate.row.providerId);
        if (!verifier) throw new Error("Independent verification was required, but no healthy route from a different provider is available.");
        verificationRouteId = verifier.row.id;
        const verifyStarted = Date.now();
        try {
          const verificationText = await runPrimaryAIText(
            verifier.connection,
            "You are an independent verification model. Evaluate only the supplied output against the supplied rubric. Return JSON only: {\"verdict\":\"pass|fail\",\"reason\":\"short reason\"}. Do not rewrite the output.",
            `RUBRIC:\n${input.verificationRubric || "Check internal consistency and compliance with the stated task without inventing facts."}\n\nCANDIDATE OUTPUT:\n${text}`,
            1_500,
            { jsonOutput: true, temperature: 0 },
          );
          const verdict = parseVerifierVerdict(verificationText);
          verificationState = verdict.pass ? "passed" : "failed";
          await recordTaskRun({ workspaceId: input.workspaceId, businessId: input.businessId, taskClass: "verification", riskClass: "high", candidate: verifier, attempt: 1, status: verdict.pass ? "success" : "rejected", validatorState: verdict.pass ? "passed" : "failed", latencyMs: Date.now() - verifyStarted, responseText: verificationText, error: verdict.pass ? "" : verdict.reason, escalationReason: `independent-verification:${candidate.row.id}` });
          if (!verdict.pass) throw new Error(`Independent verifier rejected this route output: ${verdict.reason || "verification failed"}`);
        } catch (error) {
          verificationState = "failed";
          throw error;
        }
      }
      const latencyMs = Date.now() - started;
      await recordTaskRun({ workspaceId: input.workspaceId, businessId: input.businessId, taskClass: input.taskClass, riskClass, candidate, attempt: index + 1, status: "success", validatorState: input.validateText ? "passed" : "not-requested", latencyMs, responseText: text, escalationReason: index ? "previous-route-failed-or-rejected" : "", independentVerificationRouteId: verificationRouteId, independentVerificationState: verificationState });
      attempted.push({ routeId: candidate.row.id, providerId: candidate.row.providerId, model: candidate.row.model, status: "success", reason: "" });
      return {
        text,
        route: summaryFromRow(candidate.row, candidate.health),
        attempts: attempted,
        latencyMs,
        independentVerification: { required: Boolean(input.requireIndependentVerification), routeId: verificationRouteId, state: verificationState },
        boundary: AI_TASK_ROUTER_BOUNDARY,
      };
    } catch (error) {
      lastError = error instanceof Error ? error.message : "AI route failed.";
      const rejected = /returned|incomplete|unreadable|unsupported|invalid|evidence|verifier rejected/i.test(lastError) && Boolean(input.validateText || input.requireIndependentVerification);
      await recordTaskRun({ workspaceId: input.workspaceId, businessId: input.businessId, taskClass: input.taskClass, riskClass, candidate, attempt: index + 1, status: rejected ? "rejected" : "error", validatorState: rejected ? "failed" : "not-requested", latencyMs: Date.now() - started, responseText: text, error: lastError, escalationReason: index + 1 < Math.min(maxAttempts, candidates.length) ? "escalate-next-route" : "no-more-routes" });
      attempted.push({ routeId: candidate.row.id, providerId: candidate.row.providerId, model: candidate.row.model, status: rejected ? "rejected" : "error", reason: lastError });
    }
  }
  throw new Error(`AI router exhausted ${attempted.length} route attempt(s) for ${input.taskClass}. ${lastError}`.trim());
}
