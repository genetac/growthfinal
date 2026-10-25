export type CanonicalStatus = 'active' | 'archived' | 'deleted' | 'draft' | 'locked';
export type EvidenceState = 'measured' | 'observed' | 'calculated' | 'not-measured';
export type ContentTruthState = 'client-supplied' | 'approved-fact' | 'generated-draft' | 'rejected-claim';
export type CanonicalRole = 'admin' | 'member' | 'viewer';
export type LocalRole = 'admin' | 'member' | 'viewer';
export type GrowthScanMode = 'maps' | 'website';

export interface GrowthScanCommand {
  mode: GrowthScanMode;
  name?: string;
  category: string;
  city: string;
  country: string;
  website?: string;
  phone?: string;
  address?: string;
  primaryGoal?: string;
  placeId?: string;
  mapsUrl?: string;
}

export interface MapDiscoveryCandidate {
  placeId: string;
  name: string;
  category: string;
  address: string;
  city: string;
  country: string;
  website: string;
  phone: string;
  mapsUrl: string;
  rating: number | null;
  reviewCount: number | null;
  growthPriority: number;
  evidenceState: EvidenceState;
}

export interface BaseRecord {
  id: string;
  type: string;
  contractVersion: '1.0.0';
  schemaVersion: number;
  createdAt: string;
  updatedAt: string;
  source: Record<string, unknown>;
  status: CanonicalStatus;
}

export interface UnifiedLead extends BaseRecord {
  type: 'Lead';
  name: string;
  address: string;
  phone: string;
  website: string;
  rating: number | null;
  reviewCount: number | null;
  category: string;
  hours: string;
  mapsUrl: string;
  _mapsKey: string;
  socialMedia: Record<string, unknown>;
  competitorCount: number;
  city: string;
  description: string;
}

export type FindingCategory = 'seo' | 'performance' | 'gbp' | 'review' | 'geo' | 'local' | 'schema' | 'content' | 'trust' | 'security' | 'accessibility' | 'analytics';
export type FindingSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info' | 'win';

export interface UnifiedFinding extends BaseRecord {
  type: 'Finding';
  leadId: string;
  category: FindingCategory;
  severity: FindingSeverity;
  title: string;
  description: string;
  reason: string;
  businessImpact: string;
  implementation: string;
  validation: string;
  evidenceIds: string[];
  aiReady: boolean;
  completed: boolean;
  completedAt: string | null;
  metric?: { value: number | string | null; evidenceState: EvidenceState };
}

export type TaskCategory = 'SEO' | 'Performance' | 'Local' | 'Conversion' | 'AI Search' | 'Accessibility' | 'Analytics' | 'Content' | 'Trust' | 'Schema' | 'Security';
export type TaskPriority = 'very-high' | 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'in-progress' | 'completed' | 'skipped';

export interface UnifiedTask extends Omit<BaseRecord, 'status'> {
  type: 'Task';
  leadId: string;
  findingIds: string[];
  category: TaskCategory;
  title: string;
  problem: string;
  reason: string;
  businessImpact: string;
  implementation: string;
  validation: string;
  priority: TaskPriority;
  priorityScore: number;
  estimatedHours: number;
  revenuePotential: number;
  revenueEvidenceState: 'calculated';
  revenueAssumptions: string;
  aiReady: boolean;
  aiAction: string;
  status: TaskStatus;
  assignee: string;
  dueDate: string | null;
}

export type EvidenceType = 'maps-data' | 'manual-input' | 'business-input' | 'on-page-seo' | 'pagespeed' | 'competitor' | 'geo' | 'local' | 'social';
export interface UnifiedEvidence extends BaseRecord {
  type: 'EvidenceItem';
  leadId: string;
  evidenceType: EvidenceType;
  evidenceState: EvidenceState;
  capturedAt: string;
  sourceUrl: string;
  payload: Record<string, unknown>;
  payloadSha256: string;
}

export interface EvidenceBundle extends BaseRecord {
  type: 'EvidenceBundle';
  leadId: string;
  sourceRevision: string;
  status: 'locked';
  payloadSha256: string;
  payload: UnifiedEvidence[];
  lockedAt: string;
}

export interface ScoreMetric<T = number | null> {
  value: T;
  evidenceState: EvidenceState;
  label: string;
}

export interface UnifiedDossier extends BaseRecord {
  type: 'UnifiedDossier';
  leadId: string;
  lead: UnifiedLead;
  evidenceBundleId: string;
  evidenceBundleSha256: string;
  scores: {
    opportunity: ScoreMetric<number>;
    seo: ScoreMetric;
    mobile: ScoreMetric;
    geo: ScoreMetric;
    local: ScoreMetric;
  };
  headline: string;
  executiveSummary: string;
  findings: UnifiedFinding[];
  tasks: UnifiedTask[];
  priorityActions: string[];
  evidenceBoundary: string;
  generatedAt: string;
  generatorVersion: string;
  presentation?: UnifiedDossierPresentation;
}

export interface UnifiedDossierPresentation {
  schemaVersion: '1.0';
  identity: {
    name: string;
    category: string;
    market: string;
    website: string;
    primaryGoal: string;
  };
  headline: string;
  executiveSummary: string;
  scores: Array<{
    key: 'visibility' | 'website' | 'local' | 'authority';
    label: string;
    value: number;
    evidenceState: EvidenceState;
  }>;
  findings: UnifiedFinding[];
  commands: UnifiedTask[];
  competitors: Array<{
    name: string;
    position: string;
    url: string;
    evidenceState: EvidenceState;
  }>;
  evidence: Array<{
    label: string;
    value: string;
    evidenceState: EvidenceState;
    capturedAt: string;
  }>;
  delivery: {
    strategyStatus: string;
    websiteStatus: string;
    contentCount: number;
    authorityCount: number;
  };
}

export interface ContentSuggestion {
  id: string;
  type: 'blog-post' | 'faq' | 'landing-page' | 'meta' | 'schema' | 'alt-text';
  title: string;
  aiAction: 'generate-article' | 'generate-faq' | 'generate-landing-page' | 'generate-meta' | 'generate-schema' | 'generate-alt-text';
  requiredInputs: string[];
  expectedOutput: string;
  reason: string;
  status: 'suggested' | 'approved' | 'generated' | 'published';
  evidenceState: 'calculated';
}

export interface ContentPlan extends BaseRecord {
  type: 'ContentPlan';
  leadId: string;
  title: string;
  gapSummary: string;
  suggestions: ContentSuggestion[];
  sourceTaskIds: string[];
  generatedAt: string;
}

export interface AuditSnapshot {
  seoScore?: number;
  mobileScore?: number;
  gbpScore?: number;
  rating?: number;
  reviewCount?: number;
  competitorSeoScore?: number;
  geoScore?: number;
  localScore?: number;
  https?: boolean;
  titlePresent?: boolean;
  metaDescriptionPresent?: boolean;
  h1Present?: boolean;
  hasSchema?: boolean;
  phoneOnPage?: boolean;
  addressOnPage?: boolean;
  faqPresent?: boolean;
  analyticsPresent?: boolean;
  [key: string]: unknown;
}

export interface LocalAnalysisResult {
  lead: UnifiedLead;
  evidence: UnifiedEvidence[];
  evidenceBundle: EvidenceBundle;
  opportunity: { score: number; tier: 'hot' | 'warm' | 'cool'; evidenceState: 'calculated'; components: Record<string, number>; formulaVersion: string };
  findings: UnifiedFinding[];
  tasks: UnifiedTask[];
  dossier: UnifiedDossier;
  contentPlan: ContentPlan;
}

export type CanonicalRecordType =
  | 'Lead' | 'EvidenceItem' | 'EvidenceBundle' | 'ApprovedFact' | 'Artifact'
  | 'AIGenerationRequest' | 'AIGenerationResult' | 'IntakeEvent' | 'OutboxMessage'
  | 'DeliveryAttempt' | 'AuditEvent' | 'RecoveryCheckpoint' | 'ProviderConnection'
  | 'ResearchRun' | 'ProviderQuery' | 'SERPSnapshot' | 'KeywordMetric'
  | 'SearchConsoleMetric' | 'CompetitorCandidate' | 'ApprovedCompetitor'
  | 'CompetitorProfile' | 'BacklinkSnapshot' | 'KeywordCluster' | 'PageTarget'
  | 'Finding' | 'Task' | 'UnifiedDossier' | 'ContentPlan';

export interface ApprovedFact extends BaseRecord {
  type: 'ApprovedFact'; leadId: string; key: string; value: unknown; evidenceIds: string[]; approvedBy: string; approvedAt: string;
}
export interface Artifact extends BaseRecord { type: 'Artifact'; leadId: string; artifactType: string; format: string; payload: unknown; }
export interface AIGenerationRequest extends Omit<BaseRecord, 'status'> { type: 'AIGenerationRequest'; leadId: string; route: string; provider: string; model: string; evidenceBundleId: string; status: 'queued' | 'running' | 'completed' | 'failed' | 'paused'; }
export interface AIGenerationResult extends BaseRecord { type: 'AIGenerationResult'; requestId: string; provider: string; model: string; output: unknown; tokenUsage?: number; estimatedCost?: number; }
export interface AuditEvent extends BaseRecord { type: 'AuditEvent'; eventType: string; actor: string; leadId?: string; payload: Record<string, unknown>; }

// Mobile delivery records are adapter-specific records layered over canonical entities.
export interface BusinessRecord {
  id: string; name: string; category: string; city: string; website: string; phone: string; description: string;
  address?: string; hours?: string; rating?: number | null; reviewCount?: number | null; mapsUrl?: string; _mapsKey?: string;
  source: string; evidenceState: EvidenceState; contentState?: ContentTruthState; createdAt: string; updatedAt?: string;
  audit?: AuditSnapshot;
}
export interface ClientIntakeRecord {
  id: string; businessId: string; tagline: string; email: string; hours: string; address: string; primaryColor: string; contactName: string;
  services: string[]; facts: string[]; notes: string; logoImage: string; coverImage: string; approved: boolean; createdAt: string; updatedAt: string;
}
export interface ActivityRecord { id: string; type: string; title: string; entityId: string; detail: string; actorRole: LocalRole; createdAt: string; }
export type ProposalStatus = 'draft' | 'sent' | 'accepted' | 'declined';
export type ProjectStatus = 'draft' | 'review' | 'approved' | 'ready' | 'published' | 'archived';
export type SyncEntity = 'workspace' | 'lead' | 'intake' | 'project' | 'proposal' | 'activity' | 'settings' | 'finding' | 'task' | 'dossier' | 'content-plan';
export type SyncAction = 'create' | 'update' | 'delete' | 'approve';
export interface WebsiteSpecification {
  schemaVersion: '1.0.0'; business: BusinessRecord; intakeId?: string; template: 'local-service' | 'restaurant'; templateVersion: string; rendererVersion: string;
  style: 'clean' | 'bold' | 'warm'; accent: string; offer: string; cta: string; services: string[]; facts: string[];
  brand?: { tagline: string; email: string; hours: string; address: string; primaryColor: string; logoImage: string; coverImage: string };
  truthState: 'generated-draft';
}
export interface WebsiteProject {
  id: string; businessId: string; businessName: string; template: WebsiteSpecification['template']; specification: WebsiteSpecification; html: string; status: ProjectStatus;
  createdAt: string; updatedAt?: string; reviewRequestedAt?: string; approvedAt?: string; readyAt?: string; publishedAt?: string;
  approvals?: Array<{ role: LocalRole; at: string; note: string }>;
}
export interface ProposalRecord {
  id: string; businessId: string; projectId?: string; packageName: string; currency: 'EUR' | 'USD' | 'GBP'; price: number; recurringPrice: number;
  scope: string[]; notes: string; status: ProposalStatus; createdAt: string; updatedAt: string; acceptedAt?: string;
}
export interface SyncOperation { id: string; action: SyncAction; entityType: SyncEntity; entityId: string; createdAt: string; }
export interface PublicWorkspaceSettings { workspaceName: string; currency: 'EUR' | 'USD' | 'GBP'; language: 'en' | 'lt'; defaultPrice: number; defaultRecurringPrice: number; }
export interface WorkspaceSnapshot {
  version: '0.2.0' | '0.3.0' | '0.3.1' | '0.4.0' | '0.5.0' | '0.6.0'; workspaceId: string; leads: BusinessRecord[]; intakes: ClientIntakeRecord[];
  projects: WebsiteProject[]; proposals: ProposalRecord[]; activities: ActivityRecord[]; settings: PublicWorkspaceSettings; updatedAt: string;
  findings?: UnifiedFinding[]; tasks?: UnifiedTask[]; dossiers?: UnifiedDossier[]; contentPlans?: ContentPlan[]; evidenceBundles?: EvidenceBundle[];
  scans?: ScanRecord[]; aiJobs?: AiJobRecord[]; reviews?: ReviewRecord[];
}
export interface SyncRequest { workspaceId: string; baseVersion: number; force?: boolean; operations: SyncOperation[]; snapshot: WorkspaceSnapshot; }
export interface SyncResponse { ok: true; version: number; acceptedOperations: string[]; serverTime: string; snapshot: WorkspaceSnapshot; }
export interface SyncConflictResponse { ok: false; error: 'version_conflict'; version: number; snapshot: WorkspaceSnapshot; }


export interface ScanRecord { id: string; businessId: string; status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'; version: string; startedAt: string; completedAt?: string; result?: LocalAnalysisResult; }
export interface AiJobRecord { id: string; businessId: string; route: string; status: 'queued' | 'running' | 'completed' | 'failed' | 'paused'; provider: string; model: string; result?: unknown; error?: string; createdAt: string; updatedAt: string; }
export interface ReviewRecord { id: string; businessId: string; evidenceBundleId: string; headline: string; executiveSummary: string; priorityActions: string[]; evidenceBoundary: string; content: string; status: 'draft' | 'completed' | 'failed'; provider: string; createdAt: string; updatedAt: string; }

export interface ApiBusinessListResponse { businesses: UnifiedLead[]; }
export interface ApiScanRequest { businessId: string; audit?: AuditSnapshot; }
export interface ApiScanResponse { scanId: string; status: 'completed'; result: LocalAnalysisResult; }

// Growth OS canonical growth architecture v1 (v9.19.0 foundation)
export type EvidenceProvenance =
  | 'direct-observation'
  | 'google-first-party'
  | 'first-party-measured'
  | 'external-dataset'
  | 'owner-reported'
  | 'calculated'
  | 'ai-inference'
  | 'unknown';

export type EvidenceQualityState = 'verified' | 'supported' | 'suggested' | 'unknown' | 'conflicted';

export interface EvidenceConfidenceComponents {
  sourceTrust: number;
  recency: number;
  entityMatch: number;
  agreement: number;
  coverage: number;
}

export interface EvidenceClaim extends BaseRecord {
  type: 'EvidenceClaim';
  businessId: string;
  field: string;
  value: unknown;
  provenance: EvidenceProvenance;
  qualityState: EvidenceQualityState;
  provider: string;
  sourceUrl: string;
  observedAt: string;
  confidence: number;
  confidenceComponents: EvidenceConfidenceComponents;
  evidenceIds: string[];
  scope: Record<string, unknown>;
  payloadHash: string;
  supersededBy: string;
  note: string;
}

export interface BusinessEconomics extends BaseRecord {
  type: 'BusinessEconomics';
  businessId: string;
  currency: string;
  averageTransactionValue: number | null;
  grossProfitPerSale: number | null;
  leadToSaleRate: number | null;
  visitorToLeadRate: number | null;
  phoneCallCloseRate: number | null;
  bookingCloseRate: number | null;
  repeatPurchaseRate: number | null;
  repeatPurchaseValue: number | null;
  customerLifetimeValue: number | null;
  currentWeeklyLeads: number | null;
  weeklyLeadCapacity: number | null;
  monthlyMarketingBudget: number | null;
  highestMarginServices: string[];
  priorityServices: string[];
  undesirableServices: string[];
  geographicRadiusKm: number | null;
  seasonality: string;
  growthObjective: string;
  targets: {
    organicAveragePosition: number | null;
    organicCtr: number | null;
    visitorToLeadRate: number | null;
    phoneCallCloseRate: number | null;
    bookingCloseRate: number | null;
    leadToSaleRate: number | null;
    repeatPurchaseRate: number | null;
  };
  provenance: 'owner-reported' | 'first-party-measured' | 'calculated' | 'unknown';
}

export interface BusinessDigitalTwin extends BaseRecord {
  type: 'BusinessDigitalTwin';
  businessId: string;
  identity: {
    name: string;
    legalName: string;
    companyCode: string;
    domain: string;
    googleBusinessProfileId: string;
    phones: string[];
    emails: string[];
    addresses: string[];
    serviceAreas: string[];
  };
  offerGraph: Record<string, unknown>;
  customerGraph: Record<string, unknown>;
  conversionGraph: Record<string, unknown>;
  contentGraph: Record<string, unknown>;
  proofGraph: Record<string, unknown>;
  competitorGraph: Record<string, unknown>;
  executionGraph: {
    findingIds: string[];
    opportunityIds: string[];
    taskIds: string[];
    actionIds: string[];
    executionIds: string[];
    verificationIds: string[];
  };
  metricGraph: Record<string, unknown>;
  evidenceClaimIds: string[];
  economicsId: string;
}

export type OpportunityStatus = 'open' | 'prioritized' | 'blocked' | 'accepted' | 'dismissed' | 'completed';
export interface GrowthOpportunity extends Omit<BaseRecord, 'status'> {
  type: 'Opportunity';
  businessId: string;
  findingIds: string[];
  evidenceClaimIds: string[];
  title: string;
  objective: string;
  category: FindingCategory | 'conversion' | 'authority' | 'economics' | 'operations' | 'retention';
  status: OpportunityStatus;
  revenuePotential: number | null;
  conversionImpact: number | null;
  demandGap: number | null;
  competitiveGap: number | null;
  urgency: number | null;
  evidenceConfidence: number;
  ease: number;
  risk: number;
  componentCoveragePercent: number;
  opportunityScore: number;
  executionModifier: number;
  priorityScore: number;
  expectedValue: { low: number | null; high: number | null; currency: string; basis: string };
}

export type GrowthActionStatus = 'draft' | 'ready' | 'blocked' | 'approved' | 'executing' | 'executed' | 'failed' | 'rolled-back' | 'verified';
export interface GrowthAction extends Omit<BaseRecord, 'status'> {
  type: 'GrowthAction';
  businessId: string;
  opportunityId: string;
  objective: string;
  actionType: string;
  target: string;
  reason: string;
  evidenceClaimIds: string[];
  expectedValue: GrowthOpportunity['expectedValue'];
  confidence: number;
  risk: number;
  effort: number;
  cost: { amount: number | null; currency: string; providerCost: number | null };
  dependencies: string[];
  reversible: boolean;
  rollback: Record<string, unknown>;
  approvalPolicy: string;
  executionConnector: string;
  verificationPlan: Record<string, unknown>;
  idempotencyKey: string;
  status: GrowthActionStatus;
}


export type ConnectorHealthState = 'ready' | 'degraded' | 'not-configured' | 'not-applicable' | 'manual-only';
export type ConnectorCapabilityMode = 'read' | 'write' | 'verify' | 'rollback';
export interface ConnectorCapability {
  id: string;
  label: string;
  mode: ConnectorCapabilityMode;
  actionTypes: string[];
  description: string;
  externalEffect: boolean;
  approvalRequired: boolean;
  reversible: boolean;
}
export interface GrowthConnectorState {
  id: string;
  label: string;
  kind: 'managed-site' | 'cms' | 'business-profile' | 'manual';
  health: ConnectorHealthState;
  configured: boolean;
  executionMode: 'framework-disabled' | 'manual-only';
  frameworkExecutionEnabled: false;
  capabilities: ConnectorCapability[];
  blockers: string[];
  evidence: string[];
  boundary: string;
}
export type ConnectorActionMatchState = 'ready' | 'partial' | 'not-configured' | 'manual-only' | 'unsupported';
export interface ConnectorActionMatch {
  actionId: string;
  actionType: string;
  connectorId: string;
  connectorLabel: string;
  capabilityIds: string[];
  state: ConnectorActionMatchState;
  frameworkExecutionEnabled: false;
  automationReady: false;
  blockers: string[];
  reason: string;
}

export type ExecutionStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled' | 'rolled-back';
export interface GrowthExecution extends Omit<BaseRecord, 'status'> {
  type: 'Execution';
  businessId: string;
  actionId: string;
  connector: string;
  idempotencyKey: string;
  startedAt: string | null;
  completedAt: string | null;
  attempts: number;
  status: ExecutionStatus;
  result: Record<string, unknown>;
  error: string;
  cost: { amount: number; currency: string };
}

export type VerificationStatus = 'pending' | 'verified' | 'failed' | 'inconclusive';
export interface GrowthVerification extends Omit<BaseRecord, 'status'> {
  type: 'Verification';
  businessId: string;
  actionId: string;
  executionId: string;
  precondition: Record<string, unknown>;
  postcondition: Record<string, unknown>;
  measurement: Record<string, unknown>;
  evidenceClaimIds: string[];
  checkedAt: string | null;
  status: VerificationStatus;
  note: string;
}
export type VerificationCheckState = 'pass' | 'fail' | 'unknown' | 'not-applicable';
export interface VerificationReceiptCheck {
  id: string;
  label: string;
  state: VerificationCheckState;
  required: boolean;
  expected: unknown;
  observed: unknown;
  note: string;
}
export interface VerificationReceipt extends Omit<BaseRecord, 'status'> {
  type: 'VerificationReceipt';
  businessId: string;
  workflowId: string;
  executionAttemptId: string;
  actionId: string;
  actionContractHash: string;
  authorizationSnapshotHash: string;
  connectorId: string;
  verifierType: string;
  precondition: Record<string, unknown>;
  expectedPostcondition: Record<string, unknown>;
  observedPostcondition: Record<string, unknown>;
  measurement: Record<string, unknown>;
  checks: VerificationReceiptCheck[];
  evidenceClaimIds: string[];
  checkedAt: string | null;
  status: VerificationStatus;
  note: string;
}

export type PolicyAuthorizationState = 'blocked' | 'manual-only' | 'approval-required' | 'eligible-after-approval' | 'automatic-eligible';
export type PolicyGateState = 'pass' | 'fail' | 'unknown' | 'not-applicable';
export interface GrowthPolicy extends BaseRecord {
  type: 'Policy';
  businessId: string;
  autonomyLevel: 0 | 1 | 2 | 3 | 4 | 5;
  maxMonthlySpend: number | null;
  currency: string;
  maxRiskForAutomaticExecution: number;
  minConfidenceForAutomaticExecution: number;
  requireReversibleForAutomaticExecution: boolean;
  externalEffectsRequireApproval: boolean;
  unknownCostBlocksAutomaticExecution: boolean;
  forbiddenActionTypes: string[];
  protectedTargets: string[];
  rules: Record<string, unknown>;
}
export interface PolicyAuthorizationGate {
  id: string;
  label: string;
  state: PolicyGateState;
  hardBlock: boolean;
  note: string;
}
export interface PolicyAuthorizationDecision extends BaseRecord {
  type: 'PolicyAuthorization';
  businessId: string;
  policyId: string;
  actionId: string;
  actionContractHash: string;
  connectorRunId: string;
  connectorId: string;
  approvalId: string;
  state: PolicyAuthorizationState;
  futureAutomaticEligibility: boolean;
  frameworkExecutionEnabled: false;
  gates: PolicyAuthorizationGate[];
  blockers: string[];
  reasons: string[];
}
