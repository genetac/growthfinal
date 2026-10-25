/*
 * tests/event-registry-aliases.test.js — sanity test for the v9.5.9.2 alias
 * additions (B0 fix §C.1.3). Complements lead-desk-event-emission.test.js
 * by also asserting the pre-existing aliases still resolve correctly
 * (regression guard).
 *
 * Run: node tests/event-registry-aliases.test.js
 */
import assert from 'node:assert/strict';
import {
  EVENT_TYPES,
  LEGACY_EVENT_ALIASES,
  normalizeEventType,
  isKnownEventType,
  validateEventType,
  FINAL_REVIEW_EVENT_FLOW
} from '../events/event-registry.js';

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// Pre-existing aliases (regression guard).
ok('lead_created -> lead.captured', LEGACY_EVENT_ALIASES.lead_created === EVENT_TYPES.LEAD_CAPTURED);
ok('evidence_added -> evidence.captured', LEGACY_EVENT_ALIASES.evidence_added === EVENT_TYPES.EVIDENCE_CAPTURED);
ok('ai_requested -> final_review.requested', LEGACY_EVENT_ALIASES.ai_requested === EVENT_TYPES.FINAL_REVIEW_REQUESTED);
ok('ai_completed -> final_review.completed', LEGACY_EVENT_ALIASES.ai_completed === EVENT_TYPES.FINAL_REVIEW_COMPLETED);
ok('audit_logged -> audit.recorded', LEGACY_EVENT_ALIASES.audit_logged === EVENT_TYPES.AUDIT_RECORDED);

// B0 additions.
ok('call_logged -> audit.recorded', LEGACY_EVENT_ALIASES.call_logged === EVENT_TYPES.AUDIT_RECORDED);
ok('workflow_updated -> audit.recorded', LEGACY_EVENT_ALIASES.workflow_updated === EVENT_TYPES.AUDIT_RECORDED);

// All aliases resolve to canonical names.
for (const [alias, canonical] of Object.entries(LEGACY_EVENT_ALIASES)) {
  ok(`${alias} normalizes to a canonical value`, Object.values(EVENT_TYPES).includes(canonical));
  ok(`${alias} isKnownEventType === true`, isKnownEventType(alias));
  assert.doesNotThrow(() => validateEventType(alias), `validateEventType(${alias}) must not throw`);
}

// Final review flow is intact.
ok('FINAL_REVIEW_EVENT_FLOW has 5 steps', FINAL_REVIEW_EVENT_FLOW.length === 5);
ok('FINAL_REVIEW_EVENT_FLOW starts with analysis.local_completed', FINAL_REVIEW_EVENT_FLOW[0] === EVENT_TYPES.ANALYSIS_LOCAL_COMPLETED);
ok('FINAL_REVIEW_EVENT_FLOW ends with final_review.completed', FINAL_REVIEW_EVENT_FLOW[FINAL_REVIEW_EVENT_FLOW.length - 1] === EVENT_TYPES.FINAL_REVIEW_COMPLETED);

// Unknown event types still throw.
assert.throws(() => validateEventType('unknown_event_xyz'), /Unknown canonical event type/);

console.log(`tests/event-registry-aliases.test.js — ${passed} assertions passed.`);
