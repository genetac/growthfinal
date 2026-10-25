// v9.5.9.6 — queue-before-AI Company Workflow controller
// New DOM ids prevent legacy capture handlers from swallowing Review all / Continue.
;(() => {
  'use strict';
  const BASE = Object.freeze({
    shelf: 'companyWorkflowControlsV9550', status: 'companyWorkflowControlsStatusV9550',
    back: 'companyWorkflowBackToListV9550', dossier: 'companyWorkflowEvidenceV9550',
    places: 'companyWorkflowVerifyPlacesV9561', reviewAll: 'companyWorkflowReviewAllV9552',
    continue: 'companyWorkflowContinueV9553'
  });
  const SUFFIX = 'V9596';
  const $ = (id) => document.getElementById(id);
  const ownId = (id) => `${id}${SUFFIX}`;
  const shelf = () => $(BASE.shelf);
  const status = () => $(BASE.status);
  let snapshot = { results: [] };
  let syncing = false;

  const leadId = (item = {}) => String(item._mapsKey || item.leadId || item.id || item.scanMeta?.leadId || `${item.name || ''}|${item.address || ''}`);
  const finalJob = (job = {}) => Boolean(job && (job.type === 'client-review-ai' || job.jobType === 'client-review-ai'));
  function notice(message, tone = 'info') {
    const text = String(message || 'No status was returned.');
    globalThis.__mapsSeoWorkflowActionNoticeV9596 = text;
    const node = status();
    if (node) { node.textContent = text; node.hidden = false; node.dataset.workflowNoticeToneV9596 = tone; }
  }
  function send(message, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('The extension worker did not answer within 30 seconds. Reload the extension and retry.')); } }, timeoutMs);
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (done) return;
          done = true; clearTimeout(timer);
          const error = chrome.runtime.lastError;
          if (error) reject(new Error(error.message || 'The extension worker could not receive this action.'));
          else resolve(response || {});
        });
      } catch (error) { if (!done) { done = true; clearTimeout(timer); reject(error); } }
    });
  }
  async function getState() {
    const response = await send({ type: 'get-state' });
    snapshot = response?.state && Array.isArray(response.state.results) ? response.state : { results: [] };
    return snapshot;
  }
  async function getJobs() {
    const response = await send({ type: 'get-ai-jobs' }).catch(() => ({ jobs: [] }));
    return Array.isArray(response?.jobs) ? response.jobs : [];
  }
  function selected(items) {
    const requested = String(shelf()?.dataset?.selectedLeadId || document.querySelector('#aiJobList .ai-company-pack[open][data-company-lead-id-v9550]')?.dataset?.companyLeadIdV9550 || '');
    if (requested) return items.find((item) => leadId(item) === requested) || null;
    const index = Number.parseInt(String($('aiBizSelect')?.value || ''), 10);
    return Number.isInteger(index) && items[index] ? items[index] : (items[0] || null);
  }
  function replace(baseId, action) {
    const current = $(ownId(baseId)) || $(baseId);
    if (!current) return null;
    if (current.dataset.workflowOwnerV9596 === 'true') return current;
    const next = current.cloneNode(true);
    next.id = ownId(baseId);
    next.dataset.workflowOwnerV9596 = 'true';
    next.dataset.workflowOriginalIdV9596 = baseId;
    next.dataset.workflowActionV9596 = action;
    next.disabled = false;
    next.removeAttribute('aria-disabled');
    next.addEventListener('click', async (event) => {
      event.preventDefault(); event.stopImmediatePropagation();
      const original = next.textContent;
      next.disabled = true;
      next.textContent = (action === 'review-all' || action === 'continue') ? 'Queueing…' : original;
      try { await run(action); }
      catch (error) { notice(`Could not complete this action: ${error?.message || error}`, 'error'); }
      finally { next.disabled = false; next.textContent = original; refresh(); }
    }, true);
    current.replaceWith(next);
    return next;
  }
  function controls() {
    return {
      back: replace(BASE.back, 'back'), dossier: replace(BASE.dossier, 'dossier'), places: replace(BASE.places, 'places'),
      reviewAll: replace(BASE.reviewAll, 'review-all'), continue: replace(BASE.continue, 'continue')
    };
  }
  async function refresh() {
    if (syncing) return;
    syncing = true;
    try {
      const [state, jobs] = await Promise.all([getState(), getJobs()]);
      const items = state.results || [];
      const item = selected(items);
      const active = jobs.filter((job) => finalJob(job) && ['queued', 'running'].includes(String(job.status || ''))).length;
      const waiting = jobs.filter((job) => finalJob(job) && String(job.status || '') === 'awaiting-ai').length;
      const c = controls();
      if (shelf()) shelf().hidden = false;
      if (c.dossier) { c.dossier.disabled = false; c.dossier.textContent = '📖 Open Dossier'; c.dossier.title = item ? 'Open the selected listing’s Unified Dossier.' : 'No listing is selected yet.'; }
      if (c.places) { c.places.disabled = false; c.places.textContent = item?.placesRating?.status === 'verified' ? 'Refresh Google Places rating' : 'Verify with Google Places API'; }
      if (c.reviewAll) { c.reviewAll.disabled = false; c.reviewAll.textContent = active ? `Review all running (${active})` : waiting ? `Review all queued (${waiting} waiting for AI)` : `Review all${items.length ? ` (${items.length})` : ''}`; c.reviewAll.title = 'Queues every eligible logged listing. Reviews start one at a time after a saved and verified AI route is available.'; }
      if (c.continue) { c.continue.disabled = false; c.continue.textContent = 'Continue'; c.continue.title = item ? 'Queue or resume the selected listing. It starts when AI is verified.' : 'Select or scan a listing first.'; }
    } catch (error) { notice(`Could not refresh Company Workflow controls: ${error?.message || error}`, 'error'); }
    finally { syncing = false; }
  }
  async function run(action) {
    const state = await getState();
    const items = state.results || [];
    const item = selected(items);
    if (action === 'back') { if (shelf()) shelf().hidden = true; $('results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); notice('Returned to the current scan results list.', 'success'); return; }
    if (action === 'dossier') {
      if (!item) throw new Error('No listing is available. Run a scan first.');
      await new Promise((resolve, reject) => chrome.tabs.create({ url: chrome.runtime.getURL(`dossier.html?leadId=${encodeURIComponent(leadId(item))}`), active: true }, (tab) => chrome.runtime.lastError ? reject(new Error(chrome.runtime.lastError.message)) : resolve(tab)));
      notice(`Opened the Unified Dossier for ${item.name || 'the selected company'}.`, 'success'); return;
    }
    if (action === 'places') {
      if (!item?.name || !item?.address) throw new Error('Select a listing with a captured business name and address before Places verification can run.');
      const response = await send({ type: 'google-places-verify-lead-v9559', leadId: leadId(item) });
      if (!response?.ok) throw new Error(response?.error || 'Google Places verification did not complete.');
      notice(`Google Places verification completed for ${item.name}.`, 'success'); return;
    }
    if (action === 'continue') {
      const response = await send({ type: 'queue-selected-final-ai-review-v9596', leadId: item ? leadId(item) : '' });
      if (!response?.ok) throw new Error(response?.error || 'Continue could not queue the selected Final AI Client Review.');
      notice(response.message || 'Continue completed.', response.started ? 'success' : (response.waitingForAi ? 'warning' : 'info')); return;
    }
    if (action === 'review-all') {
      const response = await send({ type: 'queue-all-final-ai-reviews-v9596' });
      if (!response?.ok) throw new Error(response?.error || 'Review all could not queue Final AI Client Reviews.');
      notice(response.message || 'Review all completed.', response.started ? 'success' : (response.waitingForAi ? 'warning' : 'info'));
    }
  }
  function start() {
    const observer = new MutationObserver(() => requestAnimationFrame(refresh));
    observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'hidden'] });
    refresh();
    setInterval(refresh, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
