import type { AuthorityTarget } from "../../types.ts";
import type { ContentArtifact } from "../types.ts";
import { assertAuthorityTargetEligibleForOutreach } from "./authority-model-adapter.ts";
import { assertOutreachArtifactApprovedForSend, toLegacyOutreachDraftSnapshot } from "./outreach-adapter.ts";

export const AUTHORITY_OUTREACH_ADAPTER_VERSION = "csi-authority-outreach-adapter-v1" as const;

export type AuthorityOutreachDraftSnapshot = ReturnType<typeof toLegacyOutreachDraftSnapshot> & {
  authorityProspectId: string;
  authorityTargetId: string;
  publisherName: string;
  publisherUrl: string;
  contactChannel: string;
  contactValue: string;
  placementState: "not-claimed";
};

function assertArtifactTargetLineage(artifact: ContentArtifact, target: AuthorityTarget): void {
  if (artifact.type !== "backlink-outreach") throw new Error(`Artifact ${artifact.id} is not backlink outreach.`);
  if (artifact.workspaceId !== target.workspaceId || artifact.businessId !== target.businessId) {
    throw new Error("Backlink outreach artifact and authority target belong to different tenant/business scope.");
  }
  if (!artifact.briefSnapshot?.authorityTargetIds?.includes(target.id)) {
    throw new Error(`Backlink outreach artifact ${artifact.id} is not linked to authority target ${target.id}.`);
  }
}

export function toAuthorityOutreachDraftSnapshot(
  artifact: ContentArtifact,
  target: AuthorityTarget,
): AuthorityOutreachDraftSnapshot {
  assertAuthorityTargetEligibleForOutreach(target, { workspaceId: artifact.workspaceId, businessId: artifact.businessId });
  assertArtifactTargetLineage(artifact, target);
  const base = toLegacyOutreachDraftSnapshot(artifact);
  return {
    ...base,
    authorityProspectId: target.authorityProspectId,
    authorityTargetId: target.id,
    publisherName: target.publisherName,
    publisherUrl: target.publisherUrl,
    contactChannel: target.contactChannel,
    contactValue: target.contactValue,
    placementState: "not-claimed",
  };
}

export function assertAuthorityOutreachApprovedForSend(
  artifact: ContentArtifact,
  target: AuthorityTarget,
): void {
  assertAuthorityTargetEligibleForOutreach(target, { workspaceId: artifact.workspaceId, businessId: artifact.businessId });
  assertArtifactTargetLineage(artifact, target);
  assertOutreachArtifactApprovedForSend(artifact);
}
