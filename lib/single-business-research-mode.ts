import type {
  Business,
  InternalAIJobRecipeId,
  InternalAIJobDraftReceipt,
  ProgramCommitment,
  SingleBusinessResearchBlock,
  SingleBusinessResearchBlockKey,
  SingleBusinessResearchPlan,
} from "./types";

export const SINGLE_BUSINESS_RESEARCH_MODE_VERSION = "10B-v1" as const;
export const SINGLE_BUSINESS_RESEARCH_BOUNDARY = "Research Mode is a non-mutating operator surface. It may read canonical business data, compare observed evidence, compile research gaps, prepare draft-only AI jobs and build implementation guidance. It never approves a GrowthAction, authorizes Policy, starts a workflow, publishes content, contacts third parties or mutates an external system.";

export type ResearchEvidence = {
  claimId: string;
  field: string;
  value: string;
  provider: string;
  sourceUrl: string;
  observedAt: string;
};

type SignalRule = { label: string; terms?: RegExp; business?: (business: Business) => boolean; receiptRecipes?: InternalAIJobRecipeId[]; minClaims?: number };
type BlockSpec = {
  key: SingleBusinessResearchBlockKey; day: number; label: string; objective: string; whyItMatters: string;
  rules: SignalRule[]; sources: string[]; aiRecipeIds: string[]; workstreams: RegExp;
};

const specs: BlockSpec[] = [
  {
    key: "business-foundation", day: 1, label: "Business foundation", objective: "Lock business identity, offer, primary outcomes and operating constraints before strategy work.", whyItMatters: "Every later recommendation should trace back to a real business outcome rather than a vanity SEO metric.",
    rules: [
      { label: "Business identity", business: (b) => Boolean(b.name && b.category && b.city && b.country) },
      { label: "Primary business goal", business: (b) => Boolean(b.primaryGoal) },
      { label: "Public contact/address", business: (b) => Boolean(b.phone || b.address) },
      { label: "Website or explicit no-website observation", business: (b) => Boolean(b.website), terms: /website|domain|no[- ]website/ },
      { label: "Offer / service / menu evidence", terms: /offer|service|product|menu|dish|price|event|booking|reservation/ },
    ], sources: ["Business profile", "Google Maps", "official website", "approved client facts"], aiRecipeIds: [], workstreams: /foundation|business|strategy|measurement/,
  },
  {
    key: "competitors", day: 2, label: "Competitor evidence", objective: "Observe the strongest same-market competitors rather than relying on generated competitor claims.", whyItMatters: "You need a factual benchmark of what customers can actually see, compare and convert through today.",
    rules: [
      { label: "Competitor identities", terms: /competitor|maps.*result|market competitor/, minClaims: 2 },
      { label: "Competitor websites/offers", terms: /competitor.*website|competitor.*offer|competitor.*menu|competitor.*service/ },
      { label: "Competitor reviews/reputation", terms: /competitor.*review|competitor.*rating|review.*competitor/ },
      { label: "Competitor conversion path", terms: /competitor.*booking|competitor.*reservation|competitor.*order|competitor.*contact|conversion.*competitor/ },
    ], sources: ["Google Maps", "competitor websites", "public review surfaces"], aiRecipeIds: ["competitor_analysis"], workstreams: /competitor|research|market/,
  },
  {
    key: "competitive-gaps", day: 3, label: "Competitive gap matrix", objective: "Convert observed competitor differences into explicit strengths, weaknesses and business opportunities.", whyItMatters: "A gap is useful only when it connects observable competitor behavior to a realistic business mechanism for the client.",
    rules: [
      { label: "Own-site baseline", terms: /website|page|content|booking|reservation|conversion/ },
      { label: "Competitor baseline", terms: /competitor|maps.*result/ },
      { label: "Observed gap/comparison", terms: /gap|comparison|benchmark|stronger|weaker|missing.*competitor|competitor.*missing/ },
      { label: "Structured competitor analysis draft", receiptRecipes: ["competitor_analysis", "content_gap"] },
    ], sources: ["canonical evidence", "competitor matrix", "draft-only AI comparison"], aiRecipeIds: ["competitor_analysis", "content_gap"], workstreams: /competitor|strategy|website|conversion/,
  },
  {
    key: "search-intent", day: 4, label: "Search & intent architecture", objective: "Map observed customer/search intents to pages, content and real business outcomes.", whyItMatters: "Keyword lists are not the goal; the useful unit is intent → destination → CTA → measurable business action.",
    rules: [
      { label: "Observed queries / keyword seeds", terms: /query|keyword|search term|search query|impression/ },
      { label: "Intent classification", terms: /intent|discovery|category intent|product intent|event intent|local intent|branded/ },
      { label: "Destination/page mapping", terms: /target page|destination|landing page|page mapping|url mapping/ },
      { label: "Structured intent draft", receiptRecipes: ["keyword_intent_cluster"] },
    ], sources: ["Search Console when connected", "Google search observations", "Maps", "customer/review language"], aiRecipeIds: ["keyword_intent_cluster"], workstreams: /keyword|search|content|seo|geo/,
  },
  {
    key: "website-blueprint", day: 5, label: "Website digital blueprint", objective: "Define the page graph, purpose, evidence, CTA, schema and internal-link requirements before building.", whyItMatters: "The implementation becomes faster and more consistent when every page has a business purpose and evidence contract.",
    rules: [
      { label: "Current website/page evidence", terms: /website|crawl|page|url|title|h1|navigation/ },
      { label: "Conversion path evidence", terms: /booking|reservation|order|call|form|cta|conversion/ },
      { label: "Entity/schema evidence", terms: /schema|entity|restaurant|localbusiness|organization/ },
      { label: "Page blueprint draft", receiptRecipes: ["page_blueprint"] },
    ], sources: ["website crawl", "competitor websites", "approved offer facts"], aiRecipeIds: ["page_blueprint", "technical_qa"], workstreams: /website|technical|conversion|design/,
  },
  {
    key: "content-system", day: 6, label: "Adaptive content system", objective: "Build a content backlog from observed customer questions, search intent, page gaps and contractual commitments.", whyItMatters: "Content should exist because it resolves a measured or observed demand/gap, not because a static calendar needs another article.",
    rules: [
      { label: "Existing content inventory", terms: /content|article|faq|page|menu description/ },
      { label: "Content/question gap", terms: /content gap|question|faq|missing content|topic gap/ },
      { label: "Intent evidence", terms: /query|keyword|intent|search/ },
      { label: "Content brief/draft", receiptRecipes: ["article_brief", "content_creation", "content_gap"] },
    ], sources: ["website", "reviews", "Search Console", "competitor content"], aiRecipeIds: ["content_gap", "article_brief", "content_creation"], workstreams: /content|seo|website/,
  },
  {
    key: "local-geo", day: 7, label: "Local / GEO blueprint", objective: "Map the business entity across Maps/GBP/local trust signals and AI-answer-relevant facts.", whyItMatters: "Local visibility depends on entity consistency, real profile completeness, reputation and useful local relevance—not generated claims.",
    rules: [
      { label: "Maps / local profile observation", terms: /maps|gbp|business profile|local profile|place id/ },
      { label: "NAP / hours / category", terms: /address|phone|hours|category|nap/ },
      { label: "Reviews / reputation", terms: /review|rating|reputation/ },
      { label: "Local entity/schema", terms: /localbusiness|restaurant schema|entity consistency|citation/ },
    ], sources: ["Google Maps", "Google Business Profile", "website entity data", "local citations"], aiRecipeIds: ["gbp_content", "technical_qa"], workstreams: /local|gbp|geo|maps|schema/,
  },
  {
    key: "authority", day: 8, label: "Authority / backlink graph", objective: "Collect legitimate local/topical authority candidates and evidence before any outreach.", whyItMatters: "One relevant, real relationship can be more useful than many synthetic or low-quality links.",
    rules: [
      { label: "Authority candidate URLs", terms: /authority target|publisher|directory|partner|tourism|association|local news/ },
      { label: "Existing links/mentions", terms: /backlink|referring|mention|citation|link/ },
      { label: "Relevance/legitimacy evidence", terms: /topical relevance|local relevance|legitimacy|qualification/ },
      { label: "Qualification draft", receiptRecipes: ["backlink_qualification"] },
    ], sources: ["local news", "tourism portals", "directories", "partners/suppliers", "measured backlink provider when connected"], aiRecipeIds: ["backlink_qualification"], workstreams: /authority|backlink|citation|partnership/,
  },
  {
    key: "technical-build", day: 9, label: "Technical build specification", objective: "Prepare the exact implementation checklist for deployment, indexability, analytics, structured data and performance.", whyItMatters: "This turns research into a build-ready technical contract without mutating production from the phone.",
    rules: [
      { label: "Indexability / crawl evidence", terms: /robots|sitemap|index|crawl|canonical/ },
      { label: "Performance evidence", terms: /pagespeed|lcp|inp|cls|core web vitals|performance/ },
      { label: "HTTP / redirect / deployment evidence", terms: /http|redirect|ssl|cloudflare|dns|deployment|hosting/ },
      { label: "Analytics/schema requirements", terms: /ga4|analytics|search console|schema|structured data/ },
    ], sources: ["website crawl", "PageSpeed", "Search Console", "Cloudflare/DNS observations"], aiRecipeIds: ["technical_qa"], workstreams: /technical|deployment|analytics|schema|website/,
  },
  {
    key: "master-plan", day: 10, label: "Master implementation roadmap", objective: "Compile the evidence-backed building blocks into Foundation → High impact → Experiments → Measurement → Later.", whyItMatters: "The final output should be executable Growth OS state, not another static PDF that immediately becomes stale.",
    rules: [
      { label: "Persisted Growth Program" },
      { label: "Business outcome measurement", terms: /booking|lead|call|sale|revenue|profit|form submit|outcome/ },
      { label: "Opportunity / prioritization evidence", terms: /opportunity|priority|constraint|economics|impact/ },
      { label: "Outcome review draft", receiptRecipes: ["outcome_review"] },
    ], sources: ["Growth Program", "all research blocks", "Opportunity Engine", "business outcome evidence"], aiRecipeIds: ["outcome_review"], workstreams: /.*/,
  },
];

const normalize = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase();
const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));
const dayMs = 86_400_000;

function claimText(claim: ResearchEvidence) {
  return normalize(`${claim.field} ${claim.value} ${claim.provider} ${claim.sourceUrl}`);
}

function matchingClaims(rule: SignalRule, evidence: ResearchEvidence[]) {
  if (!rule.terms) return [];
  return evidence.filter((claim) => rule.terms!.test(claimText(claim)));
}

function successfulRecipeSet(receipts: InternalAIJobDraftReceipt[]) {
  return new Set(receipts.filter((r) => r.status === "succeeded" && r.validation.state === "passed").map((r) => r.recipeId));
}

export function compileSingleBusinessResearchPlan(input: {
  business: Business;
  programId?: string | null;
  commitments?: ProgramCommitment[];
  evidence: ResearchEvidence[];
  aiReceipts?: InternalAIJobDraftReceipt[];
  startedAt?: string | null;
  compiledAt?: string;
}): SingleBusinessResearchPlan {
  const compiledAt = input.compiledAt || new Date().toISOString();
  const startedAt = input.startedAt || null;
  const startMs = startedAt ? Date.parse(startedAt) : NaN;
  const nowMs = Date.parse(compiledAt);
  const endsAt = Number.isFinite(startMs) ? new Date(startMs + 10 * dayMs).toISOString() : null;
  const sprintDay = Number.isFinite(startMs) && Number.isFinite(nowMs) ? Math.max(1, Math.min(10, Math.floor((nowMs - startMs) / dayMs) + 1)) : 1;
  const active = Boolean(startedAt && endsAt && nowMs < Date.parse(endsAt));
  const recipes = successfulRecipeSet(input.aiReceipts || []);
  const commitments = input.commitments || [];

  const blocks: SingleBusinessResearchBlock[] = specs.map((spec) => {
    const observedSignals: string[] = [];
    const missingSignals: string[] = [];
    const evidenceClaimIds = new Set<string>();
    for (const rule of spec.rules) {
      const matched = matchingClaims(rule, input.evidence);
      matched.forEach((claim) => evidenceClaimIds.add(claim.claimId));
      const businessSatisfied = rule.business ? rule.business(input.business) : false;
      const receiptSatisfied = (rule.receiptRecipes || []).some((recipeId) => recipes.has(recipeId));
      const claimSatisfied = rule.terms ? matched.length >= (rule.minClaims || 1) : false;
      const specialProgram = spec.key === "master-plan" && rule.label === "Persisted Growth Program" ? Boolean(input.programId) : false;
      if (businessSatisfied || receiptSatisfied || claimSatisfied || specialProgram) observedSignals.push(rule.label);
      else missingSignals.push(rule.label);
    }
    const coveragePercent = clamp((observedSignals.length / Math.max(1, spec.rules.length)) * 100);
    const status = coveragePercent >= 75 ? "evidence-ready" : coveragePercent > 0 ? "collecting" : "not-started";
    const commitmentIds = commitments.filter((commitment) => spec.workstreams.test(normalize(`${commitment.workstream} ${commitment.title} ${commitment.description}`))).map((c) => c.id);
    return { key: spec.key, day: spec.day, label: spec.label, objective: spec.objective, whyItMatters: spec.whyItMatters, coveragePercent, status, observedSignals, missingSignals, evidenceClaimIds: [...evidenceClaimIds], commitmentIds, aiRecipeIds: spec.aiRecipeIds };
  });

  // Master-plan evidence readiness should also reflect whether the prerequisite research blocks are mature.
  const master = blocks.find((b) => b.key === "master-plan");
  const prereq = blocks.filter((b) => b.key !== "master-plan");
  if (master) {
    const mature = prereq.filter((b) => b.coveragePercent >= 60).length;
    if (mature >= 7 && !master.observedSignals.includes("Seven research blocks ≥60% evidence coverage")) master.observedSignals.push("Seven research blocks ≥60% evidence coverage");
    else if (mature < 7 && !master.missingSignals.includes("Seven research blocks ≥60% evidence coverage")) master.missingSignals.push("Seven research blocks ≥60% evidence coverage");
    master.coveragePercent = clamp((master.observedSignals.length / (master.observedSignals.length + master.missingSignals.length)) * 100);
    master.status = master.coveragePercent >= 75 ? "evidence-ready" : master.coveragePercent > 0 ? "collecting" : "not-started";
  }

  const dayTarget = blocks.find((b) => b.day === sprintDay && b.coveragePercent < 75);
  const weakest = [...blocks].filter((b) => b.key !== "master-plan" && b.coveragePercent < 75).sort((a, b) => a.coveragePercent - b.coveragePercent || a.day - b.day)[0];
  const masterTarget = blocks.find((b) => b.key === "master-plan" && b.coveragePercent < 75);
  const nextBlock = dayTarget || weakest || masterTarget || null;
  const nextSpec = nextBlock ? specs.find((s) => s.key === nextBlock.key)! : null;
  const nextResearch = nextBlock && nextSpec ? {
    blockKey: nextBlock.key,
    title: `Day ${nextBlock.day}: ${nextBlock.label}`,
    why: nextBlock.whyItMatters,
    actions: nextBlock.missingSignals.slice(0, 4).map((signal) => `Collect observed evidence for: ${signal}.`),
    recommendedSources: nextSpec.sources,
    aiRecipeIds: nextBlock.aiRecipeIds,
  } : null;

  const buildPlan: SingleBusinessResearchPlan["buildPlan"] = { foundation: [], highImpact: [], experiments: [], measurement: [], later: [] };
  for (const commitment of commitments) {
    const text = normalize(`${commitment.workstream} ${commitment.title} ${commitment.description}`);
    const researchBlockKeys = specs.filter((spec) => spec.key !== "master-plan" && spec.workstreams.test(text)).map((spec) => spec.key);
    const evidenceReady = researchBlockKeys.length > 0 && researchBlockKeys.every((key) => (blocks.find((block) => block.key === key)?.coveragePercent || 0) >= 60);
    let bucket: keyof SingleBusinessResearchPlan["buildPlan"] = "later";
    let reason = "Keep after higher-priority or prerequisite work unless new evidence raises its value.";
    if (/measure|analytics|search console|ga4|report|outcome|baseline|tracking/.test(text)) {
      bucket = "measurement"; reason = "Measurement work protects the evidence → outcome → learning loop.";
    } else if (/foundation|technical|deployment|schema|cloudflare|dns|access|site architecture/.test(text) && (commitment.required || commitment.priority === "P0" || commitment.priority === "P1")) {
      bucket = "foundation"; reason = "Required foundation or dependency-enabling work should exist before downstream growth work.";
    } else if (/experiment|test|pilot|variant/.test(text) || (!commitment.required && commitment.priority !== "P0")) {
      bucket = "experiments"; reason = "Treat as an evidence-bounded experiment rather than a guaranteed outcome.";
    } else if (commitment.priority === "P0" || commitment.priority === "P1") {
      bucket = "highImpact"; reason = "Approved high-priority Program work; current execution timing still belongs to the Dynamic Execution Window.";
    }
    buildPlan[bucket].push({ commitmentId: commitment.id, title: commitment.title, workstream: commitment.workstream, priority: commitment.priority, evidenceReady, researchBlockKeys, reason });
  }

  return {
    schemaVersion: 1,
    modeVersion: SINGLE_BUSINESS_RESEARCH_MODE_VERSION,
    compiledAt,
    sprint: { startedAt, endsAt, day: sprintDay, durationDays: 10, active },
    evidenceCoveragePercent: clamp(blocks.reduce((sum, block) => sum + block.coveragePercent, 0) / blocks.length),
    blocks,
    nextResearch,
    buildPlan,
    boundary: SINGLE_BUSINESS_RESEARCH_BOUNDARY,
  };
}
