/* Canonical event registry — Phase A.1 contract freeze. */
export const EVENT_TYPES = Object.freeze({
  LEAD_CAPTURED: 'lead.captured',
  EVIDENCE_CAPTURED: 'evidence.captured',
  ANALYSIS_LOCAL_COMPLETED: 'analysis.local_completed',
  EVIDENCE_BUNDLE_LOCKED: 'evidence.bundle_locked',
  FINAL_REVIEW_REQUESTED: 'final_review.requested',
  FINAL_REVIEW_STARTED: 'final_review.started',
  FINAL_REVIEW_COMPLETED: 'final_review.completed',
  FINAL_REVIEW_FAILED: 'final_review.failed',
  FINAL_REVIEW_CANCELLED: 'final_review.cancelled',
  FINAL_REVIEW_PAUSED: 'final_review.paused',
  FINAL_REVIEW_REJECTED_PRECONDITION: 'final_review.rejected_precondition',
  FACT_PROPOSED: 'approved_fact.proposed',
  FACT_APPROVED: 'approved_fact.approved',
  FACT_REVOKED: 'approved_fact.revoked',
  ARTIFACT_CREATED: 'artifact.created',
  OUTBOX_QUEUED: 'outbox.queued',
  DELIVERY_ATTEMPTED: 'delivery.attempted',
  PROVIDER_QUERY_REQUESTED: 'provider_query.requested',
  PROVIDER_QUERY_COMPLETED: 'provider_query.completed',
  RECOVERY_CHECKPOINT_CREATED: 'recovery_checkpoint.created',
  AUDIT_RECORDED: 'audit.recorded',
  BUSINESS_OUTCOME_RECORDED: 'business.outcome.recorded',
  BUSINESS_OUTCOME_VOIDED: 'business.outcome.voided',
  BUSINESS_OUTCOME_SUMMARY_UPDATED: 'business.outcome.summary_updated'
});

export const LEGACY_EVENT_ALIASES = Object.freeze({
  lead_created: EVENT_TYPES.LEAD_CAPTURED,
  evidence_added: EVENT_TYPES.EVIDENCE_CAPTURED,
  fact_approved: EVENT_TYPES.FACT_APPROVED,
  fact_revoked: EVENT_TYPES.FACT_REVOKED,
  ai_requested: EVENT_TYPES.FINAL_REVIEW_REQUESTED,
  ai_completed: EVENT_TYPES.FINAL_REVIEW_COMPLETED,
  artifact_created: EVENT_TYPES.ARTIFACT_CREATED,
  message_queued: EVENT_TYPES.OUTBOX_QUEUED,
  delivery_attempted: EVENT_TYPES.DELIVERY_ATTEMPTED,
  provider_query_started: EVENT_TYPES.PROVIDER_QUERY_REQUESTED,
  provider_query_completed: EVENT_TYPES.PROVIDER_QUERY_COMPLETED,
  recovery_checkpoint_created: EVENT_TYPES.RECOVERY_CHECKPOINT_CREATED,
  audit_logged: EVENT_TYPES.AUDIT_RECORDED,
  // Lead Desk operator actions (v9.5.8.6 B0 fix — see plan §C.1.3).
  // These were previously emitted by lead-desk.js but absent from the registry,
  // silently dropping audit entries on every call-log and workflow-save.
  // Map them to audit.recorded so they enter the canonical ledger; callers
  // should pass payload: { action: 'call_logged' | 'workflow_updated', ... }
  // so the specific action is preserved in the audit metadata.
  call_logged: EVENT_TYPES.AUDIT_RECORDED,
  workflow_updated: EVENT_TYPES.AUDIT_RECORDED
});

export const FINAL_REVIEW_EVENT_FLOW = Object.freeze([
  EVENT_TYPES.ANALYSIS_LOCAL_COMPLETED,
  EVENT_TYPES.EVIDENCE_BUNDLE_LOCKED,
  EVENT_TYPES.FINAL_REVIEW_REQUESTED,
  EVENT_TYPES.FINAL_REVIEW_STARTED,
  EVENT_TYPES.FINAL_REVIEW_COMPLETED
]);

export function normalizeEventType(type) {
  const raw = String(type || '').trim();
  return LEGACY_EVENT_ALIASES[raw] || raw;
}

export function isKnownEventType(type) {
  return Object.values(EVENT_TYPES).includes(normalizeEventType(type));
}

export function validateEventType(type) {
  const normalized = normalizeEventType(type);
  if (!isKnownEventType(normalized)) throw new Error(`Unknown canonical event type: ${String(type || '(missing)')}`);
  return normalized;
}
