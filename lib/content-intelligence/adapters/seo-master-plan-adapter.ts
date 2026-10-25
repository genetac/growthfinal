import type { SeoGeoMasterPlan } from "../../types.ts";
import type { ClaimGroundingContext } from "../types.ts";

export const SEO_MASTER_PLAN_ADAPTER_VERSION = "csi-seo-master-plan-adapter-v1" as const;

export type SeoPlanCanonicalItem = {
  id: string;
  section: "technical" | "website" | "local" | "content" | "authority" | "measurement" | "sequence" | "missing-evidence";
  priority: string;
  text: string;
  recommendation: boolean;
  canonicalClaimIds: string[];
  evidenceIds: string[];
  canonicalGrowthActionId: string | null;
};

function clean(value: unknown): string {
  return String(value ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values.map(clean).filter(Boolean))];
}

function evidenceForClaims(claimIds: readonly string[], context: ClaimGroundingContext): string[] {
  const byId = new Map(context.claims.map((claim) => [claim.id, claim]));
  return unique(claimIds.flatMap((id) => byId.get(id)?.supportEvidenceIds || []));
}

function item(
  context: ClaimGroundingContext,
  input: Omit<SeoPlanCanonicalItem, "canonicalClaimIds" | "evidenceIds"> & { evidenceRefs?: readonly string[] },
): SeoPlanCanonicalItem {
  const canonicalClaimIds = unique(input.evidenceRefs || []);
  return {
    id: clean(input.id),
    section: input.section,
    priority: clean(input.priority),
    text: clean(input.text),
    recommendation: input.recommendation,
    canonicalClaimIds,
    evidenceIds: evidenceForClaims(canonicalClaimIds, context),
    canonicalGrowthActionId: input.canonicalGrowthActionId ? clean(input.canonicalGrowthActionId) : null,
  };
}

export function adaptSeoGeoMasterPlan(plan: SeoGeoMasterPlan, context: ClaimGroundingContext): SeoPlanCanonicalItem[] {
  if (plan.businessId !== context.businessId) throw new Error("SEO/GEO Master Plan belongs to another business.");
  const rows: SeoPlanCanonicalItem[] = [];

  for (const row of plan.technicalPlan) rows.push(item(context, {
    id: row.id, section: "technical", priority: row.priority,
    text: `${row.change} — ${row.why} Verification: ${row.verification.join("; ")}`,
    recommendation: true, evidenceRefs: row.evidenceRefs, canonicalGrowthActionId: row.canonicalGrowthActionId || null,
  }));
  for (const row of plan.websiteArchitecture) rows.push(item(context, {
    id: row.id, section: "website", priority: row.priority,
    text: `${row.title} | Destination: ${row.destination} | Intent: ${row.targetIntent} | Reason: ${row.reason} | Structured data: ${row.structuredData.join(", ")} | CTA: ${row.cta}`,
    recommendation: true, evidenceRefs: row.evidenceRefs, canonicalGrowthActionId: row.canonicalGrowthActionId || null,
  }));
  for (const row of plan.localGeoPlan) rows.push(item(context, {
    id: row.id, section: "local", priority: row.priority,
    text: `${row.change} — ${row.why} Verification: ${row.verification.join("; ")}`,
    recommendation: true, evidenceRefs: row.evidenceRefs, canonicalGrowthActionId: row.canonicalGrowthActionId || null,
  }));
  for (const row of plan.articlePlan) rows.push(item(context, {
    id: row.id, section: "content", priority: row.priority,
    text: `${row.title} | Destination: ${row.destination} | Intent: ${row.targetIntent} | Why: ${row.why} | Measurement: ${row.measurement}`,
    recommendation: true, evidenceRefs: row.evidenceRefs, canonicalGrowthActionId: null,
  }));
  for (const row of plan.authorityPlan) rows.push(item(context, {
    id: row.id, section: "authority", priority: row.priority,
    text: `${row.label} | Target asset: ${row.targetAsset} | Research query: ${row.researchQuery} | Status: ${row.status} | Why: ${row.why}`,
    recommendation: true, evidenceRefs: row.evidenceRefs, canonicalGrowthActionId: null,
  }));
  for (const row of plan.measurementPlan) rows.push(item(context, {
    id: row.id, section: "measurement", priority: "measurement",
    text: `${row.label}: ${row.status}. ${row.why} Unlocks: ${row.unlocks.join("; ")}`,
    recommendation: false, canonicalGrowthActionId: null,
  }));
  for (const row of plan.nextSequence) rows.push(item(context, {
    id: `sequence_${row.order}`, section: "sequence", priority: row.priority,
    text: `${row.order}. ${row.title} — ${row.reason}`,
    recommendation: true, canonicalGrowthActionId: row.canonicalGrowthActionId || null,
  }));
  for (const [index, missing] of plan.missingEvidence.entries()) rows.push(item(context, {
    id: `missing_${index + 1}`, section: "missing-evidence", priority: "unknown",
    text: `Missing evidence: ${missing}`,
    recommendation: false, canonicalGrowthActionId: null,
  }));

  return rows;
}
