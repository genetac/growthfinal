// v9.5.9.5 — final Company Workflow control owner
// One controller owns Continue and Review all after historical workflow modules load.
// It uses the automatic serial queue route, not the legacy pause-after-each-review route.
;(() => {
  'use strict';
  const IDS = Object.freeze({
    shelf: 'companyWorkflowControlsV9550', status: 'companyWorkflowControlsStatusV9550',
    back: 'companyWorkflowBackToListV9550', dossier: 'companyWorkflowEvidenceV9550',
    places: 'companyWorkflowVerifyPlacesV9561', reviewAll: 'companyWorkflowReviewAllV9552',
    continue: 'companyWorkflowContinueV9553'
  });
  const ACTIONS = Object.freeze({
    [IDS.back]: 'back', [IDS.dossier]: 'dossier', [IDS.places]: 'places',
    [IDS.reviewAll]: 'review-all', [IDS.continue]: 'continue'
  });
  const $ = (id) => document.getElementById(id);
  const shelf = () => $(IDS.shelf);
  const status = () => $(IDS.status);
  let snapshot = { results: [] };
  let syncing = false;

  function itemId(item = {}) { return String(item._mapsKey || item.leadId || item.id || item.scanMeta?.leadId || `${item.name || ''}|${item.address || ''}`); }
  function finalJob(job = {}) { return job && (job.type === 'client-review-ai' || job.jobType === 'client-review-ai'); }
  function visible(message, tone = 'info') {
    const text = String(message || 'No status was returned.');
    globalThis.__mapsSeoWorkflowActionNoticeV9595 = text;
    const node = status();
    if (node) { node.textContent = text; node.dataset.workflowNoticeToneV9595 = tone; }
    if (shelf()) shelf().dataset.lastActionV9595 = String(Date.now());
  }
  function send(message, timeoutMs = 30_000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; reject(new Error('The extension worker did not answer within 30 seconds. Reload the extension and retry.')); } }, timeoutMs);
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (done) return; done = true; clearTimeout(timer);
          const lastError = chrome.runtime.lastError;
          if (lastError) reject(new Error(lastError.message || 'The extension worker could not receive this action.'));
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
    const root = shelf();
    const intended = String(root?.dataset?.selectedLeadId || document.querySelector('#aiJobList .ai-company-pack[open][data-company-lead-id-v9550]')?.dataset?.companyLeadIdV9550 || '');
    if (intended) return items.find((item) => itemId(item) === intended) || null;
    const index = Number.parseInt(String(document.getElementById('aiBizSelect')?.value || ''), 10);
    return Number.isInteger(index) && items[index] ? items[index] : (items[0] || null);
  }
  function replace(id, action) {
    const old = $(id);
    if (!old) return null;
    if (old.dataset.workflowOwnerV9595 === 'true') return old;
    const next = old.cloneNode(true);
    next.dataset.workflowOwnerV9595 = 'true';
    next.dataset.workflowActionV9595 = action;
    next.disabled = false;
    old.replaceWith(next);
    return next;
  }
  function controls() {
    return {
      back: replace(IDS.back, 'back'), dossier: replace(IDS.dossier, 'dossier'), places: replace(IDS.places, 'places'),
      reviewAll: replace(IDS.reviewAll, 'review-all'), continue: replace(IDS.continue, 'continue')
    };
  }
  async function refresh() {
    if (syncing) return;
    syncing = true;
    try {
      const [state, jobs] = await Promise.all([getState(), getJobs()]);
      const items = state.results || [];
      const item = selected(items);
      const active = jobs.filter((job) => finalJob(job) && ['queued','running'].includes(String(job.status || '')));
      const c = controls();
      if (shelf()) shelf().hidden = !items.length;
      if (c.dossier) { c.dossier.disabled = !item; c.dossier.textContent = '📖 Open Dossier'; }
      if (c.places) { c.places.disabled = !(item?.name && item?.address); c.places.textContent = item?.placesRating?.status === 'verified' ? 'Refresh Google Places rating' : 'Verify with Google Places API'; }
      if (c.reviewAll) {
        c.reviewAll.disabled = !items.length;
        c.reviewAll.textContent = active.length ? `Review all running (${active.length} active)` : `Review all${items.length ? ` (${items.length})` : ''}`;
        c.reviewAll.title = items.length ? 'Queues every eligible result and completes Final AI Client Reviews one at a time.' : 'Run a scan first.';
      }
      if (c.continue) {
        c.continue.disabled = !item;
        c.continue.textContent = active.length ? 'Continue selected review' : 'Continue';
        c.continue.title = item ? 'Immediately queue or resume the selected listing’s Final AI Client Review.' : 'Select a listing first.';
      }
    } catch (error) { visible(`Could not refresh Company Workflow controls: ${error?.message || error}`, 'error'); }
    finally { syncing = false; }
  }
  async function run(action) {
    const state = await getState();
    const items = state.results || [];
    const item = selected(items);
    if (action === 'back') {
      if (shelf()) shelf().hidden = true;
      document.getElementById('results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      visible('Returned to the current scan results list.'); return;
    }
    if (action === 'dossier') {
      if (!item) throw new Error('No listing is available. Run a scan first.');
      await new Promise((resolve, reject) => chrome.tabs.create({ url: chrome.runtime.getURL(`dossier.html?leadId=${encodeURIComponent(itemId(item))}`), active: true }, (tab) => chrome.runtime.lastError ? reject(new Error(chrome.runtime.lastError.message)) : resolve(tab)));
      visible(`Opened the Unified Dossier for ${item.name || 'the selected company'}.`, 'success'); return;
    }
    if (action === 'places') {
      if (!item?.name || !item?.address) throw new Error('This listing needs a captured business name and address before Places verification can run.');
      const response = await send({ type:'google-places-verify-lead-v9559', leadId:itemId(item) });
      if (!response?.ok) throw new Error(response?.error || 'Google Places verification did not complete.');
      visible(`Google Places verification completed for ${item.name}.`, 'success'); return;
    }
    if (action === 'continue') {
      if (!item) throw new Error('No listing is selected. Select a company before continuing.');
      const response = await send({ type:'start-selected-final-ai-review-v9595', leadId:itemId(item) });
      if (!response?.ok) throw new Error(response?.error || 'The selected Final AI Client Review did not start.');
      visible(response.message || `Final AI Client Review started for ${item.name || 'the selected company'}.`, response.started ? 'success' : 'warning'); return;
    }
    if (action === 'review-all') {
      if (!items.length) throw new Error('No logged listings are available. Run a scan first.');
      const response = await send({ type:'start-all-final-ai-reviews-v9595' });
      if (!response?.ok) throw new Error(response?.error || 'Review all did not start.');
      visible(response.message || `Review all started for ${items.length} logged listings.`, response.started ? 'success' : 'warning'); return;
    }
  }
  document.addEventListener('click', (event) => {
    const button = event.target?.closest?.('button[id]');
    const action = button ? ACTIONS[button.id] : '';
    if (!action) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const prior = button.textContent;
    button.disabled = true; button.textContent = action === 'review-all' ? 'Starting…' : action === 'continue' ? 'Starting…' : prior;
    run(action).catch((error) => visible(`Could not complete this action: ${error?.message || error}`, 'error')).finally(() => { button.disabled = false; button.textContent = prior; refresh(); });
  }, true);
  const observer = new MutationObserver(() => requestAnimationFrame(refresh));
  function start() {
    if (shelf()) observer.observe(shelf(), { subtree:true, childList:true, attributes:true, attributeFilter:['disabled','hidden'] });
    refresh();
    setInterval(refresh, 1500); // keep historical renderers from leaving Continue disabled.
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once:true }); else start();
  chrome.storage?.onChanged?.addListener((changes, area) => { if (area === 'local' && (changes.mapsSeoState || changes.aiJobs)) refresh(); });
})();
