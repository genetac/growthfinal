import type { Business, Scan, WorkspaceSnapshot } from "./types";
import type { WebsiteCanonicalSnapshot } from "./website-readiness-framework.ts";
import type { LeadServiceDemandInput } from "./lead-service-demand";

export const LEAD_INTELLIGENCE_EXTRACTION_VERSION = "csi11-lead-extraction-v1" as const;

const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const finite = (value: unknown): number | null => {
  if (value === null || value === undefined || (typeof value === "string" && !value.trim())) return null;
  return Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : null;
};

function safeJson(value: string): Record<string, unknown> {
  try { return record(JSON.parse(value || "{}")); } catch { return {}; }
}

function latestScanFor(snapshot: WorkspaceSnapshot, businessId: string): Scan | null {
  return snapshot.scans.filter((row) => row.businessId === businessId).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] || null;
}

function websiteState(business: Business, canonical: WebsiteCanonicalSnapshot): LeadServiceDemandInput["websiteState"] {
  if (String(business.website || "").trim()) return "present";
  const values = Object.values(canonical.resolvedFacts);
  const explicitPresence = values.some((row) => /website\.(?:url|primaryUrl|status)|business\.website/i.test(row.field) && /https?:\/\//i.test(String(row.value || "")));
  if (explicitPresence) return "present";
  const explicitAbsence = values.some((row) => /website\.(?:status|availability)|business\.website\.status/i.test(row.field) && /^(?:absent|not-found|none|unavailable)$/i.test(String(row.value || "").trim()));
  return explicitAbsence ? "absent" : "unknown";
}

export function deriveLeadSignalsFromWorkspace(input: {
  workspace: WorkspaceSnapshot;
  business: Business;
  canonical: WebsiteCanonicalSnapshot;
}): Omit<LeadServiceDemandInput, "business" | "websiteReadiness" | "evidenceConfidence"> {
  const scan = latestScanFor(input.workspace, input.business.id);
  const states = scan ? safeJson(scan.scoreStatesJson) : {};
  const evidence = scan ? safeJson(scan.evidenceJson) : {};
  const maps = record(evidence.mapsProfile);
  const reviewRating = Number.isFinite(Number(maps.rating)) ? Number(maps.rating) : null;
  const reviewCount = Number.isFinite(Number(maps.reviewCount)) ? Number(maps.reviewCount) : null;
  const localMeasured = /^(?:observed|measured|calculated)$/i.test(String(states.local || ""));
  const authorityMeasured = /^(?:observed|measured|calculated)$/i.test(String(states.authority || ""));
  const analytics = input.workspace.analytics.find((row) => row.businessId === input.business.id);
  const gaConnection = input.workspace.providerConnections.find((row) => row.businessId === input.business.id && /analytics|ga4/i.test(row.providerId));
  const analyticsState: LeadServiceDemandInput["analyticsState"] = gaConnection?.status === "connected" ? "connected" : analytics?.lastEventAt ? "observed" : "unknown";
  const qualifiedAuthority = input.workspace.authorityTargets.filter((row) => row.businessId === input.business.id && row.status === "qualified" && row.risk === "low");
  const candidateAuthority = input.workspace.authorityTargets.filter((row) => row.businessId === input.business.id && row.status === "candidate");
  const authorityOpportunityScore = authorityMeasured && scan
    ? Math.max(0, Math.min(100, 100 - scan.authorityScore))
    : qualifiedAuthority.length || candidateAuthority.length
      ? Math.min(100, 35 + candidateAuthority.length * 8 + qualifiedAuthority.length * 4)
      : null;
  return {
    websiteState: websiteState(input.business, input.canonical),
    reviewRating,
    reviewCount,
    gbpCompletenessScore: localMeasured && scan ? finite(scan.localScore) : null,
    keywordOpportunityScore: null,
    keywordEvidenceCoveragePercent: null,
    authorityOpportunityScore,
    authorityEvidenceCoveragePercent: authorityOpportunityScore === null ? null : scan?.coveragePercent ?? 50,
    conversionOpportunityScore: null,
    analyticsState,
    contactabilityScore: input.business.phone ? 80 : null,
  };
}
