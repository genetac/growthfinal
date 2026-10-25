// v9.5.9.4 — independent Company Workflow interaction rescue
// This file intentionally loads after sidepanel.js. It owns the physical workflow
// buttons in capture phase so a stale historical listener cannot make an action silent.
;(() => {
  'use strict';
  const IDS = Object.freeze({
    shelf: 'companyWorkflowControlsV9550',
    status: 'companyWorkflowControlsStatusV9550',
    back: 'companyWorkflowBackToListV9550',
    dossier: 'companyWorkflowEvidenceV9550',
    places: 'companyWorkflowVerifyPlacesV9561',
    reviewAll: 'companyWorkflowReviewAllV9552',
    continue: 'companyWorkflowContinueV9553'
  });
  const ACTION_BY_ID = Object.freeze({
    [IDS.back]: 'back', [IDS.dossier]: 'dossier', [IDS.places]: 'places',
    [IDS.reviewAll]: 'review-all', [IDS.continue]: 'continue',
    companyWorkflowConfirmReviewAllV9594: 'confirm-review-all'
  });
  let latestState = { results: [] };
  let pendingCloudBatch = false;
  let refreshInFlight = null;

  const $ = (id) => document.getElementById(id);
  const shelf = () => $(IDS.shelf);
  const status = () => $(IDS.status);
  const isFinalJob = (job) => job && (job.type === 'client-review-ai' || job.jobType === 'client-review-ai');
  const leadId = (item = {}) => String(item._mapsKey || item.leadId || item.id || item.scanMeta?.leadId || `${item.name || ''}|${item.address || ''}`);

  function notice(message, tone = 'info') {
    const text = String(message || 'No status was returned.');
    globalThis.__mapsSeoWorkflowActionNoticeV9594 = text;
    const node = status();
    if (node) {
      node.textContent = text;
      node.dataset.workflowNoticeToneV9594 = tone;
    }
    const root = shelf();
    if (root) root.dataset.lastActionV9594 = String(Date.now());
  }

  function send(message, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        reject(new Error('The extension worker did not answer within 30 seconds. Reload the extension, then retry.'));
      }, timeoutMs);
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          const error = chrome.runtime.lastError;
          if (error) return reject(new Error(error.message || 'The extension worker could not receive this action.'));
          resolve(response || {});
        });
      } catch (error) {
        if (!done) { done = true; clearTimeout(timer); reject(error); }
      }
    });
  }

  async function state() {
    const response = await send({ type: 'get-state' });
    latestState = response?.state && Array.isArray(response.state.results) ? response.state : { results: [] };
    return latestState;
  }

  async function jobs() {
    // The existing message is the source of truth for persisted jobs in this build.
    const response = await send({ type: 'get-ai-jobs' }).catch(() => ({ jobs: [] }));
    return Array.isArray(response?.jobs) ? response.jobs : [];
  }

  function selectedLeadId(items = []) {
    const root = shelf();
    const fromShelf = String(root?.dataset?.selectedLeadId || '');
    if (fromShelf && items.some((item) => leadId(item) === fromShelf)) return fromShelf;
    const open = document.querySelector('#aiJobList .ai-company-pack[open][data-company-lead-id-v9550]');
    const fromOpen = String(open?.dataset?.companyLeadIdV9550 || '');
    if (fromOpen && items.some((item) => leadId(item) === fromOpen)) return fromOpen;
    const index = Number.parseInt(String(document.getElementById('aiBizSelect')?.value || ''), 10);
    if (Number.isInteger(index) && items[index]) return leadId(items[index]);
    return items[0] ? leadId(items[0]) : '';
  }

  function selectedItem(items = []) {
    const id = selectedLeadId(items);
    return items.find((item) => leadId(item) === id) || items[0] || null;
  }

  function confirmButton() { return $('companyWorkflowConfirmReviewAllV9594'); }
  function ensureConfirmButton() {
    let button = confirmButton();
    if (button) return button;
    const reviewAll = $(IDS.reviewAll);
    if (!reviewAll || !reviewAll.parentElement) return null;
    button = document.createElement('button');
    button.id = 'companyWorkflowConfirmReviewAllV9594';
    button.type = 'button';
    button.className = 'settings-save';
    button.textContent = 'Confirm & start Review all';
    button.hidden = true;
    reviewAll.insertAdjacentElement('afterend', button);
    return button;
  }

  function setBusy(button, value, text) {
    if (!button) return () => {};
    const original = button.textContent;
    button.disabled = Boolean(value);
    if (text) button.textContent = text;
    return () => { button.disabled = false; button.textContent = original; };
  }

  async function refresh({ preserveNotice = true } = {}) {
    if (refreshInFlight) return refreshInFlight;
    refreshInFlight = (async () => {
      const [current, aiJobs] = await Promise.all([state(), jobs()]);
      const items = current.results || [];
      const item = selectedItem(items);
      const active = aiJobs.filter((job) => isFinalJob(job) && ['queued', 'running'].includes(String(job.status || '')));
      const reviewAll = $(IDS.reviewAll), continueButton = $(IDS.continue), dossier = $(IDS.dossier), places = $(IDS.places);
      const root = shelf();
      if (root) root.hidden = !items.length;
      if (dossier) { dossier.disabled = !item; dossier.textContent = '📖 Open Dossier'; }
      if (places) { places.disabled = !Boolean(item?.name && item?.address); places.textContent = item?.placesRating?.status === 'verified' ? 'Refresh Google Places rating' : 'Verify with Google Places API'; }
      if (reviewAll) {
        reviewAll.disabled = !items.length;
        reviewAll.textContent = active.length ? (active.length > 1 ? `Stop all reviews (${active.length})` : 'Stop all reviews') : `Review all${items.length ? ` (${items.length})` : ''}`;
        reviewAll.title = active.length ? 'Stop all active Final AI Client Reviews.' : 'Queue the current results log for Final AI Client Reviews. Any blocker is shown here.';
      }
      if (continueButton) {
        // Critical: Continue must remain pressable whenever the current log contains a lead.
        continueButton.disabled = !item;
        continueButton.textContent = active.length ? 'Stop current review' : 'Continue';
        continueButton.title = item ? 'Start or resume the selected company. A named blocker is shown here if it cannot run.' : 'Run a scan first.';
      }
      const pending = confirmButton();
      if (pending) pending.hidden = !pendingCloudBatch;
      if (!preserveNotice && item) notice(`${item.name || 'Selected company'} is ready for Company Workflow actions.`, 'info');
    })().catch((error) => notice(`Could not refresh Company Workflow controls: ${error?.message || error}`, 'error')).finally(() => { refreshInFlight = null; });
    return refreshInFlight;
  }

  async function openDossier() {
    const current = await state();
    const item = selectedItem(current.results || []);
    if (!item) throw new Error('No listing is available. Run a scan first.');
    const id = leadId(item);
    await new Promise((resolve, reject) => {
      chrome.tabs.create({ url: chrome.runtime.getURL(`dossier.html?leadId=${encodeURIComponent(id)}`), active: true }, (tab) => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message || 'Chrome could not open the Dossier.'));
        else resolve(tab);
      });
    });
    notice(`Opened the Unified Dossier for ${item.name || 'the selected company'}.`, 'success');
  }

  async function verifyPlaces() {
    const current = await state();
    const item = selectedItem(current.results || []);
    if (!item?.name || !item?.address) throw new Error('This listing needs a captured business name and address before Places verification can run.');
    const response = await send({ type: 'google-places-verify-lead-v9559', leadId: leadId(item) });
    if (!response?.ok) throw new Error(response?.error || 'Google Places verification did not complete.');
    notice(`Google Places verification completed for ${item.name}: ${response.live?.rating ?? '—'} ★ · ${response.live?.count ?? '—'} reviews. Source: Google Places API exact-match reading.`, 'success');
  }

  async function queueAll(confirmed = false) {
    const response = await send({ type: 'queue-all-final-ai-reviews-v9592', confirmed });
    if (response?.confirmationRequired) {
      pendingCloudBatch = true;
      const confirm = ensureConfirmButton();
      if (confirm) {
        const count = Number(response?.preflight?.queueable || 0);
        confirm.textContent = `Confirm & start ${count || 'all'} review${count === 1 ? '' : 's'}`;
        confirm.hidden = false;
      }
      notice(`${response.message || 'Cloud confirmation is required.'} Press “Confirm & start” to send this one batch.`, 'warning');
      return;
    }
    if (!response?.ok) throw new Error(response?.error || 'Final AI Review queue did not start.');
    pendingCloudBatch = false;
    const total = Number(response.totalListings || 0);
    const queued = Number(response.queued || 0);
    const resumed = Number(response.resumed || 0);
    const blocked = Number(response.blocked || 0);
    const complete = Number(response.alreadyComplete || 0);
    notice((queued || resumed)
      ? `Review all started: ${queued} queued and ${resumed} resumed across ${total} logged listing${total === 1 ? '' : 's'}${blocked ? ` · ${blocked} need more scan evidence` : ''}${complete ? ` · ${complete} already complete` : ''}.`
      : `Review all did not create a new request. ${response.message || `${complete} already complete${blocked ? `; ${blocked} need more scan evidence` : ''}.`}`, (queued || resumed) ? 'success' : 'warning');
  }

  async function continueSelected() {
    const current = await state();
    const item = selectedItem(current.results || []);
    if (!item) throw new Error('No selected listing is available. Run a scan first.');
    const response = await send({ type: 'continue-selected-final-ai-review-v9554', leadId: leadId(item) });
    if (!response?.ok) throw new Error(response?.error || 'The selected Final AI Client Review could not start.');
    const action = String(response.action || 'queued');
    if (action === 'already-complete') notice(`${item.name || 'This company'} already has a completed Final AI Client Review for the current locked evidence.`, 'warning');
    else if (action === 'already-active') notice(`${item.name || 'This company'} already has an active Final AI Client Review.`, 'warning');
    else notice(`${action === 'resumed' ? 'Resumed' : 'Queued'} ${item.name || 'the selected company'} for Final AI Client Review.`, 'success');
  }

  async function stopAllOrCurrent(action) {
    const currentJobs = await jobs();
    const active = currentJobs.filter((job) => isFinalJob(job) && ['queued','running'].includes(String(job.status || '')));
    if (!active.length) return false;
    if (action === 'review-all') {
      const response = await send({ type: 'cancel-all-final-ai-reviews-v9551', reason: 'Stopped from workflow interaction rescue.' });
      if (!response?.ok) throw new Error(response?.error || 'Could not stop Final AI Reviews.');
      notice(`Stopped ${Number(response.cancelledReviews || 0)} active Final AI Client Review${Number(response.cancelledReviews || 0) === 1 ? '' : 's'}.`, 'warning');
    } else {
      const job = active[0];
      const response = await send({ type: 'cancel-final-ai-review-v953', jobId: job.id, leadId: job.leadId, reason: 'Stopped current review from workflow interaction rescue.' });
      if (!response?.ok) throw new Error(response?.error || 'Could not stop the active Final AI Client Review.');
      notice(`Stopped ${job.businessName || 'the current company'}’s Final AI Client Review.`, 'warning');
    }
    return true;
  }

  async function perform(action, button) {
    const restore = setBusy(button, true, action === 'review-all' ? 'Checking…' : action === 'continue' ? 'Continuing…' : null);
    try {
      if (action === 'back') {
        const root = shelf();
        if (root) root.hidden = true;
        document.getElementById('results')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        notice('Returned to the current scan results list.', 'info');
      } else if (action === 'dossier') await openDossier();
      else if (action === 'places') await verifyPlaces();
      else if (action === 'review-all') {
        if (!(await stopAllOrCurrent('review-all'))) await queueAll(false);
      } else if (action === 'confirm-review-all') await queueAll(true);
      else if (action === 'continue') {
        if (!(await stopAllOrCurrent('continue'))) await continueSelected();
      }
    } catch (error) {
      notice(`Could not complete this action: ${error?.message || error}`, 'error');
    } finally {
      restore();
      await refresh();
    }
  }

  document.addEventListener('click', (event) => {
    const candidate = event.target && event.target.closest ? event.target.closest('button[id]') : null;
    const action = candidate ? ACTION_BY_ID[candidate.id] : '';
    if (!action) return;
    // Capture phase guarantees a single action even if older modules kept a handler.
    event.preventDefault();
    event.stopImmediatePropagation();
    perform(action, candidate);
  }, true);

  const observer = new MutationObserver(() => {
    // Legacy renderers can re-disable controls. Restore state asynchronously.
    requestAnimationFrame(() => refresh());
  });
  function start() {
    const root = shelf();
    if (root) observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'hidden'] });
    refresh({ preserveNotice: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
  chrome.storage?.onChanged?.addListener((changes, area) => { if (area === 'local' && (changes.mapsSeoState || changes.aiJobs)) refresh(); });
})();
