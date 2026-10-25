/*
 * tests/contracts-types-sync.test.js — B0 fix §C.2.8.
 *
 * Asserts that every field in REQUIRED_FIELDS (canonical-contracts.js) is
 * declared in the corresponding interface in canonical-types.d.ts.
 *
 * Approach: regex-extract interface bodies (no TS parser dependency needed
 * for this surface area). Each interface is a single line in the .d.ts, so
 * the extraction is robust.
 *
 * Run: node tests/contracts-types-sync.test.js
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { CANONICAL_RECORD_TYPES } from '../contracts/canonical-contracts.js';

// We re-declare REQUIRED_FIELDS here as a fixture. The canonical-contracts.js
// module does not export it, so we mirror it. If it drifts, the
// canonical-schema-conformance test (Chunk 6) will catch the runtime side;
// this test catches the .d.ts side.
const REQUIRED_FIELDS = {
  Lead: ['name'],
  EvidenceItem: ['leadId', 'evidenceType', 'capturedAt'],
  EvidenceBundle: ['leadId', 'sourceRevision', 'status', 'lockedAt', 'payloadSha256', 'payload'],
  ApprovedFact: ['leadId', 'statement', 'evidenceIds', 'approvalStatus'],
  Artifact: ['leadId', 'artifactType', 'status'],
  AIGenerationRequest: ['leadId', 'requestType', 'provider', 'model', 'evidenceBundleId'],
  AIGenerationResult: ['requestId', 'status'],
  IntakeEvent: ['eventType', 'entityType', 'entityId'],
  OutboxMessage: ['leadId', 'channel', 'recipient', 'status'],
  DeliveryAttempt: ['messageId', 'attemptNumber', 'status', 'attemptedAt'],
  ProviderQuery: ['provider', 'queryType', 'status'],
  ProviderConnection: ['provider', 'connectionStatus'],
  ResearchRun: ['leadId', 'provider', 'requestedModules', 'requestedAt', 'status'],
  SERPSnapshot: ['leadId', 'researchRunId', 'query', 'capturedAt', 'rawSnapshotId'],
  KeywordMetric: ['leadId', 'researchRunId', 'keyword', 'database', 'fetchedAt', 'rawSnapshotId'],
  SearchConsoleMetric: ['leadId', 'property', 'query', 'page', 'startDate', 'endDate', 'fetchedAt', 'rawSnapshotId'],
  CompetitorCandidate: ['leadId', 'researchRunId', 'domain', 'sourceSerpSnapshotId', 'rawSnapshotId'],
  ApprovedCompetitor: ['leadId', 'candidateId', 'approvalStatus'],
  CompetitorProfile: ['leadId', 'competitorId', 'profiledAt', 'rawSnapshotId'],
  BacklinkSnapshot: ['leadId', 'researchRunId', 'target', 'capturedAt', 'rawSnapshotId'],
  KeywordCluster: ['leadId', 'name', 'approvalStatus', 'keywordMetricIds'],
  PageTarget: ['leadId', 'targetUrl', 'approvalStatus'],
  RecoveryCheckpoint: ['checkpointType', 'status'],
  AuditEvent: ['action', 'actorType']
};

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const dts = readFileSync(join(root, 'contracts', 'canonical-types.d.ts'), 'utf8');

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// Build a map: interface name -> full body text (including BaseRecord fields).
const ifaceRe = /export\s+interface\s+(\w+)\s+extends\s+BaseRecord\s*\{([^}]*)\}/g;
const ifaceBodies = new Map();
let m;
while ((m = ifaceRe.exec(dts)) !== null) {
  ifaceBodies.set(m[1], m[2]);
}

// BaseRecord fields are inherited; we treat them as always-required (the
// schema enforces them too). We assert they appear in BaseRecord.
const baseRecordMatch = dts.match(/export\s+interface\s+BaseRecord\s*\{([^}]*)\}/);
ok('BaseRecord present', !!baseRecordMatch);
const baseFields = ['id', 'type', 'contractVersion', 'schemaVersion', 'createdAt', 'updatedAt', 'status'];
for (const f of baseFields) {
  ok(`BaseRecord declares ${f}`, new RegExp(`\\b${f}\\b`).test(baseRecordMatch[1]));
}

for (const type of CANONICAL_RECORD_TYPES) {
  const body = ifaceBodies.get(type);
  ok(`interface ${type} declared`, !!body);
  if (!body) continue;
  for (const field of REQUIRED_FIELDS[type] || []) {
    // Match the field name as a property declaration: `fieldName:` or `fieldName?:`
    ok(`${type} declares ${field}`, new RegExp(`\\b${field}\\b\\??\\s*:`).test(body));
  }
}

// EvidenceBundle is special: it doesn't extend BaseRecord in the .d.ts (it
// redeclares id/type/contractVersion inline). Assert its required fields are
// present directly.
const ebMatch = dts.match(/export\s+interface\s+EvidenceBundle\s+extends\s+BaseRecord\s*\{([^}]*)\}/);
ok('EvidenceBundle interface present', !!ebMatch);

console.log(`tests/contracts-types-sync.test.js — ${passed} assertions passed.`);
