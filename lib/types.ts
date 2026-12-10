export type EvidenceState =
  | "measured"
  | "observed"
  | "calculated"
  | "not-measured";

export type SearchEvidenceIntent =
  | "category"
  | "quality"
  | "taste"
  | "recommendation"
  | "nearby"
  | "comparison";

export type SearchEvidenceAIProviderId =
  | "auto"
  | "gemini"
  | "openai"
  | "anthropic"
  | "deepseek"
  | "groq"
  | "openrouter"
  | "mistral"
  | "ollama-cloud"
  | "ollama"
  | "custom";

export type SearchEvidenceGroundingMode =
  | "google-search-maps"
  | "provider-evidence"
  | "recorded-evidence"
  | "gemini-app"
  | "manual";

export type ProviderDatasetId =
  | "serp"
  | "keywords"
  | "backlink-summary"
  | "anchors"
  | "referring-domains"
  | "backlink-competitors"
  | "link-gap"
  | "top-linked-pages"
  | "new-lost-backlinks"
  | "on-page";

export type ProviderDatasetStatus =
  | "measured"
  | "not-measured"
  | "skipped-budget"
  | "error";

export type ProviderEvidenceScalar = string | number | boolean | null;

export type ProviderEvidenceDataset = {
  id: ProviderDatasetId;
  label: string;
  capability: string;
  providerId: string;
  providerLabel: string;
  status: ProviderDatasetStatus;
  evidenceState: EvidenceState;
  source: string;
  endpoint: string;
  target: string;
  query: string;
  location: string;
  language: string;
  device: "desktop" | "mobile" | "database";
  capturedAt: string;
  freshUntil: string;
  taskId: string;
  costUsd: number;
  creditUnits: number | null;
  itemCount: number;
  metrics: Record<string, ProviderEvidenceScalar>;
  rows: Array<Record<string, ProviderEvidenceScalar>>;
  attempts: Array<{
    providerId: string;
    status: "completed" | "failed" | "not-configured";
    detail: string;
    taskId?: string;
    costUsd?: number;
  }>;
  note: string;
  /** Scan-archive observation id, when the run had an archive. */
  observationId?: string;
  /** Set when the answer was reused from the archive instead of requested: its original capture time. */
  reusedFrom?: string;
};

export type ProviderEvidenceBundle = {
  schemaVersion: "1.0";
  profile: "credit-saver" | "complete";
  generatedAt: string;
  targetDomain: string;
  market: string;
  query: string;
  primarySerpProvider: string;
  credentialSources?: Partial<Record<"dataforseo" | "serpapi" | "valueserp", "server-environment" | "workspace-vault" | "unavailable">>;
  totalCostUsd: number;
  budgetLimitUsd: number;
  requestCount: number;
  maximumConcurrency: number;
  liveSingleTaskEnforced: true;
  datasetOrder: ProviderDatasetId[];
  datasets: ProviderEvidenceDataset[];
  measuredDatasetIds: ProviderDatasetId[];
  missingDatasetIds: ProviderDatasetId[];
  anchorBoundary: string;
  acquisitionBoundary: string;
};

export type SearchEvidenceObservation = {
  id: string;
  queryId: string;
  businessName: string;
  resultUrl: string;
  resultType: "organic" | "local-pack" | "maps" | "ai-overview" | "other";
  positionLabel: string;
  sourceUrl: string;
  evidenceState: "observed";
  observedAt: string;
  observedBy: string;
  answerExcerpt?: string;
  sourceTitle?: string;
};

export type SearchEvidenceQuery = {
  id: string;
  query: string;
  intent: SearchEvidenceIntent;
  language: string;
  source: "growth-os-rules" | "ai-grounding" | "gemini-grounding";
  googleSearchUrl: string;
  googleMapsUrl: string;
  evidenceState: "not-measured";
  generatedAt: string;
  observations: SearchEvidenceObservation[];
};

export type SearchEvidenceCitation = {
  title: string;
  url: string;
  provider: string;
  sourceKind?: "google-search" | "google-maps" | "web" | "recorded-evidence" | "gemini-app";
  placeId: string;
  evidenceState: "observed";
  capturedAt: string;
};

export type SearchEvidenceWorkspace = {
  schemaVersion: "1.0" | "1.1";
  status: "manual-ready" | "grounded" | "verified";
  generatedAt: string;
  generator:
    | "local-rules"
    | "gemini-grounded"
    | "provider-grounded"
    | "evidence-bundle"
    | "operator-imported";
  aiProvider?: SearchEvidenceAIProviderId;
  providerLabel?: string;
  groundingMode?: SearchEvidenceGroundingMode;
  groundingProvider?: string;
  citationPolicy?: string;
  model: string;
  market: string;
  locale: string;
  summary: string;
  analysisState: "calculated";
  evidenceBoundary: string;
  providerEvidenceHash?: string;
  providerDatasetIds?: ProviderDatasetId[];
  groundingQueries: string[];
  queries: SearchEvidenceQuery[];
  citations: SearchEvidenceCitation[];
  aiAnswerObservation?: {
    provider: "Gemini App";
    observedAt: string;
    observedBy: string;
    targetBusinessName: string;
    targetMentioned: boolean;
    queryCount: number;
    sourceUrlCount: number;
    method: "operator-reviewed-paste";
    note: string;
  };
};

export type Business = {
  id: string;
  workspaceId: string;
  name: string;
  category: string;
  city: string;
  country: string;
  website: string;
  phone: string;
  address: string;
  primaryGoal: string;
  status: string;
  isDemo: boolean;
  visibilityScore: number;
  websiteScore: number;
  localScore: number;
  authorityScore: number;
  createdAt: string;
  updatedAt: string;
};

export type Scan = {
  id: string;
  businessId: string;
  status: string;
  evidenceState: EvidenceState;
  source: string;
  summary: string;
  scoreStatesJson: string;
  competitorsJson: string;
  evidenceJson: string;
  evidenceHash: string;
  baselineScanId: string;
  coveragePercent: number;
  confidence: "low" | "medium" | "high";
  revision: number;
  visibilityScore: number;
  websiteScore: number;
  localScore: number;
  authorityScore: number;
  providerCost: number;
  createdAt: string;
};

export type DiscoveredBusinessContact = {
  kind: "email" | "phone";
  value: string;
  label: string;
  scope: "general-business" | "unknown" | "named-person";
  sourceUrl: string;
  evidenceState: "observed";
  observedAt: string;
};

export type WebsiteStructuredEntityEvidence = {
  types: string[];
  name: string;
  telephone: string;
  address: string;
  url: string;
  sameAs: string[];
  openingHours: string[];
  latitude: number | null;
  longitude: number | null;
  description: string;
  sourcePath: string;
};

export type WebsitePageEvidence = {
  requestedUrl: string;
  finalUrl: string;
  role: "home" | "contact" | "about" | "service" | "location" | "other";
  httpStatus: number;
  title: string;
  h1: string;
  metaDescription: string;
  canonical: string;
  cms: string;
  schemaTypes: string[];
  siteName: string;
  visibleAddresses: string[];
  visibleOpeningHours: string[];
  socialProfileLinks: string[];
  structuredEntities: WebsiteStructuredEntityEvidence[];
  indexability: "indexable" | "noindex" | "unknown";
  wordCount: number;
  mobileViewport: boolean;
  htmlLang: string;
  metaRobots: string;
  h1Count: number;
  h2Count: number;
  internalLinkCount: number;
  externalLinkCount: number;
  imageCount: number;
  missingAltImageCount: number;
  formCount: number;
  telLinkCount: number;
  mailtoLinkCount: number;
  bookingLinkCount: number;
  orderingLinkCount: number;
  observedAt: string;
};

export type LithuanianRegistryEvidence = {
  eligible: boolean;
  provider: "rekvizitai";
  mode: "not-applicable" | "public-lookup" | "licensed-connector";
  status:
    | "not-applicable"
    | "lookup-ready"
    | "licensed-connector-required"
    | "observed"
    | "operator-confirmed"
    | "error";
  searchUrl: string;
  sourceUrl: string;
  legalName: string;
  companyCode: string;
  managerName: string;
  managerTitle: string;
  contacts: DiscoveredBusinessContact[];
  evidenceState: EvidenceState;
  retrievedAt: string;
  confirmedBy: string;
  complianceNote: string;
};

export type MapsProfileEvidence = {
  source: "google-maps";
  sourceUrl: string;
  name: string;
  category: string;
  address: string;
  phone: string;
  hours: string;
  mapsWebsite: string;
  suggestedWebsite: string;
  rating: number | null;
  reviewCount: number | null;
  evidenceState: EvidenceState;
  observedAt: string;
};

export type ScanEvidenceBundle = {
  schemaVersion: "2.0";
  generatedAt: string;
  requestedUrl: string;
  finalUrl: string;
  redirectChain: string[];
  pages: WebsitePageEvidence[];
  contacts: DiscoveredBusinessContact[];
  linkChecks: {
    checkedCount: number;
    maximumCount: number;
    results: Array<{
      requestedUrl: string;
      finalUrl: string;
      httpStatus: number;
      redirectChain: string[];
      observedAt: string;
    }>;
  };
  preflight: {
    cms: string;
    https: boolean;
    canonical: string;
    robotsStatus: "available" | "missing" | "blocked" | "unavailable";
    sitemapStatus: "available" | "missing" | "unavailable";
    renderedDomRequired: boolean;
    checkedPageCount: number;
    maxPageCount: 5;
  };
  registry: LithuanianRegistryEvidence;
  companyResearch?: BusinessCompanyResearch;
  mapsProfile?: MapsProfileEvidence;
  coverage: {
    profileId?:"public-research-v1"|"enrichment-v1";
    enrichment?:{measured:number;requested:number;percent:number};
    percent: number;
    confidence: "low" | "medium" | "high";
    availableDimensions: string[];
    missingDimensions: string[];
    provisional: boolean;
  };
  validation: {
    state: "baseline" | "rescanned";
    baselineScanId: string;
    changedDimensions: string[];
    unchangedDimensions: string[];
  };
  searchEvidence?: SearchEvidenceWorkspace;
  providerEvidence?: ProviderEvidenceBundle;
};

export type Finding = {
  id: string;
  businessId: string;
  scanId: string;
  pillar: string;
  severity: string;
  title: string;
  detail: string;
  evidenceState: EvidenceState;
  source: string;
  createdAt: string;
};

export type GrowthTask = {
  id: string;
  businessId: string;
  title: string;
  rationale: string;
  priority: string;
  owner: string;
  status: string;
  dueAt: string;
  createdAt: string;
};

export type Strategy = {
  id: string;
  businessId: string;
  status: string;
  headline: string;
  positioning: string;
  roadmapJson: string;
  approvedAt: string | null;
  createdAt: string;
};

export type WebsiteRevision = {
  id: string;
  businessId: string;
  strategyId: string;
  revision: number;
  status: string;
  artifactKey: string;
  pageCount: number;
  checksJson: string;
  templateId: string;
  generator: string;
  model: string;
  briefJson: string;
  contentJson: string;
  assetManifestJson: string;
  designTokensJson: string;
  deployedAt: string | null;
  createdAt: string;
};

export type SiteStudioBrief = {
  primaryOffer: string;
  targetAudience: string;
  approvedFacts: string[];
  differentiators: string[];
  openingHours: string;
  serviceAreas: string[];
  reservationUrl: string;
  primaryCta: string;
  tone: "warm" | "premium" | "modern" | "trusted";
};

export type SiteStudioDesignTokens = {
  ink: string;
  paper: string;
  accent: string;
  surface: string;
  radius: "soft" | "rounded" | "sharp";
  density: "airy" | "balanced" | "compact";
  heroLayout: "editorial" | "split" | "image-first";
  styleNotes: string;
};

export type SiteStudioProfile = {
  id: string;
  workspaceId: string;
  businessId: string;
  templateId: string;
  language: string;
  briefJson: string;
  designTokensJson: string;
  useAi: boolean;
  factsConfirmed: boolean;
  status: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
};

export type SiteStudioAsset = {
  id: string;
  workspaceId: string;
  businessId: string;
  kind: "hero" | "gallery" | "logo" | "menu" | "design-reference";
  slot: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  artifactKey: string;
  altText: string;
  status: "ready" | "deleted";
  rightsConfirmedBy: string;
  rightsConfirmedAt: string;
  createdAt: string;
  updatedAt: string;
};

export type SiteStudioMenuItem = {
  id: string;
  workspaceId: string;
  businessId: string;
  sourceAssetId: string | null;
  category: string;
  name: string;
  description: string;
  price: string;
  dietaryJson: string;
  source: "manual" | "openai-vision";
  status: "draft" | "approved" | "superseded";
  approvedBy: string;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SiteTemplateSummary = {
  id: string;
  name: string;
  vertical: "restaurant" | "local-service";
  description: string;
  capabilities: string[];
  recommended: boolean;
  tokens: SiteStudioDesignTokens;
};

export type SiteStudioState = {
  profile: SiteStudioProfile;
  brief: SiteStudioBrief;
  designTokens: SiteStudioDesignTokens;
  assets: SiteStudioAsset[];
  menuItems: SiteStudioMenuItem[];
  templates: SiteTemplateSummary[];
  mainAIConfigured: boolean;
  visualAIConfigured: boolean;
  /** Legacy alias retained for older Website Studio clients. */
  openAIConfigured: boolean;
};

export type ManagedSite = {
  id: string;
  workspaceId: string;
  businessId: string;
  publicSlug: string;
  status: "draft" | "live" | "paused";
  activeReleaseId: string | null;
  customDomain: string;
  customDomainStatus: "not_connected" | "pending" | "connected" | "error";
  createdAt: string;
  updatedAt: string;
};

export type ManagedReleaseCheck = {
  id: string;
  label: string;
  state: "pass" | "blocked" | "manual";
  detail: string;
};

export type ManagedSiteRelease = {
  id: string;
  managedSiteId: string;
  workspaceId: string;
  businessId: string;
  websiteRevisionId: string;
  releaseNumber: number;
  status:
    | "prepared"
    | "approved"
    | "active"
    | "superseded"
    | "rolled_back"
    | "failed";
  checksJson: string;
  approvalNote: string;
  approvedBy: string;
  approvedAt: string | null;
  activatedAt: string | null;
  rollbackOfReleaseId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ContentItem = {
  id: string;
  businessId: string;
  title: string;
  contentType: string;
  targetQuery: string;
  intent: string;
  status: string;
  brief: string;
  createdAt: string;
};

export type ContentProductionDocument = {
  title: string;
  slug: string;
  metaTitle: string;
  metaDescription: string;
  excerpt: string;
  directAnswer: string;
  sections: Array<{
    heading: string;
    paragraphs: string[];
    keyPoints: string[];
  }>;
  faq: Array<{
    question: string;
    answer: string;
  }>;
  internalLinks: Array<{
    anchor: string;
    target: string;
  }>;
  schemaTypes: string[];
  claims: Array<{
    claim: string;
    evidenceRequired: string;
    sourceUrl: string;
    status: "requires-proof";
  }>;
  callToAction: string;
  reviewerChecklist: string[];
  truthBoundary: string;
};

export type ContentQualityCheck = {
  id: string;
  label: string;
  state: "pass" | "review" | "fail";
  detail: string;
};

export type ContentRevision = {
  id: string;
  workspaceId: string;
  businessId: string;
  contentItemId: string;
  revision: number;
  status: "draft" | "approved" | "rejected" | "superseded";
  generator: "openai" | "local-template";
  model: string;
  title: string;
  slug: string;
  metaTitle: string;
  metaDescription: string;
  excerpt: string;
  contentJson: string;
  contentHtml: string;
  schemaJson: string;
  claimsJson: string;
  qualityJson: string;
  approvalNote: string;
  approvedBy: string;
  approvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AuthorityProspect = {
  id: string;
  businessId: string;
  opportunityType: string;
  name: string;
  rationale: string;
  status: string;
  risk: string;
  createdAt: string;
};

export type AuthorityQualification = {
  audienceRelevant: boolean;
  recentlyActive: boolean;
  legitimateOwnership: boolean;
  contactVerified: boolean;
  manipulativeTermsRejected: boolean;
};

export type AuthorityTarget = {
  id: string;
  workspaceId: string;
  businessId: string;
  authorityProspectId: string;
  opportunityType: string;
  publisherName: string;
  publisherUrl: string;
  contactChannel: string;
  contactValue: string;
  discoverySource: string;
  evidenceNote: string;
  qualificationJson: string;
  status: "candidate" | "qualified" | "rejected";
  risk: "review" | "low" | "blocked";
  reviewNote: string;
  qualifiedBy: string;
  qualifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AuthorityPlacement = {
  id: string;
  workspaceId: string;
  businessId: string;
  authorityTargetId: string;
  outreachDraftId: string | null;
  evidenceType: "backlink" | "citation" | "mention";
  sourceUrl: string;
  destinationUrl: string;
  status: "unverified" | "verified" | "missing" | "unreachable";
  httpStatus: number;
  anchorText: string;
  relAttributes: string;
  evidenceJson: string;
  checkedAt: string | null;
  firstVerifiedAt: string | null;
  lastVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AuthorityFollowUp = {
  id: string;
  workspaceId: string;
  businessId: string;
  outreachDraftId: string;
  sequence: number;
  dueAt: string;
  subject: string;
  body: string;
  status: "planned" | "sent_manual" | "skipped";
  note: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CampaignPlan = {
  id: string;
  businessId: string;
  status: string;
  model: string;
  planJson: string;
  evidenceJson: string;
  createdAt: string;
  updatedAt: string;
};

export type CampaignAsset = {
  id: string;
  businessId: string;
  campaignId: string;
  articleKey: string;
  artifactKey: string;
  altText: string;
  model: string;
  createdAt: string;
};

export type CampaignTaskState =
  | "blocked"
  | "ready"
  | "awaiting_approval"
  | "running"
  | "verifying"
  | "completed"
  | "failed"
  | "not_measured";

export type CampaignExecutionMode = "automatic" | "approval" | "guided";

export type CampaignWorkstream =
  | "foundation"
  | "technical"
  | "website"
  | "content"
  | "local"
  | "authority"
  | "measurement";

export type CampaignTask = {
  id: string;
  campaignId: string;
  businessId: string;
  phase: string;
  week: number;
  workstream: CampaignWorkstream;
  title: string;
  description: string;
  priority: "P0" | "P1" | "P2";
  executionMode: CampaignExecutionMode;
  connector: string;
  state: CampaignTaskState;
  approvalStatus: "not-required" | "pending" | "approved" | "rejected";
  blockingReason: string;
  sourceEvidenceJson: string;
  dependencyIdsJson: string;
  actionJson: string;
  verificationJson: string;
  resultJson: string;
  scheduledAt: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CampaignApproval = {
  id: string;
  campaignTaskId: string;
  businessId: string;
  decision: "approved" | "rejected";
  note: string;
  actor: string;
  createdAt: string;
};

export type CampaignExecution = {
  id: string;
  campaignTaskId: string;
  businessId: string;
  status: "running" | "completed" | "failed";
  connector: string;
  inputJson: string;
  outputJson: string;
  error: string;
  createdAt: string;
  completedAt: string | null;
};

export type CampaignTaskAction =
  | "run"
  | "approve"
  | "reject"
  | "complete"
  | "reopen";

export type CampaignHorizonDays = 1 | 7 | 30 | 60 | 90;

export type GrowthProgramStatus =
  | "draft"
  | "active"
  | "paused"
  | "completed"
  | "cancelled";

export type GrowthProgramPlanningMode = "adaptive" | "fixed-window" | "hybrid";

export type ProgramSourceType =
  | "contract"
  | "proposal"
  | "client-plan"
  | "client-message"
  | "operator-note"
  | "project-update"
  | "evidence-bundle"
  | "legacy-campaign"
  | "system";

export type ProgramSourceAuthority =
  | "contractual"
  | "client-approved"
  | "operator-approved"
  | "planning"
  | "evidence";

export type ProgramCommitmentKind =
  | "contractual"
  | "approved-plan"
  | "recommended"
  | "operational";

export type ProgramCommitmentState =
  | "planned"
  | "ready"
  | "blocked"
  | "in-progress"
  | "awaiting-approval"
  | "awaiting-verification"
  | "completed"
  | "cancelled";

export type ProgramConstraintKind =
  | "access"
  | "infrastructure"
  | "operator-capacity"
  | "client-dependency"
  | "budget"
  | "policy"
  | "compliance"
  | "seasonality"
  | "business-capacity"
  | "other";

export type ProgramConstraintState = "active" | "resolved" | "waived";

export type ProgramMilestoneState =
  | "planned"
  | "ready"
  | "blocked"
  | "in-progress"
  | "verified"
  | "missed"
  | "cancelled";

export type GrowthMetricRole =
  | "business-outcome"
  | "conversion"
  | "demand"
  | "local"
  | "organic-visibility"
  | "technical"
  | "authority"
  | "ai-visibility";

export type GrowthMetricKey =
  | "qualified_leads"
  | "bookings"
  | "calls"
  | "form_submits"
  | "sales"
  | "revenue"
  | "gross_profit"
  | "organic_clicks"
  | "search_impressions"
  | "search_ctr"
  | "average_position"
  | "indexed_pages"
  | "gbp_calls"
  | "gbp_website_clicks"
  | "gbp_direction_requests"
  | "local_pack_visibility"
  | "lcp_ms"
  | "inp_ms"
  | "cls"
  | "verified_thematic_backlinks"
  | "qualified_referring_domains"
  | "citation_consistency"
  | "branded_mentions"
  | "ai_answer_mention_rate"
  | "ai_citation_rate";

export type GrowthMetricDefinition = {
  key: GrowthMetricKey;
  label: string;
  role: GrowthMetricRole;
  unit: "count" | "currency" | "percent" | "position" | "milliseconds" | "score";
  direction: "increase" | "decrease" | "contextual";
  evidenceRequirement: "observed" | "provider-measured" | "first-party-measured";
  note: string;
};

export type ProgramMetricStrategy = {
  schemaVersion: 1;
  optimizationObjective: "business-outcomes";
  primaryMetricKeys: GrowthMetricKey[];
  secondaryMetricKeys: GrowthMetricKey[];
  diagnosticMetricKeys: GrowthMetricKey[];
  seoMetricsAreOutcomeSignals: true;
  rankingsAreDiagnosticNotGoal: true;
  requireObservedEvidence: true;
  prohibitSyntheticPerformanceEstimates: true;
  adaptiveMeasurementWindows: true;
  rationale: string;
};

export type GrowthProgram = {
  id: string;
  workspaceId: string;
  businessId: string;
  title: string;
  version: number;
  status: GrowthProgramStatus;
  planningMode: GrowthProgramPlanningMode;
  primaryObjective: string;
  optimizationProfileJson: string;
  sourceIdsJson: string;
  commitmentIdsJson: string;
  constraintIdsJson: string;
  milestoneIdsJson: string;
  legacyCampaignId: string;
  startsAt: string | null;
  targetEndAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ProgramSource = {
  id: string;
  programId: string;
  businessId: string;
  sourceType: ProgramSourceType;
  authority: ProgramSourceAuthority;
  title: string;
  sourceRef: string;
  sourceHash: string;
  version: string;
  immutable: boolean;
  metadataJson: string;
  createdAt: string;
};

export type ProgramCommitment = {
  id: string;
  programId: string;
  businessId: string;
  sourceId: string;
  kind: ProgramCommitmentKind;
  workstream: CampaignWorkstream;
  title: string;
  description: string;
  deliverableType: string;
  required: boolean;
  minimumQuantity: number | null;
  unit: string;
  priority: "P0" | "P1" | "P2";
  state: ProgramCommitmentState;
  earliestStartAt: string | null;
  targetStartAt: string | null;
  targetEndAt: string | null;
  deadlineAt: string | null;
  dependencyIdsJson: string;
  accessRequirementsJson: string;
  evidenceRequirementsJson: string;
  successMetricKeysJson: string;
  executionPolicy: string;
  verificationPolicy: string;
  createdAt: string;
  updatedAt: string;
};

export type ProgramConstraint = {
  id: string;
  programId: string;
  businessId: string;
  sourceId: string;
  kind: ProgramConstraintKind;
  state: ProgramConstraintState;
  severity: "blocking" | "high" | "medium" | "low";
  title: string;
  description: string;
  blocksWorkstreamsJson: string;
  blocksCommitmentIdsJson: string;
  evidenceClaimIdsJson: string;
  startsAt: string | null;
  expectedResolutionAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ProgramMilestone = {
  id: string;
  programId: string;
  businessId: string;
  sourceId: string;
  title: string;
  objective: string;
  commitmentIdsJson: string;
  exitCriteriaJson: string;
  verificationJson: string;
  state: ProgramMilestoneState;
  targetAt: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
};


export type ProgramImportSource = {
  key: string;
  sourceType: ProgramSourceType;
  authority: ProgramSourceAuthority;
  title: string;
  sourceRef: string;
  version: string;
  immutable?: boolean;
  payload: unknown;
  metadata?: Record<string, unknown>;
};

export type ProgramImportCommitment = {
  key: string;
  sourceKey: string;
  kind: ProgramCommitmentKind;
  workstream: CampaignWorkstream;
  title: string;
  description: string;
  deliverableType: string;
  required: boolean;
  minimumQuantity?: number | null;
  unit?: string;
  priority: "P0" | "P1" | "P2";
  state?: ProgramCommitmentState;
  earliestStartAt?: string | null;
  targetStartAt?: string | null;
  targetEndAt?: string | null;
  deadlineAt?: string | null;
  dependencyKeys?: string[];
  accessRequirements?: string[];
  evidenceRequirements?: string[];
  successMetricKeys?: readonly GrowthMetricKey[];
  executionPolicy?: string;
  verificationPolicy?: string;
};

export type ProgramImportConstraint = {
  key: string;
  sourceKey: string;
  kind: ProgramConstraintKind;
  state?: ProgramConstraintState;
  severity: "blocking" | "high" | "medium" | "low";
  title: string;
  description: string;
  blocksWorkstreams?: CampaignWorkstream[];
  blocksCommitmentKeys?: string[];
  evidenceClaimIds?: string[];
  startsAt?: string | null;
  expectedResolutionAt?: string | null;
  resolvedAt?: string | null;
};

export type ProgramImportMilestone = {
  key: string;
  sourceKey: string;
  title: string;
  objective: string;
  commitmentKeys: string[];
  exitCriteria: string[];
  verification?: Record<string, unknown>;
  state?: ProgramMilestoneState;
  targetAt?: string | null;
  verifiedAt?: string | null;
};

export type GrowthProgramImportSpec = {
  title: string;
  version: number;
  status?: GrowthProgramStatus;
  planningMode?: GrowthProgramPlanningMode;
  primaryObjective?: string;
  startsAt?: string | null;
  targetEndAt?: string | null;
  legacyCampaignId?: string;
  sources: ProgramImportSource[];
  commitments: ProgramImportCommitment[];
  constraints?: ProgramImportConstraint[];
  milestones?: ProgramImportMilestone[];
};

export type GrowthProgramBundle = {
  program: GrowthProgram;
  sources: ProgramSource[];
  commitments: ProgramCommitment[];
  constraints: ProgramConstraint[];
  milestones: ProgramMilestone[];
  metricStrategy: ProgramMetricStrategy;
};

export type ProgramExecutionWindowKey =
  | "now"
  | "next-7-days"
  | "next-14-days"
  | "next-30-days"
  | "later"
  | "blocked"
  | "completed";

export type ProgramExecutionReadiness =
  | "ready"
  | "scheduled-future"
  | "waiting-dependency"
  | "constraint-blocked"
  | "state-blocked"
  | "completed";

export type ProgramObservedOpportunitySignal = {
  commitmentId: string;
  score: number;
  evidenceClaimIds: string[];
  observedAt: string;
  source: string;
  rationale: string;
};

export type ProgramOpportunityCategory =
  | "seo"
  | "performance"
  | "local"
  | "schema"
  | "conversion"
  | "authority"
  | "economics"
  | "operations"
  | "retention";

export type ProgramOpportunitySourceItem = {
  opportunityId: string;
  ruleId: string;
  category: ProgramOpportunityCategory;
  title: string;
  objective: string;
  priorityScore: number;
  opportunityScore: number;
  evidenceClaimIds: string[];
  expectedValue: {
    low: number | null;
    high: number | null;
    currency: string;
    period: "monthly-equivalent" | "unknown";
    formula: string;
    scenarioKind: "addressable-target-gap" | "unquantified";
    basis: string;
  };
  actionType: string;
  actionTarget: string;
  actionStatus: "ready" | "blocked";
  isNextBest: boolean;
};

export type ProgramOpportunitySourceSnapshot = {
  schemaVersion: 1;
  runId: string;
  businessId: string;
  generatedAt: string;
  nextBestOpportunityId: string | null;
  boundary: string;
  opportunities: ProgramOpportunitySourceItem[];
};

export type ProgramOpportunityBinding = {
  opportunityId: string;
  opportunityTitle: string;
  opportunityCategory: ProgramOpportunityCategory;
  opportunityPriorityScore: number;
  actionType: string;
  actionStatus: "ready" | "blocked";
  evidenceClaimIds: string[];
  commitmentId: string;
  commitmentTitle: string;
  commitmentWorkstream: CampaignWorkstream;
  alignmentScore: number;
  isNextBest: boolean;
  reasons: string[];
};

export type ProgramUnscopedOpportunity = {
  opportunityId: string;
  title: string;
  category: ProgramOpportunityCategory;
  priorityScore: number;
  actionType: string;
  actionStatus: "ready" | "blocked";
  evidenceClaimIds: string[];
  isNextBest: boolean;
  reason: string;
};

export type ProgramOpportunityBridge = {
  schemaVersion: 1;
  programId: string;
  businessId: string;
  compilerRunId: string | null;
  compilerGeneratedAt: string | null;
  bridgeGeneratedAt: string;
  freshness: "fresh" | "stale" | "missing";
  staleAfterDays: number;
  bindings: ProgramOpportunityBinding[];
  unscopedOpportunities: ProgramUnscopedOpportunity[];
  observedSignals: ProgramObservedOpportunitySignal[];
  nextBest: null | {
    opportunityId: string;
    title: string;
    priorityScore: number;
    actionStatus: "ready" | "blocked";
    commitmentId: string | null;
    commitmentTitle: string | null;
    scopeState: "in-program" | "outside-program";
  };
  summary: {
    sourceOpportunityCount: number;
    boundOpportunityCount: number;
    unscopedOpportunityCount: number;
    signaledCommitmentCount: number;
  };
  rules: {
    canonicalOpportunityEvidenceOnly: true;
    aiCannotTriggerOpportunity: true;
    approvedProgramScopeImmutable: true;
    unscopedOpportunityDoesNotCreateCommitment: true;
    staleOpportunityDoesNotReprioritize: true;
    businessOutcomePriorityRemainsPrimary: true;
    directExecutionForbidden: true;
  };
  boundary: string;
};

export type ProgramCanonicalGrowthActionSnapshot = {
  id: string;
  opportunityId: string;
  compilerRunId: string;
  actionType: string;
  target: string;
  objective: string;
  reason: string;
  evidenceClaimIds: string[];
  expectedValue: Record<string, unknown>;
  confidence: number;
  risk: number;
  effort: number;
  dependencies: string[];
  reversible: boolean;
  rollback: Record<string, unknown>;
  approvalPolicy: string;
  executionConnector: string;
  implementation: Record<string, unknown>;
  cost: Record<string, unknown>;
  verificationPlan: Record<string, unknown>;
  measurementPlan: Record<string, unknown>;
  idempotencyKey: string;
  status: string;
};

export type ProgramGrowthActionBindingState =
  | "eligible"
  | "scheduled"
  | "blocked"
  | "stale"
  | "invalid";

export type ProgramGrowthActionBinding = {
  commitmentId: string;
  commitmentTitle: string;
  opportunityId: string;
  opportunityTitle: string;
  compilerRunId: string;
  actionId: string;
  actionType: string;
  actionContractHash: string;
  bindingHash: string;
  executionWindow: ProgramExecutionWindowKey;
  readiness: ProgramExecutionReadiness;
  planningPriorityScore: number;
  alignmentScore: number;
  opportunityPriorityScore: number;
  evidenceClaimIds: string[];
  state: ProgramGrowthActionBindingState;
  reasons: string[];
  actionSnapshot: ProgramCanonicalGrowthActionSnapshot | null;
};

export type ProgramGrowthActionBridge = {
  schemaVersion: 1;
  programId: string;
  businessId: string;
  compilerRunId: string | null;
  generatedAt: string;
  freshness: "fresh" | "stale" | "missing";
  bindings: ProgramGrowthActionBinding[];
  current: ProgramGrowthActionBinding | null;
  summary: {
    eligible: number;
    scheduled: number;
    blocked: number;
    stale: number;
    invalid: number;
  };
  rules: {
    approvedProgramScopeRequired: true;
    freshCanonicalOpportunityRequired: true;
    currentExecutionWindowRequired: true;
    exactCanonicalActionImmutable: true;
    exactActionHashRequired: true;
    evidenceBindingRequired: true;
    explicitCompilationReceiptRequiredBeforePolicy: true;
    aiCannotCompileGrowthAction: true;
    directExecutionForbidden: true;
  };
  boundary: string;
};

export type ProgramGrowthActionCompilationReceipt = {
  id: string;
  workspaceId: string;
  businessId: string;
  programId: string;
  commitmentId: string;
  opportunityId: string;
  compilerRunId: string;
  actionId: string;
  actionType: string;
  actionContractHash: string;
  bindingHash: string;
  executionWindow: ProgramExecutionWindowKey;
  planningPriorityScore: number;
  evidenceClaimIds: string[];
  actionSnapshot: ProgramCanonicalGrowthActionSnapshot;
  compiledBy: string;
  compiledAt: string;
  status: "compiled" | "superseded";
  boundary: string;
};

export type MobileProgramGrowthActionState = {
  bridge: ProgramGrowthActionBridge | null;
  latestReceipt: ProgramGrowthActionCompilationReceipt | null;
  state: "no-program" | "no-current-action" | "ready-to-compile" | "compiled" | "blocked" | "stale";
  blocker: string;
};

export type ProgramVerificationReceipt = {
  schemaVersion: 1;
  id: string;
  workspaceId: string;
  businessId: string;
  programId: string;
  commitmentId: string;
  compilationId: string;
  opportunityId: string;
  compilerRunId: string;
  workflowId: string;
  executionAttemptId: string;
  actionId: string;
  actionType: string;
  actionContractHash: string;
  bindingHash: string;
  verificationReceiptId: string;
  verificationAttemptId: string;
  verificationObservationHash: string;
  verifiedUnits: number;
  evidenceClaimIds: string[];
  measurementSnapshot: Record<string, unknown>;
  receiptHash: string;
  verifiedBy: string;
  verifiedAt: string;
  boundary: string;
};

export type ProgramCommitmentProgressState =
  | "not-started"
  | "awaiting-verification"
  | "verification-failed"
  | "partially-verified"
  | "verified-complete"
  | "verification-regressed";

export type ProgramCommitmentVerificationProgress = {
  schemaVersion: 1;
  programId: string;
  businessId: string;
  commitmentId: string;
  commitmentTitle: string;
  verificationPolicy: string;
  requiredUnits: number;
  verifiedUnits: number;
  remainingUnits: number;
  complete: boolean;
  state: ProgramCommitmentProgressState;
  activeVerifiedActionIds: string[];
  programVerificationReceiptIds: string[];
  sourceVerificationReceiptIds: string[];
  measurement: {
    status: "not-scheduled" | "collecting" | "observed" | "insufficient-data" | "mixed";
    outcomeMeasurementIsSeparateFromCompletion: true;
    sourceVerificationReceiptIds: string[];
  };
  latestVerifiedAt: string | null;
  regressionDetected: boolean;
  note: string;
  rules: {
    workflowSuccessIsNotCompletion: true;
    independentVerificationRequired: true;
    distinctCanonicalActionCountsOnce: true;
    quantityCommitmentsNeedEnoughVerifiedUnits: true;
    regressedVerificationRemovesCurrentProgress: true;
    outcomeMeasurementDoesNotImplyCausality: true;
  };
};

export type MobileProgramVerificationState = {
  programId: string;
  currentCommitmentId: string;
  current: ProgramCommitmentVerificationProgress | null;
  commitments: ProgramCommitmentVerificationProgress[];
  recentReceipts: ProgramVerificationReceipt[];
  boundary: string;
};

export type ProgramExecutionPriorityTrace = {
  requiredWeight: number;
  programPriorityWeight: number;
  businessOutcomeWeight: number;
  conversionWeight: number;
  diagnosticWeight: number;
  dependencyUnlockWeight: number;
  urgencyWeight: number;
  observedOpportunityWeight: number;
  constraintRiskPenalty: number;
  total: number;
  note: string;
};

export type ProgramExecutionWindowItem = {
  commitmentId: string;
  title: string;
  workstream: CampaignWorkstream;
  priority: "P0" | "P1" | "P2";
  required: boolean;
  window: ProgramExecutionWindowKey;
  readiness: ProgramExecutionReadiness;
  planningPriorityScore: number;
  priorityTrace: ProgramExecutionPriorityTrace;
  outcomeMetricKeys: GrowthMetricKey[];
  unmetDependencyIds: string[];
  blockingConstraintIds: string[];
  riskConstraintIds: string[];
  earliestStartAt: string | null;
  targetStartAt: string | null;
  targetEndAt: string | null;
  deadlineAt: string | null;
  projectedUnblockAt: string | null;
  reasons: string[];
};

export type ProgramExecutionWindow = {
  key: ProgramExecutionWindowKey;
  label: string;
  items: ProgramExecutionWindowItem[];
};

export type DynamicProgramExecutionPlan = {
  schemaVersion: 1;
  programId: string;
  businessId: string;
  generatedAt: string;
  optimizationObjective: "business-outcomes";
  sourceCommitmentCount: number;
  sourceConstraintCount: number;
  windows: ProgramExecutionWindow[];
  summary: {
    now: number;
    next7Days: number;
    next14Days: number;
    next30Days: number;
    later: number;
    blocked: number;
    completed: number;
    cancelledExcluded: number;
  };
  rules: {
    approvedCommitmentsRemainImmutable: true;
    sourceAuthorityRemainsImmutable: true;
    rankingsCannotBecomePrimaryObjective: true;
    noSyntheticPerformanceEstimates: true;
    expectedConstraintResolutionIsForecastOnly: true;
    directExecutionForbidden: true;
  };
};

export type AIAnswerRadarPrompt = {
  prompt: string;
  intent: string;
  targetAnswer: string;
  targetPage: string;
  evidenceNeeded: string;
  status: "hypothesis";
};

export type InternalAIJobRecipeId =
  | "competitor_analysis"
  | "keyword_intent_cluster"
  | "content_gap"
  | "page_blueprint"
  | "article_brief"
  | "content_creation"
  | "backlink_qualification"
  | "gbp_content"
  | "technical_qa"
  | "outcome_review";

export type InternalAIJobCategory =
  | "market-intelligence"
  | "demand-intelligence"
  | "content-strategy"
  | "content-production"
  | "authority"
  | "local"
  | "technical"
  | "measurement";

export type InternalAIJobRiskClass = "low" | "normal" | "high";
export type InternalAIJobEvidencePolicy =
  | "required"
  | "approved-facts-required"
  | "required-and-approved-facts";

export type InternalAIJobRecipe = {
  id: InternalAIJobRecipeId;
  version: number;
  label: string;
  category: InternalAIJobCategory;
  description: string;
  taskClass: AITaskClass;
  riskClass: InternalAIJobRiskClass;
  evidencePolicy: InternalAIJobEvidencePolicy;
  contextSelectors: string[];
  requiredInputFields: string[];
  requiredOutputFields: string[];
  outputMode: "structured-json";
  humanApprovalRequiredBeforeExternalUse: true;
  independentVerificationRecommended: boolean;
  decisionAuthority: "none";
  externalMutation: "forbidden";
  canonicalEvidenceMutation: "forbidden";
  directGrowthActionCompilation: "forbidden";
  systemInstruction: string;
  taskInstruction: string;
};

export type InternalAIJobApprovedFact = {
  factRef: string;
  label: string;
  value: string;
};

export type InternalAIJobEvidenceClaim = {
  claimId: string;
  sourceRef: string;
  summary: string;
  observedAt: string;
  provenance?: string;
  qualityState?: string;
  confidence?: number;
  scope?: Record<string, unknown>;
  measurement?: {
    metric: string;
    value: number;
    unit: string;
    businessId: string;
    scope: Record<string, string>;
  };
};

export type InternalAIJobContext = {
  businessSummary: string;
  programObjective: string;
  commitmentTitle: string;
  language: string;
  evidenceHash?: string;
  compilerRunId?: string;
  nextBestActionId?: string;
  targetMetricKeys: GrowthMetricKey[];
  approvedFacts: InternalAIJobApprovedFact[];
  evidenceClaims: InternalAIJobEvidenceClaim[];
  sourceRefs: string[];
};

export type InternalAIJobCandidate = {
  recipeId: InternalAIJobRecipeId;
  commitmentId: string;
  reason: string;
  draftOnly: true;
};

export type InternalAIJobDraftRequest = {
  schemaVersion: 1;
  recipeId: InternalAIJobRecipeId;
  recipeVersion: number;
  workspaceId: string;
  businessId: string;
  programId: string;
  commitmentId: string | null;
  createdAt: string;
  taskClass: AITaskClass;
  riskClass: InternalAIJobRiskClass;
  context: InternalAIJobContext;
  payload: Record<string, unknown>;
  outputContract: {
    mode: "structured-json";
    requiredFields: string[];
    unsupportedClaimsMustBeMarkedUnavailable: true;
    syntheticMetricsForbidden: true;
  };
  safety: {
    draftOnly: true;
    decisionAuthority: "none";
    externalMutation: "forbidden";
    canonicalEvidenceMutation: "forbidden";
    directGrowthActionCompilation: "forbidden";
    humanApprovalRequiredBeforeExternalUse: true;
  };
  system: string;
  prompt: string;
};

export type InternalAIJobRunStatus = "succeeded" | "failed";

export type InternalAIJobDraftReceipt = {
  schemaVersion: 1;
  id: string;
  receiptKind: "internal-ai-draft";
  status: InternalAIJobRunStatus;
  workspaceId: string;
  businessId: string;
  programId: string;
  commitmentId: string | null;
  recipeId: InternalAIJobRecipeId;
  recipeVersion: number;
  taskClass: AITaskClass;
  riskClass: InternalAIJobRiskClass;
  requestHash: string;
  responseHash: string;
  createdAt: string;
  completedAt: string;
  provider: {
    routeId: string;
    providerId: string;
    providerLabel: string;
    model: string;
    costTier: number | null;
    qualityTier: number | null;
    actualCost: null;
    actualCostEvidence: "unavailable";
  };
  timing: { latencyMs: number | null };
  attempts: Array<{ routeId: string; providerId: string; model: string; status: string; reason: string }>;
  validation: {
    state: "passed" | "failed";
    requiredFields: string[];
    factReferenceState: "passed" | "not-applicable" | "failed";
    evidenceReferenceState: "passed" | "not-applicable" | "failed";
    syntheticMetricGuard: "passed" | "failed";
  };
  independentVerification: {
    required: boolean;
    routeId: string;
    state: string;
  };
  provenance: {
    approvedFactRefs: string[];
    evidenceClaimIds: string[];
    sourceRefs: string[];
  };
  output: Record<string, unknown> | null;
  error: string;
  safety: {
    draftOnly: true;
    executionReceipt: false;
    canonicalEvidence: false;
    decisionAuthority: "none";
    externalMutation: "forbidden";
    directGrowthActionCompilation: "forbidden";
    humanApprovalRequiredBeforeExternalUse: true;
  };
};

export type NinetyDayCampaign = {
  title: string;
  summary: string;
  evidenceBoundary: string;
  primaryOutcome: string;
  audience: string;
  offer: string;
  conversionPath: string;
  window?: {
    startDay: number;
    endDay: number;
    requestedHorizonDays: CampaignHorizonDays;
    effectiveDays: number;
  };
  keywordClusters: Array<{
    cluster: string;
    intent: string;
    primaryQuery: string;
    supportingQueries: string[];
    destination: string;
  }>;
  pageBlueprint: Array<{
    key: string;
    plannedWeek?: number;
    pageType: string;
    title: string;
    targetQuery: string;
    searchIntent: string;
    jobToBeDone: string;
    proofNeeded: string[];
    schemaTypes: string[];
    internalLinks: string[];
    conversionAction: string;
    status: "planned";
  }>;
  /** Customer/search-user prompts measured by AI Answer Radar. Not internal Growth OS AI work instructions. */
  aiPromptPortfolio: AIAnswerRadarPrompt[];
  phases: Array<{
    days: string;
    objective: string;
    actions: string[];
    exitCriteria: string[];
  }>;
  articles: Array<{
    key: string;
    week: number;
    title: string;
    targetQuery: string;
    intent: string;
    articleType: string;
    outline: string[];
    internalLinks: string[];
    externalEvidenceNeeded: string[];
    imagePrompt: string;
    imageAlt: string;
    backlinkAngle: string;
    status: string;
  }>;
  localPosts: Array<{
    week: number;
    topic: string;
    callToAction: string;
    evidenceNeeded: string;
  }>;
  authorityQueue: Array<{
    opportunityType: string;
    prospectCriteria: string;
    qualificationSteps: string[];
    pitchAngle: string;
    targetAsset: string;
    risk: string;
    status: string;
  }>;
  authorityDiscovery: Array<{
    opportunityType: string;
    plannedWeek?: number;
    searchQuery: string;
    searchUrl: string;
    targetAsset: string;
    pitchAngle: string;
    qualificationChecklist: string[];
    status: "live-search";
  }>;
  publishingSystem: {
    weeklyCadence: string;
    channels: string[];
    qualityGate: string[];
    distributionSteps: string[];
    humanApprovalRequired: true;
  };
  automation: {
    publishingCadence: string;
    newsTriggers: string[];
    approvalGates: string[];
    measurementCadence: string;
    stopConditions: string[];
  };
};

export type Metric = {
  id: string;
  businessId: string;
  metric: string;
  value: number;
  evidenceState: EvidenceState;
  capturedAt: string;
};

export type PrivacyAnalyticsSummary = {
  businessId: string;
  periodDays: 30;
  pageViews: number;
  sessions: number;
  ctaClicks: number;
  formStarts: number;
  formSubmits: number;
  lastEventAt: string | null;
};

export type ProviderConnectionStatus =
  | "connected"
  | "ready"
  | "required"
  | "error";

export type ProviderConnectionCheck = {
  id: string;
  workspaceId: string;
  businessId: string | null;
  providerId: string;
  status: ProviderConnectionStatus;
  message: string;
  capabilitiesJson: string;
  evidenceState: EvidenceState;
  latencyMs: number;
  checkedAt: string;
};

export type ProviderConnectionSummary = {
  id: string;
  workspaceId: string;
  businessId: string;
  providerId: string;
  status:
    | "authorizing"
    | "needs_location"
    | "needs_property"
    | "connected"
    | "error"
    | "disconnected";
  mode: "managed-oauth";
  externalAccountId: string;
  externalLocationName: string;
  externalLocationLabel: string;
  scopes: string[];
  hasRefreshToken: boolean;
  accessTokenExpiresAt: string | null;
  lastError: string;
  connectedBy: string;
  connectedAt: string | null;
  refreshedAt: string | null;
  revokedAt: string | null;
  updatedAt: string;
};

export type AIProviderId = Exclude<SearchEvidenceAIProviderId, "auto">;

export type AITaskClass =
  | "extraction"
  | "classification"
  | "reasoning"
  | "copywriting"
  | "summarization"
  | "translation"
  | "verification"
  /** Speech to text (voice desk). Only routes that declare it receive audio. */
  | "transcription";

export type AIRouterRouteSummary = {
  id: string;
  workspaceId: string;
  providerId: AIProviderId;
  providerLabel: string;
  mode: "cloud" | "local" | "custom";
  model: string;
  baseUrl: string;
  authType: "bearer" | "x-api-key" | "none";
  hasCredential: boolean;
  credentialFingerprint: string;
  status: "saved" | "connected" | "error" | "disconnected";
  enabled: boolean;
  taskClasses: AITaskClass[];
  costTier: number;
  qualityTier: number;
  lastError: string;
  connectedBy: string;
  verifiedAt: string | null;
  updatedAt: string;
  health: {
    sampleSize: number;
    successRate: number | null;
    rejectionRate: number | null;
    averageLatencyMs: number | null;
    state: "unknown" | "healthy" | "degraded" | "unhealthy";
  };
};

export type AIRouterSummary = {
  engineVersion: string;
  routes: AIRouterRouteSummary[];
  boundary: string;
};

export type AIProviderConnectionSummary = {
  id: string;
  workspaceId: string;
  providerId: AIProviderId;
  providerLabel: string;
  mode: "cloud" | "local" | "custom";
  model: string;
  baseUrl: string;
  authType: "bearer" | "x-api-key" | "none";
  hasCredential: boolean;
  credentialFingerprint: string;
  status: "saved" | "connected" | "error" | "disconnected";
  lastError: string;
  connectedBy: string;
  verifiedAt: string | null;
  updatedAt: string;
  grounding: {
    available: boolean;
    provider: "Gemini" | "manual-verification";
    detail: string;
  };
};

export type GoogleBusinessProfileLocationOption = {
  name: string;
  title: string;
  accountName: string;
  accountLabel: string;
  accountType: string;
  role: string;
  address: string;
  websiteUri: string;
  storeCode: string;
};

export type ProviderMeasurement = {
  id: string;
  workspaceId: string;
  businessId: string;
  providerId: string;
  metric: string;
  value: number;
  unit: string;
  periodStart: string;
  periodEnd: string;
  evidenceState: EvidenceState;
  source: string;
  metadataJson: string;
  capturedAt: string;
};

export type UsageMeter =
  | "business"
  | "scan"
  | "campaign"
  | "share"
  | "provider"
  | "image"
  | "delivery"
  | "outreach";

export type UsageEvent = {
  id: string;
  workspaceId: string;
  businessId: string | null;
  meter: UsageMeter;
  quantity: number;
  unitCost: number;
  totalCost: number;
  source: string;
  referenceId: string;
  metadataJson: string;
  createdAt: string;
};

export type EntitlementSummary = {
  plan: "personal" | "trial" | "starter" | "pro" | "agency" | "custom";
  personalMode: boolean;
  periodStart: string;
  limits: {
    businesses: number | null;
    scans: number | null;
    campaigns: number | null;
    shares: number | null;
    deliveries: number | null;
    outreach: number | null;
  };
  used: {
    businesses: number;
    scans: number;
    campaigns: number;
    shares: number;
    deliveries: number;
    outreach: number;
  };
};

export type Subscription = {
  id: string;
  workspaceId: string;
  providerCustomerId: string | null;
  providerSubscriptionId: string | null;
  plan: string;
  status: string;
  renewalAt: string | null;
  updatedAt: string;
};

export type DossierSharePermission = "view" | "review";

export type DossierFeedback = {
  id: string;
  shareId: string;
  workspaceId: string;
  businessId: string;
  decision: "approved" | "changes_requested";
  reviewerName: string;
  reviewerEmail: string;
  note: string;
  identityState: "unverified-link-holder";
  snapshotHash: string;
  snapshotJson: string;
  createdAt: string;
};

export type DossierShareSummary = {
  id: string;
  businessId: string;
  label: string;
  permission: DossierSharePermission;
  clientName: string;
  clientEmail: string;
  expiresAt: string;
  revokedAt: string | null;
  revokedBy: string;
  revocationNote: string;
  createdAt: string;
  updatedAt: string;
  latestFeedback: DossierFeedback | null;
};

export type DeliveryJob = {
  id: string;
  workspaceId: string;
  businessId: string;
  contentItemId: string;
  contentRevisionId: string | null;
  campaignTaskId: string | null;
  channel: "wordpress" | "google-business-profile";
  status:
    | "awaiting_approval"
    | "approved"
    | "rejected"
    | "publishing"
    | "draft_published"
    | "published"
    | "failed";
  targetUrl: string;
  externalId: string;
  requestJson: string;
  responseJson: string;
  error: string;
  approvedBy: string;
  approvedAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type BusinessProfileReview = {
  id: string;
  workspaceId: string;
  businessId: string;
  providerReviewName: string;
  reviewId: string;
  reviewerDisplayName: string;
  reviewerProfilePhotoUrl: string;
  reviewerIsAnonymous: boolean;
  starRating: number;
  comment: string;
  reviewCreateTime: string;
  reviewUpdateTime: string;
  existingReplyComment: string;
  existingReplyUpdateTime: string | null;
  existingReplyState: string;
  existingReplyPolicyViolation: string;
  reviewReplyUrl: string;
  source: "Google Business Profile API";
  evidenceHash: string;
  observedAt: string;
  expiresAt: string;
  draftComment: string;
  draftStatus:
    | "not_prepared"
    | "awaiting_approval"
    | "approved"
    | "rejected"
    | "publishing"
    | "published"
    | "failed";
  draftPayloadHash: string;
  sourceReviewHash: string;
  approvedBy: string;
  approvedAt: string | null;
  publishedAt: string | null;
  responseJson: string;
  error: string;
  createdAt: string;
  updatedAt: string;
};

export type OutreachDraft = {
  id: string;
  workspaceId: string;
  businessId: string;
  authorityProspectId: string;
  authorityTargetId: string | null;
  publisherName: string;
  publisherUrl: string;
  contactChannel: string;
  contactValue: string;
  subject: string;
  body: string;
  status: "draft" | "approved" | "rejected" | "sent_manual";
  approvalNote: string;
  approvedBy: string;
  approvedAt: string | null;
  sentAt: string | null;
  placementState:
    | "not-claimed"
    | "verification-pending"
    | "verified"
    | "missing"
    | "unreachable";
  createdAt: string;
  updatedAt: string;
};

export type OnboardingStep = {
  id: "scan" | "strategy" | "campaign" | "approval" | "delivery";
  title: string;
  detail: string;
  complete: boolean;
  view: "scan" | "autopilot" | "dossier" | "controls";
};

export type OnboardingSummary = {
  completedSteps: number;
  totalSteps: 5;
  complete: boolean;
  nextStepId: OnboardingStep["id"] | null;
  steps: OnboardingStep[];
};

export type WorkspaceAccessSummary = {
  mode: "local-personal" | "hosted-identity";
  ownerEmail: string;
  memberEmail: string;
  role: WorkspaceRole;
  businessScope: "all" | string[];
  canOperate: boolean;
  canApprove: boolean;
  canManageTeam: boolean;
  canManageBilling: boolean;
  requireAuthConfigured: boolean;
  platformBoundary: string;
};

export type WorkspaceRole = "owner" | "admin" | "member" | "viewer";

export type WorkspaceMember = {
  id: string;
  workspaceId: string;
  email: string;
  role: WorkspaceRole;
  businessScope: "all" | string[];
  status: "active" | "suspended";
  invitedBy: string;
  joinedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WorkspaceInvitation = {
  id: string;
  workspaceId: string;
  email: string;
  role: Exclude<WorkspaceRole, "owner">;
  businessScope: "all" | string[];
  status: "pending" | "accepted" | "revoked" | "expired";
  invitedBy: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ReleaseReadinessCheck = {
  id: string;
  label: string;
  state: "ready" | "blocked" | "manual";
  detail: string;
  environment?: string;
};

export type ReleaseReadinessSummary = {
  extensionName: string;
  extensionVersion: string;
  manifestVersion: number;
  readyChecks: number;
  blockedChecks: number;
  manualChecks: number;
  checks: ReleaseReadinessCheck[];
};

export type IntegrationState = {
  id: string;
  label: string;
  description: string;
  status: ProviderConnectionStatus;
  configured: boolean;
  testable: boolean;
  builtIn: boolean;
  requiredEnvironment: string[];
  capabilities: string[];
  lastCheck: ProviderConnectionCheck | null;
  evidence?: string;
};

export type ScanMode = "maps" | "website" | "business";

export type BusinessLookupPlan = {
  mode: "maps-url" | "name-search" | "source-url";
  companyName: string;
  city: string;
  country: string;
  query: string;
  mapsUrl: string;
  sourceUrl: string;
  evidenceState: "not-measured";
  source: string;
  message: string;
};

export type BusinessResearchFact = {
  field: string;
  value: string;
  role: string;
  confidence: number;
  identityScore: number;
  confidenceBand: "confirmed" | "probable" | "weak";
  sourceType: string;
  sourceTitle: string;
  sourceUrl: string;
  observedAt: number | null;
};

export type BusinessResearchSource = {
  id: string;
  queryId: string;
  query: string;
  page: number;
  rank: number;
  title: string;
  url: string;
  domain: string;
  snippet: string;
  sourceType: string;
  identityScore: number;
  confidenceBand: "confirmed" | "probable" | "weak";
  matchState: "exact-name" | "alias-locality" | "address" | "phone" | "domain" | "unverified";
  matchBasis: string;
  sharedNameTokens: string[];
  registryMatchRole: "selected" | "alternate" | "candidate" | "";
  observedAddress: string;
  observedCity: string;
  addressMatchScore: number;
  sameAddress: boolean;
  readStatus: "observed" | "snippet-only" | "unavailable" | "blocked";
  capturedAt: number | null;
};

export type BusinessRegistryCandidate = {
  title: string;
  legalName: string;
  url: string;
  address: string;
  city: string;
  companyCode: string;
  identityScore: number;
  addressMatchScore: number;
  sameAddress: boolean;
  otherCity: boolean;
  matchState: string;
  matchBasis: string;
  readStatus: "observed" | "snippet-only" | "unavailable" | "blocked";
};

export type BusinessCompanyResearch = {
  version: string;
  scanIntegrationVersion: string | null;
  registryAttempted: boolean;
  status:
    | "not-run"
    | "researching"
    | "review-ready"
    | "complete"
    | "partial"
    | "unavailable";
  startedAt: number | null;
  completedAt: number | null;
  identityLockedAt: number | null;
  identityScore: number | null;
  websiteCheck: null | {
    url: string;
    status: string;
    identityScore: number | null;
    finalUrl: string;
    title: string;
    hoursObserved: boolean;
    openingHours: string[];
    onlineOrderingObserved: boolean;
    orderLinks: Array<{ url: string; label: string }>;
    reservationObserved: boolean;
    reservationLinks: Array<{ url: string; label: string }>;
    error: string;
  };
  queries: Array<{
    id: string;
    intent: string;
    queryGroup: "registry" | "public-web" | "social" | "";
    query: string;
    maxPages: number;
    maxResults: number;
    deferred: boolean;
    pagesRead: number;
  }>;
  sources: BusinessResearchSource[];
  registrySelection: BusinessRegistryCandidate | null;
  registryAlternatives: BusinessRegistryCandidate[];
  gapAnalysis: null | {
    version: string;
    summary: string;
    missing: Array<{
      id: string;
      label: string;
      detail: string;
      offer: string;
      severity: "high" | "medium" | "opportunity";
    }>;
    observed: string[];
  };
  suggestions: {
    legalName: BusinessResearchFact | null;
    companyCode: BusinessResearchFact | null;
    vatCode: BusinessResearchFact | null;
    registeredAddress: BusinessResearchFact | null;
    ownershipSummary: BusinessResearchFact | null;
    website: BusinessResearchFact | null;
    emails: BusinessResearchFact[];
    phones: BusinessResearchFact[];
    addresses: BusinessResearchFact[];
    managers: BusinessResearchFact[];
    directors: BusinessResearchFact[];
    founders: BusinessResearchFact[];
    owners: BusinessResearchFact[];
    openingHours: BusinessResearchFact[];
    socialProfiles: BusinessResearchFact[];
  };
  summary: null | {
    googlePagesRead: number;
    resultsObserved: number;
    sourcesRead: number;
    confirmedSources: number;
    probableSources: number;
    rejectedSources: number;
    note: string;
  };
  error: string | null;
};

export type BusinessLookupCandidate = {
  id: string;
  name: string;
  category: string;
  city?: string;
  country?: string;
  address: string;
  phone: string;
  website: string;
  suggestedWebsite?: string;
  hours: string;
  sourceUrl: string;
  sourceSeed: null | {
    status: "observed" | "blocked" | "unavailable";
    url: string;
    title: string;
    name: string;
    address: string;
    phone: string;
    email: string;
    description: string;
    observedAt: number | null;
    error: string;
  };
  mapsUrl: string;
  rating: number | null;
  reviewCount: number | null;
  googleResults: Array<{
    rank: number;
    title: string;
    url: string;
    domain: string;
    snippet: string;
    source: "google-organic-result";
    evidenceState: "observed";
    capturedAt: number;
  }>;
  googleQuery: string;
  googleEvidenceStatus: "not-run" | "pending" | "observed" | "unavailable";
  activeProfileDetected?: boolean;
  identityLocked: boolean;
  identityLockedAt: number | null;
  operatorApproved: boolean;
  operatorApprovedAt: number | null;
  mapsObservationStatus: {
    name: "observed" | "not-observed";
    address: "observed" | "not-observed";
    phone: "observed" | "not-observed";
    website: "observed" | "not-observed";
    hours: "observed" | "not-observed";
    rating: "observed" | "not-observed";
    reviewCount: "observed" | "not-observed";
    category: "observed" | "not-observed";
  };
  companyResearch: BusinessCompanyResearch;
  researchStatus:
    | "not-run"
    | "researching"
    | "review-ready"
    | "complete"
    | "partial"
    | "unavailable";
  scanStatus?: "" | "running" | "market-running";
  observedPosition: number;
  evidenceState: "observed";
};

export type MapCandidate = {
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
};

export type MapDiscovery = {
  query: string;
  mapsUrl: string;
  embedUrl: string;
  providerStatus: "connected" | "setup-required" | "error";
  evidenceState: EvidenceState;
  source: string;
  message: string;
  candidates: MapCandidate[];
};

export type PendingBusinessCandidate = {
  placeId?: string;
  mapsUrl?: string;
  sourceUrl?: string;
  observedAt?: string;
  websiteState?: string;
  rating?: number | null;
  reviewCount?: number | null;
  identityUncertainty?: string;
  id: string;
  name: string;
  category: string;
  city: string;
  country: string;
  website: string;
  phone: string;
  address: string;
  discoveredAt: string;
};

export type ScanIntake = {
  mode: ScanMode;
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
};

export type DossierPresentation = {
  schemaVersion: "2.0";
  canonical: {
    state: "canonical" | "compatibility-fallback";
    evidenceHash: string;
    totalClaimCount: number;
    selectedClaimCount: number;
    resolvedFactCount: number;
    conflictedFactCount: number;
    averageConfidence: number;
    compilerRunId: string;
    nextBestOpportunityId: string;
    nextBestActionId: string;
    domainCounts: Array<{ domain: string; count: number }>;
    boundary: string;
  };
  identity: {
    name: string;
    category: string;
    market: string;
    website: string;
    primaryGoal: string;
    address: string;
    phone: string;
    hours: string;
    mapsWebsite: string;
    suggestedWebsite: string;
    mapsUrl: string;
    rating: number | null;
    reviewCount: number | null;
  };
  headline: string;
  executiveSummary: string;
  scores: Array<{
    key: "visibility" | "website" | "local" | "authority";
    label: string;
    value: number | null;
    evidenceState: EvidenceState;
  }>;
  findings: Finding[];
  commands: GrowthTask[];
  competitors: Array<{
    name: string;
    position: string;
    url: string;
    evidenceState: EvidenceState;
    query: string;
    sourceUrl: string;
    capturedAt: string;
  }>;
  evidence: Array<{
    label: string;
    value: string;
    evidenceState: EvidenceState;
    capturedAt: string;
  }>;
  metadata: {
    scanId: string;
    revision: number;
    evidenceHash: string;
    capturedAt: string;
    coveragePercent: number;
    confidence: "low" | "medium" | "high";
    provisional: boolean;
    baselineScanId: string;
    availableDimensions?:string[];
    missingDimensions?:string[];
  };
  preflight: ScanEvidenceBundle["preflight"];
  pages: WebsitePageEvidence[];
  contacts: DiscoveredBusinessContact[];
  registry: LithuanianRegistryEvidence;
  companyResearch: BusinessCompanyResearch | null;
  validation: ScanEvidenceBundle["validation"];
  searchEvidence: SearchEvidenceWorkspace | null;
  providerEvidence: ProviderEvidenceBundle | null;
  missingEvidence: string[];
  implementationPacks: Array<{
    id: "technical-platform" | "entity-local" | "content-authority";
    title: string;
    purpose: string;
    commandIds: string[];
  }>;
  delivery: {
    strategyStatus: string;
    websiteStatus: string;
    contentCount: number;
    authorityCount: number;
  };
};

export type WorkspaceSnapshot = {
  workspace: {
    id: string;
    ownerEmail: string;
    name: string;
    plan: string;
    scanCredits: number;
  };
  branding: {
    workspaceId: string;
    brandName: string;
    accentColor: string;
    logoUrl: string;
    updatedAt: string;
  };
  businesses: Business[];
  scans: Scan[];
  findings: Finding[];
  tasks: GrowthTask[];
  strategies: Strategy[];
  websites: WebsiteRevision[];
  managedSites: ManagedSite[];
  managedSiteReleases: ManagedSiteRelease[];
  content: ContentItem[];
  contentRevisions: ContentRevision[];
  authority: AuthorityProspect[];
  authorityTargets: AuthorityTarget[];
  authorityPlacements: AuthorityPlacement[];
  authorityFollowUps: AuthorityFollowUp[];
  campaigns: CampaignPlan[];
  campaignAssets: CampaignAsset[];
  campaignTasks: CampaignTask[];
  campaignApprovals: CampaignApproval[];
  campaignExecutions: CampaignExecution[];
  metrics: Metric[];
  connectionChecks: ProviderConnectionCheck[];
  providerConnections: ProviderConnectionSummary[];
  aiProviderConnection: AIProviderConnectionSummary | null;
  aiRouter: AIRouterSummary;
  providerMeasurements: ProviderMeasurement[];
  usage: UsageEvent[];
  entitlement: EntitlementSummary;
  subscription: Subscription | null;
  deliveryJobs: DeliveryJob[];
  businessProfileReviews: BusinessProfileReview[];
  outreachDrafts: OutreachDraft[];
  onboarding: OnboardingSummary;
  access: WorkspaceAccessSummary;
  releaseReadiness: ReleaseReadinessSummary;
  analytics: PrivacyAnalyticsSummary[];
  integrations: IntegrationState[];
  activity: Array<{
    id: string;
    businessId?: string | null;
    action: string;
    detail: string;
    actor: string;
    createdAt: string;
  }>;
};

export type SingleBusinessResearchBlockKey =
  | "business-foundation"
  | "competitors"
  | "competitive-gaps"
  | "search-intent"
  | "website-blueprint"
  | "content-system"
  | "local-geo"
  | "authority"
  | "technical-build"
  | "master-plan";

export type SingleBusinessResearchBlock = {
  key: SingleBusinessResearchBlockKey;
  day: number;
  label: string;
  objective: string;
  whyItMatters: string;
  coveragePercent: number;
  status: "not-started" | "collecting" | "evidence-ready";
  observedSignals: string[];
  missingSignals: string[];
  evidenceClaimIds: string[];
  commitmentIds: string[];
  aiRecipeIds: string[];
};

export type SingleBusinessResearchPlan = {
  schemaVersion: 1;
  modeVersion: "10B-v1";
  compiledAt: string;
  sprint: {
    startedAt: string | null;
    endsAt: string | null;
    day: number;
    durationDays: 10;
    active: boolean;
  };
  evidenceCoveragePercent: number;
  blocks: SingleBusinessResearchBlock[];
  nextResearch: {
    blockKey: SingleBusinessResearchBlockKey;
    title: string;
    why: string;
    actions: string[];
    recommendedSources: string[];
    aiRecipeIds: string[];
  } | null;
  buildPlan: {
    foundation: Array<{ commitmentId: string; title: string; workstream: string; priority: string; evidenceReady: boolean; researchBlockKeys: SingleBusinessResearchBlockKey[]; reason: string }>;
    highImpact: Array<{ commitmentId: string; title: string; workstream: string; priority: string; evidenceReady: boolean; researchBlockKeys: SingleBusinessResearchBlockKey[]; reason: string }>;
    experiments: Array<{ commitmentId: string; title: string; workstream: string; priority: string; evidenceReady: boolean; researchBlockKeys: SingleBusinessResearchBlockKey[]; reason: string }>;
    measurement: Array<{ commitmentId: string; title: string; workstream: string; priority: string; evidenceReady: boolean; researchBlockKeys: SingleBusinessResearchBlockKey[]; reason: string }>;
    later: Array<{ commitmentId: string; title: string; workstream: string; priority: string; evidenceReady: boolean; researchBlockKeys: SingleBusinessResearchBlockKey[]; reason: string }>;
  };
  boundary: string;
};


export type GrowthBlueprintMode = "guidance" | "assisted" | "governed";
export type GrowthBlueprintArea =
  | "business-foundation"
  | "competitor"
  | "search-intent"
  | "website"
  | "content"
  | "local-geo"
  | "authority"
  | "technical"
  | "conversion"
  | "measurement";

export type GrowthBlueprintCompletionKey =
  | "business-entity"
  | "competitive-intelligence"
  | "keyword-architecture"
  | "site-architecture"
  | "technical-seo"
  | "local-geo"
  | "content-system"
  | "authority"
  | "measurement"
  | "implementation-roadmap";

export type GrowthBlueprintAction = {
  id: string;
  sourceType: "canonical-action" | "finding" | "program-or-task" | "research-gap" | "keyword" | "competitor" | "authority" | "technical" | "local-geo";
  sourceId: string;
  actionAuthority: "canonical-growth-action" | "proposal";
  canonicalGrowthActionId: string;
  compilerRunId: string;
  canonicalStatus: string;
  canonicalPriorityScore: number | null;
  isCanonicalNextBest: boolean;
  manualLifecycleEligible: boolean;
  area: GrowthBlueprintArea;
  areaLabel: string;
  priority: "P0" | "P1" | "P2";
  title: string;
  observed: string;
  why: string;
  where: string[];
  businessOutcome: string;
  evidenceConfidence: "low" | "medium" | "high";
  evidenceRefs: string[];
  sourceUrls: string[];
  blockers: string[];
  dependencies: string[];
  commitmentIds: string[];
  recommendedMode: GrowthBlueprintMode;
  governedExecutionEligible: boolean;
  manualSteps: string[];
  assistedAssets: string[];
  verification: string[];
  boundary: string;
};

export type GrowthBlueprintKeywordEntry = {
  id: string;
  keyword: string;
  intent: string;
  source: string;
  evidenceState: EvidenceState;
  searchVolume: number | null;
  currentPosition: string | null;
  destination: string;
  recommendedAsset: string;
  businessOutcome: string;
  evidenceRefs: string[];
  note: string;
};

export type GrowthBlueprintAuthorityOpportunity = {
  id: string;
  publisher: string;
  url: string;
  source: string;
  evidenceState: EvidenceState;
  relevance: string;
  recommendedDestination: string;
  contentAngle: string;
  manualNextStep: string;
  risk: string;
};

export type GrowthBlueprintContentRecommendation = {
  id: string;
  title: string;
  format: string;
  primaryIntent: string;
  targetDestination: string;
  targetQueries: string[];
  whyNow: string;
  evidenceState: EvidenceState;
  authoritySynergy: string[];
  requiredSections: string[];
  verification: string[];
};

export type MondayMorningTruthClass = "OBSERVED" | "CALCULATED" | "NOT_MEASURED";

export type MondayMorningProblem = {
  id: string;
  opportunityId: string;
  title: string;
  detail: string;
  category: string;
  priorityScore: number;
  evidenceRefs: string[];
  truthClass: "CALCULATED";
};

export type MondayMorningOpportunity = {
  id: string;
  opportunityId: string;
  title: string;
  reason: string;
  category: string;
  priorityScore: number;
  opportunityScore: number;
  expectedValue: { low: number | null; high: number | null; currency: string; basis: string } | null;
  evidenceRefs: string[];
  truthClass: "CALCULATED";
};

export type MondayMorningAction = {
  id: string;
  canonicalGrowthActionId: string;
  title: string;
  why: string;
  areaLabel: string;
  priorityScore: number;
  status: string;
  evidenceConfidence: "low" | "medium" | "high";
  evidenceRefs: string[];
  observedEvidenceRefs: string[];
  verification: string[];
  verificationState: "verified" | "failed" | "inconclusive" | "pending" | "regressed" | "not-run";
  verifiedAt: string | null;
  truthClass: "CALCULATED";
};

export type MondayMorningMovement = {
  truthClass: "NOT_MEASURED";
  state: "awaiting-delta-history";
  message: string;
} | {
  truthClass: "CALCULATED";
  state: "measured-delta";
  runId: string;
  previousRunId: string;
  changeCount: number;
  regressionCount: number;
  recoveryCount: number;
  verificationRegressed: boolean;
  items: Array<{
    id: string;
    source: string;
    field: string;
    changeType: "changed" | "regression" | "recovery" | "added" | "removed" | string;
    severity: "critical" | "high" | "medium" | "low" | "info" | string;
    note: string;
  }>;
  message: string;
};

export type MondayMorningMarketMemory = {
  truthClass: "CALCULATED" | "NOT_MEASURED";
  readiness: "empty" | "baseline" | "history-ready" | "learning-ready" | "network-ready" | string;
  localTrend: string;
  monitoringRunCount: number;
  privateLearningRecordCount: number;
  eligibleCategoryPatternCount: number;
  currentActionMemoryStatus: string;
  currentActionPatternScore: number | null;
  message: string;
};

export type MondayMorningView = {
  schemaVersion: 1;
  projectionVersion: "rc28-v1";
  compiledAt: string;
  businessId: string;
  businessName: string;
  evidenceCoveragePercent: number;
  researchCompletenessLabel: string;
  topProblems: MondayMorningProblem[];
  topOpportunities: MondayMorningOpportunity[];
  thisWeekActions: MondayMorningAction[];
  movement: MondayMorningMovement;
  marketMemory: MondayMorningMarketMemory;
  recommendationGate: {
    law: "L20";
    eligibleCanonicalActionCount: number;
    excludedWithoutObservedEvidence: number;
    boundary: string;
  };
  boundary: string;
};

export type UnifiedGrowthBlueprint = {
  schemaVersion: 1;
  modeVersion: "10C-v1";
  compiledAt: string;
  businessId: string;
  businessName: string;
  primaryOutcome: string;
  evidenceCoveragePercent: number;
  summary: {
    blueprintActionCount: number;
    readyActionCount: number;
    blockedActionCount: number;
    completionSystemsReady: number;
    completionSystemsTotal: number;
    keywordCount: number;
    authorityOpportunityCount: number;
    contentRecommendationCount: number;
  };
  completionMatrix: Array<{
    key: GrowthBlueprintCompletionKey;
    label: string;
    observed: boolean;
    evidencePercent: number;
    blueprintActionCount: number;
    readyActionCount: number;
    status: "not-started" | "collecting" | "blueprint-ready";
    next: string;
  }>;
  actionAuthority: {
    mode: "canonical" | "compatibility-fallback";
    compilerRunId: string;
    nextBestActionId: string;
    canonicalActionCount: number;
    proposalCount: number;
    boundary: string;
  };
  nextActions: GrowthBlueprintAction[];
  blockedNext: GrowthBlueprintAction[];
  proposalActions: GrowthBlueprintAction[];
  actions: GrowthBlueprintAction[];
  keywords: GrowthBlueprintKeywordEntry[];
  authorityOpportunities: GrowthBlueprintAuthorityOpportunity[];
  contentRecommendations: GrowthBlueprintContentRecommendation[];
  mondayMorning: MondayMorningView;
  canonicalHints: string[];
  rankingBoundary: string;
  modeGuide: Record<GrowthBlueprintMode, string>;
  boundary: string;
};

export type GuidedSetupStatus = "complete" | "ready" | "needs-setup" | "blocked" | "optional";

export type GuidedSetupLayerKey =
  | "scan-evidence"
  | "ai-review"
  | "research-providers"
  | "search-console"
  | "analytics"
  | "business-profile"
  | "website-cms"
  | "technical-platform"
  | "content-system"
  | "authority-system"
  | "measurement-loop";

export type GuidedSetupStep = {
  id: string;
  layer: GuidedSetupLayerKey;
  layerLabel: string;
  title: string;
  status: GuidedSetupStatus;
  required: boolean;
  why: string;
  whatItUnlocks: string[];
  phoneSteps: string[];
  verification: string[];
  routeHint: string;
  providerIds: string[];
  blockers: string[];
  evidenceRefs: string[];
  manualFallback: string;
};

export type AssistedBlueprintAssetPack = {
  id: string;
  blueprintActionId: string;
  title: string;
  area: GrowthBlueprintArea;
  priority: "P0" | "P1" | "P2";
  state: "ready-to-prepare" | "needs-evidence" | "blocked";
  recommendedRecipeIds: InternalAIJobRecipeId[];
  assets: Array<{
    key: string;
    label: string;
    purpose: string;
    preparationMode: "deterministic" | "ai-draft" | "manual-input";
    requiredEvidence: string[];
  }>;
  manualCompletion: string[];
  verification: string[];
  boundary: string;
};

export type GuidedGrowthSetupPlan = {
  schemaVersion: 1;
  modeVersion: "10D-v1";
  compiledAt: string;
  businessId: string;
  businessName: string;
  scanState: "not-scanned" | "scan-complete";
  aiReviewState: "not-available" | "drafts-available" | "review-ready";
  summary: {
    completeLayers: number;
    totalLayers: number;
    requiredSetupRemaining: number;
    optionalSetupRemaining: number;
    assetPacksReady: number;
    assetPacksBlocked: number;
  };
  layers: Array<{
    key: GuidedSetupLayerKey;
    label: string;
    status: GuidedSetupStatus;
    required: boolean;
    reason: string;
    steps: GuidedSetupStep[];
  }>;
  nextSetupSteps: GuidedSetupStep[];
  assetPacks: AssistedBlueprintAssetPack[];
  aiReviewOverlay: {
    draftReceiptCount: number;
    recipes: string[];
    rule: string;
  };
  universalRule: string;
  boundary: string;
};

export type BlueprintManualCompletionStatus =
  | "not-started"
  | "prepared"
  | "applied-awaiting-observation"
  | "observed-complete"
  | "still-missing"
  | "blocked";

export type BlueprintManualCompletionEntry = {
  actionId: string;
  canonicalGrowthActionId: string;
  actionAuthority: "canonical-growth-action" | "proposal";
  title: string;
  status: BlueprintManualCompletionStatus;
  lastEventAt: string | null;
  lastActor: string;
  note: string;
  sourceUrl: string;
  observedEvidenceId: string;
  observedAt: string | null;
};

export type PreparedBlueprintAsset = {
  key: string;
  label: string;
  format: "checklist" | "markdown" | "json" | "worksheet";
  preparationMode: "deterministic" | "ai-draft" | "manual-input";
  content: string;
  truthBoundary: string;
};

export type PreparedBlueprintAssetPack = {
  schemaVersion: 1;
  modeVersion: "10E-v1";
  businessId: string;
  businessName: string;
  blueprintActionId: string;
  canonicalGrowthActionId: string;
  actionAuthority: "canonical-growth-action" | "proposal";
  compilerRunId: string;
  title: string;
  priority: "P0" | "P1" | "P2";
  area: GrowthBlueprintArea;
  evidenceRefs: string[];
  sourceUrls: string[];
  assets: PreparedBlueprintAsset[];
  recommendedRecipeIds: InternalAIJobRecipeId[];
  eligibleAIJobs: Array<{ commitmentId: string; recipeId: InternalAIJobRecipeId; label: string }>;
  missingInputs: string[];
  manualSteps: string[];
  verification: string[];
  boundary: string;
};

export type GrowthControlStageKey = "scan" | "ai-review" | "data-setup" | "implementation" | "rescan";
export type GrowthControlStageStatus = "complete" | "ready" | "needs-attention" | "blocked";

export type UnifiedGrowthControlCenter = {
  schemaVersion: 1;
  modeVersion: "10E-v1";
  compiledAt: string;
  businessId: string;
  businessName: string;
  primaryOutcome: string;
  summary: {
    evidenceCoveragePercent: number;
    setupLayersComplete: number;
    setupLayersTotal: number;
    blueprintReadyActions: number;
    preparedActions: number;
    awaitingObservation: number;
    observedComplete: number;
    stillMissing: number;
  };
  stages: Array<{
    key: GrowthControlStageKey;
    label: string;
    status: GrowthControlStageStatus;
    detail: string;
    next: string;
  }>;
  next: {
    kind: "scan" | "ai-review" | "setup" | "prepare" | "apply" | "rescan" | "research" | "complete";
    title: string;
    detail: string;
    actionId: string;
  };
  queue: Array<{
    action: GrowthBlueprintAction;
    assetPack: AssistedBlueprintAssetPack | null;
    ledger: BlueprintManualCompletionEntry;
  }>;
  boundary: string;
};

export type ZeroBudgetKeywordOpportunity = {
  id: string;
  keyword: string;
  intent: string;
  source: string;
  evidenceState: EvidenceState;
  opportunityScore: number;
  scoreBreakdown: {
    businessFit: number;
    commercialIntent: number;
    evidenceStrength: number;
    localRelevance: number;
    gapPotential: number;
    clarity: number;
  };
  destination: string;
  recommendedAsset: string;
  why: string;
  searchVolume: null;
  currentPosition: null;
  evidenceRefs: string[];
  measurementStatus: "unmeasured";
};

export type ZeroBudgetAuthorityResearchPath = {
  id: string;
  label: string;
  searchQuery: string;
  searchUrl: string;
  opportunityScore: number;
  evidenceState: "calculated";
  why: string;
  targetAsset: string;
  qualificationChecklist: string[];
  status: "research-path-only";
};

export type ZeroBudgetConnectionRoadmapItem = {
  id: string;
  label: string;
  tier: "free-now" | "client-free" | "paid-later";
  status: "active" | "connected" | "available" | "not-connected" | "needs-attention" | "alternative-ai-connected" | "optional";
  when: string;
  why: string;
  unlocks: string[];
  requirement: string;
  evidenceImpact: string;
};

export type ZeroBudgetAIEnrichment = {
  status: "succeeded";
  providerId: string;
  providerLabel: string;
  model: string;
  generatedAt: string;
  keywordSuggestions: Array<{
    id: string;
    keyword: string;
    intent: string;
    destination: string;
    why: string;
    evidenceBasis: string[];
    evidenceState: "calculated";
    metricBoundary: string;
  }>;
  authorityAngles: Array<{
    id: string;
    label: string;
    searchQuery: string;
    why: string;
    targetAsset: string;
    evidenceBasis: string[];
    status: "research-path-only";
  }>;
  strategicPriorities: Array<{
    id: string;
    actionAuthority: "proposal";
    title: string;
    why: string;
    firstAction: string;
  }>;
  missingEvidence: string[];
  boundary: string;
};

export type ZeroBudgetGrowthPlan = {
  schemaVersion: 1;
  modeVersion: "ZB1-v1";
  generatedAt: string;
  businessId: string;
  businessName: string;
  mode: "zero-budget";
  summary: {
    keywordOpportunities: number;
    authorityResearchPaths: number;
    freeNowConnections: number;
    clientFreeConnections: number;
    paidLaterConnections: number;
  };
  keywords: ZeroBudgetKeywordOpportunity[];
  authorityResearch: ZeroBudgetAuthorityResearchPath[];
  topActions: Array<{
    id: string;
    priority: "P1" | "P2";
    actionAuthority: "proposal";
    area: string;
    title: string;
    why: string;
    firstStep: string;
  }>;
  connectionRoadmap: ZeroBudgetConnectionRoadmapItem[];
  aiEnrichment: ZeroBudgetAIEnrichment | null;
  clientNarrative: {
    currentValue: string;
    nextValue: string;
    promiseBoundary: string;
  };
  boundary: string;
};

export type AnalysisArtifactFreshnessState = "current" | "stale-evidence" | "stale-strategy";

export type MobileAnalysisArtifactSummary = {
  current: number;
  stale: number;
  totalTypes: number;
  currentTypes: string[];
  staleTypes: string[];
  latest: Array<{
    id: string;
    artifactType: string;
    freshness: AnalysisArtifactFreshnessState;
    freshnessReason: string;
    providerId: string;
    model: string;
    evidenceHash: string;
    compilerRunId: string;
    updatedAt: string;
  }>;
};

export type SeoGeoMasterReview = {
  schemaVersion: 1;
  reviewVersion: "SEO-GEO-AI-v1";
  status: "succeeded";
  generatedAt: string;
  evidenceHash: string;
  compilerRunId: string;
  providerId: string;
  providerLabel: string;
  model: string;
  executiveDiagnosis: string;
  seoPriorities: string[];
  geoPriorities: string[];
  architectureChallenges: string[];
  contentPriorities: string[];
  technicalRisks: string[];
  authorityPriorities: string[];
  measurementPriorities: string[];
  missingEvidence: string[];
  boundary: string;
};

export type SeoGeoMasterPlan = {
  schemaVersion: 1;
  planVersion: "SEO-GEO-v1";
  generatedAt: string;
  businessId: string;
  evidenceHash: string;
  compilerRunId: string;
  nextBestActionId: string;
  freshness: "current";
  objective: string;
  principles: string[];
  priorityLanes: Array<{ priority: "P0" | "P1" | "P2" | "P3"; label: string; purpose: string; gates: string[] }>;
  websiteArchitecture: Array<{
    id: string; priority: "P0" | "P1" | "P2" | "P3"; title: string; pageRole: string; targetIntent: string; destination: string; reason: string; evidenceRefs: string[]; requiredSections: string[]; internalLinks: string[]; structuredData: string[]; cta: string; verification: string[]; authority: "proposal" | "canonical-growth-action"; canonicalGrowthActionId: string;
  }>;
  articlePlan: Array<{
    id: string; priority: "P1" | "P2" | "P3"; title: string; targetIntent: string; destination: string; why: string; evidenceRefs: string[]; proofNeeded: string[]; internalLinks: string[]; cta: string; measurement: string; authority: "proposal";
  }>;
  technicalPlan: Array<{ id: string; priority: "P0" | "P1" | "P2"; change: string; why: string; evidenceRefs: string[]; verification: string[]; authority: "proposal" | "canonical-growth-action"; canonicalGrowthActionId: string }>;
  localGeoPlan: Array<{ id: string; priority: "P0" | "P1" | "P2"; change: string; why: string; evidenceRefs: string[]; verification: string[]; authority: "proposal" | "canonical-growth-action"; canonicalGrowthActionId: string }>;
  authorityPlan: Array<{ id: string; priority: "P1" | "P2" | "P3"; label: string; why: string; researchQuery: string; targetAsset: string; evidenceRefs: string[]; status: string }>;
  measurementPlan: Array<{ id: string; label: string; status: string; why: string; unlocks: string[] }>;
  nextSequence: Array<{ order: number; priority: string; title: string; authority: "canonical-growth-action" | "proposal"; canonicalGrowthActionId: string; reason: string }>;
  missingEvidence: string[];
  boundary: string;
};

export type MobileOperatorTab = "research" | "sources" | "keywords" | "authority" | "plan" | "today" | "evidence" | "ai-drafts" | "approvals" | "business";

export type MobileOperatorAccessItem = {
  key: string;
  label: string;
  status: "connected" | "ready" | "blocked" | "not-configured" | "unknown";
  detail: string;
  href?: string;
};

export type MobileOperatorAIJobCard = {
  commitmentId: string;
  commitmentTitle: string;
  recipeId: InternalAIJobRecipeId;
  recipeLabel: string;
  reason: string;
  canPrepare: boolean;
  blockers: string[];
  lastReceipt: InternalAIJobDraftReceipt | null;
};

export type MobileOperatorSnapshot = {
  schemaVersion: 1;
  workspaceId: string;
  activeBusinessId: string;
  readonly activeBusiness: Business | null;
  businesses: Array<Pick<Business, "id" | "name" | "category" | "city" | "country" | "status">>;
  program: GrowthProgram | null;
  executionPlan: DynamicProgramExecutionPlan | null;
  opportunityBridge: ProgramOpportunityBridge | null;
  programAction: MobileProgramGrowthActionState;
  programVerification: MobileProgramVerificationState | null;
  closedLoopCertification: MobileRealClientClosedLoopCertificationState | null;
  productionActivation: MobileRealClientProductionActivationState | null;
  researchPlan: SingleBusinessResearchPlan | null;
  growthBlueprint: UnifiedGrowthBlueprint | null;
  guidedSetup: GuidedGrowthSetupPlan | null;
  growthControl: UnifiedGrowthControlCenter | null;
  zeroBudgetPlan: ZeroBudgetGrowthPlan | null;
  seoGeoMasterPlan: SeoGeoMasterPlan | null;
  readonly seoGeoMasterReview: SeoGeoMasterReview | null;
  analysisArtifacts: MobileAnalysisArtifactSummary | null;
  activeConstraints: ProgramConstraint[];
  canonicalEvidence: null | {
    evidenceHash: string;
    totalClaimCount: number;
    resolvedFactCount: number;
    conflictedFactCount: number;
    selectedClaimCount: number;
  };
  evidence: Array<{
    claimId: string; field: string; value: string; provider: string; sourceUrl: string; observedAt: string; confidence: number;
    usableForAnalysis: boolean;
    attachment: null | { fileName: string; contentType: string; sizeBytes: number; href: string };
  }>;
  providerConnections: ProviderConnectionSummary[];
  providerMeasurements: ProviderMeasurement[];
  authorityTargets: AuthorityTarget[];
  authorityPlacements: AuthorityPlacement[];
  outreachDrafts: OutreachDraft[];
  aiJobs: MobileOperatorAIJobCard[];
  aiReceipts: InternalAIJobDraftReceipt[];
  approvals: Array<{ id: string; title: string; kind: string; status: string; detail: string }>;
  accessReadiness: MobileOperatorAccessItem[];
  aiRouterReady: boolean;
  lastMobileTab: MobileOperatorTab;
  boundary: string;
};


export type RealClientClosedLoopCertificationGateKey =
  | "real-client"
  | "program"
  | "source-provenance"
  | "evidence-baseline"
  | "economics"
  | "opportunity"
  | "program-action"
  | "approval"
  | "policy-authorization"
  | "execution"
  | "independent-verification"
  | "program-proof"
  | "business-outcome"
  | "next-decision";

export type RealClientClosedLoopCertificationGateState = "passed" | "waiting" | "blocked" | "failed" | "not-applicable";
export type RealClientClosedLoopCertificationStatus =
  | "preparing"
  | "blocked"
  | "awaiting-approval"
  | "awaiting-execution"
  | "awaiting-verification"
  | "awaiting-outcome"
  | "awaiting-next-decision"
  | "loop-closed"
  | "failed";
export type RealClientClosedLoopStrength = "incomplete" | "supported-owner-reported-outcome" | "verified-outcome";

export type RealClientClosedLoopCertificationGate = {
  schemaVersion: 1;
  key: RealClientClosedLoopCertificationGateKey;
  label: string;
  required: boolean;
  state: RealClientClosedLoopCertificationGateState;
  detail: string;
  evidenceIds: string[];
  observedAt: string | null;
};

export type RealClientClosedLoopCertificationInput = {
  workspaceId: string;
  compiledAt: string;
  primaryMetricKeys: GrowthMetricKey[];
  client: {
    businessId: string;
    isDemo: boolean;
    lifecycleMode: string;
    lifecycleRecordId: string;
    lifecycleUpdatedAt: string | null;
  };
  program: null | {
    programId: string;
    title: string;
    status: string;
    requiredCommitmentCount: number;
    authoritativeSourceCount: number;
    unhashedAuthoritativeSourceCount: number;
    sourceIds: string[];
    updatedAt: string;
  };
  evidence: {
    totalClaims: number;
    firstPartyClaims: number;
    latestClaimIds: string[];
    latestObservedAt: string | null;
  };
  economics: {
    ready: boolean;
    profileId: string;
    updatedAt: string | null;
  };
  opportunity: null | {
    compilerRunId: string;
    opportunityId: string;
    actionId: string;
    evidenceClaimIds: string[];
    createdAt: string;
  };
  programAction: null | {
    compilationId: string;
    commitmentId: string;
    opportunityId: string;
    compilerRunId: string;
    actionId: string;
    actionType: string;
    actionContractHash: string;
    approvalRequired: boolean;
    evidenceClaimIds: string[];
    compiledAt: string;
  };
  approval: null | {
    approvalId: string;
    actionId: string;
    actionContractHash: string;
    decision: string;
    updatedAt: string;
  };
  authorization: null | {
    authorizationRunId: string;
    actionId: string;
    actionContractHash: string;
    decision: string;
    updatedAt: string;
  };
  execution: null | {
    workflowId: string;
    executionAttemptId: string;
    actionId: string;
    actionContractHash: string;
    state: string;
    updatedAt: string;
    completedAt: string | null;
  };
  verification: null | {
    verificationReceiptId: string;
    verificationAttemptId: string;
    workflowId: string;
    actionId: string;
    actionContractHash: string;
    status: string;
    observationHash: string;
    evidenceClaimIds: string[];
    checkedAt: string | null;
  };
  programProof: null | {
    programVerificationReceiptId: string;
    compilationId: string;
    commitmentId: string;
    actionId: string;
    actionContractHash: string;
    verificationReceiptId: string;
    evidenceClaimIds: string[];
    verifiedAt: string;
  };
  outcomes: Array<{
    receiptId: string;
    eventType: string;
    occurredAt: string;
    provenance: "owner-reported" | "first-party-measured";
    eligiblePrimaryOutcome: boolean;
  }>;
  nextDecision: null | {
    compilerRunId: string;
    nextBestActionId: string;
    evidenceClaimIds: string[];
    createdAt: string;
  };
};

export type RealClientClosedLoopCertification = {
  schemaVersion: 1;
  engineVersion: "1.0";
  workspaceId: string;
  businessId: string;
  programId: string;
  status: RealClientClosedLoopCertificationStatus;
  strength: RealClientClosedLoopStrength;
  requiredPassed: number;
  requiredTotal: number;
  progressPercent: number;
  nextGateKey: RealClientClosedLoopCertificationGateKey | null;
  nextGateLabel: string | null;
  primaryMetricKeys: GrowthMetricKey[];
  expectedPrimaryOutcomeEventTypes: string[];
  gates: RealClientClosedLoopCertificationGate[];
  trace: {
    businessId: string;
    programId: string;
    compilerRunId: string;
    opportunityId: string;
    compilationId: string;
    actionId: string;
    actionContractHash: string;
    approvalId: string;
    authorizationRunId: string;
    workflowId: string;
    executionAttemptId: string;
    verificationReceiptId: string;
    verificationAttemptId: string;
    verificationObservationHash: string;
    programVerificationReceiptId: string;
    outcomeReceiptIds: string[];
    latestOutcomeOccurredAt: string;
    nextDecisionRunId: string;
    nextDecisionCreatedAt: string;
  };
  traceHash: string;
  compiledAt: string;
  rules: {
    realNonDemoManagedClientRequired: true;
    approvedProgramScopeRequired: true;
    exactProgramBoundGrowthActionRequired: true;
    policyAndApprovalCannotBeBypassed: true;
    durableExecutionRequired: true;
    independentVerificationRequired: true;
    workflowSuccessIsNotProgramCompletion: true;
    primaryBusinessOutcomeRequired: true;
    seoDiagnosticsCannotSubstituteForBusinessOutcome: true;
    nextDecisionMustBeCreatedAfterOutcome: true;
    outcomeObservationDoesNotProveCausality: true;
    certificationCannotExecute: true;
  };
  boundary: string;
};

export type RealClientClosedLoopCertificationCheckpoint = {
  id: string;
  workspaceId: string;
  businessId: string;
  programId: string;
  status: RealClientClosedLoopCertificationStatus;
  strength: RealClientClosedLoopStrength;
  traceHash: string;
  snapshot: RealClientClosedLoopCertification;
  requestedBy: string;
  certifiedAt: string;
  boundary: string;
};

export type MobileRealClientClosedLoopCertificationState = {
  current: RealClientClosedLoopCertification;
  latestCheckpoint: RealClientClosedLoopCertificationCheckpoint | null;
  recentCheckpoints: RealClientClosedLoopCertificationCheckpoint[];
  boundary: string;
};


export type RealClientProductionActivationGateKey =
  | "production-runtime"
  | "real-client"
  | "mobile-business"
  | "program"
  | "source-provenance"
  | "evidence-freshness"
  | "strategy"
  | "program-action"
  | "connector"
  | "policy"
  | "outcome-capture"
  | "phase8-certifier";

export type RealClientProductionActivationGateState = "passed" | "waiting" | "blocked" | "failed";
export type RealClientProductionActivationStatus =
  | "preparing"
  | "blocked"
  | "ready-to-arm"
  | "live"
  | "drifted"
  | "certified"
  | "failed";

export type RealClientProductionActivationGate = {
  schemaVersion: 1;
  key: RealClientProductionActivationGateKey;
  label: string;
  required: boolean;
  state: RealClientProductionActivationGateState;
  detail: string;
  evidenceIds: string[];
  observedAt: string | null;
};

export type RealClientProductionActivationSession = {
  id: string;
  workspaceId: string;
  businessId: string;
  programId: string;
  releaseVersion: string;
  productionCertificationRunId: string;
  activationHash: string;
  snapshot: RealClientProductionActivation;
  armedBy: string;
  armedAt: string;
  boundary: string;
};

export type RealClientProductionActivationInput = {
  workspaceId: string;
  compiledAt: string;
  staleAfterDays?: number;
  primaryMetricKeys: GrowthMetricKey[];
  production: {
    releaseVersion: string;
    passiveStatus: "ready" | "ready-with-warnings" | "blocked" | string;
    blockedChecks: string[];
    warningChecks: string[];
    certificationRunId: string;
    certificationStatus: string;
    certificationCompletedAt: string | null;
  };
  client: {
    businessId: string;
    isDemo: boolean;
    lifecycleMode: string;
    lifecycleRecordId: string;
    lifecycleUpdatedAt: string | null;
  };
  mobile: {
    activeBusinessId: string;
    updatedAt: string | null;
  };
  program: null | {
    programId: string;
    status: string;
    authoritativeSourceCount: number;
    unhashedAuthoritativeSourceCount: number;
    sourceIds: string[];
    updatedAt: string;
  };
  evidence: {
    totalClaims: number;
    latestClaimIds: string[];
    latestObservedAt: string | null;
  };
  strategy: null | {
    compilerRunId: string;
    opportunityId: string;
    actionId: string;
    createdAt: string;
  };
  programAction: null | {
    state: MobileProgramGrowthActionState["state"];
    blocker: string;
    compilationId: string;
    commitmentId: string;
    opportunityId: string;
    compilerRunId: string;
    actionId: string;
    actionContractHash: string;
    executionWindow: ProgramExecutionWindowKey;
    requiredConnector: string;
    compiledAt: string;
  };
  connector: {
    requiredConnector: string;
    providerId: string;
    connectionId: string;
    status: string;
    ready: boolean;
    detail: string;
    updatedAt: string | null;
  };
  policy: {
    exists: boolean;
    policyId: string;
    autonomyLevel: number;
    updatedAt: string | null;
  };
  closedLoop: {
    status: RealClientClosedLoopCertificationStatus;
    traceHash: string;
    compiledAt: string;
  };
  latestSession: RealClientProductionActivationSession | null;
};

export type RealClientProductionActivation = {
  schemaVersion: 1;
  engineVersion: "1.0";
  workspaceId: string;
  businessId: string;
  programId: string;
  releaseVersion: string;
  status: RealClientProductionActivationStatus;
  preflightStatus: Exclude<RealClientProductionActivationStatus, "live" | "certified" | "drifted">;
  activationHash: string;
  requiredPassed: number;
  requiredTotal: number;
  progressPercent: number;
  nextGateKey: RealClientProductionActivationGateKey | null;
  nextGateLabel: string | null;
  primaryMetricKeys: GrowthMetricKey[];
  primaryOutcomeEventTypes: string[];
  gates: RealClientProductionActivationGate[];
  latestSession: RealClientProductionActivationSession | null;
  closedLoopStatus: RealClientClosedLoopCertificationStatus;
  compiledAt: string;
  staleAfterDays: number;
  rules: {
    productionCertificationRequired: true;
    realManagedClientRequired: true;
    phoneBusinessMustMatch: true;
    approvedHashedProgramRequired: true;
    freshCanonicalEvidenceRequired: true;
    freshStrategyRequired: true;
    exactPhase6CompilationRequired: true;
    exactConnectorReadinessRequired: true;
    policyRequiredButNotGrantedByActivation: true;
    primaryBusinessOutcomePathRequired: true;
    seoDiagnosticsCannotCloseActivation: true;
    activationCannotApproveOrExecute: true;
    activationDriftRequiresRearm: true;
  };
  boundary: string;
};

export type MobileRealClientProductionActivationState = {
  current: RealClientProductionActivation;
  latestSession: RealClientProductionActivationSession | null;
  recentSessions: RealClientProductionActivationSession[];
  boundary: string;
};

export type ProductAction =
  | "run-scan"
  | "generate-strategy"
  | "approve-strategy"
  | "generate-site"
  | "approve-deploy"
  | "generate-content"
  | "generate-authority"
  | "refresh-progress"
  | "complete-task";
