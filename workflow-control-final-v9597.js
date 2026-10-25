// v9.5.9.7 — Final scan-page Final-AI controller.
// This controller owns only Review all and Continue. It intercepts the click
// in document capture phase so legacy card/shelf handlers cannot swallow it.
;(() => {
  'use strict';
  const REVIEW_BASE = 'companyWorkflowReviewAllV9552';
  const CONTINUE_BASE = 'companyWorkflowContinueV9553';
  const SHELF_ID = 'companyWorkflowControlsV9550';
  const STATUS_ID = 'companyWorkflowControlsStatusV9550';
  let inFlight = false;

  const byId = (id) => document.getElementById(id);
  const shelf = () => byId(SHELF_ID);
  const status = () => byId(STATUS_ID);
  const matchesBase = (node, base) => Boolean(node && (node.id === base || String(node.id || '').startsWith(base)));
  const isWorkflowAction = (node) => matchesBase(node, REVIEW_BASE) || matchesBase(node, CONTINUE_BASE);

  function show(message, tone = 'info') {
    const text = String(message || 'No status was returned.');
    globalThis.__mapsSeoFinalAiActionNoticeV9597 = text;
    const target = status();
    if (target) {
      target.hidden = false;
      target.textContent = text;
      target.dataset.finalAiActionToneV9597 = tone;
      target.style.display = '';
    }
  }

  function forceInteractive() {
    [REVIEW_BASE, CONTINUE_BASE].forEach((base) => {
      const button = document.querySelector(`button[id^="${base}"]`);
      if (!button) return;
      button.disabled = false;
      button.removeAttribute('aria-disabled');
      button.style.pointerEvents = 'auto';
      button.dataset.finalAiControllerV9597 = 'ready';
      if (matchesBase(button, CONTINUE_BASE)) {
        button.title = 'Start or resume the selected company’s Final AI Client Review. It remains available and explains any real blocker.';
      } else {
        button.title = 'Queue every eligible current-log company for real Final AI Client Review. Reviews run one at a time.';
      }
    });
  }

  function send(message, timeoutMs = 45000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('The extension worker did not answer within 45 seconds. Reload the extension and try again.'));
        }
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
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(error);
        }
      }
    });
  }

  async function currentState() {
    const response = await send({ type: 'get-state' });
    return response?.state && Array.isArray(response.state.results) ? response.state : { results: [] };
  }

  function leadId(item = {}) {
    return String(item._mapsKey || item.leadId || item.id || item.scanMeta?.leadId || `${item.name || ''}|${item.address || ''}`);
  }

  function selectedLead(items = []) {
    const requested = String(shelf()?.dataset?.selectedLeadId || document.querySelector('#aiJobList .ai-company-pack[open][data-company-lead-id-v9550]')?.dataset?.companyLeadIdV9550 || '');
    if (requested) return items.find((item) => leadId(item) === requested) || null;
    const rawIndex = String(byId('aiBizSelect')?.value || '');
    const index = Number.parseInt(rawIndex, 10);
    return Number.isInteger(index) && items[index] ? items[index] : (items[0] || null);
  }

  async function trigger(action) {
    if (inFlight) return;
    inFlight = true;
    forceInteractive();
    try {
      const state = await currentState();
      const results = state.results || [];
      if (!results.length) throw new Error('No logged listings are available. Run a scan before starting Final AI Client Reviews.');
      const selected = selectedLead(results);
      const message = action === 'review-all'
        ? { type: 'start-all-final-ai-reviews-v9597' }
        : { type: 'start-selected-final-ai-review-v9597', leadId: selected ? leadId(selected) : '' };
      show(action === 'review-all' ? `Preparing ${results.length} logged listings for Final AI Client Review…` : `Starting Final AI Client Review for ${selected?.name || 'the selected company'}…`);
      const response = await send(message, 90000);
      if (!response?.ok) throw new Error(response?.error || 'The Final AI Client Review request was not accepted.');
      const success = Number(response.started || 0);
      const queued = Number(response.queued || 0);
      const waiting = Number(response.waitingForAi || 0);
      const failed = Number(response.failed || 0);
      const prefix = action === 'review-all' ? 'Review all' : 'Continue';
      const detail = String(response.message || 'The request was recorded.');
      const tone = failed ? 'error' : (success || queued ? 'success' : (waiting ? 'warning' : 'info'));
      show(`${prefix}: ${detail}`, tone);
    } catch (error) {
      show(`Final AI Client Review did not start: ${error?.message || error}`, 'error');
    } finally {
      inFlight = false;
      forceInteractive();
    }
  }

  document.addEventListener('click', (event) => {
    const button = event.target?.closest?.('button');
    if (!isWorkflowAction(button)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    trigger(matchesBase(button, REVIEW_BASE) ? 'review-all' : 'continue');
  }, true);

  function boot() {
    forceInteractive();
    const observer = new MutationObserver(() => forceInteractive());
    observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'aria-disabled', 'hidden'] });
    setInterval(forceInteractive, 500);
    const last = String(globalThis.__mapsSeoFinalAiActionNoticeV9597 || '');
    if (last) show(last);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
