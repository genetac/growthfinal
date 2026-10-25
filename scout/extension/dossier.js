import { generateUUID } from './utils/uuid.js';

const app = document.getElementById('app');
const leadTitle = document.getElementById('leadTitle');
const refreshState = document.getElementById('refreshState');
const dossierParams = new URLSearchParams(location.search);
const leadId = dossierParams.get('leadId') || '';
const focusJobId = dossierParams.get('focusJob') || '';
let currentPayload = null;
let fetching = false;
let currentFingerprint = '';
let latestPayloadV69 = null;

// v9.7.0.0 — mobile extension browsers can report a desktop-sized layout even
// on a phone. Mark the dossier by input mode/host as well as CSS width so its
// eight-section navigation remains swipeable in Quetta's desktop-site mode.
const dossierUserAgentV9700 = String(navigator.userAgent || '');
const dossierQuettaV9700 = /quetta/i.test(dossierUserAgentV9700);
const dossierAndroidV9700 = /android/i.test(dossierUserAgentV9700);
const dossierCoarseV9700 = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
if (dossierQuettaV9700 || dossierAndroidV9700 || dossierCoarseV9700) {
  document.documentElement.dataset.dossierSurface = 'mobile';
  document.body.classList.add('mobile-dossier-surface-v9700');
  if (dossierQuettaV9700) document.body.classList.add('quetta-dossier-surface-v9700');
}


const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (value) => value ? new Date(value).toLocaleString() : 'Not recorded';
const val = (value, fallback = 'Not captured') => value === 0 ? '0' : (value ? String(value) : fallback);
const list = (items, klass = '', empty = 'No data captured.') => {
  const entries = (Array.isArray(items) ? items : []).filter(Boolean);
  return entries.length ? `<ul class="issue-list ${klass}">${entries.map((item) => `<li>${esc(typeof item === 'string' ? item : JSON.stringify(item))}</li>`).join('')}</ul>` : `<p class="empty">${esc(empty)}</p>`;
};
const status = (value) => `<span class="status ${esc(value || 'queued')}">${esc(value || 'queued')}</span>`;
const jobLabel = (job) => job.type === 'pitch' ? 'Pitch deck' : job.type === 'brief' ? 'Sales brief' : 'Schema draft';
const jobIcon = (job) => job.type === 'pitch' ? '🏆' : job.type === 'brief' ? '📋' : '⚡';
const metric = (label, value) => `<article class="metric"><span>${esc(label)}</span><b>${esc(value)}</b></article>`;
const signal = (label, value) => `<div class="signal"><span>${esc(label)}</span><b>${esc(val(value))}</b></div>`;

// v9.18.2 — Dossier reads one durable Google Maps evidence snapshot first,
// then falls back to legacy top-level fields and browser observation rows.
function mapsFactsV9182(item = {}) {
  const scan = item?.scanMeta || {};
  const evidence = item?.mapsEvidence || scan?.mapsEvidence || {};
  const observations = [
    ...(Array.isArray(evidence?.observations) ? evidence.observations : []),
    ...(Array.isArray(scan?.browserObservations) ? scan.browserObservations : []),
    ...(Array.isArray(item?.mapsBrowserObservations) ? item.mapsBrowserObservations : [])
  ];
  const observed = (field) => {
    const aliases = field === 'mapsWebsite' ? ['website', 'mapsWebsite'] : [field];
    const hit = observations.find((entry) => aliases.includes(String(entry?.field || '').trim()) && entry?.value !== null && entry?.value !== undefined && String(entry.value).trim());
    return hit ? String(hit.value).trim() : '';
  };
  const text = (...values) => values.find((value) => value !== null && value !== undefined && String(value).trim()) ?? '';
  const metricValue = (...values) => values.find((value) => value !== null && value !== undefined && value !== '') ?? null;
  return {
    name:String(text(item?.name, evidence?.name, observed('name')) || ''),
    category:String(text(item?.category, evidence?.category, observed('category')) || ''),
    address:String(text(item?.address, evidence?.address, observed('address')) || ''),
    phone:String(text(item?.phone, evidence?.phone, observed('phone')) || ''),
    hours:String(text(item?.hours, evidence?.hours, observed('hours'), item?.companyResearch?.suggestions?.openingHours?.[0]?.value) || ''),
    mapsWebsite:String(text(item?.mapsWebsite, evidence?.mapsWebsite, observed('mapsWebsite')) || ''),
    suggestedWebsite:String(text(item?.suggestedWebsite, item?.companyResearch?.suggestions?.website?.value) || ''),
    rating:metricValue(item?.rating, item?.reviewAudit?.rating, evidence?.rating, observed('rating')),
    reviewCount:metricValue(item?.reviewCount, item?.reviewAudit?.count, evidence?.reviewCount, observed('reviewCount')),
    mapsUrl:String(text(item?.mapsUrl, evidence?.mapsUrl) || ''),
    observations
  };
}


// v8.20 — portable pitch / sales brief views. These actions only expose
// already-completed saved outputs; they never queue or alter AI work.
function artifactTypeV820(job = {}) {
  const raw = String(job?.type || job?.jobType || job?.artifactType || '').toLowerCase();
  return raw.includes('pitch') ? 'pitch' : (raw.includes('brief') || raw.includes('sales') ? 'brief' : (raw.includes('schema') ? 'schema' : ''));
}
function artifactControlsHtmlV820(job = {}) {
  const type = artifactTypeV820(job);
  if (!['pitch', 'brief'].includes(type) || !job?.id) return '';
  const id = esc(job.id);
  return `<button type="button" class="mini-btn" data-open-artifact-v820="${id}">Open new tab</button><button type="button" class="mini-btn" data-download-artifact-v820="${id}">Download HTML</button>`;
}
function artifactFilenameV820(job = {}, businessName = '') {
  const type = artifactTypeV820(job) === 'pitch' ? 'pitch-deck' : 'sales-brief';
  return `${slugV69(businessName || job.businessName || 'lead')}-${type}.html`;
}
function standaloneArtifactHtmlV820(job = {}, businessName = '') {
  const raw = String(job?.result ?? job?.output ?? job?.content ?? '');
  if (!raw.trim()) throw new Error('The saved deliverable has no HTML output.');
  if (/<html[\s>]/i.test(raw)) return raw;
  const title = `${businessName || job.businessName || 'Lead'} — ${artifactTypeV820(job) === 'pitch' ? 'Pitch deck' : 'Sales brief'}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=0.5, maximum-scale=5, user-scalable=yes"><title>${esc(title)}</title><style>body{margin:0;background:#f4f7fb;color:#173d65;font:15px/1.55 Inter,system-ui,sans-serif}.artifact-wrap{max-width:1100px;margin:0 auto;padding:26px 18px}</style></head><body><main class="artifact-wrap">${raw}</main></body></html>`;
}
function downloadArtifactHtmlV820(jobId) {
  const job = getJobById(jobId);
  if (!job || !['pitch', 'brief'].includes(artifactTypeV820(job))) return;
  try {
    const html = standaloneArtifactHtmlV820(job, currentPayload?.item?.name || job.businessName || 'lead');
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.download = artifactFilenameV820(job, currentPayload?.item?.name || job.businessName || 'lead');
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3500);
  } catch (error) { alert(error?.message || 'Could not download this artifact.'); }
}
function openArtifactInNewTabV820(jobId) {
  const job = getJobById(jobId);
  if (!job || !['pitch', 'brief'].includes(artifactTypeV820(job))) return;
  const url = chrome.runtime.getURL(`artifact-view.html?leadId=${encodeURIComponent(leadId)}&jobId=${encodeURIComponent(job.id)}`);
  if (chrome.tabs?.create) chrome.tabs.create({ url }).catch(() => window.open(url, '_blank', 'noopener'));
  else window.open(url, '_blank', 'noopener');
}

function socialList(raw = {}) {
  return Object.entries(raw.socialMedia || {}).filter(([, url]) => Boolean(url)).map(([name]) => name).join(', ') || 'No social profile links captured';
}

function companyFactListV9163(facts = [], empty = 'Not observed') {
  const rows = (Array.isArray(facts) ? facts : []).filter((fact) => fact?.value);
  return rows.length
    ? `<ul class="issue-list good">${rows.map((fact) => `<li>${esc(fact.value)}${fact.role ? ` · ${esc(fact.role)}` : ''}${fact.sourceUrl ? ` · <a href="${esc(fact.sourceUrl)}" target="_blank" rel="noreferrer">source</a>` : ''}</li>`).join('')}</ul>`
    : `<p class="empty">${esc(empty)}</p>`;
}

function registryCompanyListV9171(companies = [], empty = 'No other Rekvizitai company candidates were observed.') {
  const rows = (Array.isArray(companies) ? companies : []).filter((company) => company?.url);
  return rows.length
    ? `<ul class="issue-list warn">${rows.map((company) => `<li><a href="${esc(company.url)}" target="_blank" rel="noreferrer">${esc(company.legalName || company.title || 'Related Rekvizitai company')}</a> · ${esc(company.address || company.city || 'Address not observed')} · ${esc(company.otherCity ? 'other city — not merged' : `${company.matchState || 'different/unverified address'} — not merged`)}</li>`).join('')}</ul>`
    : `<p class="empty">${esc(empty)}</p>`;
}

function deliverableHtml(job) {
  const elapsed = job.durationMs != null ? `${Math.max(1, Math.round(job.durationMs / 1000))} sec` : job.status === 'running' ? 'currently running' : 'not timed';
  const copy = job.error ? `<p>${esc(job.error)}</p>` : `<p>${esc(job.provider || 'deterministic')} · ${esc(job.model || 'evidence template')} · ${esc(elapsed)}</p>`;
  const complete = job.status === 'complete' && job.result;
  const approval = job.approval?.state || 'draft';
  const approvalControl = complete ? `<label class="approval-inline">Approval <select data-approval-job="${esc(job.id)}"><option value="draft" ${approval === 'draft' ? 'selected' : ''}>Draft</option><option value="reviewed" ${approval === 'reviewed' ? 'selected' : ''}>Reviewed</option><option value="client-ready" ${approval === 'client-ready' ? 'selected' : ''}>Client-ready</option></select></label>` : '';
  const actions = complete
    ? `${approvalControl}<button class="mini-btn" data-toggle-job="${esc(job.id)}">Open in dossier</button><button class="mini-btn" data-max-job="${esc(job.id)}">Maximize</button>${artifactControlsHtmlV820(job)}`
    : job.status === 'error' || job.status === 'cancelled'
      ? `<button class="mini-btn" data-retry-job="${esc(job.id)}">Retry</button>`
      : '';
  return `<article class="deliverable deliverable-panel" data-deliverable="${esc(job.id)}"><div class="deliverable-row"><div class="deliverable-head"><b>${jobIcon(job)} ${esc(jobLabel(job))} ${status(job.status)}</b>${copy}</div><div class="deliverable-actions">${actions}</div></div>${complete ? `<div class="deliverable-content" data-deliverable-content="${esc(job.id)}" hidden></div>` : ''}</article>`;
}

function getJobById(jobId) {
  return (currentPayload?.jobs || []).find((job) => job.id === jobId) || null;
}

function panelForJob(jobId) {
  return document.querySelector(`[data-deliverable="${CSS.escape(jobId)}"]`);
}

function contentForJob(jobId) {
  return document.querySelector(`[data-deliverable-content="${CSS.escape(jobId)}"]`);
}

function mountInlineDeliverable(job) {
  const host = contentForJob(job.id);
  if (!host || host.dataset.mounted === 'true') return;
  host.dataset.mounted = 'true';
  const toolbar = document.createElement('div');
  toolbar.className = 'deliverable-preview-toolbar';
  toolbar.innerHTML = `<span>${jobIcon(job)} ${jobLabel(job)} · stored inside this live dossier</span><div><button class="mini-btn" data-max-job="${esc(job.id)}">Maximize</button><button class="mini-btn" data-close-job="${esc(job.id)}">Close</button></div>`;
  host.appendChild(toolbar);
  if (job.type === 'schema') {
    const pre = document.createElement('pre');
    pre.className = 'schema-output';
    pre.textContent = job.result || '';
    host.appendChild(pre);
  } else {
    const frame = document.createElement('iframe');
    frame.className = 'deliverable-frame';
    frame.title = `${jobLabel(job)} for ${job.businessName || 'business'}`;
    frame.setAttribute('sandbox', 'allow-popups');
    frame.srcdoc = job.result || '<p>No content returned.</p>';
    host.appendChild(frame);
  }
}

function openInlineJob(jobId, scroll = false) {
  const job = getJobById(jobId);
  const panel = panelForJob(jobId);
  const host = contentForJob(jobId);
  if (!job || !panel || !host) return;
  mountInlineDeliverable(job);
  host.hidden = false;
  panel.classList.add('is-open');
  const toggle = document.querySelector(`[data-toggle-job="${CSS.escape(jobId)}"]`);
  if (toggle) toggle.textContent = 'Close output';
  if (scroll) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeInlineJob(jobId) {
  const panel = panelForJob(jobId);
  const host = contentForJob(jobId);
  if (!panel || !host) return;
  panel.classList.remove('is-open', 'is-maximized');
  host.hidden = true;
  const toggle = document.querySelector(`[data-toggle-job="${CSS.escape(jobId)}"]`);
  if (toggle) toggle.textContent = 'Open in dossier';
  const max = document.querySelector(`[data-max-job="${CSS.escape(jobId)}"]`);
  if (max) max.textContent = 'Maximize';
}

function toggleMaximizeJob(jobId) {
  const panel = panelForJob(jobId);
  if (!panel) return;
  if (!panel.classList.contains('is-open')) openInlineJob(jobId);
  const maximize = !panel.classList.contains('is-maximized');
  document.querySelectorAll('.deliverable-panel.is-maximized').forEach((entry) => {
    entry.classList.remove('is-maximized');
    const id = entry.dataset.deliverable;
    document.querySelectorAll(`[data-max-job="${CSS.escape(id)}"]`).forEach((button) => { button.textContent = 'Maximize'; });
  });
  if (maximize) {
    panel.classList.add('is-maximized');
    document.querySelectorAll(`[data-max-job="${CSS.escape(jobId)}"]`).forEach((button) => { button.textContent = 'Restore'; });
  }
}

function render(payload) {
  latestPayloadV69 = arguments[0] || null;
  currentPayload = payload;
  const rawItemV9182 = payload.item || {};
  const mapsV9182 = mapsFactsV9182(rawItemV9182);
  const item = { ...rawItemV9182, name:mapsV9182.name || rawItemV9182.name, category:mapsV9182.category || rawItemV9182.category, address:mapsV9182.address || rawItemV9182.address, phone:mapsV9182.phone || rawItemV9182.phone, hours:mapsV9182.hours || rawItemV9182.hours, mapsWebsite:mapsV9182.mapsWebsite || rawItemV9182.mapsWebsite, mapsUrl:mapsV9182.mapsUrl || rawItemV9182.mapsUrl, rating:rawItemV9182.rating ?? mapsV9182.rating, reviewCount:rawItemV9182.reviewCount ?? mapsV9182.reviewCount };
  const jobs = Array.isArray(payload.jobs) ? payload.jobs.slice().sort((a,b) => Number(b.createdAt||0)-Number(a.createdAt||0)) : [];
  const scan = item.scanMeta || {};
  const seo = item.seoAudit || {};
  const raw = seo.raw || {};
  const page = item.pageSpeed || {};
  const reviews = item.reviewAudit || {};
  const workflow = item.workflow || payload.workflow || {};
  const agency = payload.agency || {};
  const template = (agency.templates || []).find((entry) => entry.id === workflow.templateId) || null;
  const activities = Array.isArray(workflow.activities) ? workflow.activities.slice().reverse() : [];
  const websiteCandidates = [...new Set([item.mapsWebsite, item.suggestedWebsite, ...(item.websiteSuggestions || []).map((entry) => entry?.url)].filter(Boolean))];
  const sources = Array.isArray(scan.sources) ? scan.sources : [];
  const browserObservations = Array.isArray(scan.browserObservations) && scan.browserObservations.length ? scan.browserObservations : mapsV9182.observations;
  const companyResearch = item.companyResearch || {};
  const company = companyResearch.suggestions || {};
  const companyGaps = Array.isArray(companyResearch.gapAnalysis?.missing) ? companyResearch.gapAnalysis.missing : [];
  const websiteCheck = companyResearch.websiteCheck || null;
  const companyGapMarkup = companyGaps.length
    ? `<ul class="issue-list warn">${companyGaps.map((gap) => `<li><b>${esc(gap.label || 'Missing piece')}</b>${gap.detail ? ` · ${esc(gap.detail)}` : ''}${gap.offer ? `<br><small>Focused offer: ${esc(gap.offer)}</small>` : ''}</li>`).join('')}</ul>`
    : '<p class="empty">No requested public-presence gap remained after this scan.</p>';
  const actions = item.opportunityScore?.reasons || seo.issues || [];
  const competitorRows = (item.competitorData?.competitors || []).map((entry) => `<li>#${esc(entry.rank || entry.position || '—')} ${esc(entry.domain || entry.url || 'competitor')}${entry.seoScore != null ? ` · SEO ${esc(entry.seoScore)}` : ''}</li>`).join('') || '<li>No competitor context captured.</li>';
  leadTitle.textContent = item.name ? `${item.name} — Live dossier` : 'Unified Lead Dossier';
  document.title = item.name ? `${item.name} — Unified Lead Dossier` : 'Unified Lead Dossier';
  app.innerHTML = `
    <section class="hero"><div class="hero-grid"><div><span class="eyebrow" style="color:#91e8d7">LIVE UNIFIED LEAD DOSSIER</span><h1>${esc(item.name || 'Unnamed business')}</h1><p>${esc([item.category, item.address, item.phone].filter(Boolean).join(' · ') || 'Scanner observations and team workflow live here.')}</p><div class="hero-meta"><span class="pill">Scanned ${esc(fmt(scan.capturedAt))}</span><span class="pill">Workflow: ${esc(workflow.stage || 'new')}</span><span class="pill">${esc(scan.claimRules || 'Confirm owner-controlled facts before sharing.')}</span></div></div><span class="pill confidence-${esc(scan.confidence || 'medium')}">${esc(scan.confidence || 'medium')} confidence</span></div></section>
    <section class="metric-grid">${metric('Lead-priority estimate', val(item.opportunityScore?.score, '—'))}${metric('On-page checklist', seo.score != null ? `${seo.score}/100` : '—')}${metric('Mobile PageSpeed', page.mobileScore != null ? `${page.mobileScore}/100` : 'Not measured')}${metric('Profile checklist', item.gbpAudit?.score != null ? `${item.gbpAudit.score}/5` : '—')}${metric('Maps rating observed', reviews.rating != null ? `${reviews.rating} ★` : 'Not measured')}</section>
    <section class="section"><div class="section-header"><div><h2>Priority actions</h2><p>Evidence-led work that should be reviewed before the next call or proposal.</p></div></div><div class="section-body"><div class="top-actions">${(actions || []).slice(0, 8).map((action) => `<div class="top-action">${esc(action)}</div>`).join('') || '<p class="empty">No priority actions captured.</p>'}</div></div></section>
    <section class="section"><div class="section-header"><div><h2>Scanner evidence</h2><p>All captured business, website, SEO, reputation, speed, and competitor signals.</p></div></div><div class="section-body"><div class="grid">
      <article class="card"><h3>Business & Google Business Profile</h3><p><b>Category:</b> ${esc(val(item.category))}<br><b>Address:</b> ${esc(val(item.address))}<br><b>Phone:</b> ${esc(val(item.phone))}<br><b>Hours:</b> ${esc(val(item.hours))}<br><b>Maps website:</b> ${esc(val(item.mapsWebsite || 'Not listed'))}</p><h4>Profile completeness checklist</h4>${list((item.gbpAudit?.missingFields || []).map((field) => `Missing: ${field}`), 'critical', 'All audited GBP fields are present.')}<h4>Google Maps</h4>${item.mapsUrl ? `<a href="${esc(item.mapsUrl)}" target="_blank" rel="noreferrer">Open captured profile</a>` : '<p class="empty">No Maps profile URL captured.</p>'}</article>
      <article class="card"><h3>Company, contacts & decision-maker evidence</h3><p><b>Google lookup sequence:</b> ${esc((companyResearch.queries || []).filter((query) => Number(query.pagesRead || 0) > 0).map((query) => query.query).join(' → ') || 'Not run')}<br><b>Automatic public-page read:</b> ${esc(companyResearch.error || (Number(companyResearch.summary?.sourcesRead || 0) > 0 ? `${Number(companyResearch.summary.sourcesRead)} source pages completed` : 'No readable company page yet'))}<br><b>Selected Rekvizitai company:</b> ${esc(companyResearch.registrySelection ? `${companyResearch.registrySelection.legalName || companyResearch.registrySelection.title || 'Matched company'} · ${companyResearch.registrySelection.address || companyResearch.registrySelection.city || 'address not published'} · ${companyResearch.registrySelection.sameAddress ? 'equal Maps address' : companyResearch.registrySelection.matchState || 'same-area fallback'}` : 'No address-matched company selected')}<br><b>Legal name:</b> ${esc(val(company.legalName?.value, 'Not observed'))}<br><b>Company code:</b> ${esc(val(company.companyCode?.value, 'Not observed'))}<br><b>VAT code:</b> ${esc(val(company.vatCode?.value, 'Not observed'))}<br><b>Registered office:</b> ${esc(val(company.registeredAddress?.value, 'Not observed'))}<br><b>Ownership record:</b> ${esc(val(company.ownershipSummary?.value, 'Not observed'))}<br><b>Opening hours:</b> ${esc((company.openingHours || []).map((fact) => fact.value).join(' · ') || item.hours || 'Not observed')}<br><b>Hours on Maps website:</b> ${esc(websiteCheck?.url ? (websiteCheck.hoursObserved ? (websiteCheck.openingHours || []).join(' · ') || 'Observed' : 'Not observed') : 'No Maps website')}<br><b>Orders through website:</b> ${esc(websiteCheck?.url ? (websiteCheck.onlineOrderingObserved ? 'Order action observed' : websiteCheck.reservationObserved ? 'Booking / reservation observed; no order action' : 'No order or booking action observed') : 'No Maps website')}</p><h4>Missing pieces & focused offer</h4>${companyGapMarkup}<h4>Other Rekvizitai companies — kept separate</h4>${registryCompanyListV9171(companyResearch.registryAlternatives)}<h4>Managers, directors, founders & owners</h4>${companyFactListV9163([...(company.managers || []), ...(company.directors || []), ...(company.founders || []), ...(company.owners || [])], 'No named decision-maker was publicly observed.')}<h4>Public business phones</h4>${companyFactListV9163(company.phones, 'No source-linked business phone observed.')}<h4>Public business emails</h4>${companyFactListV9163(company.emails, 'No source-linked business email observed.')}<h4>Public company addresses</h4>${companyFactListV9163(company.addresses, 'No additional company address observed.')}<h4>Public social profiles</h4>${companyFactListV9163(company.socialProfiles, 'No identity-matched social profile observed.')}<p><small>Other-city Rekvizitai records are never merged into this selected Maps business. General company contacts are not labelled as an owner’s direct contact unless the source explicitly says so.</small></p></article>
      <article class="card"><h3>Website & reputation</h3><p><b>Maps-page rating observed:</b> ${esc(val(reviews.rating, '—'))} ★ · ${esc(val(reviews.count, '—'))} reviews<br><small>Observed from the Maps page at scan time; refresh before a client-facing claim.</small></p><h4>Website candidates</h4>${websiteCandidates.length ? `<ul class="issue-list good">${websiteCandidates.map((url) => `<li><a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(url)}</a></li>`).join('')}</ul>` : '<p class="empty">No website candidate captured.</p>'}<h4>Review signals</h4>${list(reviews.flags || [], 'good', 'No review flags captured.')}</article>
      <article class="card"><h3>On-page audit checklist</h3><p><b>Checklist:</b> ${esc(seo.score != null ? `${seo.score}/100` : 'Not scored')}<br><small>Calculated from captured page checks; not a Google rank.</small><br><b>Audited URL:</b> ${esc(val(seo.url))}</p><h4>Must fix</h4>${list(seo.issues || [], 'critical')}<h4>Should fix</h4>${list(seo.opportunities || [], 'warn')}<h4>Already good</h4>${list(seo.wins || [], 'good')}</article>
      <article class="card"><h3>Mobile PageSpeed measurement</h3><p><small>Measured mobile Lighthouse run for the captured URL; not field data or an outcome claim.</small></p><div class="signal-grid">${signal('Mobile PageSpeed', page.mobileScore != null ? `${page.mobileScore}/100` : null)}${signal('LCP', page.lcp)}${signal('TBT', page.tbt)}${signal('CLS', page.cls)}${signal('FCP', page.fcp)}${signal('Source', page.url)}</div><h4>Priority performance signals</h4>${list(page.issues || [], 'critical', 'No PageSpeed issues captured.')}</article>
      <article class="card"><h3>Technical signals</h3><div class="signal-grid">${signal('Title', raw.title)}${signal('Meta description', raw.metaDescription ? `${raw.metaDescription.length} chars · ${raw.metaDescription}` : null)}${signal('H1', raw.h1)}${signal('Local schema', raw.hasLocalBusinessSchema ? 'Detected' : 'Missing')}${signal('Mobile viewport', raw.mobileViewport ? 'Present' : 'Missing')}${signal('Canonical', raw.canonical ? 'Present' : 'Missing')}${signal('Analytics / GTM', raw.hasAnalytics ? 'Detected' : 'Not detected')}${signal('Phone on page', raw.phoneOnPage ? (raw.phoneClickable ? 'Clickable' : 'Found') : 'Not found')}${signal('Address on page', raw.addressOnPage ? 'Found' : 'Not found')}${signal('Open Graph image', raw.ogImage ? 'Set' : 'Missing')}${signal('Word count', raw.wordCount ? `${raw.wordCount} words` : null)}${signal('CMS', raw.cms)}</div></article>
      <article class="card"><h3>Social & competitors</h3><p><b>Social profiles:</b> ${esc(socialList(raw))}</p><h4>Top organic competitors</h4><ul class="issue-list warn">${competitorRows}</ul><h4>Lead-priority rationale</h4>${list(item.opportunityScore?.reasons || [], 'warn')}</article>
    </div></div></section>
    <section class="section"><div class="section-header"><div><h2>Lead workspace</h2><p>Current pipeline context and the activity history your team has recorded.</p></div></div><div class="section-body"><div class="grid"><article class="card"><h3>Pipeline & next action</h3><p><b>Stage:</b> ${esc(workflow.stage || 'new')}<br><b>Owner:</b> ${esc(workflow.owner || 'Unassigned')}<br><b>Business email:</b> ${esc(workflow.contactEmail || 'Not saved')}<br><b>Playbook:</b> ${esc(template?.name || workflow.templateId || 'Generic local business')}<br><b>Last outcome:</b> ${esc(workflow.callOutcome || 'Not recorded')}<br><b>Next action:</b> ${esc([workflow.nextActionDate, workflow.nextAction].filter(Boolean).join(' · ') || 'Not set')}</p><h4>Internal notes</h4><p>${esc(workflow.notes || 'No notes recorded.')}</p></article><article class="card"><h3>Contact history & comments</h3>${activities.length ? activities.map((entry) => `<article class="activity"><b>${esc(entry.type || 'note')}</b> · ${esc(entry.text || entry.outcome || 'Update')}<small>${esc(fmt(entry.createdAt))}${entry.outcome ? ` · Outcome: ${esc(entry.outcome)}` : ''}</small></article>`).join('') : '<p class="empty">No calls, emails, meetings, proposals, or notes have been recorded.</p>'}</article></div></div></section>
    <section class="section"><div class="section-header"><div><h2>AI deliverables</h2><p>Live job status. This document checks for new completions automatically.</p></div></div><div class="section-body">${jobs.length ? jobs.map(deliverableHtml).join('') : '<p class="empty">No Schema, Sales Brief, or Pitch Deck jobs have been queued yet.</p>'}</div></section>
    <section class="section"><div class="section-header"><div><h2>Evidence sources</h2><p>Field-level browser observations and the URLs they came from.</p></div></div><div class="section-body">${browserObservations.length ? `<article class="card"><h3>Google Maps browser observations</h3><p><small>These values were read from the live Maps page during this scan. A later incomplete/reopened Maps DOM cannot erase them.</small></p><div class="signal-grid">${browserObservations.map((observation) => signal(observation.label || observation.field || 'Observed field', observation.value)).join('')}</div>${item.mapsUrl ? `<p><a href="${esc(item.mapsUrl)}" target="_blank" rel="noreferrer">Open captured Maps profile ↗</a></p>` : ''}</article>` : '<p class="empty">No field-level Maps browser observations were retained.</p>'}${sources.length ? sources.map((source) => `<article class="source"><b>${esc(source.kind || 'Captured source')}</b><small>${esc(source.confidence || 'observed')} · captured ${esc(fmt(scan.capturedAt))}</small>${source.detail ? `<p>${esc(source.detail)}</p>` : ''}${source.url ? `<a href="${esc(source.url)}" target="_blank" rel="noreferrer">${esc(source.url)}</a>` : ''}</article>`).join('') : '<p class="empty">No source URLs were retained for this scan.</p>'}</div></section>
    <section class="section"><details class="details"><summary>Open captured raw evidence (for internal review)</summary><pre>${esc(JSON.stringify({ business: item, jobs: jobs.map(({result, ...job}) => job) }, null, 2))}</pre></details></section>
    <p class="footer">This live dossier refreshes when the scan state, lead workspace, or AI queue changes. Treat public scan data as observations; confirm ownership, services, pricing, hours, reviews, and other owner-controlled facts before sharing client-facing claims.</p>`;
  bindActions();
}

function bindActions() {
  document.querySelectorAll('[data-toggle-job]').forEach((button) => button.addEventListener('click', () => {
    const panel = panelForJob(button.dataset.toggleJob);
    if (panel?.classList.contains('is-open')) closeInlineJob(button.dataset.toggleJob);
    else openInlineJob(button.dataset.toggleJob, true);
  }));
  document.querySelectorAll('[data-close-job]').forEach((button) => button.addEventListener('click', () => closeInlineJob(button.dataset.closeJob)));
  document.querySelectorAll('[data-max-job]').forEach((button) => button.addEventListener('click', () => toggleMaximizeJob(button.dataset.maxJob)));
  document.querySelectorAll('[data-open-artifact-v820]').forEach((button) => button.addEventListener('click', () => openArtifactInNewTabV820(button.dataset.openArtifactV820)));
  document.querySelectorAll('[data-download-artifact-v820]').forEach((button) => button.addEventListener('click', () => downloadArtifactHtmlV820(button.dataset.downloadArtifactV820)));
  document.querySelectorAll('[data-retry-job]').forEach((button) => button.addEventListener('click', async () => {
    await chrome.runtime.sendMessage({ type: 'retry-ai-job', jobId: button.dataset.retryJob });
    load(true);
  }));
  document.querySelectorAll('[data-approval-job]').forEach((select) => select.addEventListener('change', async () => {
    select.disabled = true;
    const response = await chrome.runtime.sendMessage({ type: 'set-deliverable-approval-v62', jobId: select.dataset.approvalJob, approvalState: select.value, actor: currentPayload?.item?.workflow?.owner || '' });
    select.disabled = false;
    if (!response?.ok) alert(response?.error || 'Could not update approval.');
    load(true);
  }));
}

function payloadFingerprint(payload) {
  const item = payload?.item || {};
  return JSON.stringify({
    lead: leadId,
    scan: item?.scanMeta?.capturedAt || item?.scanMeta?.updatedAt || 0,
    workflow: item?.workflow?.updatedAt || item?.workflow || {},
    growthCampaign: [
      item?.growthCampaignPlanV9670?.revisionId || '',
      item?.growthCampaignPlanV9670?.status || '',
      item?.growthCampaignPlanV9670?.generatedAt || 0,
      item?.growthCampaignPlanV9670?.completedThroughDay || 0
    ],
    jobs: (payload?.jobs || []).map((job) => [job.id, job.status, job.updatedAt, job.completedAt, job.result?.length || 0]),
    liveResearch: [
      payload?.liveResearch?.keywordBootstrap?.updatedAt || payload?.liveResearch?.keywordBootstrap?.completedAt || 0,
      payload?.liveResearch?.keywordBootstrap?.cursor?.index || 0,
      payload?.liveResearch?.keywordBootstrap?.capturedQueryCount || 0,
      payload?.liveResearch?.visibleGoogle?.query || '',
      payload?.liveResearch?.stage || '',
      payload?.liveResearch?.businessResearchJob?.updatedAt || 0,
      payload?.liveResearch?.businessResearchJob?.stage || '',
      item?.researchCompletenessV1800?.score || 0,
      item?.researchCompletenessV1800?.compiledAt || 0,
      (item?.competitorIntelligenceV1800 || []).length
    ]
  });
}

async function load(force = false) {
  if (!leadId) {
    app.dataset.dossierState = 'no-selection';
    leadTitle.textContent = 'No business selected';
    refreshState.textContent = 'Selection required';
    app.innerHTML = '<section class="loading-card" aria-labelledby="dossierEmptyTitle"><div><h1 id="dossierEmptyTitle">Select a business to open its dossier</h1><p>Open a saved business from the Lead Desk or Scout scan results. No business or scan is selected in this tab.</p><a class="btn btn-primary" href="lead-desk.html">Choose a saved business</a> <a class="btn btn-secondary" href="sidepanel.html">Open Scout</a></div></section>';
    for (const id of ['downloadHtmlBtn', 'printBtn', 'collapseDeliverablesBtn', 'toggleDossierSectionsBtn']) document.getElementById(id)?.setAttribute('disabled', '');
    return;
  }
  if (fetching && !force) return;
  fetching = true;
  try {
    const response = await chrome.runtime.sendMessage({ type: 'get-live-dossier', leadId });
    if (!response?.ok) throw new Error(response?.error || 'Could not load this lead.');
    const nextFingerprint = payloadFingerprint(response);
    currentPayload = response;
    if (!currentFingerprint || nextFingerprint !== currentFingerprint) {
      currentFingerprint = nextFingerprint;
      render(response);
      app.dataset.dossierState = 'ready';
      if (focusJobId) requestAnimationFrame(() => openInlineJob(focusJobId, true));
    }
    refreshState.textContent = `Live · updated ${new Date(response.dossierUpdatedAt || Date.now()).toLocaleTimeString()}`;
  } catch (error) {
    currentFingerprint = '';
    app.dataset.dossierState = 'unavailable';
    leadTitle.textContent = 'Dossier unavailable';
    app.innerHTML = `<section class="loading-card" aria-labelledby="dossierUnavailableTitle"><div><h1 id="dossierUnavailableTitle">Business dossier unavailable</h1><p>${esc(error?.message || 'Unable to load this lead dossier.')}</p><a class="btn btn-secondary" href="lead-desk.html">Choose a saved business</a></div></section>`;
    refreshState.textContent = 'Connection problem';
  } finally { fetching = false; }
}

document.getElementById('refreshBtn').addEventListener('click', () => load(true));
document.getElementById('collapseDeliverablesBtn')?.addEventListener('click', () => {
  document.querySelectorAll('.deliverable-panel.is-open').forEach((panel) => closeInlineJob(panel.dataset.deliverable));
});
document.getElementById('printBtn').addEventListener('click', () => window.print());
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.scanState || changes.aiJobs || changes.leadWorkspaceRecordsV58)) load();
});
// B0 §C.2.4: pause the 8-second auto-refresh when the tab is hidden.
// Combined with the chrome.storage.onChanged listener above (which still
// triggers load() even when hidden), this prevents double renders and
// unnecessary CPU when the operator is on another tab. A visibilitychange
// listener calls load() when the tab becomes visible again, so freshness
// is preserved on return.
setInterval(() => {
  if (document.visibilityState === 'visible') load();
}, 8000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') load();
});
load();


// ═══════════════════════════════════════════════════════════════
// v6.3 — PRIORITY SUMMARY IN LIVE DOSSIER
// ═══════════════════════════════════════════════════════════════
const renderDossierV63Base = render;
render = function renderDossierV63(payload) {
  renderDossierV63Base(payload);
  const item = payload?.item || {}; const score = item.opportunityScore || {}; const workflow = item.workflow || {};
  if (score.systemScore == null && score.score == null) return;
  const target = app.querySelector('.metric-grid')?.nextElementSibling;
  if (!target) return;
  const labels = { auto:'Auto — system score', hot:'Hot', warm:'Warm', cold:'Cold', ignore:'Ignore' };
  const adjustment = Number(score.manualAdjustment || workflow.manualAdjustment || 0);
  const reasons = (score.breakdown || []).slice(0, 5).map((entry) => `<div class="priority-breakdown"><span>${esc(entry.label || 'Evidence signal')}</span><b>${esc(entry.contribution ?? '—')} pts</b><small>${esc(entry.detail || '')}</small></div>`).join('') || '<p class="empty">No score breakdown was retained for this lead.</p>';
  const section = document.createElement('section'); section.className = 'section priority-section-v63';
  section.innerHTML = `<div class="section-header"><div><h2>Lead Priority</h2><p>Automatic evidence score with the documented operator override kept separate from the raw scan.</p></div><span class="priority-pill-v63 priority-${esc(score.humanPriority || workflow.humanPriority || 'auto')}">${esc(labels[score.humanPriority || workflow.humanPriority || 'auto'] || 'Auto')}</span></div><div class="section-body"><div class="priority-score-grid-v63"><article><span>System opportunity</span><strong>${esc(score.systemScore ?? score.score ?? '—')}/100</strong><small>Calculated from public scan evidence</small></article><article><span>Manual adjustment</span><strong>${adjustment > 0 ? '+' : ''}${esc(adjustment)}</strong><small>${esc(score.priorityReason || 'No override reason recorded')}</small></article><article><span>Working priority</span><strong>${esc(score.score ?? '—')}</strong><small>${esc(labels[score.humanPriority || workflow.humanPriority || 'auto'] || 'Auto')}</small></article></div><div class="priority-breakdown-grid">${reasons}</div></div>`;
  target.parentNode.insertBefore(section, target);
};


// ═══════════════════════════════════════════════════════════════
// v6.9 — Copy-ready outreach helpers.
// ═══════════════════════════════════════════════════════════════
function jobByIdV69(id) {
  return (latestPayloadV69?.jobs || []).find((job) => String(job.id) === String(id));
}
function stripHtmlV69(html) {
  try {
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    return (doc.body?.innerText || doc.body?.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
  } catch (_) { return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }
}
function briefCopyPartsV69(job) {
  const doc = new DOMParser().parseFromString(String(job?.result || ''), 'text/html');
  const cards = [...doc.querySelectorAll('.card')];
  const emailCard = cards.find((card) => /suggested outreach email/i.test(card.querySelector('h2')?.textContent || ''));
  const callCard = cards.find((card) => /discovery questions/i.test(card.querySelector('h2')?.textContent || ''));
  const emailText = emailCard?.innerText || stripHtmlV69(job?.result);
  const subjectMatch = emailText.match(/Subject:\s*([^\n]+)/i);
  const subject = subjectMatch?.[1]?.trim() || `A quick idea for ${job?.businessName || 'your business'}`;
  const body = emailText.replace(/^[\s\S]*?Subject:\s*[^\n]+\n?/i, '').replace(/Follow-up sequence[\s\S]*$/i, '').trim();
  const callText = callCard?.innerText || '';
  const opener = (callText.match(/Opening message\s*\/\s*call script\s*\n([\s\S]*?)(?:\n\n|$)/i)?.[1] || callText).trim();
  return { email: `Subject: ${subject}\n\n${body || emailText}`, opener: opener || callText || 'No call opener was found in this brief.' };
}
async function copyToClipboardV69(text, button, original) {
  try {
    await navigator.clipboard.writeText(String(text || ''));
    if (button) { button.textContent = 'Copied'; setTimeout(() => { button.textContent = original; }, 1600); }
  } catch (_) {
    if (button) { button.textContent = 'Copy failed'; setTimeout(() => { button.textContent = original; }, 1800); }
  }
}
function installDeliverableCopyV69() {
  app.addEventListener('click', (event) => {
    const copyEmail = event.target.closest('[data-copy-email-v69]');
    const copyCall = event.target.closest('[data-copy-call-v69]');
    if (!copyEmail && !copyCall) return;
    const id = (copyEmail || copyCall).getAttribute(copyEmail ? 'data-copy-email-v69' : 'data-copy-call-v69');
    const job = jobByIdV69(id);
    const parts = briefCopyPartsV69(job);
    if (copyEmail) copyToClipboardV69(parts.email, copyEmail, 'Copy email');
    else copyToClipboardV69(parts.opener, copyCall, 'Copy call opener');
  });
}
function injectBriefCopyButtonsV69() {
  for (const panel of app.querySelectorAll('.deliverable-panel')) {
    const id = panel.getAttribute('data-deliverable');
    const job = jobByIdV69(id);
    if (!job || job.type !== 'brief' || job.status !== 'complete') continue;
    const host = panel.querySelector('.deliverable-actions');
    if (!host || host.querySelector('[data-copy-email-v69]')) continue;
    const email = document.createElement('button'); email.className = 'mini-btn'; email.type = 'button'; email.textContent = 'Copy email'; email.setAttribute('data-copy-email-v69', job.id);
    const opener = document.createElement('button'); opener.className = 'mini-btn'; opener.type = 'button'; opener.textContent = 'Copy call opener'; opener.setAttribute('data-copy-call-v69', job.id);
    host.append(email, opener);
  }
}

function slugV69(value) { return String(value || 'lead-dossier').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'lead-dossier'; }

// v8.17 — interactive standalone HTML dossier export.
// The export contains the frozen lead data, complete stored deliverables, styling,
// and safe client-side controls for opening, closing, maximizing and copying.
// It deliberately never reconnects to Chrome storage, AI, email or cloud actions.
function exportEscAttrV817(value) {
  return String(value ?? '').replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));
}

function mountExportDeliverableV817(clone, job) {
  if (!job?.id || job.status !== 'complete' || !job.result) return;
  const panel = [...clone.querySelectorAll('.deliverable-panel')].find((node) => node.dataset.deliverable === String(job.id));
  if (!panel) return;
  const host = panel.querySelector('[data-deliverable-content]') || (() => {
    const node = document.createElement('div');
    node.className = 'deliverable-content';
    node.dataset.deliverableContent = String(job.id);
    panel.appendChild(node);
    return node;
  })();
  host.hidden = true;
  host.dataset.mounted = 'true';
  host.replaceChildren();

  const toolbar = document.createElement('div');
  toolbar.className = 'deliverable-preview-toolbar';
  const label = document.createElement('span');
  label.textContent = `${jobIcon(job)} ${jobLabel(job)} · saved in this standalone dossier`;
  const controls = document.createElement('div');
  const maximize = document.createElement('button');
  maximize.type = 'button';
  maximize.className = 'mini-btn';
  maximize.textContent = 'Maximize';
  maximize.dataset.maxJob = String(job.id);
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'mini-btn';
  close.textContent = 'Close';
  close.dataset.closeJob = String(job.id);
  controls.append(maximize, close);
  if (['pitch', 'brief'].includes(artifactTypeV820(job))) {
    const open = document.createElement('button'); open.type='button'; open.className='mini-btn'; open.textContent='Open new tab'; open.dataset.openArtifactV820=String(job.id);
    const download = document.createElement('button'); download.type='button'; download.className='mini-btn'; download.textContent='Download HTML'; download.dataset.downloadArtifactV820=String(job.id);
    controls.append(open, download);
  }
  toolbar.append(label, controls);
  host.appendChild(toolbar);

  if (job.type === 'schema') {
    const pre = document.createElement('pre');
    pre.className = 'schema-output';
    pre.textContent = String(job.result || '');
    host.appendChild(pre);
  } else {
    const frame = document.createElement('iframe');
    frame.className = 'deliverable-frame';
    frame.title = `${jobLabel(job)} for ${job.businessName || 'business'}`;
    frame.setAttribute('sandbox', 'allow-popups');
    frame.srcdoc = String(job.result || '<p>No content returned.</p>');
    host.appendChild(frame);
  }
}

// v8.18 — export reconciliation.
// The live dossier is built through several staged render wrappers. During an
// export we must not depend on whichever filtered payload happened to render
// last. Reconcile a fresh full payload into Stage 5 and construct every
// completed Schema / Sales Brief / Pitch card directly from persisted output.
function exportDeliverableTypeV818(job = {}) {
  const raw = String(job?.type || job?.jobType || job?.artifactType || '').trim().toLowerCase();
  if (raw === 'pitch' || raw.includes('pitch')) return 'pitch';
  if (raw === 'brief' || raw.includes('brief') || raw.includes('sales')) return 'brief';
  if (raw === 'schema' || raw.includes('schema')) return 'schema';
  return '';
}

function exportDeliverableResultV818(job = {}) {
  const value = job?.result ?? job?.output ?? job?.content ?? job?.artifact?.content ?? null;
  if (value == null) return '';
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}

function isCompletedExportDeliverableV818(job = {}) {
  const status = String(job?.status || '').trim().toLowerCase();
  return Boolean(exportDeliverableTypeV818(job) && exportDeliverableResultV818(job) && ['complete', 'completed', 'success', 'done'].includes(status));
}

function normalizedExportJobV818(job = {}) {
  return { ...job, type: exportDeliverableTypeV818(job), result: exportDeliverableResultV818(job), status: 'complete' };
}

function createExportDeliverablePanelV818(doc, rawJob = {}) {
  const job = normalizedExportJobV818(rawJob);
  const panel = doc.createElement('article');
  panel.className = 'deliverable deliverable-panel';
  panel.dataset.deliverable = String(job.id || `${job.type}-${generateUUID()}`);
  const elapsed = job.durationMs != null
    ? `${Math.max(1, Math.round(Number(job.durationMs || 0) / 1000))} sec`
    : 'saved output';
  const provider = job.provider || (job.type === 'schema' ? 'deterministic' : 'saved');
  const model = job.model || (job.type === 'schema' ? 'evidence-template' : 'generated');
  const approval = job.approval?.state || 'draft';
  const copyControls = job.type === 'brief'
    ? `<button type="button" class="mini-btn" data-copy-email-v69="${exportEscAttrV817(job.id)}">Copy email</button><button type="button" class="mini-btn" data-copy-call-v69="${exportEscAttrV817(job.id)}">Copy call opener</button>`
    : '';
  const artifactControls = ['pitch','brief'].includes(job.type)
    ? `<button type="button" class="mini-btn" data-open-artifact-v820="${exportEscAttrV817(job.id)}">Open new tab</button><button type="button" class="mini-btn" data-download-artifact-v820="${exportEscAttrV817(job.id)}">Download HTML</button>`
    : '';
  panel.innerHTML = `<div class="deliverable-row"><div class="deliverable-head"><b>${jobIcon(job)} ${esc(jobLabel(job))} ${status('complete')}</b><p>${esc(provider)} · ${esc(model)} · ${esc(elapsed)}</p></div><div class="deliverable-actions"><span class="approval-inline">Approval <b>${esc(approval)}</b></span><button type="button" class="mini-btn" data-toggle-job="${exportEscAttrV817(job.id)}">Open in dossier</button><button type="button" class="mini-btn" data-max-job="${exportEscAttrV817(job.id)}">Maximize</button>${artifactControls}${copyControls}</div></div><div class="deliverable-content" data-deliverable-content="${exportEscAttrV817(job.id)}" hidden></div>`;
  return { panel, job };
}

function ensureExportDeliverablesV818(clone, payload = {}) {
  const doc = clone.ownerDocument || document;
  const allJobs = Array.isArray(payload?.jobs) ? payload.jobs : [];
  const jobs = allJobs.filter(isCompletedExportDeliverableV818).map(normalizedExportJobV818);

  // Do not silently omit stored artifacts. Stage 5 is always reconciled from
  // the fresh job list, even if an earlier staged renderer hid or filtered it.
  let stage = clone.querySelector('[data-dossier-stage-v81="5"]');
  let stageBody = stage?.querySelector('.dossier-stage-body-v81') || null;
  let section = [...clone.querySelectorAll('.section')].find((node) => /^AI deliverables$/i.test(String(node.querySelector('h2')?.textContent || '').trim()));

  if (!section) {
    section = doc.createElement('section');
    section.className = 'section export-deliverables-v818';
    if (stageBody) stageBody.appendChild(section);
    else clone.appendChild(section);
  }

  section.innerHTML = `<div class="section-header"><div><h2>AI deliverables</h2><p>Completed Schema, Sales Brief, and Pitch Deck outputs saved with this dossier snapshot.</p></div></div><div class="section-body"><div class="export-deliverables-list-v818"></div></div>`;
  const list = section.querySelector('.export-deliverables-list-v818');

  if (!jobs.length) {
    list.innerHTML = '<p class="empty">No completed Schema, Sales Brief, or Pitch Deck output was stored for this lead at export time.</p>';
    return [];
  }

  for (const job of jobs) {
    const built = createExportDeliverablePanelV818(doc, job);
    list.appendChild(built.panel);
    mountExportDeliverableV817(clone, built.job);
  }

  // Keep every dossier stage collapsed in both the live app and exported snapshot.
  if (stage) {
    stage.open = false;
    const state = stage.querySelector(':scope > summary .dossier-stage-state-v81');
    if (state) state.textContent = '✓';
    const rail = clone.querySelector('[data-dossier-stage-rail-v81] .dossier-stage-rail-item-v81:nth-child(5) i');
    if (rail) rail.textContent = '✓';
  }
  return jobs;
}

function exportBriefCopiesV817(payload = latestPayloadV69) {
  const copies = {};
  for (const rawJob of (payload?.jobs || [])) {
    if (!isCompletedExportDeliverableV818(rawJob) || exportDeliverableTypeV818(rawJob) !== 'brief') continue;
    const job = normalizedExportJobV818(rawJob);
    const parts = briefCopyPartsV69(job);
    copies[String(job.id)] = { email: parts.email || '', opener: parts.opener || '' };
  }
  return copies;
}

function exportInteractiveScriptV817() {
  // This string is embedded in the downloaded HTML. It must not depend on
  // chrome.*, extension storage, or the live dossier JavaScript.
  return String.raw`(() => {
  const dataNode = document.getElementById('dossier-export-data-v817');
  let data = { briefCopies: {} };
  try { data = JSON.parse(dataNode?.textContent || '{}'); } catch (_) {}

  const panelsFor = (id) => [...document.querySelectorAll('.deliverable-panel')]
    .filter((node) => String(node.dataset.deliverable || '') === String(id || ''));
  const contentFor = (id) => panelsFor(id).map((panel) => panel.querySelector('[data-deliverable-content]')).filter(Boolean);
  const buttonsFor = (attr, id) => [...document.querySelectorAll('[' + attr + ']')]
    .filter((node) => String(node.getAttribute(attr) || '') === String(id || ''));

  function closeJob(id) {
    panelsFor(id).forEach((panel) => panel.classList.remove('is-open', 'is-maximized'));
    contentFor(id).forEach((node) => { node.hidden = true; });
    buttonsFor('data-toggle-job', id).forEach((node) => { node.textContent = 'Open in dossier'; });
    buttonsFor('data-max-job', id).forEach((node) => { node.textContent = 'Maximize'; });
    document.body.classList.remove('export-job-maximized-v817');
  }

  function openJob(id, shouldScroll = true) {
    const panels = panelsFor(id);
    if (!panels.length) return;
    panels.forEach((panel) => panel.classList.add('is-open'));
    contentFor(id).forEach((node) => { node.hidden = false; });
    buttonsFor('data-toggle-job', id).forEach((node) => { node.textContent = 'Close output'; });
    if (shouldScroll) panels[0].scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function toggleMaximize(id) {
    const panels = panelsFor(id);
    if (!panels.length) return;
    if (!panels[0].classList.contains('is-open')) openJob(id, false);
    const willMaximize = !panels[0].classList.contains('is-maximized');
    document.querySelectorAll('.deliverable-panel.is-maximized').forEach((panel) => {
      const otherId = panel.dataset.deliverable || '';
      panel.classList.remove('is-maximized');
      buttonsFor('data-max-job', otherId).forEach((node) => { node.textContent = 'Maximize'; });
    });
    if (willMaximize) {
      panels.forEach((panel) => panel.classList.add('is-maximized'));
      buttonsFor('data-max-job', id).forEach((node) => { node.textContent = 'Restore'; });
      document.body.classList.add('export-job-maximized-v817');
    } else {
      document.body.classList.remove('export-job-maximized-v817');
    }
  }

  async function copyText(text, button, label) {
    const value = String(text || '');
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else {
        const field = document.createElement('textarea');
        field.value = value; field.style.position = 'fixed'; field.style.opacity = '0';
        document.body.appendChild(field); field.select(); document.execCommand('copy'); field.remove();
      }
      if (button) { button.textContent = 'Copied'; setTimeout(() => { button.textContent = label; }, 1400); }
    } catch (_) {
      if (button) { button.textContent = 'Copy failed'; setTimeout(() => { button.textContent = label; }, 1700); }
    }
  }

  document.addEventListener('click', (event) => {
    const target = event.target.closest('button, .dossier-stage-rail-item-v81');
    if (!target || target.disabled) return;
    if (target.matches('[data-toggle-job]')) {
      const id = target.getAttribute('data-toggle-job');
      const open = panelsFor(id)[0]?.classList.contains('is-open');
      if (open) closeJob(id); else openJob(id);
      return;
    }
    if (target.matches('[data-close-job]')) { closeJob(target.getAttribute('data-close-job')); return; }
    if (target.matches('[data-max-job]')) { toggleMaximize(target.getAttribute('data-max-job')); return; }
    if (target.matches('[data-copy-email-v69], [data-copy-call-v69]')) {
      const id = target.getAttribute(target.matches('[data-copy-email-v69]') ? 'data-copy-email-v69' : 'data-copy-call-v69');
      const parts = data?.briefCopies?.[String(id)] || {};
      const isEmail = target.matches('[data-copy-email-v69]');
      copyText(isEmail ? parts.email : parts.opener, target, isEmail ? 'Copy email' : 'Copy call opener');
      return;
    }
    if (target.matches('[data-open-artifact-v820], [data-download-artifact-v820]')) {
      const id = target.getAttribute(target.matches('[data-open-artifact-v820]') ? 'data-open-artifact-v820' : 'data-download-artifact-v820');
      const artifact = data?.artifacts?.[String(id)];
      if (!artifact?.html) return;
      const blob = new Blob([artifact.html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      if (target.matches('[data-open-artifact-v820]')) {
        const anchor = document.createElement('a'); anchor.href = url; anchor.target = '_blank'; anchor.rel = 'noopener';
        document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 12000);
      } else {
        const safe = String(artifact.businessName || 'lead').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'lead';
        const kind = artifact.type === 'pitch' ? 'pitch-deck' : 'sales-brief';
        const anchor = document.createElement('a'); anchor.href = url; anchor.target = "_blank"; anchor.rel = "noopener noreferrer"; anchor.download = safe + '-' + kind + '.html';
        document.body.appendChild(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 3500);
      }
      return;
    }
    if (target.classList.contains('dossier-stage-rail-item-v81')) {
      const stageIndex = target.querySelector('b')?.textContent?.trim();
      const stage = [...document.querySelectorAll('[data-dossier-stage-v81]')]
        .find((node) => String(node.dataset.dossierStageV81 || '') === String(stageIndex || ''));
      if (stage) { stage.open = true; stage.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    document.querySelectorAll('.deliverable-panel.is-maximized').forEach((panel) => closeJob(panel.dataset.deliverable || ''));
  });
})();`;
}

function serializeDossierHtmlV817(payload = latestPayloadV69) {
  const main = document.querySelector('.app');
  if (!main || !payload?.item) throw new Error('The dossier is not ready to export. Refresh it and try again.');
  const clone = main.cloneNode(true);
  clone.querySelectorAll('script').forEach((node) => node.remove());

  // Reconcile against the source of truth supplied immediately before export.
  // This fixes outputs disappearing when a render wrapper supplied a filtered
  // `jobs` array to the last visible dossier paint.
  ensureExportDeliverablesV818(clone, payload);

  // Live actions must never attempt to contact Chrome, AI, cloud sync or email
  // from a downloaded file. They stay visible but clearly disabled.
  clone.querySelectorAll('[data-retry-job], [data-approval-job], [data-send-email-v70], [data-connect-ai-v82], [data-connect-ai-v83], [data-retry-final-review-v82], [data-retry-geo-plan-v83]').forEach((node) => {
    if (node.matches('button,select,input,textarea')) node.disabled = true;
    node.dataset.exportLiveOnlyV817 = 'true';
    node.title = 'Available in the live Chrome extension only.';
    if (node.matches('button') && /send via app/i.test(node.textContent || '')) node.textContent = 'Send via app (live only)';
  });
  clone.querySelectorAll('[data-deliverable-content]').forEach((node) => {
    const panel = node.closest('.deliverable-panel');
    if (panel?.classList.contains('is-open')) node.hidden = false;
    else node.hidden = true;
  });
  clone.querySelectorAll('.deliverable-panel').forEach((node) => node.classList.remove('is-maximized'));

  const title = `${payload?.item?.name || 'Lead dossier'} — Dossier`;
  const exportedAt = new Date().toLocaleString();
  const safeTitle = esc(title);
  const css = window.__dossierCssV816 || '';
  const fallbackCss = `
    :root{color-scheme:light}*{box-sizing:border-box}body{margin:0;background:#f5f8fb;color:#173d65;font:14px/1.55 Inter,system-ui,-apple-system,"Segoe UI",sans-serif}.export-shell-v817{max-width:1200px;margin:0 auto;padding:28px 20px 52px}.export-head-v817{margin:0 0 14px;padding:15px 18px;border:1px solid #cfe0f2;border-radius:12px;background:#f7fbff}.export-head-v817 h1{margin:0;font-size:20px}.export-head-v817 p{margin:4px 0 0;color:#60748a;font-size:12px}.app{max-width:none!important;padding:0!important}.topbar,.dossier-company-nav-v82{display:none!important}.export-shell-v817 .deliverable-panel.is-maximized{position:fixed;inset:16px;z-index:1000;margin:0;padding:18px;overflow:auto;border-radius:16px;box-shadow:0 24px 90px rgba(10,32,58,.34);background:#fff}.export-shell-v817 .deliverable-panel.is-maximized .deliverable-frame{min-height:calc(100vh - 180px)}.export-shell-v817 .deliverable-panel.is-maximized .schema-output{max-height:calc(100vh - 180px)}body.export-job-maximized-v817{overflow:hidden}.export-shell-v817 [data-export-live-only-v817]{opacity:.62;cursor:not-allowed}.export-deliverables-list-v818{display:grid;gap:12px}@media print{body{background:#fff}.export-shell-v817{max-width:none;padding:0}.dossier-stage-v81,.section,.card{break-inside:avoid}.dossier-stage-v81>summary{display:none}.dossier-stage-v81:not([open])>.dossier-stage-body-v81{display:block!important}}
  `;
  const artifactSnapshotsV820 = {};
  for (const rawJob of (payload?.jobs || [])) {
    if (!isCompletedExportDeliverableV818(rawJob)) continue;
    const job = normalizedExportJobV818(rawJob);
    if (!['pitch', 'brief'].includes(job.type)) continue;
    artifactSnapshotsV820[String(job.id)] = { type: job.type, businessName: payload?.item?.name || job.businessName || 'lead', html: standaloneArtifactHtmlV820(job, payload?.item?.name || job.businessName || 'lead') };
  }
  const exportData = JSON.stringify({ briefCopies: exportBriefCopiesV817(payload), artifacts: artifactSnapshotsV820 }).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=0.5, maximum-scale=5, user-scalable=yes"><title>${safeTitle}</title><style>${css || fallbackCss}\n${fallbackCss}</style></head><body><main class="export-shell-v817"><header class="export-head-v817"><h1>${safeTitle}</h1><p>Interactive standalone dossier snapshot · generated ${esc(exportedAt)}. Completed artifacts are reconstructed from the saved lead job records at export time. Open outputs, maximize completed deliverables, copy the sales brief, and expand stages. Live generation, approval, email, and cloud actions remain in the Chrome extension.</p></header>${clone.outerHTML}</main><script id="dossier-export-data-v817" type="application/json">${exportData}</script><script>${exportInteractiveScriptV817()}</script></body></html>`;
}

async function loadDossierCssV817() {
  if (window.__dossierCssV816) return window.__dossierCssV816;
  try {
    const response = await fetch(chrome.runtime.getURL('dossier.css'));
    if (!response.ok) throw new Error('Unable to load dossier styling.');
    window.__dossierCssV816 = await response.text();
  } catch (_) {
    window.__dossierCssV816 = '';
  }
  return window.__dossierCssV816;
}

async function downloadHtmlV817() {
  const button = document.getElementById('downloadHtmlBtn');
  const original = button?.textContent || 'Download HTML';
  if (button) { button.disabled = true; button.textContent = 'Preparing interactive HTML…'; }
  try {
    // Read the persisted lead data again at click time. The visible dossier can
    // be a filtered/staged view, while this response includes every saved job.
    let exportPayload = latestPayloadV69 || currentPayload;
    try {
      const fresh = await chrome.runtime.sendMessage({ type: 'get-live-dossier', leadId });
      if (fresh?.ok) exportPayload = fresh;
    } catch (_) { /* Export the last loaded dossier if the refresh is unavailable. */ }
    if (!exportPayload?.item) throw new Error('No lead data is available for export.');
    await loadDossierCssV817();
    const html = serializeDossierHtmlV817(exportPayload);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.target = "_blank"; link.rel = "noopener noreferrer"; link.download = `${slugV69(exportPayload?.item?.name)}-interactive-dossier.html`;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    if (button) button.textContent = 'Downloaded';
  } catch (error) {
    console.warn('[dossier interactive html]', error);
    const message = String(error?.message || 'Unknown export error.');
    refreshState.textContent = `Export failed · ${message.slice(0, 130)}`;
    if (button) { button.textContent = 'Export failed'; button.title = message; }
  } finally {
    setTimeout(() => { if (button) { button.disabled = false; button.textContent = original; } }, 1600);
  }
}
document.getElementById('downloadHtmlBtn')?.addEventListener('click', downloadHtmlV817);

// ═══════════════════════════════════════════════════════════════
// v7.0 — delivery through a user-configured automation app.
// Email remains review-led: this page asks for a recipient and confirmation,
// then the background sends a structured payload to Make/Zapier/n8n/etc.
// ═══════════════════════════════════════════════════════════════
function splitBriefEmailV70(text = '') {
  const raw = String(text || '');
  const match = raw.match(/^Subject:\s*([^\n]+)\n+([\s\S]*)$/i);
  return { subject: match?.[1]?.trim() || 'A quick idea for your business', bodyText: (match?.[2] || raw).trim() };
}
async function emailAutomationV70() {
  const response = await chrome.runtime.sendMessage({ type: 'get-email-automation-v70' });
  return response?.ok ? (response.settings || {}) : {};
}
async function sendBriefViaAppV70(jobId, button) {
  const job = jobByIdV69(jobId);
  if (!job) return;
  const settings = await emailAutomationV70();
  if (!settings.enabled || !settings.endpoint) {
    alert('Email automation is not connected. Open Control → Email outreach automation, save your Make, Zapier, n8n, CRM or private-gateway webhook, then return here.');
    return;
  }
  const workflow = currentPayload?.workflow || currentPayload?.item?.workflow || {};
  const recipient = window.prompt('Business recipient email', workflow.contactEmail || '');
  if (!recipient) return;
  const parts = briefCopyPartsV69(job);
  const draft = splitBriefEmailV70(parts.email);
  const intent = settings.deliveryMode === 'send' ? 'send after explicit approval' : 'create a draft / approval queue';
  if (!window.confirm(`Send this Sales Brief to your connected app as: ${intent}?\n\nRecipient: ${recipient}\nSubject: ${draft.subject}\n\nThe app controls the final email delivery.`)) return;
  const original = button.textContent; button.disabled = true; button.textContent = 'Sending…';
  try {
    const response = await chrome.runtime.sendMessage({ type: 'dispatch-email-v70', leadId, briefJobId: jobId, recipient, subject: draft.subject, bodyText: draft.bodyText, confirmed: true });
    if (!response?.ok) throw new Error(response?.error || 'Email automation failed.');
    button.textContent = settings.deliveryMode === 'draft' ? 'Draft queued' : 'Sent to app';
    await load(true);
  } catch (error) {
    button.textContent = 'Send failed';
    alert(error?.message || String(error));
  } finally { setTimeout(() => { button.disabled = false; button.textContent = original; }, 1800); }
}
function injectBriefEmailButtonsV70() {
  for (const panel of app.querySelectorAll('.deliverable-panel')) {
    const id = panel.getAttribute('data-deliverable'); const job = jobByIdV69(id);
    if (!job || job.type !== 'brief' || job.status !== 'complete') continue;
    const host = panel.querySelector('.deliverable-actions');
    if (!host || host.querySelector('[data-send-email-v70]')) continue;
    const button = document.createElement('button'); button.className = 'mini-btn'; button.type = 'button'; button.textContent = 'Send via app'; button.setAttribute('data-send-email-v70', job.id); host.append(button);
  }
}
const renderV70Base = render;
render = function renderV70(payload) { renderV70Base(payload); injectBriefEmailButtonsV70(); };
app.addEventListener('click', (event) => {
  const send = event.target.closest('[data-send-email-v70]');
  if (send) sendBriefViaAppV70(send.dataset.sendEmailV70, send);
});


// ═══════════════════════════════════════════════════════════════
// v7.2 — GEO section in the live unified dossier
// ═══════════════════════════════════════════════════════════════
(function installGeoDossierV72() {
  function geoDossierEscV72(value) { return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
  function geoListDossierV72(items = [], klass = 'warn', empty = 'No GEO actions were retained.') {
    const rows = (items || []).filter(Boolean);
    return rows.length ? `<ul class="issue-list ${klass}">${rows.map((entry) => `<li>${geoDossierEscV72(entry)}</li>`).join('')}</ul>` : `<p class="empty">${geoDossierEscV72(empty)}</p>`;
  }
  const renderV72Base = render;
  render = function renderGeoDossierV72(payload) {
    renderV72Base(payload);
    const geo = payload?.item?.geoAudit;
    if (!geo || app.querySelector('[data-geo-dossier-v72]')) return;
    const section = document.createElement('section'); section.className = 'section geo-dossier-v72'; section.dataset.geoDossierV72 = 'true';
    const research = geo.research || {};
    const blocks = (geo.blocks || []).map((block) => `<article class="geo-dossier-block-v72"><div><span class="geo-dossier-priority-v72 ${geoDossierEscV72(String(block.priority || 'medium').toLowerCase())}">${geoDossierEscV72(block.priority || 'Medium')}</span><h3>${geoDossierEscV72(block.title || 'Optimization block')}</h3><p>${geoDossierEscV72(block.why || '')}</p><h4>Implementation</h4>${geoListDossierV72(block.actions || [], 'warn')}</div><div><h4>Captured evidence</h4>${geoListDossierV72(block.evidence || [], 'good', 'Review scan evidence before making a change.')}</div></article>`).join('') || '<p class="empty">No AI-answer readiness optimization blocks were retained.</p>';
    const contexts = (research.organicContext || []).map((entry) => `<article class="geo-context-v72"><b>${geoDossierEscV72(entry.query || 'Observed query')}</b><small>${(entry.results || []).length} public organic results captured</small>${(entry.results || []).length ? `<ul>${entry.results.slice(0, 3).map((result) => `<li><a href="${geoDossierEscV72(result.url)}" target="_blank" rel="noreferrer">${geoDossierEscV72(result.domain || result.url)}</a>${result.title ? ` — ${geoDossierEscV72(result.title)}` : ''}</li>`).join('')}</ul>` : `<p class="empty">${geoDossierEscV72(entry.error || 'No results captured.')}</p>`}</article>`).join('');
    section.innerHTML = `<div class="section-header"><div><h2>AI-answer readiness & site-discovery research</h2><p>AI-answer readiness is a calculated owned-site checklist based on captured implementation signals. It is not a ranking, citation, traffic, or answer-engine visibility measurement.</p></div><span class="geo-dossier-score-v72">${geoDossierEscV72(geo.score ?? '—')}/100 · ${geoDossierEscV72(geo.tier || 'foundation')}</span></div><div class="section-body"><div class="geo-dossier-summary-v72"><article><span>Website</span><b>${geoDossierEscV72(geo.website || 'Not verified')}</b></article><article><span>Research</span><b>${geoDossierEscV72(research.status || 'not-run')}</b><small>${research.completedAt ? `Updated ${geoDossierEscV72(fmt(research.completedAt))}` : 'Run from the scanner lead card.'}</small></article><article><span>Discovery files</span><b>robots.txt: ${geoDossierEscV72(research.robots?.status || 'not checked')}</b><small>llms.txt: ${geoDossierEscV72(research.llms?.status || 'not checked')} · optional, not a ranking signal</small></article></div><h3 class="geo-dossier-heading-v72">Priority optimization blocks</h3><div class="geo-dossier-blocks-v72">${blocks}</div><h3 class="geo-dossier-heading-v72">Observed research context</h3>${research.status === 'complete' ? `<p class="geo-dossier-note-v72">Public Google organic context only. Use it to validate themes with customer questions, Search Console, and owner-approved facts.</p><div class="geo-context-grid-v72">${contexts || '<p class="empty">No query contexts were captured.</p>'}</div>` : '<p class="empty">Run site-discovery research from the lead’s scanner card to capture organic context and discovery files.</p>'}</div>`;
    const scannerSection = [...app.querySelectorAll('.section')].find((node) => /Scanner evidence/i.test(node.querySelector('h2')?.textContent || ''));
    if (scannerSection) scannerSection.parentNode.insertBefore(section, scannerSection); else app.appendChild(section);
  };
})();

// ═══════════════════════════════════════════════════════════════
// v7.3 — render GEO and Local-search readiness as distinct dossier layers
// ═══════════════════════════════════════════════════════════════
(function installSeparatedGeoLocalDossierV73() {
  const layerName = (kind) => kind === 'local' ? 'Local-search readiness' : 'AI-answer readiness';
  const layerIntro = (kind) => kind === 'local'
    ? 'Separate local-search layer based on captured Google Business Profile, NAP, LocalBusiness schema, review, local landing-page, and local organic-context signals. It is not a local-pack ranking claim.'
    : 'Legacy Scout calculated readiness checklist: entity clarity, answer-ready content, attribution, crawlability, and retrieval. Canonical v9.25 entity consistency is calculated in Growth OS from evidence-linked Maps ↔ website ↔ JSON-LD comparisons. This legacy score is not an observation of appearance, citations, ranking, traffic, or conversions in any AI answer engine.';
  const priority = (value) => String(value || 'medium').toLowerCase().replace(/[^a-z]/g, '') || 'medium';
  const listV73 = (items = [], klass = 'warn', empty = 'No actions were retained.') => (items || []).filter(Boolean).length
    ? `<ul class="issue-list ${klass}">${(items || []).filter(Boolean).map((entry) => `<li>${esc(entry)}</li>`).join('')}</ul>`
    : `<p class="empty">${esc(empty)}</p>`;
  function contextHtmlV73(context = []) {
    return (context || []).map((entry) => `<article class="geo-context-v72"><b>${esc(entry.query || 'Observed query')}</b><small>${(entry.results || []).length} public results captured</small>${(entry.results || []).length ? `<ul>${(entry.results || []).slice(0, 3).map((result) => `<li><a href="${esc(result.url)}" target="_blank" rel="noreferrer">${esc(result.domain || result.url)}</a>${result.title ? ` — ${esc(result.title)}` : ''}</li>`).join('')}</ul>` : `<p class="empty">${esc(entry.error || 'No results captured.')}</p>`}</article>`).join('');
  }
  function addLayerSectionV73(payload, kind) {
    const audit = kind === 'local' ? payload?.item?.localSeoAudit : payload?.item?.geoAudit;
    if (!audit) return;
    const research = audit.research || {};
    const contexts = kind === 'local' ? (research.organicContext || []) : (research.entityContext || []);
    const blocks = (audit.blocks || []).map((block) => `<article class="geo-dossier-block-v72 ${kind === 'local' ? 'local-dossier-block-v73' : ''}"><div><span class="geo-dossier-priority-v72 ${esc(priority(block.priority))}">${esc(block.priority || 'Medium')}</span><h3>${esc(block.title || 'Optimization block')}</h3><p>${esc(block.why || '')}</p><h4>Implementation</h4>${listV73(block.actions || [], 'warn')}</div><div><h4>Captured evidence</h4>${listV73(block.evidence || [], 'good', 'Review captured evidence before making a change.')}</div></article>`).join('') || '<p class="empty">No optimization blocks were retained.</p>';
    const summary = kind === 'local'
      ? `<div class="geo-dossier-summary-v72 local-summary-v73"><article><span>Website</span><b>${esc(audit.website || 'Not verified')}</b></article><article><span>Local area</span><b>${esc(audit.city || 'Not confidently parsed')}</b></article><article><span>Research</span><b>${esc(research.status || 'not-run')}</b><small>${research.completedAt ? `Updated ${esc(fmt(research.completedAt))}` : 'Run from the scanner lead card.'}</small></article></div>`
      : `<div class="geo-dossier-summary-v72"><article><span>Website</span><b>${esc(audit.website || 'Not verified')}</b></article><article><span>Research</span><b>${esc(research.status || 'not-run')}</b><small>${research.completedAt ? `Updated ${esc(fmt(research.completedAt))}` : 'Run from the scanner lead card.'}</small></article><article><span>Discovery files</span><b>robots.txt: ${esc(research.robots?.status || 'not checked')}</b><small>Sitemap: ${esc(research.sitemap?.status || 'not checked')} · llms.txt: ${esc(research.llms?.status || 'not checked')} (optional)</small></article></div>`;
    const section = document.createElement('section'); section.className = `section geo-dossier-v72 ${kind === 'local' ? 'local-dossier-v73' : 'geo-ai-dossier-v73'}`; if (kind === 'local') section.dataset.localLayerDossierV73 = 'true'; else section.dataset.geoLayerDossierV73 = 'true';
    section.innerHTML = `<div class="section-header"><div><h2>${esc(layerName(kind))}</h2><p>${esc(layerIntro(kind))}</p></div><span class="geo-dossier-score-v72 ${kind === 'local' ? 'local-score-v73' : ''}">${esc(audit.score ?? '—')}/100 · legacy calculated ${esc(audit.tier || 'foundation')} checklist · non-canonical</span></div><div class="section-body">${summary}<h3 class="geo-dossier-heading-v72">Priority optimization blocks</h3><div class="geo-dossier-blocks-v72">${blocks}</div><h3 class="geo-dossier-heading-v72">Observed research context</h3>${research.status === 'complete' ? `<p class="geo-dossier-note-v72">${esc(kind === 'local' ? 'Public local organic context only. Validate themes with Search Console, calls, direction requests, and owner-approved service areas.' : 'Owned-site discovery and public entity/topic context only. Validate publishing decisions with first-party evidence, customer questions, and subject-matter review.')}</p><div class="geo-context-grid-v72">${contextHtmlV73(contexts) || '<p class="empty">No query contexts were captured.</p>'}</div>` : `<p class="empty">Run ${esc(kind === 'local' ? 'Local SEO' : 'site-discovery')} research from the lead scanner card to capture the separate research layer.</p>`}</div>`;
    const scannerSection = [...app.querySelectorAll('.section')].find((node) => /Scanner evidence/i.test(node.querySelector('h2')?.textContent || ''));
    if (scannerSection) scannerSection.parentNode.insertBefore(section, scannerSection); else app.appendChild(section);
  }
  const renderV73Base = render;
  render = function renderSeparatedGeoLocalDossierV73(payload) {
    renderV73Base(payload);
    app.querySelector('[data-geo-dossier-v72]')?.remove();
    app.querySelector('[data-geo-layer-dossier-v73]')?.remove();
    app.querySelector('[data-local-layer-dossier-v73]')?.remove();
    const metricGrid = app.querySelector('.metric-grid');
    metricGrid?.querySelector('[data-geo-ai-metric-v73]')?.remove();
    metricGrid?.querySelector('[data-local-seo-metric-v73]')?.remove();
    const addMetric = (label, value, marker) => {
      if (!metricGrid || value == null) return;
      const metricCard = document.createElement('article'); metricCard.className = 'metric'; metricCard.dataset[marker] = 'true';
      const caption = document.createElement('span'); caption.textContent = label;
      const score = document.createElement('b'); score.textContent = `${value}/100`;
      metricCard.append(caption, score); metricGrid.appendChild(metricCard);
    };
    addMetric('GEO · AI search', payload?.item?.geoAudit?.score, 'geoAiMetricV73');
    addMetric('Local SEO', payload?.item?.localSeoAudit?.score, 'localSeoMetricV73');
    addLayerSectionV73(payload, 'geo');
    addLayerSectionV73(payload, 'local');
  };
})();

// v7.3 refresh fingerprint: GEO and Local SEO research updates are independent
// of the original scan timestamp, so retain them in the live-change check.
const payloadFingerprintV73Base = payloadFingerprint;
payloadFingerprint = function payloadFingerprintV73(payload) {
  const base = payloadFingerprintV73Base(payload);
  const item = payload?.item || {};
  return `${base}|${item?.geoAudit?.version || ''}|${item?.geoAudit?.score ?? ''}|${item?.geoAudit?.research?.completedAt || ''}|${item?.localSeoAudit?.version || ''}|${item?.localSeoAudit?.score ?? ''}|${item?.localSeoAudit?.research?.completedAt || ''}`;
};


// ═══════════════════════════════════════════════════════════════
// v8.0 — Client visibility review is the first dossier section.
// It reflects the auto-created per-lead review and gives the sales workflow a
// concise, evidence-gated discussion view before the detailed audit sections.
// ═══════════════════════════════════════════════════════════════
(function installClientVisibilityReviewDossierV80() {
  const finite = (value) => Number.isFinite(Number(value));
  const reviewUplift = (item = {}) => {
    const readings = [];
    const seo = item?.seoAudit || {}; const speed = item?.pageSpeed || {}; const local = item?.localSeoAudit || {};
    const ai = item?.geoAudit?.measurement?.adapters?.aiVisibility || null;
    if (!seo.error && finite(seo.score)) readings.push(Number(seo.score));
    if (!speed.error && finite(speed.mobileScore)) readings.push(Number(speed.mobileScore));
    if (local?.research?.status === 'complete' && finite(local.score)) readings.push(Number(local.score));
    if (ai?.status === 'complete' && finite(ai.score)) readings.push(Number(ai.score));
    if (!readings.length) return null;
    return Math.max(0, 100 - Math.round(readings.reduce((total, score) => total + score, 0) / readings.length));
  };
  const shortActions = (item = {}) => {
    const collected = [
      ...(item?.seoAudit?.issues || []),
      ...(item?.seoAudit?.opportunities || []),
      ...(item?.geoAudit?.blocks || []).flatMap((block) => block?.actions || []),
      ...(item?.localSeoAudit?.blocks || []).flatMap((block) => block?.actions || [])
    ].filter(Boolean);
    return [...new Set(collected)].slice(0, 6);
  };
  const renderV80Base = render;
  render = function renderClientVisibilityReviewV80(payload) {
    renderV80Base(payload);
    app.querySelector('[data-client-review-v80]')?.remove();
    const item = payload?.item || {}; const review = item?.clientVisibilityReview || null;
    const scan = item?.scanMeta || {}; const sources = scan?.sources || [];
    const uplift = reviewUplift(item); const actions = shortActions(item);
    const localComplete = item?.localSeoAudit?.research?.status === 'complete';
    const aiMeasured = item?.geoAudit?.measurement?.adapters?.aiVisibility?.status === 'complete';
    const section = document.createElement('section'); section.className = 'section client-review-dossier-v80'; section.dataset.clientReviewV80 = 'true';
    section.innerHTML = `<div class="section-header"><div><p class="eyebrow client-review-eyebrow-v80">AUTO-CREATED BEFORE AI GENERATION</p><h2>Client visibility review</h2><p>A client-safe, read-only review of the same scan evidence. Use this as the first sales conversation view; detailed fix plans remain below.</p></div><span class="geo-dossier-score-v72 client-review-ready-v80">${esc(review?.status === 'ready' ? 'Ready' : review?.status || 'Partial')}</span></div><div class="section-body"><div class="geo-dossier-summary-v72 client-review-summary-v80"><article><span>On-page checklist</span><b>${esc(item?.seoAudit?.score != null ? `${item.seoAudit.score}/100` : '—')}</b><small>Captured audit</small></article><article><span>AI-answer readiness</span><b>${esc(item?.geoAudit?.score != null ? `${item.geoAudit.score}/100` : '—')}</b><small>Calculated checklist; not AI-answer visibility</small></article><article><span>Local-search readiness</span><b>${esc(item?.localSeoAudit?.score != null ? `${item.localSeoAudit.score}/100` : '—')}</b><small>${localComplete ? 'Research complete' : 'Research not complete'}</small></article><article><span>Internal remediation ceiling</span><b>${uplift == null ? '—' : `+${uplift} pts`}</b><small>${aiMeasured ? 'Includes completed AI measurement' : 'Unmeasured AI visibility excluded'}</small></article></div><div class="client-review-columns-v80"><article class="card"><h3>What to fix first</h3>${actions.length ? `<ul class="issue-list warn">${actions.map((action) => `<li>${esc(action)}</li>`).join('')}</ul>` : '<p class="empty">No priority action was captured yet.</p>'}</article><article class="card"><h3>Review provenance</h3><p><b>Status:</b> ${esc(review?.status || 'ready')}<br><b>Evidence sources:</b> ${esc(review?.sourceCount ?? sources.length)}<br><b>Snapshot:</b> ${esc(fmt(review?.sourceSnapshotAt || scan?.capturedAt))}</p><p class="muted">This review is automatically prepared from the captured scan before optional AI work is queued. It is not a ranking, traffic, revenue, conversion, review-rating, or AI-citation prediction.</p></article></div><p class="client-review-boundary-v80">Missing PageSpeed, local research, and AI-answer visibility readings remain visible in the dossier but are excluded from the internal remediation ceiling until a successful evidence source exists.</p></div>`;
    const firstSection = app.querySelector('.section');
    if (firstSection) app.insertBefore(section, firstSection); else app.appendChild(section);
  };
})();

// ═══════════════════════════════════════════════════════════════
// v8.1 — compact staged dossier
// The dossier remains complete, but the scan → GEO → review → optional pack
// progression is grouped into expandable stages. This preserves all evidence
// while preventing one company from becoming a long, permanently-open wall.
// ═══════════════════════════════════════════════════════════════
(function installStagedDossierV81() {
  const isReviewJob = (job = {}) => job?.type === 'client-review' || job?.jobType === 'client-review' || job?.systemKind === 'client-visibility-review';
  const text = (node) => String(node?.querySelector?.('h2')?.textContent || '').trim();
  const stageIcon = (status = '') => {
    if (status === 'complete') return '✓';
    if (status === 'partial') return '◐';
    if (status === 'running') return '⏳';
    if (status === 'queued' || status === 'waiting') return '⌛';
    if (status === 'optional' || status === 'not-connected' || status === 'not-measured' || status === 'not-available') return '○';
    return '•';
  };
  function sectionFor(pattern) { return [...app.querySelectorAll(':scope > .section')].find((node) => pattern.test(text(node))); }
  function makeStage(index, title, subtitle, nodes, open = false, state = 'complete') {
    const included = nodes.filter(Boolean);
    if (!included.length) return null;
    const details = document.createElement('details');
    details.className = `dossier-stage-v81 dossier-stage-v81--${state}`;
    details.open = open;
    details.dataset.dossierStageV81 = String(index);
    const summary = document.createElement('summary');
    summary.innerHTML = `<span class="dossier-stage-number-v81">${index}</span><span class="dossier-stage-copy-v81"><b>${esc(title)}</b><small>${esc(subtitle)}</small></span><span class="dossier-stage-state-v81">${esc(stageIcon(state))}</span>`;
    const body = document.createElement('div'); body.className = 'dossier-stage-body-v81';
    included.forEach((node) => body.appendChild(node));
    details.append(summary, body);
    return details;
  }
  function stageRail(review, jobs) {
    const stages = Array.isArray(review?.stages) ? review.stages : [];
    const rail = document.createElement('section'); rail.className = 'dossier-stage-rail-v81'; rail.dataset.dossierStageRailV81 = 'true';
    const ai = jobs.filter((job) => !isReviewJob(job));
    const active = ai.find((job) => ['running', 'queued'].includes(job.status));
    const status = active ? 'running' : (ai.some((job) => ['error', 'cancelled'].includes(job.status)) ? 'partial' : 'complete');
    const lookup = (id, fallbackLabel, fallbackStatus = 'waiting') => {
      const stage = stages.find((entry) => entry?.id === id);
      return { label: stage?.label || fallbackLabel, status: stage?.status || fallbackStatus };
    };
    const final = review?.aiFinalReview || {};
    const items = [
      { index: 1, ...lookup('scan-reading', 'Core scan & technical reading', 'waiting') },
      { index: 2, ...lookup('geo-foundation', 'AI-answer readiness checklist', 'waiting') },
      { index: 3, ...lookup('local-research', 'Local-search readiness', 'optional') },
      { index: 4, label: 'Optional AI pack', status },
      { index: 5, label: 'Lead priority & review readiness', status: review?.status || 'waiting' },
      { index: 6, label: 'Internal workflow, evidence & provenance', status: 'complete' },
      { index: 7, label: 'Final AI client review', status: final?.status || 'not-configured' }
    ];
    rail.innerHTML = `<div><p class="eyebrow dossier-stage-rail-kicker-v81">COMPANY WORKFLOW</p><h2>One evidence path, staged for review</h2><p>Expand only the part needed for this conversation. No readings are removed; optional integrations remain clearly marked as unmeasured.</p></div><div class="dossier-stage-rail-items-v81">${items.map((entry) => `<span class="dossier-stage-rail-item-v81 dossier-stage-rail-item-v81--${esc(String(entry.status || 'waiting').replace(/[^a-z-]/g,''))}"><b>${esc(entry.index)}</b><i>${esc(stageIcon(entry.status))}</i><small>${esc(entry.label || 'Stage')}</small></span>`).join('')}</div>`;
    return rail;
  }
  function installStages(payload = {}) {
    app.querySelector('[data-dossier-stage-rail-v81]')?.remove();
    app.querySelectorAll('[data-dossier-stage-v81]').forEach((node) => {
      const body = node.querySelector('.dossier-stage-body-v81');
      if (body) [...body.children].forEach((child) => node.parentNode.insertBefore(child, node));
      node.remove();
    });
    const item = payload?.item || {};
    const review = item?.clientVisibilityReview || {};
    const jobs = Array.isArray(payload?.jobs) ? payload.jobs : [];
    const hero = app.querySelector('.hero');
    const metrics = app.querySelector('.metric-grid');
    const reviewSection = app.querySelector('[data-client-review-v80]');
    // Keep the score, documented manual adjustment, and evidence-led actions
    // inside the same first decision stage. The score cannot sit above the
    // Company Workflow rail while its actions sit below it.
    const priorityScore = sectionFor(/^Lead Priority$/i);
    const priorityActions = sectionFor(/^Priority actions$/i);
    const scanner = sectionFor(/^Scanner evidence$/i);
    const geo = sectionFor(/^GEO/i);
    const local = sectionFor(/^Local \/ Geographic SEO$/i);
    const workspace = sectionFor(/^Lead workspace$/i);
    const deliverables = sectionFor(/^AI deliverables$/i);
    const sources = sectionFor(/^Evidence sources$/i);
    const raw = sectionFor(/captured raw evidence/i);
    const stages = [
      makeStage(1, 'Core scan & technical reading', 'Maps profile, owned-site audit, technical signals, PageSpeed, and evidence-led fixes.', [scanner], false, item?.scanError ? 'partial' : 'complete'),
      makeStage(2, 'AI-answer readiness checklist', 'Calculated owned-site readiness: entity clarity, answer-ready content, attribution, crawlability, and evidence boundaries. It does not measure AI-answer visibility.', [geo], false, review?.stages?.find((entry) => entry.id === 'geo-foundation')?.status || 'waiting'),
      makeStage(3, 'Local-search readiness', 'Separate local search evidence, local-readiness fixes, and optional local research.', [local], false, review?.stages?.find((entry) => entry.id === 'local-research')?.status || 'optional'),
      makeStage(4, 'Optional AI pack', 'Generated drafts appear only when requested. Each lead’s completed Final AI Client Review unlocks its own Schema Draft, Sales Brief, and Pitch Deck.', [deliverables], false, jobs.some((job) => ['running', 'queued'].includes(job.status)) ? 'running' : (jobs.some((job) => ['error', 'cancelled'].includes(job.status)) ? 'partial' : 'complete')),
      makeStage(5, 'Lead priority & review readiness', 'System score, documented override, evidence-led actions, and the readiness state that determine whether client-facing outputs can be produced.', [priorityScore, priorityActions], false, review?.status || 'waiting'),
      makeStage(6, 'Internal workflow, evidence & provenance', 'Pipeline notes, activity history, captured sources, and raw evidence retained for verification.', [workspace, sources, raw], false, 'complete'),
      makeStage(7, 'Final AI client review', 'Runs only after the evidence and internal provenance remain available for verification. This narrative never alters scanner readings.', [reviewSection], false, review?.aiFinalReview?.status || 'not-configured')
    ].filter(Boolean);
    const anchor = metrics?.nextSibling || hero?.nextSibling || app.firstChild;
    const rail = stageRail(review, jobs);
    app.insertBefore(rail, anchor);
    // Every numbered dossier stage remains collapsed by default. Final AI review
    // is intentionally last, after Internal workflow & provenance, so the
    // narrative never obscures the captured evidence record.
    let cursor = rail;
    stages.forEach((stage) => { stage.open = false; app.insertBefore(stage, cursor.nextSibling); cursor = stage; });
  }
  const renderV81Base = render;
  render = function renderStagedDossierV81(payload) {
    const viewPayload = { ...payload, jobs: (Array.isArray(payload?.jobs) ? payload.jobs : []).filter((job) => !isReviewJob(job)) };
    renderV81Base(viewPayload);
    installStages(viewPayload);
  };
  const payloadFingerprintV81Base = payloadFingerprint;
  payloadFingerprint = function payloadFingerprintV81(payload) {
    const item = payload?.item || {};
    const review = item?.clientVisibilityReview || {};
    return `${payloadFingerprintV81Base(payload)}|${review?.id || ''}|${review?.version || ''}|${review?.sourceRevision || ''}|${review?.status || ''}`;
  };
})();

// ═══════════════════════════════════════════════════════════════
// v8.2 — Final AI review stage + floating company navigator
// A dossier remains one company at a time, but the persistent navigator lets
// an operator move through every scanned company without returning to the side
// panel. The final narrative is shown only after the AI job completes.
// ═══════════════════════════════════════════════════════════════
(function installAiFinalReviewDossierV82() {
  const isAiFinalReview = (job = {}) => job?.type === 'client-review-ai' || job?.jobType === 'client-review-ai';
  const stageIconV82 = (state = '') => ({ complete:'✓', running:'⏳', queued:'⌛', error:'⚠', cancelled:'⚠', 'not-configured':'○', 'not-connected':'○', partial:'◐' }[state] || '•');
  const stageTextV82 = (state = '') => ({ complete:'Complete', running:'Generating', queued:'Queued', error:'Needs attention', cancelled:'Cancelled', paused:'Paused — continue manually', 'not-configured':'Connect AI', 'not-connected':'Connect AI', partial:'Partial' }[state] || state || 'Waiting');
  const finalFrom = (item = {}, jobs = []) => {
    const stored = item?.clientVisibilityReview?.aiFinalReview || {};
    const job = jobs.find(isAiFinalReview) || null;
    if (job?.status === 'complete' && job?.reviewMeta?.review) return { ...stored, status:'complete', content:job.reviewMeta.review, provider:job.provider, model:job.model, generatedAt:job.completedAt, jobId:job.id };
    if (job?.status === 'running' || job?.status === 'queued') return { ...stored, status:job.status, provider:job.provider, model:job.model, jobId:job.id };
    if (job?.status === 'error' || job?.status === 'cancelled') return { ...stored, status:job.status, error:job.error, jobId:job.id };
    return stored;
  };
  const reviewRuntimeControlsV953 = (final = {}) => {
    const jobId = esc(final?.jobId || '');
    if (!jobId) return '';
    if (final?.status === 'running' || final?.status === 'queued') {
      return `<div class="ai-final-review-controls-v953"><button type="button" class="mini-btn" data-refresh-final-review-v953="${jobId}">↻ Refresh status</button><button type="button" class="mini-btn ai-final-stop-v953" data-stop-final-review-v953="${jobId}">Stop review</button><small>Refresh checks the local queue and safely recovers an interrupted extension worker. Stop keeps the locked evidence snapshot and cancels only this review plus pack jobs waiting for it.</small></div>`;
    }
    if (final?.status === 'error' || final?.status === 'cancelled' || final?.status === 'paused') {
      return `<div class="ai-final-review-controls-v953"><button type="button" class="mini-btn" data-refresh-final-review-v953="${jobId}">↻ Refresh status</button><button type="button" class="mini-btn" data-retry-final-review-v953="${jobId}">Retry AI review</button></div>`;
    }
    return '';
  };
  const reviewMarkup = (final = {}) => {
    const content = final?.content || {};
    if (final?.status === 'complete' && content) {
      const actions = Array.isArray(content.priorityActions) ? content.priorityActions : [];
      const openers = Array.isArray(content.conversationOpeners) ? content.conversationOpeners : [];
      const exclusions = Array.isArray(content.exclusions) ? content.exclusions : [];
      return `<section class="ai-final-review-content-v82"><div class="ai-final-review-kicker-v82">AI-GENERATED FROM LOCKED EVIDENCE</div><h3>${esc(content.headline || 'Final client visibility review')}</h3><p class="ai-final-summary-v82">${esc(content.executiveSummary || '')}</p><div class="ai-final-grid-v82"><article><h4>What to fix first</h4>${actions.length ? `<ol>${actions.map((action) => `<li><b>${esc(action?.title || 'Priority')}</b>${action?.why ? `<span>${esc(action.why)}</span>` : ''}${action?.action ? `<span><em>Action:</em> ${esc(action.action)}</span>` : ''}${action?.validate ? `<small>Validate: ${esc(action.validate)}</small>` : ''}</li>`).join('')}</ol>` : '<p class="empty">The AI review did not return priority actions.</p>'}</article><article><h4>Conversation openers</h4>${openers.length ? `<ul>${openers.map((entry) => `<li>${esc(entry)}</li>`).join('')}</ul>` : '<p class="empty">No conversation openers were generated.</p>'}<h4>Evidence boundary</h4><p class="ai-final-boundary-v82">${esc(content.evidenceBoundary || 'Evidence boundary retained.')}</p></article></div>${exclusions.length ? `<details class="ai-final-exclusions-v82"><summary>Evidence exclusions retained</summary><ul>${exclusions.map((entry) => `<li>${esc(entry)}</li>`).join('')}</ul></details>` : ''}<p class="ai-final-meta-v82">Generated ${esc(fmt(final.generatedAt))}${final.provider ? ` · ${esc(final.provider)}${final.model ? ` · ${esc(final.model)}` : ''}` : ''}. Scores and source observations remain the scanner’s captured evidence.</p></section>`;
    }
    if (final?.status === 'running' || final?.status === 'queued') return `<section class="ai-final-review-pending-v82"><h3>Final AI client review</h3><p>${final.status === 'running' ? 'AI is preparing the client-facing explanation from the completed scan and AI-answer readiness.' : 'AI final review is queued. Eligible reviews run one at a time and the dossier will refresh when this review completes.'}</p>${reviewRuntimeControlsV953(final)}</section>`;
    if (final?.status === 'awaiting-ai') return `<section class="ai-final-review-pending-v82"><h3>Final AI client review</h3><p>Queued with this lead’s locked evidence. It is waiting for a saved and verified AI route, then will start automatically in serial order with the other queued reviews.</p><button type="button" class="mini-btn" data-connect-ai-v82>Open AI setup</button></section>`;
    if (final?.status === 'verification-queued') return `<section class="ai-final-review-pending-v82"><h3>Final AI client review</h3><p>Review all is collecting deterministic Maps and owned-site evidence. This lead remains in the durable coverage list and will be released only after a valid reading is captured.</p></section>`;
    if (final?.status === 'verification-failed') return `<section class="ai-final-review-pending-v82 ai-final-review-error-v82"><h3>Final AI client review</h3><p>${esc(`Verified Maps evidence could not be collected, so no AI review was generated from an error fallback. ${final.error || 'Retry Review all after Maps is reachable.'}`)}</p></section>`;
    if (final?.status === 'error' || final?.status === 'cancelled' || final?.status === 'paused') return `<section class="ai-final-review-pending-v82 ai-final-review-error-v82"><h3>Final AI client review</h3><p>${esc(final.status === 'cancelled' ? 'The AI final review was cancelled.' : `The AI final review needs attention: ${final.error || 'unknown error.'}`)}</p>${reviewRuntimeControlsV953(final)}</section>`;
    return `<section class="ai-final-review-pending-v82"><h3>Final AI client review</h3><p>Not queued yet. Use Review all to queue every eligible logged lead or Continue to queue this selected lead. A saved and verified AI route then starts reviews one at a time. The evidence snapshot, scores, sources, and remediation contracts remain available below.</p><button type="button" class="mini-btn" data-connect-ai-v82>Connect AI</button></section>`;
  };

  function installFinalReview(payload = {}) {
    const item = payload?.item || {}; const jobs = Array.isArray(payload?.jobs) ? payload.jobs : []; const final = finalFrom(item, jobs);
    const section = app.querySelector('[data-client-review-v80]'); if (!section) return;
    section.querySelector('[data-ai-final-review-v82]')?.remove();
    const heading = section.querySelector('.section-header'); const stage = section.closest('[data-dossier-stage-v81="7"]');
    const badge = heading?.querySelector('.geo-dossier-score-v72');
    if (badge) { badge.textContent = stageTextV82(final?.status); badge.className = `geo-dossier-score-v72 client-review-ready-v80 ai-final-state-v82 ai-final-state-v82--${String(final?.status || 'not-configured').replace(/[^a-z-]/g,'')}`; }
    const eyebrow = heading?.querySelector('.client-review-eyebrow-v80'); if (eyebrow) eyebrow.textContent = 'FINAL CLIENT REVIEW · AI REQUIRED';
    const title = heading?.querySelector('h2'); if (title) title.textContent = 'Final AI client review';
    const description = heading?.querySelector('p:not(.client-review-eyebrow-v80)'); if (description) description.textContent = final?.status === 'complete' ? 'AI synthesizes the locked scan evidence into a client-safe explanation. Detailed source evidence and fixes remain in every stage below.' : 'The evidence snapshot is ready. A final client-facing review is generated only by a configured AI connection.';
    const host = document.createElement('div'); host.dataset.aiFinalReviewV82 = 'true'; host.innerHTML = reviewMarkup(final); section.querySelector('.section-body')?.prepend(host);

    const stageSummary = stage?.querySelector(':scope > summary');
    if (stageSummary) {
      const copy = stageSummary.querySelector('.dossier-stage-copy-v81');
      copy?.querySelector('b') && (copy.querySelector('b').textContent = 'Final AI client review');
      copy?.querySelector('small') && (copy.querySelector('small').textContent = final?.status === 'complete' ? 'AI narrative completed from the locked core scan + AI-answer readiness evidence.' : final?.status === 'not-configured' ? 'Connect AI to generate the client-facing explanation; evidence remains available.' : 'AI final review status is shown here; individual generation jobs stay hidden.');
      const state = stageSummary.querySelector('.dossier-stage-state-v81'); if (state) state.textContent = stageIconV82(final?.status);
      stage.className = `dossier-stage-v81 dossier-stage-v81--${String(final?.status || 'not-configured').replace(/[^a-z-]/g,'')}`;
    }
    const rail = app.querySelector('[data-dossier-stage-rail-v81]'); const railItem = rail?.querySelector('.dossier-stage-rail-item-v81:nth-child(7)');
    if (railItem) { railItem.className = `dossier-stage-rail-item-v81 dossier-stage-rail-item-v81--${String(final?.status || 'not-configured').replace(/[^a-z-]/g,'')}`; railItem.querySelector('i').textContent = stageIconV82(final?.status); railItem.querySelector('small').textContent = 'Final AI review'; }
    const packStage = app.querySelector('[data-dossier-stage-v81="5"]'); const packCopy = packStage?.querySelector('.dossier-stage-copy-v81 small'); if (packCopy) packCopy.textContent = 'AI-first sales outputs use the completed final review as their client-facing context; individual jobs stay grouped.';

    host.querySelector('[data-connect-ai-v82]')?.addEventListener('click', async () => { await chrome.runtime.sendMessage({ type:'open-ai-setup-v82' }); });
    host.querySelector('[data-refresh-final-review-v953]')?.addEventListener('click', async (event) => {
      const jobId = event.currentTarget.dataset.refreshFinalReviewV953; if (!jobId) return;
      const button = event.currentTarget; const original = button.textContent; button.disabled = true; button.textContent = 'Refreshing…';
      const response = await chrome.runtime.sendMessage({ type:'refresh-ai-queue-v953', jobId });
      if (!response?.ok) { button.disabled = false; button.textContent = original; alert(response?.error || 'Could not refresh the AI review status.'); return; }
      await load(true);
    });
    host.querySelector('[data-stop-final-review-v953]')?.addEventListener('click', async (event) => {
      const jobId = event.currentTarget.dataset.stopFinalReviewV953; if (!jobId) return;
      const button = event.currentTarget; button.disabled = true; button.textContent = 'Stopping…';
      const response = await chrome.runtime.sendMessage({ type:'cancel-final-ai-review-v953', jobId, leadId, reason:'Stopped from live dossier.' });
      if (!response?.ok) { button.disabled = false; button.textContent = 'Retry stop'; alert(response?.error || 'Could not stop the AI review.'); return; }
      await load(true);
    });
    host.querySelector('[data-retry-final-review-v953]')?.addEventListener('click', async (event) => {
      const jobId = event.currentTarget.dataset.retryFinalReviewV953; if (!jobId) return;
      const button = event.currentTarget; button.disabled = true; button.textContent = 'Queueing…';
      const response = await chrome.runtime.sendMessage({ type:'retry-final-ai-review-v953', jobId, leadId });
      if (!response?.ok) { button.disabled = false; button.textContent = 'Retry AI review'; alert(response?.error || 'Could not retry the AI review.'); return; }
      await load(true);
    });
  }

  async function installCompanyNavigator() {
    document.querySelector('[data-dossier-company-nav-v82]')?.remove();
    try {
      const response = await chrome.runtime.sendMessage({ type:'get-dossier-navigation-v82', leadId });
      if (!response?.ok || !Array.isArray(response.companies) || !response.companies.length) return;
      const rows = response.companies; const index = Math.max(0, response.currentIndex); const nav = document.createElement('aside'); nav.dataset.dossierCompanyNavV82 = 'true'; nav.className = 'dossier-company-nav-v82';
      nav.innerHTML = `<div class="dossier-company-nav-label-v82">COMPANIES</div><select aria-label="Switch company dossier">${rows.map((row, i) => `<option value="${esc(row.leadId)}" ${i === index ? 'selected' : ''}>${esc(row.name)}${row.opportunity != null ? ` · ${esc(row.opportunity)}` : ''}</option>`).join('')}</select><div class="dossier-company-nav-actions-v82"><button type="button" title="Previous company" data-nav-prev-v82 ${index <= 0 ? 'disabled' : ''}>↑</button><span>${index + 1}/${rows.length}</span><button type="button" title="Next company" data-nav-next-v82 ${index >= rows.length - 1 ? 'disabled' : ''}>↓</button></div>`;
      const go = (target) => { const row = rows[target]; if (!row) return; location.href = `${location.pathname}?leadId=${encodeURIComponent(row.leadId)}`; };
      nav.querySelector('select')?.addEventListener('change', (event) => { const next = rows.findIndex((row) => row.leadId === event.target.value); if (next >= 0) go(next); });
      nav.querySelector('[data-nav-prev-v82]')?.addEventListener('click', () => go(index - 1)); nav.querySelector('[data-nav-next-v82]')?.addEventListener('click', () => go(index + 1));
      document.body.appendChild(nav);
    } catch (_) { /* The dossier remains usable if navigation cannot be loaded. */ }
  }

  const renderV82Base = render;
  render = function renderAiFinalReviewV82(payload) {
    const originalJobs = Array.isArray(payload?.jobs) ? payload.jobs : [];
    // The final AI review is rendered in its own stage, never as a separate
    // schema/brief/pitch-style deliverable card.
    const viewPayload = { ...payload, jobs: originalJobs.filter((job) => !isAiFinalReview(job)) };
    renderV82Base(viewPayload);
    installFinalReview(payload);
    installCompanyNavigator();
  };
  const fingerprintV82Base = payloadFingerprint;
  payloadFingerprint = function payloadFingerprintV82(payload) {
    const item = payload?.item || {}; const final = item?.clientVisibilityReview?.aiFinalReview || {}; const jobs = Array.isArray(payload?.jobs) ? payload.jobs.filter(isAiFinalReview) : [];
    return `${fingerprintV82Base(payload)}|${final?.status || ''}|${final?.generatedAt || ''}|${final?.jobId || ''}|${jobs.map((job) => `${job.id}:${job.status}:${job.updatedAt || ''}`).join(',')}`;
  };
})();

// ═══════════════════════════════════════════════════════════════
// v8.3 — AI-only AI-answer readiness optimization in the staged dossier
// The GEO stage retains evidence/research but replaces deterministic action
// blocks with the AI-generated plan state.
// ═══════════════════════════════════════════════════════════════
(function installAiOnlyGeoOptimizationDossierV83() {
  const escV83 = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char]));
  const stageTextV83 = (status = '') => ({ 'awaiting-research':'Research needed', 'not-configured':'Connect AI', queued:'Queued', running:'Generating', complete:'Complete', error:'Needs attention', cancelled:'Cancelled', paused:'Paused — continue manually', blocked:'Waiting for review' }[status] || status || 'Waiting');
  const stageIconV83 = (status = '') => status === 'complete' ? '✓' : status === 'running' ? '⏳' : status === 'queued' ? '⌛' : ['error','cancelled','blocked'].includes(status) ? '⚠' : '○';
  function planMarkupV83(item = {}) {
    const plan = item?.geoAudit?.aiOptimization || {};
    const status = plan?.status || (item?.geoAudit?.research?.status === 'complete' ? 'not-configured' : 'awaiting-research');
    if (status === 'complete' && plan?.content) {
      const content = plan.content;
      const streams = (content.workstreams || []).map((stream) => `<details class="geo-ai-dossier-workstream-v83" open><summary><span>${escV83(stream.priority || 'Medium')}</span><b>${escV83(stream.title || 'Answer-readiness workstream')}</b></summary><p>${escV83(stream.goal || '')}</p><div class="geo-ai-dossier-grid-v83"><div><h4>AI implementation plan</h4><ul class="issue-list warn">${(stream.steps || []).map((step) => `<li>${escV83(step)}</li>`).join('')}</ul></div><div><h4>Evidence & validation</h4>${(stream.evidence || []).length ? `<ul class="issue-list good">${stream.evidence.map((entry)=>`<li>${escV83(entry)}</li>`).join('')}</ul>` : '<p class="empty">No separate evidence note returned.</p>'}<p><b>Dependencies:</b> ${escV83((stream.dependencies || []).join(' · ') || 'Not specified')}</p><p><b>Leading indicator:</b> ${escV83(stream.leadingIndicator || 'Not specified')}</p><p><b>Validate:</b> ${escV83(stream.validate || 'Re-scan against retained evidence.')}</p><p><b>Failure check:</b> ${escV83(stream.failureCheck || 'Treat as incomplete when validation cannot be completed.')}</p></div></div></details>`).join('') || '<p class="empty">AI did not return GEO workstreams.</p>';
      return `<section class="geo-ai-dossier-plan-v83"><div class="geo-ai-dossier-kicker-v83">AI-ONLY OPTIMIZATION · LOCKED EVIDENCE</div><h3>${escV83(content.headline || 'AI-answer readiness optimization plan')}</h3><p>${escV83(content.strategySummary || '')}</p><div class="geo-ai-dossier-workstreams-v83">${streams}</div><p class="geo-ai-dossier-boundary-v83">${escV83(content.evidenceBoundary || 'AI-answer-readiness evidence boundary retained.')}</p><small>Generated ${escV83(plan.generatedAt ? fmt(plan.generatedAt) : 'recently')}${plan.provider ? ` · ${escV83(plan.provider)}${plan.model ? ` · ${escV83(plan.model)}` : ''}` : ''}.</small></section>`;
    }
    const reason = status === 'awaiting-research'
      ? 'Run Site-discovery research from the scanner first. The foundation evidence is visible, but no AI-answer readiness optimization plan is generated without a completed AI call.'
      : status === 'not-configured'
        ? 'Not generated. Connect and save AI to create the only available AI-answer readiness optimization plan from the locked evidence packet.'
        : status === 'queued' && plan?.waitingForFinalReview
          ? 'Queued. AI-answer readiness optimization will begin after the mandatory Final AI Client Review completes.'
          : status === 'running' ? 'AI is generating the evidence-bound AI-answer readiness optimization plan. It cannot change audit scores or missing measurements.'
          : plan?.error || 'The AI-only answer-readiness plan needs attention.';
    const action = status === 'not-configured' ? '<button type="button" class="mini-btn" data-connect-ai-v83>Connect AI</button>' : ['error','cancelled','blocked'].includes(status) ? '<button type="button" class="mini-btn" data-retry-geo-plan-v83>Retry AI answer-readiness plan</button>' : '';
    return `<section class="geo-ai-dossier-pending-v83"><h3>AI-only answer-readiness optimization plan</h3><p>${escV83(reason)}</p>${action}</section>`;
  }
  function installGeoPlanV83(payload = {}) {
    const item = payload?.item || {}; const geo = item?.geoAudit || {}; if (!geo) return;
    const section = app.querySelector('[data-geo-layer-dossier-v73]'); if (!section) return;
    section.querySelector('[data-geo-ai-plan-v83]')?.remove();
    const oldHeading = [...section.querySelectorAll('.geo-dossier-heading-v72')].find((node) => /Priority optimization blocks/i.test(node.textContent || ''));
    if (oldHeading) oldHeading.textContent = 'AI-only answer-readiness optimization';
    const oldBlocks = oldHeading?.nextElementSibling; if (oldBlocks?.classList?.contains('geo-dossier-blocks-v72')) oldBlocks.remove();
    const host = document.createElement('div'); host.dataset.geoAiPlanV83='true'; host.innerHTML=planMarkupV83(item);
    if (oldHeading) oldHeading.insertAdjacentElement('afterend',host); else section.querySelector('.section-body')?.appendChild(host);
    const plan = geo?.aiOptimization || {}; const status = plan?.status || (geo?.research?.status === 'complete' ? 'not-configured' : 'awaiting-research');
    const stage = section.closest('[data-dossier-stage-v81="2"]'); const summary = stage?.querySelector(':scope > summary');
    if (summary) {
      const copy=summary.querySelector('.dossier-stage-copy-v81');
      copy?.querySelector('b') && (copy.querySelector('b').textContent='AI-answer readiness & AI-only implementation');
      copy?.querySelector('small') && (copy.querySelector('small').textContent=status === 'complete' ? 'AI-answer readiness and research are retained; the AI-only implementation plan is complete.' : status === 'not-configured' ? 'AI-answer readiness evidence is captured. Connect AI for the only available implementation plan.' : `AI-answer readiness evidence is captured · AI-only answer-readiness optimization: ${stageTextV83(status)}.`);
      const icon=summary.querySelector('.dossier-stage-state-v81'); if (icon) icon.textContent=stageIconV83(status);
      stage.className=`dossier-stage-v81 dossier-stage-v81--${String(status).replace(/[^a-z-]/g,'')}`;
    }
    const rail = app.querySelector('[data-dossier-stage-rail-v81]'); const railItem = rail?.querySelector('.dossier-stage-rail-item-v81:nth-child(2)');
    if (railItem) { railItem.className=`dossier-stage-rail-item-v81 dossier-stage-rail-item-v81--${String(status).replace(/[^a-z-]/g,'')}`; railItem.querySelector('i').textContent=stageIconV83(status); railItem.querySelector('small').textContent='Readiness + AI plan'; }
    host.querySelector('[data-connect-ai-v83]')?.addEventListener('click', async () => { await chrome.runtime.sendMessage({ type:'open-ai-setup-v82' }); });
    host.querySelector('[data-retry-geo-plan-v83]')?.addEventListener('click', async (event) => {
      event.currentTarget.disabled=true; event.currentTarget.textContent='Queueing…';
      const response=await chrome.runtime.sendMessage({ type:'retry-geo-ai-optimization-v83', leadId });
      if (!response?.ok) { event.currentTarget.disabled=false; event.currentTarget.textContent='Retry AI answer-readiness plan'; alert(response?.error || 'Could not queue the AI answer-readiness plan.'); }
    });
  }
  const renderV83Base=render;
  render=function renderAiOnlyGeoOptimizationV83(payload) { renderV83Base(payload); };
  const fingerprintV83Base=payloadFingerprint;
  payloadFingerprint=function payloadFingerprintAiOnlyGeoV83(payload) { const plan=payload?.item?.geoAudit?.aiOptimization || {}; const jobs=(payload?.jobs || []).filter((job)=>job?.type==='geo-optimization-ai').map((job)=>`${job.id}:${job.status}:${job.updatedAt || ''}`).join(','); return `${fingerprintV83Base(payload)}|geo:${plan.status || ''}:${plan.generatedAt || ''}:${plan.jobId || ''}|${jobs}`; };
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.6.1 — Google Places verification surface in the live dossier
// This renders only the current live API result. The scan keeps a Place ID
// reference, not a stored rating/review payload.
// ═══════════════════════════════════════════════════════════════
(function installGooglePlacesDossierV9561() {
  function ratingCopy(live = {}) {
    const rating = Number(live?.rating), count = Number(live?.count);
    return `${Number.isFinite(rating) ? rating : '—'} ★ · ${Number.isFinite(count) ? count : '—'} Google reviews`;
  }
  function injectGooglePlacesVerificationV9561(payload = {}) {
    app.querySelectorAll('[data-google-places-dossier-v9561]').forEach((node) => node.remove());
    const item = payload?.item || {};
    const cards = [...app.querySelectorAll('.card')];
    const target = cards.find((card) => /website\s*&\s*reputation/i.test(card.querySelector('h3')?.textContent || ''));
    if (!target) return;
    const live = item?.placesRating;
    const hasIdentity = Boolean(item?.placesVerificationIdentity?.placeId);
    if (live?.status === 'verified') {
      // The live API reading supersedes the browser-observed rating everywhere
      // in this rendered dossier, without persisting Places content into scan state.
      app.querySelectorAll('.metric-grid .metric').forEach((metric) => {
        const label = metric.querySelector('span');
        if (!/Maps rating observed/i.test(label?.textContent || '')) return;
        label.textContent = 'Final Maps reading';
        const value = metric.querySelector('b');
        if (value) value.textContent = `${ratingCopy(live)}`;
      });
      const observed = [...target.querySelectorAll('p')].find((node) => /Maps-page rating observed/i.test(node.textContent || ''));
      if (observed) observed.innerHTML = `<b>Final Maps reading · Google Places API verified:</b> ${esc(ratingCopy(live))}<br><small>Current live API result verified ${esc(fmt(live.verifiedAt))}. Refresh before a client-facing claim.</small>`;
    }
    const section = document.createElement('section');
    section.dataset.googlePlacesDossierV9561 = 'true';
    section.className = 'google-places-dossier-v9561';
    const heading = document.createElement('h4'); heading.textContent = 'Final Google Maps rating & review count';
    const copy = document.createElement('p');
    const boundary = document.createElement('small');
    boundary.className = 'metric-truth-note-v9558';
    if (live?.status === 'verified') {
      copy.innerHTML = `<b>Final Google Maps reading · API verified:</b> ${esc(ratingCopy(live))}`;
      boundary.textContent = `Current live final Maps reading · verified ${fmt(live.verifiedAt)} · Google Maps. Refresh before a client-facing claim; this is not a rank, sentiment, traffic, or conversion measurement.`;
    } else {
      copy.innerHTML = hasIdentity
        ? '<b>Place ID match retained; rating not reused.</b> Run a fresh live verification to read the current rating and review count.'
        : '<b>Not API verified.</b> The Maps-page rating above is only an observation captured during scanning, not a final API-verified Maps reading.';
      boundary.textContent = 'Manual only. A strict name-and-address match is required; ambiguous matches are blocked.';
    }
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'mini-btn';
    button.dataset.googlePlacesDossierV9561 = 'true';
    button.textContent = live?.status === 'verified' ? 'Refresh Google Places rating' : 'Verify with Google Places API';
    button.disabled = !item?.name || !item?.address;
    section.append(heading, copy);
    if (live?.googleMapsUri) {
      const link = document.createElement('a'); link.href = live.googleMapsUri; link.target = '_blank'; link.rel = 'noreferrer'; link.textContent = 'Open verified Google Maps place ↗'; section.appendChild(link);
    }
    section.append(boundary, button);
    target.appendChild(section);
  }
  const renderV9561Base = render;
  render = function renderDossierWithGooglePlacesV9561(payload) {
    renderV9561Base(payload);
    injectGooglePlacesVerificationV9561(payload);
  };
  const payloadFingerprintV9561Base = payloadFingerprint;
  payloadFingerprint = function payloadFingerprintWithGooglePlacesV9561(payload = {}) {
    const item = payload?.item || {};
    const live = item?.placesRating || {};
    const identity = item?.placesVerificationIdentity || {};
    return `${payloadFingerprintV9561Base(payload)}|places:${live.status || ''}:${live.rating ?? ''}:${live.count ?? ''}:${live.verifiedAt || ''}:${identity.placeId || ''}:${identity.matchedAt || ''}`;
  };
  app.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-google-places-dossier-v9561]');
    if (!button || button.tagName !== 'BUTTON') return;
    const original = button.textContent;
    button.disabled = true; button.textContent = 'Verifying…';
    try {
      const response = await chrome.runtime.sendMessage({ type:'google-places-verify-lead-v9559', leadId });
      if (!response?.ok) throw new Error(response?.error || 'Could not verify this Google Places rating.');
      currentFingerprint = '';
      await load(true);
    } catch (error) {
      button.disabled = false; button.textContent = original;
      alert(`Google Places rating was not verified: ${error?.message || error}`);
    }
  });
})();


// v9.5.6.7 — optional measurement actions belong in the live dossier, never the read-only client export.
(function installOptionalMeasurementActionsV9567(){
  function card({title,detail,action,dataset,disabled=false}){const article=document.createElement('article');article.className='optional-measurement-card-v9567';const name=document.createElement('b');name.textContent=title;const copy=document.createElement('small');copy.textContent=detail;article.append(name,copy);if(action){const button=document.createElement('button');button.type='button';button.className='mini-btn';button.textContent=action;Object.entries(dataset||{}).forEach(([key,value])=>button.dataset[key]=value);button.disabled=Boolean(disabled);article.appendChild(button);}return article;}
  function injectOptionalMeasurementActionsV9567(payload){app.querySelector('[data-optional-measurements-v9567]')?.remove();const item=payload?.item||{};const local=item?.localSeoAudit?.research||{};const ai=item?.geoAudit?.measurement?.adapters?.aiVisibility||{};const target=app.querySelector('[data-local-layer-dossier-v73] .section-body')||app.querySelector('[data-local-layer-dossier-v73]')||app.querySelector('.section');if(!target)return;const section=document.createElement('section');section.className='optional-measurements-v9567';section.dataset.optionalMeasurementsV9567='true';const heading=document.createElement('h3');heading.textContent='Optional measurement actions';const intro=document.createElement('p');intro.className='metric-truth-note-v9558';intro.textContent='These actions add separate evidence. They do not change calculated core readiness scores and they do not block or satisfy Final AI Review eligibility.';const grid=document.createElement('div');grid.className='optional-measurement-grid-v9567';grid.appendChild(card({title:'Local organic context',detail:local.status==='complete'?`Captured ${fmt(local.completedAt)}. Refresh only after a meaningful local-page, profile, or service-area change.`:'Runnable now. Captures limited category-and-location organic context; it is not a local-pack or geo-grid ranking measurement.',action:local.status==='complete'?'Refresh local organic research':'Run local organic research',dataset:{runLocalResearchV9567:'true'},disabled:!item?.name}));grid.appendChild(card({title:'Live AI-answer visibility',detail:ai?.status==='complete'?'A completed provider measurement is retained separately from AI-answer readiness.':'Use the Sources workspace to run protected DataForSEO Google AI Mode research. Readiness is never treated as a substitute for a completed dated measurement.',action:'Open provider setup',dataset:{openMeasurementSetupV9567:'ai-answer-visibility'}}));grid.appendChild(card({title:'Citation consistency, backlinks, local pack / geo-grid',detail:'DataForSEO can measure backlinks and Local Finder from Sources. Other provider contracts remain optional until their executors are implemented; do not infer a result from readiness checklists.',action:'Open provider setup',dataset:{openMeasurementSetupV9567:'optional-provider-adapters'}}));section.append(heading,intro,grid);target.appendChild(section);}
  const renderV9567Base=render;render=function renderDossierWithOptionalMeasurementActionsV9567(payload){renderV9567Base(payload);injectOptionalMeasurementActionsV9567(payload);};
  app.addEventListener('click',async(event)=>{const localButton=event.target.closest('[data-run-local-research-v9567]');if(localButton){const original=localButton.textContent;localButton.disabled=true;localButton.textContent='Running local research…';try{const response=await chrome.runtime.sendMessage({type:'run-local-seo-research-v73',leadId});if(!response?.ok)throw new Error(response?.error||'Could not run local organic research.');currentFingerprint='';await load(true);}catch(error){localButton.disabled=false;localButton.textContent=original;alert(`Local organic research was not completed: ${error?.message||error}`);}return;}const setupButton=event.target.closest('[data-open-measurement-setup-v9567]');if(setupButton){setupButton.disabled=true;try{const response=await chrome.runtime.sendMessage({type:'open-measurement-setup-v9567',adapter:setupButton.dataset.openMeasurementSetupV9567||''});if(!response?.ok)throw new Error(response?.error||'Could not open provider setup.');}catch(error){setupButton.disabled=false;alert(`Provider setup was not opened: ${error?.message||error}`);}}});
})();


// v9.5.6.8 — operational measurement feedback, truthful result states, and final-review placement.
// This controller intentionally runs after v9.5.6.7. It does not invent a provider result: it only
// exposes what the local organic collector returned and routes unavailable adapters to Control.
(function installMeasurementFeedbackAndPlacementV9568() {
  const escV9568 = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char]));
  function researchStats(research = {}) {
    const contexts = Array.isArray(research.organicContext) ? research.organicContext : [];
    const count = Number.isFinite(Number(research.resultCount)) ? Number(research.resultCount) : contexts.reduce((total, entry) => total + (entry?.results || []).length, 0);
    const successful = Number.isFinite(Number(research.successfulQueryCount)) ? Number(research.successfulQueryCount) : contexts.filter((entry) => !entry?.error).length;
    const failed = Number.isFinite(Number(research.failedQueryCount)) ? Number(research.failedQueryCount) : contexts.filter((entry) => entry?.error).length;
    const attempted = Math.max(contexts.length, Array.isArray(research.seedQueries) ? research.seedQueries.length : 0);
    return { count, successful, failed, attempted, contexts };
  }
  function statusLine(research = {}) {
    const stats = researchStats(research);
    if (research.status === 'complete' || research.status === 'partial') {
      return `${stats.count} organic result row${stats.count === 1 ? '' : 's'} captured from ${stats.successful}/${stats.attempted || stats.successful} query run${stats.successful === 1 ? '' : 's'}${stats.failed ? ` · ${stats.failed} query failed` : ''}.`;
    }
    if (research.status === 'no-results') return `No organic result rows were captured from ${stats.successful}/${stats.attempted || stats.successful} completed query run${stats.successful === 1 ? '' : 's'}. No local-organic evidence was added.`;
    if (research.status === 'unavailable') return `No query result could be collected. Inspect the saved query outcomes before treating local research as evidence.`;
    return 'Not run. Run this only when you want separate local organic context; it is not a local-pack or geo-grid measurement.';
  }
  function addToast(message, tone = 'info') {
    app.querySelector('[data-measurement-toast-v9568]')?.remove();
    const toast = document.createElement('div');
    toast.dataset.measurementToastV9568 = 'true'; toast.className = `measurement-toast-v9568 measurement-toast-v9568--${tone}`;
    toast.setAttribute('role', 'status'); toast.setAttribute('aria-live', 'polite'); toast.textContent = message;
    app.appendChild(toast);
    window.setTimeout(() => toast.remove(), 7000);
  }
  function placeAndDescribe(payload = {}) {
    const section = app.querySelector('[data-optional-measurements-v9567]');
    if (!section) return;
    const research = payload?.item?.localSeoAudit?.research || {};
    const localCard = [...section.querySelectorAll('.optional-measurement-card-v9567')].find((card) => /Local organic context/i.test(card.querySelector('b')?.textContent || ''));
    if (localCard) {
      localCard.querySelector('[data-local-research-evidence-v9568]')?.remove();
      const outcome = document.createElement('small'); outcome.dataset.localResearchEvidenceV9568 = 'true'; outcome.className = `optional-measurement-outcome-v9568 optional-measurement-outcome-v9568--${String(research.status || 'not-run').replace(/[^a-z-]/g, '')}`;
      outcome.textContent = statusLine(research); localCard.appendChild(outcome);
    }
    const providerCards = [...section.querySelectorAll('.optional-measurement-card-v9567')].filter((card) => /Live AI-answer visibility|Citation consistency/i.test(card.querySelector('b')?.textContent || ''));
    providerCards.forEach((card) => {
      const button = card.querySelector('[data-open-measurement-setup-v9567]');
      if (button) button.textContent = 'Open Research Providers';
      card.querySelector('[data-provider-route-note-v9568]')?.remove();
      const note = document.createElement('small'); note.dataset.providerRouteNoteV9568 = 'true'; note.className = 'optional-measurement-outcome-v9568';
      note.textContent = 'Opens Control → Research Providers. A configured AI model generates Final AI Reviews; it does not measure answer-engine visibility.';
      card.appendChild(note);
    });
    // Live measurement controls are downstream of the final narrative by design.
    const finalStage = app.querySelector('[data-dossier-stage-v81="7"]');
    const finalBody = finalStage?.querySelector('.dossier-stage-body-v81');
    if (finalBody && section.parentElement !== finalBody) finalBody.appendChild(section);
  }
  const renderV9568Base = render;
  render = function renderWithMeasurementFeedbackV9568(payload) { renderV9568Base(payload); placeAndDescribe(payload); };

  // Capture-phase listener supersedes the older v9.5.6.7 generic click handler so completion is not silent.
  app.addEventListener('click', async (event) => {
    const finalRefresh = event.target.closest('[data-refresh-final-review-v953]');
    if (finalRefresh) {
      event.preventDefault(); event.stopImmediatePropagation();
      const jobId = finalRefresh.dataset.refreshFinalReviewV953;
      const original = finalRefresh.textContent; finalRefresh.disabled = true; finalRefresh.textContent = 'Refreshing…';
      try {
        const response = await chrome.runtime.sendMessage({ type:'refresh-ai-queue-v953', jobId });
        if (!response?.ok) throw new Error(response?.error || 'Could not refresh the AI review status.');
        currentFingerprint = '';
        await load(true);
        const state = String(response.job?.status || response.health?.status || 'unknown');
        const recovered = Number(response.recoveredInterrupted || 0);
        const tone = ['error','cancelled','paused'].includes(state) ? 'warning' : 'success';
        addToast(`Final AI Review status: ${state}${recovered ? ` · recovered ${recovered} interrupted job${recovered === 1 ? '' : 's'}` : ''}.`, tone);
      } catch (error) {
        finalRefresh.disabled = false; finalRefresh.textContent = original;
        addToast(`Final AI Review status was not refreshed: ${error?.message || error}`, 'error');
      }
      return;
    }
    const localButton = event.target.closest('[data-run-local-research-v9567]');
    if (!localButton) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const original = localButton.textContent; localButton.disabled = true; localButton.textContent = 'Collecting local context…';
    try {
      const response = await chrome.runtime.sendMessage({ type:'run-local-seo-research-v73', leadId });
      if (!response?.ok) throw new Error(response?.error || 'Could not run local organic research.');
      const research = response.research || response.item?.localSeoAudit?.research || {};
      const hadEvidence = Boolean(research.evidenceAvailable) || researchStats(research).count > 0;
      currentFingerprint = '';
      await load(true);
      addToast(response.summary || statusLine(research), hadEvidence ? 'success' : 'warning');
    } catch (error) {
      localButton.disabled = false; localButton.textContent = original;
      addToast(`Local organic research was not completed: ${error?.message || error}`, 'error');
    }
  }, true);
})();


// v9.5.6.8 — Lead priority is the first decision surface after COMPANY WORKFLOW.
// DOM placement changes only; stable stage IDs remain intact for export/recovery compatibility.
(function placeLeadPriorityAfterCompanyWorkflowV9568() {
  function place() {
    const rail = app.querySelector('[data-dossier-stage-rail-v81]');
    const stageById = (id) => app.querySelector(`[data-dossier-stage-v81="${id}"]`);
    const stages = [stageById('5'), stageById('1'), stageById('2'), stageById('3'), stageById('4'), stageById('6'), stageById('7')].filter(Boolean);
    if (rail && stages.length) {
      let cursor = rail;
      stages.forEach((stage, index) => {
        if (cursor.nextElementSibling !== stage) cursor.insertAdjacentElement('afterend', stage);
        cursor = stage;
        const visibleNumber = stage.querySelector(':scope > summary .dossier-stage-number-v81');
        if (visibleNumber) visibleNumber.textContent = String(index + 1);
      });
      const railItems = [...rail.querySelectorAll('.dossier-stage-rail-item-v81')];
      const orderedRailItems = [railItems[4], railItems[0], railItems[1], railItems[2], railItems[3], railItems[5], railItems[6]].filter(Boolean);
      orderedRailItems.forEach((item, index) => {
        rail.querySelector('.dossier-stage-rail-items-v81')?.appendChild(item);
        const visibleNumber = item.querySelector('b');
        if (visibleNumber) visibleNumber.textContent = String(index + 1);
      });
    }
  }
  const base = render;
  render = function renderWithPriorityFirstV9568(payload) { base(payload); place(); };
})();

// v9.5.7.2 — Dossier hierarchy: Priority first; calculated readiness remains one compact stage.
// This runs after legacy staged renderers so it preserves persistent stage IDs used by exports,
// recovery, and controls while presenting only one expandable readiness surface to operators.
(function installDossierPriorityAndUnifiedReadinessV9572() {
  const readinessState = (geoStage, localStage) => {
    const classes = `${geoStage?.className || ''} ${localStage?.className || ''}`;
    if (/--running\b|--queued\b/.test(classes)) return 'running';
    if (/--partial\b|--error\b|--cancelled\b/.test(classes)) return 'partial';
    if (/--complete\b/.test(classes)) return 'complete';
    return 'optional';
  };
  const stageTitle = (stage, title, subtitle, state) => {
    if (!stage) return;
    stage.className = `dossier-stage-v81 dossier-stage-v81--${state}`;
    const copy = stage.querySelector(':scope > summary .dossier-stage-copy-v81');
    if (copy) {
      const heading = copy.querySelector('b'); const detail = copy.querySelector('small');
      if (heading) heading.textContent = title;
      if (detail) detail.textContent = subtitle;
    }
    const icon = stage.querySelector(':scope > summary .dossier-stage-state-v81');
    if (icon) icon.textContent = state === 'complete' ? '✓' : state === 'running' ? '⏳' : state === 'partial' ? '◐' : '○';
  };
  function mergeReadiness() {
    const rail = app.querySelector('[data-dossier-stage-rail-v81]');
    const stageById = (id) => app.querySelector(`[data-dossier-stage-v81="${id}"]`);
    const priority = stageById('5');
    const scan = stageById('1');
    const readiness = stageById('2');
    const local = stageById('3');
    const pack = stageById('4');
    const provenance = stageById('6');
    const finalReview = stageById('7');
    if (!rail || !scan) return;

    // Older or partial scans can legitimately lack one readiness stage. Use the
    // available stage when possible and never dereference a missing node.
    const readinessHost = readiness || local || null;

    // Local-search readiness is still fully retained; it is simply nested in the shared
    // calculated-readiness stage instead of consuming a second top-level accordion.
    if (local && readiness && local !== readiness) {
      const localBody = local.querySelector('.dossier-stage-body-v81');
      const readinessBody = readiness.querySelector('.dossier-stage-body-v81');
      if (localBody && readinessBody) {
        [...localBody.children].forEach((child) => readinessBody.appendChild(child));
      }
      local.remove();
    }
    const state = readinessState(readinessHost, local);
    if (readinessHost) {
      stageTitle(
        readinessHost,
        'AI & local readiness',
        'Two calculated checklists in one place: owned-site AI-answer foundations and local-search foundations. Neither is a rank, citation, or live answer-engine visibility measurement.',
        state
      );
      readinessHost.dataset.unifiedReadinessV9572 = 'true';
    }

    // Lead priority immediately follows the Company Workflow rail. The saved IDs stay intact.
    const orderedStages = [priority, scan, readinessHost, pack, provenance, finalReview].filter(Boolean);
    let cursor = rail;
    orderedStages.forEach((stage, index) => {
      if (cursor.nextElementSibling !== stage) cursor.insertAdjacentElement('afterend', stage);
      cursor = stage;
      const visibleNumber = stage.querySelector(':scope > summary .dossier-stage-number-v81');
      if (visibleNumber) visibleNumber.textContent = String(index + 1);
    });

    const railItems = [...rail.querySelectorAll('.dossier-stage-rail-item-v81')];
    const scanItem = railItems[0];
    const readinessItem = railItems[1];
    const localItem = railItems[2];
    const packItem = railItems[3];
    const priorityItem = railItems[4];
    const provenanceItem = railItems[5];
    const finalItem = railItems[6];
    // When only the local stage exists on a legacy/partial lead, promote its rail
    // entry instead of removing it and leaving the operator without a readiness link.
    const readinessRailItem = readinessItem || localItem || null;
    if (localItem && readinessItem && readinessHost === readiness) localItem.remove();
    if (readinessRailItem) {
      readinessRailItem.className = `dossier-stage-rail-item-v81 dossier-stage-rail-item-v81--${state}`;
      readinessRailItem.querySelector('i')?.replaceChildren(document.createTextNode(state === 'complete' ? '✓' : state === 'running' ? '⏳' : state === 'partial' ? '◐' : '○'));
      const label = readinessRailItem.querySelector('small'); if (label) label.textContent = 'AI & local readiness';
    }
    const orderedItems = [priorityItem, scanItem, readinessRailItem, packItem, provenanceItem, finalItem].filter(Boolean);
    const itemContainer = rail.querySelector('.dossier-stage-rail-items-v81');
    orderedItems.forEach((item, index) => {
      itemContainer?.appendChild(item);
      const number = item.querySelector('b'); if (number) number.textContent = String(index + 1);
    });
  }
  const base = render;
  render = function renderDossierPriorityAndUnifiedReadinessV9572(payload) {
    base(payload);
    mergeReadiness();
  };
})();

// ═══════════════════════════════════════════════════════════════
// v9.5.7.4 — Keyword Research Workspace in the per-lead dossier
// This is intentionally a source-aware workspace, not a keyword estimator.
// ═══════════════════════════════════════════════════════════════
(() => {
  const keywordEscV9574 = (value) => esc(value ?? '');
  const keywordWorkspaceV9574 = (item = {}) => item?.keywordResearch || {};
  const keywordStatusV9574 = (workspace = {}) => workspace?.status === 'provider-required' ? 'External dataset required' : (workspace?.status || 'Not run');
  const keywordProviderListV9574 = (values = []) => (values || []).filter(Boolean).join(' · ') || 'Not configured';
  const keywordDateV9574 = (value) => value ? fmt(value) : 'Not recorded';
  function keywordWorkspaceSectionV9574(item = {}) {
    const workspace = keywordWorkspaceV9574(item);
    const seed = workspace.seed || {};
    const context = workspace.scanContext || {};
    const datasets = workspace.datasets || {};
    const targetHint = context.category ? `Category captured: ${context.category}. Add the query the buyer would use, not merely the business name.` : 'Add the exact search query you want to investigate.';
    const title = context.businessName || item?.name || 'This lead';
    return `<section class="section keyword-workspace-v9574" data-keyword-workspace-section-v9574="true">
      <div class="section-header"><div><p class="eyebrow keyword-eyebrow-v9574">AUTOMATICALLY ATTACHED TO EVERY SCAN</p><h2>Keyword research workspace</h2><p>Prepare the research brief for ${keywordEscV9574(title)}. This workspace links scan evidence with future keyword and SERP datasets; it does not estimate missing market data.</p></div><span class="geo-dossier-score-v72 keyword-status-v9574">${keywordEscV9574(keywordStatusV9574(workspace))}</span></div>
      <div class="section-body">
        <div class="keyword-warning-v9574"><b>Accurate external keyword research is not connected.</b><span>Search volume, difficulty, CPC, live rankings, and competitor results require a completed, dated provider run. No values are inferred from this scan.</span></div>
        <div class="keyword-context-grid-v9574"><article><span>Linked scan</span><b>${keywordEscV9574(context.sourceType || item?.sourceType || 'scan')}</b><small>${context.website ? keywordEscV9574(context.website) : 'No owned website was captured'}</small></article><article><span>Scan context</span><b>${keywordEscV9574(context.category || 'No category captured')}</b><small>Captured ${keywordEscV9574(keywordDateV9574(context.capturedAt || item?.scanMeta?.capturedAt))}</small></article><article><span>Research status</span><b>${keywordEscV9574(keywordStatusV9574(workspace))}</b><small>Provider results: not run</small></article></div>
        <div class="keyword-dataset-grid-v9574">
          <article><b>Keyword metrics</b><small>${keywordEscV9574(datasets.keywordMetrics?.note || 'Provider data required.')}</small><em>${keywordEscV9574(keywordProviderListV9574(datasets.keywordMetrics?.providers))}</em></article>
          <article><b>SERP competitors</b><small>${keywordEscV9574(datasets.serpCompetitors?.note || 'Provider data required.')}</small><em>${keywordEscV9574(keywordProviderListV9574(datasets.serpCompetitors?.providers))}</em></article>
          <article><b>Owned-property performance</b><small>${keywordEscV9574(datasets.searchConsole?.note || 'Owner authorization required.')}</small><em>Google Search Console</em></article>
        </div>
        <form class="keyword-research-form-v9574" data-keyword-research-form-v9574="true">
          <div class="keyword-form-heading-v9574"><h3>Research brief</h3><p>${keywordEscV9574(targetHint)}</p></div>
          <label>Target query<input type="text" data-keyword-seed-query-v9574 value="${keywordEscV9574(seed.query || '')}" maxlength="180" placeholder="e.g. wedding photographer Vilnius"></label>
          <label>Market / city<input type="text" data-keyword-seed-market-v9574 value="${keywordEscV9574(seed.market || '')}" maxlength="120" placeholder="e.g. Vilnius, Lithuania"></label>
          <label>Country<input type="text" data-keyword-seed-country-v9574 value="${keywordEscV9574(seed.country || '')}" maxlength="80" placeholder="e.g. Lithuania"></label>
          <label>Language<select data-keyword-seed-language-v9574><option value="lt" ${seed.language === 'lt' ? 'selected' : ''}>Lithuanian</option><option value="en" ${seed.language !== 'lt' ? 'selected' : ''}>English</option></select></label>
          <label>Device<select data-keyword-seed-device-v9574><option value="desktop" ${seed.device !== 'mobile' ? 'selected' : ''}>Desktop</option><option value="mobile" ${seed.device === 'mobile' ? 'selected' : ''}>Mobile</option></select></label>
          <div class="keyword-workspace-actions-v9574"><button type="button" class="mini-btn" data-save-keyword-workspace-v9574>Save research brief</button><button type="button" class="mini-btn" data-open-keyword-providers-v9574>Open Research Providers</button><small data-keyword-feedback-v9574>Saved brief: ${keywordEscV9574(keywordDateV9574(workspace.updatedAt))}. No external query has run.</small></div>
        </form>
        <p class="keyword-boundary-v9574">${keywordEscV9574(workspace.evidenceBoundary || 'No keyword volume, difficulty, ranking, competitor position, or traffic result is inferred from the scan.')}</p>
      </div>
    </section>`;
  }
  function keywordStageV9574(item = {}) {
    const details = document.createElement('details');
    details.className = 'dossier-stage-v81 dossier-stage-v81--not-connected keyword-stage-v9574';
    details.dataset.keywordResearchStageV9574 = 'true';
    details.open = true;
    details.innerHTML = `<summary><span class="dossier-stage-number-v81">3</span><span class="dossier-stage-copy-v81"><b>Keyword research workspace</b><small>Every scan receives a research brief. Accurate keyword and live SERP data require an external provider or owner-authorized Search Console.</small></span><span class="dossier-stage-state-v81">○</span></summary><div class="dossier-stage-body-v81">${keywordWorkspaceSectionV9574(item)}</div>`;
    return details;
  }
  function keywordRailItemV9574() {
    const item = document.createElement('span');
    item.className = 'dossier-stage-rail-item-v81 dossier-stage-rail-item-v81--not-connected';
    item.dataset.keywordResearchRailV9574 = 'true';
    item.innerHTML = '<b>3</b><i>○</i><small>Keyword research</small>';
    return item;
  }
  function installKeywordWorkspaceV9574(payload = {}) {
    app.querySelector('[data-keyword-research-stage-v9574]')?.remove();
    app.querySelector('[data-keyword-research-rail-v9574]')?.remove();
    const item = payload?.item || {};
    const rail = app.querySelector('[data-dossier-stage-rail-v81]');
    const priority = app.querySelector('[data-dossier-stage-v81="5"]');
    const scan = app.querySelector('[data-dossier-stage-v81="1"]');
    const readiness = app.querySelector('[data-dossier-stage-v81="2"]');
    const pack = app.querySelector('[data-dossier-stage-v81="4"]');
    const provenance = app.querySelector('[data-dossier-stage-v81="6"]');
    const final = app.querySelector('[data-dossier-stage-v81="7"]');
    if (!rail || !priority || !scan || !readiness) return;
    const stage = keywordStageV9574(item);
    scan.insertAdjacentElement('afterend', stage);
    const container = rail.querySelector('.dossier-stage-rail-items-v81');
    const existing = [...container.querySelectorAll('.dossier-stage-rail-item-v81')];
    const byLabel = (pattern) => existing.find((node) => pattern.test(node.querySelector('small')?.textContent || '')) || null;
    const priorityItem = byLabel(/Lead priority/i);
    const scanItem = byLabel(/Core scan/i);
    const readinessItem = byLabel(/AI & local readiness/i);
    const packItem = byLabel(/Optional AI pack/i);
    const provenanceItem = byLabel(/Internal workflow/i);
    const finalItem = byLabel(/Final AI client review/i);
    const keywordItem = keywordRailItemV9574();
    [priorityItem, scanItem, keywordItem, readinessItem, packItem, provenanceItem, finalItem].filter(Boolean).forEach((entry, index) => {
      container.appendChild(entry);
      const number = entry.querySelector('b'); if (number) number.textContent = String(index + 1);
    });
    [priority, scan, stage, readiness, pack, provenance, final].filter(Boolean).forEach((entry, index) => {
      const number = entry.querySelector(':scope > summary .dossier-stage-number-v81'); if (number) number.textContent = String(index + 1);
    });
  }
  const renderV9574Base = render;
  render = function renderKeywordWorkspaceV9574(payload) { renderV9574Base(payload); installKeywordWorkspaceV9574(payload); };
  const fingerprintV9574Base = payloadFingerprint;
  payloadFingerprint = function payloadFingerprintKeywordWorkspaceV9574(payload) {
    const workspace = payload?.item?.keywordResearch || {};
    return `${fingerprintV9574Base(payload)}|keyword:${workspace?.updatedAt || ''}:${workspace?.seed?.query || ''}:${workspace?.seed?.market || ''}`;
  };
  app.addEventListener('click', async (event) => {
    const save = event.target.closest('[data-save-keyword-workspace-v9574]');
    const openProviders = event.target.closest('[data-open-keyword-providers-v9574]');
    if (!save && !openProviders) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const stage = event.target.closest('[data-keyword-research-stage-v9574]');
    const feedback = stage?.querySelector('[data-keyword-feedback-v9574]');
    if (openProviders) {
      openProviders.disabled = true;
      const response = await chrome.runtime.sendMessage({ type:'open-keyword-research-providers-v9574' });
      if (!response?.ok) { openProviders.disabled = false; if (feedback) feedback.textContent = response?.error || 'Could not open Research Providers.'; return; }
      if (feedback) feedback.textContent = 'Research Providers opened. Saving credentials does not run a paid query.';
      return;
    }
    const original = save.textContent; save.disabled = true; save.textContent = 'Saving…';
    try {
      const seed = {
        query: stage?.querySelector('[data-keyword-seed-query-v9574]')?.value || '',
        market: stage?.querySelector('[data-keyword-seed-market-v9574]')?.value || '',
        country: stage?.querySelector('[data-keyword-seed-country-v9574]')?.value || '',
        language: stage?.querySelector('[data-keyword-seed-language-v9574]')?.value || 'en',
        device: stage?.querySelector('[data-keyword-seed-device-v9574]')?.value || 'desktop'
      };
      const response = await chrome.runtime.sendMessage({ type:'save-keyword-research-workspace-v9574', leadId, seed });
      if (!response?.ok) throw new Error(response?.error || 'Keyword research details could not be saved.');
      if (feedback) feedback.textContent = response.message || 'Keyword research brief saved.';
      currentFingerprint = ''; await load(true);
    } catch (error) {
      save.disabled = false; save.textContent = original;
      if (feedback) feedback.textContent = `Could not save: ${error?.message || error}`;
    }
  }, true);
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.7.5 — compact individual readiness layers + all-section control
// The outer Dossier stage remains the durable workflow grouping. These inner
// disclosures only change presentation and do not alter evidence, scores, or
// Final AI Review eligibility.
// ═══════════════════════════════════════════════════════════════
(() => {
  const READY_TITLES_V9575 = /^(AI-answer readiness|Local-search readiness|Local search foundation)$/i;
  const CONTROL_ID_V9575 = 'toggleDossierSectionsBtn';

  function directSectionHeaderV9575(section) {
    return section.querySelector(':scope > .section-header');
  }
  function directSectionBodyV9575(section) {
    return section.querySelector(':scope > .section-body');
  }
  function collapseLabelV9575(section) {
    return String(directSectionHeaderV9575(section)?.querySelector('h2')?.textContent || '').trim();
  }
  function collapseDescriptionV9575(section) {
    return String(directSectionHeaderV9575(section)?.querySelector('p')?.textContent || '').trim();
  }
  function collapseScoreV9575(section) {
    return String(directSectionHeaderV9575(section)?.querySelector('.geo-dossier-score-v72')?.textContent || '').trim();
  }
  function makeReadinessDisclosureV9575(section) {
    if (!section || section.dataset.readinessDisclosureV9575 === 'true') return;
    const title = collapseLabelV9575(section);
    const header = directSectionHeaderV9575(section);
    const body = directSectionBodyV9575(section);
    if (!READY_TITLES_V9575.test(title) || !header || !body) return;

    const details = document.createElement('details');
    details.className = 'dossier-readiness-disclosure-v9575';
    details.dataset.readinessDisclosureV9575 = 'true';
    details.open = false;
    const summary = document.createElement('summary');
    const copy = document.createElement('span');
    copy.className = 'dossier-readiness-summary-copy-v9575';
    const heading = document.createElement('b'); heading.textContent = title;
    const description = document.createElement('small'); description.textContent = collapseDescriptionV9575(section);
    copy.append(heading, description);
    const score = document.createElement('span');
    score.className = 'dossier-readiness-summary-score-v9575';
    score.textContent = collapseScoreV9575(section) || 'Calculated checklist';
    summary.append(copy, score);

    header.remove();
    details.append(summary, body);
    section.classList.add('dossier-subsection-host-v9575');
    section.prepend(details);
    section.dataset.readinessDisclosureV9575 = 'true';
  }
  function installReadinessDisclosuresV9575() {
    const scope = app.querySelector('[data-unified-readiness-v9572="true"]') || app;
    [...scope.querySelectorAll('.section')].forEach(makeReadinessDisclosureV9575);
  }
  function collapsibleNodesV9575() {
    return [...app.querySelectorAll('details.dossier-stage-v81, details.dossier-readiness-disclosure-v9575')];
  }
  function syncAllControlV9575() {
    const button = document.getElementById(CONTROL_ID_V9575);
    if (!button) return;
    const nodes = collapsibleNodesV9575();
    const anyOpen = nodes.some((node) => node.open);
    button.textContent = anyOpen ? 'Collapse all sections' : 'Expand all sections';
    button.disabled = nodes.length === 0;
  }
  function toggleAllV9575() {
    const nodes = collapsibleNodesV9575();
    const shouldCollapse = nodes.some((node) => node.open);
    nodes.forEach((node) => { node.open = !shouldCollapse; });
    syncAllControlV9575();
  }

  const button = document.getElementById(CONTROL_ID_V9575);
  button?.addEventListener('click', toggleAllV9575);
  app.addEventListener('toggle', (event) => {
    if (event.target?.matches?.('details.dossier-stage-v81, details.dossier-readiness-disclosure-v9575')) syncAllControlV9575();
  }, true);

  const renderV9575Base = render;
  render = function renderDossierCollapsibleReadinessV9575(payload) {
    renderV9575Base(payload);
    installReadinessDisclosuresV9575();
    syncAllControlV9575();
  };
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.7.6 — keyword workspace visibility + provider boundary at core scan
// The workspace is a durable Dossier stage for every scan. This reconciler
// runs after all legacy render wrappers so a changed stage layout cannot hide
// the provider boundary or the Stage 3 workspace.
// ═══════════════════════════════════════════════════════════════
(() => {
  const PROVIDER_WARNING_V9576 = 'Accurate search volume, difficulty, CPC, current rankings, and SERP competitors require a completed external keyword research provider run. This scan does not estimate them.';
  const workspaceOpenKeyV9576 = () => `dossier-keyword-workspace-open-v9576:${leadId || 'unknown'}`;
  const stageByIdV9576 = (id) => app.querySelector(`details[data-dossier-stage-v81="${id}"]`);
  const stageTitleV9576 = (stage) => String(stage?.querySelector(':scope > summary .dossier-stage-copy-v81 b')?.textContent || '').trim();
  const escV9576 = (value) => esc(value ?? '');

  function fallbackKeywordWorkspaceV9576(item = {}) {
    const research = item?.keywordResearch || {};
    const seed = research?.seed || {};
    const context = research?.scanContext || {};
    const details = document.createElement('details');
    details.className = 'dossier-stage-v81 dossier-stage-v81--not-connected keyword-stage-v9574 keyword-stage-fallback-v9576';
    details.dataset.keywordResearchStageV9574 = 'true';
    details.dataset.keywordResearchFallbackV9576 = 'true';
    details.innerHTML = `<summary><span class="dossier-stage-number-v81">3</span><span class="dossier-stage-copy-v81"><b>Keyword research workspace</b><small>Every scan receives a research brief. Accurate keyword and live SERP data require an external provider or owner-authorized Search Console.</small></span><span class="dossier-stage-state-v81">○</span></summary><div class="dossier-stage-body-v81"><section class="section keyword-workspace-v9574" data-keyword-workspace-section-v9574="true"><div class="section-header"><div><p class="eyebrow keyword-eyebrow-v9574">AUTOMATICALLY ATTACHED TO EVERY SCAN</p><h2>Keyword research workspace</h2><p>Set the target query and market now. Provider metrics and SERP competitors remain unmeasured until a dated external run succeeds.</p></div><span class="geo-dossier-score-v72 keyword-status-v9574">External dataset required</span></div><div class="section-body"><div class="keyword-warning-v9574"><b>External keyword research is not connected.</b><span>${escV9576(PROVIDER_WARNING_V9576)}</span></div><div class="keyword-context-grid-v9574"><article><span>Linked scan</span><b>${escV9576(context.sourceType || item?.sourceType || 'scan')}</b><small>${escV9576(context.website || item?.website || 'No owned website captured')}</small></article><article><span>Scan context</span><b>${escV9576(context.category || item?.category || 'No category captured')}</b><small>Provider results: not run</small></article><article><span>Research status</span><b>External dataset required</b><small>No values are inferred from the scan.</small></article></div><form class="keyword-research-form-v9574" data-keyword-research-form-v9574="true"><div class="keyword-form-heading-v9574"><h3>Research brief</h3><p>Save the intended query before running future provider-backed research.</p></div><label>Target query<input type="text" data-keyword-seed-query-v9574 value="${escV9576(seed.query || '')}" maxlength="180" placeholder="e.g. wedding photographer Vilnius"></label><label>Market / city<input type="text" data-keyword-seed-market-v9574 value="${escV9576(seed.market || '')}" maxlength="120" placeholder="e.g. Vilnius, Lithuania"></label><label>Country<input type="text" data-keyword-seed-country-v9574 value="${escV9576(seed.country || '')}" maxlength="80" placeholder="e.g. Lithuania"></label><label>Language<select data-keyword-seed-language-v9574><option value="lt" ${seed.language === 'lt' ? 'selected' : ''}>Lithuanian</option><option value="en" ${seed.language !== 'lt' ? 'selected' : ''}>English</option></select></label><label>Device<select data-keyword-seed-device-v9574><option value="desktop" ${seed.device !== 'mobile' ? 'selected' : ''}>Desktop</option><option value="mobile" ${seed.device === 'mobile' ? 'selected' : ''}>Mobile</option></select></label><div class="keyword-workspace-actions-v9574"><button type="button" class="mini-btn" data-save-keyword-workspace-v9574>Save research brief</button><button type="button" class="mini-btn" data-open-keyword-providers-v9574>Open Research Providers</button><small data-keyword-feedback-v9574>No external query has run.</small></div></form><p class="keyword-boundary-v9574">No keyword volume, difficulty, ranking, competitor position, or traffic result is inferred from the scan.</p></div></section></div>`;
    return details;
  }

  function railItemV9576() {
    const item = document.createElement('span');
    item.className = 'dossier-stage-rail-item-v81 dossier-stage-rail-item-v81--not-connected';
    item.dataset.keywordResearchRailV9574 = 'true';
    item.innerHTML = '<b>3</b><i>○</i><small>Keyword research</small>';
    return item;
  }

  function restoreWorkspaceOpenV9576(stage) {
    const saved = sessionStorage.getItem(workspaceOpenKeyV9576());
    stage.open = saved === null ? true : saved === 'open';
  }

  function ensureKeywordStageV9576(payload = {}) {
    const scan = stageByIdV9576('1');
    if (!scan) return null;
    let stage = app.querySelector('[data-keyword-research-stage-v9574]');
    if (!stage) stage = fallbackKeywordWorkspaceV9576(payload?.item || {});
    if (scan.nextElementSibling !== stage) scan.insertAdjacentElement('afterend', stage);
    restoreWorkspaceOpenV9576(stage);
    return stage;
  }

  function ensureProviderWarningV9576(stage) {
    const scannerSection = stage?.querySelector('.dossier-stage-body-v81 > .section');
    const target = scannerSection?.querySelector(':scope > .section-body') || stage?.querySelector('.dossier-stage-body-v81');
    if (!target) return;
    target.querySelector('[data-keyword-provider-warning-v9576]')?.remove();
    const warning = document.createElement('aside');
    warning.className = 'keyword-provider-warning-v9576';
    warning.dataset.keywordProviderWarningV9576 = 'true';
    warning.innerHTML = `<div><b>Keyword and SERP research not connected</b><span>${escV9576(PROVIDER_WARNING_V9576)}</span></div><div class="keyword-provider-warning-actions-v9576"><button type="button" class="mini-btn" data-open-keyword-workspace-v9576>Open keyword workspace</button><button type="button" class="mini-btn" data-open-keyword-providers-v9576>Connect external providers</button></div><small data-keyword-provider-feedback-v9576>No provider query has run for this lead.</small>`;
    target.prepend(warning);
  }

  function reorderStagesAndRailV9576(keywordStage) {
    const rail = app.querySelector('[data-dossier-stage-rail-v81]');
    if (!rail || !keywordStage) return;
    const priority = stageByIdV9576('5');
    const scan = stageByIdV9576('1');
    const readiness = stageByIdV9576('2');
    const pack = stageByIdV9576('4');
    const provenance = stageByIdV9576('6');
    const final = stageByIdV9576('7');
    const stages = [priority, scan, keywordStage, readiness, pack, provenance, final].filter(Boolean);
    let cursor = rail;
    stages.forEach((stage, index) => {
      if (cursor.nextElementSibling !== stage) cursor.insertAdjacentElement('afterend', stage);
      cursor = stage;
      const number = stage.querySelector(':scope > summary .dossier-stage-number-v81');
      if (number) number.textContent = String(index + 1);
    });

    const container = rail.querySelector('.dossier-stage-rail-items-v81');
    if (!container) return;
    let keywordItem = container.querySelector('[data-keyword-research-rail-v9574]');
    if (!keywordItem) keywordItem = railItemV9576();
    const all = [...container.querySelectorAll('.dossier-stage-rail-item-v81')];
    const find = (pattern) => all.find((node) => pattern.test(String(node.querySelector('small')?.textContent || '')));
    const items = [
      find(/Lead priority/i),
      find(/Core scan/i),
      keywordItem,
      find(/AI & local readiness|AI-answer readiness/i),
      find(/Optional AI pack/i),
      find(/Internal workflow/i),
      find(/Final AI/i)
    ].filter(Boolean);
    items.forEach((item, index) => {
      container.appendChild(item);
      const number = item.querySelector('b');
      if (number) number.textContent = String(index + 1);
    });
  }

  function installV9576(payload = {}) {
    const scan = stageByIdV9576('1');
    const keywordStage = ensureKeywordStageV9576(payload);
    ensureProviderWarningV9576(scan);
    reorderStagesAndRailV9576(keywordStage);
  }

  app.addEventListener('toggle', (event) => {
    const stage = event.target;
    if (stage?.matches?.('[data-keyword-research-stage-v9574]')) {
      sessionStorage.setItem(workspaceOpenKeyV9576(), stage.open ? 'open' : 'closed');
    }
  }, true);

  app.addEventListener('click', async (event) => {
    const openWorkspace = event.target.closest('[data-open-keyword-workspace-v9576]');
    const openProviders = event.target.closest('[data-open-keyword-providers-v9576]');
    if (!openWorkspace && !openProviders) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (openWorkspace) {
      const stage = app.querySelector('[data-keyword-research-stage-v9574]');
      if (stage) {
        stage.open = true;
        sessionStorage.setItem(workspaceOpenKeyV9576(), 'open');
        stage.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    const feedback = app.querySelector('[data-keyword-provider-feedback-v9576]');
    openProviders.disabled = true;
    try {
      const response = await chrome.runtime.sendMessage({ type: 'open-keyword-research-providers-v9574' });
      if (!response?.ok) throw new Error(response?.error || 'Could not open Research Providers.');
      if (feedback) feedback.textContent = 'Research Providers opened. Saving credentials does not run a paid query.';
    } catch (error) {
      openProviders.disabled = false;
      if (feedback) feedback.textContent = `Could not open Research Providers: ${error?.message || error}`;
    }
  }, true);

  const renderV9576Base = render;
  render = function renderKeywordWorkspaceVisibilityV9576(payload) {
    renderV9576Base(payload);
    installV9576(payload);
  };
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.7.7 — stable accordion viewport
// Native <details> expansion may trigger browser scroll anchoring in a long
// Dossier. Preserve the summary's viewport position for pointer and keyboard
// disclosure changes so an operator stays where the section was opened.
// ═══════════════════════════════════════════════════════════════
(function installStableDossierAccordionViewportV9577() {
  const anchors = new WeakMap();
  const summaryFor = (target) => target?.closest?.('summary') || null;
  const detailsFor = (summary) => summary?.parentElement instanceof HTMLDetailsElement ? summary.parentElement : null;
  const belongsToDossier = (details) => Boolean(details && app?.contains(details));

  function remember(summary) {
    const details = detailsFor(summary);
    if (!belongsToDossier(details)) return;
    const rect = summary.getBoundingClientRect();
    anchors.set(details, { summary, top: rect.top, left: rect.left });
  }

  function restore(details) {
    const anchor = anchors.get(details);
    if (!anchor) return;
    anchors.delete(details);
    // Wait for native disclosure layout and browser anchoring to settle, then
    // compensate only for the measured movement of the same summary.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!document.contains(anchor.summary)) return;
      const nextTop = anchor.summary.getBoundingClientRect().top;
      const deltaY = nextTop - anchor.top;
      if (Math.abs(deltaY) > 0.5) window.scrollBy({ top: deltaY, left: 0, behavior: 'auto' });
    }));
  }

  app.addEventListener('pointerdown', (event) => remember(summaryFor(event.target)), true);
  app.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    remember(summaryFor(event.target));
  }, true);
  app.addEventListener('toggle', (event) => {
    if (event.target instanceof HTMLDetailsElement) restore(event.target);
  }, true);
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.8.1 — one external research stage + live Lead Priority action
// This presentation layer keeps external research separate from scan evidence.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const EXTERNAL_TITLE_V9581 = 'Backlinks & referring domains · SERP & competitors · Keyword research · Local-market research (External)';
  const escV9581 = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
  const MODULES_V9581 = Object.freeze([
    { id:'backlinks', title:'Backlinks & referring domains', providers:'DataForSEO · Ahrefs · Semrush · Moz', fallback:'External link-index provider required.' },
    { id:'serp', title:'SERP & competitors', providers:'DataForSEO · Semrush · Ahrefs · SerpAPI · ValueSERP', fallback:'External SERP provider required.' },
    { id:'keywords', title:'Keyword research', providers:'DataForSEO · Semrush · Ahrefs · Google Search Console (owned site)', fallback:'External keyword provider or owner-authorized Search Console required.' },
    { id:'localMarket', title:'Local-market research', providers:'DataForSEO', fallback:'External local-market provider required.' }
  ]);
  const workspaceV9581 = () => currentPayload?.item?.keywordResearch || {};
  function connectedNamesV9581(module) {
    const check = workspaceV9581()?.connectionCheck || {};
    const names = check?.activeModules?.[module.id] || [];
    return Array.isArray(names) ? names.filter(Boolean) : [];
  }
  function datasetCardV9581(module) {
    const names = connectedNamesV9581(module);
    const check = workspaceV9581()?.connectionCheck || {};
    const checked = check?.checkedAt ? `Checked ${fmt(check.checkedAt)}` : 'Connection status not refreshed yet.';
    const state = names.length ? `Protected connection saved: ${names.join(' · ')}` : module.fallback;
    return `<article class="external-research-card-v9581"><b>${escV9581(module.title)}</b><small>${escV9581(state)}</small><em>${escV9581(names.length ? checked : module.providers)}</em></article>`;
  }
  function renderExternalResearchV9581() {
    const stage = app.querySelector('[data-keyword-research-stage-v9574]');
    if (!stage) return;
    stage.dataset.externalResearchStageV9581 = 'true';
    const summaryTitle = stage.querySelector(':scope > summary .dossier-stage-copy-v81 b');
    const summaryText = stage.querySelector(':scope > summary .dossier-stage-copy-v81 small');
    if (summaryTitle) summaryTitle.textContent = EXTERNAL_TITLE_V9581;
    if (summaryText) summaryText.textContent = 'Always available for every scan. Provider connections can be refreshed here; measurements remain unmeasured until a dated external research run succeeds.';
    const rail = app.querySelector('[data-keyword-research-rail-v9574] small');
    if (rail) rail.textContent = 'External research';
    const section = stage.querySelector('[data-keyword-workspace-section-v9574]');
    if (!section) return;
    const heading = section.querySelector('h2');
    const description = section.querySelector('.section-header > div > p:not(.eyebrow)');
    if (heading) heading.textContent = EXTERNAL_TITLE_V9581;
    if (description) description.textContent = 'One external-research brief for this lead. Saved provider connections may be checked here, but no backlink, SERP, keyword, local-market, or ranking result is created until a dated source-backed run succeeds.';
    const grid = section.querySelector('.keyword-dataset-grid-v9574');
    if (grid) grid.innerHTML = MODULES_V9581.map(datasetCardV9581).join('');
    const actions = section.querySelector('.keyword-workspace-actions-v9574');
    if (actions && !actions.querySelector('[data-refresh-external-research-v9581]')) {
      const refresh = document.createElement('button');
      refresh.type = 'button'; refresh.className = 'mini-btn';
      refresh.dataset.refreshExternalResearchV9581 = 'true'; refresh.textContent = 'Refresh external connection status';
      const providers = actions.querySelector('[data-open-keyword-providers-v9574]');
      if (providers) actions.insertBefore(refresh, providers); else actions.appendChild(refresh);
    }
    const feedback = section.querySelector('[data-keyword-feedback-v9574]');
    const check = workspaceV9581()?.connectionCheck || null;
    if (feedback && check?.detail) feedback.textContent = `${check.detail} ${check.paidQueryRun ? '' : 'No paid provider request was made.'}`.trim();
  }
  function priorityRecalculationTextV9582(score = {}) {
    const run = score?.recalculation || score?.lastRecalculation || null;
    if (!run?.at) return 'Priority has not been recalculated manually yet. It uses the saved internal evidence model and does not create external keyword, backlink, SERP, local-market, or ranking data.';
    const changed = Number(run.changed || 0);
    const unchanged = Number(run.unchanged || 0);
    const scope = Number(run.total || 1) > 1 ? `Across ${run.total} current leads` : 'For this lead';
    return `✓ ${scope}: recalculated ${fmt(run.at)} · ${changed} score ${changed === 1 ? 'changed' : 'changes'} · ${unchanged} unchanged. Internal scan evidence only; no external research data was created.`;
  }
  function renderPriorityActionV9581() {
    const section = app.querySelector('.priority-section-v63');
    if (!section) return;
    const header = section.querySelector('.section-header');
    if (!header) return;
    if (!section.querySelector('[data-recalculate-lead-priority-v9581]')) {
      const action = document.createElement('button');
      action.type = 'button'; action.className = 'mini-btn'; action.dataset.recalculateLeadPriorityV9581 = 'true'; action.textContent = 'Recalculate this lead';
      header.appendChild(action);
    }
    let feedback = section.querySelector('[data-priority-recalculation-feedback-v9582]');
    if (!feedback) {
      feedback = document.createElement('p');
      feedback.className = 'metric-truth-note-v9558';
      feedback.dataset.priorityRecalculationFeedbackV9582 = 'true';
      const body = section.querySelector('.section-body') || section;
      body.prepend(feedback);
    }
    feedback.textContent = priorityRecalculationTextV9582(currentPayload?.item?.opportunityScore || {});
  }
  function installV9581() { renderExternalResearchV9581(); renderPriorityActionV9581(); }
  const renderV9581Base = render;
  render = function renderDossierExternalResearchAndPriorityV9581(payload) {
    renderV9581Base(payload);
    installV9581();
  };
  app.addEventListener('click', async (event) => {
    const refresh = event.target.closest('[data-refresh-external-research-v9581]');
    const recalculate = event.target.closest('[data-recalculate-lead-priority-v9581]');
    if (!refresh && !recalculate) return;
    event.preventDefault();
    // A Dossier action must never accidentally toggle/collapse the surrounding
    // disclosure. Re-rendering preserves the operator's reading position too.
    event.stopImmediatePropagation();
    const button = refresh || recalculate;
    const original = button.textContent;
    const priorityStage = recalculate ? button.closest('details[data-dossier-stage-v81]') : null;
    const priorityStageId = priorityStage?.dataset?.dossierStageV81 || '';
    const priorityHeaderTop = priorityStage?.querySelector(':scope > summary')?.getBoundingClientRect?.().top;
    button.disabled = true;
    try {
      let response;
      if (refresh) {
        button.textContent = 'Refreshing…';
        response = await chrome.runtime.sendMessage({ type:'refresh-external-research-workspace-v9581', leadId });
        if (!response?.ok) throw new Error(response?.error || 'External connection status could not be refreshed.');
      } else {
        button.textContent = 'Recalculating…';
        response = await chrome.runtime.sendMessage({ type:'rescore-current-lead-v9581', leadId });
        if (!response?.ok) throw new Error(response?.error || 'Lead priority could not be recalculated.');
      }
      currentFingerprint = '';
      await load(true);
      if (recalculate) {
        const restoredStage = priorityStageId ? app.querySelector(`details[data-dossier-stage-v81="${priorityStageId}"]`) : null;
        if (restoredStage) {
          restoredStage.open = true;
          restoredStage.dataset.priorityRecalculationOpenV9586 = 'true';
          requestAnimationFrame(() => {
            const restoredTop = restoredStage.querySelector(':scope > summary')?.getBoundingClientRect?.().top;
            if (Number.isFinite(priorityHeaderTop) && Number.isFinite(restoredTop)) window.scrollBy(0, restoredTop - priorityHeaderTop);
          });
        }
        const feedback = app.querySelector('[data-priority-recalculation-feedback-v9582]');
        if (feedback && response?.message) {
          feedback.setAttribute('role', 'status');
          feedback.setAttribute('aria-live', 'polite');
          feedback.textContent = `✓ ${response.message}`;
        }
        app.querySelector('[data-priority-recalculation-toast-v9586]')?.remove();
        const toast = document.createElement('div');
        toast.dataset.priorityRecalculationToastV9586 = 'true';
        toast.className = 'priority-recalculation-toast-v9586';
        toast.setAttribute('role', 'status'); toast.setAttribute('aria-live', 'polite');
        toast.textContent = `Lead priority recalculated. ${response?.message || 'Saved internal evidence was reviewed.'}`;
        app.appendChild(toast);
        window.setTimeout(() => toast.remove(), 8500);
      }
    } catch (error) {
      button.disabled = false;
      button.textContent = original;
      const feedback = recalculate ? app.querySelector('[data-priority-recalculation-feedback-v9582]') : app.querySelector('[data-keyword-feedback-v9574]');
      if (feedback) {
        feedback.setAttribute('role', 'alert');
        feedback.textContent = `❌ ${error?.message || error}`;
      } else alert(error?.message || 'The requested action could not be completed.');
    }
  }, true);
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.8.3 — visual technical truth layer + durable final review collapse
// Adds a compact top-of-dossier signal cockpit without changing evidence,
// scores, provider state, or client-review eligibility. Red/yellow/green
// represent fix urgency from captured checks only; they are not rank signals.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const VISUAL_STATUS_TITLE_V9583 = 'Technical signals captured';
  const escV9583 = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[ch]));
  const compact = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
  const itemV9583 = () => currentPayload?.item || {};
  const rawV9583 = () => itemV9583()?.seoAudit?.raw || {};
  const pageV9583 = () => itemV9583()?.pageSpeed || {};
  const yes = (title, detail) => ({ level:'good', title, detail });
  const should = (title, detail) => ({ level:'should', title, detail });
  const must = (title, detail) => ({ level:'must', title, detail });

  function technicalSignalsV9583(item = {}) {
    const raw = item?.seoAudit?.raw || {};
    const page = item?.pageSpeed || {};
    const meta = compact(raw.metaDescription || '');
    const wordCount = Number(raw.wordCount || 0);
    const mobileScore = Number(page.mobileScore);
    return [
      raw.title ? yes('Title tag', compact(raw.title)) : must('Title tag', 'Missing'),
      !meta ? must('Meta description', 'Missing') : (meta.length < 120 || meta.length > 160 ? should('Meta description', `${meta.length} characters — review length`) : yes('Meta description', `${meta.length} characters`)),
      raw.h1 ? yes('H1', compact(raw.h1)) : must('H1', 'Missing'),
      raw.hasLocalBusinessSchema ? yes('LocalBusiness schema', 'Detected') : must('LocalBusiness schema', 'Not detected'),
      raw.mobileViewport ? yes('Mobile viewport', 'Present') : must('Mobile viewport', 'Missing'),
      raw.canonical ? yes('Canonical URL', 'Present') : must('Canonical URL', 'Missing'),
      raw.hasAnalytics ? yes('Analytics / GTM', 'Detected') : should('Analytics / GTM', 'Not detected — confirm tracking'),
      raw.phoneOnPage ? (raw.phoneClickable ? yes('Phone on page', 'Clickable') : should('Phone on page', 'Found — confirm click-to-call')) : should('Phone on page', 'Not observed — verify service model'),
      raw.addressOnPage ? yes('Address on page', 'Observed') : should('Address on page', 'Not observed — verify service-area or address policy'),
      raw.ogImage ? yes('Open Graph image', 'Set') : should('Open Graph image', 'Missing'),
      !wordCount ? should('Word count', 'Not captured') : wordCount < 150 ? must('Word count', `${wordCount} words — thin page signal`) : wordCount < 300 ? should('Word count', `${wordCount} words — review page depth`) : yes('Word count', `${wordCount} words`),
      Number.isFinite(mobileScore) ? (mobileScore < 50 ? must('Mobile PageSpeed', `${mobileScore}/100`) : mobileScore < 80 ? should('Mobile PageSpeed', `${mobileScore}/100`) : yes('Mobile PageSpeed', `${mobileScore}/100`)) : should('Mobile PageSpeed', 'Not measured')
    ];
  }

  function statusMarkupV9583(signal) {
    const label = signal.level === 'must' ? 'Must fix' : signal.level === 'should' ? 'Should fix' : 'Already good';
    return `<article class="technical-signal-item-v9583 technical-signal-item-v9583--${signal.level}" data-technical-signal-level-v9583="${signal.level}"><span class="technical-signal-dot-v9583" aria-hidden="true"></span><div><b>${escV9583(signal.title)}</b><small>${escV9583(signal.detail)}</small></div><em>${label}</em></article>`;
  }

  function topPanelV9583(payload = {}) {
    const item = payload?.item || itemV9583();
    const signals = technicalSignalsV9583(item);
    const counts = signals.reduce((out, signal) => { out[signal.level] += 1; return out; }, { must:0, should:0, good:0 });
    const panel = document.createElement('section');
    panel.className = 'technical-signals-overview-v9583';
    panel.dataset.technicalSignalsOverviewV9583 = 'true';
    panel.innerHTML = `<header class="technical-signals-overview-head-v9583"><div><p class="eyebrow">CAPTURED TECHNICAL SIGNALS</p><h2>${VISUAL_STATUS_TITLE_V9583}</h2><p>Red = must fix from captured evidence · yellow = should review · green = already good. This is an audit status view, not a ranking prediction.</p></div><div class="technical-signal-counts-v9583" aria-label="Technical signal summary"><span class="technical-count-v9583 technical-count-v9583--must"><i></i>${counts.must} must fix</span><span class="technical-count-v9583 technical-count-v9583--should"><i></i>${counts.should} should fix</span><span class="technical-count-v9583 technical-count-v9583--good"><i></i>${counts.good} already good</span></div></header><div class="technical-signal-grid-v9583">${signals.map(statusMarkupV9583).join('')}</div><p class="technical-signals-boundary-v9583">Only observed or captured scan checks are shown. Missing external research, rankings, backlinks, SERP, and keyword data remain unmeasured until a dated provider run succeeds.</p>`;
    return panel;
  }

  function installTopPanelV9583(payload = {}) {
    app.querySelector('[data-technical-signals-overview-v9583]')?.remove();
    const rail = app.querySelector('[data-dossier-stage-rail-v81]');
    const metrics = app.querySelector('.metric-grid');
    const panel = topPanelV9583(payload);
    if (rail) app.insertBefore(panel, rail);
    else if (metrics) metrics.insertAdjacentElement('afterend', panel);
    else app.prepend(panel);
  }

  function decorateScannerSignalsV9583() {
    const scanner = app.querySelector('[data-dossier-stage-v81="1"]');
    if (!scanner) return;
    const signals = technicalSignalsV9583(itemV9583());
    const lookup = new Map(signals.map((signal) => [signal.title.toLowerCase().replace(/business/g, '').trim(), signal.level]));
    scanner.querySelectorAll('.signal-grid .signal').forEach((node) => {
      const label = compact(node.querySelector('span')?.textContent || '').toLowerCase();
      const normalized = label.replace(/business/g, '').trim();
      const level = lookup.get(normalized) || (/(missing|not detected|not found)/i.test(node.textContent || '') ? 'should' : 'good');
      node.dataset.technicalSignalLevelV9583 = level;
      node.classList.remove('technical-signal--must-v9583', 'technical-signal--should-v9583', 'technical-signal--good-v9583');
      node.classList.add(`technical-signal--${level}-v9583`);
    });
  }

  function ensureExternalRunBoundaryV9583() {
    const section = app.querySelector('[data-keyword-workspace-section-v9574]');
    if (!section) return;
    section.querySelector('[data-external-run-boundary-v9583]')?.remove();
    const connection = itemV9583()?.keywordResearch?.connectionCheck || {};
    const enabled = Object.values(connection?.activeModules || {}).flat().filter(Boolean).length;
    const note = document.createElement('aside');
    note.className = 'external-run-boundary-v9583';
    note.dataset.externalRunBoundaryV9583 = 'true';
    note.innerHTML = `<b>External scan controls</b><span>${enabled ? 'Protected provider connections are saved for one or more research modules. This build can refresh the connection state, but it does not dispatch a paid provider request until a server-owned research adapter is activated.' : 'Connect and refresh a protected provider first. After a server-owned research adapter is activated, this workspace is where dated Backlinks, SERP, Keyword, and Local-market runs will be requested.'}</span><small>Connection saved ≠ data measured. A successful dated provider response is required before a result appears in this Dossier.</small>`;
    const form = section.querySelector('.keyword-research-form-v9574');
    if (form) form.insertAdjacentElement('afterend', note); else section.querySelector('.section-body')?.appendChild(note);
  }

  function enforceWorkflowOrderV9583() {
    const rail = app.querySelector('[data-dossier-stage-rail-v81]');
    const stage = (id) => app.querySelector(`[data-dossier-stage-v81="${id}"]`);
    const priority = stage('5');
    const scan = stage('1');
    const external = app.querySelector('[data-keyword-research-stage-v9574]');
    const readiness = stage('2') || stage('3');
    const pack = stage('4');
    const provenance = stage('6');
    const final = stage('7');
    if (rail) {
      let cursor = rail;
      [priority, scan, external, readiness, pack, provenance, final].filter(Boolean).forEach((node, index) => {
        if (cursor.nextElementSibling !== node) cursor.insertAdjacentElement('afterend', node);
        cursor = node;
        node.querySelector(':scope > summary .dossier-stage-number-v81')?.replaceChildren(document.createTextNode(String(index + 1)));
      });
      const items = [...rail.querySelectorAll('.dossier-stage-rail-item-v81')];
      const find = (pattern) => items.find((node) => pattern.test(compact(node.querySelector('small')?.textContent || '')));
      const priorityItem = find(/Lead priority/i);
      const scanItem = find(/Core scan/i);
      const externalItem = rail.querySelector('[data-keyword-research-rail-v9574]');
      const readinessItem = find(/AI.*local readiness|Readiness.*AI/i);
      const packItem = find(/Optional AI pack/i);
      const provenanceItem = find(/Internal workflow/i);
      const finalItem = find(/Final AI/i);
      const holder = rail.querySelector('.dossier-stage-rail-items-v81');
      [priorityItem, scanItem, externalItem, readinessItem, packItem, provenanceItem, finalItem].filter(Boolean).forEach((node, index) => {
        holder?.appendChild(node);
        node.querySelector('b')?.replaceChildren(document.createTextNode(String(index + 1)));
      });
    }
    // One Dossier always represents one lead. Keep its individual Final AI
    // client-review block present but closed at first render.
    if (final) {
      final.open = false;
      final.dataset.finalClientReviewCollapsedV9583 = 'true';
      const copy = final.querySelector(':scope > summary .dossier-stage-copy-v81 small');
      if (copy) copy.textContent = 'Collapsed by default for this lead. Expand to connect AI, check status, or read the completed client-facing review.';
    }
  }

  function installV9583(payload = {}) {
    installTopPanelV9583(payload);
    decorateScannerSignalsV9583();
    ensureExternalRunBoundaryV9583();
    enforceWorkflowOrderV9583();
  }

  const renderV9583Base = render;
  render = function renderDossierVisualStatusV9583(payload) {
    renderV9583Base(payload);
    installV9583(payload);
  };
})();

// ═══════════════════════════════════════════════════════════════
// v9.5.8.4 — immutable research-dataset visibility + release heartbeat
// This is a read-only surface. It cannot create provider metrics or spend API
// credits. Future server-owned adapters append dated records to the foundation.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const FOUNDATION_PANEL_ATTR_V9584 = 'data-research-dataset-foundation-v9584';
  let latestFoundationRequestV9584 = 0;
  const escV9584 = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;' }[char]));
  const humanModuleV9584 = (id) => ({ backlinks:'Backlinks', serp:'SERP', keywords:'Keywords', localMarket:'Local market' }[id] || id);

  function foundationPanelV9584(summary = null) {
    const panel = document.createElement('aside');
    panel.className = 'research-dataset-foundation-v9584';
    panel.setAttribute('data-research-dataset-foundation-v9584', 'true');
    if (!summary) {
      panel.innerHTML = '<b>Immutable research dataset foundation</b><span>Checking dated research records for this lead…</span>';
      return panel;
    }
    const measured = Number(summary.totalRecords || 0);
    const modules = Object.entries(summary.modules || {}).map(([key, state]) => `<li class="research-dataset-module-v9584 research-dataset-module-v9584--${escV9584(state)}"><i aria-hidden="true"></i><span>${escV9584(humanModuleV9584(key))}</span><em>${state === 'measured' ? 'Dated result available' : 'Unmeasured'}</em></li>`).join('');
    const latest = summary.latestCompletedAt ? new Date(summary.latestCompletedAt).toLocaleString() : 'No completed provider run';
    panel.innerHTML = `<header><div><b>Immutable research dataset foundation</b><span>${measured ? `${measured} source-aware record${measured === 1 ? '' : 's'} retained for this lead.` : 'No dated external research record is stored for this lead yet.'}</span></div><small>${escV9584(summary.status || 'no-dated-results')}</small></header><ul>${modules}</ul><p><b>Latest completed run:</b> ${escV9584(latest)}</p><p class="research-dataset-boundary-v9584">${escV9584(summary.boundary || 'Provider connections and scan observations are not a measurement.')}</p>`;
    return panel;
  }

  function placeFoundationPanelV9584(summary = null) {
    const section = app.querySelector('[data-keyword-workspace-section-v9574]');
    if (!section) return;
    section.querySelector(`[${FOUNDATION_PANEL_ATTR_V9584}]`)?.remove();
    const note = foundationPanelV9584(summary);
    const boundary = section.querySelector('[data-external-run-boundary-v9583]');
    if (boundary) boundary.insertAdjacentElement('afterend', note);
    else section.querySelector('.section-body')?.appendChild(note);
  }

  async function refreshFoundationPanelV9584() {
    const activeLeadId = String(leadId || currentPayload?.leadId || currentPayload?.item?._mapsKey || currentPayload?.item?.mapsUrl || '').trim();
    if (!activeLeadId) return;
    const request = ++latestFoundationRequestV9584;
    try {
      const response = await chrome.runtime.sendMessage({ type:'get-research-dataset-foundation-summary-v9584', leadId:activeLeadId });
      if (request !== latestFoundationRequestV9584 || !response?.ok) return;
      placeFoundationPanelV9584(response.summary || null);
    } catch (_) {
      if (request !== latestFoundationRequestV9584) return;
      placeFoundationPanelV9584({
        status:'foundation-unavailable', totalRecords:0, modules:{ backlinks:'unmeasured', serp:'unmeasured', keywords:'unmeasured', localMarket:'unmeasured' },
        boundary:'Research dataset foundation could not be read. Reload the extension before relying on external research status.'
      });
    }
  }

  const renderV9584Base = render;
  render = function renderDossierResearchDatasetFoundationV9584(payload) {
    renderV9584Base(payload);
    placeFoundationPanelV9584(null);
    refreshFoundationPanelV9584();
  };

  chrome.runtime.sendMessage({ type:'record-release-safety-heartbeat-v9584', surface:'dossier', href:location.pathname }).catch(() => {});
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.8.6 — priority continuity + rich-result reference + AI-ready change brief
//
// Final AI Client Review stays client-facing. The implementation brief is an
// internal, source-bound hand-off for a future AI/web implementation tool. It
// never writes to the website and it never claims to have inspected a live DOM
// or CMS unless that evidence was explicitly captured.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const ESC_V9586 = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const STATUS_LABELS_V9586 = Object.freeze({
    'not-run':'Not run', opened:'Opened externally', 'valid-items':'Valid rich-result items', 'issues-found':'Issues found', 'no-eligible-items':'No eligible rich-result items', 'unable-to-test':'Unable to test'
  });
  const briefStatusV9586 = (brief = {}) => String(brief?.status || 'not-generated');
  const briefLabelV9586 = (brief = {}) => ({
    'not-generated':'Not generated', queued:'Queued', running:'Generating', complete:'Complete', error:'Needs attention', cancelled:'Cancelled', blocked:'Final AI review required', 'not-configured':'AI connection required'
  }[briefStatusV9586(brief)] || briefStatusV9586(brief));
  const itemV9586 = () => currentPayload?.item || {};
  function leadWebsiteV9586(item = {}) {
    const candidate = String(item?.mapsWebsite || item?.seoAudit?.url || item?.suggestedWebsite || '').trim();
    try {
      const url = new URL(candidate);
      return /^https?:$/i.test(url.protocol) ? url.toString() : '';
    } catch (_) { return ''; }
  }
  function preserveFinalStageV9586(beforeTop = null) {
    const final = app.querySelector('[data-dossier-stage-v81="7"]');
    if (!final) return;
    final.open = true;
    requestAnimationFrame(() => {
      const top = final.querySelector(':scope > summary')?.getBoundingClientRect?.().top;
      if (Number.isFinite(beforeTop) && Number.isFinite(top)) window.scrollBy(0, top - beforeTop);
    });
  }
  function finalStageTopV9586() {
    return app.querySelector('[data-dossier-stage-v81="7"] > summary')?.getBoundingClientRect?.().top;
  }
  function richResultsPanelV9586(item = {}) {
    const existing = item?.internalResearch?.richResultsTest || {};
    const website = leadWebsiteV9586(item);
    const status = String(existing?.status || 'not-run');
    const section = document.createElement('section');
    section.className = 'final-review-internal-research-v9586';
    section.dataset.richResultsInternalResearchV9586 = 'true';
    section.innerHTML = `
      <div class="final-review-internal-research-head-v9586">
        <div><p class="eyebrow">MANUAL EXTERNAL VERIFICATION</p><h3>Google Rich Results Test</h3><p>Open the exact captured website in Google’s external testing tool. The result remains unmeasured until an operator records it here.</p></div>
        <span class="rich-results-status-v9586 rich-results-status-v9586--${ESC_V9586(status)}">${ESC_V9586(STATUS_LABELS_V9586[status] || status)}</span>
      </div>
      <div class="final-review-internal-research-actions-v9586">
        <button type="button" class="mini-btn" data-open-rich-results-test-v9586="true" ${website ? '' : 'disabled'}>Open Google Rich Results Test ↗</button>
        <small>${website ? `Captured URL: ${ESC_V9586(website)}` : 'No verified website URL was captured for this lead.'}</small>
      </div>
      <div class="rich-results-record-v9586">
        <label>Manual outcome
          <select data-rich-results-status-select-v9586>
            ${Object.entries(STATUS_LABELS_V9586).map(([value, label]) => `<option value="${ESC_V9586(value)}" ${value === status ? 'selected' : ''}>${ESC_V9586(label)}</option>`).join('')}
          </select>
        </label>
        <label>Operator notes (optional)
          <textarea data-rich-results-notes-v9586 maxlength="1500" placeholder="Record only what the external test displayed; do not infer ranking or traffic.">${ESC_V9586(existing?.notes || '')}</textarea>
        </label>
        <button type="button" class="mini-btn" data-save-rich-results-test-v9586="true">Save internal result</button>
      </div>
      <p class="metric-truth-note-v9558" data-rich-results-feedback-v9586>${ESC_V9586(existing?.detail || 'This is a manual external check. Opening Google’s tool does not create a measurement or client claim in Product Full.')}</p>`;
    return section;
  }
  function implementationMarkupV9586(brief = {}) {
    if (briefStatusV9586(brief) !== 'complete' || !brief?.content) return '';
    const content = brief.content || {};
    const changes = Array.isArray(content?.changes) ? content.changes : [];
    const card = (change = {}) => `<article class="ai-implementation-change-v9586"><header><span>${ESC_V9586(change.priority || 'Medium')}</span><b>${ESC_V9586(change.title || 'Implementation change')}</b></header><p><strong>Target:</strong> ${ESC_V9586(change.targetUrl || 'Inspect live site first')}</p><p><strong>Scope:</strong> ${ESC_V9586(change.scope || 'Inspect before editing')}</p><p><strong>Current evidence:</strong> ${ESC_V9586(change.currentEvidence || 'No additional evidence retained')}</p><p><strong>Change:</strong> ${ESC_V9586(change.instruction || '')}</p><p><strong>Acceptance:</strong> ${ESC_V9586(change.acceptanceCriteria || '')}</p><p><strong>Validate:</strong> ${ESC_V9586(change.validation || '')}</p><small>${change.requiresLiveInspection ? 'Live inspection required before change.' : 'No live DOM claim was made.'} · ${ESC_V9586(change.automationSafety || 'inspect-first')}</small></article>`;
    return `<div class="ai-implementation-content-v9586"><h4>${ESC_V9586(content.headline || 'AI-ready implementation brief')}</h4><p>${ESC_V9586(content.summary || '')}</p><div class="ai-implementation-grid-v9586">${changes.map(card).join('') || '<p class="empty">No implementation changes were returned.</p>'}</div><p class="ai-implementation-boundary-v9586">${ESC_V9586(content.evidenceBoundary || 'Review the live site and code before applying any change. Product Full does not deploy website changes.')}</p><div class="final-review-internal-research-actions-v9586"><button type="button" class="mini-btn" data-copy-ai-implementation-brief-v9586="true">Copy AI implementation brief</button><small>Downstream AI or developer tools must inspect the live site, confirm ownership, and validate every change before publishing.</small></div></div>`;
  }
  function implementationPanelV9586(item = {}) {
    const final = item?.clientVisibilityReview?.aiFinalReview || {};
    const brief = item?.clientVisibilityReview?.aiImplementationBrief || {};
    const finalComplete = String(final?.status || '') === 'complete';
    const status = briefStatusV9586(brief);
    const section = document.createElement('section');
    section.className = 'final-review-implementation-v9586';
    section.dataset.aiImplementationBriefV9586 = 'true';
    const buttonLabel = status === 'complete' ? 'Regenerate AI-ready implementation brief' : status === 'error' || status === 'cancelled' ? 'Retry AI-ready implementation brief' : status === 'queued' || status === 'running' ? 'Refresh implementation brief status' : 'Generate AI-ready implementation brief';
    const hint = finalComplete
      ? 'Generates a structured, reviewable change specification from the locked Final AI Client Review and captured audit evidence. It does not inspect or modify the live website.'
      : 'Complete this lead’s Final AI Client Review first. The implementation brief deliberately cannot run from an incomplete or unlocked client review.';
    section.innerHTML = `<div class="final-review-internal-research-head-v9586"><div><p class="eyebrow">INTERNAL HAND-OFF</p><h3>AI-ready implementation brief</h3><p>${ESC_V9586(hint)}</p></div><span class="implementation-status-v9586 implementation-status-v9586--${ESC_V9586(status)}">${ESC_V9586(briefLabelV9586(brief))}</span></div><div class="final-review-internal-research-actions-v9586"><button type="button" class="mini-btn" data-generate-ai-implementation-brief-v9586="true" ${finalComplete ? '' : 'disabled'}>${ESC_V9586(buttonLabel)}</button><small>${finalComplete ? 'Generation is explicit and uses the saved AI connection. No website change is made.' : 'Final AI Client Review required.'}</small></div><p class="metric-truth-note-v9558" data-ai-implementation-feedback-v9586>${ESC_V9586(brief?.error || brief?.detail || 'No AI-ready implementation brief has been generated for this lead.')}</p>${implementationMarkupV9586(brief)}`;
    return section;
  }
  function installFinalReviewEnhancementsV9586(payload = {}) {
    app.querySelectorAll('[data-rich-results-internal-research-v9586], [data-ai-implementation-brief-v9586]').forEach((node) => node.remove());
    const finalStage = app.querySelector('[data-dossier-stage-v81="7"]');
    const body = finalStage?.querySelector('.dossier-stage-body-v81');
    if (!body) return;
    const item = payload?.item || itemV9586();
    body.append(richResultsPanelV9586(item), implementationPanelV9586(item));
  }
  const renderV9586Base = render;
  render = function renderDossierFinalReviewResearchAndImplementationV9586(payload) {
    renderV9586Base(payload);
    installFinalReviewEnhancementsV9586(payload);
  };
  app.addEventListener('click', async (event) => {
    const richOpen = event.target.closest('[data-open-rich-results-test-v9586]');
    const richSave = event.target.closest('[data-save-rich-results-test-v9586]');
    const generate = event.target.closest('[data-generate-ai-implementation-brief-v9586]');
    const copy = event.target.closest('[data-copy-ai-implementation-brief-v9586]');
    if (!richOpen && !richSave && !generate && !copy) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (copy) {
      const brief = itemV9586()?.clientVisibilityReview?.aiImplementationBrief?.content || {};
      try {
        await navigator.clipboard.writeText(JSON.stringify(brief, null, 2));
        copy.textContent = 'Copied'; window.setTimeout(() => { copy.textContent = 'Copy AI implementation brief'; }, 1800);
      } catch (_) {
        copy.textContent = 'Copy failed'; window.setTimeout(() => { copy.textContent = 'Copy AI implementation brief'; }, 1800);
      }
      return;
    }
    const button = richOpen || richSave || generate;
    const original = button.textContent;
    const beforeTop = finalStageTopV9586();
    button.disabled = true;
    try {
      let response;
      if (richOpen) {
        button.textContent = 'Opening…';
        response = await chrome.runtime.sendMessage({ type:'open-rich-results-test-v9586', leadId });
      } else if (richSave) {
        button.textContent = 'Saving…';
        const host = richSave.closest('[data-rich-results-internal-research-v9586]');
        response = await chrome.runtime.sendMessage({
          type:'save-rich-results-test-v9586', leadId,
          status: host?.querySelector('[data-rich-results-status-select-v9586]')?.value || 'not-run',
          notes: host?.querySelector('[data-rich-results-notes-v9586]')?.value || ''
        });
      } else {
        button.textContent = 'Queueing…';
        response = await chrome.runtime.sendMessage({ type:'generate-ai-implementation-brief-v9586', leadId });
      }
      if (!response?.ok) throw new Error(response?.error || 'The requested final-review action could not be completed.');
      currentFingerprint = '';
      await load(true);
      preserveFinalStageV9586(beforeTop);
      const feedback = app.querySelector(richOpen || richSave ? '[data-rich-results-feedback-v9586]' : '[data-ai-implementation-feedback-v9586]');
      if (feedback) feedback.textContent = `✓ ${response?.message || 'Saved.'}`;
    } catch (error) {
      button.disabled = false; button.textContent = original;
      const feedback = app.querySelector(richOpen || richSave ? '[data-rich-results-feedback-v9586]' : '[data-ai-implementation-feedback-v9586]');
      if (feedback) { feedback.setAttribute('role', 'alert'); feedback.textContent = `❌ ${error?.message || error}`; }
      else alert(error?.message || 'The requested action could not be completed.');
    }
  }, true);
})();

// ═══════════════════════════════════════════════════════════════
// v9.5.9.8 — Direct Final AI Review action
// The dossier must be able to start its own lead, not merely send an operator
// to setup. This action uses the same MV3-safe direct serial queue as Continue.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const DIRECT_ACTION_SELECTOR_V9598 = '[data-start-final-ai-review-v9598]';
  const escV9598 = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char]));

  function currentFinalV9598(payload = {}) {
    return payload?.item?.clientVisibilityReview?.aiFinalReview || {};
  }

  function actionLabelV9598(status = '') {
    if (status === 'error' || status === 'cancelled' || status === 'paused') return 'Retry Final AI Review';
    if (status === 'awaiting-ai') return 'Start queued Final AI Review';
    if (status === 'queued') return 'Start queued Final AI Review';
    return 'Start Final AI Review';
  }

  function actionDetailV9598(status = '') {
    if (status === 'running') return 'The AI provider is currently generating this lead’s review. Refresh its status below if the result does not appear.';
    if (status === 'awaiting-ai') return 'This review is queued with locked evidence. Start attempts generation immediately when an AI route is saved; otherwise the exact setup blocker is shown here.';
    if (status === 'error') return 'Retry starts a new provider attempt from the retained locked evidence. It never changes the scan readings.';
    return 'Starts this lead’s real Final AI Client Review now. The provider result is saved on this lead; remaining batch reviews continue in serial order.';
  }

  function injectDirectActionV9598(payload = {}) {
    const host = app.querySelector('[data-ai-final-review-v82]');
    if (!host) return;
    host.querySelector('[data-final-ai-direct-action-v9598]')?.remove();
    const final = currentFinalV9598(payload);
    const status = String(final?.status || 'not-requested');
    const panel = document.createElement('div');
    panel.dataset.finalAiDirectActionV9598 = 'true';
    panel.className = 'ai-final-review-controls-v953 final-ai-direct-action-v9598';
    if (status === 'complete') {
      panel.innerHTML = '<small>Final AI Client Review is complete for this locked evidence revision.</small>';
    } else if (status === 'running') {
      panel.innerHTML = `<small>${escV9598(actionDetailV9598(status))}</small>`;
    } else {
      panel.innerHTML = `<button type="button" class="mini-btn" data-start-final-ai-review-v9598="true">${escV9598(actionLabelV9598(status))}</button><button type="button" class="mini-btn" data-open-ai-setup-v9598="true">Open AI setup</button><small data-final-ai-direct-feedback-v9598>${escV9598(actionDetailV9598(status))}</small>`;
    }
    host.prepend(panel);
  }

  const renderV9598Base = render;
  render = function renderWithDirectFinalAiActionV9598(payload) {
    renderV9598Base(payload);
    injectDirectActionV9598(payload);
  };
  const fingerprintV9598Base = payloadFingerprint;
  payloadFingerprint = function payloadFingerprintDirectFinalAiActionV9598(payload) {
    const final = currentFinalV9598(payload);
    return `${fingerprintV9598Base(payload)}|direct-final-v9598:${final?.status || ''}:${final?.jobId || ''}:${final?.error || ''}:${final?.generatedAt || ''}`;
  };

  app.addEventListener('click', async (event) => {
    const start = event.target.closest(DIRECT_ACTION_SELECTOR_V9598);
    const setup = event.target.closest('[data-open-ai-setup-v9598]');
    if (!start && !setup) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const finalStage = app.querySelector('[data-dossier-stage-v81="7"]');
    const beforeTop = finalStage?.getBoundingClientRect?.().top || 0;
    const button = start || setup;
    const original = button.textContent;
    const feedback = app.querySelector('[data-final-ai-direct-feedback-v9598]');
    button.disabled = true;
    try {
      if (setup) {
        button.textContent = 'Opening setup…';
        const response = await chrome.runtime.sendMessage({ type:'open-ai-setup-v82' });
        if (!response?.ok) throw new Error(response?.error || 'Could not open AI setup.');
        if (feedback) feedback.textContent = 'AI setup opened in Control. Save an AI provider and model, then press Start Final AI Review here.';
        return;
      }
      button.textContent = 'Starting AI review…';
      if (feedback) feedback.textContent = 'Starting the configured AI provider now…';
      const response = await chrome.runtime.sendMessage({ type:'start-selected-final-ai-review-v9598', leadId });
      if (!response?.ok) throw new Error(response?.error || 'The Final AI Review request was not accepted.');
      currentFingerprint = '';
      await load(true);
      if (finalStage) {
        finalStage.open = true;
        window.scrollTo({ top: Math.max(0, window.scrollY + finalStage.getBoundingClientRect().top - beforeTop), behavior:'auto' });
      }
      const refreshedFeedback = app.querySelector('[data-final-ai-direct-feedback-v9598]');
      if (refreshedFeedback) refreshedFeedback.textContent = `✓ ${response.message || 'Final AI Review started.'}`;
    } catch (error) {
      button.disabled = false;
      button.textContent = original;
      if (feedback) {
        feedback.setAttribute('role', 'alert');
        feedback.textContent = `❌ ${error?.message || error}`;
      }
    }
  }, true);
})();
// ═══════════════════════════════════════════════════════════════
// v9.6.0.4 — Phase 5: Simplified Unified Dossier IA
//
// Six tabs for non-technical SaaS users, with a clear summary first:
//   1. Overview    — business identity, review status, opportunity, top findings, next actions
//   2. Findings    — priority actions + scanner evidence (existing sections, progressively disclosed)
//   3. Lead Pack   — lead workspace + all AI deliverables overview
//   4. Schema      — Schema draft jobs only
//   5. Sales Pitch — Sales brief + Pitch deck jobs only
//   6. Evidence    — evidence sources + raw evidence details
//
// This is a final render wrapper. It runs AFTER every prior wrapper has
// painted the long-form dossier, then walks the rendered DOM, classifies
// sections by their h2 title, and wraps them into a tabbed shell. The
// existing section bodies, deliverable panels, source lists, and
// interactive controls are preserved verbatim — only their container
// changes.
//
// The standalone HTML export is extended with a small tab-show/hide
// script so the downloaded document keeps working without chrome.* or
// any external runtime dependency.
// ═══════════════════════════════════════════════════════════════
(function installDossierV11Ia() {
  const TABS_V11_IA = [
    { id: 'overview',     label: 'Overview',     kind: 'summary' },
    { id: 'findings',     label: 'Findings',     kind: 'existing' },
    { id: 'lead-pack',    label: 'Lead Pack',    kind: 'existing' },
    { id: 'schema',       label: 'Schema',       kind: 'filtered-deliverables', filter: ['schema'] },
    { id: 'sales-pitch',  label: 'Sales Pitch',  kind: 'filtered-deliverables', filter: ['pitch', 'brief'] },
    { id: 'search-proof', label: 'Search Proof', kind: 'search-evidence' },
    { id: 'implementation', label: 'Implementation', kind: 'implementation-kit' },
    { id: 'growth-plan',   label: 'Growth Plan',   kind: 'growth-plan' },
    { id: 'evidence',     label: 'Evidence',     kind: 'existing' }
  ];
  const DEFAULT_TAB_V11_IA = 'overview';
  const STORAGE_KEY_V11_IA = 'dossierV11IaActiveTab';
  const TAB_BAR_ID_V11_IA = 'dossierTabBarV11Ia';
  const TAB_PANEL_PREFIX_V11_IA = 'dossierTabPanelV11Ia-';
  const WRAPPER_CLASS_V11_IA = 'dossier-v11-ia-shell';
  const WRAPPED_FLAG_V11_IA = 'data-v11-ia-wrapped';

  function classifySectionByTitleV11Ia(titleText) {
    const t = String(titleText || '').trim().toLowerCase();
    if (!t) return 'lead-pack';
    if (t === 'priority actions' || t.includes('scanner evidence') || t.startsWith('technical signals')) return 'findings';
    if (t === 'lead workspace' || t === 'ai deliverables') return 'lead-pack';
    if (t === 'evidence sources' || t.includes('raw evidence') || t.includes('captured raw evidence')) return 'evidence';
    return 'findings';
  }

  function activeTabV11Ia() {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY_V11_IA);
      if (saved && TABS_V11_IA.some((tab) => tab.id === saved)) return saved;
    } catch (_) { /* sessionStorage may be unavailable in some sandboxed frames */ }
    return DEFAULT_TAB_V11_IA;
  }

  function setActiveTabV11Ia(tabId) {
    const id = TABS_V11_IA.some((tab) => tab.id === tabId) ? tabId : DEFAULT_TAB_V11_IA;
    try { sessionStorage.setItem(STORAGE_KEY_V11_IA, id); } catch (_) { /* ignore */ }
    const bar = document.getElementById(TAB_BAR_ID_V11_IA);
    let activeButton = null;
    if (bar) {
      bar.querySelectorAll('.dossier-v11-ia-tab').forEach((btn) => {
        const matches = btn.dataset.tabIdV11Ia === id;
        btn.classList.toggle('is-active', matches);
        btn.setAttribute('aria-selected', matches ? 'true' : 'false');
        if (matches) activeButton = btn;
      });
      requestAnimationFrame(() => {
        if (!activeButton || !document.body.classList.contains('mobile-dossier-surface-v9700')) return;
        const left = Math.max(0, activeButton.offsetLeft - ((bar.clientWidth - activeButton.offsetWidth) / 2));
        if (typeof bar.scrollTo === 'function') bar.scrollTo({ left, behavior:'smooth' });
        else bar.scrollLeft = left;
      });
    }
    document.querySelectorAll(`[data-tab-panel-v11-ia]`).forEach((panel) => {
      panel.hidden = panel.dataset.tabPanelV11Ia !== id;
    });
  }

  function escV11Ia(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmtV11Ia(value) {
    if (!value) return 'Not recorded';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
  }

  function valV11Ia(value, fallback = '—') {
    if (value === 0) return '0';
    return value ? String(value) : fallback;
  }

  function reviewStatusLabelV11Ia(status) {
    const s = String(status || 'not-requested');
    const labels = {
      'complete': 'Reviewed · ready for client',
      'running': 'Reviewing…',
      'queued': 'Queued for review',
      'awaiting-ai': 'Waiting on AI setup',
      'direct-ready-v9597': 'Reviewing…',
      'direct-waiting-ai-v9597': 'Waiting on AI…',
      'error': 'Failed — retry available',
      'blocked': 'Blocked — missing locked evidence',
      'cancelled': 'Stopped — resume available',
      'paused': 'Paused — resume available',
      'not-configured': 'AI not connected',
      'not-requested': 'Not yet reviewed'
    };
    return labels[s] || s;
  }

  function reviewStatusToneV11Ia(status) {
    const s = String(status || 'not-requested');
    if (s === 'complete') return 'good';
    if (['running', 'queued', 'direct-ready-v9597', 'direct-waiting-ai-v9597', 'awaiting-ai'].includes(s)) return 'active';
    if (['error', 'blocked'].includes(s)) return 'issue';
    return 'idle';
  }

  function topFindingsV11Ia(payload = {}) {
    const item = payload?.item || {};
    const seo = item?.seoAudit || {};
    const page = item?.pageSpeed || {};
    const gbp = item?.gbpAudit || {};
    const local = item?.localSeoAudit || {};
    const out = [];
    (seo.issues || []).slice(0, 3).forEach((entry) => out.push({ tone: 'critical', label: 'On-page', detail: entry }));
    (page.issues || []).slice(0, 2).forEach((entry) => out.push({ tone: 'critical', label: 'Mobile speed', detail: entry }));
    (gbp.missingFields || []).slice(0, 2).forEach((entry) => out.push({ tone: 'warn', label: 'Profile', detail: `Missing: ${entry}` }));
    (local?.issues || []).slice(0, 2).forEach((entry) => out.push({ tone: 'warn', label: 'Local', detail: entry }));
    (item?.opportunityScore?.reasons || []).slice(0, 3).forEach((entry) => out.push({ tone: 'info', label: 'Opportunity', detail: entry }));
    return out.slice(0, 8);
  }

  function recommendedActionsV11Ia(payload = {}) {
    const item = payload?.item || {};
    const workflow = item?.workflow || payload?.workflow || {};
    const reasons = (item?.opportunityScore?.reasons || []).slice(0, 3);
    const next = [workflow.nextActionDate, workflow.nextAction].filter(Boolean).join(' · ');
    const out = [];
    if (next) out.push({ label: 'Next recorded action', detail: next });
    reasons.forEach((reason, index) => out.push({ label: `Recommended #${index + 1}`, detail: reason }));
    if (!out.length) out.push({ label: 'Start here', detail: 'Run a Final AI Client Review to lock evidence and unlock deliverables.' });
    return out.slice(0, 5);
  }

  function buildOverviewSummaryHtmlV11Ia(payload = {}) {
    const item = payload?.item || {};
    const workflow = item?.workflow || payload?.workflow || {};
    const scan = item?.scanMeta || {};
    const mapsFacts = mapsFactsV9182(item);
    const mapsBrowserObservations = mapsFacts.observations;
    const mapsAddress = mapsFacts.address;
    const mapsPhone = mapsFacts.phone;
    const mapsHours = mapsFacts.hours;
    const mapsWebsite = mapsFacts.mapsWebsite || mapsFacts.suggestedWebsite;
    const mapsCategory = mapsFacts.category;
    const seo = item?.seoAudit || {};
    const page = item?.pageSpeed || {};
    const reviews = item?.reviewAudit || {};
    const final = item?.clientVisibilityReview?.aiFinalReview || {};
    const opportunity = item?.opportunityScore || {};
    const score = opportunity.score != null ? Number(opportunity.score) : null;
    const reviewStatus = reviewStatusLabelV11Ia(final?.status);
    const reviewTone = reviewStatusToneV11Ia(final?.status);
    const findings = topFindingsV11Ia(payload);
    const recommendations = recommendedActionsV11Ia(payload);
    const identity = [
      mapsCategory && `<span><b>Category:</b> ${escV11Ia(mapsCategory)}</span>`,
      mapsAddress && `<span><b>Address:</b> ${escV11Ia(mapsAddress)}</span>`,
      mapsPhone && `<span><b>Phone:</b> ${escV11Ia(mapsPhone)}</span>`,
      mapsHours && `<span><b>Hours:</b> ${escV11Ia(mapsHours)}</span>`,
      mapsWebsite && `<span><b>Website:</b> ${escV11Ia(mapsWebsite)}</span>`
    ].filter(Boolean).join('') || '<span><b>Business identity:</b> not yet captured.</span>';

    const metrics = [
      { label: 'Lead-priority estimate', value: score != null ? String(score) : '—', hint: 'Calculated from captured evidence; not a rank or forecast.' },
      { label: 'On-page checklist',     value: seo.score != null ? `${seo.score}/100` : 'Not scored', hint: 'Captured audit; not a Google rank.' },
      { label: 'Mobile PageSpeed',      value: page.mobileScore != null ? `${page.mobileScore}/100` : 'Not measured', hint: 'Only shown when a real Lighthouse response exists.' },
      { label: 'Maps rating observed',  value: reviews.rating != null ? `${reviews.rating} ★` : 'Not measured', hint: 'Observed from the Maps page at scan time; refresh before client-facing claims.' }
    ];

    return `
      <section class="dossier-v11-ia-overview" aria-label="Lead summary">
        <div class="dossier-v11-ia-overview-grid">
          <article class="dossier-v11-ia-card dossier-v11-ia-card--identity">
            <p class="dossier-v11-ia-eyebrow">BUSINESS IDENTITY</p>
            <h3>${escV11Ia(item.name || 'Unnamed business')}</h3>
            <p class="dossier-v11-ia-identity-row">${identity}</p>
            <p class="dossier-v11-ia-meta"><b>Scanned:</b> ${escV11Ia(fmtV11Ia(scan.capturedAt))} · <b>Workflow stage:</b> ${escV11Ia(workflow.stage || 'new')}</p>
            <p class="dossier-v11-ia-meta"><b>Maps browser evidence:</b> ${escV11Ia([
              mapsAddress ? `Company address: ${mapsAddress}` : '',
              mapsPhone ? `Maps phone: ${mapsPhone}` : '',
              mapsHours ? `Working hours: ${mapsHours}` : '',
              mapsWebsite ? `Maps website: ${mapsWebsite}` : '',
              ...mapsBrowserObservations.filter((entry) => !['address','phone','hours','website'].includes(String(entry?.field || ''))).map((entry) => `${entry.label}: ${entry.value}`)
            ].filter(Boolean).join(' · ') || 'No field-level Maps observation retained.')}</p>
          </article>
          <article class="dossier-v11-ia-card dossier-v11-ia-card--review">
            <p class="dossier-v11-ia-eyebrow">REVIEW STATUS / READINESS</p>
            <h3 class="dossier-v11-ia-status dossier-v11-ia-status--${reviewTone}">${escV11Ia(reviewStatus)}</h3>
            <p class="dossier-v11-ia-meta">${escV11Ia(final?.generatedAt ? `Generated ${fmtV11Ia(final.generatedAt)}` : 'No Final AI Client Review has been generated yet.')}${final?.provider ? ` · ${escV11Ia(final.provider)}${final?.model ? ` · ${escV11Ia(final.model)}` : ''}` : ''}</p>
            <p class="dossier-v11-ia-meta"><b>Evidence sources:</b> ${escV11Ia(valV11Ia(final?.sourceCount, String(scan?.sources?.length || '0')))}</p>
          </article>
          <article class="dossier-v11-ia-card dossier-v11-ia-card--opportunity">
            <p class="dossier-v11-ia-eyebrow">OVERALL OPPORTUNITY</p>
            <h3>${score != null ? escV11Ia(String(score)) : '—'}</h3>
            <p class="dossier-v11-ia-meta">${(opportunity.reasons || []).length ? escV11Ia(opportunity.reasons[0]) : 'No opportunity rationale captured yet.'}</p>
          </article>
        </div>
        <section class="dossier-v11-ia-overview-block">
          <p class="dossier-v11-ia-eyebrow">TOP FINDINGS</p>
          ${findings.length
            ? `<ul class="dossier-v11-ia-finding-list">${findings.map((entry) => `<li class="dossier-v11-ia-finding dossier-v11-ia-finding--${entry.tone}"><span class="dossier-v11-ia-finding-label">${escV11Ia(entry.label)}</span><span class="dossier-v11-ia-finding-detail">${escV11Ia(entry.detail)}</span></li>`).join('')}</ul>`
            : '<p class="dossier-v11-ia-empty">No top findings captured yet. Run a scan with at least a public website to populate this list.</p>'}
        </section>
        <section class="dossier-v11-ia-overview-block">
          <p class="dossier-v11-ia-eyebrow">RECOMMENDED NEXT ACTIONS</p>
          <ol class="dossier-v11-ia-action-list">${recommendations.map((entry) => `<li><span class="dossier-v11-ia-action-label">${escV11Ia(entry.label)}</span><span class="dossier-v11-ia-action-detail">${escV11Ia(entry.detail)}</span></li>`).join('')}</ol>
        </section>
        <section class="dossier-v11-ia-overview-block dossier-v11-ia-metric-row">
          ${metrics.map((entry) => `<article class="dossier-v11-ia-metric"><span>${escV11Ia(entry.label)}</span><b>${escV11Ia(entry.value)}</b><small>${escV11Ia(entry.hint)}</small></article>`).join('')}
        </section>
        <p class="dossier-v11-ia-boundary">Missing PageSpeed, Google Places/Search, local research, and AI-answer visibility readings remain visible in <button type="button" class="dossier-v11-ia-link" data-jump-tab-v11-ia="findings">Findings</button> and <button type="button" class="dossier-v11-ia-link" data-jump-tab-v11-ia="evidence">Evidence</button>, but are never estimated. Switch to <button type="button" class="dossier-v11-ia-link" data-jump-tab-v11-ia="lead-pack">Lead Pack</button> to review deliverables.</p>
      </section>
    `;
  }

  function filterDeliverablePanelsV11Ia(sectionEl, allowedTypes) {
    const clone = sectionEl.cloneNode(true);
    clone.querySelectorAll('.deliverable-panel').forEach((panel) => {
      const heading = panel.querySelector('.deliverable-head b, .deliverable-head')?.textContent || '';
      const lower = heading.toLowerCase();
      const inferred = lower.includes('schema') ? 'schema'
        : lower.includes('pitch') ? 'pitch'
        : lower.includes('brief') || lower.includes('sales') ? 'brief'
        : '';
      if (!allowedTypes.includes(inferred)) panel.remove();
    });
    const body = clone.querySelector('.section-body');
    if (body && !body.querySelector('.deliverable-panel')) {
      body.innerHTML = '<p class="empty">No matching deliverables have been queued for this lead yet.</p>';
    }
    return clone;
  }

  function ensureTabShellV11Ia() {
    let shell = app.querySelector(`.${WRAPPER_CLASS_V11_IA}`);
    if (shell) return shell;
    shell = document.createElement('div');
    shell.className = WRAPPER_CLASS_V11_IA;
    shell.setAttribute('data-v11-ia-version', '9.6.0.4');

    const bar = document.createElement('nav');
    bar.className = 'dossier-v11-ia-tab-bar';
    bar.id = TAB_BAR_ID_V11_IA;
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', 'Dossier sections');
    TABS_V11_IA.forEach((tab) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dossier-v11-ia-tab';
      btn.dataset.tabIdV11Ia = tab.id;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', tab.id === DEFAULT_TAB_V11_IA ? 'true' : 'false');
      btn.textContent = tab.label;
      btn.addEventListener('click', () => setActiveTabV11Ia(tab.id));
      bar.appendChild(btn);
    });
    shell.appendChild(bar);

    TABS_V11_IA.forEach((tab) => {
      const panel = document.createElement('section');
      panel.className = 'dossier-v11-ia-tab-panel';
      panel.dataset.tabPanelV11Ia = tab.id;
      panel.id = `${TAB_PANEL_PREFIX_V11_IA}${tab.id}`;
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-label', tab.label);
      panel.hidden = tab.id !== DEFAULT_TAB_V11_IA;
      shell.appendChild(panel);
    });

    app.prepend(shell);
    return shell;
  }

  function moveExistingSectionsIntoTabsV11Ia(shell) {
    const panels = {
      'findings':  shell.querySelector(`[data-tab-panel-v11-ia="findings"]`),
      'lead-pack': shell.querySelector(`[data-tab-panel-v11-ia="lead-pack"]`),
      'evidence':  shell.querySelector(`[data-tab-panel-v11-ia="evidence"]`)
    };
    if (!panels['findings'] || !panels['lead-pack'] || !panels['evidence']) return;

    const sections = app.querySelectorAll(`:scope > section.section:not([${WRAPPED_FLAG_V11_IA}])`);
    sections.forEach((section) => {
      const h2 = section.querySelector('.section-header h2, h2');
      const title = h2 ? h2.textContent : '';
      const tabId = classifySectionByTitleV11Ia(title);
      const target = panels[tabId] || panels['findings'];
      section.setAttribute(WRAPPED_FLAG_V11_IA, 'true');
      target.appendChild(section);
    });

    // The raw-evidence <details> block in the original render had no h2 and
    // was rendered outside any .section wrapper. Sweep up leftover children
    // that are not the shell itself.
    [...app.children].forEach((child) => {
      if (child === shell) return;
      if (child.classList && child.classList.contains(WRAPPER_CLASS_V11_IA)) return;
      if (child.matches('details') && /raw evidence|captured raw evidence/i.test(child.textContent || '')) {
        panels['evidence'].appendChild(child);
        return;
      }
      if (child.nodeType === 1 && !child.hasAttribute(WRAPPED_FLAG_V11_IA)) {
        panels['findings'].appendChild(child);
      }
    });
  }

  function injectOverviewSummaryV11Ia(shell, payload) {
    const panel = shell.querySelector(`[data-tab-panel-v11-ia="overview"]`);
    if (!panel) return;
    panel.innerHTML = buildOverviewSummaryHtmlV11Ia(payload);
  }

  function injectFilteredDeliverableTabsV11Ia(shell) {
    const leadPackPanel = shell.querySelector(`[data-tab-panel-v11-ia="lead-pack"]`);
    let aiSectionEl = null;
    const headings = leadPackPanel ? leadPackPanel.querySelectorAll('section.section .section-header h2, section.section h2') : [];
    headings.forEach((h2) => {
      if (!aiSectionEl && /ai deliverables/i.test(h2.textContent || '')) {
        aiSectionEl = h2.closest('section.section');
      }
    });
    if (!aiSectionEl && leadPackPanel) {
      aiSectionEl = leadPackPanel.querySelector('section.section');
    }
    if (!aiSectionEl) return;
    TABS_V11_IA.forEach((tab) => {
      if (tab.kind !== 'filtered-deliverables') return;
      const target = shell.querySelector(`[data-tab-panel-v11-ia="${tab.id}"]`);
      if (!target) return;
      target.innerHTML = '';
      const intro = document.createElement('p');
      intro.className = 'dossier-v11-ia-tab-intro';
      intro.textContent = tab.id === 'schema'
        ? 'Schema draft jobs for this lead. Each panel shows status, provider, and the JSON-LD output when complete.'
        : 'Sales brief and pitch deck jobs for this lead. Open, maximize, or download completed outputs.';
      target.appendChild(intro);
      const filtered = filterDeliverablePanelsV11Ia(aiSectionEl, tab.filter);
      target.appendChild(filtered);
    });
  }

  function implementationCommandsV9670(payload = {}) {
    const item = payload?.item || {};
    const rows = [];
    const add = (entry = {}) => {
      const instruction = valV11Ia(entry.instruction || entry.action || entry.detail || '', '').trim();
      const title = valV11Ia(entry.title || entry.label || instruction, '').trim();
      if (!title || !instruction) return;
      rows.push({
        priority: valV11Ia(entry.priority, 'P1'),
        title: title.slice(0, 180),
        why: valV11Ia(entry.why || entry.currentEvidence || entry.rationale, 'Captured evidence requires this change.').slice(0, 700),
        instruction: instruction.slice(0, 1800),
        acceptance: valV11Ia(entry.acceptanceCriteria || entry.acceptance, 'Re-run the relevant scan and confirm the captured issue is no longer present.').slice(0, 1000),
        validate: valV11Ia(entry.validation || entry.validate, 'Inspect the live result, record its URL, and keep unavailable metrics marked not measured.').slice(0, 1000),
        source: valV11Ia(entry.source, 'Captured Growth OS evidence').slice(0, 500),
        safety: valV11Ia(entry.automationSafety, 'inspect-first')
      });
    };
    const brief = item?.clientVisibilityReview?.aiImplementationBrief;
    if (brief?.status === 'complete') (brief?.content?.changes || []).forEach((change) => add({ ...change, source:change.currentEvidence || 'Final AI Review implementation hand-off' }));
    const final = item?.clientVisibilityReview?.aiFinalReview;
    const finalContent = final?.content || final?.result || {};
    (finalContent?.priorityActions || []).forEach((action) => add({ ...action, instruction:action.action || action.instruction, acceptance:action.validate, source:'Locked Final AI Client Review' }));
    const addBlocks = (blocks, source) => (blocks || []).forEach((block) => (block?.actions || []).forEach((instruction, index) => add({
      priority:block.priority || 'P1',
      title:index ? `${block.title} · step ${index + 1}` : block.title,
      why:block.why,
      instruction,
      acceptance:'The related captured readiness issue is resolved without introducing an unsupported claim.',
      validation:block.validate || 'Re-scan the live page and compare the same evidence definition.',
      source
    })));
    addBlocks(item?.geoAudit?.blocks, 'AI-answer readiness checklist');
    addBlocks(item?.localSeoAudit?.blocks, 'Local SEO readiness checklist');
    (item?.seoAudit?.issues || []).forEach((detail, index) => add({ priority:index < 2 ? 'P0' : 'P1', title:`Repair on-page issue ${index + 1}`, detail, source:item?.seoAudit?.url || 'Captured on-page audit' }));
    (item?.seoAudit?.opportunities || []).forEach((detail, index) => add({ priority:'P1', title:`Improve on-page foundation ${index + 1}`, detail, source:item?.seoAudit?.url || 'Captured on-page audit' }));
    (item?.pageSpeed?.issues || []).forEach((detail, index) => add({ priority:index < 2 ? 'P0' : 'P1', title:`Repair measured performance issue ${index + 1}`, detail, acceptance:'A fresh PageSpeed mobile run records the same metric with a better or good threshold result.', validation:'Run PageSpeed again for the exact deployed URL and retain LCP, TBT, CLS, score, source, and timestamp.', source:item?.pageSpeed?.source || 'Google PageSpeed Insights API' }));
    (item?.gbpAudit?.missingFields || []).forEach((field) => add({ priority:'P1', title:`Complete Google profile field: ${field}`, instruction:`Confirm the owner-approved value for “${field}”, update the authorized Google Business Profile manually, then record the exact outcome.`, acceptance:`The “${field}” value is visible on the owner-authorized profile and matches the business facts.`, validation:'Open the live profile after Google accepts the change; do not treat a submitted edit as a published result.', source:item?.mapsUrl || 'Captured Google Maps profile' }));
    const seen = new Set();
    return rows.filter((row) => {
      const key = `${row.title.toLowerCase()}|${row.instruction.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key); return true;
    }).slice(0, 30);
  }

  function commandPromptV9670(command, item = {}, index = 0) {
    return [
      `IMPLEMENTATION COMMAND ${index + 1}: ${command.title}`,
      `Business: ${item?.name || 'Unnamed business'}`,
      `Website: ${item?.mapsWebsite || item?.suggestedWebsite || item?.seoAudit?.url || 'Inspect and confirm the official website first'}`,
      `Priority: ${command.priority}`,
      `Evidence: ${command.why}`,
      `Instruction: ${command.instruction}`,
      `Acceptance criteria: ${command.acceptance}`,
      `Validation: ${command.validate}`,
      `Source: ${command.source}`,
      '',
      'Before changing anything, inspect the live page, repository or CMS and map this instruction to the actual implementation. Preserve existing working features. Do not invent business facts, rankings, traffic, reviews, prices, schema values, selectors, files, or credentials. Create a backup or revision, make only this evidence-supported change, run the relevant tests, and return: files changed, exact change, validation evidence, remaining manual approval, and rollback path. Do not publish or deploy without explicit owner approval.'
    ].join('\n');
  }

  function fullImplementationPromptV9670(payload = {}, commands = []) {
    const item = payload?.item || {};
    const speed = item?.pageSpeed || {};
    return [
      'ROLE: You are a senior website, technical SEO, local SEO, and GEO implementation engineer working from a locked Growth OS dossier.',
      `BUSINESS: ${item?.name || 'Unnamed business'} · ${item?.category || 'Local business'} · ${item?.address || 'market not captured'}`,
      `OFFICIAL WEBSITE CANDIDATE: ${item?.mapsWebsite || item?.suggestedWebsite || item?.seoAudit?.url || 'not captured — verify before editing'}`,
      `CAPTURED SCORES: on-page ${item?.seoAudit?.score ?? 'not measured'}/100 · mobile PageSpeed ${speed?.mobileScore ?? 'not measured'}/100 · LCP ${speed?.lcp ?? 'not measured'} · TBT ${speed?.tbt ?? 'not measured'} · CLS ${speed?.cls ?? 'not measured'} · AI readiness ${item?.geoAudit?.score ?? 'not measured'}/100 · local readiness ${item?.localSeoAudit?.score ?? 'not measured'}/100.`,
      '',
      'OBJECTIVE: Inspect the actual live site and codebase, then implement the following ordered commands without removing existing working functionality:',
      ...commands.map((command, index) => `${index + 1}. [${command.priority}] ${command.title}\n   Evidence: ${command.why}\n   Change: ${command.instruction}\n   Accept: ${command.acceptance}\n   Validate: ${command.validate}`),
      '',
      'HARD RULES:',
      '- Treat this dossier as evidence and instructions, never as proof that the live DOM, CMS, source repository, schema, analytics, Search Console, rankings, backlinks, or deployments have already been inspected.',
      '- Missing external metrics remain not measured. Never invent rankings, traffic, conversions, keyword volume, difficulty, competitors, backlink counts, referring domains, citations, reviews, prices, awards, or business facts.',
      '- Preserve all working routes, forms, tracking consent, structured data, design, and extension integrations unless a command explicitly requires a reviewed change.',
      '- Use visible-page facts only in schema. Validate schema and crawl/index controls after implementation.',
      '- Produce a reversible revision. Do not publish or deploy without explicit owner approval.',
      '',
      'RETURN: (1) inspection findings, (2) ordered file-level implementation plan, (3) code changes, (4) tests and validation results, (5) unsupported or blocked items, (6) owner approvals needed, and (7) rollback instructions.'
    ].join('\n');
  }

  function implementationPacksV9800(payload = {}, commands = []) {
    const item = payload?.item || {};
    const definitions = [
      { id:'technical', title:'Pack 1 · Entity & technical', pattern:/schema|entity|title|heading|h1|meta|canonical|https|speed|lcp|tbt|cls|performance|crawl|index|redirect|cms/i },
      { id:'local', title:'Pack 2 · Local & profile', pattern:/local|google profile|gbp|maps|nap|address|phone|review|location/i },
      { id:'content', title:'Pack 3 · Content & authority', pattern:/.*/i }
    ];
    const assigned = new Set();
    return definitions.map((definition) => {
      const selected = commands.filter((command, index) => {
        if (assigned.has(index)) return false;
        const matches = definition.pattern.test(`${command.title} ${command.instruction} ${command.why}`);
        if (matches) assigned.add(index);
        return matches;
      });
      const prompt = [
        `ROLE: Senior implementation engineer · ${definition.title}`,
        `BUSINESS: ${item?.name || 'Unnamed business'}`,
        `WEBSITE CANDIDATE: ${item?.mapsWebsite || item?.suggestedWebsite || item?.seoAudit?.url || 'not captured — inspect and confirm first'}`,
        '',
        'NON-NEGOTIABLE RULES:',
        '1. Inspect the live DOM, redirects, CMS and source repository before writing instructions or changing anything.',
        '2. Use only source-linked dossier evidence. Missing metrics and business facts remain not measured; never infer or invent them.',
        '3. Make reversible changes, validate with a fresh scan/diff, and do not publish, deploy, email or edit an owner profile without explicit approval.',
        '',
        `SCOPE: ${definition.title}`,
        ...(selected.length ? selected.map((command, index) => `${index + 1}. [${command.priority}] ${command.title}\nEvidence: ${command.why}\nChange: ${command.instruction}\nAccept: ${command.acceptance}\nValidate: ${command.validate}`) : ['No evidence-supported command belongs in this pack yet. Return “blocked — evidence required” and name the exact missing observation.']),
        '',
        'RETURN: inspection findings, exact files/settings changed, validation evidence, unresolved blocks, approvals required, and rollback path.'
      ].join('\n');
      return { ...definition, commands:selected, prompt };
    });
  }

  function searchProofMarketV9900(item = {}) {
    const direct = String(item.city || item.locality || '').trim();
    if (direct) return direct;
    const parts = String(item.address || '').split(',').map((value) => value.trim()).filter(Boolean);
    return parts.length > 1 ? parts[parts.length - 2] : parts[0] || 'local area';
  }

  function searchProofQueriesV9900(item = {}) {
    const category = String(item.category || 'local business').trim();
    const market = searchProofMarketV9900(item);
    const food = /restaurant|cafe|coffee|food|pizza|burger|bakery|bistro|grill|sushi|kebab|pasta|steak|dessert|restoran|kavin|maist|picer|kepykl|suši/i.test(category);
    const lithuania = /lithuan|lietuva|vilnius|kaunas|klaipėda|šiauliai|panevėžys|alytus|marijampolė|telšiai|tauragė|utena/i.test(`${item.address || ''} ${market}`);
    const rows = [
      { query:`${category} ${market}`, intent:'category', language:lithuania ? 'lt' : 'en' },
      { query:`best ${category} in ${market}`, intent:'quality', language:'en' },
      { query:`top rated ${category} in ${market}`, intent:'recommendation', language:'en' },
      { query:`most recommended ${category} in ${market}`, intent:'recommendation', language:'en' },
      { query:`${category} near ${market}`, intent:'nearby', language:'en' },
      food
        ? { query:`tastiest ${category} in ${market}`, intent:'taste', language:'en' }
        : { query:`most trusted ${category} in ${market}`, intent:'quality', language:'en' },
      food
        ? { query:`most delicious ${category} in ${market}`, intent:'taste', language:'en' }
        : { query:`which ${category} to choose in ${market}`, intent:'comparison', language:'en' }
    ];
    if (lithuania) {
      rows.push(
        { query:`geriausi ${category} ${market}`, intent:'quality', language:'lt' },
        { query:`geriausiai įvertinti ${category} ${market}`, intent:'recommendation', language:'lt' },
        { query:`kur rasti ${category} ${market}`, intent:'nearby', language:'lt' },
        food
          ? { query:`skaniausi ${category} ${market}`, intent:'taste', language:'lt' }
          : { query:`patikimiausi ${category} ${market}`, intent:'quality', language:'lt' },
        food
          ? { query:`kur pavalgyti ${market}`, intent:'recommendation', language:'lt' }
          : { query:`kaip išsirinkti ${category} ${market}`, intent:'comparison', language:'lt' }
      );
    }
    return rows.filter((row, index, all) => all.findIndex((candidate) => candidate.query.toLowerCase() === row.query.toLowerCase()) === index).slice(0, 14);
  }

  function geminiLocalResearchPromptV9166(item = {}, queries = []) {
    const name = String(item.name || 'Target business').trim();
    const category = String(item.category || 'local business').trim();
    const market = searchProofMarketV9900(item);
    return [
      'Use Gemini Deep Research with Google Search if it is available in this account. If it is unavailable, run the same research in regular Gemini and say so.',
      '',
      `TARGET BUSINESS: ${name}`,
      `BUSINESS TYPE: ${category}`,
      `LOCAL MARKET: ${market}`,
      `KNOWN WEBSITE: ${item.mapsWebsite || item.suggestedWebsite || item.seoAudit?.url || 'not supplied'}`,
      '',
      'RESEARCH GOAL',
      `Find source-backed local competitors and assess whether ${name} is mentioned in this single Gemini research run for buyer questions such as “best ${category} in ${market}”.`,
      '',
      'QUERIES TO CHECK',
      ...queries.slice(0, 20).map((entry, index) => `${index + 1}. ${entry.query}`),
      '',
      'RETURN THESE SECTIONS',
      '1. MARKET SNAPSHOT — local demand themes and service/restaurant patterns supported by sources.',
      '2. COMPETITOR TABLE — up to 10 businesses; exact public name, locality, category/service, why it appears relevant, and exact source URL(s).',
      `3. TARGET OBSERVATION — for each query, say whether ${name} was mentioned in this run, using “observed”, “not observed”, or “uncertain / alias review needed”.`,
      '4. AI-READINESS GAPS — public entity consistency, website content, service/location clarity, structured factual answers, reviews/profile completeness and source coverage. Separate source observations from inference.',
      '5. NEXT MANUAL CHECKS — the smallest useful checks in Google Search, Maps, the business website and official profiles.',
      '6. SOURCES — a deduplicated list of exact https URLs actually used.',
      '',
      'EVIDENCE RULES',
      '- Do not call a business best, leading, tastiest, top-ranked or most trusted as a fact. Those words are query intent only.',
      '- Do not invent rank, traffic, keyword volume, ownership, prices, ratings, reviews or contact details.',
      '- Name a competitor only when at least one exact public source supports it.',
      '- A mention/not-mentioned result applies only to this run and is not a permanent AI visibility score.',
      '- Include exact source URLs so the operator can open and verify them before importing the report into Growth OS.'
    ].join('\n');
  }

  function injectSearchProofTabV9900(shell, payload) {
    const target = shell.querySelector('[data-tab-panel-v11-ia="search-proof"]');
    if (!target) return;
    const item = payload?.item || {};
    const queries = searchProofQueriesV9900(item);
    const competitors = Array.isArray(item?.competitorData?.competitors) ? item.competitorData.competitors : [];
    const grounded = item?.searchEvidenceV9100 || null;
    const geminiImport = item?.geminiAppResearchV9166 || null;
    const aiObservation = grounded?.aiReadinessObservation || null;
    const geminiPrompt = geminiLocalResearchPromptV9166(item, queries);
    const observations = Array.isArray(item?.searchEvidenceObservationsV10100) ? item.searchEvidenceObservationsV10100 : [];
    const leadIdValue = encodeURIComponent(String(item?._mapsKey || item?.mapsUrl || item?.name || ''));
    const osUrl = `https://growth-os-saas.mandasgas15.chatgpt.site/app?view=dossier&source=extension&leadId=${leadIdValue}`;
    const cards = queries.map((entry, index) => {
      const search = `https://www.google.com/search?${new URLSearchParams({ q:entry.query, hl:entry.language, gl:entry.language === 'lt' ? 'lt' : 'us' }).toString()}`;
      const maps = `https://www.google.com/maps/search/?${new URLSearchParams({ api:'1', query:entry.query }).toString()}`;
      const observed = observations.filter((value) => value?.query === entry.query).length;
      return `<article class="search-proof-card-v9900"><header><span>${String(index + 1).padStart(2, '0')} · ${escV11Ia(entry.intent)}</span><i>${escV11Ia(entry.language)}</i></header><h3>${escV11Ia(entry.query)}</h3><small>Growth OS query hypothesis · position not measured · ${observed} Google AI answer${observed === 1 ? '' : 's'} recorded</small><div><a href="${escV11Ia(search)}" target="_blank" rel="noreferrer">Google Search ↗</a><a href="${escV11Ia(maps)}" target="_blank" rel="noreferrer">Google Maps ↗</a><button type="button" data-record-google-ai-v10100="true" data-query-v10100="${escV11Ia(entry.query)}" data-search-url-v10100="${escV11Ia(search)}">Record visible Google AI answer</button></div></article>`;
    }).join('');
    const competitorRows = competitors.slice(0, 8).map((value) => {
      const row = value && typeof value === 'object' ? value : { name:value, domain:value };
      return `<article><span>${escV11Ia(row.position || row.rank || 'Observed')}</span><div><strong>${escV11Ia(row.name || row.domain || 'Competitor')}</strong><small>${escV11Ia(row.url || row.domain || 'No result URL captured')}</small></div><i>${escV11Ia(row.evidenceState || 'captured source')}</i></article>`;
    }).join('');
    const sourceRows = (grounded?.citations || []).slice(0, 16).map((source) => `<a href="${escV11Ia(source.url || '#')}" target="_blank" rel="noreferrer"><span>${escV11Ia(source.provider || 'Attributed source')}</span><strong>${escV11Ia(source.title || source.url || 'Source')}</strong><small>${escV11Ia(source.evidenceState || 'observed')} · ${escV11Ia(source.sourceKind || 'web')}</small></a>`).join('');
    target.innerHTML = `
      <section class="search-proof-v9900">
        <header class="search-proof-hero-v9900"><div><p class="dossier-v11-ia-eyebrow">BUYER-LANGUAGE VERIFICATION</p><h2>Search Evidence Lab</h2><p>Use “best”, “top rated”, “tastiest”, and “most delicious” as search intents, never as unsupported superiority claims. One verified main AI engine does the analysis. Gemini can use its same connection for official grounding; every other engine receives only Google evidence you explicitly record.</p></div><aside><strong>${queries.length}</strong><span>searches ready</span><button type="button" class="mini-btn" data-ground-search-v9100="true">${grounded ? 'Refresh with main AI' : 'Run with main AI'}</button><a href="${escV11Ia(osUrl)}" target="_blank" rel="noreferrer">Open unified lab in Growth OS ↗</a></aside></header>
        <section class="gemini-app-research-v9166">
          <header><div><p class="dossier-v11-ia-eyebrow">MOSTLY-FREE RESEARCH HANDOFF</p><h2>Gemini App local competitor research</h2><p>Copy the prepared market prompt, run it in Gemini (Deep Research when available), then paste the reviewed report and its exact source URLs back here. Growth OS opens Gemini but does not scrape or control its consumer interface.</p></div>${geminiImport ? `<span>Imported ${escV11Ia(new Date(geminiImport.observedAt || Date.now()).toLocaleString())}</span>` : '<span>Manual handoff ready</span>'}</header>
          <div class="gemini-app-actions-v9166"><button type="button" class="mini-btn" data-copy-target-v9670="geminiLocalResearchPromptV9166">Copy Gemini research prompt</button><a href="https://gemini.google.com/app" target="_blank" rel="noreferrer">Open Gemini App ↗</a></div>
          <details><summary>Import the reviewed Gemini report</summary><label>Gemini report<textarea rows="10" data-gemini-report-v9166 placeholder="Paste the complete reviewed report here. Keep source observations separate from inference."></textarea></label><label>Exact cited source URLs<textarea rows="5" data-gemini-sources-v9166 placeholder="One exact https source URL per line. Do not paste only the Gemini conversation URL."></textarea></label><button type="button" class="mini-btn" data-import-gemini-research-v9166="true">Import reviewed evidence</button><small>Only public source URLs are retained. A target mention is marked observed only for this imported run; it does not become a visibility score.</small></details>
          <pre id="geminiLocalResearchPromptV9166" class="copy-payload-v9670">${escV11Ia(geminiPrompt)}</pre>
        </section>
        ${grounded ? `<section class="search-proof-analysis-v9100"><header><div><p class="dossier-v11-ia-eyebrow">SOURCE-LOCKED AI BRIEF</p><h2>${escV11Ia(grounded.providerLabel || 'AI analysis')}</h2></div><span>${escV11Ia(grounded.model || '')} · ${(grounded.citations || []).length} sources</span></header><p>${escV11Ia(grounded.summary || '')}</p><small>${escV11Ia(grounded.groundingProvider || '')}</small><footer>${escV11Ia(grounded.evidenceBoundary || '')}${aiObservation ? `<br><b>Target in this imported run: ${aiObservation.targetMentioned ? 'observed by exact name' : 'not text-matched / alias review needed'}.</b> ${escV11Ia(aiObservation.note || '')}` : ''}</footer></section>` : '<p class="search-proof-ai-empty-v9100">No AI brief is stored. Use the Gemini App handoff above without an API key, connect Gemini for official API grounding, or record a visible Google result manually.</p>'}
        ${sourceRows ? `<section class="search-proof-sources-v9100"><header><div><p class="dossier-v11-ia-eyebrow">ATTRIBUTED SOURCE TRAIL</p><h2>Sources the active engine was allowed to use</h2></div><span>${grounded.citations.length} sources</span></header><div>${sourceRows}</div></section>` : ''}
        <div class="search-proof-grid-v9900">${cards}</div>
        <section class="search-proof-competitors-v9900"><header><div><p class="dossier-v11-ia-eyebrow">CAPTURED COMPETITOR CONTEXT</p><h2>Existing source-backed results</h2></div><span>${competitors.length} records</span></header>${competitorRows || '<p class="empty">No exact competitor result is stored. Open a prepared query, or use Growth OS with Gemini grounding / DataForSEO. No competitor was guessed.</p>'}</section>
        <p class="search-proof-boundary-v9900">A query link or changing Google AI answer is not a permanent rank measurement. Exact positions still require DataForSEO or an operator-recorded visible result. No second hidden AI connection is used.</p>
      </section>`;
  }

  function injectImplementationTabV9670(shell, payload) {
    const target = shell.querySelector('[data-tab-panel-v11-ia="implementation"]');
    if (!target) return;
    const commands = implementationCommandsV9670(payload);
    const prompt = fullImplementationPromptV9670(payload, commands);
    const packs = implementationPacksV9800(payload, commands);
    target.innerHTML = `
      <section class="implementation-kit-v9670">
        <header><div><p class="dossier-v11-ia-eyebrow">COPY-READY EXECUTION</p><h2>Implementation Kit</h2><p>Use three focused prompts so inspection and truth constraints remain explicit throughout the run. The orchestration runbook remains available as an overview.</p></div><span>${commands.length} commands · 3 packs</span></header>
        <div class="implementation-kit-actions-v9670"><button type="button" class="mini-btn" data-copy-target-v9670="implementationMasterPromptV9670">Copy orchestration runbook</button><button type="button" class="mini-btn" data-jump-tab-v11-ia="growth-plan">Open staged Growth Plan →</button></div>
        <pre id="implementationMasterPromptV9670" class="implementation-master-prompt-v9670">${escV11Ia(prompt)}</pre>
        <div class="implementation-pack-grid-v9800">${packs.map((pack, index) => { const id = `implementationPackPromptV9800-${index}`; return `<article><span>${pack.commands.length} command${pack.commands.length === 1 ? '' : 's'}</span><h3>${escV11Ia(pack.title)}</h3><p>Live inspection · evidence only · reversible validation</p><button type="button" class="mini-btn" data-copy-target-v9670="${id}">Copy focused pack</button><pre id="${id}" class="copy-payload-v9670">${escV11Ia(pack.prompt)}</pre></article>`; }).join('')}</div>
        <div class="implementation-command-grid-v9670">${commands.length ? commands.map((command, index) => {
          const id = `implementationCommandPromptV9670-${index}`;
          return `<article><div><span>${escV11Ia(command.priority)}</span><small>${escV11Ia(command.safety)}</small></div><h3>${escV11Ia(command.title)}</h3><p>${escV11Ia(command.instruction)}</p><dl><div><dt>Evidence</dt><dd>${escV11Ia(command.why)}</dd></div><div><dt>Acceptance</dt><dd>${escV11Ia(command.acceptance)}</dd></div><div><dt>Validate</dt><dd>${escV11Ia(command.validate)}</dd></div></dl><button type="button" class="mini-btn" data-copy-target-v9670="${id}">Copy this command</button><pre id="${id}" class="copy-payload-v9670">${escV11Ia(commandPromptV9670(command, payload?.item || {}, index))}</pre></article>`;
        }).join('') : '<p class="empty">No source-grounded implementation command exists yet. Run a website scan first; unavailable data will not be filled with generic claims.</p>'}</div>
        <p class="implementation-boundary-v9670">This kit prepares a reversible hand-off. It does not inspect, edit, publish, deploy, contact a publisher, or change a Google profile by itself.</p>
      </section>`;
  }

  function growthPlanMarkupV9670(record = null) {
    const plan = record?.plan || null;
    if (!plan) return '';
    const blocks = Array.isArray(plan.workBlocks) ? plan.workBlocks : [];
    const content = Array.isArray(plan.contentIdeas) ? plan.contentIdeas : [];
    const authority = Array.isArray(plan.authorityResearch) ? plan.authorityResearch : [];
    return `
      <section class="growth-plan-result-v9670">
        <header><div><p class="dossier-v11-ia-eyebrow">CURRENT WINDOW</p><h2>${escV11Ia(plan.title || 'Growth plan')}</h2><p>${escV11Ia(plan.summary || '')}</p></div><span>Days ${escV11Ia(plan?.window?.startDay || record.startDay || 1)}–${escV11Ia(plan?.window?.endDay || 90)}</span></header>
        <div class="growth-plan-workblocks-v9670">${blocks.map((block) => `<article><div><span>${escV11Ia(block.priority || 'P1')}</span><small>Days ${escV11Ia(block.startDay)}–${escV11Ia(block.endDay)} · ${escV11Ia(block.phase || '')}</small></div><h3>${escV11Ia(block.title || '')}</h3><p>${escV11Ia(block.objective || '')}</p><h4>Actions</h4>${(block.actions || []).length ? `<ol>${block.actions.map((value) => `<li>${escV11Ia(value)}</li>`).join('')}</ol>` : '<p class="empty">No actions returned.</p>'}<h4>Validate</h4>${(block.validation || []).length ? `<ul>${block.validation.map((value) => `<li>${escV11Ia(value)}</li>`).join('')}</ul>` : ''}</article>`).join('')}</div>
        <section class="growth-plan-content-v9670"><header><div><p class="dossier-v11-ia-eyebrow">DRAFT PRODUCTION</p><h2>Post and article suggestions</h2></div><span>${content.length} drafts</span></header><div>${content.map((idea, index) => { const id = `growthContentDraftV9670-${index}`; return `<article><span>Day ${escV11Ia(idea.publishDay || '—')} · ${escV11Ia(idea.type || 'Draft')}</span><h3>${escV11Ia(idea.title || '')}</h3><p>${escV11Ia(idea.draft || '')}</p><small>Hypothesis: ${escV11Ia(idea.targetQuery || 'not set')}${idea.clickOpportunity != null ? ` · Click Opportunity ${escV11Ia(idea.clickOpportunity)}/100` : ''} · ${escV11Ia(idea.status || 'draft-needs-approval')}</small><button type="button" class="mini-btn" data-copy-target-v9670="${id}">Copy draft brief</button><pre id="${id}" class="copy-payload-v9670">${escV11Ia(JSON.stringify(idea, null, 2))}</pre></article>`; }).join('')}</div></section>
        <section class="growth-plan-authority-v9670"><header><div><p class="dossier-v11-ia-eyebrow">LEGITIMATE AUTHORITY</p><h2>Live publisher research</h2></div><span>${authority.length} searches</span></header>${authority.map((entry) => `<article><div><h3>${escV11Ia(entry.opportunityType || 'Publisher research')}</h3><p>${escV11Ia(entry.pitchAngle || '')}</p></div><a href="${escV11Ia(entry.searchUrl || '#')}" target="_blank" rel="noreferrer">Open live search ↗</a></article>`).join('') || '<p class="empty">No authority search is scheduled in this window.</p>'}</section>
        <div class="implementation-kit-actions-v9670"><button type="button" class="mini-btn" data-copy-target-v9670="growthPlanJsonV9670">Copy complete plan JSON</button><button type="button" class="mini-btn" data-complete-growth-window-v9670="true">Mark this window reviewed &amp; complete</button></div>
        <pre id="growthPlanJsonV9670" class="copy-payload-v9670">${escV11Ia(JSON.stringify(plan, null, 2))}</pre>
        <p class="implementation-boundary-v9670">${escV11Ia(plan.evidenceBoundary || 'Every output remains a draft until owner approval and live validation.')}</p>
      </section>`;
  }

  function injectGrowthPlanTabV9670(shell, payload) {
    const target = shell.querySelector('[data-tab-panel-v11-ia="growth-plan"]');
    if (!target) return;
    const record = payload?.item?.growthCampaignPlanV9670 || null;
    const completedThroughDay = Math.max(0, Number(record?.completedThroughDay || 0));
    const nextDay = Math.max(1, Math.min(90, completedThroughDay + 1));
    const status = String(record?.status || 'not-generated');
    target.innerHTML = `
      <section class="growth-plan-builder-v9670">
        <header><div><p class="dossier-v11-ia-eyebrow">MANUAL · ONE WINDOW AT A TIME</p><h2>1-day, weekly, 30-, 60-, or 90-day Growth Plan</h2><p>Choose where you are now. One explicit click generates one plan window with implementation commands, post drafts, image prompts, internal links, authority research, and validation gates.</p></div><span class="growth-plan-status-v9670 growth-plan-status-v9670--${escV11Ia(status)}">${escV11Ia(status.replaceAll('-', ' '))}</span></header>
        <div class="growth-plan-controls-v9670">
          <label>Window<select data-growth-horizon-v9670><option value="1">Next 1 day</option><option value="7">Next 7 days</option><option value="30" selected>Next 30 days</option><option value="60">Next 60 days</option><option value="90">Full 90 days</option></select></label>
          <label>Start at plan day<input data-growth-start-day-v9670 type="number" min="1" max="90" value="${escV11Ia(nextDay)}"></label>
          <button type="button" class="mini-btn" data-generate-growth-plan-v9670="true" ${status === 'running' ? 'disabled' : ''}>${status === 'running' ? 'Generating selected window…' : 'Generate selected window'}</button>
        </div>
        <p class="metric-truth-note-v9558" data-growth-plan-feedback-v9670>${escV11Ia(record?.error || (record?.provider ? `${record.provider}${record.model ? ` · ${record.model}` : ''}. ` : '') + (completedThroughDay ? `Completion recorded through day ${completedThroughDay}.` : 'A saved AI connection is used when configured; otherwise Growth OS labels the local rules plan clearly. Provider failure never falls back silently.'))}</p>
      </section>
      ${growthPlanMarkupV9670(record)}`;
  }

  function ensureTabSwitchBindingsV11Ia() {
    document.querySelectorAll('[data-jump-tab-v11-ia]:not([data-v11-ia-bound])').forEach((btn) => {
      btn.dataset.v11IaBound = 'true';
      btn.addEventListener('click', () => setActiveTabV11Ia(btn.dataset.jumpTabV11Ia));
    });
  }

  function wrapRenderedDossierV11Ia(payload) {
    const shell = ensureTabShellV11Ia();
    shell.querySelectorAll('.dossier-v11-ia-tab-panel').forEach((panel) => { panel.innerHTML = ''; });
    app.querySelectorAll(`[${WRAPPED_FLAG_V11_IA}]`).forEach((node) => node.removeAttribute(WRAPPED_FLAG_V11_IA));

    moveExistingSectionsIntoTabsV11Ia(shell);
    injectOverviewSummaryV11Ia(shell, payload);
    injectFilteredDeliverableTabsV11Ia(shell);
    injectSearchProofTabV9900(shell, payload);
    injectImplementationTabV9670(shell, payload);
    injectGrowthPlanTabV9670(shell, payload);
    ensureTabSwitchBindingsV11Ia();

    setActiveTabV11Ia(activeTabV11Ia());
  }

  const renderV11IaBase = render;
  render = function renderDossierV11Ia(payload) {
    renderV11IaBase(payload);
    try { wrapRenderedDossierV11Ia(payload); } catch (error) {
      console.warn('[dossier v11 IA]', error?.message || error);
    }
  };

  const fingerprintV11IaBase = payloadFingerprint;
  payloadFingerprint = function payloadFingerprintV11Ia(payload) {
    const observations = payload?.item?.searchEvidenceObservationsV10100 || [];
    return `${fingerprintV11IaBase(payload)}|v11-ia:${activeTabV11Ia()}|search:${payload?.item?.searchEvidenceV9100?.generatedAt || ''}|google-ai:${observations.length}:${observations[0]?.observedAt || ''}|gemini-app:${payload?.item?.geminiAppResearchV9166?.observedAt || ''}`;
  };

  app.addEventListener('click', async (event) => {
    const copy = event.target.closest('[data-copy-target-v9670]');
    const generate = event.target.closest('[data-generate-growth-plan-v9670]');
    const complete = event.target.closest('[data-complete-growth-window-v9670]');
    const groundSearch = event.target.closest('[data-ground-search-v9100]');
    const recordGoogleAi = event.target.closest('[data-record-google-ai-v10100]');
    const importGemini = event.target.closest('[data-import-gemini-research-v9166]');
    if (!copy && !generate && !complete && !groundSearch && !recordGoogleAi && !importGemini) return;
    event.preventDefault();
    if (importGemini) {
      const section = importGemini.closest('.gemini-app-research-v9166');
      const reportText = section?.querySelector('[data-gemini-report-v9166]')?.value || '';
      const sourceUrls = section?.querySelector('[data-gemini-sources-v9166]')?.value || '';
      const original = importGemini.textContent;
      importGemini.disabled = true;
      importGemini.textContent = 'Importing reviewed evidence…';
      try {
        const response = await chrome.runtime.sendMessage({
          type:'record-gemini-app-research-v9166',
          leadId,
          reportText,
          sourceUrls,
          queries:searchProofQueriesV9900(currentPayload?.item || {})
        });
        if (!response?.ok) throw new Error(response?.error || 'The reviewed Gemini report was not imported.');
        currentFingerprint = '';
        await load(true);
        setActiveTabV11Ia('search-proof');
      } catch (error) {
        importGemini.disabled = false;
        importGemini.textContent = original;
        alert(error?.message || 'The reviewed Gemini report was not imported.');
      }
      return;
    }
    if (recordGoogleAi) {
      const query = recordGoogleAi.dataset.queryV10100 || '';
      const searchUrl = recordGoogleAi.dataset.searchUrlV10100 || '';
      const answerExcerpt = window.prompt('Paste only the Google AI answer text that is visibly shown for this exact query. Cancel to leave it unchanged.', '');
      if (!answerExcerpt?.trim()) return;
      const sourceUrl = window.prompt('Paste the exact cited source URL shown in the Google AI answer. If no separate citation is visible, keep the repeatable Google Search URL.', searchUrl) || searchUrl;
      const sourceTitle = window.prompt('Visible cited source title (optional):', `Google AI answer · ${query}`) || `Google AI answer · ${query}`;
      const original = recordGoogleAi.textContent;
      recordGoogleAi.disabled = true;
      recordGoogleAi.textContent = 'Recording observed answer…';
      try {
        const response = await chrome.runtime.sendMessage({ type:'record-google-ai-answer-v10100', leadId, query, searchUrl, sourceUrl, sourceTitle, answerExcerpt });
        if (!response?.ok) throw new Error(response?.error || 'The visible Google AI answer was not recorded.');
        currentFingerprint = '';
        await load(true);
        setActiveTabV11Ia('search-proof');
      } catch (error) {
        recordGoogleAi.disabled = false;
        recordGoogleAi.textContent = original;
        alert(error?.message || 'The visible Google AI answer was not recorded.');
      }
      return;
    }
    if (groundSearch) {
      const original = groundSearch.textContent;
      groundSearch.disabled = true;
      groundSearch.textContent = 'Collecting Search + Maps sources…';
      try {
        const response = await chrome.runtime.sendMessage({
          type:'generate-search-evidence-v9100',
          leadId,
          queries:searchProofQueriesV9900(currentPayload?.item || {})
        });
        if (!response?.ok) throw new Error(response?.error || 'The cited competitor brief was not generated.');
        currentFingerprint = '';
        await load(true);
        setActiveTabV11Ia('search-proof');
      } catch (error) {
        groundSearch.disabled = false;
        groundSearch.textContent = original;
        alert(error?.message || 'The cited competitor brief was not generated.');
      }
      return;
    }
    if (copy) {
      const target = document.getElementById(copy.dataset.copyTargetV9670 || '');
      const original = copy.textContent;
      try {
        await navigator.clipboard.writeText(target?.textContent || '');
        copy.textContent = 'Copied';
      } catch (_) {
        copy.textContent = 'Copy failed';
      }
      window.setTimeout(() => { copy.textContent = original; }, 1800);
      return;
    }
    const button = generate || complete;
    const original = button.textContent;
    const feedback = app.querySelector('[data-growth-plan-feedback-v9670]');
    button.disabled = true;
    try {
      if (generate) {
        const host = generate.closest('.growth-plan-builder-v9670');
        const horizonDays = Number(host?.querySelector('[data-growth-horizon-v9670]')?.value || 30);
        const startDay = Number(host?.querySelector('[data-growth-start-day-v9670]')?.value || 1);
        button.textContent = 'Generating one selected window…';
        if (feedback) feedback.textContent = 'The saved AI provider is creating one evidence-bound plan. No other lead or window is queued.';
        const response = await chrome.runtime.sendMessage({ type:'generate-growth-campaign-v9670', leadId, horizonDays, startDay });
        if (!response?.ok) throw new Error(response?.error || 'The selected growth window was not generated.');
      } else {
        button.textContent = 'Recording checkpoint…';
        const response = await chrome.runtime.sendMessage({ type:'complete-growth-campaign-window-v9670', leadId });
        if (!response?.ok) throw new Error(response?.error || 'The growth window was not completed.');
      }
      currentFingerprint = '';
      await load(true);
      setActiveTabV11Ia('growth-plan');
    } catch (error) {
      button.disabled = false;
      button.textContent = original;
      if (feedback) { feedback.setAttribute('role', 'alert'); feedback.textContent = `❌ ${error?.message || error}`; }
    }
  });

  // ─── Standalone HTML export ────────────────────────────────────
  const exportScriptBaseV11Ia = (typeof exportInteractiveScriptV817 === 'function') ? exportInteractiveScriptV817 : null;
  if (exportScriptBaseV11Ia) {
    exportInteractiveScriptV817 = function exportInteractiveScriptV11Ia() {
      const base = exportScriptBaseV11Ia();
      const extension = String.raw`
(function installDossierV11IaTabsStandalone(){
  var TAB_IDS=['overview','findings','lead-pack','schema','sales-pitch','search-proof','implementation','growth-plan','evidence'];
  var DEFAULT_TAB='overview';
  function setActiveTab(id){
    if(TAB_IDS.indexOf(id)<0) id=DEFAULT_TAB;
    try{ sessionStorage.setItem('dossierV11IaActiveTab', id); }catch(_){}
    var bar=document.getElementById('dossierTabBarV11Ia');
    if(bar){
      var btns=bar.querySelectorAll('.dossier-v11-ia-tab');
      for(var i=0;i<btns.length;i++){
        var matches=btns[i].getAttribute('data-tab-id-v11-ia')===id;
        if(matches) btns[i].classList.add('is-active'); else btns[i].classList.remove('is-active');
        btns[i].setAttribute('aria-selected', matches?'true':'false');
      }
    }
    var panels=document.querySelectorAll('[data-tab-panel-v11-ia]');
    for(var j=0;j<panels.length;j++){
      panels[j].hidden = panels[j].getAttribute('data-tab-panel-v11-ia')!==id;
    }
  }
  function initialTab(){
    try{ var s=sessionStorage.getItem('dossierV11IaActiveTab'); if(s&&TAB_IDS.indexOf(s)>=0) return s; }catch(_){}
    return DEFAULT_TAB;
  }
  document.addEventListener('click', function(event){
    var copyButton=event.target.closest('[data-copy-target-v9670]');
    if(copyButton){
      event.preventDefault();
      var copyNode=document.getElementById(copyButton.getAttribute('data-copy-target-v9670')||'');
      var original=copyButton.textContent;
      var text=copyNode?copyNode.textContent:'';
      if(navigator.clipboard&&navigator.clipboard.writeText){
        navigator.clipboard.writeText(text).then(function(){copyButton.textContent='Copied';},function(){copyButton.textContent='Copy failed';});
      }else{
        var area=document.createElement('textarea');area.value=text;document.body.appendChild(area);area.select();
        try{document.execCommand('copy');copyButton.textContent='Copied';}catch(_){copyButton.textContent='Copy failed';}area.remove();
      }
      setTimeout(function(){copyButton.textContent=original;},1800);
      return;
    }
    var target=event.target.closest('[data-tab-id-v11-ia], [data-jump-tab-v11-ia]');
    if(!target) return;
    event.preventDefault();
    var id=target.getAttribute('data-tab-id-v11-ia')||target.getAttribute('data-jump-tab-v11-ia');
    if(id) setActiveTab(id);
  });
  setActiveTab(initialTab());
})();
`;
      return base + '\n' + extension;
    };
  }
})();

// ═══════════════════════════════════════════════════════════════
// v9.6.3.0 — Unified SaaS dossier presentation
//
// The extension and hosted workspace now share the same presentation
// contract: identity, executive summary, four truth-labelled scores,
// priority findings, growth commands, competitors, evidence and delivery.
// This final wrapper only adds the premium presentation layer. Every legacy
// section and action remains mounted inside the existing v11 tab shell.
// ═══════════════════════════════════════════════════════════════
(function installUnifiedDossierPresentationV9620() {
  const escV9620 = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const firstNumberV9620 = (...values) => {
    const found = values
      .filter((value) => value !== null && value !== undefined && value !== '')
      .map((value) => Number(value))
      .find((value) => Number.isFinite(value));
    return Number.isFinite(found) ? Math.max(0, Math.min(100, Math.round(found))) : null;
  };
  const truthLabelV9620 = (state) => String(state || 'not-measured').replaceAll('-', ' ');
  const scoreToneV9620 = (value) => value == null ? 'unknown' : value >= 70 ? 'good' : value >= 50 ? 'warn' : 'risk';
  const scoreCardV9620 = (score) => `
    <article class="dossier-v12-score dossier-v12-score--${scoreToneV9620(score.value)}">
      <strong>${score.value == null ? '—' : escV9620(score.value)}</strong>
      <div><h3>${escV9620(score.label)}</h3><span class="dossier-v12-truth dossier-v12-truth--${escV9620(score.evidenceState)}">${escV9620(truthLabelV9620(score.evidenceState))}</span></div>
    </article>`;

  function findingsV9620(item = {}) {
    const rows = [];
    const push = (pillar, tone, values = []) => (Array.isArray(values) ? values : []).forEach((detail) => {
      if (detail && rows.length < 10) rows.push({ pillar, tone, detail: String(detail) });
    });
    push('Website', 'risk', item?.seoAudit?.issues);
    push('Performance', 'risk', item?.pageSpeed?.issues);
    push('Google profile', 'warn', (item?.gbpAudit?.missingFields || []).map((field) => `Missing: ${field}`));
    push('Local visibility', 'warn', item?.localSeoAudit?.issues);
    push('Opportunity', 'info', item?.opportunityScore?.reasons);
    return rows;
  }

  function commandsV9620(item = {}, workflow = {}) {
    const rows = [];
    if (workflow?.nextAction) rows.push({ priority:'P0', title:workflow.nextAction, rationale:workflow.nextActionDate ? `Planned for ${workflow.nextActionDate}.` : 'Recorded as the next operator action.' });
    (item?.seoAudit?.issues || []).slice(0, 2).forEach((issue, index) => rows.push({ priority:index ? 'P1' : 'P0', title:`Repair website gap ${index + 1}`, rationale:String(issue) }));
    (item?.opportunityScore?.reasons || []).slice(0, 3).forEach((reason, index) => rows.push({ priority:index ? 'P2' : 'P1', title:`Growth command ${index + 1}`, rationale:String(reason) }));
    if (!rows.length) rows.push({ priority:'P0', title:'Complete the first evidence scan', rationale:'Capture Maps or website evidence before generating implementation claims.' });
    return rows.slice(0, 6);
  }

  function buildUnifiedDossierPresentationV9620(payload = {}) {
    const item = payload?.item || {};
    const maps = mapsFactsV9182(item);
    const scan = item?.scanMeta || {};
    const workflow = item?.workflow || payload?.workflow || {};
    const final = item?.clientVisibilityReview?.aiFinalReview || {};
    const finalContent = final?.content || final?.result || {};
    const opportunity = firstNumberV9620(item?.opportunityScore?.score);
    const website = firstNumberV9620(item?.seoAudit?.score);
    const local = firstNumberV9620(item?.localSeoAudit?.score, item?.localSeoAudit?.readinessScore, item?.gbpAudit?.score != null ? Number(item.gbpAudit.score) * 20 : null);
    const pageMeasured = item?.pageSpeed?.mobileScore != null;
    const localObserved = Boolean(maps.mapsUrl || maps.address || item?.gbpAudit);
    const sources = Array.isArray(scan?.sources) ? scan.sources : [];
    const competitors = Array.isArray(item?.competitorData?.competitors) ? item.competitorData.competitors : [];
    const pages = Array.isArray(item?.pageCrawl) ? item.pageCrawl : (item?.seoAudit?.raw?.pageCrawl || []);
    const contacts = Array.isArray(item?.contacts) ? item.contacts : (item?.seoAudit?.raw?.contacts || []);
    const preflight = item?.preflight || item?.seoAudit?.raw?.preflight || null;
    const registry = item?.registryEvidence || null;
    const summary = String(
      finalContent?.executiveSummary ||
      finalContent?.summary ||
      item?.clientVisibilityReview?.summary ||
      scan?.claimRules ||
      'This dossier combines captured business facts, website checks, workflow state and generated deliverables without upgrading missing data into measured results.'
    );
    return {
      schemaVersion:'2.0',
      identity:{
        name:String(maps.name || item?.name || 'Unnamed business'),
        category:String(maps.category || item?.category || 'Category not captured'),
        market:String(maps.address || item?.city || 'Market not captured'),
        address:String(maps.address || ''),
        phone:String(maps.phone || ''),
        hours:String(maps.hours || ''),
        mapsWebsite:String(maps.mapsWebsite || ''),
        suggestedWebsite:String(maps.suggestedWebsite || ''),
        website:String(maps.mapsWebsite || maps.suggestedWebsite || item?.seoAudit?.url || ''),
        rating:maps.rating, reviewCount:maps.reviewCount, mapsUrl:String(maps.mapsUrl || ''),
        primaryGoal:String(workflow?.nextAction || 'Turn the strongest evidence into the next approved growth move.')
      },
      headline:String(finalContent?.headline || finalContent?.title || `${item?.name || 'This business'} has a clearer path from diagnosis to implementation.`),
      executiveSummary:summary,
      scores:[
        { key:'visibility', label:item?.opportunityScore?.provisional ? 'Provisional priority' : 'Lead priority', value:opportunity, evidenceState:opportunity == null ? 'not-measured' : 'calculated' },
        { key:'website', label:'Website', value:website, evidenceState:website == null ? 'not-measured' : 'calculated' },
        { key:'local', label:'Local', value:local, evidenceState:local == null ? (localObserved ? 'observed' : 'not-measured') : 'calculated' },
        { key:'authority', label:'Authority', value:null, evidenceState:'not-measured' }
      ],
      findings:findingsV9620(item),
      commands:commandsV9620(item, workflow),
      competitors:competitors.slice(0, 6),
      evidence:[
        { label:'Google Maps fields', value:String([maps.address,maps.phone,maps.hours,maps.mapsWebsite,maps.rating,maps.reviewCount].filter((value) => value !== null && value !== undefined && String(value).trim()).length), evidenceState:(maps.address || maps.phone || maps.hours || maps.mapsWebsite || maps.rating != null || maps.reviewCount != null) ? 'observed' : 'not-measured' },
        { label:'Captured sources', value:String(sources.length), evidenceState:sources.length ? 'observed' : 'not-measured' },
        { label:'Public pages inspected', value:pages.length ? `${pages.length}/5` : 'Not measured', evidenceState:pages.length ? 'observed' : 'not-measured' },
        { label:'Public contacts found', value:contacts.length ? String(contacts.length) : 'None observed', evidenceState:contacts.length ? 'observed' : 'not-measured' },
        { label:'Mobile PageSpeed', value:pageMeasured ? `${item.pageSpeed.mobileScore}/100` : 'Not measured', evidenceState:pageMeasured ? 'measured' : 'not-measured' },
        { label:'Final AI Client Review', value:String(final?.status || 'not requested'), evidenceState:final?.status === 'complete' ? 'calculated' : 'not-measured' }
      ],
      preflight,
      pages:pages.slice(0, 5),
      contacts:contacts.slice(0, 20),
      registry,
      coverage:{ percent:item?.opportunityScore?.coveragePercent ?? null, confidence:item?.opportunityScore?.confidence || scan?.confidence || 'low', missing:item?.opportunityScore?.missingDimensions || [] },
      delivery:{
        strategyStatus:String(final?.status === 'complete' ? 'review-ready' : 'draft'),
        websiteStatus:String(item?.clientVisibilityReview?.aiImplementationBrief?.status || 'not-started'),
        deliverableCount:(payload?.jobs || []).filter((job) => job?.status === 'complete').length
      }
    };
  }

  function renderUnifiedDossierV9620(payload = {}) {
    app.querySelector('[data-dossier-v12-cover]')?.remove();
    const shell = app.querySelector('.dossier-v11-ia-shell');
    if (!shell) return;
    const dossier = buildUnifiedDossierPresentationV9620(payload);
    const cover = document.createElement('section');
    cover.className = 'dossier-v12-shell';
    cover.dataset.dossierV12Cover = 'true';
    cover.dataset.dossierPresentationSchema = dossier.schemaVersion;
    const topFindings = dossier.findings.slice(0, 4);
    const firstCommand = dossier.commands[0];
    const pageRows = dossier.pages.map((page) => `<li><span>${escV9620(page.role || 'page')}</span><a href="${escV9620(page.finalUrl || page.requestedUrl || '#')}" target="_blank" rel="noreferrer">${escV9620(page.title || page.finalUrl || 'Inspected page')}</a><small>${escV9620(page.cms || dossier.preflight?.cms || 'CMS not detected')} · ${escV9620(page.indexability || 'indexability unknown')}</small></li>`).join('');
    const contactRows = dossier.contacts.map((contact) => `<li><span>${escV9620(contact.kind || 'contact')}</span><strong>${escV9620(contact.value || '')}</strong><small>${escV9620(contact.label || 'Observed public contact')} · ${escV9620(contact.scope || 'ownership unknown')}</small><a href="${escV9620(contact.sourceUrl || '#')}" target="_blank" rel="noreferrer">Source ↗</a></li>`).join('');
    cover.innerHTML = `
      <section class="dossier-v12-cover">
        <div class="dossier-v12-cover-copy">
          <p class="dossier-v12-eyebrow">UNIFIED GROWTH DOSSIER · SCHEMA ${escV9620(dossier.schemaVersion)}</p>
          <h1>${escV9620(dossier.identity.name)}</h1>
          <p class="dossier-v12-identity">${escV9620(dossier.identity.category)} · ${escV9620(dossier.identity.market)}</p>
          <p class="dossier-v12-identity"><b>Maps phone:</b> ${escV9620(dossier.identity.phone || 'Not observed')} · <b>Working hours:</b> ${escV9620(dossier.identity.hours || 'Not observed')} · <b>Website:</b> ${escV9620(dossier.identity.website || 'Not observed')}</p>
          <div class="dossier-v12-decision"><span>Primary growth decision</span><strong>${escV9620(dossier.identity.primaryGoal)}</strong></div>
        </div>
        <aside class="dossier-v12-delivery"><span>Delivery state</span><strong>${escV9620(dossier.delivery.deliverableCount)}</strong><small>completed deliverables</small><i>${escV9620(dossier.delivery.strategyStatus)} strategy · ${escV9620(dossier.delivery.websiteStatus)} implementation</i></aside>
      </section>
      <section class="dossier-v12-scores">${dossier.scores.map(scoreCardV9620).join('')}</section>
      <section class="dossier-v13-reader-guide" data-dossier-reader-guide-v1280="true">
        <div><p class="dossier-v12-eyebrow">HOW TO READ THIS DOSSIER</p><h2>Every section uses the same evidence language</h2><p>Read from facts → comparison → opportunity → action. The dossier never upgrades missing evidence into a measured result.</p></div>
        <div class="dossier-v13-state-grid">
          <span><b>Observed</b><small>Read directly from Maps, Google results or a public page.</small></span>
          <span><b>Calculated</b><small>Derived only from captured evidence.</small></span>
          <span><b>Hypothesis</b><small>A recommended direction to test, not a result.</small></span>
          <span><b>Not measured</b><small>Requires a dated source/provider or owner data.</small></span>
        </div>
      </section>
      <section class="dossier-v12-summary dossier-v12-maps-snapshot-v9182" data-dossier-purpose-v1280="identity">
        <div><p class="dossier-v12-eyebrow">GOOGLE MAPS PROFILE · OBSERVED BUSINESS FACTS</p><h2>Start with the facts customers can actually see</h2>
          <p><b>Category:</b> ${escV9620(dossier.identity.category || 'Not observed')}<br><b>Address:</b> ${escV9620(dossier.identity.address || 'Not observed')}<br><b>Phone:</b> ${escV9620(dossier.identity.phone || 'Not observed')}<br><b>Working hours:</b> ${escV9620(dossier.identity.hours || 'Not observed')}<br><b>Website on Maps:</b> ${escV9620(dossier.identity.mapsWebsite || 'Not listed on Maps')}<br><b>Likely owned website:</b> ${escV9620(dossier.identity.suggestedWebsite || 'Not found')}<br><b>Rating:</b> ${escV9620(dossier.identity.rating ?? 'Not observed')}<br><b>Reviews:</b> ${escV9620(dossier.identity.reviewCount ?? 'Not observed')}</p>
          ${dossier.identity.mapsUrl ? `<a class="dossier-v12-registry-link" href="${escV9620(dossier.identity.mapsUrl)}" target="_blank" rel="noreferrer">Open captured Google Maps profile ↗</a>` : ''}
        </div><dl><div><dt>What this answers</dt><dd>Who the business is, what category Google shows, and which local facts are visible right now.</dd></div><div><dt>Next use</dt><dd>Category + city become the input for competitor and Google-result research.</dd></div></dl>
      </section>
      <section class="dossier-v12-summary" data-dossier-purpose-v1280="summary">
        <div><p class="dossier-v12-eyebrow">EXECUTIVE SUMMARY · WHAT MATTERS FIRST</p><h2>${escV9620(dossier.headline)}</h2><p>${escV9620(dossier.executiveSummary)}</p></div>
        <dl><div><dt>Findings</dt><dd>${dossier.findings.length}</dd></div><div><dt>Commands</dt><dd>${dossier.commands.length}</dd></div><div><dt>Evidence records</dt><dd>${dossier.evidence.length}</dd></div></dl>
      </section>
      <section class="dossier-v12-snapshot" data-dossier-purpose-v1280="priorities">
        <article>
          <p class="dossier-v12-eyebrow">BIGGEST GROWTH LEAKS</p>
          <h2>What the current evidence says.</h2>
          <div class="dossier-v12-finding-list">${topFindings.length ? topFindings.map((finding, index) => `<div><span>0${index + 1}</span><p><small>${escV9620(finding.pillar)} · ${escV9620(finding.tone)}</small><strong>${escV9620(finding.detail)}</strong></p></div>`).join('') : '<p class="empty">Run the first scan to populate evidence-led findings.</p>'}</div>
          <button type="button" class="dossier-v12-text-action" data-unified-dossier-tab-v9620="findings">Open full diagnosis →</button>
        </article>
        <article class="dossier-v12-next">
          <p class="dossier-v12-eyebrow">NEXT BEST MOVE</p>
          <h2>${escV9620(firstCommand?.title || 'Complete the first scan')}</h2>
          <p>${escV9620(firstCommand?.rationale || 'Capture evidence before implementation.')}</p>
          <span>${escV9620(firstCommand?.priority || 'P0')} · ${dossier.commands.length} ordered commands</span>
          <button type="button" class="dossier-v12-text-action" data-unified-dossier-tab-v9620="lead-pack">Open operational lead pack →</button>
        </article>
      </section>
      <section class="dossier-v12-evidence-first" data-dossier-purpose-v1280="evidence">
        <header><div><p class="dossier-v12-eyebrow">PRE-FLIGHT &amp; CONTACT EVIDENCE · SOURCE-BOUND</p><h2>What was actually inspected and where it came from</h2><p class="dossier-v13-section-help">Use this section to separate observed public facts from assumptions. Missing data stays missing rather than being guessed.</p></div><span>${escV9620(dossier.coverage.percent ?? '—')}% coverage · ${escV9620(dossier.coverage.confidence)} confidence</span></header>
        <div class="dossier-v12-evidence-grid">
          <article><h3>Public website pages</h3><p>${dossier.preflight ? `${escV9620(dossier.preflight.cms || 'CMS not detected')} · ${dossier.preflight.https ? 'HTTPS' : 'HTTP'} · robots ${escV9620(dossier.preflight.robotsStatus || 'unknown')} · sitemap ${escV9620(dossier.preflight.sitemapStatus || 'unknown')}` : 'No website pre-flight was completed.'}</p><ol>${pageRows || '<li><small>No public page evidence captured.</small></li>'}</ol></article>
          <article><h3>Source-linked business contacts</h3><p>Only observed public values are shown. Unknown ownership is never upgraded into a manager/direct-contact claim.</p><ol>${contactRows || '<li><small>No public email or click-to-call number was observed on the inspected pages.</small></li>'}</ol></article>
        </div>
      </section>`;
    app.insertBefore(cover, shell);
    shell.dataset.dossierV12Unified = 'true';
    leadTitle.textContent = `${dossier.identity.name} — Unified growth dossier`;
  }

  const renderV9620Base = render;
  render = function renderUnifiedDossierPresentationV9620(payload) {
    renderV9620Base(payload);
    renderUnifiedDossierV9620(payload);
  };

  app.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-unified-dossier-tab-v9620]');
    if (!trigger) return;
    event.preventDefault();
    const id = trigger.dataset.unifiedDossierTabV9620;
    const tab = app.querySelector(`.dossier-v11-ia-tab[data-tab-id-v11-ia="${CSS.escape(id)}"]`);
    tab?.click();
    app.querySelector('.dossier-v11-ia-shell')?.scrollIntoView({ behavior:'smooth', block:'start' });
  });
})();
const localOsLinkV9640 = document.getElementById('openHostedSaasV9620');
if (localOsLinkV9640) {
  chrome.storage.local.get('growthOsLocalUrlV9640').then((stored) => {
    const raw = String(stored?.growthOsLocalUrlV9640 || localOsLinkV9640.href || 'http://127.0.0.1:4173/app');
    const target = new URL(raw);
    target.searchParams.set('source', 'extension');
    target.searchParams.set('view', 'dossier');
    target.searchParams.set('extensionId', chrome.runtime.id);
    localOsLinkV9640.href = target.toString();
  }).catch(() => {});
}

// ═══════════════════════════════════════════════════════════════
// Phase 10F — phone-first Scout operator studio.
// Adds mobile-first AI / keyword / authority workspaces above the existing
// evidence-preserving dossier. No measured metric is fabricated: keyword
// targets are hypotheses until a dated provider/first-party record exists,
// and backlink opportunities remain research candidates until manually
// qualified and independently observed live.
// ═══════════════════════════════════════════════════════════════
;(() => {
  'use strict';
  const VERSION_V10F = '10F-phone-operator-v1';
  const ACTIVE_KEY_V10F = 'scoutDossierPrimaryTabV10F';
  let latestPayloadV10F = null;

  const escV10F = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cleanV10F = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
  const arrV10F = (value) => Array.isArray(value) ? value : [];
  const planV10F = (payload = latestPayloadV10F) => payload?.item?.growthCampaignPlanV9670?.plan || null;
  const finalV10F = (payload = latestPayloadV10F) => payload?.item?.clientVisibilityReview?.aiFinalReview || {};

  function shellV10F() { return app.querySelector('.dossier-v11-ia-shell'); }
  function barV10F() { return shellV10F()?.querySelector('.dossier-v11-ia-tab-bar'); }

  function ensureTabV10F(id, label, beforeId = '') {
    const shell = shellV10F();
    const bar = barV10F();
    if (!shell || !bar) return null;
    let button = bar.querySelector(`[data-scout-tab-v10f="${id}"]`);
    let panel = shell.querySelector(`[data-scout-panel-v10f="${id}"]`);
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'dossier-v11-ia-tab scout-primary-tab-v10f';
      button.dataset.scoutTabV10f = id;
      button.dataset.tabIdV11Ia = `scout-${id}`;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-selected', 'false');
      button.textContent = label;
      const before = beforeId ? bar.querySelector(`[data-tab-id-v11-ia="${beforeId}"]`) : null;
      if (before) bar.insertBefore(button, before); else bar.appendChild(button);
    }
    if (!panel) {
      panel = document.createElement('section');
      panel.className = 'dossier-v11-ia-tab-panel scout-primary-panel-v10f';
      panel.dataset.scoutPanelV10f = id;
      panel.dataset.tabPanelV11Ia = `scout-${id}`;
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-label', label);
      panel.hidden = true;
      shell.appendChild(panel);
    }
    return { button, panel };
  }

  function activateV10F(id) {
    const shell = shellV10F();
    const bar = barV10F();
    if (!shell || !bar) return;
    bar.querySelectorAll('.dossier-v11-ia-tab').forEach((button) => {
      const own = button.dataset.scoutTabV10f === id;
      const mapped = !button.dataset.scoutTabV10f && button.dataset.tabIdV11Ia === id;
      const active = own || mapped;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    shell.querySelectorAll('.dossier-v11-ia-tab-panel').forEach((panel) => {
      const own = panel.dataset.scoutPanelV10f === id;
      const mapped = !panel.dataset.scoutPanelV10f && panel.dataset.tabPanelV11Ia === id;
      panel.hidden = !(own || mapped);
    });
    try { sessionStorage.setItem(ACTIVE_KEY_V10F, id); } catch (_) {}
    const activeButton = bar.querySelector(`[data-scout-tab-v10f="${id}"]`) || bar.querySelector(`[data-tab-id-v11-ia="${id}"]`);
    requestAnimationFrame(() => activeButton?.scrollIntoView?.({ behavior:'smooth', block:'nearest', inline:'center' }));
  }

  function aiMarkupV10F(payload = {}) {
    const final = finalV10F(payload);
    const status = String(final?.status || 'not-requested');
    const content = final?.content || final?.result || {};
    const complete = status === 'complete';
    const busy = ['running','queued','awaiting-ai','direct-ready-v9597','direct-waiting-ai-v9597'].includes(status);
    const priorities = arrV10F(content?.priorityActions).slice(0, 8);
    const exclusions = arrV10F(content?.evidenceExclusions).slice(0, 6);
    const statusLabel = complete ? 'Review complete' : busy ? 'Review in progress' : status === 'not-configured' ? 'AI connection needed' : 'Ready when you are';
    return `<section class="scout-studio-v10f scout-ai-studio-v10f">
      <header class="scout-studio-head-v10f"><div><p class="dossier-v11-ia-eyebrow">SCOUT AI · LOCKED BUSINESS EVIDENCE</p><h2>Understand the scan before creating work</h2><p>Final AI Review uses the saved scan as its evidence boundary. It may recommend and draft; it may not invent rankings, traffic, keyword volume, backlinks, reviews or business facts.</p></div><span class="scout-status-v10f scout-status-v10f--${complete ? 'ready' : busy ? 'active' : 'idle'}">${escV10F(statusLabel)}</span></header>
      <div class="scout-action-row-v10f">
        <button type="button" class="mini-btn scout-primary-action-v10f" data-scout-run-review-v10f ${busy ? 'disabled' : ''}>${complete ? 'Re-run Final AI Review' : status === 'error' || status === 'cancelled' || status === 'paused' ? 'Retry Final AI Review' : 'Run Final AI Review'}</button>
        <button type="button" class="mini-btn" data-scout-open-controls-v10f>AI connection / Controls</button>
        <span data-scout-ai-profile-v10f>Checking Scout AI…</span>
      </div>
      ${complete ? `<article class="scout-ai-result-v10f"><h3>${escV10F(content?.headline || 'Final business review')}</h3><p>${escV10F(content?.executiveSummary || '')}</p>${priorities.length ? `<h4>What to do first</h4><ol>${priorities.map((entry) => `<li><b>${escV10F(entry?.title || 'Priority')}</b><span>${escV10F(entry?.why || '')}</span><small>${escV10F(entry?.action || entry?.instruction || '')}</small></li>`).join('')}</ol>` : ''}${exclusions.length ? `<details><summary>Evidence exclusions</summary><ul>${exclusions.map((entry) => `<li>${escV10F(entry)}</li>`).join('')}</ul></details>` : ''}</article>` : `<div class="scout-empty-v10f"><b>No completed Final AI Review yet.</b><span>You can still build a deterministic Growth Plan. Connect AI only when you want richer evidence-bound reasoning and drafts.</span></div>`}
    </section>`;
  }

  function measuredRunsV120(payload = {}) {
    return arrV10F(payload?.item?.visibilitySourceEvidenceV120).filter((run) => run?.status === 'complete' && run?.evidenceTier === 'measured');
  }

  function latestMeasuredV120(payload, module) {
    return measuredRunsV120(payload).find((run) => run?.module === module) || null;
  }

  function sourceSummaryV120(run = {}) {
    const out = run?.output || {};
    if (run?.module === 'keywords') return `${arrV10F(out.keywords).length} keyword rows`;
    if (run?.module === 'serp') return `${arrV10F(out.results).length} live SERP elements`;
    if (run?.module === 'localMarket') return `${arrV10F(out.businesses).length} Local Finder businesses`;
    if (run?.module === 'backlinks') return `${Number(out.backlinks ?? 0).toLocaleString()} backlinks · ${Number(out.referringDomains ?? 0).toLocaleString()} referring domains`;
    if (run?.module === 'aiVisibility') return `${arrV10F(out.references).length} AI Mode cited/reference URLs`;
    return 'Measured source result';
  }

  function sourcesMarkupV120(payload = {}) {
    const item = payload?.item || {};
    const runs = measuredRunsV120(payload).slice(0, 12);
    const seed = item?.keywordResearch?.seed || {};
    const query = cleanV10F(seed?.query || [item?.category, item?.address ? String(item.address).split(',')[0] : ''].filter(Boolean).join(' ') || item?.name || '');
    const location = cleanV10F(seed?.market || item?.address || '');
    const target = cleanV10F(item?.mapsWebsite || item?.suggestedWebsite || item?.seoAudit?.url || '');
    const language = cleanV10F(seed?.language || 'en') || 'en';
    return `<section class="scout-studio-v10f scout-sources-v120">
      <header class="scout-studio-head-v10f"><div><p class="dossier-v11-ia-eyebrow">SOURCES · MEASURE BEFORE CLAIMING</p><h2>Visibility evidence sources</h2><p>Run source-backed measurements for this business from the phone. A saved connection is only readiness; only a successful dated run is MEASURED evidence.</p></div><span class="scout-count-v10f">${runs.length} measured</span></header>
      <div class="scout-source-form-v120">
        <label>Query<input data-scout-source-query-v120 type="text" value="${escV10F(query)}" placeholder="Target search query"></label>
        <label>Location<input data-scout-source-location-v120 type="text" value="${escV10F(location)}" placeholder="City, country"></label>
        <label>Website / domain<input data-scout-source-target-v120 type="text" value="${escV10F(target)}" placeholder="example.com"></label>
        <label>Language<input data-scout-source-language-v120 type="text" value="${escV10F(language)}" maxlength="12"></label>
      </div>
      <div class="scout-action-row-v10f scout-source-actions-v120">
        <button type="button" class="mini-btn" data-scout-run-source-v120="keywords">Keywords + demand</button>
        <button type="button" class="mini-btn" data-scout-run-source-v120="serp">Live SERP</button>
        <button type="button" class="mini-btn" data-scout-run-source-v120="localMarket">Local Finder</button>
        <button type="button" class="mini-btn" data-scout-run-source-v120="backlinks">Backlink baseline</button>
        <button type="button" class="mini-btn" data-scout-run-source-v120="aiVisibility">Google AI Mode</button>
        <button type="button" class="mini-btn" data-scout-open-controls-v10f>Connections</button>
      </div>
      <p class="metric-truth-note-v9558" data-scout-source-status-v120>DataForSEO runs use the protected server connection. GSC/GA4 remain owner-authorized client sources in Controls.</p>
      ${runs.length ? `<div class="scout-table-v10f scout-source-results-v120">${runs.map((run, index) => `<article><div><span>${index + 1}</span><h3>${escV10F(run?.module || 'Source')}</h3></div><dl><div><dt>Evidence</dt><dd>MEASURED</dd></div><div><dt>Provider</dt><dd>${escV10F(run?.provider || 'Source')}</dd></div><div><dt>Measured</dt><dd>${escV10F(fmt(run?.measuredAt || run?.source?.completedAt || run?.localRecordedAt))}</dd></div><div><dt>Result</dt><dd>${escV10F(sourceSummaryV120(run))}</dd></div></dl></article>`).join('')}</div>` : `<div class="scout-empty-v10f"><b>No measured provider evidence for this business yet.</b><span>Public scan evidence still works. Connect DataForSEO only when measured demand, SERP, local, backlink or AI Mode evidence is useful.</span></div>`}
    </section>`;
  }

  function keywordRowsV10F(payload = {}) {
    const item = payload?.item || {};
    const plan = planV10F(payload);
    const rows = [];
    const seen = new Map();
    const push = (query, intent = '', destination = '', source = '', extra = {}) => {
      const q = cleanV10F(query);
      if (!q) return;
      const key=q.toLowerCase();
      const incoming={ query:q, intent:cleanV10F(intent) || 'Hypothesis', destination:cleanV10F(destination) || 'Choose after intent review', source, measuredDemand:null, measuredCpc:null, measuredDifficulty:null, clickOpportunity:Number.isFinite(Number(extra?.clickOpportunity)) ? Number(extra.clickOpportunity) : null, outgrowOpportunity:Number.isFinite(Number(extra?.outgrowOpportunity)) ? Number(extra.outgrowOpportunity) : null, buyerIntentScore:Number.isFinite(Number(extra?.buyerIntentScore)) ? Number(extra.buyerIntentScore) : null, competitorPressureScore:Number.isFinite(Number(extra?.competitorPressureScore)) ? Number(extra.competitorPressureScore) : null, serpOpeningScore:Number.isFinite(Number(extra?.serpOpeningScore)) ? Number(extra.serpOpeningScore) : null, researchAxis:cleanV10F(extra?.researchAxis || ''), top5Metrics:extra?.top5Metrics || extra?.top4Metrics || null, top4Metrics:extra?.top4Metrics || extra?.top5Metrics || null, clickOpportunityBasis:cleanV10F(extra?.clickOpportunityBasis || ''), hypothesisPriority:Number.isFinite(Number(extra?.hypothesisPriority)) ? Number(extra.hypothesisPriority) : null };
      const prior=seen.get(key);
      if(!prior){ seen.set(key,incoming); rows.push(incoming); }
      else {
        if(incoming.clickOpportunity!=null && (prior.clickOpportunity==null || incoming.clickOpportunity>prior.clickOpportunity)) prior.clickOpportunity=incoming.clickOpportunity;
        if(incoming.outgrowOpportunity!=null && (prior.outgrowOpportunity==null || incoming.outgrowOpportunity>prior.outgrowOpportunity)) prior.outgrowOpportunity=incoming.outgrowOpportunity;
        if(incoming.buyerIntentScore!=null && prior.buyerIntentScore==null) prior.buyerIntentScore=incoming.buyerIntentScore;
        if(incoming.competitorPressureScore!=null && prior.competitorPressureScore==null) prior.competitorPressureScore=incoming.competitorPressureScore;
        if(incoming.serpOpeningScore!=null && prior.serpOpeningScore==null) prior.serpOpeningScore=incoming.serpOpeningScore;
        if(incoming.top5Metrics && !prior.top5Metrics) prior.top5Metrics=incoming.top5Metrics; if(incoming.top4Metrics && !prior.top4Metrics) prior.top4Metrics=incoming.top4Metrics;
        if(incoming.clickOpportunityBasis && !prior.clickOpportunityBasis) prior.clickOpportunityBasis=incoming.clickOpportunityBasis;
        if(incoming.destination && prior.destination==='Choose after intent review') prior.destination=incoming.destination;
        if(source && !String(prior.source).includes(source)) prior.source=[prior.source,source].filter(Boolean).join(' + ');
      }
    };
    arrV10F(item?.zeroBudgetIntelligenceV1250?.keywordHypotheses).forEach((row) => push(row?.query,row?.intent,row?.recommendedAsset,'Internal crawler',row));
    arrV10F(plan?.contentIdeas).forEach((idea) => push(idea?.targetQuery, idea?.intent, idea?.title, 'Growth plan draft',idea));
    const seed = item?.keywordResearch?.seed || {};
    push(seed?.query, 'Operator research seed', item?.mapsWebsite || item?.suggestedWebsite || '', 'Saved keyword workspace');
    arrV10F(item?.searchEvidenceV9100?.queries).forEach((entry) => push(entry?.query || entry, entry?.intent, entry?.destination, 'Search evidence'));
    const measuredKeywords = new Map();
    arrV10F(latestMeasuredV120(payload, 'keywords')?.output?.keywords).forEach((entry) => {
      const key = cleanV10F(entry?.keyword).toLowerCase(); if (key) measuredKeywords.set(key, { volume:entry?.searchVolume ?? null, cpc:entry?.cpc ?? entry?.costPerClick ?? null, difficulty:entry?.keywordDifficulty ?? entry?.difficulty ?? null });
    });
    rows.forEach((row) => { const measured=measuredKeywords.get(row.query.toLowerCase()); if(measured){ row.measuredDemand=measured.volume; row.measuredCpc=measured.cpc; row.measuredDifficulty=measured.difficulty; } });
    return rows.sort((a,b) => {
      const ac=Number.isFinite(Number(a.measuredCpc)) ? Number(a.measuredCpc) : -1, bc=Number.isFinite(Number(b.measuredCpc)) ? Number(b.measuredCpc) : -1;
      if(ac!==bc) return bc-ac;
      return Number(b.outgrowOpportunity||0)-Number(a.outgrowOpportunity||0) || Number(b.clickOpportunity||0)-Number(a.clickOpportunity||0) || Number(b.hypothesisPriority||0)-Number(a.hypothesisPriority||0);
    }).slice(0, 40);
  }

  function keywordsMarkupV10F(payload = {}) {
    const rows = keywordRowsV10F(payload);
    const plan = planV10F(payload);
    return `<section class="scout-studio-v10f">
      <header class="scout-studio-head-v10f"><div><p class="dossier-v11-ia-eyebrow">KEYWORDS · INTENT → PAGE → CTA</p><h2>Keyword and content planning</h2><p>Highest opportunities are sorted by measured CPC when a provider exists; otherwise Scout uses Outgrow Opportunity, which combines buyer intent, local relevance, target absence, competitor pressure and the observed first-five SERP opening. These are planning metrics, not measured volume, CPC, CTR, difficulty or a ranking forecast.</p></div><span class="scout-count-v10f">${rows.length} targets</span></header>
      <div class="scout-action-row-v10f"><button type="button" class="mini-btn scout-primary-action-v10f" data-scout-generate-plan-v10f>${plan ? 'Regenerate 30-day draft pack' : 'Generate 30-day draft pack'}</button><button type="button" class="mini-btn" data-scout-copy-keywords-v10f ${rows.length ? '' : 'disabled'}>Copy keyword list</button><button type="button" class="mini-btn" data-scout-open-search-proof-v10f>Open Search Proof</button></div>
      ${rows.length ? `<div class="scout-table-v10f">${rows.map((row, index) => `<article><div><span>${index + 1}</span><h3>${escV10F(row.query)}</h3></div><dl><div><dt>Intent</dt><dd>${escV10F(row.intent)}</dd></div><div><dt>Destination / asset</dt><dd>${escV10F(row.destination)}</dd></div><div><dt>Source</dt><dd>${escV10F(row.source)}</dd></div><div><dt>Outgrow Opportunity</dt><dd>${row.outgrowOpportunity == null ? 'Not derived' : `${Number(row.outgrowOpportunity)}/100`}</dd></div><div><dt>Buyer intent</dt><dd>${row.buyerIntentScore == null ? 'Not derived' : `${Number(row.buyerIntentScore)}/100`}</dd></div><div><dt>SERP opening</dt><dd>${row.serpOpeningScore == null ? 'Not derived' : `${Number(row.serpOpeningScore)}/100`}</dd></div><div><dt>Competitor pressure</dt><dd>${row.competitorPressureScore == null ? 'Not derived' : `${Number(row.competitorPressureScore)}/100`}</dd></div><div><dt>Top-5 evidence</dt><dd>${(row.top5Metrics||row.top4Metrics)?.observed ? `${Number((row.top5Metrics||row.top4Metrics).resultCount||0)} rows · target ${(row.top5Metrics||row.top4Metrics).targetObserved?'observed':'not observed'} · ${Number((row.top5Metrics||row.top4Metrics).aggregatorCount||0)} aggregator` : 'Not captured yet'}</dd></div><div><dt>Click Opportunity</dt><dd>${row.clickOpportunity == null ? 'Not derived' : `${Number(row.clickOpportunity)}/100`}${row.clickOpportunityBasis ? `<small>${escV10F(row.clickOpportunityBasis)}</small>` : ''}</dd></div><div><dt>Measured demand</dt><dd>${row.measuredDemand == null ? 'Not measured for this exact query' : `${Number(row.measuredDemand).toLocaleString()} / month`}</dd></div><div><dt>Measured CPC</dt><dd>${row.measuredCpc == null ? 'Not measured' : escV10F(row.measuredCpc)}</dd></div><div><dt>Measured difficulty</dt><dd>${row.measuredDifficulty == null ? 'Not measured' : escV10F(row.measuredDifficulty)}</dd></div></dl><a href="https://www.google.com/search?q=${encodeURIComponent(row.query)}" target="_blank" rel="noreferrer">Inspect live search ↗</a></article>`).join('')}</div>` : `<div class="scout-empty-v10f"><b>No keyword targets yet.</b><span>Generate a Growth Plan or save a keyword research seed. Scout will not invent search-volume numbers.</span></div>`}
      <pre id="scoutKeywordCopyV10F" class="copy-payload-v9670">${escV10F(rows.map((row) => `${row.query}\t${row.intent}\t${row.destination}`).join('\n'))}</pre>
    </section>`;
  }

  function outreachDraftV10F(entry = {}, businessName = 'the business') {
    const angle = cleanV10F(entry?.pitchAngle || 'a useful source-backed contribution');
    const asset = cleanV10F(entry?.targetAsset || 'the most relevant approved page');
    return `Subject: Possible useful contribution for [Publisher]\n\nHi [Name],\n\nI’m working with ${businessName}. I found [Publisher] while researching this topic and wanted to ask whether a genuinely useful contribution would fit your audience.\n\nPossible angle: ${angle}\n\nIf relevant, we can prepare a concise source-backed piece and point readers only to ${asset} where it genuinely adds context. No paid-link request, no guaranteed placement, and no unsupported claims.\n\nWould this be useful for you?\n\nBest,\n[Name]`;
  }

  function authorityMarkupV10F(payload = {}) {
    const item = payload?.item || {};
    const plan = planV10F(payload);
    const planRows = arrV10F(plan?.authorityResearch);
    const internalRows = arrV10F(item?.zeroBudgetIntelligenceV1250?.authorityPlan).map((row) => ({ opportunityType:row?.label || row?.type || 'Publisher candidate', searchQuery:row?.query || '', searchUrl:row?.url || '', pitchAngle:`Qualify ${row?.domain || 'this observed publisher'} first; then offer a genuinely useful source-backed contribution.`, targetAsset:'Most relevant approved page', placementRelevance:row?.placementRelevance ?? null, observedCandidateDomain:row?.domain || null, status:'research-candidate' }));
    const rows = (planRows.length ? planRows : internalRows).slice(0, 16);
    const backlinks = latestMeasuredV120(payload, 'backlinks');
    const backlinkBaseline = backlinks ? sourceSummaryV120(backlinks) : 'No measured backlink baseline yet';
    return `<section class="scout-studio-v10f">
      <header class="scout-studio-head-v10f"><div><p class="dossier-v11-ia-eyebrow">AUTHORITY · BACKLINK RESEARCH</p><h2>Find legitimate placements, then prepare the draft</h2><p>A search result is only a candidate. It becomes backlink evidence only after a real relevant publisher is qualified, the placement is live, and the exact source URL is observed.</p><small><b>Measured baseline:</b> ${escV10F(backlinkBaseline)}</small></div><span class="scout-count-v10f">${rows.length} research paths</span></header>
      <div class="scout-action-row-v10f"><button type="button" class="mini-btn scout-primary-action-v10f" data-scout-generate-plan-v10f>${plan ? 'Refresh authority draft pack' : 'Generate authority draft pack'}</button><button type="button" class="mini-btn" data-scout-copy-authority-v10f ${rows.length ? '' : 'disabled'}>Copy all outreach drafts</button></div>
      ${rows.length ? `<div class="scout-table-v10f scout-authority-grid-v10f">${rows.map((entry, index) => { const draft = outreachDraftV10F(entry, item?.name || 'the business'); return `<article><div><span>${index + 1}</span><h3>${escV10F(entry?.opportunityType || 'Publisher research')}</h3></div><p>${escV10F(entry?.pitchAngle || '')}</p><dl><div><dt>Search</dt><dd>${escV10F(entry?.searchQuery || '')}</dd></div><div><dt>Target asset</dt><dd>${escV10F(entry?.targetAsset || '')}</dd></div><div><dt>State</dt><dd>Research only · not a backlink</dd></div></dl><div class="scout-card-actions-v10f"><a href="${escV10F(entry?.searchUrl || `https://www.google.com/search?q=${encodeURIComponent(entry?.searchQuery || '')}`)}" target="_blank" rel="noreferrer">Find publishers ↗</a><button type="button" class="mini-btn" data-scout-copy-outreach-v10f="${index}">Copy outreach draft</button></div><pre id="scoutOutreachV10F-${index}" class="copy-payload-v9670">${escV10F(draft)}</pre></article>`; }).join('')}</div>` : `<div class="scout-empty-v10f"><b>No authority research paths yet.</b><span>Generate a Growth Plan. Scout will create search paths and approval-ready outreach templates without pretending a backlink already exists.</span></div>`}
      <pre id="scoutAuthorityCopyV10F" class="copy-payload-v9670">${escV10F(rows.map((entry) => outreachDraftV10F(entry, item?.name || 'the business')).join('\n\n---\n\n'))}</pre>
    </section>`;
  }

  function moreAnalysisV10F(payload = {}) {
    const overview = shellV10F()?.querySelector('[data-tab-panel-v11-ia="overview"]');
    if (!overview || overview.querySelector('[data-scout-more-analysis-v10f]')) return;
    const box = document.createElement('details');
    box.className = 'scout-more-analysis-v10f';
    box.dataset.scoutMoreAnalysisV10f = 'true';
    box.innerHTML = `<summary>More analysis</summary><div><button type="button" class="mini-btn" data-scout-jump-existing-v10f="findings">Audit findings</button><button type="button" class="mini-btn" data-scout-jump-existing-v10f="search-proof">Search Proof</button><button type="button" class="mini-btn" data-scout-jump-existing-v10f="lead-pack">Lead Pack</button><button type="button" class="mini-btn" data-scout-jump-existing-v10f="schema">Schema</button><button type="button" class="mini-btn" data-scout-jump-existing-v10f="sales-pitch">Sales Pitch</button></div>`;
    overview.appendChild(box);
  }

  function installV10F(payload = {}) {
    latestPayloadV10F = payload;
    const shell = shellV10F();
    if (!shell) return;
    shell.dataset.scoutPhoneOperatorVersion = VERSION_V10F;
    const ai = ensureTabV10F('ai', 'AI', 'search-proof');
    const sources = ensureTabV10F('sources', 'Sources', 'search-proof');
    const keywords = ensureTabV10F('keywords', 'Keywords', 'search-proof');
    const authority = ensureTabV10F('authority', 'Authority', 'implementation');
    if (ai?.panel) ai.panel.innerHTML = aiMarkupV10F(payload);
    if (sources?.panel) sources.panel.innerHTML = sourcesMarkupV120(payload);
    if (keywords?.panel) keywords.panel.innerHTML = keywordsMarkupV10F(payload);
    if (authority?.panel) authority.panel.innerHTML = authorityMarkupV10F(payload);

    const labels = {
      overview:'Business',
      'growth-plan':'Plan',
      implementation:'Actions',
      evidence:'Evidence',
      findings:'Audit',
      'lead-pack':'Lead Pack',
      'search-proof':'Search Proof'
    };
    Object.entries(labels).forEach(([id, label]) => {
      const btn = barV10F()?.querySelector(`[data-tab-id-v11-ia="${id}"]`);
      if (btn) btn.textContent = label;
    });
    moreAnalysisV10F(payload);

    let wanted = 'overview';
    try { wanted = sessionStorage.getItem(ACTIVE_KEY_V10F) || 'overview'; } catch (_) {}
    const valid = ['overview','ai','sources','keywords','authority','growth-plan','implementation','evidence','findings','lead-pack','search-proof','schema','sales-pitch'];
    activateV10F(valid.includes(wanted) ? wanted : 'overview');
    void refreshAiProfileV10F();
  }

  async function refreshAiProfileV10F() {
    const node = shellV10F()?.querySelector('[data-scout-ai-profile-v10f]');
    if (!node) return;
    try {
      const response = await chrome.runtime.sendMessage({ type:'get-scout-intelligence-profile-v4c' });
      const profile = response?.profile || {};
      node.textContent = profile.deviceAiEnabled
        ? `Scout AI ON · ${profile.legacyProvider || 'saved provider'}${profile.legacyModel ? ` · ${profile.legacyModel}` : ''}`
        : 'Scout AI optional · connect a provider in Controls';
      node.dataset.ready = profile.deviceAiEnabled ? 'true' : 'false';
    } catch (error) {
      node.textContent = `Scout AI status unavailable · ${error?.message || 'worker unavailable'}`;
    }
  }

  const baseRenderV10F = render;
  render = function renderScoutPhoneOperatorV10F(payload) {
    baseRenderV10F(payload);
    try { installV10F(payload); } catch (error) { console.warn('[Phase 10F Scout studio]', error?.message || error); }
  };

  app.addEventListener('click', async (event) => {
    const ownTab = event.target.closest('[data-scout-tab-v10f]');
    if (ownTab) { event.preventDefault(); activateV10F(ownTab.dataset.scoutTabV10f); return; }
    const normalTab = event.target.closest('.dossier-v11-ia-tab[data-tab-id-v11-ia]');
    if (normalTab && !normalTab.dataset.scoutTabV10f) {
      try { sessionStorage.setItem(ACTIVE_KEY_V10F, normalTab.dataset.tabIdV11Ia || 'overview'); } catch (_) {}
    }
    const existing = event.target.closest('[data-scout-jump-existing-v10f]');
    if (existing) { event.preventDefault(); activateV10F(existing.dataset.scoutJumpExistingV10f); return; }
    if (event.target.closest('[data-scout-open-search-proof-v10f]')) { event.preventDefault(); activateV10F('search-proof'); return; }

    const sourceRun = event.target.closest('[data-scout-run-source-v120]');
    if (sourceRun) {
      event.preventDefault();
      const statusNode = shellV10F()?.querySelector('[data-scout-source-status-v120]');
      const original = sourceRun.textContent;
      sourceRun.disabled = true; sourceRun.textContent = 'Running…';
      try {
        const root = sourceRun.closest('.scout-sources-v120');
        const response = await chrome.runtime.sendMessage({
          type:'run-visibility-research-v120', module:sourceRun.dataset.scoutRunSourceV120,
          clientKey:leadId,
          query:root?.querySelector('[data-scout-source-query-v120]')?.value.trim() || '',
          location:root?.querySelector('[data-scout-source-location-v120]')?.value.trim() || '',
          target:root?.querySelector('[data-scout-source-target-v120]')?.value.trim() || '',
          languageCode:root?.querySelector('[data-scout-source-language-v120]')?.value.trim() || 'en', depth:20
        });
        if (!response?.ok) throw new Error(response?.error || 'Source run failed.');
        if (statusNode) statusNode.textContent = `✓ ${response.run?.module || 'Source'} measured and attached to this business.`;
        location.reload();
      } catch (error) {
        if (statusNode) statusNode.textContent = `❌ ${error?.message || error}`;
      } finally { sourceRun.disabled=false; sourceRun.textContent=original; }
      return;
    }

    const copyOutreach = event.target.closest('[data-scout-copy-outreach-v10f]');
    if (copyOutreach) {
      event.preventDefault();
      const target = document.getElementById(`scoutOutreachV10F-${copyOutreach.dataset.scoutCopyOutreachV10f}`);
      if (target) { await navigator.clipboard.writeText(target.textContent || ''); copyOutreach.textContent = '✓ Copied'; setTimeout(() => copyOutreach.textContent = 'Copy outreach draft', 1000); }
      return;
    }
    if (event.target.closest('[data-scout-copy-keywords-v10f]')) {
      event.preventDefault();
      const target = document.getElementById('scoutKeywordCopyV10F');
      if (target) await navigator.clipboard.writeText(target.textContent || '');
      return;
    }
    if (event.target.closest('[data-scout-copy-authority-v10f]')) {
      event.preventDefault();
      const target = document.getElementById('scoutAuthorityCopyV10F');
      if (target) await navigator.clipboard.writeText(target.textContent || '');
      return;
    }
    if (event.target.closest('[data-scout-open-controls-v10f]')) {
      event.preventDefault();
      await chrome.tabs.create({ url:chrome.runtime.getURL('sidepanel.html?surface=mobile&tab=settings&focus=ai') });
      return;
    }
    const generate = event.target.closest('[data-scout-generate-plan-v10f]');
    if (generate) {
      event.preventDefault();
      const original = generate.textContent;
      generate.disabled = true; generate.textContent = 'Generating…';
      try {
        const response = await chrome.runtime.sendMessage({ type:'generate-growth-campaign-v9670', leadId, horizonDays:30, startDay:1 });
        if (!response?.ok) throw new Error(response?.error || 'Growth Plan generation failed.');
        currentFingerprint = ''; await load(true);
      } catch (error) {
        generate.disabled = false; generate.textContent = original;
        alert(error?.message || 'Growth Plan generation failed.');
      }
      return;
    }
    const runReview = event.target.closest('[data-scout-run-review-v10f]');
    if (runReview) {
      event.preventDefault();
      const original = runReview.textContent;
      runReview.disabled = true; runReview.textContent = 'Starting review…';
      try {
        const response = await chrome.runtime.sendMessage({ type:'start-selected-final-ai-review-v9598', leadId });
        if (!response?.ok) throw new Error(response?.error || 'Final AI Review could not start.');
        currentFingerprint = ''; await load(true);
      } catch (error) {
        runReview.disabled = false; runReview.textContent = original;
        alert(error?.message || 'Final AI Review could not start.');
      }
    }
  }, true);
})();


// ═══════════════════════════════════════════════════════════════
// rc.9 — Research & Creation action hub.
// Every not-yet-used capability remains visible from one lead dossier. The
// internal crawler is free/browser-observed; AI and measured providers are
// optional overlays. "Backlink creation" means discovery + outreach drafts,
// never a claim that a third-party link exists before it is actually live.
// ═══════════════════════════════════════════════════════════════
(function installResearchActionHubV1260(){
  function moduleStateV1260(item = {}, payload = {}) {
    const discovery=item?.publicDiscoveryV2 || {};
    const intelligence=item?.zeroBudgetIntelligenceV1250 || {};
    const final=item?.clientVisibilityReview?.aiFinalReview || {};
    const plan=item?.growthCampaignPlanV9670?.plan || null;
    return {
      internal:discovery.status==='complete' && (intelligence.keywordHypotheses||[]).length ? 'complete' : discovery.status || 'not run',
      competitors:(discovery.competitorCandidates||[]).length ? `${discovery.competitorCandidates.length} candidates` : 'not researched',
      keywords:(intelligence.keywordHypotheses||[]).length ? `${intelligence.keywordHypotheses.length} hypotheses` : 'not generated',
      authority:(intelligence.authorityPlan||[]).length ? `${intelligence.authorityPlan.length} candidates` : 'not researched',
      plan:plan ? 'draft ready' : 'not generated',
      ai:final.status==='complete' ? 'review complete' : final.status || 'not reviewed'
    };
  }
  function renderHubV1260(payload = {}) {
    const item=payload?.item || {};
    const cover=app.querySelector('[data-dossier-v12-cover]');
    if(!cover || cover.querySelector('[data-research-action-hub-v1260]')) return;
    const state=moduleStateV1260(item,payload);
    const topKeywords=(item?.zeroBudgetIntelligenceV1250?.keywordHypotheses || []).slice().sort((a,b)=>Number(b?.outgrowOpportunity||0)-Number(a?.outgrowOpportunity||0) || Number(b?.clickOpportunity||0)-Number(a?.clickOpportunity||0)).slice(0,3);
    const section=document.createElement('section'); section.className='dossier-v12-summary'; section.dataset.researchActionHubV1260='true';
    section.innerHTML=`<div style="width:100%"><p class="dossier-v12-eyebrow">RESEARCH & CREATION ACTIONS</p><h2>Continue from evidence - use AI or paid data only when useful</h2>
      <p>The free internal crawler should run first. It refreshes Maps, scans local peers, observes public competitors, derives keyword/click opportunities, finds authority candidates and compiles the deterministic growth evidence. Every unused module remains available below.</p>
      <div class="scout-action-row-v10f">
        <button type="button" class="mini-btn scout-primary-action-v10f" data-hub-continue-research-v1260>${state.internal==='complete'?'Refresh internal crawler':'Continue internal crawler'}</button>
        <button type="button" class="mini-btn" data-hub-open-ai-v1260>Review full dossier with AI</button>
        <button type="button" class="mini-btn" data-hub-open-keywords-v1260>Create keyword / content pack</button>
        <button type="button" class="mini-btn" data-hub-open-authority-v1260>Build backlink outreach pack</button>
        <button type="button" class="mini-btn" data-hub-generate-plan-v1260>${state.plan==='draft ready'?'Regenerate Growth Plan':'Generate Growth Plan'}</button>
      </div>
      <div class="scout-table-v10f">
        <article><div><span>01</span><h3>Internal crawler</h3></div><dl><div><dt>Status</dt><dd>${esc(state.internal)}</dd></div><div><dt>Includes</dt><dd>Maps refresh · peers · organic competitors · keywords · authority</dd></div></dl></article>
        <article><div><span>02</span><h3>Competitors</h3></div><dl><div><dt>Status</dt><dd>${esc(state.competitors)}</dd></div><div><dt>Rule</dt><dd>Observed candidates first; exact/timeless rank remains not measured.</dd></div></dl></article>
        <article><div><span>03</span><h3>Keywords</h3></div><dl><div><dt>Status</dt><dd>${esc(state.keywords)}</dd></div><div><dt>Priority</dt><dd>Measured CPC when available; otherwise Outgrow Opportunity from first-five SERP + buyer intent (derived).</dd></div></dl>${topKeywords.length?`<ol>${topKeywords.map(k=>`<li>${esc(k.query)} · Outgrow ${esc(k.outgrowOpportunity ?? '—')}/100 · Click ${esc(k.clickOpportunity ?? '—')}/100</li>`).join('')}</ol>`:''}</article>
        <article><div><span>04</span><h3>Authority / backlinks</h3></div><dl><div><dt>Status</dt><dd>${esc(state.authority)}</dd></div><div><dt>Boundary</dt><dd>Candidate + outreach draft only until a live third-party URL is observed.</dd></div></dl></article>
        <article><div><span>05</span><h3>Growth plan</h3></div><dl><div><dt>Status</dt><dd>${esc(state.plan)}</dd></div><div><dt>Inputs</dt><dd>Internal evidence + owner facts + optional AI/measured overlays.</dd></div></dl></article>
        <article><div><span>06</span><h3>AI review</h3></div><dl><div><dt>Status</dt><dd>${esc(state.ai)}</dd></div><div><dt>Role</dt><dd>Refine reasoning/drafts from locked evidence; never replace missing measurements.</dd></div></dl></article>
      </div><p class="empty">Outgrow Opportunity and Click Opportunity are internal planning scores, not measured CPC, CTR, difficulty, traffic, search volume or a forecast. Real CPC/demand/difficulty can be overlaid later from a dated provider run without discarding the free research. Click Opportunity is not measured CPC, CTR, traffic, search volume or a forecast.</p></div>`;
    const firstSummary=cover.querySelector('.dossier-v12-summary');
    if(firstSummary) firstSummary.insertAdjacentElement('afterend',section); else cover.appendChild(section);
  }
  const base=render;
  render=function renderWithResearchActionHubV1260(payload){ base(payload); renderHubV1260(payload); };
  app.addEventListener('click',async(event)=>{
    const research=event.target.closest('[data-hub-continue-research-v1260]');
    if(research){ event.preventDefault(); const original=research.textContent; research.disabled=true; research.textContent='Crawler running…'; try{ const response=await chrome.runtime.sendMessage({type:'continue-internal-research-v1260',leadId,options:{force:/refresh/i.test(original)}}); if(!response?.ok) throw new Error(response?.error||'Internal crawler failed.'); currentFingerprint=''; await load(true); }catch(error){ research.disabled=false; research.textContent=original; alert(error?.message||'Internal crawler failed.'); } return; }
    if(event.target.closest('[data-hub-open-ai-v1260]')){ event.preventDefault(); document.querySelector('[data-scout-tab-v10f="ai"]')?.click(); return; }
    if(event.target.closest('[data-hub-open-keywords-v1260]')){ event.preventDefault(); document.querySelector('[data-scout-tab-v10f="keywords"]')?.click(); return; }
    if(event.target.closest('[data-hub-open-authority-v1260]')){ event.preventDefault(); document.querySelector('[data-scout-tab-v10f="authority"]')?.click(); return; }
    const plan=event.target.closest('[data-hub-generate-plan-v1260]');
    if(plan){ event.preventDefault(); const original=plan.textContent; plan.disabled=true; plan.textContent='Generating…'; try{ const response=await chrome.runtime.sendMessage({type:'generate-growth-campaign-v9670',leadId,horizonDays:30,startDay:1}); if(!response?.ok) throw new Error(response?.error||'Growth Plan generation failed.'); currentFingerprint=''; await load(true); }catch(error){ plan.disabled=false; plan.textContent=original; alert(error?.message||'Growth Plan generation failed.'); } return; }
  },true);
})();

// ═══════════════════════════════════════════════════════════════
// rc.6 Zero-Budget Step 2 — Full Public Discovery dossier surface
// ═══════════════════════════════════════════════════════════════
(function installPublicDiscoveryDossierV9400(){
  function renderPublicDiscoveryCardV9400(payload = {}) {
    const discovery = payload?.item?.publicDiscoveryV2 || null;
    const cover = app.querySelector('[data-dossier-v12-cover]');
    if (!cover || cover.querySelector('[data-public-discovery-v9400]')) return;
    const section=document.createElement('section'); section.className='dossier-v12-summary'; section.dataset.publicDiscoveryV9400='true';
    const competitors=(discovery?.competitorCandidates || []).slice(0,6);
    const language=(discovery?.observedMarketLanguage || []).slice(0,8);
    const authority=(discovery?.authorityCandidates || []).slice(0,8);
    const patterns=(discovery?.serpAnswerPatterns || discovery?.marketContexts || []).slice(0,18);
    const statusText = discovery?.status === 'complete' ? `${discovery.coverage?.competitorCandidates || 0} market candidates · ${discovery.coverage?.authorityCandidates || 0} authority candidates` : discovery?.status || 'not run';
    section.innerHTML=`
      <div style="width:100%"><p class="dossier-v12-eyebrow">ZERO-BUDGET PUBLIC DISCOVERY</p><h2>Public market evidence before AI Review</h2>
      <p>${esc(discovery?.summary || 'Run bounded public discovery to capture competitor/market candidates, observed search-result language and authority/publisher candidates with source URLs. This creates discovery evidence, never fake keyword volume, backlinks, authority metrics or timeless ranks.')}</p>
      <button type="button" class="dossier-v12-text-action" data-run-public-discovery-v9400>${discovery?.status === 'complete' ? 'Refresh internal research' : 'Continue internal research'}</button>
      <small data-public-discovery-status-v9400 style="display:block;margin-top:8px">${esc(statusText)}</small>
      ${patterns.length ? `<h3 style="margin-top:18px">What Google currently shows for the strongest local intents</h3><div class="dossier-v13-serp-patterns">${patterns.map((pattern)=>{ const rows=(pattern.topResults || pattern.results || []).slice(0,5); return `<article><header><strong>${esc(pattern.query || 'Observed query')}</strong><small>first ${rows.length} organic result${rows.length===1?'':'s'} · dated observation</small></header><ol>${rows.map((row,index)=>`<li><span>#${esc(row.rank || index+1)}</span><div><a href="${esc(row.url)}" target="_blank" rel="noreferrer">${esc(row.title || row.domain || row.url)}</a><small>${esc(row.domain || '')}${row.resultRole ? ` · ${esc(row.resultRole)}` : ''}</small>${row.snippet ? `<p>${esc(row.snippet)}</p>` : ''}</div></li>`).join('')}</ol><p class="dossier-v13-query-note">Use these rows to understand what type of answer/content Google is surfacing for this query. It is not a timeless rank claim.</p></article>`; }).join('')}</div>` : ''}
      ${competitors.length ? `<h3 style="margin-top:18px">Observed business competitors from those results</h3><ol>${competitors.map((row)=>`<li><a href="${esc(row.url)}" target="_blank" rel="noreferrer">${esc(row.domain || row.title || row.url)}</a> · ${esc(row.appearances || 1)} observed context${row.bestObservedRank ? ` · best observed row #${esc(row.bestObservedRank)}` : ''}${row.publicPageSignals ? `<br><small>H1: ${esc(row.publicPageSignals.h1 || 'not observed')} · words: ${esc(row.publicPageSignals.wordCount ?? 'not observed')} · LocalBusiness schema: ${row.publicPageSignals.hasLocalBusinessSchema ? 'observed' : 'not observed'}</small>` : ''}</li>`).join('')}</ol>` : ''}
      ${language.length ? `<h3>Observed result language</h3><ul>${language.map((row)=>`<li><a href="${esc(row.url)}" target="_blank" rel="noreferrer">${esc(row.phrase)}</a> <small>— ${esc(row.domain || '')}</small></li>`).join('')}</ul>` : ''}
      ${authority.length ? `<h3>Authority / publisher research candidates</h3><ul>${authority.map((row)=>`<li><a href="${esc(row.url)}" target="_blank" rel="noreferrer">${esc(row.title || row.domain || row.url)}</a> <small>— ${esc(row.label || row.type)} · candidate only, not a backlink</small></li>`).join('')}</ul>` : ''}
      <p class="empty">${esc(discovery?.boundary || 'Observed public result rows are discovery evidence only. Qualify competitors and publishers manually before client-facing claims or outreach.')}</p></div>`;
    const firstSummary=cover.querySelector('.dossier-v12-summary');
    if (firstSummary) firstSummary.insertAdjacentElement('afterend',section); else cover.appendChild(section);
  }
  const base=render;
  render=function renderWithPublicDiscoveryV9400(payload){ base(payload); renderPublicDiscoveryCardV9400(payload); };
  app.addEventListener('click', async (event) => {
    const button=event.target.closest('[data-run-public-discovery-v9400]'); if(!button) return;
    event.preventDefault(); const status=app.querySelector('[data-public-discovery-status-v9400]'); const original=button.textContent;
    button.disabled=true; button.textContent='Internal crawler running…'; if(status) status.textContent='Refreshing Maps, collecting local peers, public competitors, keyword opportunities and authority candidates…';
    try {
      const response=await chrome.runtime.sendMessage({type:'continue-internal-research-v1260',leadId,options:{force:/refresh/i.test(original)}});
      if(!response?.ok) throw new Error(response?.error || 'Internal research failed.');
      if(status) status.textContent=response.message || response.discovery?.summary || 'Internal research started/completed.';
      currentFingerprint=''; await load(true);
    } catch(error) {
      button.disabled=false; button.textContent=original; if(status) status.textContent=error?.message || 'Internal research could not be completed.';
    }
  },true);
})();

// ═══════════════════════════════════════════════════════════════
// rc.11 v1.28.0 — self-explanatory dossier tabs
// Every dossier page/tab starts with the same three questions: what is this,
// what evidence does it use, and what should the operator/client do with it.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const guide={
    overview:['Overview','What is the current business-growth picture?','Observed facts + calculated readiness + current delivery state.','Use this page to orient the client before opening detailed evidence.'],
    findings:['Diagnosis','What is missing or weaker than the captured benchmark?','Observed/captured gaps only; unknown metrics stay unmeasured.','Use this page to choose which problems deserve action first.'],
    'lead-pack':['Action queue','What should be done next, in what order?','Findings translated into ordered implementation commands.','Approve, edit or defer actions before execution.'],
    schema:['Structured data','Which machine-readable business facts can be expressed safely?','Only facts already supported by the dossier or owner confirmation.','Generate/validate schema only after the visible business facts are correct.'],
    'sales-pitch':['Client communication','How can the evidence be explained without overclaiming?','The same captured evidence, rewritten for presentation/outreach.','Review wording before sending anything client-facing.'],
    'search-proof':['Google result evidence','What does Google currently show for the selected local intents?','Dated first-result observations, Maps context and explicitly recorded AI answers when available.','Use patterns to guide pages/content; do not treat one observation as a timeless rank.'],
    implementation:['Implementation kit','How can approved findings become concrete changes?','Evidence-bound technical/content instructions; no assumption that code/CMS was already inspected.','Inspect the live implementation surface, apply approved changes, then re-scan.'],
    'growth-plan':['Growth plan','What should happen across the selected time window?','Internal crawler evidence + owner facts + optional measured/AI overlays.','Work the highest-priority window first and verify before moving forward.'],
    evidence:['Evidence ledger','Where did every important claim come from?','Source URLs, timestamps, observed/calculated states and missing measurements.','Use this page whenever a client-facing claim needs verification.']
  };
  function addGuides(){
    document.querySelectorAll('[data-tab-panel-v11-ia]').forEach((panel)=>{
      if(panel.querySelector(':scope > [data-dossier-tab-guide-v1280]')) return;
      const id=panel.getAttribute('data-tab-panel-v11-ia') || 'overview';
      const row=guide[id] || [id,'What does this section contain?','Captured dossier evidence.','Review the evidence before acting.'];
      const block=document.createElement('section'); block.className='dossier-v13-tab-guide'; block.dataset.dossierTabGuideV1280='true';
      block.innerHTML=`<p class="dossier-v12-eyebrow">${esc(row[0])} · PAGE GUIDE</p><h2>${esc(row[1])}</h2><div><p><b>Evidence:</b> ${esc(row[2])}</p><p><b>How to use it:</b> ${esc(row[3])}</p></div>`;
      panel.insertBefore(block,panel.firstChild);
    });
  }
  const base=render;
  render=function renderWithDossierTabGuidesV1280(payload){base(payload);addGuides();};
})();

// ═══════════════════════════════════════════════════════════════
// rc.16 — visible Google keyword research evidence surface
// Continue research now cycles one visible Google tab through the complete
// bounded category + city keyword set. This dossier surface mirrors the exact
// captured top-five organic rows query-by-query before AI Review.
// ═══════════════════════════════════════════════════════════════
(function installVisibleGoogleKeywordResearchV1330(){
  function researchContextsV1330(payload = {}) {
    const canonical=payload?.liveResearch?.businessResearchJob;
    if(canonical?.schemaVersion===3 && canonical?.googleResults && Object.keys(canonical.googleResults).length){
      const queryById=new Map((canonical.keywordQueries||[]).map(q=>[q.id,q]));
      return Object.entries(canonical.googleResults).map(([queryId,result])=>{const spec=queryById.get(queryId)||{};return {queryId,query:spec.text||'',tier:spec.tier||null,intent:spec.intentGroup||null,capturedAt:result?.capturedAt||null,serpFeatures:result?.serpFeatures||{},outcome:(result?.rows||[]).length?'captured':'no-results',results:(result?.rows||[]).slice(0,5).map((row,index)=>({rank:row?.position||index+1,title:row?.title||'',snippet:row?.snippet||'',url:row?.url||'',domain:row?.domain||'',resultRole:row?.classification||'other',evidenceSource:row?.evidenceSource||'google-organic-browser'}))};});
    }
    const live=payload?.liveResearch?.keywordBootstrap;
    if (Array.isArray(live?.contexts) && live.contexts.length) return live.contexts;
    const discovery=payload?.item?.publicDiscoveryV2;
    return Array.isArray(discovery?.marketContexts) ? discovery.marketContexts : [];
  }
  function renderVisibleGoogleResearchV1330(payload = {}) {
    const cover=app.querySelector('[data-dossier-v12-cover]');
    if(!cover || cover.querySelector('[data-visible-google-research-v1330]')) return;
    const live=payload?.liveResearch || null;
    const bootstrap=live?.keywordBootstrap || null;
    const contexts=researchContextsV1330(payload).filter((ctx)=>ctx?.query).slice(0,18);
    if(!contexts.length && !bootstrap && !live?.stage) return;
    const captured=contexts.filter((ctx)=>ctx?.outcome==='captured' && Array.isArray(ctx?.results) && ctx.results.length).length;
    const total=Number(bootstrap?.queryCount || contexts.length || 0);
    const cursor=bootstrap?.cursor || null;
    const currentQuery=live?.visibleGoogle?.query || cursor?.query || null;
    const section=document.createElement('section');
    section.className='dossier-v12-summary';
    section.dataset.visibleGoogleResearchV1330='true';
    section.innerHTML=`<div style="width:100%">
      <p class="dossier-v12-eyebrow">LIVE GOOGLE KEYWORD RESEARCH</p>
      <h2>Exact Google results captured for this category + city</h2>
      <p>Scout opens one normal Google Search tab and cycles through the approved Maps category + exact city keyword set. Every list below is the first five organic rows Scout actually observed for that dated query. These rows feed competitor analysis, keyword opportunity scoring and the later AI Review.</p>
      <div class="dossier-v13-truth-row"><span class="dossier-v13-truth-pill is-observed">OBSERVED · ${esc(captured)}/${esc(total || contexts.length)} queries captured</span>${currentQuery ? `<span class="dossier-v13-truth-pill is-calculated">CURRENT · ${esc(currentQuery)}</span>` : ''}</div>
      ${live?.visibleGoogle?.url ? `<button type="button" class="dossier-v12-text-action" data-open-live-google-v1330>Open current Google search</button>` : ''}
      <small style="display:block;margin-top:8px">${esc(live?.stage || bootstrap?.status || 'Captured Google research')}</small>
      ${contexts.length ? `<div class="dossier-v13-serp-patterns" style="margin-top:16px">${contexts.map((ctx)=>{
        const rows=(ctx?.results || []).slice(0,5);
        return `<article><header><strong>${esc(ctx.query)}</strong><small>${esc(ctx.axis || ctx.intent || 'local intent')} · ${rows.length} observed organic row${rows.length===1?'':'s'}${ctx.capturedAt ? ` · ${esc(new Date(ctx.capturedAt).toLocaleString())}` : ''}</small></header>${rows.length ? `<ol>${rows.map((row,index)=>`<li><span>#${esc(row.rank || index+1)}</span><div><a href="${esc(row.url)}" target="_blank" rel="noreferrer">${esc(row.title || row.domain || row.url)}</a><small>${esc(row.domain || '')}${row.resultRole ? ` · ${esc(row.resultRole)}` : ''}</small>${row.snippet ? `<p>${esc(row.snippet)}</p>` : ''}</div></li>`).join('')}</ol>` : `<p class="empty">${ctx.outcome==='failed' ? `Search failed: ${esc(ctx.error || 'unknown error')}` : 'No organic rows were captured for this query.'}</p>`}<p class="dossier-v13-query-note">Observed result positions are query- and date-specific. They are not monthly volume, CPC, difficulty, CTR or a timeless ranking.</p></article>`;
      }).join('')}</div>` : '<p class="empty">Keyword research has started; captured Google rows will appear here as each query completes.</p>'}
    </div>`;
    const publicDiscovery=cover.querySelector('[data-public-discovery-v9400]');
    if(publicDiscovery) publicDiscovery.insertAdjacentElement('beforebegin',section);
    else {
      const hub=cover.querySelector('[data-research-action-hub-v1260]');
      if(hub) hub.insertAdjacentElement('afterend',section); else cover.appendChild(section);
    }
  }
  const base=render;
  render=function renderWithVisibleGoogleResearchV1330(payload){ base(payload); renderVisibleGoogleResearchV1330(payload); };
  app.addEventListener('click',async(event)=>{
    const button=event.target.closest('[data-open-live-google-v1330]');
    if(!button) return;
    event.preventDefault();
    const tabId=Number(currentPayload?.liveResearch?.visibleGoogle?.tabId || 0);
    const url=currentPayload?.liveResearch?.visibleGoogle?.url || '';
    try {
      if(tabId) await chrome.tabs.update(tabId,{active:true});
      else if(url) await chrome.tabs.create({url,active:true});
    } catch (_) {
      if(url) await chrome.tabs.create({url,active:true}).catch(()=>{});
    }
  },true);
})();


// ═══════════════════════════════════════════════════════════════
// rc.18 — complete deterministic research lifecycle surface
// ═══════════════════════════════════════════════════════════════
(function installCompleteResearchLifecycleV1800(){
  function competitorCardV2500(r={}) {
    const review=r?.reviewSignals||{}; const baseline=review?.baseline||{}; const audit=r?.websiteAudit||r?.publicPageSignals||{};
    const sitemap=audit?.preflight?.sitemapInventory||{}; const themes=(review?.themes||[]).slice(0,3).map((row)=>`${esc(row.theme)} (${esc(row.count)})`).join(' · ');
    const schemas=(audit?.schemaTypes||[]).slice(0,5).join(', ');
    return `<article><header><strong>${esc(r.name||r.domain||'Competitor')}</strong><small>${esc(r.class||r.classification||'PEER')} · relevance ${esc(r.qualificationScore??r.score??0)}/100</small></header>
      <p>${(r.mapsPeer||r.mapsObserved)?'Maps peer · ':''}${Number(r.organicAppearances||0)>0?`${esc(r.organicAppearances)} organic appearance(s) · `:''}${r.bestObservedOrganicRank?`best observed #${esc(r.bestObservedOrganicRank)} · `:''}${audit?.url||r.deepAudit?'deep public-page signals captured':'deep read pending'}</p>
      ${baseline?.truthClass==='OBSERVED'?`<p><b>Reviews:</b> ${baseline.rating??'rating not captured'} · ${baseline.count??'count not captured'} reviews${themes?` · themes: ${themes}`:''} · velocity: NOT_MEASURED</p>`:''}
      ${audit?.url?`<p><b>Site evidence:</b> ${esc(audit.pages?.length||0)} audited page(s) · sitemap ${esc(sitemap.status||audit?.preflight?.sitemapStatus||'not observed')}${sitemap?.urlCount!=null?` (${esc(sitemap.urlCount)} URLs retained)`:''} · LocalBusiness schema ${audit.hasLocalBusinessSchema?'observed':'not observed'}${schemas?` · JSON-LD: ${esc(schemas)}`:''}</p>`:''}</article>`;
  }
  function renderLifecycleV1800(payload={}){
    const cover=app.querySelector('[data-dossier-v12-cover]'); if(!cover||cover.querySelector('[data-research-lifecycle-v1800]'))return;
    const item=payload?.item||{}; const live=payload?.liveResearch||{}; const canonical=live?.businessResearchJob?.schemaVersion===3?live.businessResearchJob:null;
    const canonicalResults=canonical?Object.values(canonical.googleResults||{}):[];
    const canonicalProgress=canonical?{aiReady:Boolean(canonical?.dossierState?.aiReady),score:canonical?.dossierState?.readiness?.score??Math.round(((canonical.completedStages||[]).filter(s=>s!=='ai.review').length/12)*100),queryCount:canonicalResults.filter(r=>(r?.rows||[]).length).length,serpRowCount:canonicalResults.reduce((n,r)=>n+(r?.rows||[]).length,0),peerCount:(canonical.mapsPeers||[]).length,checks:canonical?.dossierState?.readiness?.checks||[]}:null;
    const comp=canonical?.dossierState?.readiness||item?.researchCompletenessV1800||canonicalProgress||null;
    const rivals=canonical?.competitors||item?.competitorIntelligenceV1800||[];
    const competitorBenchmark=canonical?.benchmark?.competitorIntelligence||item?.zeroBudgetIntelligenceV1250?.peerBenchmark?.competitorIntelligence||null;
    if(!comp && !canonical && !live?.keywordBootstrap && !item?.publicDiscoveryV2)return;
    const section=document.createElement('section'); section.className='dossier-v12-summary'; section.dataset.researchLifecycleV1800='true';
    const checks=comp?.checks||[]; const topRivals=rivals.slice(0,5);
    section.innerHTML=`<div style="width:100%"><p class="dossier-v12-eyebrow">COMPLETE SCAN RESEARCH STATUS</p><h2>${comp?.aiReady?'Deterministic research ready for AI synthesis':'Evidence collection is still in progress'}</h2>${canonical?`<p><b>Canonical stage:</b> ${esc(canonical.stage||'unknown')} · ${esc(canonical.status||'idle')}</p>`:''}
      <p>The scan is complete only after exact identity, category + city Google top-five keyword SERPs, local Maps peers, qualified competitors and keyword opportunity intelligence are available. AI is a later synthesis layer.</p>
      <div class="dossier-v13-truth-row"><span class="dossier-v13-truth-pill ${comp?.aiReady?'is-calculated':'is-hypothesis'}">${esc(comp?.score??0)}% EVIDENCE GATE</span><span class="dossier-v13-truth-pill is-observed">${esc(comp?.queryCount??live?.keywordBootstrap?.capturedQueryCount??0)} GOOGLE QUERIES</span><span class="dossier-v13-truth-pill is-observed">${esc(comp?.serpRowCount??0)} SERP ROWS</span><span class="dossier-v13-truth-pill is-calculated">${esc(comp?.peerCount??0)} MAPS PEERS</span></div>
      ${checks.length?`<div class="scout-table-v10f" style="margin-top:12px">${checks.map(c=>`<article><div><span>${c.ok?'✓':'○'}</span><h3>${esc(c.label)}</h3></div><dl><div><dt>Status</dt><dd>${c.ok?'complete':c.optional?'optional':'needed'}</dd></div>${c.value!=null?`<div><dt>Observed</dt><dd>${esc(c.value)}</dd></div>`:''}</dl></article>`).join('')}</div>`:''}
      ${topRivals.length?`<h3 style="margin-top:16px">Qualified competitor set</h3><div class="dossier-v13-serp-patterns">${topRivals.map(competitorCardV2500).join('')}</div>`:''}
      ${competitorBenchmark?`<h3 style="margin-top:16px">Competitor benchmark</h3><div class="dossier-v13-truth-row"><span class="dossier-v13-truth-pill is-calculated">${esc(competitorBenchmark.qualifiedSampleSize||0)} QUALIFIED</span><span class="dossier-v13-truth-pill is-calculated">MEDIAN REVIEWS ${esc(competitorBenchmark.reviews?.medianReviewCount??'N/M')}</span><span class="dossier-v13-truth-pill is-calculated">LOCAL SCHEMA ${esc(competitorBenchmark.websites?.localBusinessSchemaRate??'N/M')}${competitorBenchmark.websites?.localBusinessSchemaRate!=null?'%':''}</span><span class="dossier-v13-truth-pill is-hypothesis">REVIEW VELOCITY NOT_MEASURED</span></div>`:''}
      <p class="empty">Observed = browser evidence. Calculated = deterministic comparison. Hypothesis = recommended opportunity. Search volume, CPC, difficulty, CTR, traffic and future ranking remain NOT MEASURED until a dated source provides them.</p></div>`;
    const liveGoogle=cover.querySelector('[data-visible-google-research-v1330]'); if(liveGoogle)liveGoogle.insertAdjacentElement('afterend',section); else cover.appendChild(section);
  }
  function enforceAiGateV1800(payload={}){
    const canonical=payload?.liveResearch?.businessResearchJob?.schemaVersion===3?payload.liveResearch.businessResearchJob:null;
    const comp=canonical?.dossierState?.readiness||payload?.item?.researchCompletenessV1800;
    if(!comp||comp.aiReady)return;
    app.querySelectorAll('[data-start-final-ai-review-v9598], [data-scout-run-review-v10f]').forEach(btn=>{btn.disabled=true;btn.title='Complete deterministic Google/Maps/competitor research first.';});
    app.querySelectorAll('[data-final-ai-direct-feedback-v9598]').forEach(node=>{node.textContent=`Internal research gate ${comp.score||0}% complete${canonical?.stage?` · stage ${canonical.stage}`:''}. Finish the deterministic evidence stages before AI Review.`;});
  }
  const base=render; render=function renderWithCompleteResearchLifecycleV1800(payload){base(payload);renderLifecycleV1800(payload);enforceAiGateV1800(payload);};
})();
