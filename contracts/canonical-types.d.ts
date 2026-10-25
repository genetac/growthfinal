// Auto-aligned in v9.5.9.0 (B0 fix §C.2.8) to match REQUIRED_FIELDS in
// canonical-contracts.js. The tests/contracts-types-sync.test.js test
// asserts every required field is declared here.
export type CanonicalStatus = string;
export interface BaseRecord {
  id: string;
  type: string;
  contractVersion: '1.0.0';
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  source?: Record<string, unknown>;
  status: CanonicalStatus;
}
export interface Lead extends BaseRecord { type: 'Lead'; name: string; address?: string; phone?: string; website?: string; }
export interface EvidenceItem extends BaseRecord { type: 'EvidenceItem'; leadId: string; evidenceType: string; capturedAt: string; payload?: Record<string, unknown>; }
export interface EvidenceBundle extends BaseRecord { type: 'EvidenceBundle'; leadId: string; sourceRevision: string; status: 'locked'; capturedAt?: string; lockedAt: string; hashAlgorithm: 'SHA-256'; payloadSha256: string; payloadBytes?: number; payload: Record<string, unknown>; }
export interface ApprovedFact extends BaseRecord { type: 'ApprovedFact'; leadId: string; statement: string; evidenceIds: string[]; approvalStatus: 'proposed' | 'approved' | 'revoked' | 'superseded'; }
export interface Artifact extends BaseRecord { type: 'Artifact'; leadId: string; artifactType: string; status: CanonicalStatus; }
export interface AIGenerationRequest extends BaseRecord { type: 'AIGenerationRequest'; leadId: string; requestType: string; provider: string; model: string; evidenceBundleId: string; }
export interface AIGenerationResult extends BaseRecord { type: 'AIGenerationResult'; requestId: string; status: CanonicalStatus; }
export interface IntakeEvent extends BaseRecord { type: 'IntakeEvent'; eventType: string; entityType: string; entityId: string; payload?: Record<string, unknown>; }
export interface OutboxMessage extends BaseRecord { type: 'OutboxMessage'; leadId: string; channel: string; recipient: string; status: CanonicalStatus; }
export interface DeliveryAttempt extends BaseRecord { type: 'DeliveryAttempt'; messageId: string; attemptNumber: number; attemptedAt: string; status: CanonicalStatus; }
export interface ProviderQuery extends BaseRecord { type: 'ProviderQuery'; provider: string; queryType: string; status: CanonicalStatus; }

export interface ProviderConnection extends BaseRecord { type: 'ProviderConnection'; provider: string; connectionStatus: string; modules?: Record<string, boolean>; }
export interface ResearchRun extends BaseRecord { type: 'ResearchRun'; leadId: string; provider: string; requestedModules: Array<'backlinks' | 'serp' | 'keywords' | 'localMarket'>; requestedAt: string; status: CanonicalStatus; }
export interface SERPSnapshot extends BaseRecord { type: 'SERPSnapshot'; leadId: string; researchRunId: string; query: string; capturedAt: string; rawSnapshotId: string; }
export interface KeywordMetric extends BaseRecord { type: 'KeywordMetric'; leadId: string; researchRunId: string; keyword: string; database: string; fetchedAt: string; rawSnapshotId: string; }
export interface SearchConsoleMetric extends BaseRecord { type: 'SearchConsoleMetric'; leadId: string; property: string; query: string; page: string; startDate: string; endDate: string; fetchedAt: string; rawSnapshotId: string; }
export interface CompetitorCandidate extends BaseRecord { type: 'CompetitorCandidate'; leadId: string; researchRunId: string; domain: string; sourceSerpSnapshotId: string; rawSnapshotId: string; }
export interface ApprovedCompetitor extends BaseRecord { type: 'ApprovedCompetitor'; leadId: string; candidateId: string; approvalStatus: 'proposed' | 'approved' | 'rejected' | 'superseded'; }
export interface CompetitorProfile extends BaseRecord { type: 'CompetitorProfile'; leadId: string; competitorId: string; profiledAt: string; rawSnapshotId: string; }
export interface BacklinkSnapshot extends BaseRecord { type: 'BacklinkSnapshot'; leadId: string; researchRunId: string; target: string; capturedAt: string; rawSnapshotId: string; }
export interface KeywordCluster extends BaseRecord { type: 'KeywordCluster'; leadId: string; name: string; approvalStatus: 'proposed' | 'approved' | 'rejected' | 'superseded'; keywordMetricIds: string[]; }
export interface PageTarget extends BaseRecord { type: 'PageTarget'; leadId: string; targetUrl: string; approvalStatus: 'proposed' | 'approved' | 'rejected' | 'superseded'; }
export interface RecoveryCheckpoint extends BaseRecord { type: 'RecoveryCheckpoint'; checkpointType: string; status: CanonicalStatus; }
export interface AuditEvent extends BaseRecord { type: 'AuditEvent'; action: string; actorType: string; }
