import type { AuthorityTarget } from "../../types.ts";
import type { CopyQualityContext, ProtectedSpan } from "../types.ts";
import { buildContentBrief } from "../brief-builder.ts";
import { collectCanonicalProtectedSpans } from "../protected-spans.ts";
import { assertAuthorityTargetEligibleForOutreach } from "../adapters/authority-model-adapter.ts";
import {
  StructuredCommercialGenerator,
  type CommercialCopyExecutor,
  type CommercialSourceSegment,
} from "./shared.ts";

export const BACKLINK_OUTREACH_GENERATOR_VERSION = "csi-backlink-outreach-v1" as const;

export type BuildBacklinkOutreachInput = {
  workspaceId: string;
  businessId: string;
  businessName: string;
  language: string;
  audience: string;
  requestedBy: string;
  authorityTarget: AuthorityTarget;
  relationshipReason: string;
  targetAsset: string;
  assetUrl?: string | null;
  contactName?: string | null;
  city?: string | null;
  voiceProfileId?: string | null;
  prohibitedClaims?: string[];
  now?: () => string;
  idFactory?: () => string;
};

export type BacklinkOutreachDefinition = {
  brief: ReturnType<typeof buildContentBrief>;
  artifactKey: string;
  authorityTargetId: string;
  subject: string;
  segments: CommercialSourceSegment[];
  qualityContext: Partial<Omit<CopyQualityContext, "workspaceId" | "businessId" | "artifactId" | "artifactType" | "language">>;
};

const clean = (value: unknown) => String(value ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
const unique = (values: readonly string[]) => [...new Set(values.map(clean).filter(Boolean))];
const lang = (value: string): "lt" | "en" => clean(value).toLowerCase().startsWith("lt") ? "lt" : "en";

export function buildBacklinkOutreachDefinition(input: BuildBacklinkOutreachInput): BacklinkOutreachDefinition {
  const businessName = clean(input.businessName);
  if (!businessName) throw new TypeError("Backlink outreach requires businessName.");
  const target = input.authorityTarget;
  assertAuthorityTargetEligibleForOutreach(target, { workspaceId: input.workspaceId, businessId: input.businessId });

  const publisherName = clean(target.publisherName);
  const relationshipReason = clean(input.relationshipReason);
  const targetAsset = clean(input.targetAsset);
  const assetUrl = clean(input.assetUrl);
  const contactName = clean(input.contactName);
  if (!relationshipReason) throw new TypeError("Backlink outreach requires a specific relationshipReason.");
  if (!targetAsset) throw new TypeError("Backlink outreach requires a specific targetAsset.");

  const language = lang(input.language);
  const greeting = contactName
    ? (language === "lt" ? `Sveiki, ${contactName},` : `Hello ${contactName},`)
    : (language === "lt" ? `Sveiki, ${publisherName} komanda,` : `Hello ${publisherName} team,`);
  const opening = language === "lt"
    ? `Rašau ${businessName} vardu su konkrečia turinio ar partnerystės idėja, kurią siūlome ${publisherName} įvertinti pagal savo redakcinius kriterijus.`
    : `I'm reaching out on behalf of ${businessName} with a specific content or partnership idea for ${publisherName} to evaluate under your own editorial criteria.`;
  const relevance = language === "lt"
    ? `Kodėl tai gali būti aktualu jūsų auditorijai: ${relationshipReason}`
    : `Why it may be relevant to your audience: ${relationshipReason}`;
  const asset = language === "lt"
    ? `Siūlomas resursas: ${targetAsset}${assetUrl ? ` — ${assetUrl}` : ""}`
    : `Suggested resource: ${targetAsset}${assetUrl ? ` — ${assetUrl}` : ""}`;
  const cta = language === "lt"
    ? `Jei tema tinka jūsų auditorijai, ar galėčiau atsiųsti trumpą medžiagos santrauką peržiūrėti?`
    : `If the topic fits your audience, may I send a short outline for you to review?`;
  const boundary = language === "lt"
    ? `Joks patalpinimas nėra laikomas sutartu ar numanomu; sprendimą dėl turinio ir paminėjimo priima tik ${publisherName}.`
    : `No placement is agreed or assumed; ${publisherName} alone decides whether the material is useful enough to mention or reference.`;
  const subject = language === "lt"
    ? `Turinio idėja ${publisherName} — ${businessName}`
    : `Resource idea for ${publisherName} — ${businessName}`;

  const segments: CommercialSourceSegment[] = [
    { id: "greeting", role: "greeting", text: greeting, claimClass: "opinion" },
    { id: "opening", role: "opening", text: opening, claimClass: "opinion" },
    { id: "relevance", role: "opportunity", text: relevance, claimClass: "recommendation" },
    { id: "asset", role: "suggested-step", text: asset, claimClass: "recommendation" },
    { id: "cta", role: "cta", text: cta, claimClass: "cta" },
    { id: "boundary", role: "boundary", text: boundary, claimClass: "opinion", locked: true },
  ];

  const protectedSpans: ProtectedSpan[] = collectCanonicalProtectedSpans({
    businessName: { value: businessName, required: true, sourceRef: input.businessId },
    organizationNames: [{ value: publisherName, required: true, sourceRef: target.id }],
    personNames: contactName ? [{ value: contactName, required: true }] : [],
    urls: assetUrl ? [{ value: assetUrl, required: true }] : [],
  });

  const brief = buildContentBrief({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    artifactType: "backlink-outreach",
    language,
    goal: language === "lt"
      ? `Parengti konkretų, ne manipuliacinį ${businessName} kreipimąsi į kvalifikuotą leidėją ${publisherName}.`
      : `Prepare a specific, non-manipulative outreach message from ${businessName} to qualified publisher ${publisherName}.`,
    audience: input.audience,
    authorityTargetIds: [target.id],
    prohibitedClaims: unique([
      "existing backlink",
      "guaranteed placement",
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
    artifactKey: `backlink-outreach:${input.businessId}:${target.id}`,
    authorityTargetId: target.id,
    subject,
    segments,
    qualityContext: {
      businessSpecificTerms: unique([businessName, publisherName, relationshipReason, targetAsset, input.city || ""]),
      cityTerms: input.city ? [clean(input.city)] : [],
    },
  };
}

export function createBacklinkOutreachGenerator(
  definition: BacklinkOutreachDefinition,
  executor?: CommercialCopyExecutor | null,
): StructuredCommercialGenerator {
  return new StructuredCommercialGenerator({
    artifactType: "backlink-outreach",
    segments: definition.segments,
    executor,
    title: () => definition.subject,
    subject: () => definition.subject,
    additionalRules: [
      "Keep the message concise and specific to this qualified publisher.",
      "Do not invent prior readership, familiarity, compliments, traffic, authority metrics, placements, or relationships.",
      "Do not ask for link exchanges, paid links, do-follow treatment, PBN placement, comment/forum drops, or bulk guest posting.",
      "Keep one clear editorial-review CTA and preserve the no-placement-assumed boundary.",
    ],
  });
}
