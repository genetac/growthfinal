export const CONTENT_INTELLIGENCE_SCHEMA_VERSION = 1 as const;

export type ContentArtifactType =
  | "sales-pitch"
  | "cold-email"
  | "follow-up-email"
  | "proposal"
  | "client-report"
  | "seo-plan"
  | "keyword-plan"
  | "backlink-plan"
  | "backlink-outreach"
  | "content-brief"
  | "landing-page"
  | "article-draft"
  | "gbp-post"
  | "local-page";

export type ContentArtifactStatus =
  | "brief"
  | "draft"
  | "validation"
  | "review"
  | "approved"
  | "rejected"
  | "sent"
  | "published"
  | "blocked"
  | "superseded";

export type VoiceProfileScope = "workspace" | "business" | "operator";

export type VoiceProfilePresetId =
  | "direct-commercial"
  | "consultative"
  | "technical-evidence-first"
  | "warm-local-business"
  | "premium-minimal";

export type VoiceLearningSourceKind =
  | "approved-copy"
  | "sent-outreach"
  | "published-content"
  | "operator-edit"
  | "rejected-draft"
  | "unapproved-generated"
  | "competitor-copy"
  | "raw-scraped-copy";

export type VoiceLearningSource = {
  id: string;
  kind: VoiceLearningSourceKind;
  text: string;
  language: string;
  workspaceId?: string;
  businessId?: string | null;
  artifactId?: string;
  artifactStatus?: ContentArtifactStatus;
  approvedByOperator?: boolean;
  weight?: number;
};

export type VoiceTextFeatures = {
  sentenceCount: number;
  wordCount: number;
  averageSentenceWords: number;
  sentenceLengthVariation: number;
  fragmentRate: number;
  contractionRate: number;
  questionRate: number;
  exclamationRate: number;
  firstPersonRate: number;
  secondPersonRate: number;
  formality: number;
  directness: number;
  warmth: number;
  salesPressure: number;
  technicalDepth: number;
};

export type VoiceProfileDerivation = {
  origin: "derived" | "explicit" | "preset-seeded";
  reason: string;
  parentProfileId: string | null;
  presetId: VoiceProfilePresetId | null;
  sourceIds: string[];
  sourceKinds: VoiceLearningSourceKind[];
};

export type VoiceMatchFinding = {
  code:
    | "LANGUAGE_MISMATCH"
    | "AVOIDED_TERM"
    | "PREFERRED_TERM_ABSENT"
    | "SENTENCE_LENGTH_DRIFT"
    | "DIRECTNESS_DRIFT"
    | "WARMTH_DRIFT"
    | "FORMALITY_DRIFT"
    | "SALES_PRESSURE_DRIFT"
    | "TECHNICAL_DEPTH_DRIFT";
  severity: "info" | "review";
  message: string;
  term?: string;
};

export type VoiceMatchResult = {
  profileId: string;
  requestedLanguage: string;
  profileLanguage: string;
  score: number | null;
  state: "pass" | "review";
  observed: VoiceTextFeatures | null;
  findings: VoiceMatchFinding[];
};

export type VoiceProfileResolution = {
  profile: VoiceProfile;
  source: "explicit" | "business" | "operator" | "workspace" | "preset";
  status: "resolved" | "preset-fallback" | "language-mismatch-fallback";
  requestedLanguage: string;
  warnings: string[];
};

export type VoiceProfile = {
  /** Immutable row/revision id. */
  id: string;
  /** Stable lineage key shared by every version of one profile. */
  profileKey: string;
  workspaceId: string;
  businessId: string | null;
  scope: VoiceProfileScope;
  language: string;
  version: number;
  formality: number;
  directness: number;
  warmth: number;
  salesPressure: number;
  technicalDepth: number;
  preferredTerms: string[];
  avoidedTerms: string[];
  sentencePreferences: {
    averageLength: "short" | "medium" | "long" | "mixed";
    fragmentsAllowed: boolean;
    contractionsAllowed: boolean;
  };
  ctaStyle: "soft" | "direct" | "consultative" | "transactional";
  voiceNotes: string[];
  sourceArtifactIds: string[];
  derivation?: VoiceProfileDerivation;
  createdAt: string;
  updatedAt: string;
};

export type ProtectedSpanKind =
  | "keyword"
  | "metric"
  | "business-name"
  | "organization-name"
  | "legal-name"
  | "person-name"
  | "address"
  | "phone"
  | "email"
  | "url"
  | "schema-type"
  | "source-quote"
  | "product-name"
  | "evidence-id"
  | "claim-id"
  | "action-id";

export type ProtectedSpan = {
  id: string;
  kind: ProtectedSpanKind;
  value: string;
  replacementToken: string;
  sourceRef?: string;
  required: boolean;
};

export type ContentClaimClass =
  | "factual"
  | "measured"
  | "inference"
  | "recommendation"
  | "opinion"
  | "cta"
  | "quote";

export type ClaimGroundingStatus =
  | "grounded"
  | "partially-grounded"
  | "unsupported"
  | "not-evidence-required";

export type ClaimResolution = "keep" | "rewrite" | "remove" | "human-review";


export type ContentClaimCandidate = {
  /** Optional stable id supplied by a claim extractor. */
  id?: string;
  /** Exact claim text as it appears in the artifact. */
  text: string;
  /** Explicit class wins over deterministic fallback classification. */
  claimClass?: ContentClaimClass;
  /** Canonical RC38 Evidence ids proposed as support. */
  evidenceIds?: string[];
  /** Canonical RC38 Claim ids proposed as support. */
  canonicalClaimIds?: string[];
  /** Forces evidence even for normally non-evidentiary classes such as CTA/recommendation. */
  requiresEvidence?: boolean;
  /** Marks that inference language is explicit in the surface text. */
  explicitInferenceLanguage?: boolean;
};

export type GroundingEvidenceSnapshot = {
  id: string;
  workspaceId: string;
  businessId: string | null;
  status: string;
  freshness: string;
  sourceReliability: number | null;
  extractionConfidence: number | null;
  degradedProvenance: boolean;
  observationId: string | null;
};

export type GroundingCanonicalClaimSnapshot = {
  id: string;
  workspaceId: string;
  businessId: string;
  subject: string;
  predicate: string;
  value: unknown;
  state: string;
  origin: string;
  confidence: number | null;
  supportEvidenceIds: string[];
  contradictEvidenceIds: string[];
  contextEvidenceIds: string[];
};

export type ClaimGroundingContext = {
  workspaceId: string;
  businessId: string;
  evidence: GroundingEvidenceSnapshot[];
  claims: GroundingCanonicalClaimSnapshot[];
};

export type ClaimGroundingFindingCode =
  | "EMPTY_CLAIM"
  | "UNKNOWN_EVIDENCE_ID"
  | "UNKNOWN_CANONICAL_CLAIM_ID"
  | "CROSS_WORKSPACE_REFERENCE"
  | "CROSS_BUSINESS_REFERENCE"
  | "EVIDENCE_REJECTED"
  | "EVIDENCE_CONFLICTED"
  | "EVIDENCE_STALE"
  | "EVIDENCE_FRESHNESS_UNKNOWN"
  | "CLAIM_REJECTED"
  | "CLAIM_CONFLICTED"
  | "CLAIM_STALE"
  | "CLAIM_INFERRED_ONLY"
  | "CLAIM_HAS_NO_SUPPORT"
  | "MEASURED_CLAIM_NEEDS_CANONICAL_CLAIM"
  | "INFERENCE_NOT_HEDGED"
  | "EVIDENCE_REQUIRED"
  | "DIRECT_EVIDENCE_ONLY"
  | "UNSUPPORTED_PROMISE";

export type ClaimGroundingFinding = {
  code: ClaimGroundingFindingCode;
  claimId: string;
  severity: "info" | "review" | "block";
  message: string;
  evidenceId?: string;
  canonicalClaimId?: string;
};

export type GroundedClaimDecision = {
  candidateId: string;
  text: string;
  claimClass: ContentClaimClass;
  status: ClaimGroundingStatus;
  resolution: ClaimResolution;
  evidenceIds: string[];
  canonicalClaimIds: string[];
  confidence: number | null;
  findings: ClaimGroundingFinding[];
};

export type ClaimGroundingReport = {
  engineVersion: string;
  workspaceId: string;
  businessId: string;
  state: "pass" | "review" | "block";
  claims: GroundedClaimDecision[];
  findings: ClaimGroundingFinding[];
  factualClaimCount: number;
  evidenceRequiredClaimCount: number;
  groundedClaimCount: number;
  partiallyGroundedClaimCount: number;
  unsupportedClaimCount: number;
  unsupportedFactualClaims: number;
  evidenceCoverage: number | null;
};

export type ClaimReference = {
  id: string;
  workspaceId: string;
  businessId: string;
  /** Exact immutable ContentArtifact revision row id. */
  artifactId: string;
  text: string;
  claimClass: ContentClaimClass;
  evidenceIds: string[];
  canonicalClaimIds: string[];
  status: ClaimGroundingStatus;
  confidence: number | null;
  resolution: ClaimResolution;
  createdAt: string;
};

export type ContentBrief = {
  id: string;
  workspaceId: string;
  businessId: string;
  artifactType: ContentArtifactType;
  goal: string;
  audience: string;
  language: string;
  opportunityIds: string[];
  actionIds: string[];
  evidenceIds: string[];
  claimIds: string[];
  keywordIds: string[];
  authorityTargetIds: string[];
  competitorIds: string[];
  requiredFacts: string[];
  prohibitedClaims: string[];
  protectedSpans: ProtectedSpan[];
  voiceProfileId: string | null;
  requestedBy: string;
  createdAt: string;
};

export type CopyQualityState = "pass" | "review" | "block";

export type CopyQualityRuleFamily =
  | "truth"
  | "integrity"
  | "specificity"
  | "generic-language"
  | "unsupported-emphasis"
  | "source-attribution"
  | "mechanical-pattern"
  | "repetition"
  | "format"
  | "seo-safety"
  | "outreach-safety"
  | "authority-safety"
  | "voice"
  | "validation";

export type CopyQualityPolicy = {
  id: string;
  artifactType: ContentArtifactType;
  minimumSpecificity: number;
  minimumEvidenceCoverage: number | null;
  minimumVoiceMatch: number | null;
  maxGenericSentences: number;
  maxRepetitionFindings: number;
  maxManipulationRiskFindings: number;
  maxUnsupportedFactualClaims: number;
  maxProtectedSpanViolations: number;
  maxExactKeywordDensity: number | null;
  allowHeadings: boolean;
  allowEmoji: boolean;
  requireSingleClearCta: boolean;
};

export type CopyQualityContext = {
  workspaceId: string;
  businessId: string;
  artifactId: string;
  artifactType: ContentArtifactType;
  language: string;
  businessSpecificTerms?: string[];
  competitorTerms?: string[];
  exactKeywords?: string[];
  cityTerms?: string[];
  voiceMatchScore?: number | null;
  evidenceCoverage?: number | null;
  unsupportedFactualClaims?: number;
  protectedSpanViolations?: number;
  protectedSpanIntegrityOk?: boolean;
  claimGroundingState?: "pass" | "review" | "block";
  policy?: Partial<CopyQualityPolicy>;
};

export type CopyQualityFinding = {
  id: string;
  ruleId: string;
  family: CopyQualityRuleFamily;
  state: CopyQualityState;
  excerpt: string;
  explanation: string;
  suggestedAction: "keep" | "rewrite" | "remove" | "verify";
  start?: number;
  end?: number;
};

export type CopyQualityReport = {
  id: string;
  workspaceId: string;
  businessId: string;
  /** Exact immutable ContentArtifact revision row id. */
  artifactId: string;
  evaluatorVersion: string;
  state: CopyQualityState;
  specificityScore: number;
  voiceMatchScore: number | null;
  evidenceCoverage: number | null;
  unsupportedFactualClaims: number;
  protectedSpanViolations: number;
  genericSentenceCount: number;
  repetitionFindings: number;
  manipulationRiskFindings: number;
  seoRiskFindings: number;
  formatFindings: number;
  policyId: string;
  findings: CopyQualityFinding[];
  evaluatedAt: string;
};

export type ContentArtifact = {
  /** Immutable row/revision id. */
  id: string;
  /** Stable lineage key shared by every revision of one artifact. */
  artifactKey: string;
  workspaceId: string;
  businessId: string;
  type: ContentArtifactType;
  status: ContentArtifactStatus;
  revision: number;
  briefId: string;
  /** Immutable generation brief snapshot for this revision when available. */
  briefSnapshot: ContentBrief | null;
  sourceEntityType: string;
  sourceEntityId: string | null;
  title: string;
  subject: string | null;
  bodyText: string;
  bodyHtml: string | null;
  evidenceIds: string[];
  opportunityIds: string[];
  actionIds: string[];
  claimReferenceIds: string[];
  protectedSpanIds: string[];
  voiceProfileId: string | null;
  qualityReportId: string | null;
  generatorModel: string;
  validatorModel: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ContentOutcomeSourceKind =
  | "system"
  | "outreach"
  | "analytics"
  | "search-console"
  | "authority-verification"
  | "proposal"
  | "manual-verified";

export type ContentLearningMode = "observational" | "experiment";
export type ContentLearningOutcome = "success" | "failure" | "neutral" | "inconclusive" | "unknown";
export type ContentLearningSubjectKind =
  | "artifact-type"
  | "generator-model"
  | "voice-profile"
  | "pitch-angle"
  | "subject-style"
  | "cta-style"
  | "artifact-length"
  | "source-mix";

export type ContentPerformanceObservation = {
  id: string;
  workspaceId: string;
  businessId: string;
  /** Exact immutable ContentArtifact revision row id. */
  artifactId: string;
  outcomeType: string;
  valueNumeric: number | null;
  valueText: string | null;
  measured: boolean;
  evidenceIds: string[];
  observedAt: string;
  /** CSI-14 provenance. Optional for pre-CSI-14 historical rows. */
  sourceKind?: ContentOutcomeSourceKind;
  sourceRef?: string | null;
  unit?: string | null;
  windowStart?: string | null;
  windowEnd?: string | null;
  experimentId?: string | null;
  verificationReceiptId?: string | null;
  verified?: boolean;
};

export type ContentLearningRecord = {
  id: string;
  workspaceId: string;
  businessId: string;
  artifactId: string;
  experimentId: string | null;
  subjectKind: ContentLearningSubjectKind;
  subjectKey: string;
  outcome: ContentLearningOutcome;
  mode: ContentLearningMode;
  confidence: number | null;
  evidenceIds: string[];
  detail: Record<string, unknown>;
  idempotencyKey: string;
  boundary: string;
  recordedAt: string;
};

export type ContentExperimentLink = {
  id: string;
  workspaceId: string;
  businessId: string;
  experimentId: string;
  controlArtifactId: string;
  variantArtifactId: string;
  artifactType: ContentArtifactType;
  primaryMetric: string;
  measurementContract: {
    aggregation: "count" | "rate" | "value";
    goalDirection: "increase" | "decrease";
    minimumSamplePerWindow: number;
    windowDays: number;
    sourceKind: ContentOutcomeSourceKind;
  };
  status: "prepared" | "running" | "evaluated" | "cancelled";
  createdAt: string;
};

export type ContentLearningSubjectSummary = {
  subjectKind: ContentLearningSubjectKind;
  subjectKey: string;
  observational: { successes: number; failures: number; neutral: number; inconclusive: number; unknown: number; samples: number; successRate: number | null };
  experiment: { successes: number; failures: number; neutral: number; inconclusive: number; unknown: number; samples: number; successRate: number | null };
  advisoryPreference: "prefer" | "avoid" | "insufficient-evidence";
  reason: string;
};

export type RepositoryScope = {
  workspaceId: string;
  /** When supplied, repository reads/writes must remain inside this business. */
  businessId?: string;
};

export type ContentArtifactListQuery = {
  artifactKey?: string;
  businessId?: string;
  type?: ContentArtifactType;
  status?: ContentArtifactStatus;
  limit?: number;
};

export type VoiceProfileListQuery = {
  profileKey?: string;
  businessId?: string | null;
  scope?: VoiceProfileScope;
  language?: string;
  limit?: number;
};


export type ContentArtifactReleaseState = "pass" | "review" | "block";

export type IndependentValidationFinding = {
  id: string;
  state: ContentArtifactReleaseState;
  code: string;
  message: string;
  excerpt?: string;
};

export type IndependentValidationResult = {
  state: ContentArtifactReleaseState;
  validatorModel: string | null;
  independent: boolean;
  findings: IndependentValidationFinding[];
};

export type ArtifactModelSelection = {
  generatorModel: string;
  validatorModel: string | null;
  validationIndependent: boolean;
  generationFallbackChain: string[];
  validationFallbackChain: string[];
  reasons: string[];
};

export type ArtifactEngineResult = {
  artifact: ContentArtifact;
  claimReferences: ClaimReference[];
  qualityReport: CopyQualityReport;
  voiceMatch: VoiceMatchResult;
  releaseState: ContentArtifactReleaseState;
  independentValidation: IndependentValidationResult | null;
  modelSelection: ArtifactModelSelection;
};

export type ContentIntelligenceSchemaVersion = typeof CONTENT_INTELLIGENCE_SCHEMA_VERSION;
