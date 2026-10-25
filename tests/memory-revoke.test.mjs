/*
 * tests/memory-revoke.test.mjs — B0 fix §C.5.6.
 *
 * Asserts that memory.js's revokeFact() function:
 *   - hides the fact from getApprovedFactsForLead()
 *   - sets the legacy `revoked: true` flag
 *   - sets the canonical `approvalStatus: 'revoked'` field (B0 §C.1.1 fix)
 *
 * Run: node tests/memory-revoke.test.mjs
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
const { addApprovedFact, getApprovedFactsForLead, revokeFact } = await import(pathToFileURL(join(root, 'memory.js')).href);

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// --- Setup: add two facts for the same lead ---
const fact1 = await addApprovedFact({
  leadId: '00000000-0000-4000-8000-000000000001',
  evidenceIds: ['00000000-0000-4000-8000-000000000002'],
  statement: 'Business has verified rating of 4.7.',
  approvedBy: 'operator-1'
});
const fact2 = await addApprovedFact({
  leadId: '00000000-0000-4000-8000-000000000001',
  evidenceIds: ['00000000-0000-4000-8000-000000000003'],
  statement: 'Business has 124 reviews.',
  approvedBy: 'operator-1'
});

// --- Before revoke: both facts visible ---
const before = await getApprovedFactsForLead('00000000-0000-4000-8000-000000000001');
ok('before revoke: 2 facts visible', before.length === 2);

// --- Revoke fact1 ---
await revokeFact(fact1.id);

// --- After revoke: only fact2 visible ---
const after = await getApprovedFactsForLead('00000000-0000-4000-8000-000000000001');
ok('after revoke: 1 fact visible', after.length === 1);
ok('after revoke: remaining fact is fact2', after[0]?.id === fact2.id);

// --- The revoked fact is still in storage but hidden ---
const allFacts = storageMap.get('mapsSeoApprovedFacts') || [];
const revokedFact = allFacts.find((f) => f.id === fact1.id);
ok('revoked fact still in storage', !!revokedFact);

// --- B0 §C.1.1: revokeFact sets BOTH the legacy flag AND the canonical field ---
ok('revoked fact has legacy revoked: true', revokedFact.revoked === true);
ok('revoked fact has canonical approvalStatus: revoked', revokedFact.approvalStatus === 'revoked');

// --- revoking a non-existent fact is a no-op (no throw) ---
let threw = false;
try { await revokeFact('non-existent-id'); } catch (_) { threw = true; }
ok('revoking non-existent fact does not throw', !threw);

// --- revoking an already-revoked fact is idempotent ---
await revokeFact(fact1.id);
const allFactsAfterDoubleRevoke = storageMap.get('mapsSeoApprovedFacts') || [];
const doubleRevoked = allFactsAfterDoubleRevoke.find((f) => f.id === fact1.id);
ok('double-revoke is idempotent (still revoked: true)', doubleRevoked.revoked === true);
ok('double-revoke is idempotent (still approvalStatus: revoked)', doubleRevoked.approvalStatus === 'revoked');

console.log(`tests/memory-revoke.test.mjs — ${passed} assertions passed.`);
