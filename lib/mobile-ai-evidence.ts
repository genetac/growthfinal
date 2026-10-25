import type { evidenceClaims } from "@/db/schema";
import type { Business, GrowthProgramBundle, InternalAIJobApprovedFact, InternalAIJobDraftReceipt, InternalAIJobEvidenceClaim, InternalAIJobRecipeId, MobileOperatorAIJobCard, ProgramCommitment } from "./types";
import { eligibleInternalAIJobsForCommitment, getInternalAIJobRecipe } from "./internal-ai-job-registry.ts";
import { isUsableObservation, isMeasuredObservation, observationScope, observationValue } from "./observation-usability.ts";

const now = () => new Date().toISOString();
const clean = (value: unknown, limit = 1200) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);

export function approvedFactsForBusiness(business: Business): InternalAIJobApprovedFact[] {
  const entries: Array<[string, string, string]> = [
    ["name", "Business name", business.name], ["category", "Business category", business.category], ["city", "City", business.city], ["country", "Country", business.country],
    ["website", "Website", business.website], ["phone", "Public business phone", business.phone], ["address", "Business address", business.address], ["primaryGoal", "Primary business goal", business.primaryGoal],
  ];
  return entries.filter(([, , value]) => clean(value)).map(([key, label, value]) => ({ factRef: `business:${business.id}:${key}`, label, value: clean(value) }));
}

const recipeTerms: Partial<Record<InternalAIJobRecipeId, RegExp>> = {
  competitor_analysis: /competitor|maps|rating|review|local/,
  keyword_intent_cluster: /query|keyword|search|impression|click/,
  content_gap: /website|page|title|content|url|schema|crawl|index/,
  backlink_qualification: /backlink|authority|directory|publisher|partner|referring|mention/,
  technical_qa: /pagespeed|lcp|inp|cls|schema|robots|sitemap|index|crawl|http|redirect|technical|performance/,
  outcome_review: /lead|booking|reservation|call|form|sale|revenue|profit|click|impression|position|direction/,
};

export function evidenceForRecipe(rows: Array<typeof evidenceClaims.$inferSelect>, recipeId: InternalAIJobRecipeId, asOf = Date.now()) {
  const terms = recipeTerms[recipeId];
  return rows.filter((row) => isUsableObservation(row, asOf)
    && (!terms || terms.test(row.field.toLowerCase()))
    && (recipeId !== "outcome_review" || isMeasuredObservation(row, asOf)))
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt) || a.id.localeCompare(b.id))
    .slice(0, 30);
}

function structuredMeasurement(row: typeof evidenceClaims.$inferSelect): InternalAIJobEvidenceClaim["measurement"] {
  if (!isMeasuredObservation(row)) return undefined;
  const definitions: Record<string, [string, string]> = {
    "market.keyword.searchVolume": ["searchVolume", "searches/month"],
    "market.keyword.rank": ["rank", "position"],
    "market.keyword.difficulty": ["keywordDifficulty", "score"],
  };
  const definition = definitions[row.field];
  const scope = observationScope(row);
  const value = observationValue(row);
  if (!definition || !scope || typeof value !== "number" || !Number.isFinite(value) || !row.businessId) return undefined;
  // Only the normalized provider keyword mapper is supported here. Do not
  // infer scope or measurements from summaries, arbitrary fields or notes.
  if (row.provenance !== "external-dataset" || ["datasetId", "snapshotAt", "keyword", "location", "language"].some((key) => typeof scope[key] !== "string" || !String(scope[key]).trim())) return undefined;
  if (row.field === "market.keyword.rank" && !scope.target && !scope.targetDomain) return undefined;
  if (Object.values(scope).some((item) => !["string", "number", "boolean"].includes(typeof item))) return undefined;
  return { metric: definition[0], unit: definition[1], value, businessId: row.businessId, scope: Object.fromEntries(Object.entries(scope).map(([key, item]) => [key, String(item)])) };
}

export function evidenceForAI(rows: Array<typeof evidenceClaims.$inferSelect>, recipeId: InternalAIJobRecipeId): InternalAIJobEvidenceClaim[] {
  return evidenceForRecipe(rows, recipeId).map((row) => {
    const measurement = structuredMeasurement(row);
    return ({
    claimId: row.id,
    sourceRef: row.sourceUrl || `${row.provider}:${row.field}`,
    summary: clean(`${row.field}: ${row.valueText || row.valueJson || row.note}`, 1800),
    observedAt: row.observedAt,
    provenance: row.provenance,
    qualityState: row.qualityState,
    confidence: row.confidence,
    scope: observationScope(row)!,
    ...(measurement ? { measurement } : {}),
  });
  }).filter((row) => row.summary && row.sourceRef);
}

export function evidenceValue(row: typeof evidenceClaims.$inferSelect) { return clean(row.valueText || row.valueJson || row.note, 800); }
function matchesEvidence(row: typeof evidenceClaims.$inferSelect, terms: RegExp) { return terms.test(row.field.toLowerCase()); }

export function autoPayload(input: { recipeId: InternalAIJobRecipeId; commitment: ProgramCommitment; business: Business; evidenceRows: Array<typeof evidenceClaims.$inferSelect>; receipts: InternalAIJobDraftReceipt[] }) {
  const { recipeId, commitment, business, receipts } = input;
  const evidenceRows = evidenceForRecipe(input.evidenceRows, recipeId);
  const market = `${business.category} · ${business.city}, ${business.country}`;
  const queryEvidence = evidenceRows.filter((row) => matchesEvidence(row, /query|keyword|search|impression|click/)).map(evidenceValue).filter(Boolean).slice(0, 20);
  const competitorEvidence = evidenceRows.filter((row) => matchesEvidence(row, /competitor|maps|rating|review|local/)).map((row) => ({ source: row.sourceUrl || row.provider, observation: evidenceValue(row) })).filter((row) => row.observation).slice(0, 20);
  const websiteEvidence = evidenceRows.filter((row) => matchesEvidence(row, /website|page|title|content|url|schema|crawl|index/)).map(evidenceValue).filter(Boolean).slice(0, 30);
  const authorityEvidence = evidenceRows.filter((row) => matchesEvidence(row, /backlink|authority|directory|publisher|partner|referring|mention/));
  const technicalEvidence = evidenceRows.filter((row) => matchesEvidence(row, recipeTerms.technical_qa!)).map((row) => `${row.field}: ${evidenceValue(row)}`).filter(Boolean).slice(0, 30);
  const outcomeEvidence = evidenceRows.filter((row) => matchesEvidence(row, /lead|booking|reservation|call|form|sale|revenue|profit|click|impression|position|direction/)).map((row) => ({ metric: row.field, observation: evidenceValue(row), observedAt: row.observedAt })).slice(0, 40);
  const blockers: string[] = [];
  let payload: Record<string, unknown> = {};
  switch (recipeId) {
    case "competitor_analysis":
      if (!competitorEvidence.length) blockers.push("Observed competitor/Maps evidence is required first.");
      payload = { market, competitorCandidates: competitorEvidence };
      break;
    case "keyword_intent_cluster":
      payload = { seedQueries: queryEvidence.length ? queryEvidence : [commitment.title, commitment.description].filter(Boolean), market, availableProviderMetrics: queryEvidence.length ? queryEvidence : ["No provider-measured keyword metrics are currently available; preserve unavailable values."] };
      break;
    case "content_gap":
      if (!websiteEvidence.length) blockers.push("Observed website/content evidence is required first.");
      payload = { existingContent: websiteEvidence, targetIntents: [commitment.title, commitment.description].filter(Boolean) };
      break;
    case "page_blueprint":
      payload = { targetIntent: commitment.description || commitment.title, destination: commitment.deliverableType, conversionGoal: business.primaryGoal };
      break;
    case "article_brief":
      payload = { topic: commitment.title.replace(/^Create content:\s*/i, ""), targetIntent: commitment.description || commitment.title, targetPage: business.website || "planned business website" };
      break;
    case "content_creation": {
      const brief = receipts.find((receipt) => receipt.commitmentId === commitment.id && receipt.recipeId === "article_brief" && receipt.status === "succeeded" && receipt.output)?.output;
      if (!brief) blockers.push("A successful approved article-brief draft is required before content creation.");
      payload = { approvedBrief: brief || {}, contentType: commitment.deliverableType || "seo-content-unit", targetLanguage: /lithuan/i.test(business.country) ? "lt-LT" : "en" };
      break;
    }
    case "backlink_qualification": {
      const candidate = authorityEvidence[0];
      if (!candidate) blockers.push("A real observed publisher, directory or partner candidate is required first.");
      payload = { candidateSource: candidate ? { source: candidate.sourceUrl || candidate.provider, observation: evidenceValue(candidate) } : {}, targetAsset: business.website || "planned business website" };
      break;
    }
    case "gbp_content":
      payload = { postPurpose: commitment.description || commitment.title, targetLanguage: /lithuan/i.test(business.country) ? "lt-LT" : "en" };
      break;
    case "technical_qa":
      if (!technicalEvidence.length) blockers.push("Observed technical evidence is required first.");
      payload = { observations: technicalEvidence };
      break;
    case "outcome_review":
      if (!outcomeEvidence.length) blockers.push("Observed business outcome or leading-signal measurements are required first.");
      payload = { measurementWindow: `Latest observed evidence through ${now()}`, observedMetrics: outcomeEvidence };
      break;
  }
  return { payload, blockers };
}

export function readinessCards(input: { bundle: GrowthProgramBundle; business: Business; evidenceRows: Array<typeof evidenceClaims.$inferSelect>; receipts: InternalAIJobDraftReceipt[] }): MobileOperatorAIJobCard[] {
  const cards: MobileOperatorAIJobCard[] = [];
  for (const commitment of input.bundle.commitments) {
    if (["completed", "cancelled"].includes(commitment.state)) continue;
    for (const candidate of eligibleInternalAIJobsForCommitment(commitment)) {
      const recipe = getInternalAIJobRecipe(candidate.recipeId);
      const { blockers } = autoPayload({ recipeId: candidate.recipeId, commitment, business: input.business, evidenceRows: input.evidenceRows, receipts: input.receipts });
      const facts = approvedFactsForBusiness(input.business);
      const evidence = evidenceForAI(input.evidenceRows, candidate.recipeId);
      if ((recipe.evidencePolicy === "required" || recipe.evidencePolicy === "required-and-approved-facts") && !evidence.length) blockers.push("This recipe requires observed evidence.");
      if ((recipe.evidencePolicy === "approved-facts-required" || recipe.evidencePolicy === "required-and-approved-facts") && !facts.length) blockers.push("This recipe requires approved business facts.");
      cards.push({
        commitmentId: commitment.id,
        commitmentTitle: commitment.title,
        recipeId: candidate.recipeId,
        recipeLabel: recipe.label,
        reason: candidate.reason,
        canPrepare: blockers.length === 0,
        blockers: [...new Set(blockers)],
        lastReceipt: input.receipts.find((receipt) => receipt.commitmentId === commitment.id && receipt.recipeId === candidate.recipeId) || null,
      });
    }
  }
  return cards;
}
