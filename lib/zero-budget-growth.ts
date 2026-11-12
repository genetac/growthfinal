import {keywordPageIntent} from "./keyword-page-map.ts";
import { localKeywordSeeds } from "./local-search-scope.ts";
import type {
  AIRouterSummary,
  IntegrationState,
  Business,
  EvidenceState,
  ProviderConnectionSummary,
  UnifiedGrowthBlueprint,
  ZeroBudgetAIEnrichment,
  ZeroBudgetAuthorityResearchPath,
  ZeroBudgetConnectionRoadmapItem,
  ZeroBudgetGrowthPlan,
  ZeroBudgetKeywordOpportunity,
} from "./types";

export const ZERO_BUDGET_GROWTH_VERSION = "ZB1-v1" as const;
export const ZERO_BUDGET_AI_ACTIVITY = "zero-budget.ai-enrichment.v1";
export const ZERO_BUDGET_BOUNDARY =
  "Zero-Budget Mode creates evidence-bound hypotheses, research paths and implementation priorities from public/owner-approved evidence. It never invents keyword volume, difficulty, ranking, traffic, backlink totals, authority metrics, revenue or competitor performance. Those remain unavailable until an authorized/measured source supplies them.";

type EvidenceInput = {
  claimId: string;
  field: string;
  value: string;
  provider: string;
  sourceUrl: string;
  observedAt: string;
  confidence?: number;
};

export type ZeroBudgetGrowthInput = {
  business: Business;
  blueprint: UnifiedGrowthBlueprint | null;
  evidence: EvidenceInput[];
  providerConnections: ProviderConnectionSummary[];
  aiRouter: AIRouterSummary;
  primaryAI?:{providerLabel:string;model:string;status:string}|null;
  integrations?:IntegrationState[];
  latestAI?: ZeroBudgetAIEnrichment | null;
  generatedAt?: string;
};

const clean = (value: unknown, limit = 500) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);
const lower = (value: unknown) => clean(value).toLowerCase();
const uniq = <T,>(items: T[]) => [...new Set(items)];
const slug = (value: string) => lower(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "item";
const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));

function intentFor(keyword: string) {
  const value = lower(keyword);
  if (/book|booking|reserve|reservation|order|buy|quote|price|cost|appointment|contact|hire|rent|shop|menu|event|wedding|party|corporate|service|near me|meniu|rezervaci|staliuko/.test(value)) return "commercial / transactional";
  if (/best|top|review|compare|vs|recommend|geriaus|atsiliep|palygin/.test(value)) return "comparison / consideration";
  if (/how|what|why|guide|tips|ideas|when|where|^kur |^kaip /.test(value)) return "informational";
  if (/near|local|city|maps/.test(value)) return "local discovery";
  return "category / discovery";
}

function assetFor(keyword: string, intent: string) {
  const value = lower(`${keyword} ${intent}`);
  if (/event|wedding|party|corporate/.test(value)) return "dedicated event / booking landing page";
  if (/menu|product|service|treatment|offer/.test(value)) return "commercial service/product page";
  if (/best|compare|review/.test(value)) return "decision-support guide / proof page";
  if (/how|what|why|guide|tips|ideas/.test(value)) return "useful guide / FAQ / article";
  if (/local|near|city/.test(value)) return "local landing page with entity/location proof";
  return "dedicated intent page or supporting content";
}


export type LocalKeywordInput = {
  business: Pick<Business, 'name' | 'category' | 'city' | 'country'>;
  blueprint: {keywords:Array<Pick<UnifiedGrowthBlueprint['keywords'][number], 'keyword'|'source'|'evidenceState'|'evidenceRefs'>>} | null;
  evidence: EvidenceInput[];
};

function phraseCandidates(input: LocalKeywordInput) {
  const rows: Array<{ keyword: string; source: string; evidenceState: EvidenceState; evidenceRefs: string[] }> = [];
  const business = input.business;
  const category = clean(business.category, 100);
  const city = clean(business.city, 100);
  const name = clean(business.name, 120);

  const add = (keyword: string, source: string, evidenceState: EvidenceState, evidenceRefs: string[] = []) => {
    const value = clean(keyword, 160).normalize('NFC').toLowerCase().replace(/^[\s"'“”]+|[\s"'“”]+$/g, "");
    if (!value || value.length < 3 || value.split(/\s+/).length > 10) return;
    rows.push({ keyword: value, source, evidenceState, evidenceRefs });
  };

  for (const item of input.blueprint?.keywords || []) {
    add(item.keyword, item.source || "existing-blueprint", item.evidenceState, item.evidenceRefs);
  }

  for (const claim of input.evidence) {
    if (/^\s*[\[{]/.test(claim.value)||/^(strategy|market)\./i.test(claim.field)) continue;
    if (!/(query|keyword|search|service|product|offer|menu|heading|title|h1|h2|category|customer language|review language)/i.test(`${claim.field} ${claim.provider}`)) continue;
    const parts = clean(claim.value, 900).split(/[\n|•;]+|\s+·\s+/).map((part) => clean(part, 160)).filter(Boolean);
    for (const part of parts.slice(0, 8)) add(part, `observed:${claim.provider}`, "observed", [claim.claimId]);
  }

  for (const phrase of localKeywordSeeds(business)) add(phrase, "business-category+market", "calculated");
  if (category && !/^(maps discovery|unknown|local business)$/i.test(category) && !/^(lt|lietuva|lithuania)$/i.test(business.country.trim())) {
    add(category, "business-category", "calculated");
    if (city) {
      add(`${category} ${city}`, "business-category+market", "calculated");
      add(`best ${category} ${city}`, "zero-budget-query-pattern", "calculated");
      add(`${category} near ${city}`, "zero-budget-query-pattern", "calculated");
      add(`${category} reviews ${city}`, "zero-budget-query-pattern", "calculated");
    }
  }
  if (name) add(name, "business-brand", "observed");

  return rows;
}

function scoreKeyword(input: { keyword: string; source: string; evidenceState: EvidenceState; business: LocalKeywordInput['business'] }) {
  const keyword = lower(input.keyword);
  const categoryTerms = lower(input.business.category).split(/\s+/).filter((term) => term.length > 2);
  const city = lower(input.business.city);
  const categoryMatch = categoryTerms.some((term) => keyword.includes(term));
  const businessFit = categoryMatch ? 25 : input.source.startsWith("observed:") ? 22 : 14;
  const commercialIntent = /book|booking|reserve|reservation|order|buy|quote|price|appointment|contact|hire|rent|menu|event|wedding|party|service|product/.test(keyword) ? 20 : /best|review|compare|near/.test(keyword) ? 14 : 8;
  const evidenceStrength = input.evidenceState === "measured" ? 20 : input.evidenceState === "observed" ? 18 : 10;
  const localRelevance = city && keyword.includes(city) ? 10 : 5;
  const gapPotential = /best|review|event|service|product|menu|book|reservation|quote|guide|how|what/.test(keyword) ? 15 : 9;
  const clarity = input.keyword.split(/\s+/).length >= 2 ? 10 : 6;
  return {
    score: clamp(businessFit + commercialIntent + evidenceStrength + localRelevance + gapPotential + clarity),
    breakdown: { businessFit, commercialIntent, evidenceStrength, localRelevance, gapPotential, clarity },
  };
}

export function compileLocalKeywordOpportunities(input: LocalKeywordInput): ZeroBudgetKeywordOpportunity[] {
  const seen = new Set<string>();
  const output: ZeroBudgetKeywordOpportunity[] = [];
  for (const row of phraseCandidates(input)) {
    const key = lower(row.keyword);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const intent = intentFor(row.keyword);
    const scored = scoreKeyword({ ...row, business: input.business });
    output.push({
      id: `zb_kw_${slug(row.keyword)}`,
      keyword: row.keyword,
      intent,
      source: row.source,
      evidenceState: row.evidenceState,
      opportunityScore: scored.score,
      scoreBreakdown: scored.breakdown,
      destination: keywordPageIntent(row.keyword,input.business).destination,
      recommendedAsset: assetFor(row.keyword, intent),
      why: `Opportunity score combines business fit, intent, evidence strength, local relevance, likely content gap and query clarity. It is not search volume or ranking difficulty.`,
      searchVolume: null,
      currentPosition: null,
      evidenceRefs: row.evidenceRefs,
      measurementStatus: "unmeasured",
    });
  }
  return output.sort((a, b) => b.opportunityScore - a.opportunityScore || a.keyword.localeCompare(b.keyword)).slice(0, 30);
}

function googleSearchUrl(query: string) {
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

function authorityPaths(input: ZeroBudgetGrowthInput): ZeroBudgetAuthorityResearchPath[] {
  const business = input.business;
  const city = clean(business.city, 100);
  const country = clean(business.country, 100);
  const category = clean(business.category, 120);
  const market = [city, country].filter(Boolean).join(" ");
  const specs = [
    { key: "local-directories", label: "Local directories & citations", query: `${market} ${category} directory`, why: "Find legitimate local/business directories where accurate entity facts may be useful.", asset: "canonical business listing / NAP / website" },
    { key: "tourism-guides", label: "Tourism & local guides", query: `${city} tourism ${category}`, why: "Find visitor/local-guide resources that may legitimately reference relevant businesses.", asset: "useful local experience / destination page" },
    { key: "local-media", label: "Local media & editorial", query: `${city} ${category} news guide`, why: "Find active local publications and editorial resources before proposing a real story or useful resource.", asset: "original local story / expertise / event / guide" },
    { key: "industry", label: "Industry associations", query: `${country} ${category} association directory`, why: "Find relevant industry bodies, associations and member/resource pages.", asset: "membership/resource/profile only where legitimate" },
    { key: "partners", label: "Partners & suppliers", query: `${city} ${category} partners suppliers`, why: "Find complementary businesses and partnership/resource opportunities rather than bulk-link schemes.", asset: "partner/resource page with genuine reciprocal business value" },
    { key: "events", label: "Events & community", query: `${city} events ${category}`, why: "Find community/event calendars or organizers where the business genuinely participates or contributes.", asset: "event / venue / community resource" },
  ];
  return specs.filter((item) => clean(item.query).length > 5).map((item, index) => ({
    id: `zb_auth_${item.key}`,
    label: item.label,
    searchQuery: clean(item.query, 220),
    searchUrl: googleSearchUrl(item.query),
    opportunityScore: clamp(72 - index * 4 + (city ? 8 : 0) + (category ? 5 : 0)),
    evidenceState: "calculated",
    why: item.why,
    targetAsset: item.asset,
    qualificationChecklist: [
      "Open the real source and confirm it is active and legitimate.",
      "Check topical/local relevance and whether the audience overlaps with the business.",
      "Confirm a public editorial, listing, membership or partnership route exists.",
      "Reject paid-link networks, irrelevant guest-post farms and unverifiable placements.",
      "Only mark a backlink/citation as earned after the exact live placement URL is observed.",
    ],
    status: "research-path-only",
  }));
}

function connectionStatus(connections: ProviderConnectionSummary[], providerId: string) {
  const rows = connections.filter((row) => row.providerId === providerId);
  if (rows.some((row) => row.status === "connected")) return "connected" as const;
  if (rows.some((row) => row.status === "error")) return "needs-attention" as const;
  return "not-connected" as const;
}

function roadmap(input: ZeroBudgetGrowthInput): ZeroBudgetConnectionRoadmapItem[] {
  const aiRoute = input.aiRouter.routes.find((row) => row.enabled && row.status === "connected" && row.hasCredential) || null;
  const aiConnection=input.primaryAI!==undefined?(input.primaryAI?.status==='connected'?input.primaryAI:null):aiRoute;
  const nativeStatus=(id:string)=>{const row=input.integrations?.find(item=>item.id===id);return row?.lastCheck?.status==='connected'?'connected' as const:row?.configured?'available' as const:connectionStatus(input.providerConnections,id);};
  const item = (value: ZeroBudgetConnectionRoadmapItem) => value;
  return [
    item({ id: "public-scout", label: "Growth OS public research", tier: "free-now", status: "available", when: "Now", why: "Collects public website evidence and creates plans. Maps observations and local comparisons use a configured standalone collector or explicit Places fallback.", unlocks: ["evidence-backed gaps", "competitor observations", "public business facts", "technical/content opportunities"], requirement: "No paid API.", evidenceImpact: "Observed/calculated public evidence; no hidden traffic/rank metrics." }),
    item({ id: "deepseek", label: aiConnection ? `${aiConnection.providerLabel} · ${aiConnection.model}` : "Optional AI engine", tier: "free-now", status: aiConnection ? "connected" : "not-connected", when: "Now", why: "Clusters and expands evidence-backed keyword/content/authority hypotheses and prepares drafts without purchasing SEO datasets.", unlocks: ["intent clustering", "content/page briefs", "competitor-gap reasoning", "outreach drafts", "90-day narrative"], requirement: "A verified primary AI connection for the dossier. Provider account usage charges apply.", evidenceImpact: "AI-derived recommendations only. A model cannot turn missing SEO metrics into measured facts." }),
    item({ id: "pagespeed", label: "PageSpeed + CrUX", tier: "free-now", status: nativeStatus("pagespeed"), when: "Now / when a website exists", why: "Adds real Lighthouse lab measurements and available Chrome UX field performance without a paid SEO subscription.", unlocks: ["mobile performance evidence", "LCP/INP/CLS when CrUX has data", "technical prioritization"], requirement: "Public website and configured API keys for the implemented collectors; provider quotas and site eligibility apply.", evidenceImpact: "Measured technical/performance data when returned." }),
    item({ id: "search-console", label: "Google Search Console", tier: "client-free", status: connectionStatus(input.providerConnections, "search-console"), when: "After client authorization", why: "Replaces keyword assumptions with the site’s real Google query/page performance.", unlocks: ["queries", "clicks", "impressions", "CTR", "average position", "index/search diagnostics"], requirement: "Business owner authorization to the correct Search Console property.", evidenceImpact: "First-party measured Google Search performance." }),
    item({ id: "ga4", label: "Google Analytics 4", tier: "client-free", status: connectionStatus(input.providerConnections, "ga4"), when: "After client authorization", why: "Shows what users do after arriving and connects visibility work to actual sessions and key events.", unlocks: ["sessions", "active users", "landing-page behavior", "key events / conversions"], requirement: "Business owner authorization to the correct GA4 property.", evidenceImpact: "First-party measured site/user outcome evidence." }),
    item({ id: "business-profile", label: "Google Business Profile", tier: "client-free", status: connectionStatus(input.providerConnections, "business-profile"), when: "After client authorization", why: "Adds owner-authorized local profile performance and search-discovery evidence for businesses you are allowed to manage.", unlocks: ["local profile performance", "Maps/Search discovery signals", "profile management workflow"], requirement: "Owner/delegated authorization and Google Business Profile API eligibility/policy compliance.", evidenceImpact: "Authorized local-profile evidence; not public scraping." }),
    item({ id: "dataforseo", label: "DataForSEO", tier: "paid-later", status: nativeStatus("dataforseo"), when: "When revenue/credits justify deeper measurement", why: "Adds scalable keyword demand, SERP, local and backlink datasets to quantify opportunities already discovered in Zero-Budget Mode.", unlocks: ["search volume", "live SERP datasets", "backlink/referring-domain datasets", "larger competitor research"], requirement: "Paid credentials/credits; run only bounded queries.", evidenceImpact: "Measured third-party datasets; still not a guarantee of future rankings or revenue." }),
    item({ id: "seo-suite", label: "Ahrefs / Semrush / Moz alternatives", tier: "paid-later", status: "optional", when: "Only if an agency already uses one", why: "Catalog options only. Growth OS currently has no dataset executor for these providers.", unlocks: [], requirement: "A server-owned adapter must be implemented before API credentials can produce data.", evidenceImpact: "No measurements are supplied by these catalog entries." }),
  ];
}

export function compileZeroBudgetGrowthPlan(input: ZeroBudgetGrowthInput): ZeroBudgetGrowthPlan {
  const keywords = compileLocalKeywordOpportunities(input);
  const authorityResearch = authorityPaths(input);
  const topActions = [
    ...keywords.slice(0, 5).map((row) => ({ id: `zb_action_${row.id}`, priority: "P1" as const, actionAuthority: "proposal" as const, area: "Search & content", title: `Validate and map “${row.keyword}”`, why: `${row.intent}; opportunity score ${row.opportunityScore}/100. ${row.recommendedAsset}.`, firstStep: `Confirm destination ownership and inspect current Google/competitor evidence before publishing.` })),
    ...authorityResearch.slice(0, 3).map((row) => ({ id: `zb_action_${row.id}`, priority: "P2" as const, actionAuthority: "proposal" as const, area: "Authority", title: `Research ${row.label.toLowerCase()}`, why: row.why, firstStep: `Open the research path and record only real qualified publisher candidates.` })),
  ].slice(0, 8);
  return {
    schemaVersion: 1,
    modeVersion: ZERO_BUDGET_GROWTH_VERSION,
    generatedAt: input.generatedAt || new Date().toISOString(),
    businessId: input.business.id,
    businessName: input.business.name,
    mode: "zero-budget",
    summary: {
      keywordOpportunities: keywords.length,
      authorityResearchPaths: authorityResearch.length,
      freeNowConnections: roadmap(input).filter((row) => row.tier === "free-now").length,
      clientFreeConnections: roadmap(input).filter((row) => row.tier === "client-free").length,
      paidLaterConnections: roadmap(input).filter((row) => row.tier === "paid-later").length,
    },
    keywords,
    authorityResearch,
    topActions,
    connectionRoadmap: roadmap(input),
    aiEnrichment: input.latestAI || null,
    clientNarrative: {
      currentValue: `Growth OS can identify and prioritize public visibility, content, entity, conversion and authority opportunities for ${input.business.name} without buying keyword/backlink datasets.`,
      nextValue: "Owner-authorized Google sources convert hypotheses into first-party measurements, while optional paid research providers later add broader market quantification.",
      promiseBoundary: "The plan explains what to improve and what to measure next; it does not promise rankings, traffic, backlinks or revenue.",
    },
    boundary: ZERO_BUDGET_BOUNDARY,
  };
}
