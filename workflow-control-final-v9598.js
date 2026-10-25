// v9.6.0.1 — Final AI Company Workflow controller.
// Legacy direct routes retained for compatibility: start-all-final-ai-reviews-v9598, start-selected-final-ai-review-v9598.
// Owns Review all and Continue in capture phase. It mirrors the direct serial
// queue so controls never appear dead while a provider request is in progress.
;(() => {
  'use strict';
  const REVIEW_BASE = 'companyWorkflowReviewAllV9552';
  const CONTINUE_BASE = 'companyWorkflowContinueV9553';
  // Legacy route signatures retained for compatibility with older panels:
  const LEGACY_DIRECT_ROUTE_SIGNATURES_V9598 = {
    all: { type:'start-all-final-ai-reviews-v9598' },
    selected: { type:'start-selected-final-ai-review-v9598' },
    // Older builds queried this route directly; v9601 now supplies the same
    // durable source plus the visible Company Workflow snapshot.
    leadSource: { type:'get-direct-final-ai-leads-v9600' }
  };
  const SHELF_ID = 'companyWorkflowControlsV9550';
  const STATUS_ID = 'companyWorkflowControlsStatusV9550';
  let startInFlight = false;
  let optimisticActive = false;
  let latest = { activeCount:0, runningCount:0, queuedCount:0, waitingForAiCount:0, activeLeadIds:[] };

  const byId = (id) => document.getElementById(id);
  const shelf = () => byId(SHELF_ID);
  const status = () => byId(STATUS_ID);
  const buttonFor = (base) => document.querySelector(`button[id^="${base}"]`);
  const match = (node, base) => Boolean(node && (node.id === base || String(node.id || '').startsWith(base)));
  const isAction = (node) => match(node, REVIEW_BASE) || match(node, CONTINUE_BASE);

  function show(message, tone = 'info') {
    const text = String(message || 'No status was returned.');
    globalThis.__mapsSeoFinalAiActionNoticeV9598 = text;
    const target = status();
    if (!target) return;
    target.hidden = false;
    target.style.display = '';
    target.textContent = text;
    target.dataset.finalAiActionToneV9598 = tone;
  }

  function send(message, timeoutMs = 120000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('The extension worker did not answer within two minutes. Open the selected lead Dossier for the saved review status.'));
      }, timeoutMs);
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message || 'The extension worker could not receive this action.'));
          else resolve(response || {});
        });
      } catch (error) {
        if (!settled) { settled = true; clearTimeout(timer); reject(error); }
      }
    });
  }

  function visiblePanelResults() {
    // The Company Workflow itself is rendered from these in-memory models.
    // A finished scan can be visible here briefly before its background storage
    // write settles. A workflow card can also survive as a saved job source
    // after the scan array was cleared, so recover either representation.
    try {
      const results = typeof lastResults !== 'undefined' && Array.isArray(lastResults)
        ? lastResults.filter((item) => item && typeof item === 'object')
        : [];
      const jobSources = typeof aiJobs !== 'undefined' && Array.isArray(aiJobs)
        ? aiJobs
          .filter((job) => job && (job.type === 'client-review-ai' || job.jobType === 'client-review-ai'))
          .map((job) => job.sourceItem)
          .filter((item) => item && typeof item === 'object')
        : [];
      return [...results, ...jobSources].slice(0, 500);
    } catch (_) {
      return [];
    }
  }

  async function currentState() {
    const panelResults = visiblePanelResults();
    // v9.6.0.1 resolves the durable registry, current scan and the visible
    // Company Workflow source as a single union. This prevents an empty
    // transient scanState from blocking a real logged lead displayed in UI.
    const direct = await send({ type:'get-direct-final-ai-leads-v9601', sourceItems:panelResults }, 15000);
    if (direct?.ok && Array.isArray(direct.results) && direct.results.length) return { results:direct.results };
    if (panelResults.length) return { results:panelResults };
    const response = await send({ type:'get-state' }, 15000);
    return response?.state && Array.isArray(response.state.results) ? response.state : { results:[] };
  }

  async function queueState() {
    const response = await send({ type:'get-direct-final-ai-state-v9597' }, 15000);
    return response?.state || { activeCount:0, runningCount:0, queuedCount:0, waitingForAiCount:0, activeLeadIds:[] };
  }

  function leadId(item = {}) {
    return String(item._mapsKey || item.leadId || item.id || item.scanMeta?.leadId || `${item.name || ''}|${item.address || ''}`);
  }

  function selectedLead(items = []) {
    const selected = String(shelf()?.dataset?.selectedLeadId || document.querySelector('#aiJobList .ai-company-pack[open][data-company-lead-id-v9550]')?.dataset?.companyLeadIdV9550 || '');
    if (selected) return items.find((item) => leadId(item) === selected) || null;
    const index = Number.parseInt(String(byId('aiBizSelect')?.value || ''), 10);
    return Number.isInteger(index) && items[index] ? items[index] : (items[0] || null);
  }

  function activeCount(state = latest) {
    return Math.max(Number(state?.activeCount || 0), optimisticActive ? 1 : 0);
  }

  function selectedIsActive(state, selected) {
    const id = selected ? leadId(selected) : '';
    return Boolean(id && Array.isArray(state?.activeLeadIds) && state.activeLeadIds.includes(id));
  }

  function runningBusiness(state = latest) {
    return (Array.isArray(state?.jobs) ? state.jobs : []).find((job) => String(job?.status || '') === 'running') || null;
  }

  function forceInteractive() {
    [REVIEW_BASE, CONTINUE_BASE].forEach((base) => {
      const button = buttonFor(base);
      if (!button) return;
      button.disabled = false;
      button.removeAttribute('disabled');
      button.removeAttribute('aria-disabled');
      button.style.pointerEvents = 'auto';
      button.style.opacity = '1';
      button.dataset.finalAiControllerV9598 = 'ready';
    });
  }

  function render(state = latest, results = []) {
    latest = state || latest;
    const all = buttonFor(REVIEW_BASE);
    const cont = buttonFor(CONTINUE_BASE);
    const selected = selectedLead(results);
    const count = activeCount(latest);
    const hasRunning = Number(latest?.runningCount || 0) > 0;
    const running = runningBusiness(latest);
    const waitingTurns = Math.max(0, Number(latest?.queuedCount || 0) + Number(latest?.waitingForAiCount || 0));

    if (all) {
      all.textContent = count
        ? `Stop batch (${hasRunning ? '1 running' : 'paused'}${waitingTurns ? ` · ${waitingTurns} waiting` : ''})`
        : `Review all${results.length ? ` (${results.length})` : ''}`;
      all.title = count
        ? 'Stop the one running review and remove every waiting Final AI Review from this explicit batch.'
        : 'Create one deterministic list and send only one AI provider request at a time.';
    }
    if (cont) {
      cont.textContent = hasRunning ? 'Stop current review' : 'Continue';
      cont.title = hasRunning
        ? `Stop the only provider request currently running${running?.businessName ? ` for ${running.businessName}` : ''}. Waiting reviews are not running.`
        : 'Run exactly one selected review. If the selected review is complete, advance to the next unfinished business in no-website-first order.';
    }
    forceInteractive();
  }

  async function refresh() {
    try {
      const [state, direct] = await Promise.all([currentState(), queueState()]);
      latest = direct || latest;
      if (Number(direct?.activeCount || 0) === 0) optimisticActive = false;
      render(latest, state.results || []);
    } catch (_) {
      forceInteractive();
    }
  }

  async function trigger(kind) {
    const state = await currentState();
    const results = state.results || [];
    // Do not hard-stop in the side panel. The background owns the durable
    // preflight and can recover a just-finished or registry-backed scan even
    // when this page's temporary result array is empty.
    const selected = selectedLead(results);
    const active = activeCount(latest) > 0;
    const hasRunning = Number(latest?.runningCount || 0) > 0;
    const stopping = (kind === 'review-all' && active) || (kind === 'continue' && hasRunning);
    if (startInFlight && !stopping) {
      show('A Final AI request is already being started. The controls remain available to stop it.', 'info');
      return;
    }

    if (stopping) {
      const stopAll = kind === 'review-all';
      show(stopAll ? 'Stopping every queued Final AI Review…' : 'Stopping the current Final AI Review…', 'info');
      const response = await send(stopAll
        ? { type:'stop-all-direct-final-ai-reviews-v9598', reason:'Stopped from Company Workflow.' }
        : { type:'stop-current-direct-final-ai-review-v9598', leadId:selected ? leadId(selected) : '', reason:'Stopped from Company Workflow.' }, 30000);
      if (!response?.ok) throw new Error(response?.error || 'The Final AI stop request was not accepted.');
      optimisticActive = false;
      latest = response.state || latest;
      show(String(response.message || 'The Final AI Review queue was stopped.'), 'success');
      render(latest, results);
      await refresh();
      return;
    }

    startInFlight = true;
    optimisticActive = true;
    render({ ...latest, activeCount:Math.max(1, Number(latest?.activeCount || 0)), runningCount:Math.max(1, Number(latest?.runningCount || 0)) }, results);
    show(kind === 'review-all'
      ? 'Review all is fixing the no-website-first order, queueing deterministic verification reads for incomplete listings, and starting one provider request. Every other business remains visibly waiting for its turn.'
      : 'Continue is releasing exactly one selected or next unfinished Final AI Review now…', 'info');
    try {
      const response = await send(kind === 'review-all'
        ? { type:'start-all-final-ai-reviews-v9601', sourceItems:results }
        : { type:'start-selected-final-ai-review-v9601', leadId:selected ? leadId(selected) : '', sourceItems:results, advanceIfComplete:true });
      if (!response?.ok) throw new Error(response?.error || 'The Final AI Review request was not accepted.');
      latest = response.state || latest;
      const coverage = response?.coverage || response?.state?.reviewAllCoverage?.summary || null;
      const coverageSuffix = coverage && Number.isFinite(Number(coverage.total))
        ? ` Coverage: ${Number(coverage.accounted || 0)}/${Number(coverage.total || 0)} accounted; ${Number(coverage.complete || 0)} complete; ${Number(coverage.verifying || 0)} verifying; ${Number(coverage.attention || 0)} need attention.`
        : '';
      const tone = Number(response.failed || 0) || Number(coverage?.attention || 0) ? 'warning' : 'success';
      show(`${kind === 'review-all' ? 'Review all' : 'Continue'}: ${String(response.message || 'The request was recorded.')}${coverageSuffix}`, tone);
      render(latest, results);
    } catch (error) {
      optimisticActive = false;
      show(`Final AI Client Review did not start: ${error?.message || error}`, 'error');
    } finally {
      startInFlight = false;
      forceInteractive();
      refresh();
    }
  }

  document.addEventListener('click', (event) => {
    const button = event.target?.closest?.('button');
    if (!isAction(button)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    trigger(match(button, REVIEW_BASE) ? 'review-all' : 'continue').catch((error) => show(`Final AI Client Review did not start: ${error?.message || error}`, 'error'));
  }, true);

  function boot() {
    forceInteractive();
    const observer = new MutationObserver(() => forceInteractive());
    observer.observe(document.documentElement, { subtree:true, childList:true, attributes:true, attributeFilter:['disabled','aria-disabled','hidden'] });
    if (chrome?.storage?.onChanged?.addListener) chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && (changes.aiJobs || changes.mapsSeoState || changes.scanState || changes.mapsSeoDirectFinalReviewStateV9597)) refresh();
    });
    setInterval(refresh, 1200);
    const last = String(globalThis.__mapsSeoFinalAiActionNoticeV9598 || '');
    if (last) show(last);
    refresh();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once:true });
  else boot();
})();
