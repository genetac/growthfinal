/*
 * tests/contracts-doc-sync.test.js — B0 fix §C.2.6 + §C.2.7.
 *
 * Asserts that contracts/event-registry.md and contracts/README.md stay in
 * sync with events/event-registry.js and contracts/canonical-contracts.js.
 *
 * Specifically:
 *   - Every event name mentioned in event-registry.md is either a canonical
 *     EVENT_TYPES value or a LEGACY_EVENT_ALIASES key.
 *   - No ghost events (artifact_approved, message_sent) remain in the doc.
 *   - The doc mentions final_review.rejected_precondition (not the incorrect
 *     review.rejected_precondition).
 *   - Every record type listed in README.md exists in CANONICAL_RECORD_TYPES.
 *
 * Run: node tests/contracts-doc-sync.test.js
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  EVENT_TYPES,
  LEGACY_EVENT_ALIASES
} from '../events/event-registry.js';
import { CANONICAL_RECORD_TYPES } from '../contracts/canonical-contracts.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

const registryDoc = readFileSync(join(root, 'contracts', 'event-registry.md'), 'utf8');
const readmeDoc = readFileSync(join(root, 'contracts', 'README.md'), 'utf8');

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// --- C.2.6: event-registry.md sync ---

// Extract dotted identifiers and legacy snake_case identifiers ONLY from
// table rows (lines that start with `|`). This avoids matching prose
// examples like `namespace.action`.
const tableLines = registryDoc.split('\n').filter((l) => l.trim().startsWith('|'));
const tableText = tableLines.join('\n');

const dotted = new Set();
const snaked = new Set();
for (const m of tableText.matchAll(/[`']([a-z][a-z_]*\.[a-z_]+)[`']/g)) dotted.add(m[1]);
for (const m of tableText.matchAll(/[`']([a-z][a-z_]*_[a-z_]+)[`']/g)) {
  if (!m[1].includes('.')) snaked.add(m[1]);
}

const canonicalValues = new Set(Object.values(EVENT_TYPES));
const aliasKeys = new Set(Object.keys(LEGACY_EVENT_ALIASES));

for (const name of dotted) {
  ok(`dotted '${name}' is canonical`, canonicalValues.has(name));
}
for (const name of snaked) {
  if (canonicalValues.has(name)) continue;
  ok(`legacy '${name}' is registered as an alias`, aliasKeys.has(name));
}

// Ghost events must be gone.
ok('artifact_approved ghost removed', !/\bartifact_approved\b/.test(registryDoc));
ok('message_sent ghost removed', !/\bmessage_sent\b/.test(registryDoc));

// The wrong identifier must not appear. Use a negative lookbehind so we
// don't match `review.rejected_precondition` as a substring of the correct
// `final_review.rejected_precondition`.
ok('review.rejected_precondition typo gone', !/(?:^|[^_a-z])review\.rejected_precondition/.test(registryDoc));
ok('final_review.rejected_precondition present', /final_review\.rejected_precondition/.test(registryDoc));

// call_logged and workflow_updated aliases documented.
ok('call_logged documented', /call_logged/.test(registryDoc));
ok('workflow_updated documented', /workflow_updated/.test(registryDoc));

// --- C.2.7: README.md sync ---

for (const type of CANONICAL_RECORD_TYPES) {
  ok(`README mentions ${type}`, new RegExp(`\\b${type}\\b`).test(readmeDoc));
}

// Count check: README must say 24.
ok('README says 24 types', /24 canonical record types/.test(readmeDoc));

console.log(`tests/contracts-doc-sync.test.js — ${passed} assertions passed.`);
