import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_EVENTS, LEGACY_EVENT_ALIASES, canonicalizeEventType, createAuditEvent } from '../runtime.mjs';

test('all specification canonical events are registered', () => {
  const required = ['lead.captured','evidence.captured','evidence.bundle_locked','analysis.local_completed','final_review.requested','final_review.started','final_review.completed','final_review.failed','final_review.cancelled','final_review.paused','final_review.rejected_precondition','approved_fact.proposed','approved_fact.approved','artifact.created','outbox.queued','delivery.attempted','provider_query.requested','provider_query.completed','recovery_checkpoint.created','audit.recorded'];
  required.forEach(type => assert.ok(CANONICAL_EVENTS[type], type));
});
test('legacy aliases preserve compatibility', () => {
  assert.equal(Object.keys(LEGACY_EVENT_ALIASES).length, 15);
  assert.equal(canonicalizeEventType('leadCaptured'), 'lead.captured');
});
test('audit events use canonical contract metadata', () => {
  const event = createAuditEvent('leadCaptured','user',{ leadId: 'x' },{ context: { now: () => '2026-07-22T00:00:00.000Z', idFactory: () => 'audit_1' } });
  assert.equal(event.type, 'AuditEvent');
  assert.equal(event.eventType, 'lead.captured');
  assert.equal(event.contractVersion, '1.0.0');
});
