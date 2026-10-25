/*
 * Approved fact memory retrieval module (Phase C/C2).
 *
 * This module manages the storage and retrieval of ApprovedFact records using
 * chrome.storage.local. Facts are stored under the key `mapsSeoApprovedFacts`.
 * Each fact contains the canonical fields defined in canonical-models. This
 * module intentionally hides revoked facts and provides functions to add,
 * revoke, and list facts by lead.
 *
 * B0 fix §C.1.1: addApprovedFact now routes through createCanonicalRecord
 * so the record always has contractVersion: '1.0.0', schemaVersion, and
 * the approvalStatus field the contract requires (instead of the older
 * `revoked: false` + `status: 'approved'` shape that failed
 * validateCanonicalRecord). The legacy `revoked` and `approvedBy` /
 * `approvedAt` fields are kept as additive extras for backward compat
 * with existing storage entries.
 */

const FACTS_KEY = 'mapsSeoApprovedFacts';

// Import the shared UUID helper.  Memory records must use the same
// generator as events to avoid ID collisions and to permit future
// cryptographic hardening.
import { generateUUID } from './utils/uuid.js';
import { createCanonicalRecord } from './contracts/canonical-contracts.js';

async function getFacts() {
  const stored = await chrome.storage.local.get(FACTS_KEY);
  const facts = Array.isArray(stored[FACTS_KEY]) ? stored[FACTS_KEY] : [];
  // Normalize dates to numbers for sorting
  return facts.map(f => ({ ...f, createdAt: f.createdAt ?? Date.now(), updatedAt: f.updatedAt ?? Date.now() }));
}

async function saveFacts(facts) {
  await chrome.storage.local.set({ [FACTS_KEY]: facts });
}

/**
 * Add a new ApprovedFact to the memory store.
 *
 * @param {Object} params
 * @param {string} params.leadId
 * @param {string[]} params.evidenceIds
 * @param {string} params.statement
 * @param {string} params.approvedBy
 */
async function addApprovedFact({ leadId, evidenceIds = [], statement, approvedBy }) {
  const facts = await getFacts();
  const now = Date.now();
  const isoNow = new Date(now).toISOString();
  // §C.1.1 fix: route through createCanonicalRecord so the record has
  // contractVersion: '1.0.0', schemaVersion, id, type, source, status,
  // createdAt, updatedAt, and the REQUIRED_FIELDS for ApprovedFact
  // (leadId, statement, evidenceIds, approvalStatus). Additive extras
  // (approvedBy, approvedAt, revoked) are layered on top for backward
  // compat with existing storage entries and with revokeFact() which
  // still flips `revoked: true`.
  const fact = createCanonicalRecord('ApprovedFact', {
    leadId,
    evidenceIds,
    statement,
    approvalStatus: 'approved',
    // Additive backward-compat fields (not in the canonical contract but
    // not forbidden either — the schema allows additionalProperties).
    approvedBy,
    approvedAt: now,
    revoked: false
  }, { now: isoNow, source: { system: 'memory-module' } });
  facts.unshift(fact);
  await saveFacts(facts);
  return fact;
}

/**
 * Retrieve approved (non-revoked) facts for a given lead.
 * @param {string} leadId
 */
async function getApprovedFactsForLead(leadId) {
  const facts = await getFacts();
  // Honor both the legacy `revoked` flag and the canonical `approvalStatus`
  // (a fact with approvalStatus === 'revoked' is also hidden).
  return facts.filter(f => f.leadId === leadId && !f.revoked && f.approvalStatus !== 'revoked');
}

/**
 * Revoke an approved fact by ID.
 *
 * §C.1.1 fix: also sets approvalStatus: 'revoked' so the canonical contract
 * field stays in sync with the legacy `revoked` flag.
 * @param {string} factId
 */
async function revokeFact(factId) {
  const facts = await getFacts();
  const idx = facts.findIndex(f => f.id === factId);
  if (idx >= 0) {
    facts[idx].revoked = true;
    facts[idx].approvalStatus = 'revoked';
    facts[idx].updatedAt = new Date().toISOString();
    await saveFacts(facts);
  }
}

export { addApprovedFact, getApprovedFactsForLead, revokeFact };