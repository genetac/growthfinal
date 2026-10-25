import type { Business, MobileOperatorAccessItem, SeoGeoMasterPlan, UnifiedGrowthBlueprint, ZeroBudgetGrowthPlan } from "./types";

export const SEO_GEO_MASTER_PLAN_VERSION = "SEO-GEO-v1" as const;
export const SEO_GEO_MASTER_PLAN_BOUNDARY =
  "The SEO/GEO Master Plan is a deterministic planning projection over current canonical evidence, Blueprint proposals, canonical GrowthActions and source readiness. It prioritizes crawl/indexability, useful destination ownership, entity/local clarity, unique evidence-backed content, legitimate authority and measurement. It does not guarantee rankings, AI citations, local-pack position, traffic or revenue; proposals become executable only when the Strategy Compiler materializes a canonical GrowthAction.";

type EvidenceRow = { claimId: string; field: string; value: string; provider: string; sourceUrl: string; observedAt: string; confidence: number };

const clean = (value: unknown, max = 500) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const lower = (value: unknown) => clean(value).toLowerCase();
const slug = (value: string) => lower(value).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "item";
const uniq = <T,>(values: T[]) => [...new Set(values)];

function actionPriority(value: "P0" | "P1" | "P2") { return value; }
function contentPriority(index: number): "P1" | "P2" | "P3" { return index < 3 ? "P1" : index < 8 ? "P2" : "P3"; }
function authorityPriority(index: number): "P1" | "P2" | "P3" { return index < 3 ? "P1" : index < 8 ? "P2" : "P3"; }

function evidenceIdsForTerms(evidence: EvidenceRow[], terms: RegExp, max = 12) {
  return evidence.filter((row) => terms.test(lower(`${row.field} ${row.value}`))).map((row) => row.claimId).slice(0, max);
}

function schemaForPage(input: { role: string; business: Business; title: string }) {
  const role = lower(input.role);
  const types = ["BreadcrumbList"];
  if (/home|location|contact|service|money|commercial|booking|reservation/.test(role)) types.unshift("LocalBusiness");
  if (/service|money|commercial/.test(role)) types.push("Service");
  if (/article|guide|editorial|content/.test(role)) types.unshift("Article");
  if (/about|trust|proof/.test(role)) types.unshift("AboutPage", "Organization");
  if (/contact/.test(role)) types.unshift("ContactPage");
  // FAQPage is intentionally not a default recommendation for ordinary local businesses:
  // Google limits regular FAQ rich results to authoritative government/health sites.
  return uniq(types);
}

function canonicalActionForArea(blueprint: UnifiedGrowthBlueprint, area: string) {
  return blueprint.actions.find((row) => row.actionAuthority === "canonical-growth-action" && (row.area === area || lower(row.title).includes(area))) || null;
}

function technicalRows(blueprint: UnifiedGrowthBlueprint, evidence: EvidenceRow[]): SeoGeoMasterPlan["technicalPlan"] {
  const checks: Array<{ field: string; change: string; why: string; priority: "P0" | "P1" | "P2"; verify: string[] }> = [
    { field: "website.check.http-success", change: "Restore successful HTTPS page delivery", why: "A page that does not return a successful public response cannot reliably participate in organic search.", priority: "P0", verify: ["Public URL returns the intended successful response", "No redirect loop or soft error", "Re-scan the live URL"] },
    { field: "website.check.indexable", change: "Remove unintended indexability blockers", why: "Important destinations need to be crawlable and indexable before content/authority work can compound.", priority: "P0", verify: ["No unintended noindex/X-Robots-Tag", "robots.txt does not block required resources/pages", "URL Inspection/Search Console after launch"] },
    { field: "website.check.canonical-present", change: "Set a correct self/preferred canonical", why: "Canonical hints should consistently identify the preferred URL and align with internal links and sitemap URLs.", priority: "P0", verify: ["Canonical is present and points to the intended preferred URL", "Sitemap lists the same preferred URL", "No conflicting redirects/canonicals"] },
    { field: "website.check.mobile-viewport", change: "Restore responsive mobile viewport and content parity", why: "Google uses mobile-first indexing; primary content, metadata and structured data must remain accessible on mobile.", priority: "P0", verify: ["Responsive viewport present", "Primary text/links/images visible without interaction-only loading", "Mobile and desktop intent/content remain equivalent"] },
    { field: "website.check.single-h1", change: "Clarify the page’s primary heading structure", why: "A clear primary heading helps users and machines understand the page purpose and reduces ambiguous intent targeting.", priority: "P1", verify: ["One clear page-purpose H1", "Supporting H2/H3 hierarchy matches visible content", "No keyword-stuffed heading repetition"] },
    { field: "website.check.meta-description-present", change: "Write a factual page-specific meta description", why: "A useful description can improve how the result is understood and clicked, while remaining a snippet hint rather than a ranking guarantee.", priority: "P2", verify: ["Description matches visible page content", "Unique to the page intent", "No unsupported superlatives or fake metrics"] },
  ];
  const byField = new Map(evidence.map((row) => [row.field, row]));
  const rows: SeoGeoMasterPlan["technicalPlan"] = [];
  for (const check of checks) {
    const row = byField.get(check.field);
    const failed = row && /fail|missing|false|blocked|error/.test(lower(row.value));
    if (!failed) continue;
    const canonical = blueprint.actions.find((action) => action.actionAuthority === "canonical-growth-action" && action.evidenceRefs.includes(row.claimId));
    rows.push({ id: `tech_${slug(check.field)}`, priority: check.priority, change: check.change, why: check.why, evidenceRefs: [row.claimId], verification: check.verify, authority: canonical ? "canonical-growth-action" : "proposal", canonicalGrowthActionId: canonical?.canonicalGrowthActionId || "" });
  }
  const sitemapEvidence = evidenceIdsForTerms(evidence, /sitemap/);
  if (!sitemapEvidence.length) rows.push({ id: "tech_sitemap", priority: "P1", change: "Confirm one canonical XML sitemap and submit/monitor it in Search Console", why: "A sitemap is a crawl/discovery hint and should list the canonical URLs the business actually wants indexed; it is not a ranking guarantee.", evidenceRefs: [], verification: ["Sitemap returns 200", "Only preferred canonical/indexable URLs are listed", "Search Console can process the sitemap"], authority: "proposal", canonicalGrowthActionId: "" });
  return rows.slice(0, 12);
}

function websiteArchitecture(input: { business: Business; blueprint: UnifiedGrowthBlueprint; zeroBudget: ZeroBudgetGrowthPlan | null; evidence: EvidenceRow[] }): SeoGeoMasterPlan["websiteArchitecture"] {
  const rows: SeoGeoMasterPlan["websiteArchitecture"] = [];
  const seen = new Set<string>();
  const add = (row: SeoGeoMasterPlan["websiteArchitecture"][number]) => {
    const key = lower(`${row.destination}|${row.targetIntent}|${row.pageRole}`);
    if (!key || seen.has(key)) return;
    seen.add(key); rows.push(row);
  };
  for (const action of input.blueprint.actions.filter((row) => row.area === "website" || row.area === "conversion")) {
    add({
      id: `page_action_${slug(action.id)}`,
      priority: actionPriority(action.priority),
      title: action.title,
      pageRole: action.area === "conversion" ? "commercial/conversion destination" : "website destination",
      targetIntent: action.businessOutcome,
      destination: action.where[0] || input.business.website || "Define canonical destination",
      reason: action.why,
      evidenceRefs: [...action.evidenceRefs],
      requiredSections: ["Clear answer/purpose above the fold", "Approved offer/service facts", "Decision proof", "Useful details/limitations", "Relevant internal links", `CTA tied to ${input.business.primaryGoal || "the primary business outcome"}`],
      internalLinks: action.where.slice(1, 6),
      structuredData: schemaForPage({ role: `${action.area} ${action.title}`, business: input.business, title: action.title }),
      cta: `Make the next step toward ${input.business.primaryGoal || "the business outcome"} explicit and measurable.`,
      verification: action.verification.length ? [...action.verification] : ["Live page is indexable", "Page purpose and CTA are visible", "Internal links work", "Structured data describes visible content only"],
      authority: action.actionAuthority,
      canonicalGrowthActionId: action.canonicalGrowthActionId,
    });
  }
  for (const item of input.blueprint.contentRecommendations) {
    add({
      id: `page_content_${slug(item.id)}`,
      priority: item.evidenceState === "measured" ? "P1" : "P2",
      title: item.title,
      pageRole: item.format,
      targetIntent: item.primaryIntent,
      destination: item.targetDestination,
      reason: item.whyNow,
      evidenceRefs: input.blueprint.keywords.filter((row) => item.targetQueries.includes(row.keyword)).flatMap((row) => row.evidenceRefs).slice(0, 12),
      requiredSections: [...item.requiredSections],
      internalLinks: ["Primary commercial destination", "Relevant sibling/supporting page", "Contact/booking path"],
      structuredData: schemaForPage({ role: item.format, business: input.business, title: item.title }),
      cta: `Connect the page to ${input.business.primaryGoal || "the business outcome"} without forcing a conversion on informational intent.`,
      verification: [...item.verification],
      authority: "proposal",
      canonicalGrowthActionId: "",
    });
  }
  for (const keyword of (input.zeroBudget?.keywords || []).filter((row) => !/inform|learn|how|why|guide|question|research/i.test(row.intent)).sort((a,b) => b.opportunityScore - a.opportunityScore).slice(0, 10)) {
    add({
      id: `page_zb_${slug(keyword.id)}`,
      priority: keyword.opportunityScore >= 80 ? "P1" : "P2",
      title: keyword.recommendedAsset || `Destination for ${keyword.keyword}`,
      pageRole: /local/i.test(keyword.intent) ? "local/commercial destination" : "commercial destination",
      targetIntent: `${keyword.intent} · ${keyword.keyword}`,
      destination: keyword.destination || "Define one canonical destination",
      reason: keyword.why,
      evidenceRefs: keyword.evidenceRefs.slice(0, 12),
      requiredSections: ["Direct answer/value proposition", "Approved service/offer facts", "Specific local/business proof", "Decision details and limitations", "Useful FAQs as visible content where they serve users", "Contextual internal links", "Measurable CTA"],
      internalLinks: ["Homepage/entity hub", "Relevant supporting article/guide", "Contact/booking path where intent is commercial"],
      structuredData: schemaForPage({ role: `${keyword.intent} commercial service`, business: input.business, title: keyword.keyword }),
      cta: `Match the CTA to ${input.business.primaryGoal || "the primary business goal"}; do not force a conversion when intent is not transactional.`,
      verification: ["One primary intent owns this destination", "Title/H1/content match the visible offer", "Page is indexable/canonical/mobile complete", "Claims are approved or source-backed", "Internal links and CTA work"],
      authority: "proposal",
      canonicalGrowthActionId: "",
    });
  }
  return rows.slice(0, 18);
}

function articlePlan(input: { business: Business; blueprint: UnifiedGrowthBlueprint; zeroBudget: ZeroBudgetGrowthPlan | null; evidence: EvidenceRow[] }): SeoGeoMasterPlan["articlePlan"] {
  const rows: SeoGeoMasterPlan["articlePlan"] = input.blueprint.contentRecommendations
    .filter((row) => /article|guide|resource|answer|content/.test(lower(`${row.format} ${row.title}`)))
    .slice(0, 16)
    .map((row, index) => ({
      id: `article_${slug(row.id)}`,
      priority: contentPriority(index),
      title: row.title,
      targetIntent: row.primaryIntent,
      destination: row.targetDestination,
      why: row.whyNow,
      evidenceRefs: input.blueprint.keywords.filter((keyword) => row.targetQueries.includes(keyword.keyword)).flatMap((keyword) => keyword.evidenceRefs).slice(0, 12),
      proofNeeded: ["Approved business facts", "First-hand/local details where available", "Any factual statistic/source used by the article", "Original images/examples when useful"],
      internalLinks: ["One relevant commercial/service page", "One closely related supporting page", "Business/contact path only where it matches reader intent"],
      cta: `Use a context-appropriate next step toward ${input.business.primaryGoal || "the business outcome"}; do not turn every article into a sales page.`,
      measurement: "After publication, observe indexation and relevant GSC query/page impressions/clicks when Search Console is authorized; do not infer success from publication alone.",
      authority: "proposal" as const,
    }));
  const seen = new Set(rows.map((row) => lower(`${row.title}|${row.targetIntent}|${row.destination}`)));
  for (const keyword of (input.zeroBudget?.keywords || []).filter((row) => /inform|learn|how|why|guide|question|research/i.test(row.intent)).sort((a,b) => b.opportunityScore - a.opportunityScore)) {
    const key = lower(`${keyword.keyword}|${keyword.intent}|${keyword.destination}`);
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      id: `article_zb_${slug(keyword.id)}`,
      priority: contentPriority(rows.length),
      title: keyword.recommendedAsset || keyword.keyword,
      targetIntent: `${keyword.intent} · ${keyword.keyword}`,
      destination: keyword.destination || "Supporting content destination to define",
      why: keyword.why,
      evidenceRefs: keyword.evidenceRefs.slice(0, 12),
      proofNeeded: ["Approved business facts", "First-hand answer/example from the client when possible", "Source-linked external facts", "Original visuals/examples where useful"],
      internalLinks: ["Primary commercial destination for the related intent", "One relevant sibling/supporting page", "Only a natural conversion/contact path"],
      cta: `Answer the query completely first; then offer a relevant next step toward ${input.business.primaryGoal || "the business outcome"}.`,
      measurement: "After publication, verify crawl/indexation and use GSC query/page evidence when authorized; keep search demand and rankings unmeasured until a real source supplies them.",
      authority: "proposal",
    });
    if (rows.length >= 16) break;
  }
  return rows.slice(0, 16);
}

function localGeoPlan(input: { business: Business; blueprint: UnifiedGrowthBlueprint; evidence: EvidenceRow[] }): SeoGeoMasterPlan["localGeoPlan"] {
  const rows: SeoGeoMasterPlan["localGeoPlan"] = [];
  const canonicalLocal = input.blueprint.actions.filter((row) => row.area === "local-geo" && row.actionAuthority === "canonical-growth-action");
  for (const action of canonicalLocal) rows.push({ id: `local_${slug(action.id)}`, priority: action.priority === "P2" ? "P2" : action.priority, change: action.title, why: action.why, evidenceRefs: [...action.evidenceRefs], verification: [...action.verification], authority: "canonical-growth-action", canonicalGrowthActionId: action.canonicalGrowthActionId });
  const mapsRefs = evidenceIdsForTerms(input.evidence, /maps|business profile|gbp|local\.maps|place id/);
  const identityRefs = evidenceIdsForTerms(input.evidence, /identity\.(name|address|phone|category)|openinghours|local\.(address|phone|category)/);
  rows.push({ id: "local_entity_consistency", priority: "P0", change: "Keep business identity consistent across website, Google Business Profile and structured data", why: "Local relevance depends on complete, accurate business information; entity contradictions weaken machine understanding and create user friction.", evidenceRefs: uniq([...mapsRefs, ...identityRefs]).slice(0, 12), verification: ["Name/address/phone/category/hours match approved facts", "Website LocalBusiness data matches visible page facts", "No duplicate/conflicting entity IDs"], authority: canonicalLocal.length ? "canonical-growth-action" : "proposal", canonicalGrowthActionId: canonicalLocal[0]?.canonicalGrowthActionId || "" });
  rows.push({ id: "local_profile_completeness", priority: "P1", change: "Complete and maintain the owner-authorized Google Business Profile", why: "Google states local results are primarily influenced by relevance, distance and prominence; complete accurate profile information helps relevance while reviews/links/articles/directories contribute to prominence.", evidenceRefs: mapsRefs.slice(0, 10), verification: ["Correct primary/secondary categories", "Hours/services/contact links current", "Relevant original photos", "Review responses follow policy and facts"], authority: "proposal", canonicalGrowthActionId: "" });
  rows.push({ id: "geo_machine_readability", priority: "P1", change: "Make important local/service facts explicit in visible content and appropriate structured data", why: "GEO should not be a separate keyword-stuffing layer. Clear, original, well-structured content and consistent entities support both traditional Search and generative Search experiences.", evidenceRefs: uniq([...mapsRefs, ...identityRefs]).slice(0, 12), verification: ["Important facts are visible to users, not only JSON-LD", "Structured data matches visible content", "Service/location relationships are explained naturally", "No fabricated citations or AI-only claims"], authority: "proposal", canonicalGrowthActionId: "" });
  return rows.slice(0, 10);
}

export function compileSeoGeoMasterPlan(input: {
  business: Business;
  evidenceHash: string;
  compilerRunId: string;
  nextBestActionId: string;
  evidence: EvidenceRow[];
  blueprint: UnifiedGrowthBlueprint;
  zeroBudget: ZeroBudgetGrowthPlan | null;
  accessReadiness: MobileOperatorAccessItem[];
  generatedAt?: string;
}): SeoGeoMasterPlan {
  const generatedAt = input.generatedAt || new Date().toISOString();
  const site = websiteArchitecture({ business: input.business, blueprint: input.blueprint, zeroBudget: input.zeroBudget, evidence: input.evidence });
  const articles = articlePlan({ business: input.business, blueprint: input.blueprint, zeroBudget: input.zeroBudget, evidence: input.evidence });
  const technical = technicalRows(input.blueprint, input.evidence);
  const local = localGeoPlan({ business: input.business, blueprint: input.blueprint, evidence: input.evidence });
  const authority: SeoGeoMasterPlan["authorityPlan"] = (input.zeroBudget?.authorityResearch || []).slice(0, 16).map((row, index) => ({ id: row.id, priority: authorityPriority(index), label: row.label, why: row.why, researchQuery: row.searchQuery, targetAsset: row.targetAsset, evidenceRefs: [], status: row.status }));
  const measurement = input.accessReadiness.filter((row) => ["search-console", "ga4", "gbp", "website"].includes(row.key)).map((row) => ({ id: row.key, label: row.label, status: row.status, why: row.detail, unlocks: row.key === "search-console" ? ["real queries", "impressions", "clicks", "query/page positions", "indexation evidence"] : row.key === "ga4" ? ["sessions", "users", "landing pages", "key events/conversions"] : row.key === "gbp" ? ["owner-authorized local profile state", "local performance evidence when available"] : ["implementation and re-scan of owned-site changes"] }));
  const nextSequence: SeoGeoMasterPlan["nextSequence"] = [];
  for (const action of input.blueprint.nextActions.slice(0, 6)) nextSequence.push({ order: nextSequence.length + 1, priority: action.priority, title: action.title, authority: action.actionAuthority, canonicalGrowthActionId: action.canonicalGrowthActionId, reason: action.why });
  for (const item of technical.filter((row) => row.authority === "proposal").slice(0, 3)) nextSequence.push({ order: nextSequence.length + 1, priority: item.priority, title: item.change, authority: "proposal", canonicalGrowthActionId: "", reason: item.why });
  for (const item of site.filter((row) => row.authority === "proposal").slice(0, 3)) nextSequence.push({ order: nextSequence.length + 1, priority: item.priority, title: item.title, authority: "proposal", canonicalGrowthActionId: "", reason: item.reason });

  const missingEvidence = uniq([
    ...(input.zeroBudget?.aiEnrichment?.missingEvidence || []),
    ...input.blueprint.blockedNext.flatMap((row) => row.blockers),
    ...input.accessReadiness.filter((row) => ["not-configured", "blocked"].includes(row.status)).map((row) => `${row.label}: ${row.detail}`),
  ]).slice(0, 20);

  return {
    schemaVersion: 1,
    planVersion: SEO_GEO_MASTER_PLAN_VERSION,
    generatedAt,
    businessId: input.business.id,
    evidenceHash: input.evidenceHash,
    compilerRunId: input.compilerRunId,
    nextBestActionId: input.nextBestActionId,
    freshness: "current",
    objective: `Build the strongest evidence-backed search, local and generative-search foundation for ${input.business.name} while optimizing toward ${input.business.primaryGoal || "real business outcomes"}.`,
    principles: [
      "Fix crawl/indexability/canonical/mobile blockers before compounding content and authority work.",
      "Own one clear destination for each important commercial/local intent and avoid cannibalizing near-duplicate pages.",
      "Create unique, useful, first-hand or business-specific content; AI may structure/draft it but cannot manufacture experience, proof or metrics.",
      "Treat GEO as machine-readable usefulness/entity clarity built on SEO fundamentals—not a separate hidden optimization layer.",
      "Use structured data only when it accurately describes visible page content; structured data can enable features but does not guarantee rich results or ranking.",
      "For ordinary local businesses, do not rely on FAQPage rich-result markup as a default SEO tactic; useful FAQs may still exist as visible content.",
      "Local work should improve relevance and prominence through accurate profile/entity data, legitimate reviews/mentions/links and useful local content; distance is not controllable.",
      "Measure results with first-party sources after access is authorized, and never treat publication or implementation alone as success.",
    ],
    priorityLanes: [
      { priority: "P0", label: "Search foundation", purpose: "Make the site/entity technically eligible to be understood and indexed.", gates: ["HTTP/HTTPS delivery", "indexability/robots", "canonical consistency", "mobile-first content parity", "business identity consistency"] },
      { priority: "P1", label: "Commercial + local destinations", purpose: "Build or repair pages that directly satisfy valuable customer intents and local discovery.", gates: ["one destination per primary intent", "clear title/H1/page purpose", "business proof", "measurable CTA", "LocalBusiness/Service data where appropriate"] },
      { priority: "P2", label: "Topical depth + GEO + authority", purpose: "Expand useful answer coverage, entity corroboration and legitimate third-party authority.", gates: ["content gaps supported by evidence", "original/first-hand value", "internal-link graph", "publisher qualification", "no synthetic link schemes"] },
      { priority: "P3", label: "Measurement-led compounding", purpose: "Use GSC/GA4/GBP/provider evidence to refine what already exists.", gates: ["measure query/page outcomes", "measure conversions/key events", "refresh stale analysis", "recompile canonical next action"] },
    ],
    websiteArchitecture: site,
    articlePlan: articles,
    technicalPlan: technical,
    localGeoPlan: local,
    authorityPlan: authority,
    measurementPlan: measurement,
    nextSequence: nextSequence.slice(0, 12),
    missingEvidence,
    boundary: SEO_GEO_MASTER_PLAN_BOUNDARY,
  };
}
