import type {
  EvidenceState,
  FindingCategory,
  FindingSeverity,
  TaskCategory,
  TaskPriority,
  UnifiedLead,
  UnifiedEvidence,
  EvidenceBundle,
  UnifiedFinding,
  UnifiedTask,
  UnifiedDossier,
  ContentPlan,
  AuditSnapshot,
  LocalAnalysisResult,
} from '../../contracts/src/index.js';

export interface EngineContext {
  now?: () => string;
  idFactory?: (prefix: string) => string;
  sha256?: (value: string) => Promise<string>;
}

export interface OpportunityScoreResult {
  score: number;
  tier: 'hot' | 'warm' | 'cool';
  evidenceState: 'calculated';
  components: Record<string, number>;
  formulaVersion: 'SPEC-6.6-v1';
}

export interface PriorityScoreResult {
  score: number;
  priority: TaskPriority;
}

export declare function normalizeLead(input: Record<string, unknown>, context?: EngineContext): UnifiedLead;
export declare function createEvidenceItem(leadId: string, evidenceType: UnifiedEvidence['evidenceType'], evidenceState: EvidenceState, payload: Record<string, unknown>, sourceUrl?: string, context?: EngineContext): Promise<UnifiedEvidence>;
export declare function lockEvidenceBundle(leadId: string, evidence: UnifiedEvidence[], sourceRevision?: string, context?: EngineContext): Promise<EvidenceBundle>;
export declare function calculateOpportunityScore(lead: UnifiedLead, audit?: AuditSnapshot): OpportunityScoreResult;
export declare function generateFindings(lead: UnifiedLead, audit?: AuditSnapshot, evidence?: UnifiedEvidence[], context?: EngineContext): UnifiedFinding[];
export declare function calculatePriority(businessImpact: number, severity: FindingSeverity, estimatedHours: number): PriorityScoreResult;
export declare function generateTasks(lead: UnifiedLead, findings: UnifiedFinding[], context?: EngineContext): UnifiedTask[];
export declare function assembleDossier(lead: UnifiedLead, evidenceBundle: EvidenceBundle, findings: UnifiedFinding[], tasks: UnifiedTask[], opportunity: OpportunityScoreResult, audit?: AuditSnapshot, context?: EngineContext): UnifiedDossier;
export declare function generateContentPlan(lead: UnifiedLead, findings: UnifiedFinding[], tasks: UnifiedTask[], context?: EngineContext): ContentPlan;
export declare function analyzeLead(input: Record<string, unknown>, audit?: AuditSnapshot, context?: EngineContext): Promise<LocalAnalysisResult>;
export declare const FINDING_TO_TASK_CATEGORY: Readonly<Record<FindingCategory, TaskCategory>>;

export interface CanonicalOpportunityInput {
  revenuePotential?: number | null;
  conversionImpact?: number | null;
  demandGap?: number | null;
  competitiveGap?: number | null;
  urgency?: number | null;
  evidenceConfidence?: number;
  ease?: number;
  risk?: number;
}

export declare function calculateEvidenceConfidence(components: import('../../contracts/src/index.js').EvidenceConfidenceComponents): number;
export declare function createEvidenceClaim(input: Partial<import('../../contracts/src/index.js').EvidenceClaim> & { businessId: string; field: string; value: unknown; provenance: import('../../contracts/src/index.js').EvidenceProvenance }, context?: EngineContext): import('../../contracts/src/index.js').EvidenceClaim;
export declare function buildBusinessDigitalTwin(lead: UnifiedLead, claims?: import('../../contracts/src/index.js').EvidenceClaim[], context?: EngineContext): import('../../contracts/src/index.js').BusinessDigitalTwin;
export declare function calculateGrowthOpportunity(input?: CanonicalOpportunityInput): { componentCoveragePercent: number; opportunityScore: number; executionModifier: number; priorityScore: number };
export declare function createGrowthOpportunity(input: Partial<import('../../contracts/src/index.js').GrowthOpportunity> & { businessId: string; title: string; objective: string }, context?: EngineContext): import('../../contracts/src/index.js').GrowthOpportunity;
export declare function createGrowthAction(input: Partial<import('../../contracts/src/index.js').GrowthAction> & { businessId: string; objective: string; actionType: string }, context?: EngineContext): import('../../contracts/src/index.js').GrowthAction;
export declare function createVerificationContract(input: Partial<import('../../contracts/src/index.js').GrowthVerification> & { businessId: string; actionId: string }, context?: EngineContext): import('../../contracts/src/index.js').GrowthVerification;
