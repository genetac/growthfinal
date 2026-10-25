const CONTRACT_VERSION = '1.0.0';
const ENGINE_VERSION = '0.6.0';
const SEVERITY_WEIGHT = Object.freeze({ critical: 5, high: 3, medium: 2, low: 1, info: 0.5, win: 0 });
export const FINDING_TO_TASK_CATEGORY = Object.freeze({
  seo: 'SEO', performance: 'Performance', gbp: 'Local', review: 'Trust', geo: 'AI Search', local: 'Local',
  schema: 'Schema', content: 'Content', trust: 'Trust', security: 'Security', accessibility: 'Accessibility', analytics: 'Analytics'
});
const TASK_DEFAULT_HOURS = Object.freeze({ SEO: 1.5, Performance: 4, Local: 2, Conversion: 3, 'AI Search': 2, Accessibility: 2, Analytics: 2, Content: 5, Trust: 2, Schema: 2, Security: 3 });

function now(context) { return context?.now ? context.now() : new Date().toISOString(); }
function id(prefix, context) {
  if (context?.idFactory) return context.idFactory(prefix);
  if (globalThis.crypto?.randomUUID) return `${prefix}_${globalThis.crypto.randomUUID()}`;
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
function clamp(value, min = 0, max = 100) { return Math.min(max, Math.max(min, Number(value) || 0)); }
function text(value = '') { return String(value ?? '').trim(); }
function number(value, fallback = 0) { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : fallback; }
function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object') return Object.keys(value).sort().reduce((acc, key) => { acc[key] = sorted(value[key]); return acc; }, {});
  return value;
}
export function stableStringify(value) { return JSON.stringify(sorted(value)); }
export async function sha256Hex(value, context) {
  if (context?.sha256) return context.sha256(String(value));
  if (!globalThis.crypto?.subtle) throw new Error('A SHA-256 adapter is required in this runtime.');
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value)));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
function base(type, context, status = 'active') {
  const timestamp = now(context);
  return { id: id(type.toLowerCase(), context), type, contractVersion: CONTRACT_VERSION, schemaVersion: 1, createdAt: timestamp, updatedAt: timestamp, source: {}, status };
}
export function normalizeLead(input = {}, context = {}) {
  const record = base('Lead', context);
  const ratingValue = input.rating === '' || input.rating == null ? null : clamp(input.rating, 1, 5);
  const reviewCountValue = input.reviewCount === '' || input.reviewCount == null ? null : Math.max(0, Math.round(number(input.reviewCount)));
  return {
    ...record,
    id: text(input.id) || record.id,
    name: text(input.name) || 'Unnamed business',
    address: text(input.address), phone: text(input.phone), website: text(input.website),
    rating: ratingValue, reviewCount: reviewCountValue, category: text(input.category), hours: text(input.hours), mapsUrl: text(input.mapsUrl),
    _mapsKey: text(input._mapsKey), socialMedia: input.socialMedia && typeof input.socialMedia === 'object' ? structuredClone(input.socialMedia) : {},
    competitorCount: Math.max(0, Math.round(number(input.competitorCount))), city: text(input.city), description: text(input.description),
    source: { ...(input.source && typeof input.source === 'object' ? input.source : {}), importedFrom: text(input.sourceName || input.source || 'manual') },
  };
}
export async function createEvidenceItem(leadId, evidenceType, evidenceState, payload = {}, sourceUrl = '', context = {}) {
  const record = base('EvidenceItem', context);
  const capturedAt = now(context);
  const normalizedPayload = sorted(structuredClone(payload));
  return { ...record, leadId, evidenceType, evidenceState, capturedAt, sourceUrl: text(sourceUrl), payload: normalizedPayload, payloadSha256: await sha256Hex(stableStringify(normalizedPayload), context) };
}
export async function lockEvidenceBundle(leadId, evidence = [], sourceRevision = ENGINE_VERSION, context = {}) {
  const record = base('EvidenceBundle', context);
  const payload = sorted(structuredClone(evidence));
  const serialized = stableStringify(payload);
  return { ...record, leadId, sourceRevision, status: 'locked', payloadSha256: await sha256Hex(serialized, context), payload, lockedAt: now(context) };
}
function reviewGap(audit = {}) {
  const count = audit.reviewCount ?? null;
  let gap = count == null ? 50 : count === 0 ? 100 : count < 10 ? 70 : count < 30 ? 40 : 15;
  if (audit.rating != null && number(audit.rating) < 4) gap += 25;
  return clamp(gap);
}
function gbpGap(audit = {}) {
  if (audit.gbpScore == null) return 50;
  return clamp(((5 - clamp(audit.gbpScore, 0, 5)) / 5) * 100);
}
export function calculateOpportunityScore(lead, audit = {}) {
  const hasWebsite = Boolean(text(lead?.website));
  let score; let components;
  if (!hasWebsite) {
    components = { websiteGap: 95, gbpGap: gbpGap(audit), reviewGap: reviewGap(audit) };
    score = 0.70 * 95 + 0.15 * components.gbpGap + 0.15 * components.reviewGap;
  } else {
    components = {
      seoGap: clamp(100 - number(audit.seoScore, 50)),
      performanceGap: clamp(100 - number(audit.mobileScore, 50)),
      gbpGap: gbpGap(audit),
      reviewGap: reviewGap(audit),
      schemaGap: audit.hasSchema === true ? 0 : audit.hasSchema === false ? 100 : 50,
      competitorGap: clamp((number(audit.competitorSeoScore, number(audit.seoScore, 50)) - number(audit.seoScore, 50)) * 1.5),
    };
    score = 0.30 * components.seoGap + 0.20 * components.performanceGap + 0.20 * components.gbpGap + 0.20 * components.reviewGap + 0.10 * components.schemaGap + 0.10 * components.competitorGap;
  }
  score = Math.round(clamp(score));
  return { score, tier: score >= 70 ? 'hot' : score >= 40 ? 'warm' : 'cool', evidenceState: 'calculated', components, formulaVersion: 'SPEC-6.6-v1' };
}
function finding(leadId, category, severity, title, description, reason, businessImpact, implementation, validation, evidenceIds, aiReady, context, extra = {}) {
  return { ...base('Finding', context), leadId, category, severity, title, description, reason, businessImpact, implementation, validation, evidenceIds, aiReady, completed: false, completedAt: null, ...extra };
}
function evidenceIdsByType(evidence = [], type) { return evidence.filter(item => item.evidenceType === type).map(item => item.id); }
export function generateFindings(lead, audit = {}, evidence = [], context = {}) {
  const findings = [];
  const seoEvidence = evidenceIdsByType(evidence, 'on-page-seo');
  const mapsEvidence = evidenceIdsByType(evidence, 'maps-data');
  const performanceEvidence = evidenceIdsByType(evidence, 'pagespeed');
  if (!text(lead.website)) findings.push(finding(lead.id, 'seo', 'critical', 'No business website detected', 'The business has no primary website in the captured record.', 'A controlled website is required to own search visibility and conversion paths.', 'Very high visibility and conversion opportunity.', 'Create a fast, mobile-first business website with approved facts, services, contact actions, schema, and analytics.', 'Publish the site, confirm crawlability, validate schema, and test forms.', mapsEvidence, true, context));
  if (text(lead.website) && audit.https === false) findings.push(finding(lead.id, 'security', 'critical', 'HTTPS is missing', 'The captured website did not use HTTPS.', 'Users and search engines expect encrypted transport.', 'High trust, security, and search risk.', 'Install a valid TLS certificate and redirect every HTTP URL to HTTPS.', 'Confirm a valid certificate and one-hop 301 redirects.', seoEvidence, false, context));
  if (audit.titlePresent === false) findings.push(finding(lead.id, 'seo', 'high', 'Page title is missing', 'The audited page has no usable title element.', 'Titles communicate relevance to search engines and users.', 'High visibility risk.', 'Add a unique title containing the primary service, business name, and relevant location naturally.', 'Inspect rendered HTML and search preview.', seoEvidence, true, context));
  if (audit.metaDescriptionPresent === false) findings.push(finding(lead.id, 'seo', 'medium', 'Meta description is missing', 'The audited page has no meta description.', 'A clear description can improve search-result relevance and click-through.', 'Medium visibility and conversion opportunity.', 'Write a factual 120–160 character description using approved services and location.', 'Validate the rendered meta description length and content.', seoEvidence, true, context));
  if (audit.h1Present === false) findings.push(finding(lead.id, 'seo', 'high', 'Primary heading is missing', 'The audited page has no clear H1.', 'A primary heading helps users and crawlers understand page purpose.', 'High content clarity risk.', 'Add one descriptive H1 aligned with the page intent.', 'Confirm exactly one clear page-level H1.', seoEvidence, true, context));
  if (audit.mobileScore != null && number(audit.mobileScore) < 90) findings.push(finding(lead.id, 'performance', number(audit.mobileScore) < 50 ? 'high' : 'medium', 'Mobile performance needs improvement', `Measured mobile PageSpeed score: ${Math.round(number(audit.mobileScore))}.`, 'Slow mobile experiences reduce engagement and conversion.', 'Performance and conversion opportunity.', 'Optimize images, reduce blocking JavaScript, improve caching, and address Core Web Vitals diagnostics.', 'Re-run mobile PageSpeed and compare measured metrics.', performanceEvidence, false, context, { metric: { value: Math.round(number(audit.mobileScore)), evidenceState: 'measured' } }));
  if (audit.hasSchema === false) findings.push(finding(lead.id, 'schema', 'high', 'Local business schema is missing', 'No suitable LocalBusiness structured data was detected.', 'Structured data clarifies the entity, services, location, and contact facts.', 'High AI-search and rich-result opportunity.', 'Generate deterministic JSON-LD from approved business facts.', 'Validate JSON-LD and confirm it matches visible content.', seoEvidence, true, context));
  if (audit.phoneOnPage === false || (!text(lead.phone) && audit.phoneOnPage !== true)) findings.push(finding(lead.id, 'local', 'medium', 'Phone contact signal is incomplete', 'A consistent phone contact was not confirmed.', 'Local visitors need a direct and consistent conversion action.', 'Medium local conversion opportunity.', 'Add the approved phone number as visible text and a clickable tel link.', 'Test on mobile and compare against approved business facts.', [...mapsEvidence, ...seoEvidence], true, context));
  if (audit.addressOnPage === false || (!text(lead.address) && audit.addressOnPage !== true)) findings.push(finding(lead.id, 'local', 'medium', 'Address or service-area signal is incomplete', 'A complete location/service-area signal was not confirmed.', 'Consistent location information supports local entity recognition.', 'Medium local visibility opportunity.', 'Add the approved address or service areas consistently in visible content and schema.', 'Compare website, schema, and business profile data.', [...mapsEvidence, ...seoEvidence], true, context));
  if (audit.faqPresent === false) findings.push(finding(lead.id, 'geo', 'medium', 'Direct-answer content is limited', 'No FAQ or question-led content was detected.', 'Direct, factual answers improve usability and AI-answer readiness.', 'Medium AI-search opportunity.', 'Add concise FAQs based on genuine customer questions and approved facts.', 'Confirm visible answers and valid FAQ schema only where eligible.', seoEvidence, true, context));
  if (audit.analyticsPresent === false) findings.push(finding(lead.id, 'analytics', 'medium', 'Conversion measurement is missing', 'No supported analytics or tag manager signal was detected.', 'Improvements cannot be evaluated without defined conversion events.', 'Medium decision-quality risk.', 'Configure privacy-aware analytics and events for calls, forms, bookings, and key CTAs.', 'Trigger each event and verify collection.', seoEvidence, false, context));
  if (!findings.length) findings.push(finding(lead.id, 'trust', 'win', 'No critical deterministic gaps detected', 'The supplied evidence did not trigger a critical deterministic rule.', 'Positive signals should be retained while unmeasured areas remain explicit.', 'Current evidence indicates a stable foundation.', 'Preserve current strengths and complete any not-measured checks.', 'Re-run a complete audit after material changes.', evidence.map(item => item.id), false, context));
  return findings;
}
export function calculatePriority(businessImpact, severity, estimatedHours) {
  const impact = clamp(businessImpact, 0, 100);
  const hours = Math.max(0.25, number(estimatedHours, 1));
  const score = Math.round((impact * (SEVERITY_WEIGHT[severity] ?? 1)) / hours * 10) / 10;
  return { score, priority: score >= 150 ? 'very-high' : score >= 60 ? 'high' : score >= 20 ? 'medium' : 'low' };
}
function impactNumber(severity) { return ({ critical: 95, high: 75, medium: 50, low: 25, info: 10, win: 0 })[severity] ?? 25; }
export function generateTasks(lead, findings = [], context = {}) {
  return findings.filter(item => item.severity !== 'win' && item.severity !== 'info').map(item => {
    const category = FINDING_TO_TASK_CATEGORY[item.category] || 'SEO';
    const estimatedHours = TASK_DEFAULT_HOURS[category] || 2;
    const priorityResult = calculatePriority(impactNumber(item.severity), item.severity, estimatedHours);
    const annualRevenueEstimate = Math.round((priorityResult.score * 35) / 100) * 100;
    return { ...base('Task', context), leadId: lead.id, findingIds: [item.id], category, title: item.title, problem: item.description, reason: item.reason, businessImpact: item.businessImpact, implementation: item.implementation, validation: item.validation, priority: priorityResult.priority, priorityScore: priorityResult.score, estimatedHours, revenuePotential: annualRevenueEstimate, revenueEvidenceState: 'calculated', revenueAssumptions: 'Illustrative planning estimate; not measured revenue.', aiReady: Boolean(item.aiReady), aiAction: item.aiReady ? ({ Content: 'generate-article', Schema: 'generate-schema', 'AI Search': 'generate-faq', SEO: 'generate-meta', Local: 'generate-landing-page' }[category] || 'generate-fix-draft') : '', status: 'pending', assignee: '', dueDate: null };
  }).sort((a, b) => b.priorityScore - a.priorityScore);
}
function metric(value, evidenceState, label) { return { value, evidenceState, label }; }
export function assembleDossier(lead, evidenceBundle, findings, tasks, opportunity, audit = {}, context = {}) {
  const record = base('UnifiedDossier', context, 'draft');
  return {
    ...record, leadId: lead.id, lead, evidenceBundleId: evidenceBundle.id, evidenceBundleSha256: evidenceBundle.payloadSha256,
    scores: {
      opportunity: metric(opportunity.score, 'calculated', opportunity.tier),
      seo: metric(audit.seoScore ?? null, audit.seoScore == null ? 'not-measured' : 'measured', audit.seoScore == null ? 'Not measured' : 'SEO score'),
      mobile: metric(audit.mobileScore ?? null, audit.mobileScore == null ? 'not-measured' : 'measured', audit.mobileScore == null ? 'Not measured' : 'Mobile PageSpeed'),
      geo: metric(audit.geoScore ?? null, audit.geoScore == null ? 'not-measured' : 'calculated', audit.geoScore == null ? 'Not measured' : 'GEO readiness'),
      local: metric(audit.localScore ?? null, audit.localScore == null ? 'not-measured' : 'calculated', audit.localScore == null ? 'Not measured' : 'Local readiness'),
    },
    headline: findings.some(item => item.severity === 'critical') ? 'Critical growth foundation gaps detected' : 'Evidence-backed improvement opportunities identified',
    executiveSummary: `The dossier contains ${findings.length} findings and ${tasks.length} implementation tasks for ${lead.name}. Values are explicitly labelled as measured, observed, calculated, or not measured.`,
    findings, tasks, priorityActions: tasks.slice(0, 8).map(task => task.id),
    evidenceBoundary: 'Only supplied or captured evidence is represented. Not-measured data is not inferred. Revenue values are calculated planning estimates, not verified outcomes.',
    generatedAt: now(context), generatorVersion: ENGINE_VERSION,
  };
}
export function generateContentPlan(lead, findings = [], tasks = [], context = {}) {
  const record = base('ContentPlan', context, 'draft');
  const suggestions = [];
  const add = (type, title, action, inputs, expectedOutput, reason) => suggestions.push({ id: id('content', context), type, title, aiAction: action, requiredInputs: inputs, expectedOutput, reason, status: 'suggested', evidenceState: 'calculated' });
  if (!text(lead.website)) add('landing-page', `${lead.category || 'Service'} landing page`, 'generate-landing-page', ['approved business facts','service','location','keywords'], 'Conversion-optimized landing page draft', 'No owned website was detected.');
  if (findings.some(item => item.category === 'geo')) add('faq', `${lead.name} customer FAQ`, 'generate-faq', ['approved business facts','services','genuine customer questions'], '10–15 factual question-answer drafts', 'Direct-answer content gap detected.');
  if (findings.some(item => item.category === 'seo')) add('meta', 'Page metadata set', 'generate-meta', ['page content','target intent','approved service/location'], 'Unique title and 120–160 character meta description drafts', 'On-page SEO gap detected.');
  if (findings.some(item => item.category === 'schema')) add('schema', 'Structured data graph', 'generate-schema', ['approved business data','page type'], 'Valid JSON-LD matching visible content', 'Structured-data gap detected.');
  if (findings.some(item => item.category === 'content') || suggestions.length < 2) add('blog-post', `${lead.category || 'Business'} educational topic`, 'generate-article', ['topic','approved facts','tone','length'], 'SEO-oriented article draft requiring human review', 'Content depth opportunity.');
  return { ...record, leadId: lead.id, title: `${lead.name} content roadmap`, gapSummary: `${suggestions.length} evidence-linked content contracts generated.`, suggestions, sourceTaskIds: tasks.map(item => item.id), generatedAt: now(context) };
}
export async function analyzeLead(input = {}, audit = {}, context = {}) {
  const lead = normalizeLead(input, context);
  const evidence = [];
  evidence.push(await createEvidenceItem(lead.id, 'business-input', 'observed', { name: lead.name, address: lead.address, phone: lead.phone, website: lead.website, category: lead.category, city: lead.city }, lead.mapsUrl || lead.website, context));
  if (Object.keys(audit || {}).length) evidence.push(await createEvidenceItem(lead.id, 'on-page-seo', 'measured', audit, lead.website, context));
  const opportunity = calculateOpportunityScore(lead, audit);
  const findings = generateFindings(lead, audit, evidence, context);
  const tasks = generateTasks(lead, findings, context);
  const evidenceBundle = await lockEvidenceBundle(lead.id, evidence, ENGINE_VERSION, context);
  const dossier = assembleDossier(lead, evidenceBundle, findings, tasks, opportunity, audit, context);
  const contentPlan = generateContentPlan(lead, findings, tasks, context);
  return { lead, evidence, evidenceBundle, opportunity, findings, tasks, dossier, contentPlan };
}
export const CORE_ENGINE_VERSION = ENGINE_VERSION;

// Canonical growth architecture v1 (v9.19.0 foundation)
const PROVENANCE_DEFAULT_TRUST = Object.freeze({
  'direct-observation': 0.85,
  'google-first-party': 0.98,
  'first-party-measured': 0.96,
  'external-dataset': 0.70,
  'owner-reported': 0.80,
  'calculated': 0.75,
  'ai-inference': 0.15,
  'unknown': 0.05,
});

function unit(value, fallback = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return Math.min(1, Math.max(0, Number(fallback) || 0));
  return Math.min(1, Math.max(0, n > 1 ? n / 100 : n));
}

export function calculateEvidenceConfidence(components = {}) {
  const sourceTrust = unit(components.sourceTrust);
  const recency = unit(components.recency);
  const entityMatch = unit(components.entityMatch);
  const agreement = unit(components.agreement);
  const coverage = unit(components.coverage);
  if ([sourceTrust, recency, entityMatch, agreement, coverage].some(value => value <= 0)) return 0;
  const score = 100
    * (sourceTrust ** 0.30)
    * (recency ** 0.20)
    * (entityMatch ** 0.20)
    * (agreement ** 0.20)
    * (coverage ** 0.10);
  return Math.round(Math.min(100, Math.max(0, score)) * 10) / 10;
}

export function createEvidenceClaim(input = {}, context = {}) {
  const record = base('EvidenceClaim', context);
  const provenance = text(input.provenance) || 'unknown';
  const defaults = {
    sourceTrust: PROVENANCE_DEFAULT_TRUST[provenance] ?? PROVENANCE_DEFAULT_TRUST.unknown,
    recency: 1,
    entityMatch: 1,
    agreement: 1,
    coverage: 1,
  };
  const confidenceComponents = {
    sourceTrust: unit(input.confidenceComponents?.sourceTrust, defaults.sourceTrust),
    recency: unit(input.confidenceComponents?.recency, defaults.recency),
    entityMatch: unit(input.confidenceComponents?.entityMatch, defaults.entityMatch),
    agreement: unit(input.confidenceComponents?.agreement, defaults.agreement),
    coverage: unit(input.confidenceComponents?.coverage, defaults.coverage),
  };
  const confidence = Number.isFinite(Number(input.confidence))
    ? clamp(Number(input.confidence), 0, 100)
    : calculateEvidenceConfidence(confidenceComponents);
  const qualityState = text(input.qualityState)
    || (provenance === 'unknown' ? 'unknown' : provenance === 'ai-inference' ? 'suggested' : confidence >= 90 ? 'verified' : confidence >= 60 ? 'supported' : 'suggested');
  return {
    ...record,
    id: text(input.id) || record.id,
    businessId: text(input.businessId),
    field: text(input.field),
    value: structuredClone(input.value),
    provenance,
    qualityState,
    provider: text(input.provider),
    sourceUrl: text(input.sourceUrl),
    observedAt: text(input.observedAt) || now(context),
    confidence,
    confidenceComponents,
    evidenceIds: Array.isArray(input.evidenceIds) ? input.evidenceIds.map(text).filter(Boolean) : [],
    scope: input.scope && typeof input.scope === 'object' && !Array.isArray(input.scope) ? { ...input.scope } : {},
    payloadHash: text(input.payloadHash),
    supersededBy: text(input.supersededBy),
    note: text(input.note),
    source: { ...(input.source && typeof input.source === 'object' ? input.source : {}), provenance },
  };
}

function uniqueStrings(values = []) { return [...new Set(values.map(text).filter(Boolean))]; }

export function buildBusinessDigitalTwin(lead = {}, claims = [], context = {}) {
  const record = base('BusinessDigitalTwin', context);
  const claimValue = field => claims.find(claim => claim.field === field && claim.value != null)?.value;
  const domain = text(claimValue('identity.domain') ?? lead.website);
  const legalName = text(claimValue('identity.legalName'));
  const companyCode = text(claimValue('identity.companyCode'));
  const gbpId = text(claimValue('identity.googleBusinessProfileId'));
  const phoneClaims = claims.filter(claim => /(?:^|\.)phone(?:s)?$/i.test(claim.field)).flatMap(claim => Array.isArray(claim.value) ? claim.value : [claim.value]);
  const emailClaims = claims.filter(claim => /(?:^|\.)email(?:s)?$/i.test(claim.field)).flatMap(claim => Array.isArray(claim.value) ? claim.value : [claim.value]);
  const addressClaims = claims.filter(claim => /(?:^|\.)address(?:es)?$/i.test(claim.field)).flatMap(claim => Array.isArray(claim.value) ? claim.value : [claim.value]);
  return {
    ...record,
    id: text(lead.digitalTwinId) || record.id,
    businessId: text(lead.id) || record.id,
    identity: {
      name: text(lead.name),
      legalName,
      companyCode,
      domain,
      googleBusinessProfileId: gbpId,
      phones: uniqueStrings([lead.phone, ...phoneClaims]),
      emails: uniqueStrings(emailClaims),
      addresses: uniqueStrings([lead.address, ...addressClaims]),
      serviceAreas: uniqueStrings(Array.isArray(lead.serviceAreas) ? lead.serviceAreas : []),
    },
    offerGraph: {}, customerGraph: {}, conversionGraph: {}, contentGraph: {}, proofGraph: {}, competitorGraph: {},
    executionGraph: { findingIds: [], opportunityIds: [], taskIds: [], actionIds: [], executionIds: [], verificationIds: [] },
    metricGraph: {}, evidenceClaimIds: uniqueStrings(claims.map(claim => claim.id)), economicsId: '',
    source: { canonicalFrom: 'lead+evidence-claims' },
  };
}

export function calculateGrowthOpportunity(input = {}) {
  const dimensions = [
    ["revenuePotential", 0.30],
    ["conversionImpact", 0.20],
    ["demandGap", 0.15],
    ["competitiveGap", 0.15],
    ["urgency", 0.10],
    ["evidenceConfidence", 0.10],
  ];
  let weighted = 0;
  let availableWeight = 0;
  for (const [key, weight] of dimensions) {
    if (input[key] === null || input[key] === undefined || !Number.isFinite(Number(input[key]))) continue;
    weighted += weight * unit(input[key]);
    availableWeight += weight;
  }
  const opportunity = availableWeight > 0 ? weighted / availableWeight : 0;
  const ease = unit(input.ease);
  const risk = unit(input.risk);
  const executionModifier = (0.55 + 0.45 * ease) * (1 - 0.50 * risk);
  const priorityScore = 100 * opportunity * executionModifier;
  return {
    componentCoveragePercent: Math.round(availableWeight * 1000) / 10,
    opportunityScore: Math.round(opportunity * 1000) / 10,
    executionModifier: Math.round(executionModifier * 1000) / 1000,
    priorityScore: Math.round(Math.min(100, Math.max(0, priorityScore)) * 10) / 10,
  };
}

export function createGrowthOpportunity(input = {}, context = {}) {
  const record = base('Opportunity', context);
  const score = calculateGrowthOpportunity(input);
  return {
    ...record,
    id: text(input.id) || record.id,
    businessId: text(input.businessId),
    findingIds: Array.isArray(input.findingIds) ? uniqueStrings(input.findingIds) : [],
    evidenceClaimIds: Array.isArray(input.evidenceClaimIds) ? uniqueStrings(input.evidenceClaimIds) : [],
    title: text(input.title), objective: text(input.objective), category: text(input.category) || 'seo', status: text(input.status) || 'open',
    revenuePotential: input.revenuePotential == null ? null : unit(input.revenuePotential), conversionImpact: input.conversionImpact == null ? null : unit(input.conversionImpact), demandGap: input.demandGap == null ? null : unit(input.demandGap), competitiveGap: input.competitiveGap == null ? null : unit(input.competitiveGap), urgency: input.urgency == null ? null : unit(input.urgency), evidenceConfidence: unit(input.evidenceConfidence), ease: unit(input.ease), risk: unit(input.risk),
    ...score,
    expectedValue: {
      low: Number.isFinite(Number(input.expectedValue?.low)) ? Number(input.expectedValue.low) : null,
      high: Number.isFinite(Number(input.expectedValue?.high)) ? Number(input.expectedValue.high) : null,
      currency: text(input.expectedValue?.currency) || 'EUR',
      basis: text(input.expectedValue?.basis) || 'Not calculated',
    },
    source: { ...(input.source && typeof input.source === 'object' ? input.source : {}), compiler: 'canonical-opportunity-v1' },
  };
}

export function createGrowthAction(input = {}, context = {}) {
  const record = base('GrowthAction', context, 'draft');
  const actionId = text(input.id) || record.id;
  const businessId = text(input.businessId);
  const actionType = text(input.actionType);
  const target = text(input.target);
  const idempotencyKey = text(input.idempotencyKey) || `${businessId}:${actionType}:${target || actionId}`;
  return {
    ...record,
    id: actionId, businessId, opportunityId: text(input.opportunityId), objective: text(input.objective), actionType, target,
    reason: text(input.reason), evidenceClaimIds: Array.isArray(input.evidenceClaimIds) ? uniqueStrings(input.evidenceClaimIds) : [],
    expectedValue: {
      low: Number.isFinite(Number(input.expectedValue?.low)) ? Number(input.expectedValue.low) : null,
      high: Number.isFinite(Number(input.expectedValue?.high)) ? Number(input.expectedValue.high) : null,
      currency: text(input.expectedValue?.currency) || 'EUR', basis: text(input.expectedValue?.basis) || 'Not calculated',
    },
    confidence: clamp(input.confidence, 0, 100), risk: unit(input.risk), effort: unit(input.effort),
    cost: { amount: Number.isFinite(Number(input.cost?.amount)) ? Number(input.cost.amount) : null, currency: text(input.cost?.currency) || 'EUR', providerCost: Number.isFinite(Number(input.cost?.providerCost)) ? Number(input.cost.providerCost) : null },
    dependencies: Array.isArray(input.dependencies) ? uniqueStrings(input.dependencies) : [], reversible: Boolean(input.reversible), rollback: input.rollback && typeof input.rollback === 'object' ? structuredClone(input.rollback) : {}, approvalPolicy: text(input.approvalPolicy), executionConnector: text(input.executionConnector), verificationPlan: input.verificationPlan && typeof input.verificationPlan === 'object' ? structuredClone(input.verificationPlan) : {}, idempotencyKey, status: text(input.status) || 'draft',
    source: { ...(input.source && typeof input.source === 'object' ? input.source : {}), contract: 'growth-action-v1' },
  };
}

export function createVerificationContract(input = {}, context = {}) {
  const record = base('Verification', context, 'active');
  return {
    ...record,
    id: text(input.id) || record.id, businessId: text(input.businessId), actionId: text(input.actionId), executionId: text(input.executionId),
    precondition: input.precondition && typeof input.precondition === 'object' ? structuredClone(input.precondition) : {},
    postcondition: input.postcondition && typeof input.postcondition === 'object' ? structuredClone(input.postcondition) : {},
    measurement: input.measurement && typeof input.measurement === 'object' ? structuredClone(input.measurement) : {},
    evidenceClaimIds: Array.isArray(input.evidenceClaimIds) ? uniqueStrings(input.evidenceClaimIds) : [], checkedAt: text(input.checkedAt) || null, status: text(input.status) || 'pending', note: text(input.note),
    source: { ...(input.source && typeof input.source === 'object' ? input.source : {}), contract: 'verification-v1' },
  };
}
