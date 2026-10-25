/* Compatibility factories backed by the Phase A.1 canonical contract. */
import { createCanonicalRecord } from './contracts/canonical-contracts.js';
import { EVENT_TYPES } from './events/event-registry.js';

const make = (type, defaults = {}) => (fields = {}) => createCanonicalRecord(type, { ...defaults, ...fields });

export const Records = Object.freeze({
  Lead: make('Lead', { name: '', status: 'captured' }),
  EvidenceItem: make('EvidenceItem', { leadId: '', evidenceType: '', capturedAt: '', status: 'captured' }),
  EvidenceBundle: make('EvidenceBundle', { leadId: '', sourceRevision: '', status: 'locked', lockedAt: '', payloadSha256: '', payload: {} }),
  ApprovedFact: make('ApprovedFact', { leadId: '', statement: '', evidenceIds: [], approvalStatus: 'proposed', status: 'proposed' }),
  Artifact: make('Artifact', { leadId: '', artifactType: '', status: 'draft' }),
  AIGenerationRequest: make('AIGenerationRequest', { leadId: '', requestType: '', provider: '', model: '', evidenceBundleId: '', status: 'requested' }),
  AIGenerationResult: make('AIGenerationResult', { requestId: '', status: 'pending' }),
  IntakeEvent: make('IntakeEvent', { eventType: '', entityType: '', entityId: '', status: 'recorded' }),
  OutboxMessage: make('OutboxMessage', { leadId: '', channel: '', recipient: '', status: 'queued' }),
  DeliveryAttempt: make('DeliveryAttempt', { messageId: '', attemptNumber: 1, attemptedAt: '', status: 'pending' }),
  ProviderQuery: make('ProviderQuery', { provider: '', queryType: '', status: 'pending' }),
  ProviderConnection: make('ProviderConnection', { provider: '', connectionStatus: 'not-connected', status: 'saved' }),
  ResearchRun: make('ResearchRun', { leadId: '', provider: '', requestedModules: [], requestedAt: '', status: 'queued' }),
  SERPSnapshot: make('SERPSnapshot', { leadId: '', researchRunId: '', query: '', capturedAt: '', rawSnapshotId: '', status: 'completed' }),
  KeywordMetric: make('KeywordMetric', { leadId: '', researchRunId: '', keyword: '', database: '', fetchedAt: '', rawSnapshotId: '', status: 'completed' }),
  SearchConsoleMetric: make('SearchConsoleMetric', { leadId: '', property: '', query: '', page: '', startDate: '', endDate: '', fetchedAt: '', rawSnapshotId: '', status: 'completed' }),
  CompetitorCandidate: make('CompetitorCandidate', { leadId: '', researchRunId: '', domain: '', sourceSerpSnapshotId: '', rawSnapshotId: '', status: 'completed' }),
  ApprovedCompetitor: make('ApprovedCompetitor', { leadId: '', candidateId: '', approvalStatus: 'proposed', status: 'proposed' }),
  CompetitorProfile: make('CompetitorProfile', { leadId: '', competitorId: '', profiledAt: '', rawSnapshotId: '', status: 'completed' }),
  BacklinkSnapshot: make('BacklinkSnapshot', { leadId: '', researchRunId: '', target: '', capturedAt: '', rawSnapshotId: '', status: 'completed' }),
  KeywordCluster: make('KeywordCluster', { leadId: '', name: '', approvalStatus: 'proposed', keywordMetricIds: [], status: 'proposed' }),
  PageTarget: make('PageTarget', { leadId: '', targetUrl: '', approvalStatus: 'proposed', status: 'proposed' }),
  RecoveryCheckpoint: make('RecoveryCheckpoint', { checkpointType: '', status: 'created' }),
  AuditEvent: make('AuditEvent', { action: '', actorType: 'system', status: 'recorded' })
});

export const EventTypes = EVENT_TYPES;
