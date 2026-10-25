import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { activityEvents } from "@/db/schema";
import { resolvePrimaryAIConnection, runPrimaryAIText } from "./ai-provider-connections";
import { ZERO_BUDGET_AI_ACTIVITY, ZERO_BUDGET_GROWTH_VERSION, ZERO_BUDGET_BOUNDARY } from "./zero-budget-growth";
import { listAnalysisArtifacts, persistAnalysisArtifact } from "./versioned-analysis-artifacts";
import type { Business, ZeroBudgetAIEnrichment, ZeroBudgetGrowthPlan } from "./types";

type EvidenceInput = {
  claimId: string;
  field: string;
  value: string;
  provider: string;
  sourceUrl: string;
  observedAt: string;
  confidence?: number;
};

const clean = (value: unknown, limit = 500) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);
const lower = (value: unknown) => clean(value).toLowerCase();
const slug = (value: string) => lower(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "item";

function parseJsonObject(raw: string) {
  const trimmed = raw.trim();
  const body = trimmed.startsWith("```") ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "") : trimmed;
  const parsed = JSON.parse(body);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("AI returned a non-object payload.");
  return parsed as Record<string, unknown>;
}

function stringArray(value: unknown, max = 12) {
  return Array.isArray(value) ? value.map((item) => clean(item, 300)).filter(Boolean).slice(0, max) : [];
}

function validateAIEnrichment(input: Record<string, unknown>, provider: { id: string; label: string; model: string }): ZeroBudgetAIEnrichment {
  const keywordSuggestions = Array.isArray(input.keywordSuggestions) ? input.keywordSuggestions.map((row, index) => {
    const item = row && typeof row === "object" ? row as Record<string, unknown> : {};
    return {
      id: `zb_ai_kw_${index}_${slug(clean(item.keyword, 100))}`,
      keyword: clean(item.keyword, 160).normalize('NFC').toLowerCase(),
      intent: clean(item.intent, 120),
      destination: clean(item.destination, 220),
      why: clean(item.why, 500),
      evidenceBasis: stringArray(item.evidenceBasis, 6),
      evidenceState: "calculated" as const,
      metricBoundary: "AI-derived hypothesis; search volume, rank, difficulty and traffic remain unmeasured.",
    };
  }).filter((row) => row.keyword && row.why).slice(0, 20) : [];
  const authorityAngles = Array.isArray(input.authorityAngles) ? input.authorityAngles.map((row, index) => {
    const item = row && typeof row === "object" ? row as Record<string, unknown> : {};
    return {
      id: `zb_ai_auth_${index}_${slug(clean(item.label, 100))}`,
      label: clean(item.label, 160),
      searchQuery: clean(item.searchQuery, 220),
      why: clean(item.why, 500),
      targetAsset: clean(item.targetAsset, 240),
      evidenceBasis: stringArray(item.evidenceBasis, 6),
      status: "research-path-only" as const,
    };
  }).filter((row) => row.label && row.searchQuery).slice(0, 12) : [];
  const strategicPriorities = Array.isArray(input.strategicPriorities) ? input.strategicPriorities.map((row, index) => {
    const item = row && typeof row === "object" ? row as Record<string, unknown> : {};
    return { id: `zb_ai_priority_${index}`, actionAuthority: "proposal" as const, title: clean(item.title, 180), why: clean(item.why, 600), firstAction: clean(item.firstAction, 500) };
  }).filter((row) => row.title && row.why).slice(0, 10) : [];
  return {
    status: "succeeded",
    providerId: provider.id,
    providerLabel: provider.label,
    model: provider.model,
    generatedAt: new Date().toISOString(),
    keywordSuggestions,
    authorityAngles,
    strategicPriorities,
    missingEvidence: stringArray(input.missingEvidence, 15),
    boundary: "AI enrichment may expand/classify hypotheses from supplied evidence. It cannot create measured SEO metrics, observed publishers, earned backlinks, first-party analytics or factual business claims that were absent from the packet.",
  };
}

export async function loadLatestZeroBudgetAI(workspaceId: string, businessId: string, currentEvidenceHash?: string, currentCompilerRunId?: string): Promise<ZeroBudgetAIEnrichment | null> {
  if (currentEvidenceHash) {
    const artifacts = await listAnalysisArtifacts({ workspaceId, businessId, currentEvidenceHash, currentCompilerRunId, limit: 30 });
    const current = artifacts.find((row) => row.artifactType === "zero-budget-ai" && row.freshness === "current" && row.runStatus === "completed");
    const enrichment = current?.output?.enrichment as ZeroBudgetAIEnrichment | undefined;
    return enrichment?.status === "succeeded" ? enrichment : null;
  }
  // Compatibility fallback only for pre-Step-4 callers that do not supply a canonical evidence hash.
  // Canonical callers never reuse unbound historical AI against a newer evidence revision.
  const row = await getDb().query.activityEvents.findFirst({
    where: and(eq(activityEvents.workspaceId, workspaceId), eq(activityEvents.businessId, businessId), eq(activityEvents.action, ZERO_BUDGET_AI_ACTIVITY)),
    orderBy: [desc(activityEvents.createdAt)],
  });
  if (!row?.detail) return null;
  try {
    const parsed = JSON.parse(row.detail) as { enrichment?: ZeroBudgetAIEnrichment };
    return parsed.enrichment?.status === "succeeded" ? parsed.enrichment : null;
  } catch { return null; }
}

export async function runZeroBudgetAIEnrichment(input: { workspaceId: string; business: Business; plan: ZeroBudgetGrowthPlan; evidence: EvidenceInput[]; actor: string; evidenceHash: string; compilerRunId?: string; nextBestActionId?: string }) {
  const connection = await resolvePrimaryAIConnection(input.workspaceId, true);
  if (!connection) throw new Error("Connect and verify one primary AI provider first. DeepSeek is sufficient for Zero-Budget Mode.");
  const evidencePacket = input.evidence.slice(0, 40).map((row) => ({ claimId: row.claimId, field: row.field, value: clean(row.value, 900), provider: row.provider, sourceUrl: row.sourceUrl })).filter((row) => row.value);
  const system = [
    "You are Growth OS Zero-Budget Growth Intelligence.",
    "Use ONLY the supplied business facts, evidence, deterministic keyword hypotheses and authority research paths.",
    "Return one JSON object only with keys keywordSuggestions, authorityAngles, strategicPriorities, missingEvidence.",
    "Never invent search volume, keyword difficulty, ranking position, traffic, backlinks, referring domains, domain authority, revenue, review counts, competitor metrics, source URLs, publisher names or factual business services that are absent from the supplied data.",
    "A suggested keyword is a hypothesis, not measured demand. An authority result must be a SEARCH QUERY/ANGLE, not a claim that a publisher or backlink exists.",
    "Prefer commercially meaningful customer intent, clear destination ownership, local relevance and realistic manual research steps.",
  ].join(" ");
  const prompt = JSON.stringify({
    business: { name: input.business.name, category: input.business.category, city: input.business.city, country: input.business.country, website: input.business.website, primaryGoal: input.business.primaryGoal },
    evidence: evidencePacket,
    deterministicKeywords: input.plan.keywords.slice(0, 20).map((row) => ({ keyword: row.keyword, intent: row.intent, source: row.source, score: row.opportunityScore, destination: row.destination })),
    authorityResearchPaths: input.plan.authorityResearch.map((row) => ({ label: row.label, searchQuery: row.searchQuery, why: row.why, targetAsset: row.targetAsset })),
    requiredShape: {
      keywordSuggestions: [{ keyword: "string", intent: "string", destination: "string", why: "string", evidenceBasis: ["claimId or supplied fact"] }],
      authorityAngles: [{ label: "string", searchQuery: "string", why: "string", targetAsset: "string", evidenceBasis: ["claimId or supplied fact"] }],
      strategicPriorities: [{ title: "string", why: "string", firstAction: "string" }],
      missingEvidence: ["string"],
    },
  });
  const raw = await runPrimaryAIText(connection, system, prompt, 5_000);
  const enrichment = validateAIEnrichment(parseJsonObject(raw), { id: connection.providerId, label: connection.providerLabel, model: connection.model });
  await persistAnalysisArtifact({
    workspaceId: input.workspaceId,
    businessId: input.business.id,
    artifactType: "zero-budget-ai",
    evidenceHash: input.evidenceHash,
    compilerRunId: input.compilerRunId || "",
    nextBestActionId: input.nextBestActionId || "",
    providerId: connection.providerId,
    model: connection.model,
    sourceRef: "mobile/zero-budget-ai",
    input: {
      deterministicPlanVersion: input.plan.modeVersion,
      evidenceClaimIds: evidencePacket.map((row) => row.claimId),
      keywordHypothesisIds: input.plan.keywords.slice(0, 20).map((row) => row.id),
      authorityResearchIds: input.plan.authorityResearch.map((row) => row.id),
    },
    output: { enrichment },
    validation: {
      evidenceBound: true,
      syntheticMetricsForbidden: true,
      executionAuthority: "none",
      canonicalEvidenceMutation: "forbidden",
    },
    createdBy: input.actor,
    replaceExisting: true,
  });
  await getDb().insert(activityEvents).values({
    id: `zb_ai_evt_${crypto.randomUUID()}`,
    workspaceId: input.workspaceId,
    businessId: input.business.id,
    actor: input.actor,
    action: ZERO_BUDGET_AI_ACTIVITY,
    detail: JSON.stringify({ version: ZERO_BUDGET_GROWTH_VERSION, enrichment, boundary: ZERO_BUDGET_BOUNDARY }),
  });
  return enrichment;
}
