import type { Business } from "./types";
import type { WebsiteCanonicalSnapshot } from "./website-readiness-framework.ts";
import { compileWebsiteReadiness } from "./website-readiness-framework.ts";
import { compileLeadServiceDemand, type LeadServiceDemandInput } from "./lead-service-demand.ts";
import { compileWebsiteRemediationPlan } from "./website-remediation-plan.ts";

export const DOSSIER_MVP_INTELLIGENCE_VERSION = "csi11-dossier-mvp-v1" as const;

export type PrecisionProviderRecommendation = {
  id: "search-console" | "ga4" | "pagespeed" | "crux" | "business-profile" | "dataforseo" | "ahrefs";
  label: string;
  priority: "P0" | "P1" | "P2";
  state: "free-first-party" | "free-google-api" | "paid-optional";
  useFor: string[];
  reason: string;
  evidenceBoundary: string;
  capabilityStatus: "native-existing" | "optional-not-native";
};

export type DossierToolSuggestion = {
  id: string;
  label: string;
  when: string;
  inputEvidence: string[];
  output: string;
  aiAllowed: boolean;
  approvalRequired: boolean;
};

export function precisionProviderRecommendations(): PrecisionProviderRecommendation[] {
  return [
    { id: "search-console", label: "Google Search Console API", priority: "P0", state: "free-first-party", useFor: ["queries", "clicks", "impressions", "CTR", "average position", "sitemaps", "URL Inspection"], reason: "Use client-owned first-party search evidence whenever access exists before buying third-party keyword/rank estimates.", capabilityStatus: "native-existing", evidenceBoundary: "Search Console describes the connected property and can be incomplete/top-row bounded; absence of a row is not proof of zero demand." },
    { id: "ga4", label: "Google Analytics Data API", priority: "P0", state: "free-first-party", useFor: ["sessions/users", "engagement", "key events", "conversion journeys", "revenue when configured"], reason: "Connect website changes to actual business outcomes rather than rankings alone.", capabilityStatus: "native-existing", evidenceBoundary: "Only configured/received events are measured. Missing events are not zero business activity." },
    { id: "pagespeed", label: "PageSpeed Insights API", priority: "P0", state: "free-google-api", useFor: ["Lighthouse performance", "SEO/accessibility diagnostics", "lab optimization opportunities"], reason: "Provides reproducible lab diagnostics for individual pages.", capabilityStatus: "native-existing", evidenceBoundary: "Lab data is not equivalent to real-user field performance; use CrUX where available." },
    { id: "crux", label: "Chrome UX Report API", priority: "P0", state: "free-google-api", useFor: ["real-user LCP", "INP", "CLS", "page/origin field performance"], reason: "Adds real-user performance evidence when the origin/page is represented in CrUX.", capabilityStatus: "native-existing", evidenceBoundary: "CrUX is aggregated field data and may be unavailable for low-traffic pages/origins." },
    { id: "business-profile", label: "Google Business Profile APIs", priority: "P1", state: "free-first-party", useFor: ["location/profile management", "reviews", "posts", "business-profile engagement"], reason: "Use authenticated profile data/actions when the client grants access rather than inferring private profile state from public pages.", capabilityStatus: "native-existing", evidenceBoundary: "Requires authorized client/profile access and provider policy compliance." },
    { id: "dataforseo", label: "DataForSEO APIs", priority: "P1", state: "paid-optional", useFor: ["localized SERPs", "keyword metrics", "competitor SERPs", "backlinks", "on-page datasets"], reason: "Useful when first-party data is missing or competitor/market measurements are needed at scale.", capabilityStatus: "native-existing", evidenceBoundary: "Third-party measurements are external-dataset evidence, not Google first-party truth; costs/locations/languages must be explicit." },
    { id: "ahrefs", label: "Ahrefs API v3", priority: "P2", state: "paid-optional", useFor: ["backlink graph", "referring domains", "organic competitors", "keyword/SEO datasets"], reason: "High-value optional authority/competitor enrichment when the operator/client already has API access/budget.", capabilityStatus: "optional-not-native", evidenceBoundary: "Use only requested fields/rows to control API-unit cost; third-party index metrics remain provider-specific." },
  ];
}

export function dossierToolSuggestions(): DossierToolSuggestion[] {
  return [
    { id: "sales-pitch", label: "Generate Sales Pitch", when: "After at least two grounded business observations and one evidence-backed opportunity exist.", inputEvidence: ["business observations", "opportunity", "competitor difference when grounded"], output: "Specific pitch with one concrete next action", aiAllowed: true, approvalRequired: false },
    { id: "cold-email", label: "Generate Cold Email", when: "After a real contact route and at least one grounded observation exist.", inputEvidence: ["contact", "business observation", "opportunity", "voice profile"], output: "Unsent outreach draft", aiAllowed: true, approvalRequired: true },
    { id: "seo-plan", label: "Generate SEO Plan", when: "After canonical website/SEO evidence and strategy inputs exist.", inputEvidence: ["SEO master plan", "canonical claims", "actions", "missing evidence"], output: "Client-readable 30/60/90-style implementation narrative without invented metrics", aiAllowed: true, approvalRequired: false },
    { id: "keyword-plan", label: "Generate Keyword Plan", when: "After canonical keyword/SERP rows exist.", inputEvidence: ["keywords", "intent", "SERP evidence", "competitor coverage", "destinations"], output: "Exact keyword-to-page plan preserving measured/not-measured states", aiAllowed: true, approvalRequired: false },
    { id: "backlink-plan", label: "Generate Authority / Backlink Plan", when: "After authority candidates have provenance and qualification state.", inputEvidence: ["authority targets", "qualification", "risk", "relationship reason"], output: "Earned-authority plan", aiAllowed: true, approvalRequired: false },
    { id: "website-remediation", label: "Generate Website Fix Pack", when: "After website readiness is measured enough to identify the exact gaps.", inputEvidence: ["website readiness items", "framework/CMS", "business facts", "keywords", "legal/consent inputs where needed"], output: "Per-gap files/drafts/implementation + verification plan", aiAllowed: true, approvalRequired: true },
    { id: "proposal", label: "Generate Proposal", when: "After service scope, evidence-backed opportunities and explicit pricing/terms are supplied.", inputEvidence: ["opportunities", "services", "price", "terms", "assumptions"], output: "Commercial proposal with no unsupported ROI guarantee", aiAllowed: true, approvalRequired: true },
    { id: "client-report", label: "Generate Client Report", when: "After executed actions have verification/outcome observations.", inputEvidence: ["executions", "verification", "metrics", "outcomes"], output: "Observed/calculated/inferred/not-measured report", aiAllowed: true, approvalRequired: false },
  ];
}

export function compileDossierMvpIntelligence(input: {
  business: Business;
  snapshot: WebsiteCanonicalSnapshot;
  leadSignals?: Omit<LeadServiceDemandInput, "business" | "websiteReadiness" | "evidenceConfidence">;
}) {
  if (input.snapshot.businessId !== input.business.id) throw new Error("Dossier MVP snapshot belongs to another business.");
  const websiteReadiness = compileWebsiteReadiness(input.snapshot);
  const websiteState: LeadServiceDemandInput["websiteState"] = input.business.website ? "present" : (input.leadSignals?.websiteState || "unknown");
  const serviceDemand = compileLeadServiceDemand({
    business: input.business,
    ...input.leadSignals,
    websiteState,
    websiteReadiness,
    evidenceConfidence: input.snapshot.selectedClaimCount ? Math.round(input.snapshot.usableClaims.reduce((sum, row) => sum + Number(row.confidence || 0), 0) / Math.max(1, input.snapshot.usableClaims.length)) : null,
  });
  const websiteRemediation = compileWebsiteRemediationPlan({ assessment: websiteReadiness, businessName: input.business.name, website: input.business.website });
  const opportunityGraph = serviceDemand.services.map((service) => ({
    key: service.key,
    label: service.label,
    currentStrength: service.needScore === null ? null : Math.max(0, 100 - service.needScore),
    opportunity: service.needScore,
    confidence: service.confidence,
    evidenceCoveragePercent: service.evidenceCoveragePercent,
    sellability: service.sellabilityScore,
  }));
  return {
    schemaVersion: 1 as const,
    version: DOSSIER_MVP_INTELLIGENCE_VERSION,
    business: { id: input.business.id, name: input.business.name, category: input.business.category, city: input.business.city, country: input.business.country, website: input.business.website },
    evidence: { hash: input.snapshot.evidenceHash, selectedClaims: input.snapshot.selectedClaimCount, resolvedFacts: input.snapshot.resolvedFactCount, conflicts: input.snapshot.conflictedFactCount },
    serviceDemand,
    websiteReadiness,
    websiteRemediation,
    opportunityGraph,
    providerRecommendations: precisionProviderRecommendations(),
    dossierTools: dossierToolSuggestions(),
    nextBestService: serviceDemand.topServices[0] || null,
    boundary: "This projection is built from canonical evidence before AI. AI may explain, draft and revise dossier outputs, but it may not create measured facts, search volume, rankings, reviews, backlinks, traffic, legal facts or business promises that are absent from canonical evidence.",
  };
}
