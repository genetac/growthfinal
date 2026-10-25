/* Pure Final AI Review prerequisite gate. No Chrome APIs: fixture-testable. */
export const FINAL_REVIEW_GATE_CODES = Object.freeze({
  ANALYSIS_INCOMPLETE: 'analysis_incomplete',
  EVIDENCE_NOT_LOCKED: 'evidence_not_locked',
  EVIDENCE_FINGERPRINT_MISSING: 'evidence_fingerprint_missing',
  EVIDENCE_REVISION_MISMATCH: 'evidence_revision_mismatch',
  DUPLICATE_ACTIVE_REVIEW: 'duplicate_active_review',
  ALLOWED: 'allowed'
});

const activeStatuses = new Set(['queued', 'running']);

export function evaluateFinalReviewPrerequisites({
  leadId = '',
  sourceRevision = '',
  analysisLocalCompleted = false,
  evidenceBundle = null,
  activeReviews = [],
  currentJobId = ''
} = {}) {
  const normalizedLeadId = String(leadId || '').trim();
  const normalizedRevision = String(sourceRevision || '').trim();
  if (!analysisLocalCompleted) return { allowed: false, code: FINAL_REVIEW_GATE_CODES.ANALYSIS_INCOMPLETE, message: 'Local analysis is incomplete. Finish the scan before requesting a Final AI Review.' };
  if (!evidenceBundle || String(evidenceBundle.status || '') !== 'locked') return { allowed: false, code: FINAL_REVIEW_GATE_CODES.EVIDENCE_NOT_LOCKED, message: 'Evidence is not locked. Final AI Review requires an immutable evidence bundle.' };
  if (!String(evidenceBundle.payloadSha256 || '').match(/^[a-f0-9]{64}$/i)) return { allowed: false, code: FINAL_REVIEW_GATE_CODES.EVIDENCE_FINGERPRINT_MISSING, message: 'Locked evidence has no valid SHA-256 fingerprint. Final AI Review was not started.' };
  if (String(evidenceBundle.leadId || '') !== normalizedLeadId || String(evidenceBundle.sourceRevision || '') !== normalizedRevision) return { allowed: false, code: FINAL_REVIEW_GATE_CODES.EVIDENCE_REVISION_MISMATCH, message: 'Locked evidence does not match the current lead and source revision. Capture and lock a new bundle before reviewing.' };
  const duplicate = (activeReviews || []).find((job) => (
    String(job?.id || '') !== String(currentJobId || '') &&
    activeStatuses.has(String(job?.status || '')) &&
    String(job?.leadId || '') === normalizedLeadId &&
    String(job?.sourceRevision || '') === normalizedRevision &&
    String(job?.evidenceBundle?.id || '') === String(evidenceBundle.id || '')
  ));
  if (duplicate) return { allowed: false, code: FINAL_REVIEW_GATE_CODES.DUPLICATE_ACTIVE_REVIEW, message: 'A Final AI Review is already queued or running for this locked evidence bundle.', duplicateJobId: duplicate.id };
  return { allowed: true, code: FINAL_REVIEW_GATE_CODES.ALLOWED, message: 'Local analysis is complete and the immutable evidence bundle is locked.' };
}
