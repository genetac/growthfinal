import type {
  CommercialCopyExecutor,
  CommercialRewriteRequest,
  CommercialRewriteResponse,
} from "../generators/shared.ts";

export const APPLICATION_COMMERCIAL_COPY_EXECUTOR_CORE_VERSION = "csi13.5-application-copy-executor-core-v1" as const;

export type ApplicationAITaskResult = {
  text: string;
  route?: { id?: string; providerId?: string; model?: string };
  attempts?: Array<{ routeId?: string; providerId?: string; model?: string; status?: string; reason?: string }>;
};

export type ApplicationAITaskRunner = (input: {
  workspaceId: string;
  businessId?: string;
  taskClass: "copywriting";
  system: string;
  prompt: string;
  maxTokens: number;
  riskClass: "normal";
  maxAttempts: number;
  jsonOutput: true;
  temperature: number;
  validateText: (text: string) => void;
}) => Promise<ApplicationAITaskResult>;

function parseJsonObject(raw: string): Record<string, unknown> {
  const normalized = String(raw || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const start = normalized.indexOf("{");
  const end = normalized.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI commercial rewrite did not return a JSON object.");
  try {
    const value = JSON.parse(normalized.slice(start, end + 1));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch {
    throw new Error("AI commercial rewrite returned unreadable JSON.");
  }
}

function normalizeSegments(value: unknown, expectedIds: readonly string[]): CommercialRewriteResponse {
  if (!Array.isArray(value)) throw new Error("AI commercial rewrite JSON must contain a segments array.");
  const expected = new Set(expectedIds);
  const seen = new Set<string>();
  const segments = value.map((row) => {
    if (!row || typeof row !== "object") throw new Error("AI commercial rewrite returned an invalid segment object.");
    const source = row as Record<string, unknown>;
    const id = String(source.id || "").trim();
    const text = String(source.text || "").normalize("NFC").trim();
    if (!expected.has(id)) throw new Error(`AI commercial rewrite returned unknown segment ${id || "(empty)"}.`);
    if (seen.has(id)) throw new Error(`AI commercial rewrite duplicated segment ${id}.`);
    if (!text) throw new Error(`AI commercial rewrite returned empty text for segment ${id}.`);
    seen.add(id);
    return { id, text };
  });
  for (const id of expectedIds) if (!seen.has(id)) throw new Error(`AI commercial rewrite omitted segment ${id}.`);
  return { segments };
}

export function validateApplicationCommercialRewriteJson(raw: string, expectedIds: readonly string[]): CommercialRewriteResponse {
  const parsed = parseJsonObject(raw);
  return normalizeSegments(parsed.segments, expectedIds);
}

export function createApplicationCommercialCopyExecutorCore(input: {
  workspaceId: string;
  businessId?: string;
  runTask: ApplicationAITaskRunner;
}): CommercialCopyExecutor {
  if (!input.workspaceId) throw new TypeError("Application commercial copy executor requires workspaceId.");
  if (typeof input.runTask !== "function") throw new TypeError("Application commercial copy executor requires runTask.");

  return {
    async rewrite(request: CommercialRewriteRequest): Promise<CommercialRewriteResponse> {
      const expectedIds = request.segments.map((segment) => segment.id);
      const system = [
        "You are Growth OS's controlled commercial copy rewriter.",
        "Return JSON only with this exact top-level shape: {\"segments\":[{\"id\":\"segment_id\",\"text\":\"rewritten text\"}]}",
        "Never add or remove segment ids.",
        "Locked segments must be copied byte-for-byte except harmless surrounding whitespace is forbidden too: return the supplied text exactly.",
        "Never invent factual claims, metrics, rankings, prices, URLs, contacts, guarantees or business facts.",
        "Preserve every CSI protected token exactly.",
        "Rewrite only unlocked segments for clarity, specificity and the supplied voice.",
      ].join(" ");
      const prompt = JSON.stringify({
        artifactType: request.artifactType,
        language: request.language,
        audience: request.audience,
        goal: request.goal,
        voiceProfile: request.voiceProfile,
        rules: request.rules,
        segments: request.segments,
      }, null, 2);
      const result = await input.runTask({
        workspaceId: input.workspaceId,
        businessId: input.businessId,
        taskClass: "copywriting",
        system,
        prompt: `Rewrite the supplied commercial segments. Return JSON only.\n\n${prompt}`,
        maxTokens: 4_000,
        riskClass: "normal",
        maxAttempts: 3,
        jsonOutput: true,
        temperature: 0.2,
        validateText: (text) => { validateApplicationCommercialRewriteJson(text, expectedIds); },
      });
      return validateApplicationCommercialRewriteJson(result.text, expectedIds);
    },
  };
}
