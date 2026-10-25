import type { GrowthBlueprintKeywordEntry } from "../../types.ts";
import type { ClaimGroundingContext, CopyQualityContext, ProtectedSpan } from "../types.ts";
import { buildContentBrief } from "../brief-builder.ts";
import { collectCanonicalProtectedSpans } from "../protected-spans.ts";
import { adaptGrowthBlueprintKeywords, type CanonicalKeywordPlanRow } from "../adapters/keyword-engine-adapter.ts";
import {
  StructuredCommercialGenerator,
  type CommercialCopyExecutor,
  type CommercialSourceSegment,
} from "./shared.ts";

export const KEYWORD_PLAN_GENERATOR_VERSION = "csi-keyword-plan-v1" as const;

export type BuildKeywordPlanInput = {
  workspaceId: string;
  businessId: string;
  businessName: string;
  language: string;
  audience: string;
  requestedBy: string;
  keywords: GrowthBlueprintKeywordEntry[];
  groundingContext: ClaimGroundingContext;
  city?: string | null;
  voiceProfileId?: string | null;
  prohibitedClaims?: string[];
  now?: () => string;
  idFactory?: () => string;
};

export type KeywordPlanDefinition = {
  brief: ReturnType<typeof buildContentBrief>;
  artifactKey: string;
  rows: CanonicalKeywordPlanRow[];
  segments: CommercialSourceSegment[];
  qualityContext: Partial<Omit<CopyQualityContext, "workspaceId" | "businessId" | "artifactId" | "artifactType" | "language">>;
};

const clean = (value: unknown) => String(value ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
const unique = (values: readonly string[]) => [...new Set(values.map(clean).filter(Boolean))];
const lang = (value: string): "lt" | "en" => clean(value).toLowerCase().startsWith("lt") ? "lt" : "en";
const isUrl = (value: string) => /^https?:\/\//i.test(value);

function measuredSegment(
  id: string,
  text: string,
  row: CanonicalKeywordPlanRow,
): CommercialSourceSegment {
  return {
    id,
    role: "measurement",
    text,
    claimClass: "measured",
    evidenceIds: row.evidenceIds,
    canonicalClaimIds: row.canonicalClaimIds,
    requiresEvidence: true,
    locked: true,
  };
}

export function buildKeywordPlanDefinition(input: BuildKeywordPlanInput): KeywordPlanDefinition {
  const businessName = clean(input.businessName);
  if (!businessName) throw new TypeError("Keyword plan requires businessName.");
  if (input.groundingContext.workspaceId !== input.workspaceId || input.groundingContext.businessId !== input.businessId) {
    throw new Error("Keyword plan grounding context belongs to another tenant/business.");
  }
  if (!input.keywords.length) throw new TypeError("Keyword plan requires at least one canonical keyword entry.");
  const language = lang(input.language);
  const rows = adaptGrowthBlueprintKeywords(input.keywords, input.groundingContext);
  const segments: CommercialSourceSegment[] = [{
    id: "opening", role: "opening",
    text: language === "lt"
      ? `${businessName} raktažodžių planas naudoja tik kanoninę raktažodžių ir matavimo būseną; trūkstami matavimai lieka NOT_MEASURED.`
      : `${businessName}'s keyword plan uses only canonical keyword and measurement state; missing measurements remain NOT_MEASURED.`,
    claimClass: "opinion",
  }];

  for (const [index, row] of rows.entries()) {
    const prefix = `kw_${index + 1}`;
    segments.push({ id: `${prefix}_keyword`, role: "keyword", text: `Keyword: ${row.keyword}`, claimClass: "opinion", locked: true });
    segments.push({ id: `${prefix}_intent`, role: "plan-item", text: `Intent: ${row.intent} | Evidence state: ${row.evidenceState} | Source: ${row.source}`, claimClass: "opinion", locked: true });
    if (row.searchVolume === null) {
      segments.push({ id: `${prefix}_volume`, role: "measurement", text: "Search volume: NOT_MEASURED", claimClass: "opinion", locked: true });
    } else {
      segments.push(measuredSegment(`${prefix}_volume`, `Search volume: ${row.searchVolume}`, row));
    }
    if (row.currentPosition === null) {
      segments.push({ id: `${prefix}_rank`, role: "measurement", text: "Current position: NOT_MEASURED", claimClass: "opinion", locked: true });
    } else {
      segments.push(measuredSegment(`${prefix}_rank`, `Current position: ${row.currentPosition}`, row));
    }
    segments.push({
      id: `${prefix}_destination`, role: "plan-item",
      text: `Destination: ${row.destination} | Recommended asset: ${row.recommendedAsset}`,
      claimClass: "recommendation", locked: true,
    });
    if (row.businessOutcome) segments.push({
      id: `${prefix}_rationale`, role: "plan-item", text: `Business rationale: ${row.businessOutcome}`,
      claimClass: "recommendation", locked: true,
    });
    if (row.note) segments.push({ id: `${prefix}_note`, role: "plan-item", text: `Note: ${row.note}`, claimClass: "opinion", locked: true });
    if (row.canonicalClaimIds.length) segments.push({
      id: `${prefix}_refs`, role: "boundary", text: `Claim refs: ${row.canonicalClaimIds.join(", ")}`,
      claimClass: "opinion", locked: true,
    });
  }

  const rendered = segments.map((segment) => segment.text).join("\n\n");
  const exactKeywords = unique(rows.map((row) => row.keyword));
  const claimIds = unique(rows.flatMap((row) => row.canonicalClaimIds));
  const evidenceIds = unique(rows.flatMap((row) => row.evidenceIds));
  const numericMetrics = unique(rows.flatMap((row) => [
    row.searchVolume === null ? "NOT_MEASURED" : String(row.searchVolume),
    row.currentPosition === null ? "NOT_MEASURED" : row.currentPosition,
  ])).filter((value) => rendered.includes(value));
  const urls = unique(rows.map((row) => row.destination)).filter((value) => isUrl(value) && rendered.includes(value));
  const protectedSpans: ProtectedSpan[] = collectCanonicalProtectedSpans({
    businessName: { value: businessName, required: true, sourceRef: input.businessId },
    keywords: exactKeywords.map((value) => ({ value, required: true })),
    metrics: numericMetrics.map((value) => ({ value, required: true })),
    urls: urls.map((value) => ({ value, required: true })),
    claimIds: claimIds.filter((value) => rendered.includes(value)).map((value) => ({ value, required: true })),
  });

  const brief = buildContentBrief({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    artifactType: "keyword-plan",
    goal: language === "lt" ? `Parengti tikslų ${businessName} raktažodžių prioritetų planą nekeičiant kanoninių matavimų.` : `Prepare an exact keyword-priority plan for ${businessName} without changing canonical measurements.`,
    audience: input.audience,
    language,
    evidenceIds,
    claimIds,
    keywordIds: rows.map((row) => row.id),
    prohibitedClaims: unique([
      "guaranteed rankings", "guaranteed traffic", "guaranteed revenue",
      "garantuotos pozicijos", "garantuotas srautas", "garantuotos pajamos",
      ...(input.prohibitedClaims || []),
    ]),
    protectedSpans,
    voiceProfileId: input.voiceProfileId || null,
    requestedBy: input.requestedBy,
    now: input.now,
    idFactory: input.idFactory,
  });

  return {
    brief,
    artifactKey: `keyword-plan:${input.businessId}`,
    rows,
    segments,
    qualityContext: {
      businessSpecificTerms: unique([businessName, input.city || "", ...exactKeywords]),
      exactKeywords,
      cityTerms: input.city ? [clean(input.city)] : [],
    },
  };
}

export function createKeywordPlanGenerator(definition: KeywordPlanDefinition, executor?: CommercialCopyExecutor | null): StructuredCommercialGenerator {
  const language = definition.brief.language.startsWith("lt") ? "lt" : "en";
  const businessName = definition.brief.protectedSpans.find((span) => span.kind === "business-name")?.value || "Business";
  return new StructuredCommercialGenerator({
    artifactType: "keyword-plan",
    segments: definition.segments,
    executor,
    title: () => language === "lt" ? `${businessName} raktažodžių planas` : `${businessName} keyword plan`,
    subject: () => null,
    additionalRules: [
      "Never invent search volume, ranking position, CPC, difficulty, demand, or forecast data.",
      "Keep NOT_MEASURED exactly as NOT_MEASURED until canonical measurement evidence exists.",
      "Do not change exact keywords, destinations, Claim references, or measured values.",
    ],
  });
}
