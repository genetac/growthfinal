import type {
  Business,
  CampaignWorkstream,
  GrowthMetricDefinition,
  GrowthMetricKey,
  GrowthProgramBundle,
  NinetyDayCampaign,
  ProgramCommitment,
  ProgramMetricStrategy,
} from "./types";

export const GROWTH_METRIC_CATALOG: ReadonlyArray<GrowthMetricDefinition> = [
  { key: "qualified_leads", label: "Qualified leads", role: "business-outcome", unit: "count", direction: "increase", evidenceRequirement: "first-party-measured", note: "Count only leads that satisfy the business qualification rule." },
  { key: "bookings", label: "Bookings / reservations", role: "business-outcome", unit: "count", direction: "increase", evidenceRequirement: "first-party-measured", note: "Use confirmed booking or reservation events, not clicks on a booking button." },
  { key: "calls", label: "Qualified calls", role: "conversion", unit: "count", direction: "increase", evidenceRequirement: "first-party-measured", note: "Prefer connected or qualified calls when call-tracking evidence exists." },
  { key: "form_submits", label: "Completed enquiries", role: "conversion", unit: "count", direction: "increase", evidenceRequirement: "first-party-measured", note: "Count successful form submissions, not form starts." },
  { key: "sales", label: "Sales", role: "business-outcome", unit: "count", direction: "increase", evidenceRequirement: "first-party-measured", note: "Use CRM, commerce, POS or operator-confirmed sale evidence." },
  { key: "revenue", label: "Observed revenue", role: "business-outcome", unit: "currency", direction: "increase", evidenceRequirement: "first-party-measured", note: "Observed revenue only; never synthesize revenue from traffic or rankings." },
  { key: "gross_profit", label: "Observed gross profit", role: "business-outcome", unit: "currency", direction: "increase", evidenceRequirement: "first-party-measured", note: "Preferred economic outcome when the business can provide reliable margin data." },
  { key: "organic_clicks", label: "Organic search clicks", role: "demand", unit: "count", direction: "increase", evidenceRequirement: "provider-measured", note: "Search Console clicks are a leading signal, not the final business outcome." },
  { key: "search_impressions", label: "Search impressions", role: "organic-visibility", unit: "count", direction: "contextual", evidenceRequirement: "provider-measured", note: "Use to diagnose search demand and coverage; more impressions are not automatically better." },
  { key: "search_ctr", label: "Search CTR", role: "organic-visibility", unit: "percent", direction: "contextual", evidenceRequirement: "provider-measured", note: "Interpret by query intent, position, brand mix and SERP features." },
  { key: "average_position", label: "Average search position", role: "organic-visibility", unit: "position", direction: "contextual", evidenceRequirement: "provider-measured", note: "Diagnostic only. Never make a specific ranking position the business objective." },
  { key: "indexed_pages", label: "Indexed priority pages", role: "technical", unit: "count", direction: "contextual", evidenceRequirement: "provider-measured", note: "Measure indexation of useful intended pages rather than maximizing page count." },
  { key: "gbp_calls", label: "Google Business Profile calls", role: "local", unit: "count", direction: "increase", evidenceRequirement: "provider-measured", note: "Use as a local conversion signal when Google exposes the metric." },
  { key: "gbp_website_clicks", label: "Google Business Profile website clicks", role: "local", unit: "count", direction: "increase", evidenceRequirement: "provider-measured", note: "Leading local demand signal; connect it to downstream website outcomes where possible." },
  { key: "gbp_direction_requests", label: "Google Business Profile direction requests", role: "local", unit: "count", direction: "increase", evidenceRequirement: "provider-measured", note: "Useful for location-dependent businesses; contextual for service-area businesses." },
  { key: "local_pack_visibility", label: "Local pack visibility", role: "local", unit: "score", direction: "increase", evidenceRequirement: "provider-measured", note: "Use provider-backed geo-grid or equivalent measurements only." },
  { key: "lcp_ms", label: "Largest Contentful Paint", role: "technical", unit: "milliseconds", direction: "decrease", evidenceRequirement: "provider-measured", note: "Technical experience metric; optimize when it is actually poor or conversion-relevant." },
  { key: "inp_ms", label: "Interaction to Next Paint", role: "technical", unit: "milliseconds", direction: "decrease", evidenceRequirement: "provider-measured", note: "Technical experience metric; prioritize observed problems rather than chasing a score." },
  { key: "cls", label: "Cumulative Layout Shift", role: "technical", unit: "score", direction: "decrease", evidenceRequirement: "provider-measured", note: "Technical stability metric; treat as a diagnostic constraint." },
  { key: "verified_thematic_backlinks", label: "Verified thematic backlinks", role: "authority", unit: "count", direction: "increase", evidenceRequirement: "observed", note: "Count only live, independently observed, relevant links." },
  { key: "qualified_referring_domains", label: "Qualified referring domains", role: "authority", unit: "count", direction: "increase", evidenceRequirement: "provider-measured", note: "Quality and topical fit matter more than raw backlink totals." },
  { key: "citation_consistency", label: "Local citation consistency", role: "authority", unit: "percent", direction: "increase", evidenceRequirement: "observed", note: "Measure consistency of business identity across relevant sources." },
  { key: "branded_mentions", label: "Relevant branded mentions", role: "authority", unit: "count", direction: "increase", evidenceRequirement: "provider-measured", note: "Track meaningful, source-backed brand mentions rather than bulk directory submissions." },
  { key: "ai_answer_mention_rate", label: "AI answer mention rate", role: "ai-visibility", unit: "percent", direction: "increase", evidenceRequirement: "provider-measured", note: "Measure against a stable, evidence-backed prompt set for the real market and intent." },
  { key: "ai_citation_rate", label: "AI citation / source rate", role: "ai-visibility", unit: "percent", direction: "increase", evidenceRequirement: "provider-measured", note: "Measure whether answer systems cite or source the business on relevant prompts." },
] as const;

const unique = <T>(values: T[]) => [...new Set(values)];

/**
 * Builds the measurement hierarchy from the company's desired business result.
 * SEO/GEO metrics remain evidence and diagnostics; they are never substituted for
 * leads, bookings, sales, revenue or gross profit when those outcomes are measurable.
 */
export function buildOutcomeFirstMetricStrategy(
  business: Pick<Business, "primaryGoal" | "category">,
): ProgramMetricStrategy {
  const goal = `${business.primaryGoal} ${business.category}`.toLowerCase();
  const primary: GrowthMetricKey[] = [];

  if (/gross profit|margin|profit/.test(goal)) primary.push("gross_profit");
  if (/revenue|sales|orders|ecommerce|commerce/.test(goal)) {
    primary.push("revenue", "sales");
  }
  if (/book|booking|reservation|appointment|restaurant|hotel|clinic|salon/.test(goal)) {
    primary.push("bookings");
  }
  if (/lead|enquir|inquir|prospect|client|customer/.test(goal)) {
    primary.push("qualified_leads");
  }
  if (/call|phone/.test(goal)) primary.push("calls");
  if (!primary.length) primary.push("qualified_leads");

  const secondary: GrowthMetricKey[] = [
    "form_submits",
    "calls",
    "organic_clicks",
    "gbp_calls",
    "gbp_website_clicks",
    "gbp_direction_requests",
  ];

  const diagnostics: GrowthMetricKey[] = [
    "search_impressions",
    "search_ctr",
    "average_position",
    "indexed_pages",
    "local_pack_visibility",
    "lcp_ms",
    "inp_ms",
    "cls",
    "verified_thematic_backlinks",
    "qualified_referring_domains",
    "citation_consistency",
    "branded_mentions",
    "ai_answer_mention_rate",
    "ai_citation_rate",
  ];

  return {
    schemaVersion: 1,
    optimizationObjective: "business-outcomes",
    primaryMetricKeys: unique(primary),
    secondaryMetricKeys: unique(secondary.filter((key) => !primary.includes(key))),
    diagnosticMetricKeys: diagnostics,
    seoMetricsAreOutcomeSignals: true,
    rankingsAreDiagnosticNotGoal: true,
    requireObservedEvidence: true,
    prohibitSyntheticPerformanceEstimates: true,
    adaptiveMeasurementWindows: true,
    rationale:
      "Optimize for the company's measured business outcomes first. Search, local, authority, technical and AI-visibility metrics diagnose constraints and explain opportunity; they do not replace real enquiries, bookings, sales, revenue or gross profit.",
  };
}

function inferWorkstream(text: string): CampaignWorkstream {
  const value = text.toLowerCase();
  if (/analytics|search console|measure|metric|report|baseline|checkpoint/.test(value)) return "measurement";
  if (/business profile|google maps|local|review|citation/.test(value)) return "local";
  if (/backlink|authority|partner|directory|outreach|publisher/.test(value)) return "authority";
  if (/article|content|faq|guide|post/.test(value)) return "content";
  if (/schema|robots|sitemap|pagespeed|crawl|index|technical/.test(value)) return "technical";
  if (/page|website|landing|conversion|contact|booking/.test(value)) return "website";
  return "foundation";
}

export function defaultProgramSuccessMetrics(workstream: CampaignWorkstream): GrowthMetricKey[] {
  switch (workstream) {
    case "measurement":
      return ["qualified_leads", "bookings", "organic_clicks"];
    case "local":
      return ["gbp_calls", "gbp_website_clicks", "gbp_direction_requests", "local_pack_visibility"];
    case "authority":
      return ["verified_thematic_backlinks", "qualified_referring_domains", "branded_mentions"];
    case "technical":
      return ["indexed_pages", "lcp_ms", "inp_ms", "cls"];
    case "content":
    case "website":
      return ["organic_clicks", "form_submits", "qualified_leads"];
    default:
      return ["qualified_leads"];
  }
}

function isoAtDay(start: string, day: number): string {
  const base = new Date(start).getTime();
  return new Date(base + Math.max(0, day - 1) * 86_400_000).toISOString();
}

function phaseEndDay(days: string): number | null {
  const matches = days.match(/(\d+)\D+(\d+)/);
  if (!matches) return null;
  return Number(matches[2]);
}

export function adaptNinetyDayCampaignToGrowthProgram(input: {
  campaignId: string;
  business: Business;
  plan: NinetyDayCampaign;
  createId: () => string;
  createdAt?: string;
  sourceRef?: string;
}): GrowthProgramBundle {
  const createdAt = input.createdAt || new Date().toISOString();
  const programId = input.createId();
  const sourceId = input.createId();
  const metricStrategy = buildOutcomeFirstMetricStrategy(input.business);

  const source = {
    id: sourceId,
    programId,
    businessId: input.business.id,
    sourceType: "legacy-campaign" as const,
    authority: "planning" as const,
    title: input.plan.title,
    sourceRef: input.sourceRef || `campaign:${input.campaignId}`,
    sourceHash: "",
    version: "legacy-90-day-v1",
    immutable: false,
    metadataJson: JSON.stringify({
      campaignId: input.campaignId,
      evidenceBoundary: input.plan.evidenceBoundary,
      conversionPath: input.plan.conversionPath,
      legacyWindow: input.plan.window || null,
    }),
    createdAt,
  };

  const commitments: ProgramCommitment[] = [];
  const addCommitment = (values: Omit<ProgramCommitment, "id" | "programId" | "businessId" | "sourceId" | "createdAt" | "updatedAt">) => {
    const commitment: ProgramCommitment = {
      id: input.createId(),
      programId,
      businessId: input.business.id,
      sourceId,
      createdAt,
      updatedAt: createdAt,
      ...values,
    };
    commitments.push(commitment);
    return commitment;
  };

  input.plan.pageBlueprint.forEach((page, index) => {
    const workstream = inferWorkstream(`${page.pageType} ${page.jobToBeDone}`);
    addCommitment({
      kind: "recommended",
      workstream,
      title: `Prepare page: ${page.title}`,
      description: page.jobToBeDone,
      deliverableType: "page-blueprint",
      required: false,
      minimumQuantity: 1,
      unit: "page",
      priority: index < 2 ? "P0" : "P1",
      state: "planned",
      earliestStartAt: null,
      targetStartAt: null,
      targetEndAt: page.plannedWeek ? isoAtDay(createdAt, (page.plannedWeek - 1) * 7 + 7) : null,
      deadlineAt: null,
      dependencyIdsJson: "[]",
      accessRequirementsJson: "[]",
      evidenceRequirementsJson: JSON.stringify(page.proofNeeded),
      successMetricKeysJson: JSON.stringify(defaultProgramSuccessMetrics(workstream)),
      executionPolicy: "planning-only-until-canonical-growth-action",
      verificationPolicy: "human-review-and-live-observation-before-complete",
    });
  });

  input.plan.articles.forEach((article) => {
    addCommitment({
      kind: "recommended",
      workstream: "content",
      title: `Create content: ${article.title}`,
      description: `${article.intent} · hypothesis query: ${article.targetQuery}`,
      deliverableType: "content-unit",
      required: false,
      minimumQuantity: 1,
      unit: "content-unit",
      priority: article.week <= 4 ? "P1" : "P2",
      state: "planned",
      earliestStartAt: null,
      targetStartAt: null,
      targetEndAt: isoAtDay(createdAt, article.week * 7),
      deadlineAt: null,
      dependencyIdsJson: "[]",
      accessRequirementsJson: "[]",
      evidenceRequirementsJson: JSON.stringify(article.externalEvidenceNeeded),
      successMetricKeysJson: JSON.stringify(defaultProgramSuccessMetrics("content")),
      executionPolicy: "draft-only-until-approved-and-compiled-to-growth-action",
      verificationPolicy: "verify-live-url-content-claims-and-measure-outcomes",
    });
  });

  input.plan.localPosts.forEach((post) => {
    addCommitment({
      kind: "recommended",
      workstream: "local",
      title: `Prepare local profile post: ${post.topic}`,
      description: post.callToAction,
      deliverableType: "local-profile-draft",
      required: false,
      minimumQuantity: 1,
      unit: "draft",
      priority: post.week <= 4 ? "P1" : "P2",
      state: "planned",
      earliestStartAt: null,
      targetStartAt: null,
      targetEndAt: isoAtDay(createdAt, post.week * 7),
      deadlineAt: null,
      dependencyIdsJson: "[]",
      accessRequirementsJson: JSON.stringify(["Google Business Profile write access before publishing"]),
      evidenceRequirementsJson: JSON.stringify([post.evidenceNeeded]),
      successMetricKeysJson: JSON.stringify(defaultProgramSuccessMetrics("local")),
      executionPolicy: "draft-only-until-approved-and-compiled-to-growth-action",
      verificationPolicy: "verify-published-profile-content-and-provider-measurements",
    });
  });

  input.plan.authorityDiscovery.forEach((opportunity) => {
    addCommitment({
      kind: "recommended",
      workstream: "authority",
      title: `Qualify authority opportunity: ${opportunity.opportunityType}`,
      description: opportunity.pitchAngle,
      deliverableType: "authority-opportunity",
      required: false,
      minimumQuantity: 1,
      unit: "qualified-opportunity",
      priority: "P2",
      state: "planned",
      earliestStartAt: null,
      targetStartAt: null,
      targetEndAt: opportunity.plannedWeek ? isoAtDay(createdAt, opportunity.plannedWeek * 7) : null,
      deadlineAt: null,
      dependencyIdsJson: "[]",
      accessRequirementsJson: "[]",
      evidenceRequirementsJson: JSON.stringify(opportunity.qualificationChecklist),
      successMetricKeysJson: JSON.stringify(defaultProgramSuccessMetrics("authority")),
      executionPolicy: "research-only-no-outreach-without-approval",
      verificationPolicy: "independently-observe-placement-before-counting-link",
    });
  });

  const milestones = input.plan.phases.map((phase) => {
    const targetDay = phaseEndDay(phase.days);
    const related = commitments.filter((commitment) => {
      const target = commitment.targetEndAt ? new Date(commitment.targetEndAt).getTime() : Infinity;
      return !targetDay || target <= new Date(isoAtDay(createdAt, targetDay)).getTime();
    });
    return {
      id: input.createId(),
      programId,
      businessId: input.business.id,
      sourceId,
      title: phase.days,
      objective: phase.objective,
      commitmentIdsJson: JSON.stringify(related.map((commitment) => commitment.id)),
      exitCriteriaJson: JSON.stringify(phase.exitCriteria),
      verificationJson: JSON.stringify({ method: "evidence-and-outcome-review", noRankingGuarantee: true }),
      state: "planned" as const,
      targetAt: targetDay ? isoAtDay(createdAt, targetDay) : null,
      verifiedAt: null,
      createdAt,
      updatedAt: createdAt,
    };
  });

  const program = {
    id: programId,
    workspaceId: input.business.workspaceId,
    businessId: input.business.id,
    title: input.plan.title.replace(/90-day/gi, "adaptive"),
    version: 1,
    status: "draft" as const,
    planningMode: "adaptive" as const,
    primaryObjective: input.plan.primaryOutcome || input.business.primaryGoal,
    optimizationProfileJson: JSON.stringify(metricStrategy),
    sourceIdsJson: JSON.stringify([sourceId]),
    commitmentIdsJson: JSON.stringify(commitments.map((commitment) => commitment.id)),
    constraintIdsJson: "[]",
    milestoneIdsJson: JSON.stringify(milestones.map((milestone) => milestone.id)),
    legacyCampaignId: input.campaignId,
    startsAt: createdAt,
    targetEndAt: null,
    createdAt,
    updatedAt: createdAt,
  };

  return {
    program,
    sources: [source],
    commitments,
    constraints: [],
    milestones,
    metricStrategy,
  };
}
