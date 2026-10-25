export type WebsiteCanonicalResolvedFact = {
  field: string;
  scope: Record<string, unknown>;
  value: unknown;
  claimId: string;
  confidence: number;
  conflicted: boolean;
};

export type WebsiteCanonicalSnapshot = {
  businessId: string;
  evidenceHash: string;
  totalClaimCount: number;
  resolvedFactCount: number;
  conflictedFactCount: number;
  selectedClaimCount: number;
  selectedClaims: Array<{ id: string; sourceUrl?: string; valueText?: string; confidence?: number } & Record<string, unknown>>;
  usableClaims: Array<{ id: string; confidence: number } & Record<string, unknown>>;
  resolvedFacts: Record<string, WebsiteCanonicalResolvedFact>;
  twin: Record<string, unknown> | null;
};

export const WEBSITE_READINESS_FRAMEWORK_VERSION = "csi11-website-readiness-v1" as const;

export type WebsiteReadinessState =
  | "pass"
  | "fail"
  | "partial"
  | "not-measured"
  | "manual-required"
  | "not-applicable";

export type WebsiteReadinessItemId =
  | "privacy-policy"
  | "terms-page"
  | "clear-cta"
  | "faq"
  | "robots-txt"
  | "sitemap-xml"
  | "custom-404"
  | "alt-text"
  | "analytics"
  | "meta-titles"
  | "meta-description"
  | "social-share"
  | "favicon"
  | "canonical-urls"
  | "cookie-consent"
  | "mobile-version"
  | "accessibility"
  | "test-forms"
  | "broken-links"
  | "performance";

export type WebsiteGenerationMode =
  | "generate-draft"
  | "generate-file"
  | "prepare-implementation"
  | "verify-only";

export type WebsiteReadinessDefinition = {
  id: WebsiteReadinessItemId;
  label: string;
  area: "legal" | "conversion" | "content" | "crawl" | "technical" | "accessibility" | "measurement" | "performance" | "presentation";
  weight: number;
  service: string;
  whyItMatters: string;
  generation: {
    mode: WebsiteGenerationMode;
    canGenerate: boolean;
    requiresHumanApproval: boolean;
    requiredInputs: string[];
    deliverable: string;
  };
  preferredVerification: string[];
  precisionProviders: string[];
};

export type WebsiteReadinessItem = WebsiteReadinessDefinition & {
  state: WebsiteReadinessState;
  confidence: number | null;
  evidenceClaimIds: string[];
  evidenceFields: string[];
  observed: string;
  gap: string;
  nextAction: string;
};

export type WebsiteReadinessAssessment = {
  schemaVersion: 1;
  frameworkVersion: typeof WEBSITE_READINESS_FRAMEWORK_VERSION;
  businessId: string;
  evidenceHash: string;
  readinessScore: number | null;
  opportunityScore: number | null;
  evidenceCoveragePercent: number;
  measuredWeight: number;
  totalWeight: number;
  counts: Record<WebsiteReadinessState, number>;
  items: WebsiteReadinessItem[];
  topGaps: WebsiteReadinessItem[];
  generationReady: WebsiteReadinessItem[];
  humanReviewRequired: WebsiteReadinessItem[];
  boundary: string;
};

const DEFINITIONS: WebsiteReadinessDefinition[] = [
  { id: "privacy-policy", label: "Privacy policy", area: "legal", weight: 5, service: "Website compliance foundation", whyItMatters: "Visitors need a clear explanation of personal-data handling, and analytics/forms/cookies should not be deployed without the matching disclosure boundary.", generation: { mode: "generate-draft", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["legal entity/controller", "contact details", "jurisdiction", "data collected", "processors", "retention", "user rights", "cookies/analytics actually used"], deliverable: "Evidence-backed privacy-policy draft with unresolved legal inputs explicitly marked." }, preferredVerification: ["crawl the published policy URL", "verify footer/internal link", "compare disclosures with actual forms/cookies/analytics"], precisionProviders: ["website crawl", "browser network inspection"] },
  { id: "terms-page", label: "Terms page", area: "legal", weight: 4, service: "Website compliance foundation", whyItMatters: "Commercial websites should state the actual service/order/use terms that apply rather than relying on generic boilerplate.", generation: { mode: "generate-draft", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["legal entity", "service/order model", "pricing/payment/refund rules", "governing law", "support/contact", "delivery/cancellation rules where applicable"], deliverable: "Business-specific terms draft with legal-review boundary." }, preferredVerification: ["crawl the published terms URL", "verify footer/internal link", "manual legal/business review"], precisionProviders: ["website crawl"] },
  { id: "clear-cta", label: "Clear CTA", area: "conversion", weight: 8, service: "Conversion optimization", whyItMatters: "A visible next action reduces friction between discovery and a call, booking, order, enquiry or purchase.", generation: { mode: "prepare-implementation", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["primary business outcome", "preferred contact/booking/order destination"], deliverable: "CTA copy, destination mapping and implementation brief." }, preferredVerification: ["rendered-page CTA inspection", "test CTA destination", "analytics event verification when connected"], precisionProviders: ["website crawl", "GA4 Data API"] },
  { id: "faq", label: "FAQ", area: "content", weight: 4, service: "Content / conversion", whyItMatters: "Useful FAQs answer real objections and search questions, but should come from observed customer/search evidence instead of invented questions.", generation: { mode: "generate-draft", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["real services/offers", "customer questions/search evidence", "business-approved answers"], deliverable: "Evidence-backed FAQ draft plus FAQPage schema recommendation only when visible content supports it." }, preferredVerification: ["crawl visible FAQ content", "validate structured data if used"], precisionProviders: ["Search Console API", "SERP/keyword provider"] },
  { id: "robots-txt", label: "robots.txt", area: "crawl", weight: 6, service: "Technical SEO", whyItMatters: "robots.txt should intentionally expose public crawlable content and reference the canonical sitemap without accidentally blocking important pages.", generation: { mode: "generate-file", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["canonical origin", "routes that must stay private", "sitemap URL"], deliverable: "robots.txt candidate plus validation checklist." }, preferredVerification: ["HTTP fetch /robots.txt", "Search Console URL Inspection for important pages"], precisionProviders: ["website crawl", "Search Console API"] },
  { id: "sitemap-xml", label: "sitemap.xml", area: "crawl", weight: 6, service: "Technical SEO", whyItMatters: "A sitemap gives search engines a canonical list of intended indexable URLs and should agree with redirects, canonicals and robots directives.", generation: { mode: "generate-file", canGenerate: true, requiresHumanApproval: false, requiredInputs: ["canonical route inventory", "indexability rules"], deliverable: "Generated sitemap implementation specification or file for the detected framework." }, preferredVerification: ["HTTP fetch sitemap", "validate URLs/canonicals/status codes", "Search Console Sitemaps API"], precisionProviders: ["website crawl", "Search Console API"] },
  { id: "custom-404", label: "Custom 404", area: "technical", weight: 3, service: "Website quality", whyItMatters: "A helpful 404 preserves navigation while the server still returns the correct 404 status.", generation: { mode: "generate-file", canGenerate: true, requiresHumanApproval: false, requiredInputs: ["site navigation/design context"], deliverable: "Framework-specific 404 page implementation brief/file." }, preferredVerification: ["request deliberately invalid URL", "confirm HTTP 404 and usable page"], precisionProviders: ["website crawl"] },
  { id: "alt-text", label: "Image alt text", area: "accessibility", weight: 5, service: "Accessibility / SEO", whyItMatters: "Informative images need meaningful alternative text; decorative images should use empty alt text rather than keyword stuffing.", generation: { mode: "prepare-implementation", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["image context", "image purpose", "rights/asset inventory"], deliverable: "Per-image alt-text suggestions bound to exact assets." }, preferredVerification: ["DOM image audit", "manual accessibility review"], precisionProviders: ["website crawl"] },
  { id: "analytics", label: "Analytics", area: "measurement", weight: 7, service: "Analytics / measurement", whyItMatters: "Changes should be evaluated against real business outcomes instead of rankings or traffic alone.", generation: { mode: "prepare-implementation", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["analytics property/account", "primary business outcome", "consent requirements", "event naming"], deliverable: "Measurement plan, event specification and installation/verification steps." }, preferredVerification: ["network/request inspection", "GA4 realtime/data verification", "test event"], precisionProviders: ["GA4 Data API"] },
  { id: "meta-titles", label: "Meta titles", area: "content", weight: 6, service: "On-page SEO", whyItMatters: "Priority pages need unique intent-aligned titles grounded in the actual page purpose, business and market.", generation: { mode: "generate-draft", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["page inventory", "target intent/keyword evidence", "business/entity facts"], deliverable: "Page-by-page title recommendations preserving exact business/keyword data." }, preferredVerification: ["crawl rendered titles", "Search Console query/page performance after publication"], precisionProviders: ["website crawl", "Search Console API"] },
  { id: "meta-description", label: "Meta descriptions", area: "content", weight: 4, service: "On-page SEO", whyItMatters: "Descriptions should accurately summarize priority pages and support click decisions without fake claims or keyword stuffing.", generation: { mode: "generate-draft", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["page inventory", "page purpose", "verified offers"], deliverable: "Page-by-page meta-description recommendations." }, preferredVerification: ["crawl rendered descriptions", "Search Console CTR monitoring"], precisionProviders: ["website crawl", "Search Console API"] },
  { id: "social-share", label: "Social sharing metadata", area: "presentation", weight: 3, service: "Website presentation", whyItMatters: "Open Graph/share metadata controls how important pages appear when shared and should use accurate titles, descriptions and images.", generation: { mode: "prepare-implementation", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["share image/assets", "canonical page metadata"], deliverable: "Open Graph/Twitter-card metadata package." }, preferredVerification: ["crawl head metadata", "social-preview/debug tools"], precisionProviders: ["website crawl"] },
  { id: "favicon", label: "Favicon", area: "presentation", weight: 2, service: "Website presentation", whyItMatters: "A stable favicon improves brand recognition in tabs, bookmarks and some search/browser surfaces.", generation: { mode: "prepare-implementation", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["approved logo/icon asset"], deliverable: "Favicon asset/manifest placement specification." }, preferredVerification: ["crawl favicon references", "browser render check"], precisionProviders: ["website crawl"] },
  { id: "canonical-urls", label: "Canonical URLs", area: "crawl", weight: 6, service: "Technical SEO", whyItMatters: "Canonical signals should agree with redirects and sitemap URLs so duplicate/variant URLs do not compete unnecessarily.", generation: { mode: "prepare-implementation", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["preferred host/protocol", "route inventory", "redirect behavior"], deliverable: "Canonical mapping and framework-specific implementation brief." }, preferredVerification: ["crawl canonical tags", "compare redirect/sitemap/canonical consistency", "Search Console URL Inspection"], precisionProviders: ["website crawl", "Search Console API"] },
  { id: "cookie-consent", label: "Cookie consent", area: "legal", weight: 5, service: "Privacy / analytics setup", whyItMatters: "Consent behavior must match the trackers/cookies actually used and the applicable jurisdiction; a decorative banner is not enough.", generation: { mode: "prepare-implementation", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["jurisdiction", "actual cookies/trackers", "analytics/marketing tools", "consent categories", "CMP choice"], deliverable: "Consent implementation specification and disclosure mapping; final legal suitability requires review." }, preferredVerification: ["pre-consent network trace", "post-consent network trace", "cookie storage inspection"], precisionProviders: ["browser network inspection", "GA4/Google tag verification"] },
  { id: "mobile-version", label: "Mobile version", area: "technical", weight: 7, service: "Responsive website optimization", whyItMatters: "The primary journeys must remain readable and usable on mobile; a viewport tag alone does not prove layout usability.", generation: { mode: "prepare-implementation", canGenerate: true, requiresHumanApproval: false, requiredInputs: ["framework/source access", "priority user journeys"], deliverable: "Responsive remediation specification with viewport/layout interaction checks." }, preferredVerification: ["mobile rendered-page checks", "PageSpeed/Lighthouse mobile audit", "real-user CrUX when available"], precisionProviders: ["PageSpeed Insights API", "CrUX API"] },
  { id: "accessibility", label: "Accessibility", area: "accessibility", weight: 6, service: "Accessibility remediation", whyItMatters: "Semantic structure, labels, focus, contrast and keyboard behavior reduce barriers and often improve overall usability.", generation: { mode: "prepare-implementation", canGenerate: true, requiresHumanApproval: true, requiredInputs: ["framework/source access", "rendered-page audit", "business-required accessibility level"], deliverable: "Accessibility remediation plan; automated checks are not treated as complete conformance proof." }, preferredVerification: ["Lighthouse/accessibility automation", "keyboard/focus/manual review"], precisionProviders: ["PageSpeed Insights API"] },
  { id: "test-forms", label: "Test forms", area: "conversion", weight: 6, service: "Conversion QA", whyItMatters: "A form that renders but does not successfully submit, notify or persist a lead is a broken conversion path.", generation: { mode: "verify-only", canGenerate: false, requiresHumanApproval: true, requiredInputs: ["test-safe form", "expected destination/notification", "permission to submit test data"], deliverable: "Form QA script and verification receipt." }, preferredVerification: ["controlled test submission", "notification/CRM receipt", "analytics event receipt"], precisionProviders: ["GA4 Data API when events are configured"] },
  { id: "broken-links", label: "Broken links", area: "technical", weight: 6, service: "Technical QA", whyItMatters: "Broken internal links interrupt user journeys and waste crawl paths; a bounded crawl should report its coverage rather than claim full-site certainty.", generation: { mode: "prepare-implementation", canGenerate: true, requiresHumanApproval: false, requiredInputs: ["crawl result", "intended destination for each broken link"], deliverable: "Exact broken-link repair map." }, preferredVerification: ["bounded internal-link crawl", "HTTP recheck after repair"], precisionProviders: ["website crawl"] },
  { id: "performance", label: "Performance", area: "performance", weight: 7, service: "Performance optimization", whyItMatters: "Performance should be profiled using lab and, where available, real-user evidence before code is changed.", generation: { mode: "prepare-implementation", canGenerate: true, requiresHumanApproval: false, requiredInputs: ["framework/source access", "lab audit", "field data when available"], deliverable: "Performance remediation plan ranked by measured bottlenecks." }, preferredVerification: ["PageSpeed/Lighthouse before/after", "CrUX LCP/INP/CLS where available"], precisionProviders: ["PageSpeed Insights API", "CrUX API"] },
];

const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown) => String(value ?? "").normalize("NFC").trim();
const clamp = (value: number) => Math.max(0, Math.min(100, Math.round(value)));

function matchingFacts(snapshot: WebsiteCanonicalSnapshot, predicate: (field: string, value: unknown, scope: Record<string, unknown>) => boolean) {
  return Object.values(snapshot.resolvedFacts).filter((fact) => predicate(fact.field, fact.value, fact.scope));
}

function bestConfidence(rows: ReturnType<typeof matchingFacts>) {
  const values = rows.filter((row) => !row.conflicted).map((row) => Number(row.confidence)).filter(Number.isFinite);
  return values.length ? Math.round(Math.max(...values)) : null;
}

function checkState(snapshot: WebsiteCanonicalSnapshot, rule: string): { state: WebsiteReadinessState; rows: ReturnType<typeof matchingFacts>; observed: string } {
  const rows = matchingFacts(snapshot, (field) => field === `website.check.${rule}`);
  if (!rows.length) return { state: "not-measured", rows, observed: "No canonical check recorded." };
  const statuses = rows.map((row) => text(object(row.value).status).toLowerCase());
  if (statuses.includes("fail")) return { state: statuses.includes("pass") ? "partial" : "fail", rows, observed: `${statuses.filter((x) => x === "pass").length} pass / ${statuses.filter((x) => x === "fail").length} fail.` };
  if (statuses.every((status) => status === "pass")) return { state: "pass", rows, observed: `${rows.length} observed check${rows.length === 1 ? "" : "s"} passed.` };
  return { state: "not-measured", rows, observed: "Observed check state is incomplete/unknown." };
}

function textFactState(snapshot: WebsiteCanonicalSnapshot, fields: string[], pass: (value: string) => boolean) {
  const rows = matchingFacts(snapshot, (field) => fields.includes(field));
  if (!rows.length) return { state: "not-measured" as WebsiteReadinessState, rows, observed: "Not measured." };
  const values = rows.map((row) => text(row.value)).filter(Boolean);
  return { state: values.some(pass) ? "pass" as WebsiteReadinessState : "fail" as WebsiteReadinessState, rows, observed: values.join("; ").slice(0, 600) || "Observed but empty." };
}

function pagePresence(snapshot: WebsiteCanonicalSnapshot, pattern: RegExp) {
  const rows = snapshot.selectedClaims.filter((claim) => pattern.test(`${claim.sourceUrl || ""} ${claim.valueText || ""}`));
  return rows.length ? { state: "pass" as WebsiteReadinessState, rows: matchingFacts(snapshot, () => false), claimIds: rows.map((row) => row.id), observed: `${rows.length} matching page/source observation${rows.length === 1 ? "" : "s"}.` } : { state: "not-measured" as WebsiteReadinessState, rows: matchingFacts(snapshot, () => false), claimIds: [] as string[], observed: "No matching page was captured in the bounded canonical crawl." };
}

function numericPageSignal(snapshot: WebsiteCanonicalSnapshot, fields: string[]) {
  const rows = matchingFacts(snapshot, (field) => fields.includes(field));
  const values = rows.map((row) => Number(row.value)).filter(Number.isFinite);
  return { rows, values };
}

function evaluate(def: WebsiteReadinessDefinition, snapshot: WebsiteCanonicalSnapshot): WebsiteReadinessItem {
  let state: WebsiteReadinessState = "not-measured";
  let rows: ReturnType<typeof matchingFacts> = [];
  let claimIds: string[] = [];
  let observed = "Not measured.";
  switch (def.id) {
    case "privacy-policy": {
      const found = pagePresence(snapshot, /(?:privacy|privatumo|duomen[uų]\s+apsaug)/i); state = found.state; claimIds = found.claimIds; observed = found.observed; break;
    }
    case "terms-page": {
      const found = pagePresence(snapshot, /(?:terms|conditions|taisyk|s[aą]lyg)/i); state = found.state; claimIds = found.claimIds; observed = found.observed; break;
    }
    case "faq": {
      const found = pagePresence(snapshot, /(?:faq|frequently asked|da[zž]niausiai|klausim)/i); state = found.state; claimIds = found.claimIds; observed = found.observed; break;
    }
    case "clear-cta": {
      const signals = numericPageSignal(snapshot, ["website.page.formCount", "website.page.telLinkCount", "website.page.bookingLinkCount", "website.page.orderingLinkCount"]);
      rows = signals.rows; if (!signals.values.length) { state = "not-measured"; observed = "No CTA-path counts were captured."; }
      else { const total = signals.values.reduce((sum, value) => sum + value, 0); state = total > 0 ? "pass" : "fail"; observed = `${total} observed form/call/booking/order CTA link(s) across captured pages.`; }
      break;
    }
    case "robots-txt": {
      const out = textFactState(snapshot, ["website.robots.status"], (value) => /^(?:available|present|ok|reachable|200)$/i.test(value.trim())); state = out.state; rows = out.rows; observed = out.observed; break;
    }
    case "sitemap-xml": {
      const out = textFactState(snapshot, ["website.sitemap.status"], (value) => /^(?:available|present|ok|reachable|200)$/i.test(value.trim())); state = out.state; rows = out.rows; observed = out.observed; break;
    }
    case "alt-text": { const out = checkState(snapshot, "image-alt-coverage"); state = out.state; rows = out.rows; observed = out.observed; break; }
    case "meta-titles": { const out = checkState(snapshot, "title-present"); state = out.state; rows = out.rows; observed = out.observed; break; }
    case "meta-description": { const out = checkState(snapshot, "meta-description-present"); state = out.state; rows = out.rows; observed = out.observed; break; }
    case "canonical-urls": { const out = checkState(snapshot, "canonical-present"); state = out.state; rows = out.rows; observed = out.observed; break; }
    case "mobile-version": { const out = checkState(snapshot, "mobile-viewport"); state = out.state === "pass" ? "partial" : out.state; rows = out.rows; observed = out.state === "pass" ? `${out.observed} Viewport is present; responsive usability still requires rendered/mobile verification.` : out.observed; break; }
    case "broken-links": { const out = checkState(snapshot, "internal-link-http"); state = out.state; rows = out.rows; observed = out.observed; break; }
    case "custom-404": {
      rows = matchingFacts(snapshot, (field) => /404|notfound|not-found/i.test(field)); state = rows.length ? "pass" : "not-measured"; observed = rows.length ? "A 404-specific observation exists; verify the response code and rendered page together." : "Custom 404 behavior was not included in the canonical crawl."; break;
    }
    case "analytics": {
      rows = matchingFacts(snapshot, (field) => /(?:analytics|ga4|measurement\.)/i.test(field)); state = rows.length ? "partial" : "not-measured"; observed = rows.length ? "Analytics-related canonical evidence exists; event delivery still requires connection/test verification." : "No canonical analytics installation/measurement evidence found."; break;
    }
    case "social-share": {
      rows = matchingFacts(snapshot, (field) => /(?:open.?graph|og\.|twitter.?card|social.?share)/i.test(field)); state = rows.length ? "partial" : "not-measured"; observed = rows.length ? "Social-share metadata evidence exists but should be validated page-by-page." : "Open Graph/share metadata was not measured by the canonical crawl."; break;
    }
    case "favicon": {
      rows = matchingFacts(snapshot, (field) => /favicon|icon/i.test(field)); state = rows.length ? "partial" : "not-measured"; observed = rows.length ? "Favicon/icon evidence exists; browser verification is still required." : "Favicon was not measured by the canonical crawl."; break;
    }
    case "cookie-consent": {
      rows = matchingFacts(snapshot, (field) => /cookie|consent/i.test(field)); state = rows.length ? "manual-required" : "not-measured"; observed = rows.length ? "Consent-related evidence exists, but network behavior before/after consent requires manual/browser verification." : "Consent behavior has not been measured."; break;
    }
    case "accessibility": {
      rows = matchingFacts(snapshot, (field) => /accessibility|lighthouse.*access/i.test(field)); state = rows.length ? "partial" : "not-measured"; observed = rows.length ? "Automated accessibility evidence exists; manual keyboard/focus review remains required." : "Accessibility has not been measured beyond individual HTML checks such as alt coverage."; break;
    }
    case "test-forms": {
      const forms = numericPageSignal(snapshot, ["website.page.formCount"]); rows = forms.rows; const total = forms.values.reduce((sum, value) => sum + value, 0); state = !forms.values.length ? "not-measured" : total === 0 ? "not-applicable" : "manual-required"; observed = !forms.values.length ? "Form presence was not measured." : total === 0 ? "No forms were observed in the bounded crawl." : `${total} form(s) observed; successful submission/notification is not proven by HTML presence.`; break;
    }
    case "performance": {
      rows = matchingFacts(snapshot, (field) => /pagespeed|crux|core.?web.?vitals|\b(?:lcp|inp|cls)\b|performance/i.test(field)); state = rows.length ? "partial" : "not-measured"; observed = rows.length ? "Performance evidence exists; use measured lab/field values to prioritize remediation." : "No canonical PageSpeed/CrUX performance evidence found."; break;
    }
  }
  const evidenceClaimIds = [...new Set([...rows.map((row) => row.claimId), ...claimIds])];
  const evidenceFields = [...new Set(rows.map((row) => row.field))];
  const confidence = bestConfidence(rows);
  const gap = state === "pass" || state === "not-applicable" ? "No blocking gap from current evidence." : state === "fail" ? `${def.label} failed at least one canonical check.` : state === "partial" ? `${def.label} is only partially verified.` : state === "manual-required" ? `${def.label} requires a controlled human/browser verification step.` : `${def.label} is not yet measured; do not treat missing evidence as failure.`;
  const nextAction = state === "pass" || state === "not-applicable" ? `Keep ${def.label} under change monitoring.` : def.generation.canGenerate ? `${def.generation.deliverable} Then verify: ${def.preferredVerification.join("; ")}.` : `Run verification: ${def.preferredVerification.join("; ")}.`;
  return { ...def, state, confidence, evidenceClaimIds, evidenceFields, observed, gap, nextAction };
}

export function websiteReadinessDefinitions(): WebsiteReadinessDefinition[] {
  return DEFINITIONS.map((row) => structuredClone(row));
}

export function compileWebsiteReadiness(snapshot: WebsiteCanonicalSnapshot): WebsiteReadinessAssessment {
  const items = DEFINITIONS.map((def) => evaluate(def, snapshot));
  const scoredStates = new Set<WebsiteReadinessState>(["pass", "fail", "partial"]);
  const measured = items.filter((item) => scoredStates.has(item.state));
  const measuredWeight = measured.reduce((sum, item) => sum + item.weight, 0);
  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0);
  const earned = measured.reduce((sum, item) => sum + item.weight * (item.state === "pass" ? 1 : item.state === "partial" ? 0.5 : 0), 0);
  const readinessScore = measuredWeight ? clamp((earned / measuredWeight) * 100) : null;
  const opportunityScore = readinessScore === null ? null : 100 - readinessScore;
  const counts = { pass: 0, fail: 0, partial: 0, "not-measured": 0, "manual-required": 0, "not-applicable": 0 } as Record<WebsiteReadinessState, number>;
  items.forEach((item) => { counts[item.state] += 1; });
  const gapRank: Record<WebsiteReadinessState, number> = { fail: 5, "manual-required": 4, partial: 3, "not-measured": 2, pass: 0, "not-applicable": 0 };
  const topGaps = items.filter((item) => gapRank[item.state] > 0).sort((a, b) => gapRank[b.state] - gapRank[a.state] || b.weight - a.weight || a.label.localeCompare(b.label)).slice(0, 10);
  return {
    schemaVersion: 1,
    frameworkVersion: WEBSITE_READINESS_FRAMEWORK_VERSION,
    businessId: snapshot.businessId,
    evidenceHash: snapshot.evidenceHash,
    readinessScore,
    opportunityScore,
    evidenceCoveragePercent: totalWeight ? clamp((measuredWeight / totalWeight) * 100) : 0,
    measuredWeight,
    totalWeight,
    counts,
    items,
    topGaps,
    generationReady: items.filter((item) => item.generation.canGenerate && !["pass", "not-applicable"].includes(item.state)),
    humanReviewRequired: items.filter((item) => item.generation.requiresHumanApproval && !["pass", "not-applicable"].includes(item.state)),
    boundary: "Website readiness is evidence-bounded. NOT_MEASURED is never converted to FAIL. Privacy/terms/cookie outputs are drafts/specifications and require business/legal review. Automated accessibility/performance checks do not prove complete conformance or business outcomes.",
  };
}
