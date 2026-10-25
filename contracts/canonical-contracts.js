/*
 * Phase A.1 canonical contract runtime.
 *
 * This module is intentionally dependency-free so the Chrome extension, test
 * fixtures, future importer, and future server can apply the same baseline
 * rules. It does not make chrome.storage authoritative; it gives local data a
 * stable shape that can be exported and validated without semantic drift.
 */
import { generateUUID } from '../utils/uuid.js';

export const CANONICAL_CONTRACT_VERSION = '1.0.0';
export const CANONICAL_SCHEMA_VERSION = 1;

export const CANONICAL_RECORD_TYPES = Object.freeze([
  'Lead',
  'EvidenceItem',
  'EvidenceBundle',
  'ApprovedFact',
  'Artifact',
  'AIGenerationRequest',
  'AIGenerationResult',
  'IntakeEvent',
  'OutboxMessage',
  'DeliveryAttempt',
  'ProviderQuery',
  'ProviderConnection',
  'ResearchRun',
  'SERPSnapshot',
  'KeywordMetric',
  'SearchConsoleMetric',
  'CompetitorCandidate',
  'ApprovedCompetitor',
  'CompetitorProfile',
  'BacklinkSnapshot',
  'KeywordCluster',
  'PageTarget',
  'RecoveryCheckpoint',
  'AuditEvent'
]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const object = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function isCanonicalRecordType(value) {
  return CANONICAL_RECORD_TYPES.includes(String(value || ''));
}

export function isUuid(value) {
  return UUID_PATTERN.test(String(value || ''));
}

export function isIsoTimestamp(value) {
  return ISO_PATTERN.test(String(value || '')) && Number.isFinite(Date.parse(String(value)));
}

export function deepClone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

/** Stable JSON serialization for hashing and fixture comparison. */
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
  return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

export async function sha256Hex(value) {
  const source = typeof value === 'string' ? value : stableStringify(value);
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('Secure SHA-256 is unavailable in this runtime. Evidence cannot be locked safely.');
  const digest = await subtle.digest('SHA-256', new TextEncoder().encode(source));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createCanonicalRecord(type, fields = {}, { now = new Date().toISOString(), source = { system: 'extension' } } = {}) {
  if (!isCanonicalRecordType(type)) throw new Error(`Unknown canonical record type: ${type}`);
  const id = fields.id || generateUUID();
  return {
    ...deepClone(fields),
    id,
    type,
    contractVersion: fields.contractVersion || CANONICAL_CONTRACT_VERSION,
    schemaVersion: Number(fields.schemaVersion || CANONICAL_SCHEMA_VERSION),
    createdAt: fields.createdAt || now,
    updatedAt: fields.updatedAt || now,
    source: fields.source || source,
    status: fields.status || 'new'
  };
}

export async function lockEvidenceBundle({ leadId, sourceRevision, payload, capturedAt = new Date().toISOString(), source = { system: 'extension' } } = {}) {
  const normalizedLeadId = String(leadId || '').trim();
  const normalizedRevision = String(sourceRevision || '').trim();
  if (!normalizedLeadId) throw new Error('Evidence bundle lock requires a lead identifier.');
  if (!normalizedRevision) throw new Error('Evidence bundle lock requires a source revision.');
  if (!object(payload)) throw new Error('Evidence bundle lock requires a normalized evidence payload.');

  const frozenPayload = deepClone(payload);
  const serializedPayload = stableStringify(frozenPayload);
  const payloadSha256 = await sha256Hex(serializedPayload);
  const now = new Date().toISOString();
  return createCanonicalRecord('EvidenceBundle', {
    id: `evidence-bundle:${normalizedLeadId}:${normalizedRevision}:${payloadSha256.slice(0, 16)}`,
    leadId: normalizedLeadId,
    sourceRevision: normalizedRevision,
    status: 'locked',
    capturedAt,
    lockedAt: now,
    hashAlgorithm: 'SHA-256',
    payloadSha256,
    payloadBytes: new TextEncoder().encode(serializedPayload).byteLength,
    payload: frozenPayload,
    source
  }, { now, source });
}

const REQUIRED_FIELDS = Object.freeze({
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
});

export function validateCanonicalRecord(record, expectedType = '') {
  const errors = [];
  if (!object(record)) return { valid: false, errors: ['Record must be an object.'] };
  const type = String(expectedType || record.type || '');
  if (!isCanonicalRecordType(type)) errors.push(`Unknown canonical type: ${type || '(missing)'}.`);
  if (!isUuid(record.id) && type !== 'EvidenceBundle') errors.push('id must be an RFC 4122 v4 UUID.');
  if (type === 'EvidenceBundle' && !String(record.id || '').startsWith('evidence-bundle:')) errors.push('EvidenceBundle id must be deterministic.');
  if (record.type !== type) errors.push('Record type does not match expected type.');
  if (String(record.contractVersion || '') !== CANONICAL_CONTRACT_VERSION) errors.push(`contractVersion must be ${CANONICAL_CONTRACT_VERSION}.`);
  if (!Number.isInteger(Number(record.schemaVersion)) || Number(record.schemaVersion) < 1) errors.push('schemaVersion must be a positive integer.');
  if (!isIsoTimestamp(record.createdAt)) errors.push('createdAt must be an ISO-8601 timestamp.');
  if (!isIsoTimestamp(record.updatedAt)) errors.push('updatedAt must be an ISO-8601 timestamp.');
  for (const field of REQUIRED_FIELDS[type] || []) {
    const value = record[field];
    if (Array.isArray(value) ? value.length === 0 : value === null || value === undefined || value === '') errors.push(`${field} is required.`);
  }
  if (type === 'EvidenceBundle') {
    if (record.status !== 'locked') errors.push('EvidenceBundle status must be locked.');
    if (!/^[a-f0-9]{64}$/i.test(String(record.payloadSha256 || ''))) errors.push('EvidenceBundle payloadSha256 must be a SHA-256 digest.');
    if (!object(record.payload)) errors.push('EvidenceBundle payload must be an object.');
  }
  if (type === 'ApprovedFact' && !['proposed', 'approved', 'revoked', 'superseded'].includes(String(record.approvalStatus || ''))) errors.push('ApprovedFact approvalStatus is invalid.');
  if (type === 'ResearchRun') {
    const supportedModules = ['backlinks', 'serp', 'keywords', 'localMarket'];
    if (!Array.isArray(record.requestedModules) || !record.requestedModules.length || record.requestedModules.some((module) => !supportedModules.includes(String(module)))) errors.push('ResearchRun requestedModules are invalid.');
    if (!['queued', 'running', 'completed', 'partial', 'failed', 'cancelled'].includes(String(record.status || ''))) errors.push('ResearchRun status is invalid.');
  }
  if (['SERPSnapshot', 'KeywordMetric', 'SearchConsoleMetric', 'CompetitorCandidate', 'CompetitorProfile', 'BacklinkSnapshot'].includes(type) && !String(record.rawSnapshotId || '').trim()) errors.push(`${type} requires an immutable rawSnapshotId.`);
  if (type === 'ProviderConnection' && /(?:api[_-]?key|secret|token|password|authorization|credential|login)/i.test(JSON.stringify(record))) errors.push('ProviderConnection must not contain credentials.');
  return { valid: errors.length === 0, errors };
}
