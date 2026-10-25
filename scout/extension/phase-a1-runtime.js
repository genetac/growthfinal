/*
 * Phase A.1 classic worker bridge.
 *
 * background.js remains a classic MV3 service worker in this release because
 * its legacy source contains duplicate top-level declarations that cannot be
 * made an ES module safely without the Phase A.2 module-boundary cleanup.
 * This bridge exposes the same frozen contracts/gate to that worker without
 * loading a second module system at runtime.
 */
(() => {
  const CONTRACT_VERSION = '1.0.0';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const recordTypes = new Set(['Lead','EvidenceItem','EvidenceBundle','ApprovedFact','Artifact','AIGenerationRequest','AIGenerationResult','IntakeEvent','OutboxMessage','DeliveryAttempt','ProviderQuery','ProviderConnection','ResearchRun','SERPSnapshot','KeywordMetric','SearchConsoleMetric','CompetitorCandidate','ApprovedCompetitor','CompetitorProfile','BacklinkSnapshot','KeywordCluster','PageTarget','RecoveryCheckpoint','AuditEvent']);
  const EVENT_TYPES = Object.freeze({
    LEAD_CAPTURED: 'lead.captured', EVIDENCE_CAPTURED: 'evidence.captured', ANALYSIS_LOCAL_COMPLETED: 'analysis.local_completed', EVIDENCE_BUNDLE_LOCKED: 'evidence.bundle_locked', FINAL_REVIEW_REQUESTED: 'final_review.requested', FINAL_REVIEW_STARTED: 'final_review.started', FINAL_REVIEW_COMPLETED: 'final_review.completed', FINAL_REVIEW_FAILED: 'final_review.failed', FINAL_REVIEW_CANCELLED: 'final_review.cancelled', FINAL_REVIEW_PAUSED: 'final_review.paused', FINAL_REVIEW_REJECTED_PRECONDITION: 'final_review.rejected_precondition', FACT_PROPOSED: 'approved_fact.proposed', FACT_APPROVED: 'approved_fact.approved', FACT_REVOKED: 'approved_fact.revoked', ARTIFACT_CREATED: 'artifact.created', OUTBOX_QUEUED: 'outbox.queued', DELIVERY_ATTEMPTED: 'delivery.attempted', PROVIDER_QUERY_REQUESTED: 'provider_query.requested', PROVIDER_QUERY_COMPLETED: 'provider_query.completed', RECOVERY_CHECKPOINT_CREATED: 'recovery_checkpoint.created', AUDIT_RECORDED: 'audit.recorded', BUSINESS_OUTCOME_RECORDED: 'business.outcome.recorded', BUSINESS_OUTCOME_VOIDED: 'business.outcome.voided', BUSINESS_OUTCOME_SUMMARY_UPDATED: 'business.outcome.summary_updated'
  });
  const LEGACY_EVENT_ALIASES = Object.freeze({ lead_created: EVENT_TYPES.LEAD_CAPTURED, evidence_added: EVENT_TYPES.EVIDENCE_CAPTURED, fact_approved: EVENT_TYPES.FACT_APPROVED, fact_revoked: EVENT_TYPES.FACT_REVOKED, ai_requested: EVENT_TYPES.FINAL_REVIEW_REQUESTED, ai_completed: EVENT_TYPES.FINAL_REVIEW_COMPLETED, artifact_created: EVENT_TYPES.ARTIFACT_CREATED, message_queued: EVENT_TYPES.OUTBOX_QUEUED, delivery_attempted: EVENT_TYPES.DELIVERY_ATTEMPTED, provider_query_started: EVENT_TYPES.PROVIDER_QUERY_REQUESTED, provider_query_completed: EVENT_TYPES.PROVIDER_QUERY_COMPLETED, recovery_checkpoint_created: EVENT_TYPES.RECOVERY_CHECKPOINT_CREATED, audit_logged: EVENT_TYPES.AUDIT_RECORDED });
  const EVENTS_KEY = 'mapsSeoUnifiedEvents';
  const object = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  const iso = (value) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(String(value || '')) && Number.isFinite(Date.parse(String(value)));

  function generateUUID() {
    if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
    if (typeof globalThis.crypto?.getRandomValues === 'function') {
      const bytes = new Uint8Array(16); globalThis.crypto.getRandomValues(bytes); bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
      const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
    }
    throw new Error('Secure crypto is unavailable. Refusing to create a non-cryptographic identifier.');
  }
  function deepClone(value) { return value == null ? value : JSON.parse(JSON.stringify(value)); }
  function stableStringify(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
    return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  async function sha256Hex(value) {
    if (!globalThis.crypto?.subtle) throw new Error('Secure SHA-256 is unavailable in this runtime. Evidence cannot be locked safely.');
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(typeof value === 'string' ? value : stableStringify(value)));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  function createCanonicalRecord(type, fields = {}, now = new Date().toISOString()) {
    if (!recordTypes.has(type)) throw new Error(`Unknown canonical record type: ${type}`);
    return { ...deepClone(fields), id: fields.id || generateUUID(), type, contractVersion: fields.contractVersion || CONTRACT_VERSION, schemaVersion: Number(fields.schemaVersion || 1), createdAt: fields.createdAt || now, updatedAt: fields.updatedAt || now, source: fields.source || { system: 'extension' }, status: fields.status || 'new' };
  }
  function validateCanonicalRecord(record, expectedType = '') {
    const errors = [];
    if (!object(record)) return { valid: false, errors: ['Record must be an object.'] };
    const type = String(expectedType || record.type || '');
    if (!recordTypes.has(type)) errors.push(`Unknown canonical type: ${type || '(missing)'}.`);
    if (type === 'EvidenceBundle' ? !String(record.id || '').startsWith('evidence-bundle:') : !UUID.test(String(record.id || ''))) errors.push('Record id is invalid.');
    if (record.type !== type) errors.push('Record type does not match expected type.');
    if (record.contractVersion !== CONTRACT_VERSION) errors.push('Contract version mismatch.');
    if (!Number.isInteger(Number(record.schemaVersion)) || Number(record.schemaVersion) < 1) errors.push('schemaVersion must be a positive integer.');
    if (!iso(record.createdAt) || !iso(record.updatedAt)) errors.push('Record timestamps must be ISO-8601.');
    if (type === 'EvidenceBundle') {
      if (record.status !== 'locked') errors.push('Evidence bundle is not locked.');
      if (!/^[a-f0-9]{64}$/i.test(String(record.payloadSha256 || ''))) errors.push('Evidence fingerprint is invalid.');
      if (!object(record.payload)) errors.push('Evidence payload is invalid.');
    }
    if (type === 'IntakeEvent' && (!record.eventType || !record.entityType || !record.entityId)) errors.push('Intake event identity is incomplete.');
    return { valid: errors.length === 0, errors };
  }
  async function lockEvidenceBundle({ leadId, sourceRevision, payload, capturedAt = new Date().toISOString(), source = { system: 'extension' } } = {}) {
    const normalizedLeadId = String(leadId || '').trim(); const normalizedRevision = String(sourceRevision || '').trim();
    if (!normalizedLeadId || !normalizedRevision || !object(payload)) throw new Error('Evidence lock requires lead identity, source revision, and normalized payload.');
    const frozenPayload = deepClone(payload); const serialized = stableStringify(frozenPayload); const digest = await sha256Hex(serialized); const now = new Date().toISOString();
    return createCanonicalRecord('EvidenceBundle', { id: `evidence-bundle:${normalizedLeadId}:${normalizedRevision}:${digest.slice(0,16)}`, leadId: normalizedLeadId, sourceRevision: normalizedRevision, status: 'locked', capturedAt, lockedAt: now, hashAlgorithm: 'SHA-256', payloadSha256: digest, payloadBytes: new TextEncoder().encode(serialized).byteLength, payload: frozenPayload, source }, now);
  }
  function normalizeEventType(type) { const raw = String(type || '').trim(); return LEGACY_EVENT_ALIASES[raw] || raw; }
  async function appendCanonicalEvent(eventType, { leadId = '', userId = '', entityType = 'Lead', entityId = '', payload = {}, idempotencyKey = '' } = {}) {
    const type = normalizeEventType(eventType);
    if (!Object.values(EVENT_TYPES).includes(type)) throw new Error(`Unknown canonical event type: ${eventType}`);
    const stored = await chrome.storage.local.get(EVENTS_KEY); const events = Array.isArray(stored[EVENTS_KEY]) ? stored[EVENTS_KEY] : [];
    const key = String(idempotencyKey || '').trim(); const prior = key ? events.find((event) => String(event?.idempotencyKey || '') === key) : null;
    if (prior) return prior;
    const event = createCanonicalRecord('IntakeEvent', { eventType: type, leadId: String(leadId || ''), userId: String(userId || ''), entityType: String(entityType || 'Lead'), entityId: String(entityId || leadId || 'workspace'), payload: object(payload) ? payload : { value: payload }, idempotencyKey: key || null, status: 'recorded' });
    const validation = validateCanonicalRecord(event, 'IntakeEvent'); if (!validation.valid) throw new Error(`Invalid canonical event: ${validation.errors.join(' ')}`);
    events.unshift(event); await chrome.storage.local.set({ [EVENTS_KEY]: events }); return event;
  }
  function evaluateFinalReviewPrerequisites({ leadId = '', sourceRevision = '', analysisLocalCompleted = false, evidenceBundle = null, activeReviews = [], currentJobId = '' } = {}) {
    const lead = String(leadId || '').trim(); const revision = String(sourceRevision || '').trim();
    if (!analysisLocalCompleted) return { allowed: false, code: 'analysis_incomplete', message: 'Local analysis is incomplete. Finish the scan before requesting a Final AI Review.' };
    if (!evidenceBundle || evidenceBundle.status !== 'locked') return { allowed: false, code: 'evidence_not_locked', message: 'Evidence is not locked. Final AI Review requires an immutable evidence bundle.' };
    if (!/^[a-f0-9]{64}$/i.test(String(evidenceBundle.payloadSha256 || ''))) return { allowed: false, code: 'evidence_fingerprint_missing', message: 'Locked evidence has no valid SHA-256 fingerprint. Final AI Review was not started.' };
    if (String(evidenceBundle.leadId || '') !== lead || String(evidenceBundle.sourceRevision || '') !== revision) return { allowed: false, code: 'evidence_revision_mismatch', message: 'Locked evidence does not match the current lead and source revision. Capture and lock a new bundle before reviewing.' };
    const duplicate = (activeReviews || []).find((job) => String(job?.id || '') !== String(currentJobId || '') && ['queued','running'].includes(String(job?.status || '')) && String(job?.leadId || '') === lead && String(job?.sourceRevision || '') === revision && String(job?.evidenceBundle?.id || '') === String(evidenceBundle.id || ''));
    if (duplicate) return { allowed: false, code: 'duplicate_active_review', message: 'A Final AI Review is already queued or running for this locked evidence bundle.', duplicateJobId: duplicate.id };
    return { allowed: true, code: 'allowed', message: 'Local analysis is complete and the immutable evidence bundle is locked.' };
  }
  globalThis.MapsSeoPhaseA1 = Object.freeze({ CONTRACT_VERSION, EVENT_TYPES, generateUUID, deepClone, lockEvidenceBundle, validateCanonicalRecord, evaluateFinalReviewPrerequisites, appendCanonicalEvent });
})();
