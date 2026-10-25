import type { ContentArtifact } from "../types.ts";

export const CONTENT_OUTREACH_ADAPTER_VERSION = "csi-outreach-adapter-v1" as const;

export type LegacyOutreachDraftSnapshot = {
  contentArtifactId: string;
  workspaceId: string;
  businessId: string;
  subject: string;
  body: string;
  requiresHumanReview: boolean;
};

function assertEmailArtifact(artifact: ContentArtifact): void {
  if (!["cold-email", "follow-up-email", "backlink-outreach"].includes(artifact.type)) {
    throw new Error(`Artifact ${artifact.id} is ${artifact.type}, not an outreach email artifact.`);
  }
  if (!artifact.subject?.trim()) throw new Error(`Outreach artifact ${artifact.id} has no subject.`);
  if (!artifact.bodyText.trim()) throw new Error(`Outreach artifact ${artifact.id} has no body.`);
}

/**
 * Creates the exact immutable payload that an existing outreach_drafts row may snapshot.
 * This operation never approves or sends anything.
 */
export function toLegacyOutreachDraftSnapshot(artifact: ContentArtifact): LegacyOutreachDraftSnapshot {
  assertEmailArtifact(artifact);
  if (["blocked", "rejected", "superseded"].includes(artifact.status)) {
    throw new Error(`Outreach artifact ${artifact.id} is ${artifact.status} and cannot enter the outreach draft lifecycle.`);
  }
  return {
    contentArtifactId: artifact.id,
    workspaceId: artifact.workspaceId,
    businessId: artifact.businessId,
    subject: artifact.subject!.trim(),
    body: artifact.bodyText,
    requiresHumanReview: artifact.status === "review",
  };
}

/** External send remains L3 / approval-gated. */
export function assertOutreachArtifactApprovedForSend(artifact: ContentArtifact): void {
  assertEmailArtifact(artifact);
  if (artifact.status !== "approved") {
    throw new Error(`Outreach artifact ${artifact.id} must be approved before external send; current status is ${artifact.status}.`);
  }
}
