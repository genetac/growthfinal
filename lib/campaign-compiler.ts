import type {
  Business,
  CampaignHorizonDays,
  CampaignExecutionMode,
  CampaignTaskState,
  CampaignWorkstream,
  Finding,
  NinetyDayCampaign,
  Scan,
} from "./types";

type CampaignTaskDraft = {
  id: string;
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
};

const scheduled = (week: number, offset = 0) =>
  new Date(
    Date.now() + Math.max(0, (week - 1) * 7 + offset) * 86_400_000,
  ).toISOString();

const evidenceJson = (
  scan: Scan,
  findings: Finding[],
  workstream: CampaignWorkstream,
) =>
  JSON.stringify({
    scanId: scan.id,
    source: scan.source,
    capturedAt: scan.createdAt,
    evidenceState: scan.evidenceState,
    findings: findings
      .filter((finding) => {
        const pillar = finding.pillar.toLowerCase();
        if (workstream === "technical" || workstream === "website") {
          return (
            pillar.includes("website") ||
            pillar.includes("mobile") ||
            pillar.includes("technical")
          );
        }
        if (workstream === "local") {
          return (
            pillar.includes("local") ||
            pillar.includes("google business") ||
            pillar.includes("map")
          );
        }
        if (workstream === "authority") return pillar.includes("authority");
        return true;
      })
      .slice(0, 6)
      .map((finding) => ({
        id: finding.id,
        title: finding.title,
        state: finding.evidenceState,
        source: finding.source,
      })),
  });

const blocked = (baselineId: string) => ({
  state: "blocked" as const,
  blockingReason: "Approve the evidence baseline first.",
  dependencyIdsJson: JSON.stringify([baselineId]),
});

const searchUrl = (query: string) =>
  `https://www.google.com/search?q=${encodeURIComponent(query)}`;

export function buildDeterministicCampaign(
  business: Business,
): NinetyDayCampaign {
  const service = business.category || "local service";
  const market = business.city || "target market";
  const query = `${service} ${market}`.toLowerCase();
  const articleTemplates = [
    ["Decision guide", `How to choose a ${service} in ${market}`],
    ["Service guide", `${service} in ${market}: process, timing and next steps`],
    ["FAQ", `${service} questions customers ask before contacting a provider`],
    ["Local guide", `What to know before booking ${service} in ${market}`],
    ["Comparison", `${service} options: how to compare quality and fit`],
    ["Proof guide", `What evidence should a trustworthy ${service} provide?`],
    ["Cost guide", `${service} pricing factors explained without guesswork`],
    ["Preparation", `How to prepare for your first ${service} appointment`],
    ["Mistakes", `Common ${service} mistakes and how to avoid them`],
    ["Aftercare", `What happens after a ${service} project is completed?`],
    ["Local FAQ", `${market} ${service}: service-area and availability answers`],
    ["Checklist", `A practical ${service} decision checklist for ${market}`],
  ] as const;
  const authorityTypes = [
    "Local business association",
    "Relevant professional directory",
    "Supplier or partner resource",
    "Local editorial contribution",
    "Community sponsorship",
    "Expert quotation request",
    "Industry resource page",
    "Customer education collaboration",
  ];
  const pageBlueprint: NinetyDayCampaign["pageBlueprint"] = [
    {
      key: "primary-service",
      pageType: "Money page",
      title: `${service} in ${market}`,
      targetQuery: query,
      searchIntent: "Transaction",
      jobToBeDone:
        "Help a local prospect understand the offer, proof, process and next step without searching elsewhere.",
      proofNeeded: [
        "Approved service scope",
        "Real process or delivery facts",
        "Verified local contact and service area",
      ],
      schemaTypes: ["LocalBusiness", "Service", "BreadcrumbList"],
      internalLinks: ["location-proof", "decision-guide", "contact"],
      conversionAction: "Start an enquiry or booking",
      status: "planned",
    },
    {
      key: "location-proof",
      pageType: "Local proof page",
      title: `${market} service area and proof`,
      targetQuery: `${market} ${service}`.toLowerCase(),
      searchIntent: "Local discovery",
      jobToBeDone:
        "Confirm that the business is relevant, reachable and credible in the target market.",
      proofNeeded: [
        "Approved address or service area",
        "Original local images",
        "Only first-party or source-linked proof",
      ],
      schemaTypes: ["LocalBusiness", "Place", "BreadcrumbList"],
      internalLinks: ["primary-service", "proof-hub", "contact"],
      conversionAction: "Check availability in the service area",
      status: "planned",
    },
    {
      key: "decision-guide",
      pageType: "Decision guide",
      title: `How to choose a ${service} in ${market}`,
      targetQuery: `how to choose ${service}`.toLowerCase(),
      searchIntent: "Commercial investigation",
      jobToBeDone:
        "Teach objective selection criteria and give both search engines and AI answer systems a concise, attributable answer.",
      proofNeeded: [
        "Source-backed decision criteria",
        "Transparent limitations",
        "Reviewer name or editorial owner",
      ],
      schemaTypes: ["Article", "WebPage", "BreadcrumbList"],
      internalLinks: ["primary-service", "faq-hub", "proof-hub"],
      conversionAction: "Compare the criteria with the approved offer",
      status: "planned",
    },
    {
      key: "faq-hub",
      pageType: "Answer hub",
      title: `${service} questions answered`,
      targetQuery: `${service} questions`.toLowerCase(),
      searchIntent: "Informational",
      jobToBeDone:
        "Resolve the recurring questions that appear before an enquiry and supply short extractable answers for AI search.",
      proofNeeded: [
        "Real customer questions",
        "Approved pricing-factor language",
        "Current process and availability facts",
      ],
      schemaTypes: ["WebPage", "BreadcrumbList"],
      internalLinks: ["primary-service", "decision-guide", "contact"],
      conversionAction: "Ask the next unanswered question",
      status: "planned",
    },
    {
      key: "proof-hub",
      pageType: "Trust page",
      title: `Why choose ${business.name}`,
      targetQuery: `${business.name} reviews and credentials`.toLowerCase(),
      searchIntent: "Brand validation",
      jobToBeDone:
        "Centralize the people, credentials, policies, methods and source-linked evidence behind the brand.",
      proofNeeded: [
        "Verified team and credential facts",
        "Review source links where permission allows",
        "Real policies, guarantees and limitations",
      ],
      schemaTypes: ["AboutPage", "Organization", "Person"],
      internalLinks: ["primary-service", "location-proof", "contact"],
      conversionAction: "Move from trust validation to enquiry",
      status: "planned",
    },
    {
      key: "contact",
      pageType: "Conversion page",
      title: `Contact ${business.name}`,
      targetQuery: `${business.name} contact`.toLowerCase(),
      searchIntent: "Navigation",
      jobToBeDone:
        "Make the final action fast, accessible and measurable without dark patterns.",
      proofNeeded: [
        "Verified phone, website and address",
        "Consent-safe form wording",
        "Expected response-time claim only if approved",
      ],
      schemaTypes: ["ContactPage", "LocalBusiness"],
      internalLinks: ["primary-service", "location-proof", "faq-hub"],
      conversionAction: "Submit an enquiry, call or book",
      status: "planned",
    },
  ];
  const aiPromptPortfolio: NinetyDayCampaign["aiPromptPortfolio"] = [
    [
      `What is the best way to choose a ${service} in ${market}?`,
      "Decision",
      "A neutral selection framework with locally relevant proof.",
      "decision-guide",
    ],
    [
      `Which ${service} serves ${market} and how can I verify it?`,
      "Local discovery",
      "A verifiable entity answer with service-area evidence.",
      "location-proof",
    ],
    [
      `What should I expect when booking ${service}?`,
      "Process",
      "A clear step-by-step process with no invented timing or price.",
      "primary-service",
    ],
    [
      `What questions should I ask a ${service} before buying?`,
      "Comparison",
      "A concise question checklist and transparent decision criteria.",
      "decision-guide",
    ],
    [
      `How much does ${service} cost in ${market}?`,
      "Cost research",
      "Verified price or honest cost factors, never modelled pricing.",
      "faq-hub",
    ],
    [
      `Is ${business.name} a credible ${service}?`,
      "Brand validation",
      "Source-linked credentials, people, policies and limitations.",
      "proof-hub",
    ],
    [
      `What are common mistakes when choosing ${service}?`,
      "Risk reduction",
      "Useful mistakes and prevention advice grounded in approved expertise.",
      "faq-hub",
    ],
    [
      `How do I contact or book ${business.name}?`,
      "Navigation",
      "Current contact options and a direct conversion path.",
      "contact",
    ],
  ].map(([prompt, intent, targetAnswer, targetPage]) => ({
    prompt,
    intent,
    targetAnswer,
    targetPage,
    evidenceNeeded:
      "Verify the answer against first-party facts and cite external claims before publishing.",
    status: "hypothesis" as const,
  }));
  const authoritySearches = [
    `${market} business association ${service}`,
    `${service} professional directory submit business`,
    `${service} supplier partner resource page`,
    `${market} local newspaper submit expert story`,
    `${market} community sponsorship opportunities`,
    `${service} expert quote journalist request`,
    `${service} useful resources recommended guide`,
    `${market} customer education partnership ${service}`,
  ];

  return {
    title: `${business.name} 90-day local growth system`,
    summary:
      "A rules-compiled campaign that turns captured evidence into approval-gated website, content, local profile and authority work. OpenAI can enrich the language after it is connected.",
    evidenceBoundary:
      "This local fallback uses business identity and captured scan evidence only. Keyword ideas are hypotheses until a live SERP provider verifies them; rankings, traffic and backlinks remain unavailable unless measured.",
    primaryOutcome: business.primaryGoal,
    audience: `People in ${market} actively comparing ${service} options`,
    offer: `${service} with clear local proof and a direct enquiry path`,
    conversionPath:
      "Local discovery → useful service or answer page → verified proof → enquiry",
    keywordClusters: [
      {
        cluster: "Primary service intent",
        intent: "Transaction",
        primaryQuery: query,
        supportingQueries: [
          `${service} near me`,
          `best fit ${service} ${market}`,
          `book ${service} ${market}`,
        ],
        destination: "Primary service page",
      },
      {
        cluster: "Decision support",
        intent: "Commercial investigation",
        primaryQuery: `how to choose ${service}`,
        supportingQueries: [
          `${service} cost factors`,
          `${service} quality checklist`,
          `${service} questions to ask`,
        ],
        destination: "Decision guide",
      },
      {
        cluster: "Local proof",
        intent: "Local discovery",
        primaryQuery: `${market} ${service}`,
        supportingQueries: [
          `${service} reviews ${market}`,
          `${service} service area ${market}`,
          `${service} availability ${market}`,
        ],
        destination: "Location and proof page",
      },
    ],
    pageBlueprint,
    aiPromptPortfolio,
    phases: [
      {
        days: "Days 1–30",
        objective: "Verify the entity, repair technical blockers and approve positioning.",
        actions: [
          "Approve the captured business facts and measurement baseline.",
          "Resolve the highest-impact measured website issue.",
          "Map one service and one location page to the primary intent.",
          "Connect Search Console and analytics before claiming improvement.",
        ],
        exitCriteria: [
          "Business facts are approved.",
          "Measurement access is connected or explicitly blocked.",
          "Priority page architecture is approved.",
        ],
      },
      {
        days: "Days 31–60",
        objective: "Build the local topic cluster and conversion path.",
        actions: [
          "Create and approve service, location and decision-support briefs.",
          "Publish only approved pages with useful internal links.",
          "Prepare weekly Google Business Profile drafts.",
          "Begin legitimate authority prospect qualification.",
        ],
        exitCriteria: [
          "Core page cluster is live or awaiting owner deployment.",
          "Four content drafts are approved.",
          "Authority prospects have been manually qualified.",
        ],
      },
      {
        days: "Days 61–90",
        objective: "Compound useful content, authority and measured learning.",
        actions: [
          "Continue the evidence-led publishing cadence.",
          "Send only approved, relevant outreach.",
          "Verify live links and published assets.",
          "Compare a fresh provider-backed scan with the baseline.",
        ],
        exitCriteria: [
          "Twelve article briefs have decisions.",
          "Live assets have verification evidence.",
          "A new measured checkpoint exists.",
        ],
      },
    ],
    articles: articleTemplates.map(([articleType, title], index) => ({
      key: `week-${index + 1}-${articleType.toLowerCase().replaceAll(" ", "-")}`,
      week: index + 1,
      title,
      targetQuery:
        index === 0 ? query : `${service} ${articleType.toLowerCase()}`,
      intent: index < 4 ? "Commercial investigation" : "Informational",
      articleType,
      outline: [
        "Answer the search intent directly",
        "Explain the decision criteria",
        `Add verified ${business.name} proof`,
        `Connect the answer to ${market}`,
        "End with one clear next step",
      ],
      internalLinks: [
        "Primary service page",
        "Location and proof page",
        "Contact or booking page",
      ],
      externalEvidenceNeeded: [
        "Current business facts",
        "Any regulated or time-sensitive claim",
      ],
      imagePrompt: `Editorial image for ${title}; authentic ${market} context, no logos, no unverified claims`,
      imageAlt: `${title} editorial illustration`,
      backlinkAngle:
        "Offer a genuinely useful decision resource to relevant local or specialist publishers.",
      status: "draft",
    })),
    localPosts: Array.from({ length: 12 }, (_, index) => ({
      week: index + 1,
      topic:
        index % 3 === 0
          ? `${service} question of the week`
          : index % 3 === 1
            ? `${market} service-area proof`
            : "Helpful process or preparation tip",
      callToAction: "Read the related approved page or contact the business.",
      evidenceNeeded:
        "Verify the offer, location, availability, image and every business-specific claim.",
    })),
    authorityQueue: authorityTypes.map((opportunityType) => ({
      opportunityType,
      prospectCriteria: `${market} or ${service}-relevant, editorially legitimate, real audience, no paid-link requirement`,
      qualificationSteps: [
        "Verify topical and geographic relevance",
        "Confirm the site and contact are real",
        "Review outbound link and sponsorship policy",
        "Require human approval before contact",
      ],
      pitchAngle:
        "Contribute verified expertise or a genuinely useful local decision resource.",
      targetAsset: "Most relevant approved service or decision-support page",
      risk: "low",
      status: "research",
    })),
    authorityDiscovery: authorityTypes.map((opportunityType, index) => {
      const query = authoritySearches[index];
      return {
        opportunityType,
        searchQuery: query,
        searchUrl: searchUrl(query),
        targetAsset:
          index % 2 === 0 ? "location-proof" : "decision-guide",
        pitchAngle:
          index % 2 === 0
            ? `Offer verified ${market} expertise or a useful local resource.`
            : `Offer a source-backed ${service} decision contribution.`,
        qualificationChecklist: [
          "Open the live search and choose a real relevant publisher",
          "Check editorial quality, audience and recent activity",
          "Reject paid-link demands, link farms and irrelevant placements",
          "Record the real contact and require approval before outreach",
        ],
        status: "live-search" as const,
      };
    }),
    publishingSystem: {
      weeklyCadence:
        "One core page improvement, one useful article and one local profile draft per week after the foundation gate.",
      channels: [
        "Owned website",
        "Google Business Profile draft queue",
        "Relevant social or newsletter reuse",
        "Approved third-party editorial contribution",
      ],
      qualityGate: [
        "Intent answered in the first paragraph",
        "Every business claim is approved",
        "External facts have current source links",
        "Page adds original experience, proof or utility",
        "Internal links connect the page to one conversion path",
        "Schema describes visible content only",
      ],
      distributionSteps: [
        "Publish or hand off the approved owned asset",
        "Request indexing and verify the live canonical URL",
        "Reuse one truthful insight for the local profile and owned channels",
        "Match the asset to qualified authority searches",
        "Measure impressions, clicks, conversions and citations at the next checkpoint",
      ],
      humanApprovalRequired: true,
    },
    automation: {
      publishingCadence:
        "Prepare one article and one local profile post each week; publish only after approval.",
      newsTriggers: [
        "Material service change",
        "Verified local event",
        "New first-party evidence",
        "Meaningful Search Console query change",
      ],
      approvalGates: [
        "Business claims",
        "Article and image",
        "Website deployment",
        "Profile publishing",
        "Every outreach message",
      ],
      measurementCadence:
        "Capture Search Console, analytics and provider-backed scan evidence every 28 days.",
      stopConditions: [
        "Evidence cannot be verified",
        "Connector ownership is missing",
        "A platform requires a CAPTCHA or manual verification",
        "The tactic requires payment, fake reviews or manipulative links",
      ],
    },
  };
}

export function sliceCampaignWindow(
  plan: NinetyDayCampaign,
  input: { startDay?: number; horizonDays?: CampaignHorizonDays },
): NinetyDayCampaign {
  const allowed = new Set<CampaignHorizonDays>([1, 7, 30, 60, 90]);
  const requested = allowed.has(input.horizonDays || 90)
    ? (input.horizonDays || 90)
    : 90;
  const startDay = Math.max(1, Math.min(90, Math.round(input.startDay || 1)));
  const endDay = Math.min(90, startDay + requested - 1);
  const startWeek = Math.max(1, Math.ceil(startDay / 7));
  const endWeek = Math.max(startWeek, Math.ceil(endDay / 7));
  const inWeek = (week: number) => week >= startWeek && week <= endWeek;
  const phaseRanges = [
    { start: 1, end: 30, index: 0 },
    { start: 31, end: 60, index: 1 },
    { start: 61, end: 90, index: 2 },
  ];
  const phases = phaseRanges
    .filter((range) => range.end >= startDay && range.start <= endDay)
    .map((range) => {
      const source = plan.phases[range.index];
      return {
        ...source,
        days: `Days ${Math.max(startDay, range.start)}–${Math.min(endDay, range.end)}`,
      };
    });
  const pageBlueprint = plan.pageBlueprint
    .map((page, index) => ({
      ...page,
      plannedWeek: page.plannedWeek || Math.min(6, 2 + Math.floor(index / 2)),
    }))
    .filter((page) => inWeek(page.plannedWeek || 1));
  const pageKeys = new Set(pageBlueprint.map((page) => page.key));
  const authorityDiscovery = plan.authorityDiscovery
    .map((entry, index) => ({
      ...entry,
      plannedWeek: entry.plannedWeek || Math.min(12, 3 + index),
    }))
    .filter((entry) => inWeek(entry.plannedWeek || 1));
  const authorityTypes = new Set(
    authorityDiscovery.map((entry) => entry.opportunityType),
  );
  return {
    ...plan,
    title: `${plan.title} · days ${startDay}–${endDay}`,
    summary: `${plan.summary} This revision contains only the selected days ${startDay}–${endDay}; later work is not queued until the operator generates another window.`,
    window: {
      startDay,
      endDay,
      requestedHorizonDays: requested,
      effectiveDays: endDay - startDay + 1,
    },
    phases,
    pageBlueprint,
    aiPromptPortfolio: plan.aiPromptPortfolio.filter(
      (prompt) => pageKeys.has(prompt.targetPage) || !pageBlueprint.length,
    ),
    articles: plan.articles.filter((article) => inWeek(article.week)),
    localPosts: plan.localPosts.filter((post) => inWeek(post.week)),
    authorityDiscovery,
    authorityQueue: plan.authorityQueue.filter((entry) =>
      authorityTypes.has(entry.opportunityType),
    ),
    automation: {
      ...plan.automation,
      measurementCadence: `Validate this selected window on day ${endDay}; generate the next window only after the checkpoint is reviewed.`,
    },
  };
}

export function compileCampaignTasks(input: {
  plan: NinetyDayCampaign;
  scan: Scan;
  findings: Finding[];
  createId: () => string;
}): CampaignTaskDraft[] {
  const { plan, scan, findings, createId } = input;
  const windowStartWeek = Math.max(1, Math.ceil((plan.window?.startDay || 1) / 7));
  const windowEndWeek = Math.max(
    windowStartWeek,
    Math.ceil((plan.window?.endDay || 90) / 7),
  );
  const scheduledInWindow = (absoluteWeek: number, offset = 0) =>
    scheduled(Math.max(1, absoluteWeek - windowStartWeek + 1), offset);
  const baselineId = createId();
  const baselineEvidence = evidenceJson(scan, findings, "foundation");
  const tasks: CampaignTaskDraft[] = [
    {
      id: baselineId,
      phase: "Foundation",
      week: windowStartWeek,
      workstream: "foundation",
      title: "Approve the evidence baseline and business facts",
      description:
        "Confirm the captured identity, target market, goal and evidence boundary before Growth OS generates downstream assets.",
      priority: "P0",
      executionMode: "approval",
      connector: "human-approval",
      state: "awaiting_approval",
      approvalStatus: "pending",
      blockingReason: "",
      sourceEvidenceJson: baselineEvidence,
      dependencyIdsJson: "[]",
      actionJson: JSON.stringify({ kind: "approve-baseline" }),
      verificationJson: JSON.stringify({
        method: "human-review",
        requires: ["business identity", "target market", "evidence boundary"],
      }),
      resultJson: "{}",
      scheduledAt: scheduledInWindow(windowStartWeek),
    },
  ];

  findings.slice(0, 6).forEach((finding, index) => {
    tasks.push({
      id: createId(),
      phase: "Foundation",
      week: Math.min(
        windowEndWeek,
        windowStartWeek + Math.floor(index / 2),
      ),
      workstream:
        finding.pillar.toLowerCase().includes("local") ||
        finding.pillar.toLowerCase().includes("google")
          ? "local"
          : "technical",
      title: `Resolve: ${finding.title}`,
      description: `${finding.detail} Re-scan or attach human verification before marking this command complete.`,
      priority: index < 2 ? "P0" : "P1",
      executionMode: "guided",
      connector: "browser-or-cms",
      ...blocked(baselineId),
      approvalStatus: "not-required",
      sourceEvidenceJson: JSON.stringify({
        findingId: finding.id,
        evidenceState: finding.evidenceState,
        source: finding.source,
        scanId: scan.id,
      }),
      actionJson: JSON.stringify({
        kind: "guided-fix",
        findingId: finding.id,
      }),
      verificationJson: JSON.stringify({
        method: "rescan-or-human-proof",
        requirement: "Attach a live URL, provider result or completion note.",
      }),
      resultJson: "{}",
      scheduledAt: scheduledInWindow(
        Math.min(windowEndWeek, windowStartWeek + Math.floor(index / 2)),
        index + 1,
      ),
    });
  });

  plan.pageBlueprint.forEach((page, index) => {
    const week = page.plannedWeek || Math.min(6, 2 + Math.floor(index / 2));
    tasks.push({
      id: createId(),
      phase: "Build the growth graph",
      week,
      workstream: "website",
      title: `Prepare page blueprint: ${page.title}`,
      description: `${page.jobToBeDone} Target hypothesis: ${page.targetQuery}. The output remains a draft until the proof and publishing gates are approved.`,
      priority: index < 2 ? "P0" : "P1",
      executionMode: "automatic",
      connector: "local-engine",
      ...blocked(baselineId),
      approvalStatus: "not-required",
      sourceEvidenceJson: evidenceJson(scan, findings, "website"),
      actionJson: JSON.stringify({ kind: "page-brief", page }),
      verificationJson: JSON.stringify({
        method: "human-review",
        requires: [
          ...page.proofNeeded,
          "visible content matches schema",
          "internal links resolve",
          "one measurable conversion action",
        ],
      }),
      resultJson: "{}",
      scheduledAt: scheduledInWindow(week, 1),
    });
  });

  plan.articles.forEach((article) => {
    tasks.push({
      id: createId(),
      phase: article.week <= 4 ? "Build demand" : "Compound demand",
      week: article.week,
      workstream: "content",
      title: `Create article draft: ${article.title}`,
      description: `${article.targetQuery} · ${article.intent}. Growth OS creates a brief locally; a human approves it before any publishing step.`,
      priority: article.week <= 4 ? "P1" : "P2",
      executionMode: "automatic",
      connector: "local-engine",
      ...blocked(baselineId),
      approvalStatus: "not-required",
      sourceEvidenceJson: evidenceJson(scan, findings, "content"),
      actionJson: JSON.stringify({
        kind: "content-brief",
        article,
      }),
      verificationJson: JSON.stringify({
        method: "human-review",
        requires: [
          "claim verification",
          "internal links",
          "search intent",
          "clear next step",
        ],
      }),
      resultJson: "{}",
      scheduledAt: scheduledInWindow(article.week),
    });
  });

  plan.localPosts.forEach((post) => {
    tasks.push({
      id: createId(),
      phase: post.week <= 4 ? "Local foundation" : "Local momentum",
      week: post.week,
      workstream: "local",
      title: `Prepare local profile post: ${post.topic}`,
      description: `${post.callToAction} Verify first: ${post.evidenceNeeded}`,
      priority: post.week <= 4 ? "P1" : "P2",
      executionMode: "automatic",
      connector: "local-engine",
      ...blocked(baselineId),
      approvalStatus: "not-required",
      sourceEvidenceJson: evidenceJson(scan, findings, "local"),
      actionJson: JSON.stringify({ kind: "local-post", post }),
      verificationJson: JSON.stringify({
        method: "human-review",
        requires: ["verified claim", "approved image", "correct call to action"],
      }),
      resultJson: "{}",
      scheduledAt: scheduledInWindow(post.week, 2),
    });
  });

  plan.authorityDiscovery.forEach((opportunity, index) => {
    const week = opportunity.plannedWeek || Math.min(12, 3 + index);
    tasks.push({
      id: createId(),
      phase: "Earn authority",
      week,
      workstream: "authority",
      title: `Qualify: ${opportunity.opportunityType}`,
      description: `Open the live discovery search, select a real relevant publisher and complete the qualification checklist. No outreach is sent automatically.`,
      priority: index < 3 ? "P1" : "P2",
      executionMode: "automatic",
      connector: "local-engine",
      ...blocked(baselineId),
      approvalStatus: "not-required",
      sourceEvidenceJson: evidenceJson(scan, findings, "authority"),
      actionJson: JSON.stringify({
        kind: "authority-brief",
        opportunity,
      }),
      verificationJson: JSON.stringify({
        method: "manual-qualification",
        requires: opportunity.qualificationChecklist,
      }),
      resultJson: "{}",
      scheduledAt: scheduledInWindow(week, 4),
    });
  });

  tasks.push({
    id: createId(),
    phase: "Measure and learn",
    week: windowEndWeek,
    workstream: "measurement",
    title: `Run the day ${plan.window?.endDay || 90} verification scan`,
    description:
      "Re-run connected providers, compare this selected window with the baseline, and generate the next window only from recorded change.",
    priority: "P1",
    executionMode: "guided",
    connector: "provider-scan",
    ...blocked(baselineId),
    approvalStatus: "not-required",
    sourceEvidenceJson: baselineEvidence,
    actionJson: JSON.stringify({ kind: "verification-scan" }),
    verificationJson: JSON.stringify({
      method: "provider-rescan",
      requires: ["fresh capturedAt", "same metric definitions", "source labels"],
    }),
    resultJson: "{}",
    scheduledAt: scheduledInWindow(windowEndWeek, 6),
  });

  return tasks;
}
