export const EXECUTION_ADAPTER_VERSION = "9.47" as const;

export type ExecutionAdapterPlan = {
  connectorId: string;
  actionType: string;
  operation:
    | "manual-handoff"
    | "managed-release-prepare"
    | "managed-release-activate"
    | "managed-release-rollback"
    | "wordpress-draft-publish"
    | "wordpress-content-mutate"
    | "wordpress-content-rollback"
    | "gbp-post-publish"
    | "gbp-review-reply-publish"
    | "unsupported";
  supported: boolean;
  externalEffect: boolean;
  retrySafety: "safe-auto" | "reconcile-required" | "manual";
  requiredRefs: string[];
  reason: string;
};

const record = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

export function resolveExecutionAdapterPlan(
  connectorId: string,
  actionType: string,
  implementationValue: Record<string, unknown> = {},
): ExecutionAdapterPlan {
  const implementation = record(implementationValue);
  if (connectorId === "manual-operator") {
    return { connectorId, actionType, operation: "manual-handoff", supported: true, externalEffect: false, retrySafety: "manual", requiredRefs: [], reason: "Human operator handoff only; no external connector call is made by Growth OS." };
  }
  if (connectorId === "growth-os-managed-site") {
    if (actionType === "website.release.prepare") return { connectorId, actionType, operation: "managed-release-prepare", supported: true, externalEffect: false, retrySafety: "safe-auto", requiredRefs: ["websiteRevisionId"], reason: "Adapts the existing prepareManagedSiteRelease() path; no public route changes during prepare." };
    if (actionType === "website.release.activate") return { connectorId, actionType, operation: "managed-release-activate", supported: true, externalEffect: true, retrySafety: "safe-auto", requiredRefs: ["releaseId"], reason: "Adapts the existing governed activateManagedSiteRelease() path for an already approved immutable release." };
    if (actionType === "website.release.rollback") return { connectorId, actionType, operation: "managed-release-rollback", supported: true, externalEffect: true, retrySafety: "safe-auto", requiredRefs: ["sourceWorkflowId", "sourceActionId", "sourceReleaseId", "targetReleaseId"], reason: "Adapts the governed v9.35 rollback path with an exact source workflow/action, active source release and immutable restore target. Idempotent replay returns the prior rollback-created release." };
  }
  if (connectorId === "wordpress") {
    if (actionType === "website.post.draft.create" && String(implementation.kind || "") !== "wordpress-content-mutation") {
      return { connectorId, actionType, operation: "wordpress-draft-publish", supported: true, externalEffect: true, retrySafety: "reconcile-required", requiredRefs: ["deliveryJobId"], reason: "Adapts the legacy exact approved WordPress delivery job. Network ambiguity requires reconciliation before retry to avoid duplicate drafts." };
    }
    if (String(implementation.kind || "") === "wordpress-content-mutation" && ["create", "update"].includes(String(implementation.mode || ""))) {
      return { connectorId, actionType, operation: "wordpress-content-mutate", supported: true, externalEffect: true, retrySafety: "reconcile-required", requiredRefs: [], reason: "Executes the exact hash-locked WordPress page/post mutation, including capability-proven REST/meta fields and rights-confirmed media bindings. Existing-resource updates enforce a precondition fingerprint and refuse concurrent overwrites; ambiguous network outcomes require reconciliation before retry." };
    }
    if (actionType === "website.wordpress.rollback" && String(implementation.kind || "") === "wordpress-content-rollback" && String(implementation.mode || "") === "rollback") {
      return { connectorId, actionType, operation: "wordpress-content-rollback", supported: true, externalEffect: true, retrySafety: "reconcile-required", requiredRefs: [], reason: "Restores the exact locked pre-change WordPress snapshot only while the live object still matches the source execution result; ambiguous external writes require reconciliation before retry." };
    }
  }
  if (connectorId === "google-business-profile" && actionType === "gbp.post.publish") {
    return { connectorId, actionType, operation: "gbp-post-publish", supported: true, externalEffect: true, retrySafety: "reconcile-required", requiredRefs: ["deliveryJobId"], reason: "Adapts the existing approved Google Business Profile delivery job. Ambiguous network failures are never blindly retried." };
  }
  if (connectorId === "google-business-profile" && actionType === "gbp.review.reply.publish") {
    return { connectorId, actionType, operation: "gbp-review-reply-publish", supported: true, externalEffect: true, retrySafety: "reconcile-required", requiredRefs: ["profileReviewId"], reason: "Adapts the existing exact approved review-reply path. Ambiguous external publication requires reconciliation before retry." };
  }
  return { connectorId, actionType, operation: "unsupported", supported: false, externalEffect: false, retrySafety: "manual", requiredRefs: [], reason: "No governed execution adapter exists for this exact connector/action/implementation contract. Keep the workflow as a durable human handoff." };
}
