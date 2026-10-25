import type { CanonicalEvidenceInput } from "./canonical-evidence";

export const VERIFICATION_ENGINE_VERSION = "9.32" as const;
export const VERIFICATION_BOUNDARY =
  "v9.32 verifies implementation postconditions independently from the execution response. VERIFIED requires a fresh post-execution observation that satisfies every required deterministic check. Operator notes and execution success alone cannot verify a postcondition. Longer-term business/search outcomes remain separate measurements and are not treated as causal proof.";

export type VerificationReceiptStatus = "pending" | "verified" | "failed" | "inconclusive";
export type VerificationCheckState = "pass" | "fail" | "unknown" | "not-applicable";
export type VerificationObservationKind =
  | "managed-site-state"
  | "wordpress-post"
  | "gbp-local-post"
  | "gbp-review"
  | "public-website"
  | "manual-unverifiable"
  | "unsupported";

export type VerificationCheck = {
  id: string;
  label: string;
  state: VerificationCheckState;
  required: boolean;
  expected: unknown;
  observed: unknown;
  note: string;
};

export type VerificationBlueprint = {
  schemaVersion: 1;
  engineVersion: typeof VERIFICATION_ENGINE_VERSION;
  receiptId: string;
  workflowId: string;
  actionId: string;
  actionContractHash: string;
  authorizationSnapshotHash: string;
  connectorId: string;
  verifierType: VerificationObservationKind;
  verificationPlan: Record<string, unknown>;
  expectedPostcondition: Record<string, unknown>;
  measurementPlan: Record<string, unknown>;
  boundary: string;
};

export type VerificationEvaluation = {
  status: VerificationReceiptStatus;
  requiredCheckCount: number;
  passedRequiredCheckCount: number;
  failedRequiredCheckCount: number;
  unknownRequiredCheckCount: number;
  checks: VerificationCheck[];
  note: string;
};

function text(value: unknown) {
  return String(value ?? "").trim();
}

export function resolveVerificationObservationKind(input: {
  connectorId: string;
  actionType: string;
  verificationPlan?: Record<string, unknown>;
}): VerificationObservationKind {
  if (input.connectorId === "growth-os-managed-site") return "managed-site-state";
  if (input.connectorId === "wordpress" && (input.actionType === "website.post.draft.create" || text(input.verificationPlan?.method).toLowerCase() === "wordpress-rest-exact" || input.actionType === "website.wordpress.rollback")) return "wordpress-post";
  if (input.connectorId === "google-business-profile" && input.actionType === "gbp.post.publish") return "gbp-local-post";
  if (input.connectorId === "google-business-profile" && input.actionType === "gbp.review.reply.publish") return "gbp-review";
  const method = text(input.verificationPlan?.method).toLowerCase();
  if (input.connectorId === "manual-operator" && [
    "rerun-surgical-website-evidence",
    "publish-and-run-surgical-website-evidence",
  ].includes(method)) return "public-website";
  if (input.connectorId === "manual-operator") return "manual-unverifiable";
  return "unsupported";
}

export function createVerificationBlueprint(input: {
  businessId: string;
  workflowId: string;
  actionId: string;
  actionType: string;
  actionContractHash: string;
  authorizationSnapshotHash: string;
  connectorId: string;
  verificationPlan?: Record<string, unknown>;
  measurementPlan?: Record<string, unknown>;
}): VerificationBlueprint {
  const verificationPlan = input.verificationPlan && typeof input.verificationPlan === "object" ? structuredClone(input.verificationPlan) : {};
  const lockedMeasurementPlan = input.measurementPlan && typeof input.measurementPlan === "object" ? structuredClone(input.measurementPlan) : {};
  const verifierType = resolveVerificationObservationKind({ connectorId: input.connectorId, actionType: input.actionType, verificationPlan });
  return {
    schemaVersion: 1,
    engineVersion: VERIFICATION_ENGINE_VERSION,
    receiptId: `verification:${input.businessId}:${input.workflowId}:${input.actionContractHash.slice(0, 20)}`,
    workflowId: input.workflowId,
    actionId: input.actionId,
    actionContractHash: input.actionContractHash,
    authorizationSnapshotHash: input.authorizationSnapshotHash,
    connectorId: input.connectorId,
    verifierType,
    verificationPlan,
    expectedPostcondition: {
      method: text(verificationPlan.method),
      rule: text(verificationPlan.rule),
      success: text(verificationPlan.success),
      releaseId: text(verificationPlan.releaseId),
      sourceWorkflowId: text(verificationPlan.sourceWorkflowId),
      sourceActionId: text(verificationPlan.sourceActionId),
      sourceReleaseId: text(verificationPlan.sourceReleaseId),
      targetReleaseId: text(verificationPlan.targetReleaseId),
      targetWebsiteRevisionId: text(verificationPlan.targetWebsiteRevisionId),
    },
    measurementPlan: {
      ...lockedMeasurementPlan,
      immediate: text(verificationPlan.immediate),
      delayed: text(verificationPlan.delayed),
      causality: text(verificationPlan.causality),
    },
    boundary: VERIFICATION_BOUNDARY,
  };
}

export function evaluateVerificationChecks(checks: VerificationCheck[]): VerificationEvaluation {
  const required = checks.filter((check) => check.required);
  const failed = required.filter((check) => check.state === "fail");
  const unknown = required.filter((check) => check.state === "unknown");
  const passed = required.filter((check) => check.state === "pass");
  let status: VerificationReceiptStatus;
  if (!required.length) status = "inconclusive";
  else if (failed.length) status = "failed";
  else if (unknown.length) status = "inconclusive";
  else if (passed.length === required.length) status = "verified";
  else status = "inconclusive";
  return {
    status,
    requiredCheckCount: required.length,
    passedRequiredCheckCount: passed.length,
    failedRequiredCheckCount: failed.length,
    unknownRequiredCheckCount: unknown.length,
    checks,
    note:
      status === "verified"
        ? "Every required deterministic postcondition check passed against a fresh observation."
        : status === "failed"
          ? "At least one required deterministic postcondition check failed against the fresh observation."
          : "The available post-execution observation cannot prove every required postcondition. No verification claim is made.",
  };
}

export function verificationEvidenceClaims(input: {
  receipt: Record<string, unknown>;
  attempt?: Record<string, unknown>;
  sourceEvidenceIds?: string[];
  observedAt: string;
}): CanonicalEvidenceInput[] {
  const workflowId = text(input.receipt.workflowId);
  const actionId = text(input.receipt.actionId);
  const receiptId = text(input.receipt.id || input.receipt.receiptId);
  const status = text(input.receipt.status) || "pending";
  const provider = "growth-os-verification-engine";
  const evidenceIds = Array.from(new Set((input.sourceEvidenceIds || []).map(String).filter(Boolean)));
  const claims: CanonicalEvidenceInput[] = [
    {
      field: "verification.receipt",
      value: input.receipt,
      provenance: "calculated",
      qualityState: status === "verified" || status === "failed" ? "verified" : status === "inconclusive" ? "supported" : "unknown",
      provider,
      observedAt: input.observedAt,
      scope: { receiptId, workflowId, actionId, engineVersion: VERIFICATION_ENGINE_VERSION },
      evidenceIds,
      note: VERIFICATION_BOUNDARY,
    },
  ];
  if (input.attempt) {
    claims.push({
      field: "verification.attempt",
      value: input.attempt,
      provenance: "calculated",
      qualityState: status === "verified" || status === "failed" ? "verified" : "supported",
      provider,
      observedAt: input.observedAt,
      scope: { receiptId, workflowId, actionId, attemptNumber: Number(input.attempt.attemptNumber || 0) },
      evidenceIds,
      note: "Fresh post-execution verification attempt. It is separate from the workflow execution response.",
    });
  }
  return claims;
}
