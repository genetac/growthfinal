import type {
  ContentArtifactType,
  ContentBrief,
  ProtectedSpan,
} from "./types.ts";

export const CONTENT_BRIEF_BUILDER_VERSION = "csi-content-brief-v1" as const;

export type BuildContentBriefInput = {
  id?: string;
  workspaceId: string;
  businessId: string;
  artifactType: ContentArtifactType;
  goal: string;
  audience: string;
  language: string;
  opportunityIds?: readonly string[];
  actionIds?: readonly string[];
  evidenceIds?: readonly string[];
  claimIds?: readonly string[];
  keywordIds?: readonly string[];
  authorityTargetIds?: readonly string[];
  competitorIds?: readonly string[];
  requiredFacts?: readonly string[];
  prohibitedClaims?: readonly string[];
  protectedSpans?: readonly ProtectedSpan[];
  voiceProfileId?: string | null;
  requestedBy: string;
  now?: () => string;
  idFactory?: () => string;
};

function normalizeText(value: string, label: string): string {
  if (typeof value !== "string") throw new TypeError(`${label} must be a string`);
  const normalized = value.normalize("NFC").trim();
  if (!normalized) throw new TypeError(`${label} is required`);
  return normalized;
}

function unique(values: readonly string[] = []): string[] {
  return [...new Set(values.map((value) => String(value).normalize("NFC").trim()).filter(Boolean))];
}

function normalizeLanguage(language: string): string {
  const normalized = normalizeText(language, "language").toLowerCase().replace("_", "-");
  return normalized.split("-")[0];
}

function normalizeProtectedSpans(spans: readonly ProtectedSpan[] = []): ProtectedSpan[] {
  const ids = new Set<string>();
  const tokens = new Set<string>();
  return spans.map((span, index) => {
    if (!span || typeof span !== "object") throw new TypeError(`protectedSpans[${index}] must be an object`);
    const id = normalizeText(span.id, `protectedSpans[${index}].id`);
    const value = normalizeText(span.value, `protectedSpans[${index}].value`);
    const replacementToken = normalizeText(span.replacementToken, `protectedSpans[${index}].replacementToken`);
    if (ids.has(id)) throw new TypeError(`Duplicate protected span id ${id}`);
    if (tokens.has(replacementToken)) throw new TypeError(`Duplicate protected replacement token ${replacementToken}`);
    ids.add(id);
    tokens.add(replacementToken);
    return {
      ...span,
      id,
      value,
      replacementToken,
      required: Boolean(span.required),
      ...(span.sourceRef ? { sourceRef: span.sourceRef.normalize("NFC").trim() } : {}),
    };
  });
}

export function buildContentBrief(input: BuildContentBriefInput): ContentBrief {
  if (!input || typeof input !== "object") throw new TypeError("Content brief input is required");
  const now = input.now || (() => new Date().toISOString());
  const idFactory = input.idFactory || (() => `brief_${Date.now().toString(36)}`);
  const workspaceId = normalizeText(input.workspaceId, "workspaceId");
  const businessId = normalizeText(input.businessId, "businessId");
  const artifactType = normalizeText(input.artifactType, "artifactType") as ContentArtifactType;
  const goal = normalizeText(input.goal, "goal");
  const audience = normalizeText(input.audience, "audience");
  const language = normalizeLanguage(input.language);
  const requestedBy = normalizeText(input.requestedBy, "requestedBy");
  const protectedSpans = normalizeProtectedSpans(input.protectedSpans || []);

  const requiredFacts = unique(input.requiredFacts);
  const prohibitedClaims = unique(input.prohibitedClaims);
  const collisions = requiredFacts.filter((fact) => prohibitedClaims.includes(fact));
  if (collisions.length) {
    throw new TypeError(`The same statement cannot be both required and prohibited: ${collisions.join(", ")}`);
  }

  return {
    id: normalizeText(input.id || idFactory(), "brief id"),
    workspaceId,
    businessId,
    artifactType,
    goal,
    audience,
    language,
    opportunityIds: unique(input.opportunityIds),
    actionIds: unique(input.actionIds),
    evidenceIds: unique(input.evidenceIds),
    claimIds: unique(input.claimIds),
    keywordIds: unique(input.keywordIds),
    authorityTargetIds: unique(input.authorityTargetIds),
    competitorIds: unique(input.competitorIds),
    requiredFacts,
    prohibitedClaims,
    protectedSpans,
    voiceProfileId: input.voiceProfileId ? normalizeText(input.voiceProfileId, "voiceProfileId") : null,
    requestedBy,
    createdAt: now(),
  };
}

export function validateBriefScope(
  brief: ContentBrief,
  scope: { workspaceId: string; businessId: string },
): void {
  if (brief.workspaceId !== scope.workspaceId) throw new Error("Content brief belongs to another workspace.");
  if (brief.businessId !== scope.businessId) throw new Error("Content brief belongs to another business.");
}
