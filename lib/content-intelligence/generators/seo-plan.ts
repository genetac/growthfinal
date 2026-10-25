import type { SeoGeoMasterPlan } from "../../types.ts";
import type { ClaimGroundingContext, CopyQualityContext, ProtectedSpan } from "../types.ts";
import { buildContentBrief } from "../brief-builder.ts";
import { collectCanonicalProtectedSpans } from "../protected-spans.ts";
import { adaptSeoGeoMasterPlan, type SeoPlanCanonicalItem } from "../adapters/seo-master-plan-adapter.ts";
import {
  StructuredCommercialGenerator,
  type CommercialCopyExecutor,
  type CommercialSourceSegment,
} from "./shared.ts";

export const SEO_PLAN_GENERATOR_VERSION = "csi-seo-plan-v1" as const;

export type BuildSeoPlanInput = {
  workspaceId: string;
  businessId: string;
  businessName: string;
  language: string;
  audience: string;
  requestedBy: string;
  plan: SeoGeoMasterPlan;
  groundingContext: ClaimGroundingContext;
  exactKeywords?: string[];
  keywordIds?: string[];
  city?: string | null;
  voiceProfileId?: string | null;
  prohibitedClaims?: string[];
  now?: () => string;
  idFactory?: () => string;
};

export type SeoPlanDefinition = {
  brief: ReturnType<typeof buildContentBrief>;
  artifactKey: string;
  segments: CommercialSourceSegment[];
  canonicalItems: SeoPlanCanonicalItem[];
  qualityContext: Partial<Omit<CopyQualityContext, "workspaceId" | "businessId" | "artifactId" | "artifactType" | "language">>;
};

const clean = (value: unknown) => String(value ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
const unique = (values: readonly string[]) => [...new Set(values.map(clean).filter(Boolean))];
const isUrl = (value: string) => /^https?:\/\//i.test(value);
const lang = (value: string): "lt" | "en" => clean(value).toLowerCase().startsWith("lt") ? "lt" : "en";

function sectionLabel(language: "lt" | "en", section: SeoPlanCanonicalItem["section"]): string {
  const lt: Record<SeoPlanCanonicalItem["section"], string> = {
    technical: "Techninis SEO", website: "Svetainės architektūra", local: "Lokalus SEO / GEO",
    content: "Turinys", authority: "Autoritetas", measurement: "Matavimas", sequence: "Veiksmų seka",
    "missing-evidence": "Trūkstami duomenys",
  };
  const en: Record<SeoPlanCanonicalItem["section"], string> = {
    technical: "Technical SEO", website: "Website architecture", local: "Local SEO / GEO",
    content: "Content", authority: "Authority", measurement: "Measurement", sequence: "Execution sequence",
    "missing-evidence": "Missing evidence",
  };
  return language === "lt" ? lt[section] : en[section];
}

function segmentText(item: SeoPlanCanonicalItem): string {
  const refs = item.canonicalClaimIds.length ? ` | Claim refs: ${item.canonicalClaimIds.join(", ")}` : "";
  const action = item.canonicalGrowthActionId ? ` | Action: ${item.canonicalGrowthActionId}` : "";
  return `[${item.priority}] ${item.text}${refs}${action}`;
}

export function buildSeoPlanDefinition(input: BuildSeoPlanInput): SeoPlanDefinition {
  const businessName = clean(input.businessName);
  if (!businessName) throw new TypeError("SEO plan requires businessName.");
  if (input.plan.businessId !== input.businessId) throw new Error("SEO plan businessId does not match the requested business.");
  if (input.groundingContext.workspaceId !== input.workspaceId || input.groundingContext.businessId !== input.businessId) {
    throw new Error("SEO plan grounding context belongs to another tenant/business.");
  }
  const language = lang(input.language);
  const canonicalItems = adaptSeoGeoMasterPlan(input.plan, input.groundingContext);
  const segments: CommercialSourceSegment[] = [];
  segments.push({
    id: "opening", role: "opening",
    text: language === "lt"
      ? `${businessName} SEO/GEO planas sudarytas iš dabartinių kanoninių duomenų ir aiškiai atskiria stebėjimus, rekomendacijas bei dar neišmatuotas sritis.`
      : `${businessName}'s SEO/GEO plan is compiled from current canonical data and keeps observations, recommendations and unmeasured areas separate.`,
    claimClass: "opinion",
  });

  let currentSection = "";
  for (const [index, item] of canonicalItems.entries()) {
    if (item.section !== currentSection) {
      currentSection = item.section;
      segments.push({
        id: `section_${item.section}`,
        role: "section-heading",
        text: `## ${sectionLabel(language, item.section)}`,
        claimClass: "opinion",
        locked: true,
      });
    }
    segments.push({
      id: `seo_${index + 1}_${item.id}`,
      role: item.section === "measurement" ? "measurement" : "plan-item",
      text: segmentText(item),
      claimClass: item.recommendation ? "recommendation" : "opinion",
      evidenceIds: item.evidenceIds,
      canonicalClaimIds: item.canonicalClaimIds,
      requiresEvidence: item.canonicalClaimIds.length > 0,
      locked: true,
    });
  }
  segments.push({
    id: "boundary", role: "boundary", text: input.plan.boundary,
    claimClass: "opinion", locked: true,
  });

  const rendered = segments.map((segment) => segment.text).join("\n\n");
  const claimIds = unique(canonicalItems.flatMap((row) => row.canonicalClaimIds));
  const evidenceIds = unique(canonicalItems.flatMap((row) => row.evidenceIds));
  const actionIds = unique(canonicalItems.map((row) => row.canonicalGrowthActionId || ""));
  const urls = unique([
    ...input.plan.websiteArchitecture.map((row) => row.destination),
    ...input.plan.articlePlan.map((row) => row.destination),
  ]).filter((value) => isUrl(value) && rendered.includes(value));
  const schemaTypes = unique(input.plan.websiteArchitecture.flatMap((row) => row.structuredData)).filter((value) => rendered.includes(value));
  const protectedSpans: ProtectedSpan[] = collectCanonicalProtectedSpans({
    businessName: { value: businessName, required: true, sourceRef: input.businessId },
    keywords: unique(input.exactKeywords || []).filter((value) => rendered.includes(value)).map((value) => ({ value, required: true })),
    urls: urls.map((value) => ({ value, required: true })),
    schemaTypes: schemaTypes.map((value) => ({ value, required: true })),
    claimIds: claimIds.filter((value) => rendered.includes(value)).map((value) => ({ value, required: true })),
    actionIds: actionIds.filter((value) => rendered.includes(value)).map((value) => ({ value, required: true })),
  });

  const brief = buildContentBrief({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    artifactType: "seo-plan",
    goal: language === "lt" ? `Parengti įrodymais pagrįstą SEO/GEO įgyvendinimo planą ${businessName}.` : `Prepare an evidence-grounded SEO/GEO implementation plan for ${businessName}.`,
    audience: input.audience,
    language,
    actionIds,
    evidenceIds,
    claimIds,
    keywordIds: unique(input.keywordIds || []),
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
    artifactKey: `seo-plan:${input.businessId}:${input.plan.evidenceHash || input.plan.compilerRunId}`,
    segments,
    canonicalItems,
    qualityContext: {
      businessSpecificTerms: unique([businessName, input.city || "", ...canonicalItems.slice(0, 10).map((row) => row.text)]),
      exactKeywords: unique(input.exactKeywords || []),
      cityTerms: input.city ? [clean(input.city)] : [],
    },
  };
}

export function createSeoPlanGenerator(definition: SeoPlanDefinition, executor?: CommercialCopyExecutor | null): StructuredCommercialGenerator {
  const language = definition.brief.language.startsWith("lt") ? "lt" : "en";
  const businessName = definition.brief.protectedSpans.find((span) => span.kind === "business-name")?.value || "Business";
  return new StructuredCommercialGenerator({
    artifactType: "seo-plan",
    segments: definition.segments,
    executor,
    title: () => language === "lt" ? `${businessName} SEO/GEO planas` : `${businessName} SEO/GEO plan`,
    subject: () => null,
    additionalRules: [
      "Do not change locked canonical plan rows, claim references, action ids, destinations, or measurement states.",
      "Do not add ranking, traffic, revenue or ROI forecasts that are absent from canonical data.",
      "Keep recommendations visibly separate from measurements and missing evidence.",
    ],
  });
}
