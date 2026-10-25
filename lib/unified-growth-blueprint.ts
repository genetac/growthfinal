import type {
  AuthorityTarget,
  Business,
  DossierPresentation,
  ProgramCommitment,
  SingleBusinessResearchPlan,
  UnifiedGrowthBlueprint,
  GrowthBlueprintAction,
  GrowthBlueprintArea,
  GrowthBlueprintCompletionKey,
  GrowthBlueprintKeywordEntry,
  GrowthBlueprintContentRecommendation,
  GrowthBlueprintAuthorityOpportunity,
} from "./types";

export const UNIFIED_GROWTH_BLUEPRINT_VERSION = "10C-v1" as const;
export const UNIFIED_GROWTH_BLUEPRINT_BOUNDARY =
  "The Unified Growth Blueprint is a derived guidance layer. It may translate observed/measured evidence into manual instructions, assisted draft requirements and governed handoff eligibility. It never guarantees rankings, invents missing metrics, approves a GrowthAction, authorizes Policy, starts a workflow, publishes, contacts third parties or mutates an external system.";

type EvidenceClaimInput = {
  claimId: string;
  field: string;
  value: string;
  provider: string;
  sourceUrl: string;
  observedAt: string;
  confidence?: number;
  provenance?: string;
  qualityState?: string;
};

export type CanonicalGrowthActionBlueprintInput = {
  id: string;
  compilerRunId: string;
  opportunityId: string;
  actionType: string;
  target: string;
  objective: string;
  reason: string;
  evidenceClaimIds: string[];
  confidence: number;
  dependencies: string[];
  status: string;
  priorityScore?: number;
};

export type UnifiedGrowthBlueprintInput = {
  business: Business;
  dossier?: DossierPresentation | null;
  researchPlan?: SingleBusinessResearchPlan | null;
  commitments?: ProgramCommitment[];
  evidenceClaims?: EvidenceClaimInput[];
  authorityTargets?: AuthorityTarget[];
  canonicalTwin?: unknown;
  canonicalActions?: CanonicalGrowthActionBlueprintInput[];
  canonicalActionContext?: { compilerRunId: string; nextBestActionId: string };
  compiledAt?: string;
};

const normalize = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
const lower = (value: unknown) => normalize(value).toLowerCase();
const slug = (value: string) => lower(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "item";
const uniq = <T,>(values: T[]) => [...new Set(values)];
const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));
const valueRecord = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const numberOrZero = (value: unknown) => Number.isFinite(Number(value)) ? Number(value) : 0;

function areaFor(text: string): GrowthBlueprintArea {
  const value = lower(text);
  if (/competitor|market|benchmark/.test(value)) return "competitor";
  if (/keyword|query|search intent|serp|ranking|search console/.test(value)) return "search-intent";
  if (/backlink|authority|referring|publisher|citation|partner|outreach|link gap/.test(value)) return "authority";
  if (/gbp|google business|maps|local pack|local profile|nap|hours|review/.test(value)) return "local-geo";
  if (/article|content|faq|topic|blog|copy|brief/.test(value)) return "content";
  if (/schema|robots|sitemap|canonical|redirect|ssl|pagespeed|lcp|inp|cls|crawl|index|technical|dns|cloudflare/.test(value)) return "technical";
  if (/booking|reservation|call|form|cta|conversion|checkout|order/.test(value)) return "conversion";
  if (/analytics|ga4|measure|tracking|outcome|baseline|revenue/.test(value)) return "measurement";
  if (/page|website|navigation|landing|homepage|menu/.test(value)) return "website";
  return "business-foundation";
}

const AREA_LABELS: Record<GrowthBlueprintArea, string> = {
  "business-foundation": "Business foundation",
  competitor: "Competitors",
  "search-intent": "Search & intent",
  website: "Website",
  content: "Content",
  "local-geo": "Local / GEO",
  authority: "Authority / backlinks",
  technical: "Technical SEO",
  conversion: "Conversion",
  measurement: "Measurement",
};

function businessMechanism(area: GrowthBlueprintArea, business: Business) {
  const primary = normalize(business.primaryGoal) || "qualified business outcomes";
  const map: Record<GrowthBlueprintArea, string> = {
    "business-foundation": `Keep all later work anchored to approved business facts and ${primary}.`,
    competitor: `Find observable differences that can improve customer choice, trust or conversion toward ${primary}.`,
    "search-intent": `Connect real search/customer intent to a useful destination and CTA that can contribute to ${primary}.`,
    website: `Make the business easier to understand, navigate and act on so qualified visits can progress toward ${primary}.`,
    content: `Answer real questions and strengthen relevant entity/topic coverage while directing useful visitors toward ${primary}.`,
    "local-geo": `Improve local entity clarity, completeness and corroboration so customers and machines can reliably understand the business.`,
    authority: `Earn legitimate topical/local corroboration and referral paths from relevant third-party sources.`,
    technical: `Remove crawl, indexability, performance or machine-understanding barriers that can prevent otherwise useful pages from working correctly.`,
    conversion: `Reduce friction between high-intent visits and ${primary}.`,
    measurement: `Create trustworthy first-party evidence so decisions can be evaluated against ${primary} rather than vanity metrics.`,
  };
  return map[area];
}

function whereFor(area: GrowthBlueprintArea, business: Business) {
  const map: Record<GrowthBlueprintArea, string[]> = {
    "business-foundation": ["Business profile", "Growth Program", "approved business facts"],
    competitor: ["Google Maps", "competitor websites", "public review/search surfaces"],
    "search-intent": ["Search Console / provider evidence when available", "Google search observations", "page-to-intent map"],
    website: ["Homepage", "high-intent landing pages", "navigation and internal-link graph"],
    content: ["Existing site content", "new landing/article/FAQ backlog", "internal links"],
    "local-geo": ["Google Business Profile / Maps", "website entity facts", "trusted local citations"],
    authority: ["Relevant publishers", "local directories/partners", "linkable destination pages"],
    technical: [business.website || "public website", "robots/sitemap/canonical/schema", "deployment/DNS when relevant"],
    conversion: ["Mobile header", "high-intent pages", "booking/contact/order CTA paths"],
    measurement: ["GA4 / first-party analytics", "Search Console", "conversion/outcome event definitions"],
  };
  return map[area];
}

function manualStepsFor(area: GrowthBlueprintArea, title: string, business: Business) {
  const commonClose = "Re-scan or re-observe the changed surface and record source-bound evidence of the result.";
  const map: Record<GrowthBlueprintArea, string[]> = {
    "business-foundation": [
      "Confirm the business name, category, market, primary offers and primary business outcomes from owner-approved facts.",
      "Record any unknown fact as unavailable instead of guessing it.",
      "Attach the source or approval reference for material facts used later in SEO/GEO/content work.",
      commonClose,
    ],
    competitor: [
      "Open the named competitor in Maps and its official website.",
      "Record only visible facts: offer, page structure, conversion path, reviews, local signals and useful content.",
      "Compare the same dimension against the active business and write the exact observed difference.",
      "Convert only evidence-backed differences into implementation actions; do not copy branding or unsupported claims.",
    ],
    "search-intent": [
      "Confirm the query/keyword from Search Console, a measured provider dataset or a repeatable manual search observation.",
      "Classify the customer intent and choose one canonical destination page for that intent.",
      "Define the page CTA and the business outcome it should support.",
      "Map supporting entities/questions and internal links before drafting content.",
      commonClose,
    ],
    website: [
      "Identify the exact page or missing destination that should own this requirement.",
      "Define page purpose, H1/sections, proof elements, CTA, internal links and structured-data requirements.",
      "Prepare the page specification or draft without publishing from Blueprint mode.",
      "Apply the change manually or later through the governed GrowthAction path.",
      commonClose,
    ],
    content: [
      "Confirm the topic is supported by real search intent, customer questions, competitor gaps or authority opportunities.",
      "Choose whether the right asset is a landing page, FAQ, guide, article, menu/service description or GBP draft.",
      "Build a brief with approved facts, entities, internal links, CTA and evidence references.",
      "Draft/edit for usefulness and factual accuracy; do not insert invented statistics or claims.",
      "Publish manually only after review, then re-scan and measure real outcomes/leading signals.",
    ],
    "local-geo": [
      "Compare business name, address, phone, hours, category, website and core offer facts across Maps/GBP and the website.",
      "List every mismatch, missing field or ambiguous entity fact with its source.",
      "Prepare the exact corrected owner-approved value for each surface.",
      "Update manually in the relevant owner/admin interface when access is available.",
      commonClose,
    ],
    authority: [
      "Open the candidate source and verify topical/local relevance, legitimacy, editorial activity and a public contact route.",
      "Choose the most useful destination page or decide whether a genuinely useful linkable asset is missing.",
      "Prepare a value-led outreach angle; do not promise, buy or fabricate placement through Blueprint mode.",
      "Record outreach/placement evidence manually and independently verify any resulting citation/backlink.",
    ],
    technical: [
      "Confirm the issue with a current crawl, PageSpeed/field measurement, HTTP response, Search Console or direct source observation.",
      "Write the exact affected URL/configuration and the expected corrected state.",
      "Prepare the code/configuration/instructions needed to correct it, preserving rollback information where relevant.",
      "Apply manually or through the governed execution path after approval.",
      commonClose,
    ],
    conversion: [
      "Trace the current mobile and desktop path from intent page to booking/contact/order completion.",
      "Identify the exact friction point and compare it with observed competitor/customer behavior.",
      "Specify the CTA placement, destination, copy requirements and tracking event.",
      "Apply manually or through the governed path, then verify the CTA and outcome event end to end.",
    ],
    measurement: [
      "Define the business event to observe and the source that can measure it without synthetic estimates.",
      "Configure or document the exact event/property/tag needed to capture it.",
      "Establish a dated baseline/window before interpreting change.",
      "Keep SEO metrics as diagnostic/leading signals unless the primary business outcome itself is observed.",
    ],
  };
  return map[area].map((step, index) => `${index + 1}. ${step}`).concat(title ? [] : []);
}

function assistedAssetsFor(area: GrowthBlueprintArea) {
  const map: Record<GrowthBlueprintArea, string[]> = {
    "business-foundation": ["approved-facts checklist", "business positioning brief"],
    competitor: ["competitor comparison matrix", "gap-to-action brief"],
    "search-intent": ["keyword/intent cluster", "page mapping", "SERP evidence checklist"],
    website: ["page blueprint", "information architecture", "schema specification"],
    content: ["article/page brief", "draft copy", "FAQ set", "internal-link plan", "image requirements"],
    "local-geo": ["GBP field checklist", "entity consistency matrix", "local citation checklist", "GBP post draft"],
    authority: ["prospect qualification sheet", "linkable-asset brief", "manual outreach draft"],
    technical: ["technical fix specification", "JSON-LD draft", "redirect/canonical rule draft", "QA checklist"],
    conversion: ["CTA variants", "conversion-flow wire instructions", "tracking-event specification"],
    measurement: ["measurement plan", "GA4 event specification", "outcome window checklist"],
  };
  return map[area];
}

function verificationFor(area: GrowthBlueprintArea) {
  const map: Record<GrowthBlueprintArea, string[]> = {
    "business-foundation": ["Owner-approved fact source exists", "No required fact is silently guessed"],
    competitor: ["Source URL opens", "Compared dimensions are directly observable"],
    "search-intent": ["Query source/evidence is recorded", "One canonical destination owns the intent", "CTA/outcome mapping is explicit"],
    website: ["Target page exists and is reachable", "Required sections/CTA/internal links are present", "No unsupported claims were introduced"],
    content: ["Content answers the target intent", "Approved facts are accurate", "Internal links and CTA work", "Page is indexable if intended"],
    "local-geo": ["NAP/category/hours are consistent on intended surfaces", "Website and local profile point to the canonical domain", "Entity/schema facts match approved facts"],
    authority: ["Candidate legitimacy/relevance checked", "Any placement exists at the observed source URL", "Destination and rel/anchor context are recorded"],
    technical: ["Expected HTTP/crawl/indexability state is observed", "No regression introduced", "Performance/schema test rerun when relevant"],
    conversion: ["CTA works on phone", "Destination completes", "Tracking event fires if configured", "No blocking UX regression"],
    measurement: ["Event is observed in first-party measurement", "Window/baseline dates are recorded", "No causal claim is inferred from correlation alone"],
  };
  return map[area];
}

function evidenceConfidenceFor(state: string | undefined, confidence?: number): "low" | "medium" | "high" {
  if (typeof confidence === "number" && confidence >= 0.8) return "high";
  if (typeof confidence === "number" && confidence >= 0.55) return "medium";
  if (state === "measured" || state === "observed") return "high";
  if (state === "calculated") return "medium";
  return "low";
}

function priorityFor(text: string, area: GrowthBlueprintArea): "P0" | "P1" | "P2" {
  const value = lower(text);
  if (/critical|blocking|broken|missing website|no website|not index|security|ssl|conversion|booking|reservation/.test(value)) return "P0";
  if (["search-intent", "website", "content", "local-geo", "authority", "technical", "conversion"].includes(area)) return "P1";
  return "P2";
}

function makeAction(input: {
  seed: string;
  sourceType: GrowthBlueprintAction["sourceType"];
  sourceId?: string;
  title: string;
  detail: string;
  area: GrowthBlueprintArea;
  business: Business;
  evidenceState?: string;
  evidenceRefs?: string[];
  sourceUrls?: string[];
  confidence?: number;
  blockers?: string[];
  dependencies?: string[];
  commitmentIds?: string[];
  observed?: string;
  mode?: GrowthBlueprintAction["recommendedMode"];
  actionAuthority?: GrowthBlueprintAction["actionAuthority"];
  canonicalGrowthActionId?: string;
  compilerRunId?: string;
  canonicalStatus?: string;
  canonicalPriorityScore?: number;
  isCanonicalNextBest?: boolean;
}): GrowthBlueprintAction {
  const evidenceConfidence = evidenceConfidenceFor(input.evidenceState, input.confidence);
  const blockers = uniq((input.blockers || []).filter(Boolean));
  const commitmentIds = uniq((input.commitmentIds || []).filter(Boolean));
  const mode = input.mode || (blockers.length ? "guidance" : ["content", "search-intent", "website", "technical", "local-geo", "authority", "conversion"].includes(input.area) ? "assisted" : "guidance");
  return {
    id: `gbp_${slug(`${input.sourceType}-${input.seed}`)}`,
    sourceType: input.sourceType,
    sourceId: input.sourceId || "",
    actionAuthority: input.actionAuthority || "proposal",
    canonicalGrowthActionId: input.canonicalGrowthActionId || "",
    compilerRunId: input.compilerRunId || "",
    canonicalStatus: input.canonicalStatus || "",
    canonicalPriorityScore: Number.isFinite(Number(input.canonicalPriorityScore)) ? Number(input.canonicalPriorityScore) : null,
    isCanonicalNextBest: Boolean(input.isCanonicalNextBest),
    manualLifecycleEligible: input.actionAuthority === "canonical-growth-action" && ["draft", "ready"].includes(lower(input.canonicalStatus || "ready")),
    area: input.area,
    areaLabel: AREA_LABELS[input.area],
    priority: priorityFor(`${input.title} ${input.detail}`, input.area),
    title: normalize(input.title) || "Growth blueprint action",
    observed: normalize(input.observed || input.detail) || "No compact observation was supplied; collect source-bound evidence first.",
    why: businessMechanism(input.area, input.business),
    where: whereFor(input.area, input.business),
    businessOutcome: normalize(input.business.primaryGoal) || "qualified business outcomes",
    evidenceConfidence,
    evidenceRefs: uniq(input.evidenceRefs || []),
    sourceUrls: uniq((input.sourceUrls || []).filter((value) => /^https?:\/\//i.test(value))),
    blockers,
    dependencies: uniq(input.dependencies || []),
    commitmentIds,
    recommendedMode: mode,
    governedExecutionEligible: commitmentIds.length > 0 && blockers.length === 0,
    manualSteps: manualStepsFor(input.area, input.title, input.business),
    assistedAssets: assistedAssetsFor(input.area),
    verification: verificationFor(input.area),
    boundary: "Guidance/assistance only. Governed execution, when eligible, must still use canonical GrowthAction → Policy/Approval → durable Workflow → Verification.",
  };
}

function searchRows(dossier: DossierPresentation | null | undefined): GrowthBlueprintKeywordEntry[] {
  const entries: GrowthBlueprintKeywordEntry[] = [];
  for (const query of dossier?.searchEvidence?.queries || []) {
    entries.push({
      id: `kw_query_${slug(query.id || query.query)}`,
      keyword: query.query,
      intent: query.intent,
      source: `search-evidence:${dossier?.searchEvidence?.generator || "unknown"}`,
      evidenceState: query.observations.length ? "observed" : "not-measured",
      searchVolume: null,
      currentPosition: query.observations.length ? query.observations[0]?.positionLabel || null : null,
      destination: destinationForQuery(query.query, query.intent),
      recommendedAsset: assetForIntent(query.intent),
      businessOutcome: dossier?.identity.primaryGoal || "qualified business outcomes",
      evidenceRefs: query.observations.map((item) => item.id),
      note: query.observations.length ? "Position label is a recorded observation, not a continuous rank guarantee." : "Query exists in the research workspace; ranking/search volume are unavailable until measured or observed.",
    });
  }
  const keywordDataset = dossier?.providerEvidence?.datasets.find((dataset) => dataset.id === "keywords" && dataset.status === "measured");
  if (keywordDataset) {
    for (const [index, row] of keywordDataset.rows.entries()) {
      const keyword = normalize(row.keyword);
      if (!keyword) continue;
      const searchVolume = typeof row.searchVolume === "number" ? row.searchVolume : row.searchVolume == null ? null : Number(row.searchVolume);
      const position = typeof row.position === "number" ? String(row.position) : normalize(row.position) || null;
      const intent = normalize(row.mainIntent) || "provider-measured";
      entries.push({
        id: `kw_provider_${slug(keyword)}_${index}`,
        keyword,
        intent,
        source: keywordDataset.providerLabel,
        evidenceState: "measured",
        searchVolume: Number.isFinite(searchVolume as number) ? Number(searchVolume) : null,
        currentPosition: position,
        destination: normalize(row.url) || destinationForQuery(keyword, intent),
        recommendedAsset: assetForIntent(intent),
        businessOutcome: dossier?.identity.primaryGoal || "qualified business outcomes",
        evidenceRefs: [keywordDataset.taskId].filter(Boolean),
        note: "Provider search volume/position belong to the captured dataset and are not site traffic or a future ranking forecast.",
      });
    }
  }
  const seen = new Set<string>();
  return entries.filter((entry) => {
    const key = lower(entry.keyword);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 30);
}

function assetForIntent(intent: string) {
  const value = lower(intent);
  if (/comparison/.test(value)) return "comparison / decision-support page";
  if (/quality|taste|recommendation/.test(value)) return "evidence-backed guide or pillar page";
  if (/nearby|local/.test(value)) return "local landing page with clear entity/location proof";
  if (/category|commercial|transaction|service|product/.test(value)) return "commercial landing page";
  return "dedicated page or supporting article selected after SERP/intent review";
}

function destinationForQuery(query: string, intent: string) {
  const value = lower(`${query} ${intent}`);
  if (/event|celebration|party|wedding|company|corporate|švent|rengin/.test(value)) return "/events-or-private-bookings (recommended canonical destination; confirm site language/slug manually)";
  if (/menu|dish|food|kafta|tawook|humus|hummus|baklava|salad|meal|maistas/.test(value)) return "/menu-or-relevant-dish-page (recommended; confirm canonical architecture manually)";
  if (/contact|book|reservation|reserve|booking/.test(value)) return "/contact-or-booking (recommended; confirm existing conversion path manually)";
  return "/dedicated-intent-page (recommended after page ownership review)";
}

function authorityRows(input: UnifiedGrowthBlueprintInput): GrowthBlueprintAuthorityOpportunity[] {
  const results: GrowthBlueprintAuthorityOpportunity[] = [];
  for (const target of input.authorityTargets || []) {
    results.push({
      id: `auth_target_${target.id}`,
      publisher: target.publisherName || target.publisherUrl || "Authority candidate",
      url: target.publisherUrl,
      source: target.discoverySource || "authority-target",
      evidenceState: target.status === "qualified" ? "observed" : "not-measured",
      relevance: target.status === "qualified" ? "qualified by existing authority workflow" : "candidate; manual topical/local qualification still required",
      recommendedDestination: input.business.website || "Choose the most useful relevant destination page",
      contentAngle: contentAngleForAuthority(target.publisherName, target.opportunityType, input.business),
      manualNextStep: target.status === "qualified" ? "Prepare value-led manual outreach or partnership proposal; do not assume placement." : "Open source, verify legitimacy/relevance/contact route, then qualify or reject.",
      risk: target.risk,
    });
  }
  const linkGap = input.dossier?.providerEvidence?.datasets.find((dataset) => dataset.id === "link-gap" && dataset.status === "measured");
  for (const [index, row] of (linkGap?.rows || []).entries()) {
    const domain = normalize(row.domain);
    if (!domain) continue;
    results.push({
      id: `auth_gap_${slug(domain)}_${index}`,
      publisher: domain,
      url: /^https?:\/\//i.test(domain) ? domain : `https://${domain}`,
      source: linkGap?.providerLabel || "measured link-gap dataset",
      evidenceState: "measured",
      relevance: "Provider-measured intersection candidate only; topical/local/editorial relevance still requires manual review.",
      recommendedDestination: input.business.website || "Select a genuinely relevant destination page after review",
      contentAngle: contentAngleForAuthority(domain, "link-gap", input.business),
      manualNextStep: "Verify the domain manually, identify a legitimate editorial/partnership route and only then prepare outreach.",
      risk: "review",
    });
  }
  const seen = new Set<string>();
  return results.filter((item) => {
    const key = lower(item.publisher || item.url);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 30);
}

function contentAngleForAuthority(publisher: string, opportunityType: string, business: Business) {
  const text = lower(`${publisher} ${opportunityType}`);
  if (/tourism|travel|visitor/.test(text)) return `Useful local guide/experience asset that genuinely helps visitors discover ${business.category} options in ${business.city}.`;
  if (/event|wedding|venue/.test(text)) return `Evidence-backed event/booking resource relevant to ${business.city}, if the business actually offers it.`;
  if (/news|media|blog/.test(text)) return `Original local story, expertise or event/resource worth editorial coverage; avoid manufactured guest-post exchanges.`;
  if (/directory|citation/.test(text)) return `Accurate business citation/listing with canonical NAP and website facts.`;
  return `Create or improve a genuinely useful business/resource page that gives a relevant publisher a non-manipulative reason to reference the business.`;
}

function contentRecommendations(keywords: GrowthBlueprintKeywordEntry[], authority: GrowthBlueprintAuthorityOpportunity[], input: UnifiedGrowthBlueprintInput): GrowthBlueprintContentRecommendation[] {
  const output: GrowthBlueprintContentRecommendation[] = [];
  for (const entry of keywords.slice(0, 12)) {
    const format = /guide|pillar/.test(entry.recommendedAsset) ? "guide" : /commercial|landing/.test(entry.recommendedAsset) ? "landing-page" : "article-or-page";
    output.push({
      id: `content_kw_${slug(entry.keyword)}`,
      title: `Build the best-fit ${format.replaceAll("-", " ")} for “${entry.keyword}”`,
      format,
      primaryIntent: entry.intent,
      targetDestination: entry.destination,
      targetQueries: [entry.keyword],
      whyNow: entry.evidenceState === "measured" ? "This topic is present in measured provider evidence." : entry.evidenceState === "observed" ? "This topic has a repeatable recorded search observation." : "This is a research query; validate demand/intent before prioritizing publication.",
      evidenceState: entry.evidenceState,
      authoritySynergy: authority.slice(0, 3).map((item) => item.publisher),
      requiredSections: ["Direct answer / clear page purpose", "Approved business facts and differentiators", "Useful details customers need to decide", "Relevant entities/questions", "Internal links to related commercial pages", `CTA tied to ${input.business.primaryGoal || "the primary business outcome"}`],
      verification: ["Page/asset exists at the intended canonical URL", "Target intent is clearly answered", "No unsupported claims", "Internal links and CTA work", "Re-scan indexability/search evidence after publication"],
    });
  }
  if (authority.length) {
    output.push({
      id: "content_authority_linkable_asset",
      title: "Prepare one genuinely linkable local/topical resource before broad authority outreach",
      format: "linkable-resource",
      primaryIntent: "authority / referral / entity corroboration",
      targetDestination: input.business.website || "Choose a canonical site destination after architecture review",
      targetQueries: [],
      whyNow: `${authority.length} authority candidate${authority.length === 1 ? " is" : "s are"} available; a useful asset can make manual outreach more credible than asking for a link without value.`,
      evidenceState: authority.some((item) => item.evidenceState === "measured") ? "measured" : "observed",
      authoritySynergy: authority.slice(0, 6).map((item) => item.publisher),
      requiredSections: ["Original business/local expertise", "Useful information for the target audience", "Sourceable first-party facts", "Relevant internal commercial path without keyword stuffing", "Clear ownership/update date where useful"],
      verification: ["Resource is live and useful without requiring the backlink", "No fabricated claims/statistics", "Outreach is sent only to manually qualified relevant candidates", "Any placement is independently observed"],
    });
  }
  return output.slice(0, 16);
}

function completionMatrix(input: UnifiedGrowthBlueprintInput, actions: GrowthBlueprintAction[]) {
  const dossier = input.dossier;
  const research = input.researchPlan;
  const evidenceText = lower((input.evidenceClaims || []).map((item) => `${item.field} ${item.value}`).join(" "));
  const block = (key: string) => research?.blocks.find((item) => item.key === key);
  const specs: Array<{ key: GrowthBlueprintCompletionKey; label: string; blockKey?: string; observed: boolean; regex?: RegExp }> = [
    { key: "business-entity", label: "Business entity", blockKey: "business-foundation", observed: Boolean(input.business.name && input.business.category && input.business.city) },
    { key: "competitive-intelligence", label: "Competitive intelligence", blockKey: "competitors", observed: Boolean(dossier?.competitors.length) || /competitor/.test(evidenceText) },
    { key: "keyword-architecture", label: "Keyword / intent architecture", blockKey: "search-intent", observed: Boolean(dossier?.searchEvidence?.queries.length) || /keyword|query|intent/.test(evidenceText) },
    { key: "site-architecture", label: "Website architecture", blockKey: "website-blueprint", observed: Boolean(dossier?.pages.length) || /page|website|navigation/.test(evidenceText) },
    { key: "technical-seo", label: "Technical SEO", blockKey: "technical-build", observed: Boolean(dossier?.preflight.checkedPageCount) || /robots|sitemap|canonical|pagespeed|technical/.test(evidenceText) },
    { key: "local-geo", label: "Local / GEO", blockKey: "local-geo", observed: Boolean(dossier?.identity.mapsUrl || dossier?.identity.address) || /maps|gbp|local profile|entity/.test(evidenceText) },
    { key: "content-system", label: "Content system", blockKey: "content-system", observed: Boolean(dossier?.delivery.contentCount) || /content|article|faq/.test(evidenceText) },
    { key: "authority", label: "Authority / backlinks", blockKey: "authority", observed: Boolean(input.authorityTargets?.length || dossier?.delivery.authorityCount || dossier?.providerEvidence?.measuredDatasetIds.some((id) => /backlink|link-gap|referring/.test(id))) },
    { key: "measurement", label: "Measurement / outcomes", observed: /ga4|analytics|search console|outcome|booking|call|lead|revenue/.test(evidenceText) || Boolean(input.commitments?.some((c) => /measurement|analytics|outcome/.test(lower(`${c.workstream} ${c.title}`)))) },
    { key: "implementation-roadmap", label: "Implementation roadmap", blockKey: "master-plan", observed: Boolean(input.commitments?.length || research?.buildPlan && Object.values(research.buildPlan).flat().length) },
  ];
  return specs.map((spec) => {
    const relatedActions = actions.filter((action) => completionAreaMatch(spec.key, action.area));
    const researchBlock = spec.blockKey ? block(spec.blockKey) : null;
    const evidencePercent = researchBlock?.coveragePercent ?? (spec.observed ? 60 : 0);
    const readyCount = relatedActions.filter((action) => !action.blockers.length).length;
    const status = evidencePercent >= 75 && readyCount > 0 ? "blueprint-ready" : evidencePercent > 0 || relatedActions.length ? "collecting" : "not-started";
    return {
      key: spec.key,
      label: spec.label,
      observed: spec.observed || evidencePercent > 0,
      evidencePercent: clamp(evidencePercent),
      blueprintActionCount: relatedActions.length,
      readyActionCount: readyCount,
      status,
      next: relatedActions.find((action) => action.blockers.length)?.blockers[0] || relatedActions[0]?.title || (spec.observed ? "Compile the next evidence-backed implementation action." : "Collect source-bound evidence for this system."),
    } as const;
  });
}

function completionAreaMatch(key: GrowthBlueprintCompletionKey, area: GrowthBlueprintArea) {
  const map: Record<GrowthBlueprintCompletionKey, GrowthBlueprintArea[]> = {
    "business-entity": ["business-foundation"],
    "competitive-intelligence": ["competitor"],
    "keyword-architecture": ["search-intent"],
    "site-architecture": ["website", "conversion"],
    "technical-seo": ["technical"],
    "local-geo": ["local-geo"],
    "content-system": ["content"],
    authority: ["authority"],
    measurement: ["measurement"],
    "implementation-roadmap": ["business-foundation", "competitor", "search-intent", "website", "content", "local-geo", "authority", "technical", "conversion", "measurement"],
  };
  return map[key].includes(area);
}

function sourceActions(input: UnifiedGrowthBlueprintInput): GrowthBlueprintAction[] {
  const actions: GrowthBlueprintAction[] = [];
  const dossier = input.dossier;
  const commitments = input.commitments || [];
  const commitmentForArea = (area: GrowthBlueprintArea) => commitments.filter((c) => areaFor(`${c.workstream} ${c.title} ${c.description}`) === area).map((c) => c.id);
  const canonicalContext = input.canonicalActionContext || (dossier?.canonical?.state === "canonical" ? { compilerRunId: dossier.canonical.compilerRunId, nextBestActionId: dossier.canonical.nextBestActionId } : null);

  for (const canonical of input.canonicalActions || []) {
    const area = areaFor(`${canonical.actionType} ${canonical.objective} ${canonical.reason} ${canonical.target}`);
    actions.push(makeAction({
      seed: `canonical-${canonical.id}`,
      sourceType: "canonical-action",
      sourceId: canonical.id,
      title: canonical.objective || `${canonical.actionType}${canonical.target ? ` · ${canonical.target}` : ""}`,
      detail: canonical.reason,
      observed: `Canonical GrowthAction ${canonical.id} from Strategy Compiler run ${canonical.compilerRunId}.`,
      area,
      business: input.business,
      evidenceState: "calculated",
      evidenceRefs: canonical.evidenceClaimIds,
      blockers: canonical.status === "blocked"
        ? ["The current canonical GrowthAction is blocked. Resolve its canonical dependency/constraint before implementation."]
        : ["approved", "executing", "executed", "verified", "failed", "rolled-back"].includes(lower(canonical.status))
          ? [`Canonical GrowthAction status is ${canonical.status}. Do not create a second manual execution path; continue through the existing canonical handoff/workflow or recompile strategy when appropriate.`]
          : [],
      dependencies: canonical.dependencies,
      commitmentIds: commitmentForArea(area),
      mode: "governed",
      actionAuthority: "canonical-growth-action",
      canonicalGrowthActionId: canonical.id,
      compilerRunId: canonical.compilerRunId,
      canonicalStatus: canonical.status,
      canonicalPriorityScore: canonical.priorityScore,
      isCanonicalNextBest: canonical.id === canonicalContext?.nextBestActionId,
    }));
  }

  for (const finding of dossier?.findings || []) {
    const area = areaFor(`${finding.pillar} ${finding.title} ${finding.detail}`);
    actions.push(makeAction({
      seed: finding.id,
      sourceType: "finding",
      sourceId: finding.id,
      title: finding.title,
      detail: finding.detail,
      observed: finding.detail,
      area,
      business: input.business,
      evidenceState: finding.evidenceState,
      evidenceRefs: [finding.id],
      commitmentIds: commitmentForArea(area),
    }));
  }

  for (const commitment of commitments) {
    if (["completed", "cancelled"].includes(String(commitment.state))) continue;
    const area = areaFor(`${commitment.workstream} ${commitment.title} ${commitment.description}`);
    actions.push(makeAction({
      seed: `commitment-${commitment.id}`,
      sourceType: "program-or-task",
      sourceId: commitment.id,
      title: commitment.title,
      detail: commitment.description,
      observed: `Approved Growth Program commitment · ${commitment.workstream} · ${commitment.priority}.`,
      area,
      business: input.business,
      evidenceState: "calculated",
      evidenceRefs: [commitment.sourceId].filter(Boolean),
      commitmentIds: [commitment.id],
      dependencies: (() => { try { const value = JSON.parse(commitment.dependencyIdsJson || "[]"); return Array.isArray(value) ? value.map(String) : []; } catch { return []; } })(),
      blockers: commitment.state === "blocked" ? ["The Growth Program currently marks this commitment blocked; resolve the active dependency/constraint before implementation."] : [],
      mode: "assisted",
    }));
  }

  const canonicalDossier = dossier?.canonical;
  for (const task of dossier?.commands || []) {
    if (task.status === "done") continue;
    const area = areaFor(`${task.title} ${task.rationale}`);
    const canonicalTask = canonicalDossier?.state === "canonical" && Boolean(canonicalDossier.compilerRunId);
    actions.push(makeAction({
      seed: task.id,
      sourceType: canonicalTask ? "canonical-action" : "program-or-task",
      sourceId: task.id,
      title: task.title,
      detail: task.rationale,
      observed: canonicalTask ? `Canonical GrowthAction ${task.id} projected from Strategy Compiler run ${canonicalDossier?.compilerRunId || "unknown"}.` : `Existing implementation command: ${task.rationale}`,
      area,
      business: input.business,
      evidenceState: "calculated",
      evidenceRefs: canonicalTask ? [] : [task.id],
      commitmentIds: commitmentForArea(area),
      mode: canonicalTask ? "governed" : undefined,
      actionAuthority: canonicalTask ? "canonical-growth-action" : "proposal",
      canonicalGrowthActionId: canonicalTask ? task.id : "",
      compilerRunId: canonicalTask ? (canonicalDossier?.compilerRunId || "") : "",
      canonicalStatus: canonicalTask ? task.status : "",
      isCanonicalNextBest: Boolean(canonicalTask && task.id === canonicalDossier?.nextBestActionId),
    }));
  }

  for (const block of input.researchPlan?.blocks || []) {
    for (const signal of block.missingSignals.slice(0, 3)) {
      const area = areaFor(`${block.label} ${signal}`);
      actions.push(makeAction({
        seed: `${block.key}-${signal}`,
        sourceType: "research-gap",
        sourceId: block.key,
        title: `Close evidence gap: ${signal}`,
        detail: `${block.label} is not evidence-ready because “${signal}” is still missing.`,
        observed: `Research coverage for ${block.label}: ${block.coveragePercent}%. Missing: ${signal}.`,
        area,
        business: input.business,
        evidenceState: "not-measured",
        evidenceRefs: block.evidenceClaimIds,
        blockers: [`Collect source-bound evidence for ${signal}.`],
        commitmentIds: block.commitmentIds,
        mode: "guidance",
      }));
    }
  }

  // Explicit technical/local guidance from known dossier preflight/profile state.
  if (dossier) {
    if (!dossier.preflight.canonical) actions.push(makeAction({ seed: "missing-canonical", sourceType: "technical", title: "Confirm and implement canonical URL policy", detail: "No canonical URL was observed in the current dossier preflight.", area: "technical", business: input.business, evidenceState: "observed", evidenceRefs: [dossier.metadata.scanId].filter(Boolean), commitmentIds: commitmentForArea("technical") }));
    if (dossier.preflight.robotsStatus === "unavailable") actions.push(makeAction({ seed: "robots-unavailable", sourceType: "technical", title: "Verify robots.txt accessibility and directives", detail: "robots.txt is unavailable in the current dossier evidence.", area: "technical", business: input.business, evidenceState: "not-measured", blockers: ["Fetch the live robots.txt or record its HTTP state before changing it."], commitmentIds: commitmentForArea("technical") }));
    if (dossier.preflight.sitemapStatus === "unavailable") actions.push(makeAction({ seed: "sitemap-unavailable", sourceType: "technical", title: "Verify XML sitemap and Search Console submission path", detail: "A sitemap was not verified in the current dossier evidence.", area: "technical", business: input.business, evidenceState: "not-measured", blockers: ["Observe the live sitemap URL/status first."], commitmentIds: commitmentForArea("technical") }));
    if (!dossier.identity.hours) actions.push(makeAction({ seed: "hours-missing", sourceType: "local-geo", title: "Resolve missing opening-hours evidence", detail: "Working hours are not exposed in the current Maps/business dossier facts.", area: "local-geo", business: input.business, evidenceState: "not-measured", blockers: ["Confirm owner-approved opening hours and the current public Maps/website values."], commitmentIds: commitmentForArea("local-geo") }));
    if (!dossier.identity.mapsWebsite && input.business.website) actions.push(makeAction({ seed: "maps-website-gap", sourceType: "local-geo", title: "Check Google Maps website field against the canonical business website", detail: "The business has a website record, but the Maps website field was not exposed in the current dossier.", area: "local-geo", business: input.business, evidenceState: "not-measured", blockers: ["Open the live Maps/GBP profile and confirm the current website field."], commitmentIds: commitmentForArea("local-geo") }));
  }

  return actions;
}

function keywordActions(keywords: GrowthBlueprintKeywordEntry[], input: UnifiedGrowthBlueprintInput): GrowthBlueprintAction[] {
  return keywords.slice(0, 12).map((entry) => makeAction({
    seed: entry.id,
    sourceType: "keyword",
    sourceId: entry.id,
    title: `Map “${entry.keyword}” to one useful destination`,
    detail: `${entry.intent} intent · recommended asset: ${entry.recommendedAsset} · destination: ${entry.destination}.`,
    observed: `${entry.keyword} · ${entry.evidenceState}${entry.searchVolume == null ? " · search volume unavailable" : ` · measured search volume ${entry.searchVolume}`}${entry.currentPosition ? ` · current position/label ${entry.currentPosition}` : ""}.`,
    area: "search-intent",
    business: input.business,
    evidenceState: entry.evidenceState,
    evidenceRefs: entry.evidenceRefs,
    blockers: entry.evidenceState === "not-measured" ? ["Validate demand/intent with observed or provider-measured evidence before treating this as a publication priority."] : [],
    commitmentIds: (input.commitments || []).filter((c) => /search|keyword|content|seo|website/.test(lower(`${c.workstream} ${c.title}`))).map((c) => c.id),
    mode: "assisted",
  }));
}

function authorityActions(authority: GrowthBlueprintAuthorityOpportunity[], input: UnifiedGrowthBlueprintInput): GrowthBlueprintAction[] {
  return authority.slice(0, 12).map((item) => makeAction({
    seed: item.id,
    sourceType: "authority",
    sourceId: item.id,
    title: `Qualify authority opportunity: ${item.publisher}`,
    detail: `${item.relevance} Recommended content angle: ${item.contentAngle}`,
    observed: `${item.publisher} · ${item.source} · ${item.evidenceState}.`,
    area: "authority",
    business: input.business,
    evidenceState: item.evidenceState,
    sourceUrls: [item.url],
    blockers: /candidate|manual review|required/i.test(item.relevance) ? ["Manual topical/local/editorial qualification is required before outreach."] : [],
    commitmentIds: (input.commitments || []).filter((c) => /authority|backlink|citation|partner|outreach/.test(lower(`${c.workstream} ${c.title}`))).map((c) => c.id),
    mode: "guidance",
  }));
}

function dedupeActions(actions: GrowthBlueprintAction[]) {
  const seen = new Map<string, GrowthBlueprintAction>();
  for (const action of actions) {
    const key = `${action.area}:${lower(action.title)}`;
    const existing = seen.get(key);
    if (!existing) seen.set(key, action);
    else if (action.actionAuthority === "canonical-growth-action" && existing.actionAuthority !== "canonical-growth-action") seen.set(key, action);
    else if (action.isCanonicalNextBest && !existing.isCanonicalNextBest) seen.set(key, action);
    else if (existing.evidenceConfidence === "low" && action.evidenceConfidence !== "low") seen.set(key, action);
  }
  return [...seen.values()];
}

function actionScore(action: GrowthBlueprintAction) {
  const authority = action.isCanonicalNextBest ? 1000 : action.actionAuthority === "canonical-growth-action" ? 500 : 0;
  const deterministicPriority = action.canonicalPriorityScore == null ? 0 : Math.max(0, Math.min(100, action.canonicalPriorityScore)) * 3;
  const priority = action.priority === "P0" ? 50 : action.priority === "P1" ? 30 : 10;
  const confidence = action.evidenceConfidence === "high" ? 20 : action.evidenceConfidence === "medium" ? 10 : 0;
  const ready = action.blockers.length ? -15 : 15;
  const outcome = ["conversion", "measurement", "website", "technical", "local-geo"].includes(action.area) ? 8 : 3;
  return authority + deterministicPriority + priority + confidence + ready + outcome;
}

function mondayMorningProjection(
  input: UnifiedGrowthBlueprintInput,
  actions: GrowthBlueprintAction[],
  evidenceCoveragePercent: number,
  compiledAt: string,
): UnifiedGrowthBlueprint["mondayMorning"] {
  const twin = valueRecord(input.canonicalTwin);
  const strategy = valueRecord(twin.strategy);
  const monitoring = valueRecord(twin.monitoring);
  const marketMemorySource = valueRecord(twin.marketMemory);
  const formalVerification = valueRecord(twin.verification);
  const opportunities = (Array.isArray(strategy.opportunities) ? strategy.opportunities : [])
    .map(valueRecord)
    .filter((row) => row.id)
    .sort((a, b) => numberOrZero(b.priorityScore) - numberOrZero(a.priorityScore) || numberOrZero(b.opportunityScore) - numberOrZero(a.opportunityScore));

  const claimById = new Map((input.evidenceClaims || []).map((claim) => [claim.claimId, claim]));
  const observedLike = (claimId: string) => {
    const claim = claimById.get(claimId);
    if (!claim) return false;
    const provenance = lower(claim.provenance);
    const quality = lower(claim.qualityState);
    if (["calculated", "ai-inference", "unknown"].includes(provenance)) return false;
    if (["unknown", "conflicted"].includes(quality)) return false;
    return true;
  };

  const observedRefsFor = (refs: string[]) => uniq(refs.filter(observedLike));
  const priorityByActionId = new Map(opportunities.map((row) => [String(valueRecord(row.action).id || ""), numberOrZero(row.priorityScore)]));
  const canonicalActions = actions
    .filter((action) => action.actionAuthority === "canonical-growth-action")
    .map((action) => ({ action, observedRefs: observedRefsFor(action.evidenceRefs) }));
  const eligible = canonicalActions
    .filter(({ action, observedRefs }) => action.blockers.length === 0 && observedRefs.length > 0)
    .sort((a, b) => Number(b.action.isCanonicalNextBest) - Number(a.action.isCanonicalNextBest) || (priorityByActionId.get(b.action.canonicalGrowthActionId) || b.action.canonicalPriorityScore || 0) - (priorityByActionId.get(a.action.canonicalGrowthActionId) || a.action.canonicalPriorityScore || 0) || a.action.title.localeCompare(b.action.title));
  const excludedWithoutObservedEvidence = canonicalActions.filter(({ observedRefs }) => observedRefs.length === 0).length;

  const topProblems = opportunities.slice(0, 3).map((row) => {
    const action = valueRecord(row.action);
    return {
      id: `mm_problem_${String(row.id)}`,
      opportunityId: String(row.id),
      title: normalize(row.problem) || normalize(row.title) || "Evidence-backed growth problem",
      detail: normalize(row.reason) || normalize(row.objective) || "See canonical opportunity evidence.",
      category: normalize(row.category) || "growth",
      priorityScore: numberOrZero(row.priorityScore),
      evidenceRefs: uniq(Array.isArray(action.evidenceClaimIds) ? action.evidenceClaimIds.map(String) : []),
      truthClass: "CALCULATED" as const,
    };
  });

  const topOpportunities = opportunities.slice(0, 3).map((row) => {
    const action = valueRecord(row.action);
    const expected = valueRecord(row.expectedValue);
    const hasExpected = Number.isFinite(Number(expected.low)) || Number.isFinite(Number(expected.high)) || normalize(expected.basis);
    return {
      id: `mm_opportunity_${String(row.id)}`,
      opportunityId: String(row.id),
      title: normalize(row.title) || normalize(row.objective) || "Evidence-backed opportunity",
      reason: normalize(row.reason) || normalize(row.problem),
      category: normalize(row.category) || "growth",
      priorityScore: numberOrZero(row.priorityScore),
      opportunityScore: numberOrZero(row.opportunityScore),
      expectedValue: hasExpected ? {
        low: Number.isFinite(Number(expected.low)) ? Number(expected.low) : null,
        high: Number.isFinite(Number(expected.high)) ? Number(expected.high) : null,
        currency: normalize(expected.currency),
        basis: normalize(expected.basis),
      } : null,
      evidenceRefs: uniq(Array.isArray(action.evidenceClaimIds) ? action.evidenceClaimIds.map(String) : []),
      truthClass: "CALCULATED" as const,
    };
  });

  const thisWeekActions = eligible.slice(0, 5).map(({ action, observedRefs }) => {
    const actionId = action.canonicalGrowthActionId || action.id;
    const verificationMatches = normalize(formalVerification.actionId) === actionId;
    const rawVerificationStatus = verificationMatches ? lower(formalVerification.status) : "";
    const verificationState = verificationMatches && monitoring.verificationRegressed === true
      ? "regressed"
      : rawVerificationStatus === "verified"
        ? "verified"
        : rawVerificationStatus === "failed"
          ? "failed"
          : rawVerificationStatus === "inconclusive"
            ? "inconclusive"
            : verificationMatches && rawVerificationStatus
              ? "pending"
              : "not-run";
    return {
      id: `mm_action_${actionId}`,
      canonicalGrowthActionId: actionId,
      title: action.title,
      why: action.why,
      areaLabel: action.areaLabel,
      priorityScore: action.canonicalPriorityScore ?? priorityByActionId.get(action.canonicalGrowthActionId) ?? 0,
      status: action.canonicalStatus || "ready",
      evidenceConfidence: action.evidenceConfidence,
      evidenceRefs: action.evidenceRefs,
      observedEvidenceRefs: observedRefs,
      verification: action.verification,
      verificationState: verificationState as "verified" | "failed" | "inconclusive" | "pending" | "regressed" | "not-run",
      verifiedAt: verificationMatches && normalize(formalVerification.checkedAt) ? normalize(formalVerification.checkedAt) : null,
      truthClass: "CALCULATED" as const,
    };
  });

  const monitoringChanges = (Array.isArray(monitoring.changes) ? monitoring.changes : []).map(valueRecord);
  const hasHistoricalMonitoring = Boolean(normalize(monitoring.runId) && normalize(monitoring.previousRunId));
  const movement: UnifiedGrowthBlueprint["mondayMorning"]["movement"] = hasHistoricalMonitoring ? {
    truthClass: "CALCULATED",
    state: "measured-delta",
    runId: normalize(monitoring.runId),
    previousRunId: normalize(monitoring.previousRunId),
    changeCount: numberOrZero(monitoring.changeCount),
    regressionCount: numberOrZero(monitoring.regressionCount),
    recoveryCount: numberOrZero(monitoring.recoveryCount),
    verificationRegressed: monitoring.verificationRegressed === true,
    items: monitoringChanges.slice(0, 12).map((change, index) => ({
      id: normalize(change.id) || `monitoring_change_${index + 1}`,
      source: normalize(change.source),
      field: normalize(change.field),
      changeType: normalize(change.changeType),
      severity: normalize(change.severity),
      note: normalize(change.note),
    })),
    message: numberOrZero(monitoring.changeCount) > 0
      ? `${numberOrZero(monitoring.changeCount)} monitored change(s) since the previous dated run · ${numberOrZero(monitoring.regressionCount)} regression(s) · ${numberOrZero(monitoring.recoveryCount)} recovery event(s).`
      : "A second dated monitoring run completed with no material monitored changes. No-movement is measured, not inferred.",
  } : {
    truthClass: "NOT_MEASURED",
    state: "awaiting-delta-history",
    message: normalize(monitoring.runId)
      ? "The first monitoring baseline exists. Movement remains NOT_MEASURED until a second dated monitoring run completes."
      : "Movement remains NOT_MEASURED until two dated monitoring observations exist.",
  };

  const localMemory = valueRecord(marketMemorySource.localHistory);
  const privateMemory = valueRecord(marketMemorySource.privateLearning);
  const categoryMemory = valueRecord(marketMemorySource.categoryMemory);
  const currentActionMemory = valueRecord(marketMemorySource.currentActionMemory);
  const memoryReadiness = normalize(marketMemorySource.readiness) || "empty";
  const marketMemory: UnifiedGrowthBlueprint["mondayMorning"]["marketMemory"] = {
    truthClass: memoryReadiness === "empty" ? "NOT_MEASURED" : "CALCULATED",
    readiness: memoryReadiness,
    localTrend: normalize(localMemory.trend) || "not-measured",
    monitoringRunCount: numberOrZero(localMemory.runCount),
    privateLearningRecordCount: numberOrZero(privateMemory.recordCount),
    eligibleCategoryPatternCount: numberOrZero(categoryMemory.eligiblePatternCount),
    currentActionMemoryStatus: normalize(currentActionMemory.status) || "no-memory-match",
    currentActionPatternScore: currentActionMemory.exactPatternScore == null || !Number.isFinite(Number(currentActionMemory.exactPatternScore)) ? null : Number(currentActionMemory.exactPatternScore),
    message: memoryReadiness === "empty"
      ? "Market Memory has no dated local history or eligible outcome pattern yet. Nothing is inferred to fill the gap."
      : `Market Memory: ${numberOrZero(localMemory.runCount)} private monitoring run(s), ${numberOrZero(privateMemory.recordCount)} private verified outcome record(s), ${numberOrZero(categoryMemory.eligiblePatternCount)} anonymity-qualified category pattern(s). Memory is advisory and does not change canonical action priority.`,
  };

  return {
    schemaVersion: 1,
    projectionVersion: "rc28-v1",
    compiledAt,
    businessId: input.business.id,
    businessName: input.business.name,
    evidenceCoveragePercent: clamp(evidenceCoveragePercent),
    researchCompletenessLabel: `${clamp(evidenceCoveragePercent)}% canonical evidence coverage`,
    topProblems,
    topOpportunities,
    thisWeekActions,
    movement,
    marketMemory,
    recommendationGate: {
      law: "L20",
      eligibleCanonicalActionCount: eligible.length,
      excludedWithoutObservedEvidence,
      boundary: "No Monday Morning action is shown unless it is an existing canonical GrowthAction and at least one of its evidence references resolves to non-calculated source evidence. Proposals remain analysis only until the Strategy Compiler materializes them.",
    },
    boundary: "Monday Morning is a disposable presentation projection over canonical Strategy Compiler opportunities, canonical GrowthActions, canonical evidence, formal verification receipts, the existing Monitoring Engine and rc.28 Market Memory. Market Memory is advisory context only: it cannot reprioritize, authorize or execute an action, and historical association does not establish causality.",
  };
}

function canonicalHints(input: UnifiedGrowthBlueprintInput) {
  const twin = valueRecord(input.canonicalTwin);
  const search = valueRecord(twin.search);
  const performance = valueRecord(twin.performance);
  const lab = valueRecord(performance.lab);
  const entity = valueRecord(twin.entity);
  const external = valueRecord(twin.external);
  const externalRun = valueRecord(external.run);
  const measuredDatasetIds = Array.isArray(externalRun.measuredDatasetIds)
    ? externalRun.measuredDatasetIds.map(normalize).filter(Boolean)
    : [];
  const hints: string[] = [];
  if (search.property) hints.push(`Search Console property observed: ${normalize(search.property)}`);
  if (lab.status) hints.push(`Performance lab status: ${normalize(lab.status)}`);
  if (entity.counts) hints.push(`Entity consistency counts available: ${JSON.stringify(entity.counts)}`);
  if (measuredDatasetIds.length) hints.push(`External measured datasets: ${measuredDatasetIds.join(", ")}`);
  return hints;
}

export function compileUnifiedGrowthBlueprint(input: UnifiedGrowthBlueprintInput): UnifiedGrowthBlueprint {
  const compiledAt = input.compiledAt || new Date().toISOString();
  const keywords = searchRows(input.dossier);
  const authority = authorityRows(input);
  const actions = dedupeActions([
    ...sourceActions(input),
    ...keywordActions(keywords, input),
    ...authorityActions(authority, input),
  ]).sort((a, b) => actionScore(b) - actionScore(a) || a.title.localeCompare(b.title));
  const content = contentRecommendations(keywords, authority, input);
  const matrix = completionMatrix(input, actions);
  const canonicalCompilerRunId = input.canonicalActionContext?.compilerRunId || (input.dossier?.canonical?.state === "canonical" ? input.dossier.canonical.compilerRunId : "");
  const canonicalNextBestActionId = input.canonicalActionContext?.nextBestActionId || (input.dossier?.canonical?.state === "canonical" ? input.dossier.canonical.nextBestActionId : "");
  const canonicalMode = Boolean(canonicalCompilerRunId);
  const operationalActions = canonicalMode ? actions.filter((item) => item.actionAuthority === "canonical-growth-action") : actions;
  const proposalActions = actions.filter((item) => item.actionAuthority === "proposal");
  const nextActions = operationalActions.filter((item) => item.blockers.length === 0 && (item.actionAuthority !== "canonical-growth-action" || item.evidenceRefs.length > 0)).slice(0, 5);
  const blockedNext = operationalActions.filter((item) => item.blockers.length > 0).slice(0, 5);
  const readySystems = matrix.filter((item) => item.status === "blueprint-ready").length;
  const evidenceCoveragePercent = input.researchPlan?.evidenceCoveragePercent ?? input.dossier?.metadata.coveragePercent ?? 0;
  const mondayMorning = mondayMorningProjection(input, actions, evidenceCoveragePercent, compiledAt);

  return {
    schemaVersion: 1,
    modeVersion: UNIFIED_GROWTH_BLUEPRINT_VERSION,
    compiledAt,
    businessId: input.business.id,
    businessName: input.business.name,
    primaryOutcome: normalize(input.business.primaryGoal) || "qualified business outcomes",
    evidenceCoveragePercent: clamp(evidenceCoveragePercent),
    summary: {
      blueprintActionCount: actions.length,
      readyActionCount: actions.filter((item) => !item.blockers.length).length,
      blockedActionCount: actions.filter((item) => item.blockers.length > 0).length,
      completionSystemsReady: readySystems,
      completionSystemsTotal: matrix.length,
      keywordCount: keywords.length,
      authorityOpportunityCount: authority.length,
      contentRecommendationCount: content.length,
    },
    completionMatrix: matrix,
    actionAuthority: {
      mode: canonicalMode ? "canonical" : "compatibility-fallback",
      compilerRunId: canonicalCompilerRunId,
      nextBestActionId: canonicalNextBestActionId,
      canonicalActionCount: actions.filter((item) => item.actionAuthority === "canonical-growth-action").length,
      proposalCount: proposalActions.length,
      boundary: canonicalMode
        ? "Only GrowthActions from the latest Strategy Compiler run are executable/operational. Blueprint, Zero-Budget and AI rows remain proposal or presentation layers unless they resolve to one of those canonical GrowthActions."
        : "No current canonical Strategy Compiler run is available. Historical Blueprint manual behavior remains enabled only as an explicit compatibility fallback.",
    },
    nextActions,
    blockedNext,
    proposalActions,
    actions,
    keywords,
    authorityOpportunities: authority,
    contentRecommendations: content,
    mondayMorning,
    canonicalHints: canonicalHints(input),
    rankingBoundary: "The Blueprint may maximize evidence-backed completeness, usefulness, entity clarity, technical quality, content relevance and legitimate authority work. It cannot guarantee #1 Google rankings, traffic, revenue or AI visibility. Rankings/search metrics remain diagnostic evidence, not the business objective.",
    modeGuide: {
      guidance: "Exact what/where/why/how manual instructions. No external mutation.",
      assisted: "Growth OS may prepare drafts/specifications/assets for manual application. No external mutation from Blueprint mode.",
      governed: "A Program-bound item may later be handed to the existing canonical GrowthAction → Policy/Approval → Workflow chain. Blueprint itself never executes it.",
    },
    boundary: UNIFIED_GROWTH_BLUEPRINT_BOUNDARY,
  };
}
