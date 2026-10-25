import type { CopyQualityContext, ProtectedSpan } from "../types.ts";
import { buildContentBrief } from "../brief-builder.ts";
import { collectCanonicalProtectedSpans } from "../protected-spans.ts";
import {
  StructuredCommercialGenerator,
  type CommercialCopyExecutor,
  type CommercialSourceSegment,
} from "./shared.ts";
import type { GroundedCommercialFact, GroundedCommercialRecommendation } from "./sales-pitch.ts";

export const COLD_EMAIL_GENERATOR_VERSION = "csi-cold-email-v1" as const;

export type BuildColdEmailInput = {
  workspaceId: string;
  businessId: string;
  businessName: string;
  language: string;
  audience: string;
  requestedBy: string;
  observations: GroundedCommercialFact[];
  opportunity: GroundedCommercialRecommendation;
  suggestedFirstStep: GroundedCommercialRecommendation;
  recipientName?: string | null;
  contactId?: string | null;
  city?: string | null;
  cta?: string;
  voiceProfileId?: string | null;
  opportunityIds?: string[];
  competitorIds?: string[];
  prohibitedClaims?: string[];
  now?: () => string;
  idFactory?: () => string;
};

export type ColdEmailDefinition = {
  brief: ReturnType<typeof buildContentBrief>;
  artifactKey: string;
  segments: CommercialSourceSegment[];
  subject: string;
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

export function buildColdEmailDefinition(input: BuildColdEmailInput): ColdEmailDefinition {
  const businessName = text(input.businessName);
  if (!businessName) throw new TypeError("Cold email requires businessName.");
  if (!input.observations.length) throw new TypeError("Cold email requires at least one grounded business-specific observation.");
  for (const fact of input.observations) {
    if (!text(fact.text) || !fact.evidenceIds?.length || !fact.canonicalClaimIds?.length) {
      throw new TypeError(`Grounded cold-email fact ${fact.id || "unknown"} requires text, Evidence ids and canonical Claim ids.`);
    }
  }
  const language = lang(input.language);
  const recipient = text(input.recipientName);
  const greeting = recipient
    ? (language === "lt" ? `Sveiki, ${recipient},` : `Hi ${recipient},`)
    : (language === "lt" ? "Sveiki," : "Hello,");
  const opening = language === "lt"
    ? `Peržiūrėjau ${businessName} ir pastebėjau vieną konkretų dalyką, kurį verta patikrinti.`
    : `I reviewed ${businessName} and noticed one specific area worth checking.`;
  const cta = text(input.cta) || (language === "lt"
    ? `Jei aktualu, galiu atsiųsti trumpą pirmo žingsnio schemą ${businessName}.`
    : `If useful, I can send a short outline of the first step for ${businessName}.`);
  const subject = language === "lt" ? `Trumpa idėja ${businessName}` : `Quick idea for ${businessName}`;

  const segments: CommercialSourceSegment[] = [
    { id: "greeting", role: "greeting", text: greeting, claimClass: "opinion" },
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
    personNames: recipient ? [{ value: recipient, required: true }] : [],
    sourceQuotes: input.observations.map((fact) => ({ value: text(fact.text), required: true, sourceRef: fact.id })),
    evidenceIds: unique(input.observations.flatMap((fact) => fact.evidenceIds)).map((value) => ({ value, required: false })),
    actionIds: unique([input.suggestedFirstStep.actionId || ""]).map((value) => ({ value, required: false })),
  });

  const evidenceIds = unique([
    ...input.observations.flatMap((fact) => fact.evidenceIds),
    ...(input.opportunity.evidenceIds || []),
    ...(input.suggestedFirstStep.evidenceIds || []),
  ]);
  const claimIds = unique([
    ...input.observations.flatMap((fact) => fact.canonicalClaimIds),
    ...(input.opportunity.canonicalClaimIds || []),
    ...(input.suggestedFirstStep.canonicalClaimIds || []),
  ]);

  const brief = buildContentBrief({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    artifactType: "cold-email",
    goal: language === "lt" ? `Parengti trumpą, konkretų ir įrodymais pagrįstą laišką ${businessName}.` : `Prepare a short, specific and evidence-grounded cold email for ${businessName}.`,
    audience: input.audience,
    language,
    opportunityIds: unique([input.opportunity.opportunityId || "", ...(input.opportunityIds || [])]),
    actionIds: unique([input.suggestedFirstStep.actionId || ""]),
    evidenceIds,
    claimIds,
    competitorIds: input.competitorIds || [],
    requiredFacts: input.observations.map((fact) => text(fact.text)),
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
    artifactKey: `cold-email:${input.businessId}:${text(input.contactId) || "general"}`,
    segments,
    subject,
    qualityContext: {
      businessSpecificTerms: unique([businessName, input.city || "", ...input.observations.map((fact) => fact.text)]),
      cityTerms: input.city ? [input.city] : [],
    },
  };
}

export function createColdEmailGenerator(definition: ColdEmailDefinition, executor?: CommercialCopyExecutor | null): StructuredCommercialGenerator {
  return new StructuredCommercialGenerator({
    artifactType: "cold-email",
    segments: definition.segments,
    executor,
    title: () => definition.subject,
    subject: () => definition.subject,
    additionalRules: [
      "Keep the email short, specific, and non-pushy.",
      "Do not invent familiarity, compliments, urgency, results, or metrics.",
      "Use one clear next action.",
      "The locked observation segments must remain verbatim.",
    ],
  });
}
