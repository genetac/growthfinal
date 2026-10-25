/*
 * tests/lead-desk-event-emission.test.js — partial B0 coverage (plan §C.1.3).
 *
 * The full test requires lead-desk.js (which is NOT in the uploaded dossier —
 * see BLOCKED.md). The portion we CAN exercise here is the event-registry
 * acceptance of the `call_logged` and `workflow_updated` legacy aliases, so
 * that when lead-desk.js is dropped in, the alias path is already proven.
 *
 * Run: node tests/lead-desk-event-emission.test.js
 */
import assert from 'node:assert/strict';
import {
  EVENT_TYPES,
  LEGACY_EVENT_ALIASES,
  normalizeEventType,
  validateEventType,
  isKnownEventType
} from '../events/event-registry.js';

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// 1. Aliases are registered.
ok('call_logged alias registered', Object.prototype.hasOwnProperty.call(LEGACY_EVENT_ALIASES, 'call_logged'));
ok('workflow_updated alias registered', Object.prototype.hasOwnProperty.call(LEGACY_EVENT_ALIASES, 'workflow_updated'));

// 2. Aliases resolve to audit.recorded.
ok('call_logged -> audit.recorded', LEGACY_EVENT_ALIASES.call_logged === EVENT_TYPES.AUDIT_RECORDED);
ok('workflow_updated -> audit.recorded', LEGACY_EVENT_ALIASES.workflow_updated === EVENT_TYPES.AUDIT_RECORDED);

// 3. normalizeEventType accepts both aliases.
ok('normalize(call_logged) === audit.recorded', normalizeEventType('call_logged') === 'audit.recorded');
ok('normalize(workflow_updated) === audit.recorded', normalizeEventType('workflow_updated') === 'audit.recorded');

// 4. isKnownEventType returns true for both aliases.
ok('isKnownEventType(call_logged) === true', isKnownEventType('call_logged') === true);
ok('isKnownEventType(workflow_updated) === true', isKnownEventType('workflow_updated') === true);

// 5. validateEventType does NOT throw for either alias (the original defect).
//    Before the B0 fix, this threw "Unknown canonical event type: call_logged"
//    and the try/catch in lead-desk.js silently swallowed it, dropping the
//    audit entry.
assert.doesNotThrow(() => validateEventType('call_logged'), 'validateEventType(call_logged) must not throw');
assert.doesNotThrow(() => validateEventType('workflow_updated'), 'validateEventType(workflow_updated) must not throw');

// 6. Sanity: the canonical name still works.
assert.doesNotThrow(() => validateEventType('audit.recorded'), 'validateEventType(audit.recorded) must not throw');

// 7. Unknown types still throw (we didn't accidentally weaken the validator).
assert.throws(() => validateEventType('totally_made_up_event'), /Unknown canonical event type/);

console.log(`tests/lead-desk-event-emission.test.js — ${passed} assertions passed (alias-acceptance portion).`);
console.log('NOTE: the lead-desk.js caller-side portion of this test (plan §C.1.3 lines L313/L366)');
console.log('      is BLOCKED until lead-desk.js is dropped into the workspace. See BLOCKED.md.');
