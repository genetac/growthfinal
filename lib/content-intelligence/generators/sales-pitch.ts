import type { CopyQualityContext, ProtectedSpan } from "../types.ts";
import { buildContentBrief } from "../brief-builder.ts";
import { collectCanonicalProtectedSpans } from "../protected-spans.ts";
import {
  StructuredCommercialGenerator,
  type CommercialCopyExecutor,
  type CommercialSourceSegment,
} from "./shared.ts";

export const SALES_PITCH_GENERATOR_VERSION = "csi-sales-pitch-v1" as const;

export type GroundedCommercialFact = {
  id: string;
  text: string;
  evidenceIds: string[];
  canonicalClaimIds: string[];
  measured?: boolean;
};

export type GroundedCommercialRecommendation = {
  id: string;
  text: string;
  evidenceIds?: string[];
  canonicalClaimIds?: string[];
  opportunityId?: string;
  actionId?: string;
};

export type BuildSalesPitchInput = {
  workspaceId: string;
  businessId: string;
  businessName: string;
  language: string;
  audience: string;
  requestedBy: string;
  observations: GroundedCommercialFact[];
  competitorDifference?: GroundedCommercialFact | null;
  opportunity: GroundedCommercialRecommendation;
  suggestedFirstStep: GroundedCommercialRecommendation;
  cta?: string;
  city?: string | null;
  contactName?: string | null;
  voiceProfileId?: string | null;
  prohibitedClaims?: string[];
  keywordIds?: string[];
  competitorIds?: string[];
  now?: () => string;
  idFactory?: () => string;
};

export type SalesPitchDefinition = {
  brief: ReturnType<typeof buildContentBrief>;
  artifactKey: string;
  segments: CommercialSourceSegment[];
  qualityContext: Partial<Omit<CopyQualityContext, "workspaceId" | "businessId" | "artifactId" | "artifactType" | "language">>;
};

function text(value: unknown): string {
  return String(value ?? "").normalize("NFC").trim();
}

function unique(values: string[]): string[] {
  return [...new Set(values.map(text).filter(Boolean))];
}

function lang(input: string): "lt" | "en" {
  return text(input).toLowerCase().startsWith("lt") ? "lt" : "en";
}

function pitchOpening(language: "lt" | "en", businessName: string): string {
  return language === "lt"
    ? `Peržiūrėjau ${businessName} ir išskyriau kelias konkrečias augimo galimybes.`
    : `I reviewed ${businessName} and identified a few specific growth opportunities.`;
}

function defaultCta(language: "lt" | "en", businessName: string): string {
  return language === "lt"
    ? `Jei aktualu, galiu parodyti pirmą konkretų ${businessName} įgyvendinimo žingsnį.`
    : `If useful, I can show you the first concrete implementation step for ${businessName}.`;
}

function title(language: "lt" | "en", businessName: string): string {
  return language === "lt" ? `${businessName} augimo pasiūlymas` : `${businessName} growth pitch`;
}

export function buildSalesPitchDefinition(input: BuildSalesPitchInput): SalesPitchDefinition {
  const businessName = text(input.businessName);
  if (!businessName) throw new TypeError("Sales pitch requires businessName.");
  if (input.observations.length < 2) throw new TypeError("Sales pitch requires at least two grounded business-specific observations.");
  const language = lang(input.language);
  const facts = [...input.observations, ...(input.competitorDifference ? [input.competitorDifference] : [])];
  for (const fact of facts) {
    if (!text(fact.text) || !fact.evidenceIds?.length || !fact.canonicalClaimIds?.length) {
      throw new TypeError(`Grounded sales fact ${fact.id || "unknown"} requires text, Evidence ids and canonical Claim ids.`);
    }
  }
  if (!text(input.opportunity.text)) throw new TypeError("Sales pitch opportunity text is required.");
  if (!text(input.suggestedFirstStep.text)) throw new TypeError("Sales pitch first-step recommendation is required.");

  const opening = pitchOpening(language, businessName);
  const cta = text(input.cta) || defaultCta(language, businessName);
  const segments: CommercialSourceSegment[] = [
    { id: "opening", role: "opening", text: opening, claimClass: "opinion" },
    ...input.observations.map((fact, index) => ({
      id: `observation_${index + 1}`,
      role: "observation" as const,
      text: text(fact.text),
      claimClass: fact.measured ? "measured" as const : "factual" as const,
      evidenceIds: unique(fact.evidenceIds),
      canonicalClaimIds: unique(fact.canonicalClaimIds),
      requiresEvidence: true,
      locked: true,
    })),
    ...(input.competitorDifference ? [{
      id: "competitor_difference",
      role: "competitor-difference" as const,
      text: text(input.competitorDifference.text),
      claimClass: input.competitorDifference.measured ? "measured" as const : "factual" as const,
      evidenceIds: unique(input.competitorDifference.evidenceIds),
      canonicalClaimIds: unique(input.competitorDifference.canonicalClaimIds),
      requiresEvidence: true,
      locked: true,
    }] : []),
    {
      id: "opportunity",
      role: "opportunity",
      text: text(input.opportunity.text),
      claimClass: "recommendation",
      evidenceIds: unique(input.opportunity.evidenceIds || []),
      canonicalClaimIds: unique(input.opportunity.canonicalClaimIds || []),
      requiresEvidence: Boolean(input.opportunity.evidenceIds?.length || input.opportunity.canonicalClaimIds?.length),
    },
    {
      id: "suggested_step",
      role: "suggested-step",
      text: text(input.suggestedFirstStep.text),
      claimClass: "recommendation",
      evidenceIds: unique(input.suggestedFirstStep.evidenceIds || []),
      canonicalClaimIds: unique(input.suggestedFirstStep.canonicalClaimIds || []),
    },
    { id: "cta", role: "cta", text: cta, claimClass: "cta" },
  ];

  const protectedSpans: ProtectedSpan[] = collectCanonicalProtectedSpans({
    businessName: { value: businessName, required: true, sourceRef: input.businessId },
    personNames: input.contactName ? [{ value: text(input.contactName), required: false }] : [],
    sourceQuotes: facts.map((fact) => ({ value: text(fact.text), required: true, sourceRef: fact.id })),
    evidenceIds: unique(facts.flatMap((fact) => fact.evidenceIds)).map((value) => ({ value, required: false })),
    actionIds: unique([input.suggestedFirstStep.actionId || ""]).map((value) => ({ value, required: false })),
  });

  const opportunityIds = unique([input.opportunity.opportunityId || ""]);
  const actionIds = unique([input.suggestedFirstStep.actionId || ""]);
  const evidenceIds = unique([
    ...facts.flatMap((fact) => fact.evidenceIds),
    ...(input.opportunity.evidenceIds || []),
    ...(input.suggestedFirstStep.evidenceIds || []),
  ]);
  const claimIds = unique([
    ...facts.flatMap((fact) => fact.canonicalClaimIds),
    ...(input.opportunity.canonicalClaimIds || []),
    ...(input.suggestedFirstStep.canonicalClaimIds || []),
  ]);

  const brief = buildContentBrief({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    artifactType: "sales-pitch",
    goal: language === "lt" ? `Parengti konkretų, įrodymais pagrįstą pasiūlymą ${businessName}.` : `Prepare a specific, evidence-grounded commercial pitch for ${businessName}.`,
    audience: input.audience,
    language,
    opportunityIds,
    actionIds,
    evidenceIds,
    claimIds,
    keywordIds: input.keywordIds || [],
    competitorIds: input.competitorIds || [],
    requiredFacts: facts.map((fact) => text(fact.text)),
    prohibitedClaims: unique([
      "guaranteed rankings",
      "guaranteed revenue",
      "guaranteed results",
      "garantuotos pozicijos",
      "garantuotos pajamos",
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
    artifactKey: `sales-pitch:${input.businessId}`,
    segments,
    qualityContext: {
      businessSpecificTerms: unique([businessName, input.city || "", ...facts.map((fact) => fact.text)]),
      competitorTerms: input.competitorDifference ? [input.competitorDifference.text] : [],
      cityTerms: input.city ? [input.city] : [],
    },
  };
}

export function createSalesPitchGenerator(definition: SalesPitchDefinition, executor?: CommercialCopyExecutor | null): StructuredCommercialGenerator {
  const language = definition.brief.language.startsWith("lt") ? "lt" : "en";
  const businessNameSpan = definition.brief.protectedSpans.find((span) => span.kind === "business-name");
  const businessName = businessNameSpan?.value || "Business";
  return new StructuredCommercialGenerator({
    artifactType: "sales-pitch",
    segments: definition.segments,
    executor,
    title: () => title(language, businessName),
    subject: () => null,
    additionalRules: [
      "Keep the pitch concise and consultative; do not use fake urgency or invented ROI.",
      "The locked observations are the factual core and must remain verbatim.",
    ],
  });
}
