import type { InternalAIJobRecipeId } from "./types";

export type OutputFieldType = "array" | "object" | "string" | "true";

const schemas: Record<InternalAIJobRecipeId, Record<string, OutputFieldType>> = {
  competitor_analysis: { competitors: "array", observedStrengths: "array", observedGaps: "array", differentiationOpportunities: "array", missingEvidence: "array" },
  keyword_intent_cluster: { clusters: "array", intentMap: "object", destinationMap: "object", cannibalizationRisks: "array", unmeasuredMetrics: "array", missingEvidence: "array" },
  content_gap: { gaps: "array", priorityQuestions: "array", proofNeeded: "array", recommendedDestinations: "array", missingEvidence: "array" },
  page_blueprint: { pagePurpose: "string", sections: "array", proofRequirements: "array", internalLinks: "array", schemaCandidates: "array", conversionActions: "array", missingEvidence: "array" },
  article_brief: { audienceNeed: "string", angle: "string", outline: "array", factsAllowed: "array", proofNeeded: "array", internalLinks: "array", cta: "string", missingEvidence: "array" },
  content_creation: { title: "string", body: "string", metaTitle: "string", metaDescription: "string", internalLinkSuggestions: "array", factRefsUsed: "array", missingEvidence: "array" },
  backlink_qualification: { relevance: "string", legitimacySignals: "array", risks: "array", businessFit: "string", recommendedAngle: "string", qualification: "string", missingEvidence: "array" },
  gbp_content: { postText: "string", cta: "string", factRefsUsed: "array", missingEvidence: "array" },
  technical_qa: { confirmedIssues: "array", nonIssues: "array", severity: "object", evidenceRefs: "array", recommendedChecks: "array", missingEvidence: "array" },
  outcome_review: { businessOutcomeChanges: "array", leadingSignalChanges: "array", confidence: "string", possibleExplanations: "array", nextEvidence: "array", noCausalityClaims: "true" },
};

export function internalAIJobOutputSchema(recipeId: InternalAIJobRecipeId) {
  const schema = schemas[recipeId];
  if (!schema) throw new Error(`Unknown internal AI job output schema: ${recipeId}.`);
  return { ...schema };
}

export const INTERNAL_AI_METRIC_OUTPUT_RULE =
  'For searchVolume, keywordDifficulty, rankingPosition, averagePosition, rank, trafficEstimate, revenueEstimate, profitEstimate, grossProfitEstimate, backlinkCount and referringDomains: use null or "unavailable" unless a supplied evidence claim has a structured measurement. When supported, use {value, unit, businessId, scope, evidenceClaimId} under the metric key, copying the measurement exactly. Scope must include the measured query/target, market and date/window as applicable. Payload numbers and prose summaries are not measurement support. Use empty arrays/objects for missing collections and explain missing evidence; required top-level fields cannot be null.';
