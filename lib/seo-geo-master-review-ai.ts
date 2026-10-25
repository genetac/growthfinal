import { resolvePrimaryAIConnection, runPrimaryAIText } from "./ai-provider-connections";
import { listAnalysisArtifacts, persistAnalysisArtifact } from "./versioned-analysis-artifacts";
import type { Business, SeoGeoMasterPlan, SeoGeoMasterReview } from "./types";

export const SEO_GEO_MASTER_REVIEW_VERSION = "SEO-GEO-AI-v1" as const;
export const SEO_GEO_MASTER_REVIEW_BOUNDARY =
  "The DeepSeek/AI Master Review is a versioned analysis artifact bound to the current canonical evidence hash and Strategy Compiler run. It may challenge, prioritize and explain the deterministic SEO/GEO plan, but it cannot create evidence, invent search metrics/rankings/backlinks/competitor facts, guarantee visibility, or turn a proposal into an executable GrowthAction.";

const clean = (value: unknown, limit = 700) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);

function parseJsonObject(raw: string) {
  const trimmed = raw.trim();
  const body = trimmed.startsWith("```") ? trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "") : trimmed;
  const parsed = JSON.parse(body);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("AI returned a non-object master review.");
  return parsed as Record<string, unknown>;
}

function stringArray(value: unknown, max = 10) {
  return Array.isArray(value) ? value.map((item) => clean(item, 650)).filter(Boolean).slice(0, max) : [];
}

function validateReview(input: Record<string, unknown>, provider: { id: string; label: string; model: string }, evidenceHash: string, compilerRunId: string): SeoGeoMasterReview {
  const review: SeoGeoMasterReview = {
    schemaVersion: 1,
    reviewVersion: SEO_GEO_MASTER_REVIEW_VERSION,
    status: "succeeded",
    generatedAt: new Date().toISOString(),
    evidenceHash,
    compilerRunId,
    providerId: provider.id,
    providerLabel: provider.label,
    model: provider.model,
    executiveDiagnosis: clean(input.executiveDiagnosis, 1_800),
    seoPriorities: stringArray(input.seoPriorities, 10),
    geoPriorities: stringArray(input.geoPriorities, 10),
    architectureChallenges: stringArray(input.architectureChallenges, 10),
    contentPriorities: stringArray(input.contentPriorities, 12),
    technicalRisks: stringArray(input.technicalRisks, 10),
    authorityPriorities: stringArray(input.authorityPriorities, 10),
    measurementPriorities: stringArray(input.measurementPriorities, 10),
    missingEvidence: stringArray(input.missingEvidence, 15),
    boundary: SEO_GEO_MASTER_REVIEW_BOUNDARY,
  };
  if (!review.executiveDiagnosis) throw new Error("AI master review did not return an executiveDiagnosis.");
  return review;
}

export async function loadCurrentSeoGeoMasterReview(input: { workspaceId: string; businessId: string; evidenceHash: string; compilerRunId: string }): Promise<SeoGeoMasterReview | null> {
  const artifacts = await listAnalysisArtifacts({ workspaceId: input.workspaceId, businessId: input.businessId, currentEvidenceHash: input.evidenceHash, currentCompilerRunId: input.compilerRunId, limit: 30 });
  const row = artifacts.find((artifact) => artifact.artifactType === "final-ai-review" && artifact.freshness === "current" && artifact.runStatus === "completed");
  const review = row?.output?.review as SeoGeoMasterReview | undefined;
  return review?.status === "succeeded" ? review : null;
}

export async function runSeoGeoMasterReview(input: {
  workspaceId: string;
  business: Business;
  masterPlan: SeoGeoMasterPlan;
  canonicalEvidence: Array<{ claimId: string; field: string; value: string; provider: string; sourceUrl: string; observedAt: string; confidence?: number }>;
  actor: string;
}) {
  if (!input.masterPlan.evidenceHash) throw new Error("Canonical evidence hash is required before AI master review.");
  const connection = await resolvePrimaryAIConnection(input.workspaceId, true);
  if (!connection) throw new Error("Connect and verify one primary AI provider first. DeepSeek is sufficient for the Master Review.");
  const evidencePacket = input.canonicalEvidence.slice(0, 70).map((row) => ({ claimId: row.claimId, field: row.field, value: clean(row.value, 800), provider: row.provider, sourceUrl: row.sourceUrl })).filter((row) => row.value);
  const system = [
    "You are the Growth OS evidence-bound SEO/GEO Master Review analyst.",
    "Challenge and improve the supplied deterministic plan using ONLY the supplied canonical evidence and plan content.",
    "SEO/GEO recommendations must prioritize crawl/indexability/mobile foundations, useful intent-owned destinations, entity/local clarity, unique first-hand or business-specific content, legitimate authority and measurable business outcomes.",
    "GEO is not a separate keyword-stuffing layer. Treat clear visible facts, machine-readable structure, strong entity consistency, useful answer coverage and legitimate source authority as supporting both traditional and generative search experiences.",
    "Never invent search volume, keyword difficulty, current ranking, traffic, conversion rate, revenue, backlinks, domain authority, review counts, competitor performance, source URLs, client services or facts that are not present.",
    "Never guarantee #1 rankings, Maps placement, AI citations, traffic, leads or revenue.",
    "Do not recommend scaled low-value AI content, hidden content, link schemes, self-serving review markup or FAQPage markup as a default local-business rich-result tactic.",
    "Every recommendation is analysis/proposal only. The Strategy Compiler remains the decision layer and canonical GrowthAction remains the only implementation authority.",
    "Return one JSON object only with keys executiveDiagnosis, seoPriorities, geoPriorities, architectureChallenges, contentPriorities, technicalRisks, authorityPriorities, measurementPriorities, missingEvidence.",
  ].join(" ");
  const prompt = JSON.stringify({
    business: { name: input.business.name, category: input.business.category, city: input.business.city, country: input.business.country, website: input.business.website, primaryGoal: input.business.primaryGoal },
    canonicalEvidenceHash: input.masterPlan.evidenceHash,
    strategyCompilerRunId: input.masterPlan.compilerRunId,
    nextBestActionId: input.masterPlan.nextBestActionId,
    canonicalEvidence: evidencePacket,
    deterministicPlan: {
      objective: input.masterPlan.objective,
      priorityLanes: input.masterPlan.priorityLanes,
      websiteArchitecture: input.masterPlan.websiteArchitecture.slice(0, 18),
      articlePlan: input.masterPlan.articlePlan.slice(0, 16),
      technicalPlan: input.masterPlan.technicalPlan.slice(0, 12),
      localGeoPlan: input.masterPlan.localGeoPlan.slice(0, 10),
      authorityPlan: input.masterPlan.authorityPlan.slice(0, 16),
      measurementPlan: input.masterPlan.measurementPlan,
      nextSequence: input.masterPlan.nextSequence,
      missingEvidence: input.masterPlan.missingEvidence,
    },
    outputRules: {
      executiveDiagnosis: "concise evidence-bound diagnosis",
      seoPriorities: ["specific recommendation and why"],
      geoPriorities: ["specific recommendation and why"],
      architectureChallenges: ["what to change/verify in the destination architecture"],
      contentPriorities: ["topic/asset priority and purpose; no fake volume"],
      technicalRisks: ["risk/fix/verification direction"],
      authorityPriorities: ["legitimate research/qualification direction; never claim a backlink exists"],
      measurementPriorities: ["what to connect/measure next and why"],
      missingEvidence: ["evidence needed before stronger conclusion"],
    },
  });
  const raw = await runPrimaryAIText(connection, system, prompt, 7_000);
  const review = validateReview(parseJsonObject(raw), { id: connection.providerId, label: connection.providerLabel, model: connection.model }, input.masterPlan.evidenceHash, input.masterPlan.compilerRunId);
  await persistAnalysisArtifact({
    workspaceId: input.workspaceId,
    businessId: input.business.id,
    artifactType: "final-ai-review",
    evidenceHash: input.masterPlan.evidenceHash,
    compilerRunId: input.masterPlan.compilerRunId,
    nextBestActionId: input.masterPlan.nextBestActionId,
    providerId: connection.providerId,
    model: connection.model,
    sourceRef: "mobile/seo-geo-master-review",
    input: { masterPlanVersion: input.masterPlan.planVersion, evidenceClaimIds: evidencePacket.map((row) => row.claimId) },
    output: { review },
    validation: { evidenceBound: true, syntheticMetricsForbidden: true, rankingGuaranteeForbidden: true, executionAuthority: "none" },
    boundary: SEO_GEO_MASTER_REVIEW_BOUNDARY,
    createdBy: input.actor,
    replaceExisting: true,
  });
  return review;
}
