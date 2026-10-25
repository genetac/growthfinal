import type { Business } from "./types";
import type { WebsiteReadinessAssessment } from "./website-readiness-framework";

export const LEAD_SERVICE_DEMAND_VERSION = "csi11-service-demand-v1" as const;

export type ServiceDemandKey =
  | "website-build"
  | "technical-seo"
  | "local-search"
  | "reviews-reputation"
  | "conversion"
  | "content-keywords"
  | "authority-backlinks"
  | "analytics-measurement";

export type ServiceDemandSignal = {
  key: ServiceDemandKey;
  label: string;
  offeredService: string;
  needScore: number | null;
  confidence: number | null;
  evidenceCoveragePercent: number;
  actionability: number;
  sellabilityScore: number | null;
  evidenceState: "observed" | "calculated" | "not-measured";
  reasons: string[];
  missingEvidence: string[];
  suggestedPitchAngle: string;
};

export type LeadServiceDemandInput = {
  business: Pick<Business, "id" | "name" | "category" | "city" | "country" | "website" | "phone" | "websiteScore" | "localScore" | "authorityScore">;
  websiteState?: "present" | "absent" | "unknown";
  websiteReadiness?: WebsiteReadinessAssessment | null;
  reviewRating?: number | null;
  reviewCount?: number | null;
  gbpCompletenessScore?: number | null; // 0..100
  keywordOpportunityScore?: number | null;
  keywordEvidenceCoveragePercent?: number | null;
  authorityOpportunityScore?: number | null;
  authorityEvidenceCoveragePercent?: number | null;
  conversionOpportunityScore?: number | null;
  analyticsState?: "connected" | "observed" | "absent" | "unknown";
  contactabilityScore?: number | null;
  evidenceConfidence?: number | null;
};

export type LeadServiceDemand = {
  schemaVersion: 1;
  version: typeof LEAD_SERVICE_DEMAND_VERSION;
  businessId: string;
  businessName: string;
  leadPriorityScore: number | null;
  tier: "hot" | "warm" | "watch" | "low" | "unscored";
  needScore: number | null;
  evidenceConfidence: number | null;
  evidenceCoveragePercent: number;
  contactabilityScore: number | null;
  serviceBreadthPercent: number;
  services: ServiceDemandSignal[];
  topServices: ServiceDemandSignal[];
  reasons: string[];
  researchReady: boolean;
  knownServiceCount: number;
  boundary: string;
};

const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));
const finite = (value: unknown): number | null => {
  if (value === null || value === undefined || (typeof value === "string" && !value.trim())) return null;
  return Number.isFinite(Number(value)) ? clamp(Number(value)) : null;
};
function signal(input: Omit<ServiceDemandSignal, "sellabilityScore">): ServiceDemandSignal {
  const need = finite(input.needScore);
  const confidence = finite(input.confidence);
  const sellabilityScore = need === null ? null : clamp(need * 0.58 + (confidence ?? 50) * 0.22 + input.actionability * 0.20);
  return { ...input, needScore: need, confidence, sellabilityScore };
}

function websiteBuild(input: LeadServiceDemandInput): ServiceDemandSignal {
  if (input.websiteState === "absent") return signal({ key: "website-build", label: "Website build / rebuild", offeredService: "Create a conversion-ready website", needScore: 100, confidence: input.evidenceConfidence ?? 85, evidenceCoveragePercent: 100, actionability: 95, evidenceState: "observed", reasons: ["No owned website was confirmed in the scan."], missingEvidence: [], suggestedPitchAngle: "Lead with the missing owned web presence and show the concrete customer journey the new site would enable." });
  if (input.websiteState === "unknown") return signal({ key: "website-build", label: "Website build / rebuild", offeredService: "Create or rebuild a conversion-ready website", needScore: null, confidence: input.evidenceConfidence ?? null, evidenceCoveragePercent: 0, actionability: 95, evidenceState: "not-measured", reasons: [], missingEvidence: ["Confirm whether the business owns a usable website."], suggestedPitchAngle: "Do not sell a rebuild until ownership/existence is confirmed." });
  const readiness = input.websiteReadiness?.readinessScore ?? null;
  return signal({ key: "website-build", label: "Website build / rebuild", offeredService: readiness !== null && readiness < 45 ? "Rebuild or heavily remediate the website" : "Improve the existing website", needScore: readiness === null ? null : clamp(100 - readiness), confidence: input.evidenceConfidence ?? input.websiteReadiness?.evidenceCoveragePercent ?? null, evidenceCoveragePercent: input.websiteReadiness?.evidenceCoveragePercent ?? (readiness === null ? 0 : 50), actionability: 90, evidenceState: readiness === null ? "not-measured" : "calculated", reasons: readiness === null ? [] : [`Website readiness is ${readiness}/100 on measured checks.`], missingEvidence: readiness === null ? ["Run the canonical website readiness audit."] : [], suggestedPitchAngle: readiness !== null && readiness < 45 ? "Show the highest-impact website gaps and offer a rebuild only if repair would be less efficient." : "Show the exact website gaps and sell focused remediation rather than a generic redesign." });
}

function technicalSeo(input: LeadServiceDemandInput): ServiceDemandSignal {
  const readiness = input.websiteReadiness;
  const relevant = readiness?.items.filter((item) => ["crawl", "technical", "performance", "accessibility"].includes(item.area)) || [];
  const measured = relevant.filter((item) => ["pass", "fail", "partial"].includes(item.state));
  if (!measured.length) return signal({ key: "technical-seo", label: "Technical SEO", offeredService: "Technical SEO audit and implementation", needScore: null, confidence: input.evidenceConfidence ?? null, evidenceCoveragePercent: 0, actionability: 95, evidenceState: "not-measured", reasons: [], missingEvidence: ["Measure crawl/indexability/mobile/performance checks."], suggestedPitchAngle: "Do not claim a technical problem until the site is crawled and measured." });
  const weighted = measured.reduce((sum, item) => sum + item.weight * (item.state === "pass" ? 0 : item.state === "partial" ? 50 : 100), 0);
  const weight = measured.reduce((sum, item) => sum + item.weight, 0);
  const need = weight ? clamp(weighted / weight) : null;
  return signal({ key: "technical-seo", label: "Technical SEO", offeredService: "Fix crawlability, metadata, canonicals, mobile and performance issues", needScore: need, confidence: input.evidenceConfidence ?? readiness?.evidenceCoveragePercent ?? null, evidenceCoveragePercent: readiness?.evidenceCoveragePercent ?? 0, actionability: 95, evidenceState: "calculated", reasons: relevant.filter((item) => ["fail", "partial"].includes(item.state)).slice(0, 4).map((item) => item.gap), missingEvidence: relevant.filter((item) => item.state === "not-measured").slice(0, 4).map((item) => item.label), suggestedPitchAngle: "Show the exact crawl/mobile/performance defects and the verification step for each fix." });
}

function localSearch(input: LeadServiceDemandInput): ServiceDemandSignal {
  const score = finite(input.gbpCompletenessScore);
  return signal({ key: "local-search", label: "Local search / Google Business Profile", offeredService: "Improve Google Business Profile and local SEO", needScore: score === null ? null : clamp(100 - score), confidence: input.evidenceConfidence ?? null, evidenceCoveragePercent: score === null ? 0 : 60, actionability: 90, evidenceState: score === null ? "not-measured" : "calculated", reasons: score === null ? [] : [`Local/profile readiness is ${score}/100.`], missingEvidence: score === null ? ["Measure GBP completeness and local-search evidence."] : [], suggestedPitchAngle: "Show missing/weak profile fields, local landing-page gaps and the exact local discovery improvements." });
}

function reputation(input: LeadServiceDemandInput): ServiceDemandSignal {
  const rating = input.reviewRating === null || input.reviewRating === undefined ? Number.NaN : Number(input.reviewRating);
  const count = input.reviewCount === null || input.reviewCount === undefined ? Number.NaN : Number(input.reviewCount);
  const hasRating = Number.isFinite(rating) && rating > 0;
  const hasCount = Number.isFinite(count) && count >= 0;
  if (!hasRating && !hasCount) return signal({ key: "reviews-reputation", label: "Reviews / reputation", offeredService: "Review acquisition workflow and reputation improvement", needScore: null, confidence: input.evidenceConfidence ?? null, evidenceCoveragePercent: 0, actionability: 85, evidenceState: "not-measured", reasons: [], missingEvidence: ["Capture rating, review count and review themes."], suggestedPitchAngle: "Do not sell review improvement until the current reputation baseline is captured." });
  let need = 0;
  const reasons: string[] = [];
  if (hasCount) { if (count === 0) need += 60; else if (count < 10) need += 48; else if (count < 30) need += 32; else if (count < 100) need += 18; reasons.push(`${count} reviews observed.`); }
  if (hasRating) { if (rating < 4) need += 40; else if (rating < 4.3) need += 25; else if (rating < 4.6) need += 12; reasons.push(`${rating.toFixed(1)}★ rating observed.`); }
  return signal({ key: "reviews-reputation", label: "Reviews / reputation", offeredService: "Build an ethical review request/respond/monitoring system", needScore: clamp(need), confidence: input.evidenceConfidence ?? 80, evidenceCoveragePercent: 100, actionability: 85, evidenceState: "observed", reasons, missingEvidence: [], suggestedPitchAngle: "Show the current rating/review-volume baseline and offer a legitimate request/respond process—never fake reviews." });
}


function conversionSignal(input: LeadServiceDemandInput): ServiceDemandSignal {
  const explicit = finite(input.conversionOpportunityScore);
  if (explicit !== null) return simpleSignal("conversion", "Conversion / CTA", "Improve calls, bookings, forms or orders", explicit, input.websiteReadiness?.evidenceCoveragePercent, 95, "Show the exact friction in the current conversion path and the simpler path we can implement.", "Measure CTA/forms/booking/order journey.");
  const relevant = input.websiteReadiness?.items.filter((item) => item.area === "conversion") || [];
  const measured = relevant.filter((item) => ["pass", "fail", "partial"].includes(item.state));
  if (!measured.length) return simpleSignal("conversion", "Conversion / CTA", "Improve calls, bookings, forms or orders", null, 0, 95, "Show the exact friction in the current conversion path and the simpler path we can implement.", "Measure CTA/forms/booking/order journey.");
  const weight = measured.reduce((sum, item) => sum + item.weight, 0);
  const need = weight ? clamp(measured.reduce((sum, item) => sum + item.weight * (item.state === "pass" ? 0 : item.state === "partial" ? 50 : 100), 0) / weight) : null;
  return signal({ key: "conversion", label: "Conversion / CTA", offeredService: "Improve calls, bookings, forms or orders", needScore: need, confidence: input.evidenceConfidence ?? input.websiteReadiness?.evidenceCoveragePercent ?? null, evidenceCoveragePercent: input.websiteReadiness?.evidenceCoveragePercent ?? 0, actionability: 95, evidenceState: need === null ? "not-measured" : "calculated", reasons: relevant.filter((item) => ["fail", "partial"].includes(item.state)).map((item) => item.gap), missingEvidence: relevant.filter((item) => item.state === "not-measured").map((item) => item.label), suggestedPitchAngle: "Show the exact friction in the current conversion path and the simpler path we can implement." });
}

function simpleSignal(key: ServiceDemandKey, label: string, offeredService: string, value: number | null | undefined, coverage: number | null | undefined, actionability: number, pitch: string, missing: string): ServiceDemandSignal {
  const need = finite(value);
  return signal({ key, label, offeredService, needScore: need, confidence: need === null ? null : finite(coverage) ?? 60, evidenceCoveragePercent: need === null ? 0 : finite(coverage) ?? 50, actionability, evidenceState: need === null ? "not-measured" : "calculated", reasons: need === null ? [] : [`Calculated opportunity signal: ${need}/100.`], missingEvidence: need === null ? [missing] : [], suggestedPitchAngle: pitch });
}

export function compileLeadServiceDemand(input: LeadServiceDemandInput): LeadServiceDemand {
  const services: ServiceDemandSignal[] = [
    websiteBuild(input),
    technicalSeo(input),
    localSearch(input),
    reputation(input),
    conversionSignal(input),
    simpleSignal("content-keywords", "Content / keywords", "Build keyword-to-page/content plan", input.keywordOpportunityScore, input.keywordEvidenceCoveragePercent, 90, "Show which search intents competitors cover and which useful pages/content are missing.", "Complete keyword/SERP/competitor research."),
    simpleSignal("authority-backlinks", "Authority / backlinks", "Research and earn relevant authority links/citations", input.authorityOpportunityScore, input.authorityEvidenceCoveragePercent, 75, "Show qualified authority gaps and realistic relationship/outreach targets—no paid-link/PBN promises.", "Complete authority/backlink evidence."),
    (() => {
      const state = input.analyticsState || "unknown";
      const need = state === "absent" ? 90 : state === "connected" ? 10 : state === "observed" ? 35 : null;
      return signal({ key: "analytics-measurement", label: "Analytics / measurement", offeredService: "Install and verify outcome measurement", needScore: need, confidence: state === "unknown" ? null : 80, evidenceCoveragePercent: state === "unknown" ? 0 : 100, actionability: 90, evidenceState: state === "unknown" ? "not-measured" : "observed", reasons: state === "unknown" ? [] : [`Analytics state: ${state}.`], missingEvidence: state === "unknown" ? ["Verify whether analytics and primary conversion events are installed."] : [], suggestedPitchAngle: "Offer measurement as the proof layer so future SEO/website work can be judged by real leads/bookings/sales." });
    })(),
  ];
  const known = services.filter((row) => row.needScore !== null);
  const topKnown = [...known].sort((a, b) => Number(b.sellabilityScore || 0) - Number(a.sellabilityScore || 0) || Number(b.needScore || 0) - Number(a.needScore || 0));
  const topNeed = topKnown.slice(0, 3);
  const needScore = topNeed.length ? clamp(topNeed.reduce((sum, row) => sum + Number(row.needScore), 0) / topNeed.length) : null;
  const evidenceCoveragePercent = clamp(services.reduce((sum, row) => sum + row.evidenceCoveragePercent, 0) / services.length);
  const evidenceConfidence = finite(input.evidenceConfidence) ?? (known.length ? clamp(known.reduce((sum, row) => sum + Number(row.confidence ?? 50), 0) / known.length) : null);
  const contactability = finite(input.contactabilityScore) ?? (input.business.phone ? 80 : null);
  const serviceBreadthPercent = known.length ? clamp((known.filter((row) => Number(row.needScore) >= 50).length / known.length) * 100) : 0;
  const priorityComponents = needScore === null ? [] : [
    { value: needScore, weight: 0.55 },
    ...(evidenceConfidence === null ? [] : [{ value: evidenceConfidence, weight: 0.20 }]),
    ...(contactability === null ? [] : [{ value: contactability, weight: 0.15 }]),
    { value: serviceBreadthPercent, weight: 0.10 },
  ];
  const priorityWeight = priorityComponents.reduce((sum, row) => sum + row.weight, 0);
  const leadPriorityScore = priorityComponents.length && priorityWeight
    ? clamp(priorityComponents.reduce((sum, row) => sum + row.value * row.weight, 0) / priorityWeight)
    : null;
  const researchReady = known.length >= 4 && evidenceCoveragePercent >= 60;
  const rawTier = leadPriorityScore === null ? "unscored" : leadPriorityScore >= 75 ? "hot" : leadPriorityScore >= 55 ? "warm" : leadPriorityScore >= 35 ? "watch" : "low";
  const tier = !researchReady && rawTier === "hot" ? "warm" : rawTier;
  const reasons = topNeed.map((row) => `${row.label}: ${row.needScore}/100 need · ${row.suggestedPitchAngle}`);
  if (evidenceCoveragePercent < 60) reasons.unshift(`Evidence coverage is only ${evidenceCoveragePercent}%; finish canonical research before strong sales claims.`);
  return {
    schemaVersion: 1,
    version: LEAD_SERVICE_DEMAND_VERSION,
    businessId: input.business.id,
    businessName: input.business.name,
    leadPriorityScore,
    tier,
    needScore,
    evidenceConfidence,
    evidenceCoveragePercent,
    contactabilityScore: contactability,
    serviceBreadthPercent,
    services,
    topServices: topKnown.slice(0, 4),
    reasons,
    researchReady,
    knownServiceCount: known.length,
    boundary: "Lead priority is a calculated sales/research heuristic, not a claim about revenue or willingness to buy. Unknown service areas are excluded from need scoring and remain NOT_MEASURED. Contact/suppression rules and provider terms still apply before outreach.",
  };
}
