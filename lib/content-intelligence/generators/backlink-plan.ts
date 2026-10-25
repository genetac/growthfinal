import type { AuthorityTarget, GrowthBlueprintAuthorityOpportunity } from "../../types.ts";
import type { CopyQualityContext, ProtectedSpan } from "../types.ts";
import { buildContentBrief } from "../brief-builder.ts";
import { collectCanonicalProtectedSpans } from "../protected-spans.ts";
import { adaptAuthorityTargets, type CanonicalAuthorityPlanRow } from "../adapters/authority-model-adapter.ts";
import {
  StructuredCommercialGenerator,
  type CommercialCopyExecutor,
  type CommercialSourceSegment,
} from "./shared.ts";

export const BACKLINK_PLAN_GENERATOR_VERSION = "csi-backlink-plan-v1" as const;

export type BuildBacklinkPlanInput = {
  workspaceId: string;
  businessId: string;
  businessName: string;
  language: string;
  audience: string;
  requestedBy: string;
  authorityTargets: AuthorityTarget[];
  blueprintOpportunities?: GrowthBlueprintAuthorityOpportunity[];
  businessWebsite?: string | null;
  city?: string | null;
  voiceProfileId?: string | null;
  prohibitedClaims?: string[];
  now?: () => string;
  idFactory?: () => string;
};

export type BacklinkPlanDefinition = {
  brief: ReturnType<typeof buildContentBrief>;
  artifactKey: string;
  rows: CanonicalAuthorityPlanRow[];
  segments: CommercialSourceSegment[];
  qualityContext: Partial<Omit<CopyQualityContext, "workspaceId" | "businessId" | "artifactId" | "artifactType" | "language">>;
};

const clean = (value: unknown) => String(value ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
const unique = (values: readonly string[]) => [...new Set(values.map(clean).filter(Boolean))];
const lang = (value: string): "lt" | "en" => clean(value).toLowerCase().startsWith("lt") ? "lt" : "en";
const isUrl = (value: string) => /^https?:\/\//i.test(value);

function qualificationSummary(row: CanonicalAuthorityPlanRow): string {
  const checks = Object.entries(row.qualification)
    .map(([key, value]) => `${key}=${value ? "PASS" : "PENDING"}`)
    .join(", ");
  return `Status: ${row.status.toUpperCase()} | Risk: ${row.risk.toUpperCase()} | Outreach eligibility: ${row.outreachEligible ? "ELIGIBLE" : "NOT_ELIGIBLE"} | ${checks}`;
}

export function buildBacklinkPlanDefinition(input: BuildBacklinkPlanInput): BacklinkPlanDefinition {
  const businessName = clean(input.businessName);
  if (!businessName) throw new TypeError("Backlink plan requires businessName.");
  const language = lang(input.language);
  const rows = adaptAuthorityTargets({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    targets: input.authorityTargets,
    blueprintOpportunities: input.blueprintOpportunities,
    defaultDestination: input.businessWebsite,
  });

  const segments: CommercialSourceSegment[] = [{
    id: "opening",
    role: "opening",
    text: language === "lt"
      ? `${businessName} autoriteto ir nuorodų planas remiasi tik kanoniniu leidėjų kvalifikavimo srautu; kandidatas nėra atgalinė nuoroda, o kvalifikacija nėra patalpintos nuorodos įrodymas.`
      : `${businessName}'s authority and backlink plan uses only the canonical publisher-qualification workflow; a candidate is not a backlink and qualification is not placement evidence.`,
    claimClass: "opinion",
  }];

  for (const [index, row] of rows.entries()) {
    const prefix = `authority_${index + 1}`;
    segments.push({
      id: `${prefix}_publisher`, role: "plan-item",
      text: `Publisher: ${row.publisherName} | URL: ${row.publisherUrl} | Type: ${row.opportunityType} | Source: ${row.discoverySource}`,
      claimClass: "opinion", locked: true,
    });
    segments.push({
      id: `${prefix}_qualification`, role: "boundary", text: qualificationSummary(row),
      claimClass: "opinion", locked: true,
    });
    segments.push({
      id: `${prefix}_relevance`, role: "plan-item", text: `Relevance: ${row.relevance}`,
      claimClass: "recommendation", locked: true,
    });
    segments.push({
      id: `${prefix}_destination`, role: "plan-item", text: `Recommended destination: ${row.recommendedDestination}`,
      claimClass: "recommendation", locked: true,
    });
    segments.push({
      id: `${prefix}_angle`, role: "plan-item", text: `Content / relationship angle: ${row.contentAngle}`,
      claimClass: "recommendation", locked: true,
    });
    segments.push({
      id: `${prefix}_next`, role: "suggested-step", text: `Manual next step: ${row.manualNextStep}`,
      claimClass: "recommendation", locked: true,
    });
    segments.push({
      id: `${prefix}_measurement`, role: "measurement",
      text: `Authority metrics: NOT_MEASURED unless separately supplied by a measured provider. Evidence state: ${row.evidenceState}.`,
      claimClass: "opinion", locked: true,
    });
    segments.push({
      id: `${prefix}_boundary`, role: "boundary", text: row.boundary,
      claimClass: "opinion", locked: true,
    });
  }

  const rendered = segments.map((segment) => segment.text).join("\n\n");
  const urls = unique(rows.flatMap((row) => [row.publisherUrl, row.recommendedDestination]))
    .filter((value) => isUrl(value) && rendered.includes(value));
  const publisherNames = unique(rows.map((row) => row.publisherName));
  const protectedSpans: ProtectedSpan[] = collectCanonicalProtectedSpans({
    businessName: { value: businessName, required: true, sourceRef: input.businessId },
    organizationNames: publisherNames.map((value) => ({ value, required: true })),
    urls: urls.map((value) => ({ value, required: true })),
    metrics: [{ value: "NOT_MEASURED", required: true, sourceRef: "authority-measurement-boundary" }],
  });

  const brief = buildContentBrief({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    artifactType: "backlink-plan",
    language,
    goal: language === "lt"
      ? `Parengti teisėtą, kvalifikavimu ir realiu aktualumu pagrįstą ${businessName} autoriteto įgijimo planą.`
      : `Prepare a legitimate, qualification-led authority acquisition plan for ${businessName}.`,
    audience: input.audience,
    authorityTargetIds: rows.map((row) => row.authorityTargetId),
    opportunityIds: rows.map((row) => row.id),
    prohibitedClaims: unique([
      "existing backlink without placement evidence",
      "guaranteed backlink",
      "guaranteed rankings",
      "guaranteed traffic",
      "link exchange",
      "private blog network",
      "dofollow requirement",
      "paid backlink",
      "garantuota atgalinė nuoroda",
      "apsikeitimas nuorodomis",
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
    artifactKey: `backlink-plan:${input.businessId}`,
    rows,
    segments,
    qualityContext: {
      businessSpecificTerms: unique([businessName, input.city || "", ...publisherNames, ...rows.map((row) => row.opportunityType)]),
      cityTerms: input.city ? [clean(input.city)] : [],
    },
  };
}

export function createBacklinkPlanGenerator(
  definition: BacklinkPlanDefinition,
  executor?: CommercialCopyExecutor | null,
): StructuredCommercialGenerator {
  const language = definition.brief.language.startsWith("lt") ? "lt" : "en";
  const businessName = definition.brief.protectedSpans.find((span) => span.kind === "business-name")?.value || "Business";
  return new StructuredCommercialGenerator({
    artifactType: "backlink-plan",
    segments: definition.segments,
    executor,
    title: () => language === "lt" ? `${businessName} autoriteto / nuorodų planas` : `${businessName} authority / backlink plan`,
    subject: () => null,
    additionalRules: [
      "Do not change publisher qualification state, target URLs, measurement boundaries, or outreach eligibility.",
      "Never claim a backlink, citation, mention or placement exists until a verified placement record exists.",
      "Do not propose paid links, link exchanges, PBNs, do-follow requirements, comment/forum drops, or scaled guest-post schemes.",
      "Treat NOT_MEASURED as an explicit boundary, not as zero.",
    ],
  });
}
