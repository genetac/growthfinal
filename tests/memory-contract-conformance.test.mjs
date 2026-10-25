/*
 * tests/memory-contract-conformance.test.mjs — B0 fix §C.1.1.
 *
 * Asserts that addApprovedFact() produces a record that passes
 * validateCanonicalRecord('ApprovedFact', record). The original defect
 * was that the record lacked contractVersion: '1.0.0' and used
 * `revoked: false` + `status: 'approved'` instead of the required
 * `approvalStatus: 'approved'` field.
 *
 * The test stubs chrome.storage.local because memory.js uses it.
 *
 * Run: node tests/memory-contract-conformance.test.mjs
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
        // object with multiple keys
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

// Import memory.js (ESM).
const { addApprovedFact, getApprovedFactsForLead, revokeFact } = await import(pathToFileURL(join(root, 'memory.js')).href);
// Import the validator.
const { validateCanonicalRecord, CANONICAL_CONTRACT_VERSION } = await import(pathToFileURL(join(root, 'contracts/canonical-contracts.js')).href);

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// --- Test 1: addApprovedFact produces a contract-valid record ---
const fact = await addApprovedFact({
  leadId: '00000000-0000-4000-8000-000000000001',
  evidenceIds: ['00000000-0000-4000-8000-000000000002'],
  statement: 'Business has a verified Google Places rating of 4.7.',
  approvedBy: 'operator-1'
});

// 1. Has contractVersion.
ok('fact has contractVersion', fact.contractVersion === CANONICAL_CONTRACT_VERSION);
ok(`fact.contractVersion === '1.0.0' (got ${fact.contractVersion})`, fact.contractVersion === '1.0.0');

// 2. Has the required approvalStatus field.
ok('fact has approvalStatus: approved', fact.approvalStatus === 'approved');

// 3. Has the type field.
ok('fact.type === ApprovedFact', fact.type === 'ApprovedFact');

// 4. Has schemaVersion.
ok('fact.schemaVersion === 1', fact.schemaVersion === 1);

// 5. Has ISO createdAt/updatedAt.
ok('fact.createdAt is ISO', typeof fact.createdAt === 'string' && fact.createdAt.endsWith('Z'));
ok('fact.updatedAt is ISO', typeof fact.updatedAt === 'string' && fact.updatedAt.endsWith('Z'));

// 6. validateCanonicalRecord passes (the actual contract conformance check).
const result = validateCanonicalRecord(fact, 'ApprovedFact');
ok('validateCanonicalRecord(ApprovedFact) passes', result.valid);
if (!result.valid) {
  console.error('Validation errors:', result.errors);
}

// --- Test 2: revokeFact sets approvalStatus to 'revoked' (and keeps legacy flag) ---
await revokeFact(fact.id);
const remaining = await getApprovedFactsForLead('00000000-0000-4000-8000-000000000001');
ok('revoked fact is hidden by getApprovedFactsForLead', remaining.length === 0);

// Sanity: the revoked fact is still in storage, just hidden.
const allFacts = storageMap.get('mapsSeoApprovedFacts') || [];
const revokedFact = allFacts.find((f) => f.id === fact.id);
ok('revoked fact still in storage', !!revokedFact);
ok('revoked fact has revoked: true (legacy)', revokedFact.revoked === true);
ok('revoked fact has approvalStatus: revoked (canonical)', revokedFact.approvalStatus === 'revoked');

// --- Test 3: getApprovedFactsForLead filters by leadId ---
await addApprovedFact({
  leadId: '00000000-0000-4000-8000-000000000010',
  evidenceIds: ['00000000-0000-4000-8000-000000000011'],
  statement: 'Lead A fact.',
  approvedBy: 'operator-1'
});
await addApprovedFact({
  leadId: '00000000-0000-4000-8000-000000000020',
  evidenceIds: ['00000000-0000-4000-8000-000000000021'],
  statement: 'Lead B fact.',
  approvedBy: 'operator-1'
});
const leadAFacts = await getApprovedFactsForLead('00000000-0000-4000-8000-000000000010');
ok('getApprovedFactsForLead filters by leadId', leadAFacts.length === 1 && leadAFacts[0].leadId === '00000000-0000-4000-8000-000000000010');

// All approved facts should also pass contract validation.
for (const f of leadAFacts) {
  const r = validateCanonicalRecord(f, 'ApprovedFact');
  ok(`lead A fact ${f.id} validates`, r.valid);
}

console.log(`tests/memory-contract-conformance.test.mjs — ${passed} assertions passed.`);
