import type { InternalAIJobDraftRequest, InternalAIJobRecipe } from "./types";
import { internalAIJobOutputSchema } from "./internal-ai-job-output-contract.ts";

const stable = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, child]) => [key, stable(child)]));
  }
  return value;
};

export function stableJson(value: unknown) {
  return JSON.stringify(stable(value));
}

export async function sha256Json(value: unknown) {
  const bytes = new TextEncoder().encode(stableJson(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function parseInternalAIJobStructuredOutput(raw: string): Record<string, unknown> {
  const normalized = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "");
  const start = normalized.indexOf("{");
  const end = normalized.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("Internal AI job returned no readable JSON object.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(normalized.slice(start, end + 1));
  } catch {
    throw new Error("Internal AI job returned unreadable JSON.");
  }
  if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") {
    throw new Error("Internal AI job must return one JSON object.");
  }
  return parsed as Record<string, unknown>;
}

function normalizeRefs(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || !item.trim())) {
    throw new Error("Evidence and fact references must be arrays of non-empty strings.");
  }
  return [...new Set(value)];
}

function assertRefsAllowed(label: string, refs: string[], allowed: Set<string>) {
  const invalid = refs.filter((ref) => !allowed.has(ref));
  if (invalid.length) throw new Error(`${label} contains reference(s) not supplied to the job: ${invalid.join(", ")}.`);
}

const SYNTHETIC_PRONE_KEYS = new Set([
  "searchvolume", "keyworddifficulty", "rankingposition", "averageposition", "rank",
  "trafficestimate", "revenueestimate", "profitestimate", "grossprofitestimate",
  "backlinkcount", "referringdomains",
]);

const metricName = (value: string) => value.replace(/[^a-z0-9]/gi, "").toLowerCase();
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));

function walkSyntheticMetricValues(value: unknown, path: string[], found: Array<{ key: string; metric: string; value: unknown }>) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => walkSyntheticMetricValues(item, [...path, String(index)], found));
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    const normalized = metricName(key);
    if (SYNTHETIC_PRONE_KEYS.has(normalized)) {
      // Only explicit unavailable markers bypass measurement matching. Numeric
      // strings, arrays and arbitrary object wrappers must not bypass the guard.
      if (child !== null && child !== "unavailable") {
        found.push({ key: [...path, key].join("."), metric: normalized, value: child });
      }
    }
    walkSyntheticMetricValues(child, [...path, key], found);
  }
}

function assertSyntheticMetricSafety(request: InternalAIJobDraftRequest, output: Record<string, unknown>) {
  const candidates: Array<{ key: string; metric: string; value: unknown }> = [];
  walkSyntheticMetricValues(output, [], candidates);
  if (!candidates.length) return;
  const unsupported = candidates.filter(({ metric, value }) => {
    if (!isRecord(value) || typeof value.value !== "number" || !Number.isFinite(value.value)
      || typeof value.unit !== "string" || !value.unit.trim()
      || value.businessId !== request.businessId || !isRecord(value.scope)
      || !Object.keys(value.scope).length
      || Object.values(value.scope).some((item) => typeof item !== "string" || !item.trim())
      || Object.keys(value).some((key) => !["value", "unit", "businessId", "scope", "evidenceClaimId"].includes(key))) return true;
    const claims = request.context.evidenceClaims.filter((claim) => claim.claimId === value.evidenceClaimId);
    if (claims.length !== 1) return true;
    const measurement = claims[0].measurement;
    return !measurement || typeof measurement.metric !== "string"
      || metricName(measurement.metric) !== metric
      || measurement.value !== value.value || measurement.unit !== value.unit
      || measurement.businessId !== request.businessId
      || stableJson(measurement.scope) !== stableJson(value.scope);
  });
  if (unsupported.length) {
    throw new Error(`Internal AI job produced unsupported measured metric value(s): ${unsupported.map((item) => item.key).join(", ")}. Supply an exact structured measurement reference or mark the metric unavailable.`);
  }
}

export function validateInternalAIJobStructuredOutput(input: {
  recipe: InternalAIJobRecipe;
  request: InternalAIJobDraftRequest;
  output: Record<string, unknown>;
}) {
  if (!isRecord(input.output)) throw new Error("Internal AI job output must be one JSON object.");
  const missing = input.recipe.requiredOutputFields.filter((field) => !Object.prototype.hasOwnProperty.call(input.output, field) || input.output[field] === undefined);
  if (missing.length) throw new Error(`${input.recipe.id} output is missing required field(s): ${missing.join(", ")}.`);

  const schema = internalAIJobOutputSchema(input.recipe.id);
  for (const [field, type] of Object.entries(schema)) {
    const value = input.output[field];
    const valid = type === "array" ? Array.isArray(value)
      : type === "object" ? isRecord(value)
      : type === "true" ? value === true
      : typeof value === "string" && Boolean(value.trim());
    if (!valid) throw new Error(`${input.recipe.id} output field ${field} must be ${type}; null or an incorrect type is not allowed.`);
  }

  const approvedFactRefs = new Set(input.request.context.approvedFacts.map((fact) => fact.factRef));
  const evidenceRefs = new Set(input.request.context.evidenceClaims.flatMap((claim) => [claim.claimId, claim.sourceRef]));

  let factReferenceState: "passed" | "not-applicable" = "not-applicable";
  if (Object.prototype.hasOwnProperty.call(input.output, "factRefsUsed")) {
    factReferenceState = "passed";
    assertRefsAllowed("factRefsUsed", normalizeRefs(input.output.factRefsUsed), approvedFactRefs);
  }

  let evidenceReferenceState: "passed" | "not-applicable" = "not-applicable";
  if (Object.prototype.hasOwnProperty.call(input.output, "evidenceRefs")) {
    evidenceReferenceState = "passed";
    assertRefsAllowed("evidenceRefs", normalizeRefs(input.output.evidenceRefs), evidenceRefs);
  }

  assertSyntheticMetricSafety(input.request, input.output);

  return {
    state: "passed" as const,
    requiredFields: [...input.recipe.requiredOutputFields],
    factReferenceState,
    evidenceReferenceState,
    syntheticMetricGuard: "passed" as const,
  };
}
