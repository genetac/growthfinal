import type { GrowthBlueprintKeywordEntry } from "../../types.ts";
import type { ClaimGroundingContext } from "../types.ts";

export const KEYWORD_PLAN_ADAPTER_VERSION = "csi-keyword-plan-adapter-v1" as const;

export type CanonicalKeywordPlanRow = {
  id: string;
  keyword: string;
  intent: string;
  source: string;
  evidenceState: "measured" | "observed" | "calculated" | "not-measured";
  searchVolume: number | null;
  currentPosition: string | null;
  destination: string;
  recommendedAsset: string;
  businessOutcome: string;
  note: string;
  canonicalClaimIds: string[];
  evidenceIds: string[];
};

function text(value: unknown): string {
  return String(value ?? "").normalize("NFC").trim();
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values.map(text).filter(Boolean))];
}

function supportEvidenceForClaims(claimIds: readonly string[], context: ClaimGroundingContext): string[] {
  const byId = new Map(context.claims.map((claim) => [claim.id, claim]));
  return unique(claimIds.flatMap((id) => byId.get(id)?.supportEvidenceIds || []));
}

export function adaptGrowthBlueprintKeywords(
  entries: readonly GrowthBlueprintKeywordEntry[],
  context: ClaimGroundingContext,
): CanonicalKeywordPlanRow[] {
  const seen = new Set<string>();
  return entries.map((entry, index) => {
    const id = text(entry.id) || `keyword_${index + 1}`;
    const keyword = text(entry.keyword);
    if (!keyword) throw new TypeError(`Keyword plan row ${id} has no keyword.`);
    if (seen.has(id)) throw new TypeError(`Duplicate keyword plan row id ${id}.`);
    seen.add(id);

    const canonicalClaimIds = unique(entry.evidenceRefs || []);
    const evidenceIds = supportEvidenceForClaims(canonicalClaimIds, context);
    if (entry.searchVolume !== null && (!Number.isFinite(entry.searchVolume) || entry.searchVolume < 0)) {
      throw new TypeError(`Keyword ${keyword} has an invalid searchVolume.`);
    }
    if (entry.currentPosition !== null && text(entry.currentPosition).toUpperCase() === "NOT_MEASURED") {
      throw new TypeError(`Keyword ${keyword} must use null, not the NOT_MEASURED sentinel, for an unmeasured currentPosition.`);
    }
    const measuredValuesPresent = entry.searchVolume !== null || entry.currentPosition !== null;
    if (entry.evidenceState === "not-measured" && measuredValuesPresent) {
      throw new TypeError(`Keyword ${keyword} is marked not-measured but contains measured values.`);
    }
    if (measuredValuesPresent && canonicalClaimIds.length === 0) {
      throw new TypeError(`Keyword ${keyword} contains measured values without canonical Claim references.`);
    }

    return {
      id,
      keyword,
      intent: text(entry.intent) || "unknown",
      source: text(entry.source) || "canonical-keyword-engine",
      evidenceState: entry.evidenceState,
      searchVolume: entry.searchVolume,
      currentPosition: entry.currentPosition == null ? null : text(entry.currentPosition),
      destination: text(entry.destination) || "NOT_ASSIGNED",
      recommendedAsset: text(entry.recommendedAsset) || "NOT_ASSIGNED",
      businessOutcome: text(entry.businessOutcome) || "",
      note: text(entry.note) || "",
      canonicalClaimIds,
      evidenceIds,
    };
  });
}
