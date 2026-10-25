import type { AuthorityTarget } from "../types";
import type { ArtifactModelSelection } from "./types";
import { ContentArtifactEngine } from "./artifact-engine";
import { createD1ContentIntelligenceRepositories } from "./d1-repositories";
import { buildGroundingContextFromCanonicalRows } from "./canonical-grounding";
import {
  buildBacklinkOutreachDefinition,
  createBacklinkOutreachGenerator,
} from "./generators/backlink-outreach";
import { toLegacyOutreachDraftSnapshot, type LegacyOutreachDraftSnapshot } from "./adapters/outreach-adapter";

export const OUTREACH_ENGINE_BRIDGE_VERSION = "blocker2-outreach-engine-bridge-v1" as const;

// Keyless recorded model selection (BLOCKER 2 slice): the StructuredCommercial
// generators compose deterministically in-process; no provider key or network
// call is involved. Names are recorded for provenance/observability only.
export const ENGINE_MODEL_SELECTION: ArtifactModelSelection = {
  generatorModel: "deterministic-composer:csi-backlink-outreach-v1",
  validatorModel: "structured-quality-gates:csi-v1",
  validationIndependent: false,
  generationFallbackChain: ["deterministic-composer:csi-backlink-outreach-v1"],
  validationFallbackChain: ["structured-quality-gates:csi-v1"],
  reasons: [
    "BLOCKER-2 engine slice: keyless deterministic composition through the grounded ContentArtifactEngine",
  ],
};

export type EngineOutreachInput = {
  workspaceId: string;
  businessId: string;
  businessName: string;
  city?: string | null;
  language: string;
  audience: string;
  requestedBy: string;
  target: AuthorityTarget;
  relationshipReason: string;
  targetAsset: string;
  assetUrl?: string | null;
  contactName?: string | null;
  now?: () => string;
  idFactory?: () => string;
};

/**
 * BLOCKER 2 slice: generate ONE engine-backed backlink-outreach artifact and
 * return the exact immutable payload an outreach_drafts row may snapshot
 * (content_artifact_id set — the previously dead column).
 *
 * Grounding runs against the business's real canonical evidence rows; the
 * engine's protected-span and quality gates apply in full. The artifact is
 * persisted through the D1 content repositories before the legacy snapshot is
 * produced, so outreach drafts reference a real, inspectable artifact.
 */
export async function generateEngineBacklinkOutreachArtifact(
  input: EngineOutreachInput,
): Promise<LegacyOutreachDraftSnapshot> {
  const definition = buildBacklinkOutreachDefinition({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    businessName: input.businessName,
    language: input.language,
    audience: input.audience,
    requestedBy: input.requestedBy,
    authorityTarget: input.target,
    relationshipReason: input.relationshipReason,
    targetAsset: input.targetAsset,
    assetUrl: input.assetUrl,
    contactName: input.contactName,
    city: input.city ?? null,
    now: input.now,
    idFactory: input.idFactory,
  });

  const groundingContext = await buildGroundingContextFromCanonicalRows({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    subject: input.businessName,
  });

  const engine = new ContentArtifactEngine({
    repositories: createD1ContentIntelligenceRepositories(),
    generator: createBacklinkOutreachGenerator(definition),
  });

  const result = await engine.generate({
    brief: definition.brief,
    groundingContext,
    artifactKey: definition.artifactKey,
    sourceEntityType: "authority-target",
    sourceEntityId: input.target.id,
    modelSelection: { ...ENGINE_MODEL_SELECTION },
    requireIndependentValidation: false,
    qualityContext: definition.qualityContext,
    now: input.now,
    idFactory: input.idFactory,
  });

  return toLegacyOutreachDraftSnapshot(result.artifact);
}

export { buildGroundingContextFromCanonicalRows };
