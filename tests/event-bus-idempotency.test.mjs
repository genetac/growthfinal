/*
 * tests/event-bus-idempotency.test.mjs — B0 fix §C.5.6.
 *
 * Asserts that event-bus.js's addEvent() function:
 *   - rejects unknown event types (validateEventType throws)
 *   - accepts known canonical event types (lead.captured, audit.recorded, etc.)
 *   - accepts legacy aliases (lead_created, audit_logged, call_logged,
 *     workflow_updated — the B0 §C.1.3 additions)
 *   - enforces idempotency: adding the same event twice with the same
 *     idempotencyKey produces only one record
 *
 * The test stubs chrome.storage.local because event-bus.js uses it.
 *
 * Run: node tests/event-bus-idempotency.test.mjs
 */
import assert from 'node:assert/strict';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

// --- Stub chrome.storage.local ---
const storageMap = new Map();
globalThis.chrome = {
  storage: {
    local: {
      async get(key) {
        if (typeof key === 'string') {
          return storageMap.has(key) ? { [key]: storageMap.get(key) } : {};
        }
        const result = {};
        for (const k of Object.keys(key)) {
          if (storageMap.has(k)) result[k] = storageMap.get(k);
        }
        return result;
      },
      async set(obj) {
        for (const [k, v] of Object.entries(obj)) storageMap.set(k, v);
      }
    }
  }
};

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const { addEvent } = await import(pathToFileURL(join(root, 'event-bus.js')).href);

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// --- Rejects unknown event types ---
let threw = false;
try { await addEvent('totally_made_up_event', { leadId: 'lead-1' }); } catch (_) { threw = true; }
ok('rejects unknown event type', threw);

// --- Accepts canonical event types ---
for (const type of ['lead.captured', 'evidence.captured', 'audit.recorded', 'final_review.completed']) {
  let s = false;
  try { await addEvent(type, { leadId: 'lead-1', payload: { test: type } }); s = true; } catch (_) { s = false; }
  ok(`accepts canonical ${type}`, s);
}

// --- Accepts legacy aliases ---
for (const alias of ['lead_created', 'evidence_added', 'audit_logged', 'ai_requested', 'ai_completed']) {
  let s = false;
  try { await addEvent(alias, { leadId: 'lead-1', payload: { test: alias } }); s = true; } catch (_) { s = false; }
  ok(`accepts legacy alias ${alias}`, s);
}

// --- Accepts B0 §C.1.3 additions ---
for (const alias of ['call_logged', 'workflow_updated']) {
  let s = false;
  try { await addEvent(alias, { leadId: 'lead-1', payload: { action: alias } }); s = true; } catch (_) { s = false; }
  ok(`accepts B0 §C.1.3 alias ${alias}`, s);
}

// --- Idempotency: same idempotencyKey produces only one record ---
const idemKey = 'idem-test-' + Date.now();
await addEvent('lead.captured', { leadId: 'lead-idem', idempotencyKey: idemKey, payload: { round: 1 } });
await addEvent('lead.captured', { leadId: 'lead-idem', idempotencyKey: idemKey, payload: { round: 2 } });
const events = storageMap.get('mapsSeoUnifiedEvents') || [];
const matching = events.filter((e) => e.idempotencyKey === idemKey);
ok('idempotency: same idempotencyKey produces one record', matching.length === 1);
ok('idempotency: first write wins (round: 1)', matching[0]?.payload?.round === 1);

// --- Different idempotencyKey produces separate records ---
await addEvent('lead.captured', { leadId: 'lead-diff', idempotencyKey: 'idem-A', payload: { round: 'A' } });
await addEvent('lead.captured', { leadId: 'lead-diff', idempotencyKey: 'idem-B', payload: { round: 'B' } });
const eventsAfterDiff = storageMap.get('mapsSeoUnifiedEvents') || [];
const matchingA = eventsAfterDiff.filter((e) => e.idempotencyKey === 'idem-A');
const matchingB = eventsAfterDiff.filter((e) => e.idempotencyKey === 'idem-B');
ok('different idempotencyKey produces separate records (A)', matchingA.length === 1);
ok('different idempotencyKey produces separate records (B)', matchingB.length === 1);

// --- Events have canonical contract fields ---
const sample = eventsAfterDiff.find((e) => e.idempotencyKey === 'idem-A');
ok('event has contractVersion', sample?.contractVersion === '1.0.0');
ok('event has type', typeof sample?.type === 'string');
ok('event has createdAt (ISO)', typeof sample?.createdAt === 'string' && sample.createdAt.endsWith('Z'));
ok('event has id (UUID)', typeof sample?.id === 'string' && sample.id.length > 0);

console.log(`tests/event-bus-idempotency.test.mjs — ${passed} assertions passed.`);
