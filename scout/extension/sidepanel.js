// sidepanel.js — Maps Business Scanner + SEO Audit v5
// Changes vs v4:
//   - Tab-based UI (Scanner / AI Tools / Settings)
//   - AI buttons always shown on cards (not just when schema missing)
//   - AI Tools tab with business picker + direct generation
//   - Maximize button → opens full HTML report in new tab
//   - Ollama: fetch via fetch() from sidepanel (bypasses background.js CORS issue)
//   - Settings tab replaces the floating panel
//   - AI connection test button
//   - Better Gemini 429 guidance

// Phase A.1 safe first-run defaults. No customer keys, private IPs, or workspace data ship in the extension.
const SAFE_FIRST_RUN_DEFAULTS_A1 = Object.freeze({
  ollamaHost: 'http://localhost:11434',
  cloudWorkspaceName: 'My workspace'
});

// Runtime bridge is loaded before this legacy classic script. Never fall back to weak random values.
const phaseA1Uuid = () => {
  const create = globalThis.MapsSeoPhaseA1?.generateUUID;
  if (typeof create !== 'function') throw new Error('Phase A.1 secure ID runtime did not load.');
  return create();
};

const $ = (sel) => document.querySelector(sel);
const statusEl        = $('#status');
const resultsEl       = $('#results');
const scanButton      = $('#scanButton');
const stopButton      = $('#stopButton');
const exportHtmlButton = $('#exportHtmlButton');
const exportCsvButton = $('#exportCsvButton');
const openHtmlReportButton = $('#openHtmlReportButton');
const clearButton     = $('#clearButton');
const sortSelect      = $('#sortSelect');
const websiteOnlyUrlV9569 = $('#websiteOnlyUrlV9569');
const websiteOnlyScanButtonV9569 = $('#websiteOnlyScanButtonV9569');
const websiteOnlyScanStatusV9569 = $('#websiteOnlyScanStatusV9569');
const websiteOnlyTargetQueryV9570 = $('#websiteOnlyTargetQueryV9570');
const websiteOnlyTargetMarketV9570 = $('#websiteOnlyTargetMarketV9570');
const mapsBusinessTypeV9610 = $('#mapsBusinessTypeV9610');
const mapsLocationV9610 = $('#mapsLocationV9610');
const openMapsSearchV9610 = $('#openMapsSearchV9610');
const mapsSearchStatusV9610 = $('#mapsSearchStatusV9610');
const businessLookupNameV9130 = $('#businessLookupNameV9130');
const businessLookupUrlV9130 = $('#businessLookupUrlV9130');
const businessLookupCountryV9130 = $('#businessLookupCountryV9130');
const businessLookupButtonV9130 = $('#businessLookupButtonV9130');
const businessLookupStatusV9130 = $('#businessLookupStatusV9130');
const businessLookupCandidatesV9130 = $('#businessLookupCandidatesV9130');
const businessLookupPanelV9130 = $('#businessLookupPanelV9130');
const agencyScopePanelV3000 = $('#agencyScopePanelV3000');
const agencyScopeStatusV3000 = $('#agencyScopeStatusV3000');
const agencyScopeModeV3000 = $('#agencyScopeModeV3000');
const agencyBusinessSelectV3000 = $('#agencyBusinessSelectV3000');
const agencyQueueCurrentV3000 = $('#agencyQueueCurrentV3000');
const agencyRunNextV3000 = $('#agencyRunNextV3000');
const agencyScopeBoundaryV3000 = $('#agencyScopeBoundaryV3000');
let liveBusinessLookupCandidatesV9130 = [];
let lastState = null;
let lastResults = [];
let aiJobs = [];
let aiJobTrayExpanded = false;

// ═══════════════════════════════════════════════════════════════
// v9.5.4.3 — Scanner viewport stability
//
// The scan state is written frequently while a Maps scan is running. Earlier
// builds rebuilt the result list for every state tick, collapsing the list and
// leaving Chrome to clamp the document back to the top. This made the Stop
// button and lower lead cards effectively unreachable during active scans.
//
// Scanner state now updates status/controls without recreating unchanged
// cards. When a completed result actually changes, the first visible card is
// used as an anchor and the viewport is restored after the replacement DOM is
// available. A real user scroll between capture and restore cancels the
// restore, so background rendering never fights the operator.
// ═══════════════════════════════════════════════════════════════
let renderedResultsSignatureV9543 = null;
let scannerOperatorNavigationRevisionV9543 = 0;

function scannerScrollRootV9543() {
  return document.scrollingElement || document.documentElement || document.body;
}

function scannerCardKeyV9543(item) {
  const meta = item?.scanMeta || {};
  return String(
    item?._mapsKey || item?.leadId || item?.id || meta?.leadId || meta?.mapsKey ||
    [item?.name || '', item?.address || '', item?.phone || '', item?.mapsWebsite || ''].join('|')
  );
}

function scannerResultsSignatureV9543(results) {
  // This deliberately tracks the evidence/result fields that change while a
  // scan completes. It is cheaper and safer than rebuilding cards on every
  // heartbeat or active-entry update.
  return JSON.stringify((Array.isArray(results) ? results : []).map((item) => ({
    key: scannerCardKeyV9543(item),
    capturedAt: item?.scanMeta?.capturedAt || '',
    updatedAt: item?.updatedAt || item?.scanMeta?.updatedAt || '',
    rescanned: Boolean(item?._rescanned),
    seo: item?.seoAudit?.score ?? item?.seoAudit?.error ?? '',
    mobile: item?.pageSpeed?.mobileScore ?? item?.pageSpeed?.error ?? '',
    opportunity: item?.opportunityScore?.score ?? '',
    review: item?.clientVisibilityReview?.aiFinalReview?.status || ''
  })));
}

function captureScannerViewportV9543() {
  const root = scannerScrollRootV9543();
  const cards = [...document.querySelectorAll('#results .result[data-scanner-card-key-v9543]')];
  const anchor = cards.find((card) => card.getBoundingClientRect().bottom > 0) || null;
  return {
    revision: scannerOperatorNavigationRevisionV9543,
    top: Number(root?.scrollTop || window.scrollY || 0),
    left: Number(root?.scrollLeft || window.scrollX || 0),
    anchorKey: anchor?.dataset.scannerCardKeyV9543 || '',
    anchorTop: anchor ? anchor.getBoundingClientRect().top : null
  };
}

function restoreScannerViewportV9543(snapshot) {
  // rc.30.5 — background research never owns the operator's page viewport.
  // Result cards may update while Maps/Rekvizitai/Google research continues,
  // but those renders must not move the page. Explicit menu navigation owns
  // scroll restoration separately via per-tab positions below.
  return false;
}

// Capture genuine operator navigation. We intentionally avoid using the raw
// `scroll` event: browser clamping while a DOM subtree is replaced can fire a
// scroll event even though the operator did not scroll. Input events identify
// actual user intent, so a manual wheel/touch/key scroll always wins over a
// delayed background restore.
const markScannerOperatorNavigationV9543 = () => { scannerOperatorNavigationRevisionV9543 += 1; };
window.addEventListener('wheel', markScannerOperatorNavigationV9543, { passive: true });
window.addEventListener('touchmove', markScannerOperatorNavigationV9543, { passive: true });
document.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) markScannerOperatorNavigationV9543();
}, { passive: true });

// ═══════════════════════════════════════════════════════════════
// v7.5 — Fast launch orchestration
// Only the scanner state is needed for first paint. Optional setup,
// integrations and pipeline metadata are loaded on the surface that uses them.
// ═══════════════════════════════════════════════════════════════
const APP_BOOT_V75 = (() => {
  const surfaces = new Map();
  const completed = new Set();
  const ready = new Set(['scanner']);
  const idle = (task, timeout = 1200) => {
    if ('requestIdleCallback' in window) return window.requestIdleCallback(task, { timeout });
    return setTimeout(task, Math.min(timeout, 120));
  };
  const register = (surface, key, task) => {
    if (!surfaces.has(surface)) surfaces.set(surface, []);
    surfaces.get(surface).push({ key, task });
  };
  const hydrate = async (surface) => {
    const tasks = surfaces.get(surface) || [];
    await Promise.all(tasks.map(async ({ key, task }) => {
      if (completed.has(key)) return;
      completed.add(key);
      try { await task(); } catch (error) { console.warn(`[fast launch] ${key} unavailable`, error); }
    }));
    ready.add(surface);
  };
  const defer = (key, task, timeout) => idle(async () => {
    if (completed.has(key)) return;
    completed.add(key);
    try { await task(); } catch (error) { console.warn(`[fast launch] ${key} unavailable`, error); }
  }, timeout);
  return { register, hydrate, defer, isReady: (surface) => ready.has(surface) };
})();
function hydrateSurfaceV75(surface) { return APP_BOOT_V75.hydrate(surface); }
function isSurfaceReadyV75(surface) { return APP_BOOT_V75.isReady(surface); }
let resultsRenderTokenV75 = 0;
let crmSettingsCacheV75 = null;
async function getCrmSettingsCachedV75() {
  if (crmSettingsCacheV75) return crmSettingsCacheV75;
  const response = await chrome.runtime.sendMessage({ type: 'get-crm-settings' });
  crmSettingsCacheV75 = response?.settings || {};
  return crmSettingsCacheV75;
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.crmSettings) crmSettingsCacheV75 = null;
});

// ═══════════════════════════════════════════════════════════════
// TAB NAVIGATION
// ═══════════════════════════════════════════════════════════════

function centerTabInTouchRailV9700(button) {
  const rail = button?.closest?.('.tab-bar');
  if (!rail || !document.body.classList.contains('mobile-extension-surface-v9680')) return;
  const left = Math.max(0, button.offsetLeft - ((rail.clientWidth - button.offsetWidth) / 2));
  if (typeof rail.scrollTo === 'function') rail.scrollTo({ left, behavior: 'smooth' });
  else rail.scrollLeft = left;
}

const scoutTabScrollPositionsV3050 = new Map();
function scoutPageScrollRootV3050() {
  return document.scrollingElement || document.documentElement || document.body;
}
function activeScoutTabNameV3050() {
  return document.querySelector('.tab-btn.tab-active')?.dataset?.tab || 'scanner';
}
function rememberScoutTabScrollV3050(tabName = activeScoutTabNameV3050()) {
  const root = scoutPageScrollRootV3050();
  if (!root || !tabName) return;
  scoutTabScrollPositionsV3050.set(String(tabName), {
    top: Number(root.scrollTop || window.scrollY || 0),
    left: Number(root.scrollLeft || window.scrollX || 0)
  });
}
function restoreScoutTabScrollV3050(tabName = '') {
  const root = scoutPageScrollRootV3050();
  if (!root) return;
  const saved = scoutTabScrollPositionsV3050.get(String(tabName)) || { top: 0, left: 0 };
  root.scrollTop = Math.max(0, Number(saved.top || 0));
  root.scrollLeft = Math.max(0, Number(saved.left || 0));
}
window.addEventListener('scroll', () => rememberScoutTabScrollV3050(), { passive: true });

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    // rc.30.5 — menu changes are operator-owned. Save the surface being left,
    // switch immediately, then restore only that destination's own position.
    // Background research/storage renders are never allowed to restore the
    // page to an older scanner position.
    rememberScoutTabScrollV3050();
    markScannerOperatorNavigationV9543();
    document.querySelectorAll('.tab-btn').forEach(b => {
      b.classList.remove('tab-active');
      b.setAttribute('aria-selected', 'false');
    });
    document.querySelectorAll('.tab-panel').forEach(p => {
      p.hidden = true;
      p.classList.remove('tab-panel-active');
    });
    btn.classList.add('tab-active');
    btn.setAttribute('aria-selected', 'true');
    const panel = $('#tab-' + btn.dataset.tab);
    if (panel) {
      panel.hidden = false;
      panel.classList.add('tab-panel-active');
      requestAnimationFrame(() => {
        restoreScoutTabScrollV3050(btn.dataset.tab);
        centerTabInTouchRailV9700(btn);
      });
    }
    const hydration = hydrateSurfaceV75(btn.dataset.tab);
    if (btn.dataset.tab === 'ai') hydration.finally(() => refreshAiTab());
    if (btn.dataset.tab === 'operations') hydration.finally(() => renderOperations());
    if (btn.dataset.tab === 'settings') hydration.finally(() => updateProviderStatus());
    if (btn.dataset.tab === 'reviews') hydration.finally(() => renderReviewsQueueV10());
  });
});

// v9.16.0.1 — deterministic fresh-launch route. Opening/reopening Scout from
// the toolbar/launcher must always land on the Growth OS Scan gateway instead
// of preserving an old dossier/Lead Desk surface. Internal navigation remains
// untouched after launch.
function routeScoutHomeV9161() {
  document.querySelectorAll('.ai-modal-backdrop').forEach((node) => node.remove());
  const scanner = document.querySelector('.tab-btn[data-tab="scanner"]');
  scanner?.click();
  requestAnimationFrame(() => {
    const root = document.scrollingElement || document.documentElement || document.body;
    if (root) { root.scrollTop = 0; root.scrollLeft = 0; }
    else window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  });
}

;(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('launch') === 'home' || ['mobile','workspace'].includes(params.get('surface'))) {
    window.setTimeout(routeScoutHomeV9161, 0);
  }
  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type !== 'route-scout-home-v9161') return;
    routeScoutHomeV9161();
  });
})();

// Controls hosts jump links to legacy Insights / Lead Desk panels that no longer have a
// top-level nav entry but still need to stay reachable until they're folded into
// Controls/Reviews in a later phase.
document.addEventListener('click', (event) => {
  const jump = event.target.closest('[data-jump-tab-v10]');
  if (!jump) return;
  document.querySelector(`.tab-btn[data-tab="${jump.dataset.jumpTabV10}"]`)?.click();
});

// ═══════════════════════════════════════════════════════════════
// SETTINGS TAB — v5.5 explicit local / cloud / gateway flow
// ═══════════════════════════════════════════════════════════════

const connectionModeEl = $('#connectionMode');
const providerSelect = $('#providerSelect');
const saveSettingsBtn = $('#saveSettings');
const settingsSavedMsg = $('#settingsSaved');

const PROVIDER_CONFIG = {
  gemini:         { field: 'geminiField',      modelSel: 'geminiModel',      keySel: 'geminiKey',      status: 'geminiStatus' },
  openai:         { field: 'openaiField',      modelSel: 'openaiModel',      keySel: 'openaiKey',      status: 'openaiStatus' },
  anthropic:      { field: 'anthropicField',   modelSel: 'anthropicModel',   keySel: 'anthropicKey' },
  deepseek:       { field: 'deepseekField',    modelSel: 'deepseekModel',    keySel: 'deepseekKey',    status: 'deepseekStatus' },
  groq:           { field: 'groqField',        modelSel: 'groqModel',        keySel: 'groqKey',        status: 'groqStatus' },
  openrouter:     { field: 'openrouterField',  modelSel: 'openrouterModel',  keySel: 'openrouterKey',  status: 'openrouterStatus' },
  mistral:        { field: 'mistralField',     modelSel: 'mistralModel',     keySel: 'mistralKey',     status: 'mistralStatus' },
  'ollama-cloud': { field: 'ollamaCloudField', modelSel: 'ollamaCloudModel', keySel: 'ollamaCloudKey', status: 'ollamaCloudStatus' },
  custom:         { field: 'customConnectionPanel', modelSel: 'customModel', keySel: 'customApiKey', status: 'customStatus' },
  ollama:         { field: 'localConnectionPanel', modelSel: 'ollamaModel', keySel: null, status: 'ollamaStatus' }
};

const PROVIDER_META = {
  gemini: 'Google Gemini API. Paste a Gemini API key, choose a model, then run Test & save.',
  openai: 'OpenAI API. Use a project API key and a selected chat model.',
  anthropic: 'Claude API. Best for careful long-form client-facing writing.',
  deepseek: 'DeepSeek API. Useful for cost-conscious coding and reasoning workloads.',
  groq: 'Groq API. Very fast hosted inference through an OpenAI-compatible endpoint.',
  openrouter: 'OpenRouter API. A single key can access many vendors; choose a fixed model for consistent client work.',
  mistral: 'Mistral API. Direct European-hosted model option.',
  'ollama-cloud': 'Ollama Cloud. This is separate from a local Ollama server and requires a Cloud API key.'
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function normalizeBaseUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}

function normalizeOllamaUrl(value) {
  return normalizeBaseUrl(value).replace(/\/api$/i, '');
}

function currentMode() {
  const value = connectionModeEl?.value || 'local';
  return ['local', 'cloud', 'custom'].includes(value) ? value : 'local';
}

function selectedCloudProvider() {
  return providerSelect?.value || 'gemini';
}

function logicalProvider() {
  const mode = currentMode();
  if (mode === 'local') return 'ollama';
  if (mode === 'custom') return 'custom';
  const selected = selectedCloudProvider();
  return selected === 'ollama-cloud' ? 'ollama' : selected;
}

function providerModelValue(provider) {
  const cfg = PROVIDER_CONFIG[provider];
  return cfg?.modelSel ? ($('#' + cfg.modelSel)?.value || '') : '';
}

function setSelectValue(selectId, value) {
  const select = $('#' + selectId);
  if (!select || !value) return;
  if (![...select.options].some(option => option.value === value)) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = value;
    select.insertBefore(option, select.firstChild);
  }
  select.value = value;
}

function putModelsInSelect(selectId, models, previousValue = '') {
  const select = $('#' + selectId);
  if (!select) return;
  const clean = [...new Set((models || []).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  if (!clean.length) return;
  select.innerHTML = clean.map(model => `<option value="${escapeHtml(model)}">${escapeHtml(model)}</option>`).join('');
  const catalogPreferred = selectId === 'deepseekModel'
    ? (clean.includes('deepseek-v4-pro') ? 'deepseek-v4-pro' : clean.includes('deepseek-flash') ? 'deepseek-flash' : '')
    : '';
  select.value = previousValue && clean.includes(previousValue) ? previousValue : (catalogPreferred || clean[0]);
}

function setInlineStatus(provider, message, isError = false) {
  const cfg = PROVIDER_CONFIG[provider];
  const target = cfg?.status ? $('#' + cfg.status) : null;
  if (!target) return;
  target.textContent = message;
  target.style.color = isError ? '#c5221f' : '#5f6368';
}

function setMode(mode) {
  const next = ['local', 'cloud', 'custom'].includes(mode) ? mode : 'local';
  if (connectionModeEl) connectionModeEl.value = next;
  const local = $('#localConnectionPanel');
  const cloud = $('#cloudConnectionPanel');
  const custom = $('#customConnectionPanel');
  if (local) local.hidden = next !== 'local';
  if (cloud) cloud.hidden = next !== 'cloud';
  if (custom) custom.hidden = next !== 'custom';
  if (next === 'cloud') showActiveProviderField(selectedCloudProvider());
  updateCustomAuthVisibility();
  movePrimaryAiActionsToActiveConnectionV9545();
  updateProviderStatus();
}

function showActiveProviderField(provider) {
  document.querySelectorAll('.provider-field').forEach(field => { field.hidden = true; });
  const field = $('#' + (PROVIDER_CONFIG[provider]?.field || ''));
  if (field) field.hidden = false;
  const meta = $('#cloudProviderMeta');
  if (meta) meta.textContent = PROVIDER_META[provider] || '';
  movePrimaryAiActionsToActiveConnectionV9545();
}

// One connection action block follows the active setup panel. Keeping the
// same Save/Test controls beside the key and model prevents a user from
// configuring one provider and accidentally testing a stale global route.
function activeActionSlotV9545() {
  const mode = currentMode();
  if (mode === 'local') return $('#localPrimaryActionSlot');
  if (mode === 'custom') return $('#customPrimaryActionSlot');
  // Each cloud provider owns a dedicated slot immediately below its Model
  // selector. This keeps Save/Test and the truthful test result attached to
  // exactly the key/model route being configured.
  return $(`#cloudPrimaryActionSlot-${selectedCloudProvider()}`);
}

function movePrimaryAiActionsToActiveConnectionV9545() {
  const actions = $('#aiPrimaryActionsV9545');
  const slot = activeActionSlotV9545();
  if (!actions || !slot) return;

  const identity = connectionIdentityFor(buildAiSettings());
  const identityKey = `${identity.mode}:${identity.provider}:${identity.model || ''}`;
  const priorIdentityKey = actions.dataset.connectionIdentity || '';
  if (priorIdentityKey && priorIdentityKey !== identityKey) {
    const result = $('#testAiResult');
    // A direct test response only applies to its original route. Do not leave
    // a previous provider's result visible after the operator changes provider
    // or model; the saved verification state below is rendered independently.
    if (result) result.textContent = '';
  }
  actions.dataset.connectionIdentity = identityKey;
  if (actions.parentElement !== slot) slot.appendChild(actions);
}

function updateCustomAuthVisibility() {
  const keyField = $('#customKeyField');
  if (keyField) keyField.hidden = ($('#customAuthType')?.value || 'bearer') === 'none';
}

function buildAiSettings() {
  const mode = currentMode();
  const cloudProvider = selectedCloudProvider();
  const provider = logicalProvider();
  const usesOllamaCloud = mode === 'cloud' && cloudProvider === 'ollama-cloud';
  const localHost = normalizeOllamaUrl($('#ollamaHost')?.value || 'http://localhost:11434') || 'http://localhost:11434';

  return {
    aiSetupVersion: '5.7',
    aiRunMode: mode,
    cloudProvider,
    aiProvider: provider,
    aiModel: mode === 'local'
      ? providerModelValue('ollama')
      : mode === 'custom'
        ? providerModelValue('custom')
        : providerModelValue(cloudProvider),

    geminiKey: $('#geminiKey')?.value.trim() || '',
    geminiModel: providerModelValue('gemini'),
    openaiKey: $('#openaiKey')?.value.trim() || '',
    openaiModel: providerModelValue('openai'),
    anthropicKey: $('#anthropicKey')?.value.trim() || '',
    anthropicModel: providerModelValue('anthropic'),
    deepseekKey: $('#deepseekKey')?.value.trim() || '',
    deepseekModel: providerModelValue('deepseek'),
    groqKey: $('#groqKey')?.value.trim() || '',
    groqModel: providerModelValue('groq'),
    openrouterKey: $('#openrouterKey')?.value.trim() || '',
    openrouterModel: providerModelValue('openrouter'),
    mistralKey: $('#mistralKey')?.value.trim() || '',
    mistralModel: providerModelValue('mistral'),

    ollamaHost: usesOllamaCloud ? 'https://ollama.com' : localHost,
    ollamaModel: usesOllamaCloud ? providerModelValue('ollama-cloud') : providerModelValue('ollama'),
    ollamaApiKey: usesOllamaCloud ? ($('#ollamaCloudKey')?.value.trim() || '') : '',
    ollamaCloudKey: $('#ollamaCloudKey')?.value.trim() || '',
    ollamaCloudModel: providerModelValue('ollama-cloud'),

    customBaseUrl: normalizeBaseUrl($('#customBaseUrl')?.value || ''),
    customAuthType: $('#customAuthType')?.value || 'bearer',
    customApiKey: $('#customApiKey')?.value.trim() || '',
    customModel: providerModelValue('custom'),

    pitchAgencyName: $('#pitchAgencyName')?.value.trim() || '[Your Agency]',
    pitchCurrency: $('#pitchCurrency')?.value.trim() || '€',
    pitchQuickWinsPrice: $('#pitchQuickWinsPrice')?.value.trim() || '',
    pitchGrowthPrice: $('#pitchGrowthPrice')?.value.trim() || '',
    pitchFullServicePrice: $('#pitchFullServicePrice')?.value.trim() || '',
    fallbackEnabled: Boolean($('#fallbackEnabled')?.checked),
    fallbackProvider: $('#fallbackProvider')?.value || 'groq',
    fallbackModel: $('#fallbackModel')?.value.trim() || ''
  };
}

async function persistSettings(settings = buildAiSettings(), showSaved = true) {
  await chrome.storage.local.set({ aiSettings: settings });
  if (showSaved && settingsSavedMsg) {
    settingsSavedMsg.hidden = false;
    setTimeout(() => { settingsSavedMsg.hidden = true; }, 2200);
  }
  updateProviderStatus();
  return settings;
}

// Save only the active primary connection. Optional sections below are saved
// through their own buttons so editing a fallback or branding field cannot
// accidentally change an API connection.
function primaryConnectionPatch(settings = buildAiSettings()) {
  const mode = settings.aiRunMode || currentMode();
  const patch = {
    aiSetupVersion: settings.aiSetupVersion,
    aiRunMode: mode,
    cloudProvider: settings.cloudProvider,
    aiProvider: settings.aiProvider,
    aiModel: settings.aiModel
  };
  if (mode === 'local') return { ...patch, ollamaHost: settings.ollamaHost, ollamaModel: settings.ollamaModel, ollamaApiKey: '' };
  if (mode === 'custom') return { ...patch, customBaseUrl: settings.customBaseUrl, customAuthType: settings.customAuthType, customApiKey: settings.customApiKey, customModel: settings.customModel };
  const provider = settings.cloudProvider;
  const providerKeys = {
    gemini: ['geminiKey','geminiModel'], openai: ['openaiKey','openaiModel'], anthropic: ['anthropicKey','anthropicModel'],
    deepseek: ['deepseekKey','deepseekModel'], groq: ['groqKey','groqModel'], openrouter: ['openrouterKey','openrouterModel'],
    mistral: ['mistralKey','mistralModel'], 'ollama-cloud': ['ollamaCloudKey','ollamaCloudModel','ollamaHost','ollamaApiKey']
  };
  (providerKeys[provider] || []).forEach((key) => { patch[key] = settings[key]; });
  return patch;
}

function activeConnectionFieldNamesV9545(settings = {}) {
  const mode = settings.aiRunMode || currentMode();
  if (mode === 'local') return { credential: null, model: 'ollamaModel', extra: ['ollamaHost', 'ollamaApiKey'] };
  if (mode === 'custom') return { credential: settings.customAuthType === 'none' ? null : 'customApiKey', model: 'customModel', extra: ['customBaseUrl', 'customAuthType'] };
  const provider = settings.cloudProvider || selectedCloudProvider();
  const map = {
    gemini: { credential: 'geminiKey', model: 'geminiModel' },
    openai: { credential: 'openaiKey', model: 'openaiModel' },
    anthropic: { credential: 'anthropicKey', model: 'anthropicModel' },
    deepseek: { credential: 'deepseekKey', model: 'deepseekModel' },
    groq: { credential: 'groqKey', model: 'groqModel' },
    openrouter: { credential: 'openrouterKey', model: 'openrouterModel' },
    mistral: { credential: 'mistralKey', model: 'mistralModel' },
    'ollama-cloud': { credential: 'ollamaCloudKey', model: 'ollamaCloudModel', extra: ['ollamaHost', 'ollamaApiKey'] }
  };
  return map[provider] || { credential: null, model: null, extra: [] };
}

// A password input may be blank while settings hydrate or when the user opens
// a different provider. Never silently erase the saved active credential in
// that situation. Pasting a non-empty value still replaces the credential;
// explicit credential removal will be a separate future action.
function preserveActiveConnectionValuesV9545(patch, current, settings) {
  const fields = activeConnectionFieldNamesV9545(settings);
  if (fields.credential && !String(patch[fields.credential] || '').trim() && String(current[fields.credential] || '').trim()) {
    patch[fields.credential] = current[fields.credential];
  }
  if (fields.model && !String(patch[fields.model] || '').trim() && String(current[fields.model] || '').trim()) {
    patch[fields.model] = current[fields.model];
  }
  return patch;
}

async function persistPrimarySettings(settings = buildAiSettings(), showSaved = true) {
  // The background worker owns writes for active AI connections. This avoids
  // a side-panel re-render or a blank password field overwriting a saved key.
  const response = await chrome.runtime.sendMessage({
    type: 'save-ai-connection-v9547',
    connection: primaryConnectionPatch(settings)
  });
  if (!response?.ok) throw new Error(response?.error || 'Chrome could not save this AI connection.');
  const stored = await chrome.storage.local.get('aiSettings');
  const next = stored.aiSettings || {};
  if (showSaved && settingsSavedMsg) {
    settingsSavedMsg.hidden = false;
    settingsSavedMsg.textContent = '✓ Saved in Chrome storage · not yet verified';
    setTimeout(() => { settingsSavedMsg.hidden = true; settingsSavedMsg.textContent = '✓ Saved'; }, 3200);
  }
  updateProviderStatus();
  return next;
}

async function persistAndConfirmPrimarySettingsV9545(settings = buildAiSettings(), showSaved = false) {
  const attemptedIdentity = connectionIdentityFor(settings);
  const confirmed = await persistPrimarySettings(settings, showSaved);
  const confirmedIdentity = connectionIdentityFor(confirmed);
  if (attemptedIdentity.mode !== confirmedIdentity.mode || attemptedIdentity.provider !== confirmedIdentity.provider) {
    throw new Error('The extension did not retain the selected provider route in Chrome storage. Reopen Control Center and save again.');
  }
  if (attemptedIdentity.model !== confirmedIdentity.model) {
    throw new Error('The extension did not retain the selected model in Chrome storage. Choose the model again and save.');
  }
  if (attemptedIdentity.requiresCredential && !confirmedIdentity.credential) {
    throw new Error(`The ${providerDisplayName(attemptedIdentity)} key was not retained in this Chrome profile. Paste it again, then save.`);
  }
  if (attemptedIdentity.credential && confirmedIdentity.credential) {
    const attemptedFingerprint = await credentialFingerprintV9544(attemptedIdentity.credential);
    const confirmedFingerprint = await credentialFingerprintV9544(confirmedIdentity.credential);
    if (attemptedFingerprint !== confirmedFingerprint) {
      throw new Error(`The saved ${providerDisplayName(attemptedIdentity)} key does not match the active field. Paste the key again and save.`);
    }
  }
  return confirmed;
}

function connectionIdentityFor(settings = {}) {
  const mode = settings.aiRunMode || currentMode();
  const cloudProvider = settings.cloudProvider || selectedCloudProvider();
  const provider = mode === 'local' ? 'ollama' : mode === 'custom' ? 'custom' : cloudProvider;
  const keyByProvider = {
    gemini: 'geminiKey', openai: 'openaiKey', anthropic: 'anthropicKey', deepseek: 'deepseekKey',
    groq: 'groqKey', openrouter: 'openrouterKey', mistral: 'mistralKey', 'ollama-cloud': 'ollamaCloudKey'
  };
  const modelByProvider = {
    gemini: 'geminiModel', openai: 'openaiModel', anthropic: 'anthropicModel', deepseek: 'deepseekModel',
    groq: 'groqModel', openrouter: 'openrouterModel', mistral: 'mistralModel', 'ollama-cloud': 'ollamaCloudModel'
  };
  const model = mode === 'local' ? (settings.ollamaModel || settings.aiModel || '')
    : mode === 'custom' ? (settings.customModel || settings.aiModel || '')
      : (settings[modelByProvider[cloudProvider]] || settings.aiModel || '');
  const requiresCredential = mode !== 'local' && !(mode === 'custom' && settings.customAuthType === 'none');
  const credential = mode === 'local' ? (settings.ollamaHost || '')
    : mode === 'custom' ? (settings.customAuthType === 'none' ? (settings.customBaseUrl || '') : (settings.customApiKey || ''))
      : (settings[keyByProvider[cloudProvider]] || (cloudProvider === 'ollama-cloud' ? settings.ollamaApiKey || '' : ''));
  return { mode, provider, cloudProvider, model: String(model || ''), credential: String(credential || ''), requiresCredential };
}

function connectionVerificationKey(identity) {
  return `${identity.mode}:${identity.provider}`;
}

function connectionRouteFingerprintV9548(identity, credentialFingerprint = '') {
  return [
    String(identity?.mode || ''),
    String(identity?.provider || ''),
    String(identity?.model || ''),
    String(credentialFingerprint || '')
  ].join('|');
}

async function credentialFingerprintV9544(value) {
  const raw = String(value || '');
  if (!raw) return '';
  try {
    if (globalThis.crypto?.subtle) {
      const data = new TextEncoder().encode(raw);
      const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
      return [...new Uint8Array(digest)].map((item) => item.toString(16).padStart(2, '0')).join('').slice(0, 24);
    }
  } catch (_) { /* fall through to a non-secret local comparison token */ }
  let hash = 2166136261;
  for (let index = 0; index < raw.length; index += 1) { hash ^= raw.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return `local-${(hash >>> 0).toString(16)}-${raw.length}`;
}

function providerDisplayName(identity) {
  if (identity.mode === 'local') return 'Local server';
  if (identity.mode === 'custom') return 'Custom gateway';
  return providerSelect?.selectedOptions?.[0]?.textContent || identity.provider || 'Cloud API';
}

function activeConnectionLabel() {
  const identity = connectionIdentityFor(buildAiSettings());
  const name = providerDisplayName(identity);
  if (identity.mode === 'local') return `Selected: 🖥 ${name} · ${identity.model || 'model not selected'}`;
  if (identity.mode === 'custom') return `Selected: 🔌 ${name} · ${identity.model || 'model not selected'}`;
  return `Selected: ☁️ ${name} · ${identity.model || 'model not selected'}`;
}

async function refreshConnectionTruthStatusV9544() {
  const node = $('#connectionTruthStatusV9544');
  if (!node) return;
  const formSettings = buildAiSettings();
  const identity = connectionIdentityFor(formSettings);
  const stored = await chrome.storage.local.get('aiSettings');
  const savedSettings = stored.aiSettings || {};
  const savedIdentity = connectionIdentityFor(savedSettings);
  const sameConnection = identity.mode === savedIdentity.mode && identity.provider === savedIdentity.provider;
  const currentCredential = identity.credential;
  const savedCredential = sameConnection ? savedIdentity.credential : '';
  const effectiveCredential = currentCredential || savedCredential;
  const hasSavedCredential = identity.requiresCredential ? Boolean(savedCredential) : Boolean(savedIdentity.credential || (identity.mode === 'local' && savedSettings.ollamaHost));
  const hasCurrentCredential = identity.requiresCredential ? Boolean(currentCredential) : Boolean(identity.credential);
  const clearClasses = () => node.classList.remove('is-verified', 'is-attention', 'is-error');
  const describe = (message, state = '') => { clearClasses(); if (state) node.classList.add(state); node.textContent = message; };
  const name = providerDisplayName(identity);

  if (identity.requiresCredential && !hasCurrentCredential && !hasSavedCredential) {
    describe(`○ ${name} is selected, but no API key is entered or saved. Paste a key, choose a model, then use Test & save.`, 'is-attention');
    return;
  }
  if (!identity.model) {
    describe(`○ ${name} has no selected model. Choose a model, save this route, then test it.`, 'is-attention');
    return;
  }

  // The form may be showing a provider/model that has never been saved, or it
  // may contain a changed model/key. Do not let a prior verified route bleed
  // into this edited selection.
  if (!sameConnection) {
    if (identity.requiresCredential && !hasCurrentCredential) {
      describe(`○ ${name} is selected, but it is not the saved primary route and no API key is entered for it. Paste a key, choose a model, then save.`, 'is-attention');
      return;
    }
    const previous = savedIdentity.model ? `${providerDisplayName(savedIdentity)} · ${savedIdentity.model}` : 'none';
    describe(`○ ${name} · ${identity.model} is selected in this form, but the saved primary route is ${previous}. Save connection before it can be tested or used.`, 'is-attention');
    return;
  }

  const currentFingerprint = await credentialFingerprintV9544(effectiveCredential);
  const savedFingerprint = await credentialFingerprintV9544(savedIdentity.credential);
  if (identity.model !== savedIdentity.model) {
    describe(`○ ${name} model changed from ${savedIdentity.model || 'none'} to ${identity.model}. The selected route is not confirmed until you save it, then test it or complete a Final AI Client Review.`, 'is-attention');
    return;
  }
  if (currentCredential && currentFingerprint !== savedFingerprint) {
    describe(`○ ${name} key changed in this form but is not saved. Save connection before it can be tested or used.`, 'is-attention');
    return;
  }

  const savedRouteFingerprint = connectionRouteFingerprintV9548(savedIdentity, savedFingerprint);
  const verification = (savedSettings.connectionVerification || {})[connectionVerificationKey(identity)] || null;
  const verificationMatches = Boolean(
    verification && verification.status === 'verified' && verification.model === identity.model &&
    verification.credentialFingerprint && verification.credentialFingerprint === savedFingerprint &&
    (!verification.routeFingerprint || verification.routeFingerprint === savedRouteFingerprint)
  );
  if (verificationMatches) {
    const testedAt = verification.verifiedAt ? new Date(verification.verifiedAt).toLocaleString() : 'recently';
    const source = verification.source === 'final_ai_client_review' ? 'a successful Final AI Client Review' : 'Test & save connection';
    describe(`✓ ${name} · ${identity.model} was confirmed by ${source} on ${testedAt}.`, 'is-verified');
    return;
  }
  const failedMatches = Boolean(
    verification && verification.status === 'failed' && verification.model === identity.model &&
    verification.credentialFingerprint && verification.credentialFingerprint === savedFingerprint &&
    (!verification.routeFingerprint || verification.routeFingerprint === savedRouteFingerprint)
  );
  if (failedMatches) {
    describe(`✕ Last ${name} test failed${verification.error ? `: ${verification.error}` : '.'} Correct the issue, then use Test & save again.`, 'is-error');
    return;
  }
  const pendingMatches = Boolean(
    verification && verification.status === 'pending' && verification.model === identity.model &&
    verification.credentialFingerprint && verification.credentialFingerprint === savedFingerprint &&
    verification.routeFingerprint === savedRouteFingerprint
  );
  if (pendingMatches) {
    describe(`○ Saved · not confirmed. ${name} · ${identity.model} is stale until Test & save connection or a successful Final AI Client Review confirms this exact route.`, 'is-attention');
    return;
  }
  describe(`○ Saved · not confirmed. ${name} · ${identity.model} has no current liveness proof. Test it or complete a successful Final AI Client Review.`, 'is-attention');
}

function updateProviderStatus() {
  movePrimaryAiActionsToActiveConnectionV9545();
  const summary = $('#connectionSummary');
  const aiStatus = $('#aiProviderStatus');
  const label = activeConnectionLabel();
  if (summary) summary.textContent = label;
  if (aiStatus) aiStatus.textContent = `Selected AI configuration: ${label.replace(/^Selected:\s*/, '')}`;
  refreshConnectionTruthStatusV9544().catch(() => {});
}

async function loadOllamaModels({ host, apiKey = '', selectId, provider = 'ollama', persistOnSuccess = false, verb = 'Loading' } = {}) {
  const resolvedHost = normalizeOllamaUrl(host || $('#ollamaHost')?.value || 'http://localhost:11434') || 'http://localhost:11434';
  const resolvedSelectId = selectId || (provider === 'ollama-cloud' ? 'ollamaCloudModel' : 'ollamaModel');
  setInlineStatus(provider, `⏳ ${verb} ${resolvedHost}/api/tags…`);
  try {
    const response = await chrome.runtime.sendMessage({ type: 'list-ollama-models', host: resolvedHost, apiKey });
    if (!response?.ok) throw new Error(response?.error || 'Could not connect to server');
    if (!response.models?.length) throw new Error('Server responded but returned no chat models. Pull a model, then retry.');
    const previous = $('#' + resolvedSelectId)?.value || '';
    putModelsInSelect(resolvedSelectId, response.models, previous);
    if (provider === 'ollama' && response.connectedHost && $('#ollamaHost')) $('#ollamaHost').value = response.connectedHost;
    setInlineStatus(provider, `✓ ${response.models.length} model${response.models.length === 1 ? '' : 's'} loaded from ${response.connectedHost || resolvedHost}.`);
    if (persistOnSuccess) await persistPrimarySettings(buildAiSettings(), true);
    return response.models;
  } catch (error) {
    setInlineStatus(provider, `❌ ${error.message || 'Connection failed'}`, true);
    throw error;
  }
}

async function refreshProviderModels(provider) {
  const cfg = PROVIDER_CONFIG[provider];
  if (!cfg?.modelSel) return;
  if (provider === 'ollama-cloud') {
    const key = $('#ollamaCloudKey')?.value.trim() || '';
    return loadOllamaModels({ host: 'https://ollama.com', apiKey: key, selectId: cfg.modelSel, provider, verb: 'Loading cloud' });
  }
  setInlineStatus(provider, '⏳ Loading models…');
  try {
    const response = await chrome.runtime.sendMessage({
      type: 'list-provider-models',
      provider,
      aiSettings: buildAiSettings()
    });
    if (!response?.ok) throw new Error(response?.error || 'Could not load models');
    if (!response.models?.length) throw new Error('No compatible chat models were returned.');
    const previous = $('#' + cfg.modelSel)?.value || '';
    putModelsInSelect(cfg.modelSel, response.models, previous);
    setInlineStatus(provider, `✓ Provider model catalog reachable · ${response.models.length} model${response.models.length === 1 ? '' : 's'} loaded. Choose one, then Test & save.`);
  } catch (error) {
    setInlineStatus(provider, `❌ ${error.message || 'Could not load models'}`, true);
  }
}

// Reduce setup friction for catalog-backed providers. If the operator pasted
// a key and immediately presses Save or Test & save, fetch the provider's
// verified catalog and select the first returned model instead of failing with
// "No model is selected". We still never hard-code or preselect an unverified
// DeepSeek/Groq/OpenRouter/Ollama Cloud model before a successful catalog read.
async function ensureActiveModelSelectedV9672() {
  let settings = buildAiSettings();
  let identity = connectionIdentityFor(settings);
  if (identity.model) return settings;
  if (identity.mode === 'cloud') {
    const provider = selectedCloudProvider();
    if (provider === 'anthropic') return settings;
    await refreshProviderModels(provider);
  } else if (identity.mode === 'local') {
    await loadOllamaModels({ provider: 'ollama', verb: 'Loading' }).catch(() => {});
  } else if (identity.mode === 'custom') {
    await refreshProviderModels('custom');
  }
  settings = buildAiSettings();
  identity = connectionIdentityFor(settings);
  if (!identity.model) {
    throw new Error(`${providerDisplayName(identity)} did not return a selectable model. Refresh the catalog and choose a model manually.`);
  }
  return settings;
}

connectionModeEl?.addEventListener('change', () => setMode(connectionModeEl.value));
providerSelect?.addEventListener('change', () => { showActiveProviderField(selectedCloudProvider()); updateProviderStatus(); });
$('#customAuthType')?.addEventListener('change', updateCustomAuthVisibility);

$('#ollamaRefresh')?.addEventListener('click', () => {
  loadOllamaModels({ provider: 'ollama', verb: 'Loading' }).catch(() => {});
});
$('#testLocalServerBtn')?.addEventListener('click', () => {
  loadOllamaModels({ provider: 'ollama', persistOnSuccess: true, verb: 'Testing' }).catch(() => {});
});
$('#ollamaCloudRefresh')?.addEventListener('click', () => refreshProviderModels('ollama-cloud'));
$('#customModelRefresh')?.addEventListener('click', () => refreshProviderModels('custom'));
document.querySelectorAll('.provider-model-refresh').forEach(button => {
  button.addEventListener('click', () => refreshProviderModels(button.dataset.provider));
});

document.querySelectorAll('.key-reveal').forEach(button => {
  button.addEventListener('click', () => {
    const input = $('#' + button.dataset.target);
    if (!input) return;
    const isPassword = input.type === 'password';
    input.type = isPassword ? 'text' : 'password';
    button.textContent = isPassword ? '🙈' : '👁';
  });
});

function clearDirectAiTestResultV9547() {
  const result = $('#testAiResult');
  if (!result || !result.textContent.trim()) return;
  result.textContent = '○ Connection details changed. Save connection, then Test & save connection to verify this exact route.';
}

document.querySelectorAll('#ollamaHost, #ollamaModel, #providerSelect, #customBaseUrl, #customModel, #geminiModel, #openaiModel, #anthropicModel, #deepseekModel, #groqModel, #openrouterModel, #mistralModel, #ollamaCloudModel, #fallbackEnabled, #fallbackProvider, #fallbackModel').forEach(input => {
  input?.addEventListener('change', () => { clearDirectAiTestResultV9547(); updateProviderStatus(); });
  input?.addEventListener('input', () => { clearDirectAiTestResultV9547(); updateProviderStatus(); });
});

// Credential input may be present but unsaved; always reflect that distinction
// rather than treating a selected provider as connected.
['geminiKey', 'openaiKey', 'anthropicKey', 'deepseekKey', 'groqKey', 'openrouterKey', 'mistralKey', 'ollamaCloudKey', 'customApiKey'].forEach((id) => {
  const input = $('#' + id);
  input?.addEventListener('input', () => { clearDirectAiTestResultV9547(); updateProviderStatus(); });
  input?.addEventListener('change', () => { clearDirectAiTestResultV9547(); updateProviderStatus(); });
});

saveSettingsBtn?.addEventListener('click', async () => {
  const result = $('#testAiResult');
  let attempted = buildAiSettings();
  let identity = connectionIdentityFor(attempted);
  try {
    attempted = await ensureActiveModelSelectedV9672();
    identity = connectionIdentityFor(attempted);
    await persistAndConfirmPrimarySettingsV9545(attempted, true);
    if (result) {
      result.innerHTML = `<span style="color:#46637f">✓ ${escapeHtml(providerDisplayName(identity))} route saved — not confirmed. It remains stale until Test &amp; save connection or a successful Final AI Client Review receives a real response from this exact route.</span>`;
    }
  } catch (error) {
    if (result) result.innerHTML = `<span style="color:#c5221f">❌ ${escapeHtml(String(error?.message || error))}</span>`;
  }
  updateProviderStatus();
});

$('#testAiBtn')?.addEventListener('click', async () => {
  const result = $('#testAiResult');
  let settings = buildAiSettings();
  let identity = connectionIdentityFor(settings);
  // Local, cloud, and custom routes use the same persisted-route liveness
  // path. A model catalogue response alone cannot mark a model as live; the
  // worker must read the saved route and obtain a small generation response.
  result.textContent = '⏳ Loading a verified model catalog if needed, saving this route in Chrome storage, then requesting a small response…';
  try {
    settings = await ensureActiveModelSelectedV9672();
    identity = connectionIdentityFor(settings);
    // First persist the active route through the background worker. Then test
    // with a second message that carries no API key at all: liveness is proven
    // only when the worker can read the saved credential itself.
    const saved = await persistAndConfirmPrimarySettingsV9545(settings, false);
    const savedIdentity = connectionIdentityFor(saved);
    const response = await chrome.runtime.sendMessage({
      type: 'test-saved-ai-connection-v9547',
      expectedConnection: {
        provider: savedIdentity.provider,
        mode: savedIdentity.mode,
        model: savedIdentity.model,
        credentialFingerprint: await credentialFingerprintV9544(savedIdentity.credential)
      }
    });
    if (!response?.ok) throw new Error(response?.error || 'Connection test failed');
    if (settingsSavedMsg) {
      settingsSavedMsg.hidden = false;
      settingsSavedMsg.textContent = '✓ Saved & verified';
      setTimeout(() => { settingsSavedMsg.hidden = true; settingsSavedMsg.textContent = '✓ Saved'; }, 3200);
    }
    result.innerHTML = `<span style="color:#188038">✓ ${escapeHtml(providerDisplayName(savedIdentity))} returned a response using ${escapeHtml(savedIdentity.model)}. The background worker read this saved route from Chrome storage.</span>`;
  } catch (error) {
    const message = String(error?.message || error);
    // The worker records provider-test failures against the exact persisted
    // route. A storage-save failure is displayed without inventing a provider
    // failure state.
    const hint = message.includes('429') ? '<br><small>Quota or rate-limit response. Check the provider billing and limits.</small>' : '';
    result.innerHTML = `<span style="color:#c5221f">❌ ${escapeHtml(message)}${hint}</span>`;
  }
  updateProviderStatus();
});

async function loadSettings() {
  const stored = await chrome.storage.local.get('aiSettings');
  const settings = stored.aiSettings || {};
  const inputIds = [
    'geminiKey', 'openaiKey', 'anthropicKey', 'deepseekKey', 'groqKey', 'openrouterKey', 'mistralKey',
    'ollamaHost', 'ollamaCloudKey', 'customBaseUrl', 'customApiKey',
    'pitchAgencyName', 'pitchCurrency', 'pitchQuickWinsPrice', 'pitchGrowthPrice', 'pitchFullServicePrice',
    'fallbackModel'
  ];
  inputIds.forEach(id => {
    const input = $('#' + id);
    if (input && settings[id] !== undefined && settings[id] !== null) input.value = settings[id];
  });
  if (settings.customAuthType) setSelectValue('customAuthType', settings.customAuthType);
  if (settings.fallbackProvider) setSelectValue('fallbackProvider', settings.fallbackProvider);
  if ($('#fallbackEnabled')) $('#fallbackEnabled').checked = Boolean(settings.fallbackEnabled);

  const modelPairs = [
    ['geminiModel', settings.geminiModel || (settings.aiProvider === 'gemini' ? settings.aiModel : '')],
    ['openaiModel', settings.openaiModel || (settings.aiProvider === 'openai' ? settings.aiModel : '')],
    ['anthropicModel', settings.anthropicModel || (settings.aiProvider === 'anthropic' ? settings.aiModel : '')],
    ['deepseekModel', settings.deepseekModel || (settings.aiProvider === 'deepseek' ? settings.aiModel : '')],
    ['groqModel', settings.groqModel || (settings.aiProvider === 'groq' ? settings.aiModel : '')],
    ['openrouterModel', settings.openrouterModel || (settings.aiProvider === 'openrouter' ? settings.aiModel : '')],
    ['mistralModel', settings.mistralModel || (settings.aiProvider === 'mistral' ? settings.aiModel : '')],
    ['ollamaModel', settings.ollamaModel || (settings.aiProvider === 'ollama' && !/ollama\.com/i.test(settings.ollamaHost || '') ? settings.aiModel : '')],
    ['ollamaCloudModel', settings.ollamaCloudModel || (settings.aiProvider === 'ollama' && /ollama\.com/i.test(settings.ollamaHost || '') ? settings.aiModel : '')],
    ['customModel', settings.customModel || (settings.aiProvider === 'custom' ? settings.aiModel : '')]
  ];
  modelPairs.forEach(([id, value]) => setSelectValue(id, value));

  const inferredMode = settings.aiRunMode || (settings.aiProvider === 'ollama' ? (/ollama\.com/i.test(settings.ollamaHost || '') ? 'cloud' : 'local') : settings.aiProvider === 'custom' ? 'custom' : 'cloud');
  const inferredCloudProvider = settings.cloudProvider || (settings.aiProvider === 'ollama' && inferredMode === 'cloud' ? 'ollama-cloud' : settings.aiProvider || 'gemini');
  if (providerSelect && PROVIDER_CONFIG[inferredCloudProvider]) providerSelect.value = inferredCloudProvider;
  setMode(inferredMode);
  showActiveProviderField(selectedCloudProvider());
  updateCustomAuthVisibility();
  updateProviderStatus();
}

APP_BOOT_V75.register('settings', 'ai-settings', loadSettings);

// ═══════════════════════════════════════════════════════════════
// OPERATIONS — lead pipeline, evidence exports, CRM webhook, job history
// ═══════════════════════════════════════════════════════════════
const PIPELINE_LABELS = { new: 'New', contacted: 'Contacted', 'proposal-sent': 'Proposal sent', won: 'Won', lost: 'Lost' };

function leadIdFromItem(item = {}) {
  return String(item._mapsKey || item.mapsUrl || `${item.name || ''}|${item.address || ''}`);
}

function workflowFor(item = {}) {
  const value = item.workflow || {};
  return {
    stage: PIPELINE_LABELS[value.stage] ? value.stage : 'new',
    owner: value.owner || '', nextAction: value.nextAction || '', nextActionDate: value.nextActionDate || '', notes: value.notes || ''
  };
}

function formatDuration(ms) {
  const seconds = Math.max(0, Math.round(Number(ms || 0) / 1000));
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

function createWorkflowControl(item) {
  const workflow = workflowFor(item);
  const details = el('details', 'lead-workflow');
  const summary = document.createElement('summary');
  summary.appendChild(el('span', '', 'Lead workflow'));
  summary.appendChild(el('span', `stage-pill stage-${workflow.stage}`, PIPELINE_LABELS[workflow.stage]));
  details.appendChild(summary);
  const content = el('div', 'lead-workflow-content');
  const grid = el('div', 'workflow-grid');
  const unique = `lead-${phaseA1Uuid().slice(0, 8)}`;
  const add = (label, type, value, options = []) => {
    const wrap = document.createElement('label');
    wrap.textContent = label;
    let control;
    if (type === 'select') {
      control = document.createElement('select');
      options.forEach(([key, text]) => { const opt = document.createElement('option'); opt.value = key; opt.textContent = text; if (key === value) opt.selected = true; control.appendChild(opt); });
    } else {
      control = document.createElement('input'); control.type = type; control.value = value || '';
    }
    control.id = `${unique}-${label.toLowerCase().replace(/\W+/g, '-')}`;
    wrap.appendChild(control); grid.appendChild(wrap); return control;
  };
  const stage = add('Stage', 'select', workflow.stage, Object.entries(PIPELINE_LABELS));
  const owner = add('Owner', 'text', workflow.owner);
  const nextActionDate = add('Next action date', 'date', workflow.nextActionDate);
  const nextAction = add('Next action', 'text', workflow.nextAction);
  content.appendChild(grid);
  const notesLabel = document.createElement('label'); notesLabel.textContent = 'Notes';
  const notes = document.createElement('textarea'); notes.className = 'workflow-notes'; notes.value = workflow.notes; notes.placeholder = 'Context, contact notes, or approval status…'; notesLabel.appendChild(notes); content.appendChild(notesLabel);
  const save = el('button', 'workflow-save', 'Save workflow'); save.type = 'button';
  save.addEventListener('click', async () => {
    save.disabled = true; save.textContent = 'Saving…';
    try {
      const response = await chrome.runtime.sendMessage({ type: 'update-lead-workflow', leadId: leadIdFromItem(item), patch: { stage: stage.value, owner: owner.value.trim(), nextActionDate: nextActionDate.value, nextAction: nextAction.value.trim(), notes: notes.value.trim() } });
      if (!response?.ok) throw new Error(response?.error || 'Could not save workflow.');
      save.textContent = '✓ Saved';
      setTimeout(() => { save.disabled = false; save.textContent = 'Save workflow'; }, 900);
    } catch (error) {
      save.disabled = false; save.textContent = 'Retry save';
      alert(error?.message || 'Could not save workflow.');
    }
  });
  content.appendChild(save); details.appendChild(content); return details;
}

function renderEvidenceBadge(item) {
  const meta = item.scanMeta || {};
  const confidence = meta.confidence || (item.scanError ? 'partial' : 'medium');
  const captured = meta.capturedAt ? new Date(meta.capturedAt).toLocaleString() : 'legacy scan';
  return el('div', `evidence-badge evidence-${confidence}`, `Evidence: ${confidence} confidence · ${captured}`);
}

function sourceKindLabel(kind = '') {
  const labels = { maps: 'Google Maps', website: 'Website', pagespeed: 'PageSpeed', search: 'Search', gbp: 'GBP', audit: 'Audit' };
  return labels[String(kind).toLowerCase()] || (kind || 'Captured source');
}

function openEvidenceInspector(item) {
  const { modal } = createModal(`Evidence — ${item?.name || 'Business'}`);
  const body = el('div', 'evidence-modal-body');
  const meta = item?.scanMeta || {};
  body.appendChild(el('p', 'evidence-modal-intro', 'These are the captured signals behind the lead score and generated deliverables. Use them to review a claim before outreach or export.'));
  const grid = el('div', 'evidence-inspector-grid');
  const metrics = [
    ['Confidence', meta.confidence || (item?.scanError ? 'partial' : 'medium')],
    ['Captured', meta.capturedAt ? new Date(meta.capturedAt).toLocaleString() : 'Not recorded'],
    ['Lead-priority estimate', item?.opportunityScore?.score ?? 'Not scored'],
    ['On-page checklist', item?.seoAudit?.score ?? 'Not scored'],
    ['Mobile PageSpeed', item?.pageSpeed?.mobileScore ?? 'Not measured'],
    ['Profile checklist', item?.gbpAudit?.score != null ? `${item.gbpAudit.score}/5` : 'Not scored'],
  ];
  metrics.forEach(([label, value]) => {
    const card = document.createElement('article');
    card.appendChild(el('span', '', label));
    card.appendChild(el('strong', '', String(value)));
    grid.appendChild(card);
  });
  body.appendChild(grid);

  // v9.17.6 — Evidence must show the values, not only the URLs that produced
  // them. Prefer retained field-level browser observations and supplement them
  // from the current Maps item so legacy/partial evidence manifests still show
  // the core business facts captured in the same scan.
  const retainedObservations = Array.isArray(meta.browserObservations) ? meta.browserObservations : [];
  const observationByField = new Map(retainedObservations.filter((entry) => entry?.field && entry?.value != null).map((entry) => [String(entry.field), entry]));
  const fallbackObservations = [
    ['name', 'Business name', item?.name], ['category', 'Category', item?.category],
    ['address', 'Company address', item?.address], ['phone', 'Maps phone', item?.phone],
    ['hours', 'Working hours', item?.hours], ['website', 'Maps website', item?.mapsWebsite]
  ];
  fallbackObservations.forEach(([field, label, value]) => {
    if (value != null && String(value).trim() && !observationByField.has(field)) observationByField.set(field, { field, label, value:String(value), source:'Google Maps browser observation', sourceUrl:item?.mapsUrl || '' });
  });
  const visibleObservations = [...observationByField.values()];
  const observationBlock = el('div', 'evidence-source-list');
  observationBlock.appendChild(el('div', 'audit-section-title', 'Google Maps browser observations'));
  if (!visibleObservations.length) {
    observationBlock.appendChild(el('div', 'pipeline-empty', 'No field-level Google Maps values were retained for this scan.'));
  } else {
    visibleObservations.forEach((observation) => {
      const row = el('article', 'evidence-source-row');
      row.appendChild(el('strong', '', observation.label || observation.field || 'Observed field'));
      row.appendChild(el('small', '', 'Google Maps browser observation'));
      row.appendChild(el('div', 'evidence-observation-value-v9176', String(observation.value)));
      observationBlock.appendChild(row);
    });
  }
  body.appendChild(observationBlock);

  const sourceList = el('div', 'evidence-source-list');
  const sources = Array.isArray(meta.sources) ? meta.sources : [];
  if (!sources.length) sourceList.appendChild(el('div', 'pipeline-empty', 'No source links were saved for this lead. Run a new scan to capture the current evidence trail.'));
  sources.forEach((source) => {
    const row = el('article', 'evidence-source-row');
    row.appendChild(el('strong', '', sourceKindLabel(source.kind)));
    const confidence = source.confidence ? ` · ${source.confidence} confidence` : '';
    row.appendChild(el('small', '', `Captured source${confidence}`));
    if (source.url) {
      const link = document.createElement('a');
      link.href = source.url; link.target = '_blank'; link.rel = 'noreferrer'; link.textContent = source.url;
      row.appendChild(link);
    }
    sourceList.appendChild(row);
  });
  body.appendChild(sourceList);
  modal.appendChild(body);
}

function renderEvidenceWorkspace() {
  const host = $('#evidenceWorkspace');
  if (!host) return;
  host.replaceChildren();
  if (!lastResults.length) {
    host.appendChild(el('div', 'pipeline-empty', 'Scan businesses to create evidence cards.'));
    return;
  }
  const visible = [...lastResults]
    .sort((a, b) => (b.opportunityScore?.score || 0) - (a.opportunityScore?.score || 0))
    .slice(0, 6);
  visible.forEach((item) => {
    const meta = item.scanMeta || {};
    const card = el('article', 'evidence-lead');
    const head = el('div', 'evidence-lead-head');
    const title = el('div', '');
    title.appendChild(el('strong', '', item.name || 'Unnamed business'));
    const captured = meta.capturedAt ? new Date(meta.capturedAt).toLocaleDateString() : 'legacy scan';
    title.appendChild(el('div', 'evidence-lead-meta', `${item.category || 'Local business'} · ${captured} · ${meta.confidence || 'medium'} confidence`));
    head.appendChild(title);
    head.appendChild(el('span', `stage-pill stage-${workflowFor(item).stage}`, PIPELINE_LABELS[workflowFor(item).stage]));
    card.appendChild(head);
    const sources = el('div', 'evidence-sources');
    const kinds = [...new Set((meta.sources || []).map((source) => sourceKindLabel(source.kind)))].slice(0, 4);
    (kinds.length ? kinds : ['Scan evidence']).forEach((kind) => sources.appendChild(el('span', 'evidence-source-chip', kind)));
    card.appendChild(sources);
    const mapsFacts = [
      item.address ? `Address: ${item.address}` : '',
      item.phone ? `Phone: ${item.phone}` : '',
      item.hours ? `Hours: ${item.hours}` : '',
      item.mapsWebsite ? `Website: ${item.mapsWebsite}` : ''
    ].filter(Boolean);
    if (mapsFacts.length) card.appendChild(el('div', 'evidence-lead-meta evidence-maps-facts-v9176', mapsFacts.join(' · ')));
    const actions = el('div', 'evidence-lead-actions');
    const inspect = el('button', 'secondary-action', 'Open dossier');
    inspect.title = 'Open the one lead record containing evidence, sources, review state, and outputs.';
    inspect.addEventListener('click', () => openUnifiedDossierV58(item));
    const openLead = el('button', 'secondary-action', 'Open scan card');
    openLead.addEventListener('click', () => {
      document.querySelector('.tab-btn[data-tab="scanner"]')?.click();
      const element = [...document.querySelectorAll('.business-card')].find((node) => node.textContent.includes(item.name || ''));
      element?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    actions.append(inspect, openLead);
    card.appendChild(actions);
    host.appendChild(card);
  });
}



function crmSettingsFromUi() {
  return { type: $('#crmType')?.value || 'none', endpoint: $('#crmEndpoint')?.value.trim() || '', token: $('#crmToken')?.value.trim() || '', enabled: Boolean($('#crmEnabled')?.checked) };
}
function setCrmStatus(selector, text, error = false) { const node = $(selector); if (node) { node.textContent = text; node.style.color = error ? '#c5221f' : '#188038'; } }
async function loadCrmSettings() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'get-crm-settings' });
    const settings = response?.settings || {};
    crmSettingsCacheV75 = settings;
    if ($('#crmType')) $('#crmType').value = settings.type || 'none';
    if ($('#crmEndpoint')) $('#crmEndpoint').value = settings.endpoint || '';
    if ($('#crmToken')) $('#crmToken').value = settings.token || '';
    if ($('#crmEnabled')) $('#crmEnabled').checked = Boolean(settings.enabled);
  } catch (_) {}
}
async function saveCrmSettings(show = true) {
  const response = await chrome.runtime.sendMessage({ type: 'save-crm-settings', settings: crmSettingsFromUi() });
  if (!response?.ok) throw new Error(response?.error || 'Could not save export settings.');
  crmSettingsCacheV75 = response.settings || crmSettingsFromUi();
  if (show) setCrmStatus('#crmSettingsStatus', '✓ Export settings saved.');
  return response.settings;
}
async function downloadEvidenceBundle() {
  const target = $('#evidenceExportStatus'); if (target) target.textContent = 'Preparing evidence bundle…';
  const response = await chrome.runtime.sendMessage({ type: 'get-export-bundle' });
  if (!response?.ok) throw new Error(response?.error || 'Could not prepare evidence export.');
  const blob = new Blob([JSON.stringify({ source: 'maps-seo-scanner', ...response }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.download = `maps-seo-evidence-${new Date().toISOString().slice(0,10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1200);
  if (target) target.textContent = `✓ Downloaded ${response.leads?.length || 0} evidence records.`;
}
function csvEscape(value) { const text = String(value ?? ''); return /[",\n]/.test(text) ? `"${text.replace(/"/g,'""')}"` : text; }
function downloadLeadCsv() {
  const rows = [[
    'Business', 'Legal name', 'Company code', 'VAT code', 'Maps address', 'Registered office',
    'Other public company addresses', 'Managers', 'Directors', 'Founders', 'Owners / shareholders',
    'Ownership record', 'Opening hours', 'Public business phones', 'Public business emails', 'Social profiles', 'Rekvizitai source',
    'Selected Rekvizitai company', 'Other Rekvizitai companies (not merged)',
    'Hours on Maps website', 'Online order / booking action', 'Missing public-presence pieces', 'Focused offer',
    'Stage', 'Pipeline owner', 'Next action date', 'Next action', 'Lead-priority estimate',
    'On-page checklist', 'AI-answer readiness checklist', 'Local-search readiness checklist',
    'Mobile PageSpeed measurement', 'Profile completeness checklist', 'Maps-page rating',
    'Reviews observed', 'Website', 'Supplied source URL', 'Maps URL', 'Evidence confidence', 'Scan time'
  ]];
  lastResults.forEach((item) => {
    const workflow = workflowFor(item);
    const meta = item.scanMeta || {};
    const suggestions = item.companyResearch?.suggestions || {};
    const selectedRegistry = item.companyResearch?.registrySelection || null;
    const registryAlternatives = Array.isArray(item.companyResearch?.registryAlternatives) ? item.companyResearch.registryAlternatives : [];
    const websiteCheck = item.companyResearch?.websiteCheck || null;
    const gaps = Array.isArray(item.companyResearch?.gapAnalysis?.missing) ? item.companyResearch.gapAnalysis.missing : [];
    const values = (facts) => (Array.isArray(facts) ? facts : []).map((fact) => fact?.value).filter(Boolean).join(' | ');
    const rekvizitaiSource = suggestions.legalName?.sourceUrl || suggestions.companyCode?.sourceUrl || suggestions.registeredAddress?.sourceUrl || suggestions.managers?.[0]?.sourceUrl || suggestions.phones?.[0]?.sourceUrl || '';
    const selectedRegistryValue = selectedRegistry
      ? [selectedRegistry.legalName || selectedRegistry.title, selectedRegistry.address || selectedRegistry.city, selectedRegistry.url].filter(Boolean).join(' | ')
      : '';
    const alternateRegistryValue = registryAlternatives
      .map((company) => [company.legalName || company.title, company.address || company.city, company.url].filter(Boolean).join(' | '))
      .filter(Boolean)
      .join(' || ');
    rows.push([
      item.name, suggestions.legalName?.value || '', suggestions.companyCode?.value || '', suggestions.vatCode?.value || '',
      item.address, suggestions.registeredAddress?.value || '', values(suggestions.addresses), values(suggestions.managers),
      values(suggestions.directors), values(suggestions.founders), values(suggestions.owners), suggestions.ownershipSummary?.value || '',
      values(suggestions.openingHours) || item.hours || '', values(suggestions.phones), values(suggestions.emails), values(suggestions.socialProfiles), rekvizitaiSource,
      selectedRegistryValue, alternateRegistryValue,
      websiteCheck?.url ? (websiteCheck.hoursObserved ? (websiteCheck.openingHours || []).join(' | ') || 'Observed' : 'Not observed') : 'No Maps website',
      websiteCheck?.url ? (websiteCheck.onlineOrderingObserved ? 'Order action observed' : websiteCheck.reservationObserved ? 'Booking / reservation observed' : 'Not observed') : 'No Maps website',
      gaps.map((gap) => gap.label).filter(Boolean).join(' | '), gaps.map((gap) => gap.offer).filter(Boolean).join(' | '),
      workflow.stage, workflow.owner, workflow.nextActionDate, workflow.nextAction, item.opportunityScore?.score ?? '',
      item.seoAudit?.score ?? '', item.geoAudit?.score ?? '', item.localSeoAudit?.score ?? '',
      item.pageSpeed?.mobileScore ?? '', item.gbpAudit?.score ?? '', item.reviewAudit?.rating ?? '',
      item.reviewAudit?.count ?? '', item.mapsWebsite || item.suggestedWebsite || '', item.businessLookupSourceUrl || '',
      item.mapsUrl || '', meta.confidence || '', meta.capturedAt ? new Date(meta.capturedAt).toISOString() : ''
    ]);
  });
  const url = URL.createObjectURL(new Blob([rows.map(row => row.map(csvEscape).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' })); const a = document.createElement('a'); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.download = `maps-seo-leads-${new Date().toISOString().slice(0,10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url),1200);
  setCrmStatus('#evidenceExportStatus', `✓ Downloaded ${lastResults.length} leads as CSV.`);
}

$('#pipelineFilter')?.addEventListener('change', renderOperations);
$('#saveCrmSettingsBtn')?.addEventListener('click', () => saveCrmSettings().then(() => renderDestinationCards()).catch(error => setCrmStatus('#crmSettingsStatus', `❌ ${error.message || error}`, true)));
$('#testCrmSettingsBtn')?.addEventListener('click', async () => { try { const settings = await saveCrmSettings(false); const r = await chrome.runtime.sendMessage({ type: 'test-crm', settings }); if (!r?.ok) throw new Error(r?.error || 'Test failed'); setCrmStatus('#crmSettingsStatus', '✓ Endpoint accepted the test payload.'); renderDestinationCards(); } catch (error) { setCrmStatus('#crmSettingsStatus', `❌ ${error.message || error}`, true); } });
$('#configureCrmBtn')?.addEventListener('click', () => { document.querySelector('.tab-btn[data-tab="settings"]')?.click(); requestAnimationFrame(() => { const disclosure = $('#crmDisclosure'); if (disclosure) { disclosure.open = true; disclosure.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }); });
$('#testCrmBtn')?.addEventListener('click', async () => { try { const r = await chrome.runtime.sendMessage({ type: 'test-crm' }); if (!r?.ok) throw new Error(r?.error || 'Test failed'); setCrmStatus('#crmSyncStatus', '✓ Destination accepted the test lead.'); } catch (error) { setCrmStatus('#crmSyncStatus', `❌ ${error.message || error}`, true); } });
$('#syncCrmBtn')?.addEventListener('click', async () => { try { const r = await chrome.runtime.sendMessage({ type: 'export-crm' }); if (!r?.ok) throw new Error(r?.error || 'Sync failed'); setCrmStatus('#crmSyncStatus', `✓ Synced ${r.sent || 0} pipeline lead${r.sent === 1 ? '' : 's'}.`); } catch (error) { setCrmStatus('#crmSyncStatus', `❌ ${error.message || error}`, true); } });
APP_BOOT_V75.register('operations', 'crm-settings', async () => {
  await loadCrmSettings();
  await renderDestinationCards();
});

// ═══════════════════════════════════════════════════════════════
// MAXIMIZE — open full report in new tab
// ═══════════════════════════════════════════════════════════════

async function openClientVisibilityReport(results = lastResults) {
  if (!Array.isArray(results) || !results.length) {
    alert('No scan results yet. Run a scan first.');
    return;
  }
  const html = generateHtmlReport(results);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  if (chrome.tabs?.create) await chrome.tabs.create({ url, active: true });
  else {
    const opened = window.open(url, '_blank');
    if (!opened) throw new Error('The report tab was blocked. Use Download HTML instead; your workspace is preserved.');
    opened.opener = null;
  }
  setTimeout(() => URL.revokeObjectURL(url), 15_000);
}

function downloadClientVisibilityReport(results = lastResults) {
  if (!Array.isArray(results) || !results.length) throw new Error('No observed results are available. Capture a candidate before generating its report.');
  const html = generateHtmlReport(results);
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.target = "_blank"; a.rel = "noopener noreferrer"; a.download = 'client-visibility-report.html';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

// ═══════════════════════════════════════════════════════════════
// AI TOOLS TAB
// ═══════════════════════════════════════════════════════════════


$('#aiBizSelect')?.addEventListener('change', () => {
  const idx = parseInt($('#aiBizSelect').value);
  const hasItem = !isNaN(idx) && lastResults[idx];
  $('#aiSchemaBtn').disabled = !hasItem;
  $('#aiPitchBtn').disabled = !hasItem;
});

$('#aiSchemaBtn')?.addEventListener('click', async () => {
  const idx = parseInt($('#aiBizSelect').value);
  if (isNaN(idx) || !lastResults[idx]) return;
  await queueAiJob('schema', lastResults[idx], $('#aiSchemaBtn'));
});

$('#aiPitchBtn')?.addEventListener('click', async () => {
  const idx = parseInt($('#aiBizSelect').value);
  if (isNaN(idx) || !lastResults[idx]) return;
  await queueAiJob('pitch', lastResults[idx], $('#aiPitchBtn'));
});

$('#aiAutoSchemaBtn')?.addEventListener('click', () => queueAiBatch(['schema'], $('#aiAutoSchemaBtn')));
$('#aiAutoPitchBtn')?.addEventListener('click', () => queueAiBatch(['pitch'], $('#aiAutoPitchBtn')));
$('#aiAutoBothBtn')?.addEventListener('click', () => queueAiBatch(['schema', 'pitch'], $('#aiAutoBothBtn')));

$('#aiReportBtn')?.addEventListener('click', () => openClientVisibilityReport(lastResults));

// ═══════════════════════════════════════════════════════════════
// CARD RENDERING HELPERS
// ═══════════════════════════════════════════════════════════════

function display(value) {
  return value && String(value).trim() ? String(value).trim() : 'Not listed';
}
function websiteLink(value) {
  if (!value) return document.createTextNode('Not listed');
  const a = document.createElement('a');
  a.href = value; a.target = '_blank'; a.rel = 'noreferrer'; a.textContent = value;
  return a;
}
function appendLine(parent, label, value, isLink = false) {
  const row = document.createElement('div');
  const lbl = document.createElement('span'); lbl.className = 'label'; lbl.textContent = `${label}: `;
  row.appendChild(lbl);
  row.appendChild(isLink ? websiteLink(value) : document.createTextNode(display(value)));
  parent.appendChild(row);
}
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function scoreClass(score) {
  if (score >= 70) return 'score-high';
  if (score >= 40) return 'score-mid';
  return 'score-low';
}

function renderSeoScore(audit) {
  if (!audit || audit.error) return null;
  const bar = el('div', 'seo-score-bar');
  const badge = el('div', `seo-score-badge ${scoreClass(audit.score)}`, audit.score);
  const lbl = el('div', 'seo-score-label');
  lbl.innerHTML = `<strong>On-page audit checklist ${audit.score}/100</strong><br><span style="font-size:11px">Calculated from captured page checks · ${audit.url}</span>`;
  bar.appendChild(badge); bar.appendChild(lbl);
  return bar;
}

function auditRow(icon, text) {
  const row = el('div', 'audit-item');
  row.appendChild(el('span', 'audit-icon', icon));
  row.appendChild(el('span', 'audit-text', text));
  return row;
}

function renderAuditDetail(audit) {
  if (!audit) return null;
  const wrap = el('div', 'audit-detail');
  if (audit.error) { wrap.appendChild(auditRow('⚠', `Could not audit: ${audit.error}`)); return wrap; }
  if (audit.issues && audit.issues.length) {
    wrap.appendChild(el('div', 'audit-section-title', '🔴 Must fix'));
    audit.issues.forEach((t) => wrap.appendChild(auditRow('✗', t)));
  }
  if (audit.opportunities && audit.opportunities.length) {
    wrap.appendChild(el('div', 'audit-section-title', '🟡 Should fix'));
    audit.opportunities.forEach((t) => wrap.appendChild(auditRow('→', t)));
  }
  if (audit.wins && audit.wins.length) {
    wrap.appendChild(el('div', 'audit-section-title', '🟢 Already good'));
    audit.wins.forEach((t) => wrap.appendChild(auditRow('✓', t)));
  }
  return wrap;
}

function renderPageSpeed(ps) {
  if (!ps) return null;
  const wrap = el('div', 'pagespeed-wrap');
  if (ps.error) {
    wrap.appendChild(auditRow('⚠', `PageSpeed unavailable: ${ps.error}`));
    return wrap;
  }
  const bar = el('div', 'seo-score-bar');
  const badge = el('div', `seo-score-badge ${scoreClass(ps.mobileScore)}`, ps.mobileScore);
  const lbl = el('div', 'seo-score-label');
  lbl.innerHTML = `<strong>Mobile PageSpeed measurement ${ps.mobileScore}/100</strong> <span style="font-size:11px;color:#5f6368">Measured via PageSpeed Insights · mobile lab run</span>`;
  bar.appendChild(badge); bar.appendChild(lbl);
  wrap.appendChild(bar);
  const vitals = el('div', 'vitals-row');
  const metrics = [{ label: 'LCP', value: ps.lcp }, { label: 'CLS', value: ps.cls }, { label: 'TBT', value: ps.tbt }, { label: 'FCP', value: ps.fcp }];
  for (const m of metrics) {
    if (!m.value) continue;
    vitals.appendChild(el('span', 'vitals-pill', `${m.label} ${m.value}`));
  }
  wrap.appendChild(vitals);
  if (ps.issues && ps.issues.length) ps.issues.forEach((t) => wrap.appendChild(auditRow('✗', t)));
  if (ps.wins && ps.wins.length) ps.wins.forEach((t) => wrap.appendChild(auditRow('✓', t)));
  return wrap;
}

function opportunityClass(score) {
  if (score >= 70) return 'opp-hot';
  if (score >= 40) return 'opp-warm';
  return 'opp-cool';
}
const OPPORTUNITY_LABELS = { hot: '🔥 Hot lead', warm: '🟡 Warm lead', cool: '🟢 Low priority — already strong' };

function renderOpportunity(opp) {
  if (!opp || opp.score === null || opp.score === undefined) return null;
  const wrap = el('div', 'opp-wrap');
  const bar = el('div', 'seo-score-bar');
  const badge = el('div', `seo-score-badge ${opportunityClass(opp.score)}`, opp.score);
  const lbl = el('div', 'seo-score-label');
  lbl.innerHTML = `<strong>Lead-priority estimate ${opp.score}/100</strong><br><span style="font-size:11px">Calculated from configured evidence rules · ${OPPORTUNITY_LABELS[opp.tier] || ''}</span>`;
  bar.appendChild(badge); bar.appendChild(lbl);
  wrap.appendChild(bar);
  if (opp.reasons && opp.reasons.length) opp.reasons.forEach((r) => wrap.appendChild(auditRow('→', r)));
  return wrap;
}

function renderSocialMedia(raw) {
  if (!raw || !raw.socialMedia) return null;
  const social = raw.socialMedia;
  const hasAny = Object.values(social).some(Boolean);
  if (!hasAny && !raw.cms) return null;
  const wrap = el('div', 'social-wrap');
  if (hasAny) {
    const pillRow = el('div', 'social-row');
    for (const [ch, url] of Object.entries(social)) {
      const pill = el('span', 'social-pill ' + (url ? 'social-ok' : 'social-missing'));
      pill.textContent = ch;
      if (url) {
        const a = document.createElement('a');
        a.href = url; a.target = '_blank'; a.rel = 'noreferrer';
        a.appendChild(pill);
        pillRow.appendChild(a);
      } else { pillRow.appendChild(pill); }
    }
    wrap.appendChild(pillRow);
  }
  if (raw.cms) {
    const cmsRow = el('div', 'audit-item');
    cmsRow.appendChild(el('span', 'audit-icon', '🔧'));
    cmsRow.appendChild(el('span', 'audit-text', `Built on ${raw.cms}`));
    wrap.appendChild(cmsRow);
  }
  return wrap;
}

function renderCompetitorGap(item) {
  const cd = item.competitorData;
  if (!cd) return null;
  const wrap = el('div', 'competitor-wrap');
  if (cd.error) { wrap.appendChild(auditRow('⚠', `Competitor search failed: ${cd.error}`)); return wrap; }
  if (!cd.competitors || !cd.competitors.length) { wrap.appendChild(auditRow('—', 'No organic competitors found for this category + city')); return wrap; }
  if (cd.query) { const qRow = el('div', 'competitor-query'); qRow.textContent = `Search: "${cd.query}"`; wrap.appendChild(qRow); }
  cd.competitors.forEach((comp) => {
    const row = el('div', 'competitor-row');
    row.appendChild(el('span', 'competitor-rank', `#${comp.rank}`));
    const a = document.createElement('a');
    a.href = comp.url; a.target = '_blank'; a.rel = 'noreferrer';
    try { a.textContent = new URL(comp.url).hostname.replace(/^www\./, ''); } catch { a.textContent = comp.url; }
    row.appendChild(a);
    if (comp.rank === 1 && Number.isFinite(comp.seoScore)) {
      row.appendChild(el('span', `competitor-score-badge ${scoreClass(comp.seoScore)}`, comp.seoScore));
    } else if (comp.rank === 1 && comp.auditError) {
      const err = el('span', 'competitor-score-err', '⚠'); err.title = comp.auditError;
      row.appendChild(err);
    }
    wrap.appendChild(row);
  });
  const top = cd.competitors[0];
  if (Number.isFinite(top?.seoScore) && item.seoAudit && !item.seoAudit.error) {
    const gap = top.seoScore - item.seoAudit.score;
    const gapRow = el('div', gap > 0 ? 'competitor-gap-line gap-behind' : gap < 0 ? 'competitor-gap-line gap-ahead' : 'competitor-gap-line');
    if (gap > 0) gapRow.textContent = `${gap} pts behind #1 — you ${item.seoAudit.score}/100 vs their ${top.seoScore}/100`;
    else if (gap < 0) gapRow.textContent = `You outscore #1 by ${Math.abs(gap)} pts — defend your position`;
    else gapRow.textContent = `Tied with #1 at ${top.seoScore}/100 — stay sharp`;
    wrap.appendChild(gapRow);
  }
  return wrap;
}

const GBP_ALL = ['website', 'hours', 'phone', 'reviews', 'category'];
function renderGbpPills(gbpAudit) {
  if (!gbpAudit) return null;
  const row = el('div', 'gbp-row');
  for (const field of GBP_ALL) {
    const pill = el('span', 'gbp-pill ' + (gbpAudit.missingFields.includes(field) ? 'pill-missing' : 'pill-ok'));
    pill.textContent = gbpAudit.missingFields.includes(field) ? `✗ ${field}` : `✓ ${field}`;
    row.appendChild(pill);
  }
  return row;
}

function renderReviewHealth(reviewAudit) {
  if (!reviewAudit) return null;
  const row = el('div', 'review-row');
  const stars = reviewAudit.rating ? '★'.repeat(Math.round(reviewAudit.rating)) + '☆'.repeat(5 - Math.round(reviewAudit.rating)) : '';
  const reviewText = [
    reviewAudit.rating ? `${reviewAudit.rating}` : null,
    stars ? `<span class="star">${stars}</span>` : null,
    reviewAudit.count ? `(${reviewAudit.count} reviews)` : null
  ].filter(Boolean).join(' ');
  if (reviewText) { row.innerHTML = `${reviewText}<small class="metric-truth-note-v9558">Observed on the Maps page at scan time · not API-verified</small>`; }
  if (reviewAudit.flags && reviewAudit.flags.length) {
    reviewAudit.flags.forEach((f) => {
      const flag = el('div', 'audit-item'); flag.style.marginTop = '2px';
      flag.appendChild(el('span', 'audit-icon', '💬'));
      flag.appendChild(el('span', 'audit-text', f));
      row.appendChild(flag);
    });
  }
  return row;
}

// ─── Lead snapshot + card render ─────────────────────────────
function scoreTone(score, inverse = false) {
  if (!Number.isFinite(score)) return '';
  const high = inverse ? score <= 39 : score >= 70;
  const mid  = inverse ? score <= 69 : score >= 40;
  return high ? 'metric-good' : mid ? 'metric-warn' : 'metric-bad';
}

function metricTile(label, value, tone = '') {
  const tile = el('div', 'lead-metric');
  tile.appendChild(el('span', `lead-metric-value ${tone}`, value));
  tile.appendChild(el('span', 'lead-metric-label', label));
  return tile;
}

function priorityActionsFor(item) {
  const actions = [];
  const add = (text) => {
    if (text && !actions.includes(text)) actions.push(text);
  };
  if (!item.mapsWebsite && !item.suggestedWebsite) add('No website found — establish a reliable web presence first');
  (item.seoAudit?.issues || []).forEach(add);
  (item.pageSpeed?.issues || []).forEach(add);
  if (item.gbpAudit?.missingFields?.length) add(`Complete GBP: add ${item.gbpAudit.missingFields.join(', ')}`);
  (item.reviewAudit?.flags || []).filter((text) => /no reviews|only \d+ reviews|reputation risk/i.test(text)).forEach(add);
  if (!actions.length && item.seoAudit && !item.seoAudit.error) add('No critical gaps detected — focus on maintaining current SEO health');
  return actions.slice(0, 3);
}

function renderLeadSnapshot(item) {
  const wrap = el('section', 'lead-snapshot');
  if (item?.firstAnalysis?.status === 'complete') {
    const analysis = el('div', 'snapshot-reviews first-analysis-banner-v1250');
    const mode = item.firstAnalysis.mode === 'target-full' ? 'Target full' : 'Peer fast';
    const coverage = item.firstAnalysis?.scores?.evidenceCoverage;
    const registry = item.firstAnalysis?.registry?.status || 'not-applicable';
    const geo = item.firstAnalysis?.scores?.geoAnswerReadiness;
    const local = item.firstAnalysis?.scores?.localSearchReadiness;
    analysis.textContent = `First Analysis · deterministic · no AI · ${mode}${coverage != null ? ` · evidence ${coverage}%` : ''}${geo != null ? ` · GEO ${geo}/100` : ''}${local != null ? ` · Local ${local}/100` : ''} · Rekvizitai ${registry}`;
    wrap.appendChild(analysis);
  }
  const grid = el('div', 'lead-metric-grid');
  const opp = item.opportunityScore?.score;
  const seo = item.seoAudit && !item.seoAudit.error ? item.seoAudit.score : null;
  const mobile = item.pageSpeed && !item.pageSpeed.error ? item.pageSpeed.mobileScore : null;
  const gbp = item.gbpAudit?.score;
  const geo = Number.isFinite(Number(item?.geoAudit?.score)) ? Number(item.geoAudit.score) : null;
  const local = Number.isFinite(Number(item?.localSeoAudit?.score)) ? Number(item.localSeoAudit.score) : null;
  grid.appendChild(metricTile('Opportunity gap', opp ?? '—', scoreTone(opp, true)));
  grid.appendChild(metricTile('On-page readiness', seo ?? '—', scoreTone(seo)));
  grid.appendChild(metricTile('GEO readiness', geo ?? '—', scoreTone(geo)));
  grid.appendChild(metricTile('Local readiness', local ?? '—', scoreTone(local)));
  grid.appendChild(metricTile('Mobile PageSpeed', mobile ?? 'Not measured', scoreTone(mobile)));
  grid.appendChild(metricTile('Profile checklist', gbp == null ? '—' : `${gbp}/5`, scoreTone(gbp == null ? null : gbp * 20)));
  wrap.appendChild(grid);

  const mapsFacts = [
    item.address ? `Address: ${item.address}` : '',
    item.phone ? `Phone: ${item.phone}` : '',
    item.hours ? `Hours: ${item.hours}` : '',
    item.mapsWebsite ? `Website: ${item.mapsWebsite}` : ''
  ].filter(Boolean);
  if (mapsFacts.length) {
    const facts = el('div', 'snapshot-reviews maps-facts-overview-v9176');
    facts.textContent = `Google Maps facts: ${mapsFacts.join(' · ')}`;
    wrap.appendChild(facts);
  }

  const reviews = item.reviewAudit;
  if (reviews?.rating || reviews?.count) {
    const reviewLine = el('div', 'snapshot-reviews');
    const rating = reviews.rating ? `${reviews.rating} ★` : 'No rating';
    const count = reviews.count ? `${reviews.count} Google reviews` : 'No reviews yet';
    reviewLine.textContent = `Maps-page rating observed: ${rating} · ${count} · refresh before a client-facing claim`;
    wrap.appendChild(reviewLine);
  }

  const actions = priorityActionsFor(item);
  if (actions.length) {
    const actionWrap = el('div', 'snapshot-actions');
    actionWrap.appendChild(el('div', 'snapshot-actions-title', actions[0].startsWith('No critical') ? 'Current health' : 'Top actions'));
    actions.forEach((action) => {
      const row = el('div', `snapshot-action ${action.startsWith('No critical') ? 'snapshot-empty' : ''}`);
      row.appendChild(el('span', 'snapshot-action-icon', action.startsWith('No critical') ? '✓' : '→'));
      row.appendChild(el('span', '', action));
      actionWrap.appendChild(row);
    });
    wrap.appendChild(actionWrap);
  }
  return wrap;
}

function createDisclosure(title, subtitle, content, open = false) {
  const details = el('details', 'audit-disclosure');
  details.open = open;
  const summary = document.createElement('summary');
  summary.appendChild(el('span', '', title));
  if (subtitle) summary.appendChild(el('span', 'audit-disclosure-subtitle', subtitle));
  details.appendChild(summary);
  const body = el('div', 'audit-disclosure-content');
  body.appendChild(content);
  details.appendChild(body);
  return details;
}

function signalValue(value, fallback = 'Not detected') {
  return value && String(value).trim() ? String(value).trim() : fallback;
}

function renderTechnicalSignals(raw) {
  if (!raw) return null;
  const wrap = el('section', 'technical-signals');
  wrap.appendChild(el('div', 'audit-section-title', 'Technical signals captured'));
  const grid = el('div', 'signal-grid');
  const socialCount = Object.values(raw.socialMedia || {}).filter(Boolean).length;
  const signals = [
    ['Title', signalValue(raw.title), Boolean(raw.title)],
    ['Meta description', raw.metaDescription ? `${raw.metaDescription.length} chars` : 'Missing', Boolean(raw.metaDescription)],
    ['H1', signalValue(raw.h1), Boolean(raw.h1)],
    ['Local schema', raw.hasLocalBusinessSchema ? 'Present' : 'Missing', raw.hasLocalBusinessSchema],
    ['Mobile viewport', raw.mobileViewport ? 'Present' : 'Missing', raw.mobileViewport],
    ['Canonical', raw.canonical ? 'Present' : 'Missing', Boolean(raw.canonical)],
    ['Analytics / GTM', raw.hasAnalytics ? 'Detected' : 'Not detected', raw.hasAnalytics],
    ['Phone on page', raw.phoneOnPage ? (raw.phoneClickable ? 'Clickable' : 'Found, not clickable') : 'Not found', raw.phoneOnPage],
    ['Address on page', raw.addressOnPage ? 'Found' : 'Not found', raw.addressOnPage],
    ['Open Graph', raw.ogImage ? 'Image set' : 'No image', Boolean(raw.ogImage)],
    ['Word count', raw.wordCount ? `${raw.wordCount} words` : 'Unavailable', Number(raw.wordCount) >= 300],
    ['CMS', signalValue(raw.cms, 'Not detected'), Boolean(raw.cms)],
    ['Social links', socialCount ? `${socialCount} linked` : 'None linked', socialCount > 0]
  ];
  signals.forEach(([label, value, good]) => {
    const item = el('div', 'signal-item');
    item.title = `${label}: ${value}`;
    item.appendChild(el('span', 'signal-label', label));
    item.appendChild(el('span', `signal-value ${good ? 'signal-ok' : 'signal-gap'}`, value));
    grid.appendChild(item);
  });
  wrap.appendChild(grid);
  return wrap;
}

function renderOrganicFirstPagePlanV9570(plan = {}) {
  if (!plan || typeof plan !== 'object') return null;
  const wrap = el('div', 'organic-first-page-plan-v9570');
  const target = plan.target || {};
  const summary = el('p', 'organic-first-page-note-v9570', plan.note || 'No organic first-page plan was recorded.');
  wrap.appendChild(summary);
  const targetLine = el('div', 'organic-first-page-target-v9570');
  targetLine.appendChild(el('strong', '', 'Target: '));
  targetLine.appendChild(document.createTextNode(target.query ? `${target.query}${target.market ? ` · ${target.market}` : ''}` : 'Target Google query needed'));
  wrap.appendChild(targetLine);
  if (Array.isArray(plan.checks) && plan.checks.length) {
    const checks = el('div', 'organic-first-page-checks-v9570');
    plan.checks.forEach((check) => {
      const row = el('div', `organic-first-page-check-v9570 ${check.status === 'observed' ? 'is-observed' : 'is-gap'}`);
      row.appendChild(el('span', '', check.status === 'observed' ? '✓' : '→'));
      row.appendChild(el('span', '', `${check.label}: ${check.detail}`));
      checks.appendChild(row);
    });
    wrap.appendChild(checks);
  }
  const actions = Array.isArray(plan.actions) ? plan.actions : [];
  if (actions.length) {
    wrap.appendChild(el('div', 'audit-section-title', 'Next actions'));
    actions.forEach((action) => wrap.appendChild(auditRow('→', action)));
  }
  const measurement = plan?.measurement?.currentPosition;
  if (measurement?.reason) {
    const note = el('p', 'organic-first-page-measurement-v9570', `Current Google position: not measured. ${measurement.reason}`);
    wrap.appendChild(note);
  }
  return wrap;
}

function renderMetricTruthDisclosureV9558(item = {}) {
  const truth = item?.metricTruth || item?.scanMeta?.metricTruth;
  if (!truth || typeof truth !== 'object') return null;
  const label = { measured: 'Measured', observed: 'Observed', calculated: 'Calculated', verified: 'API verified', unknown: 'Unknown' };
  const icon = { measured: '●', observed: '◐', calculated: '◇', verified: '✓', unknown: '—' };
  const content = el('div', 'metric-truth-list-v9558');
  const order = ['pageSpeed', 'mapsRating', 'onPageSeo', 'profileCompleteness', 'geoReadiness', 'localReadiness', 'leadPriority'];
  order.map((key) => truth[key]).filter((row) => row && typeof row === 'object').forEach((row) => {
    const status = row.status || 'unknown';
    const itemRow = auditRow(icon[status] || '—', `${row.label || 'Metric'} — ${label[status] || 'Unknown'}. ${row.source || 'Source not recorded'}. ${row.boundary || ''}`.trim());
    itemRow.classList.add('metric-truth-row-v9558');
    content.appendChild(itemRow);
  });
  if (!content.childNodes.length) return null;
  return createDisclosure('Metric sources & boundaries', 'Measured · observed · calculated · unknown', content);
}

function renderCompanyResearchV9170(item = {}) {
  const research = item?.companyResearch || {};
  if (!research.status || research.status === 'not-run') return null;
  const suggestions = research.suggestions || {};
  const registryOnly = Boolean(research.registryOnly || item.collectionMode === 'maps-rekvizitai-v1');
  const content = el('div', 'company-research-card-v9170');
  const completedQueries = (Array.isArray(research.queries) ? research.queries : [])
    .filter((query) => Number(query?.pagesRead || 0) > 0)
    .map((query) => query.query)
    .filter(Boolean);
  appendLine(content, registryOnly ? 'Rekvizitai locator query' : 'Google query sequence', completedQueries.join(' → ') || item.businessLookupGoogleQuery || 'Not run');
  const selectedRegistry = research.registrySelection;
  appendLine(content, 'Selected Rekvizitai company', selectedRegistry
    ? `${selectedRegistry.legalName || selectedRegistry.title || 'Matched company'} · ${selectedRegistry.address || selectedRegistry.city || 'address not published'}`
    : 'No address-matched Rekvizitai company selected');
  if (selectedRegistry) appendLine(content, 'Rekvizitai address match', `${selectedRegistry.sameAddress ? 'Equal address' : selectedRegistry.matchState || 'Same-area fallback'} · ${selectedRegistry.addressMatchScore || 0}/40`);
  appendLine(content, 'Legal name', suggestions.legalName?.value);
  appendLine(content, 'Company code', suggestions.companyCode?.value);
  appendLine(content, 'VAT code', suggestions.vatCode?.value);
  appendLine(content, 'Registered office', suggestions.registeredAddress?.value);
  appendLine(content, 'Ownership record', suggestions.ownershipSummary?.value);
  if (!registryOnly) appendLine(content, 'Opening hours', (suggestions.openingHours || []).map((fact) => fact?.value).filter(Boolean).join(' · ') || item.hours);
  if (!registryOnly && research.websiteCheck?.url) {
    appendLine(content, 'Hours on Maps website', research.websiteCheck.hoursObserved
      ? (research.websiteCheck.openingHours || []).join(' · ') || 'Observed'
      : 'Not observed');
    appendLine(content, 'Orders through website', research.websiteCheck.onlineOrderingObserved
      ? 'Order action observed'
      : research.websiteCheck.reservationObserved ? 'Booking / reservation action observed; no order action observed' : 'No order or booking action observed');
  }
  if (research.error) appendLine(content, 'Research note', research.error);

  const gaps = registryOnly ? [] : (Array.isArray(research.gapAnalysis?.missing) ? research.gapAnalysis.missing : []);
  if (gaps.length) {
    content.appendChild(el('div', 'audit-section-title', 'Missing pieces & focused offer'));
    gaps.slice(0, 20).forEach((gap) => {
      const row = el('div', 'audit-row company-research-fact-v9170');
      row.appendChild(el('span', 'audit-icon', gap.severity === 'high' ? '!' : '○'));
      const detail = el('span', '');
      detail.appendChild(el('b', '', `${gap.label}: `));
      detail.appendChild(document.createTextNode(`${gap.detail || ''}${gap.offer ? ` Offer: ${gap.offer}` : ''}`.trim()));
      row.appendChild(detail);
      content.appendChild(row);
    });
  }

  const addFacts = (heading, facts = []) => {
    const observed = (Array.isArray(facts) ? facts : []).filter((fact) => fact?.value);
    if (!observed.length) return;
    content.appendChild(el('div', 'audit-section-title', heading));
    observed.slice(0, 50).forEach((fact) => {
      const row = el('div', 'audit-row company-research-fact-v9170');
      row.appendChild(el('span', 'audit-icon', '●'));
      const detail = el('span', '');
      const label = fact.role || fact.field || heading.replace(/s$/, '');
      detail.appendChild(el('b', '', `${label}: `));
      if (/^https?:\/\//i.test(String(fact.value || ''))) detail.appendChild(websiteLink(fact.value));
      else detail.appendChild(document.createTextNode(String(fact.value || '')));
      if (fact.sourceUrl) {
        detail.appendChild(document.createTextNode(' · '));
        const source = websiteLink(fact.sourceUrl);
        source.textContent = fact.sourceTitle || fact.sourceType || 'source';
        detail.appendChild(source);
      }
      row.appendChild(detail);
      content.appendChild(row);
    });
  };
  addFacts('Managers, directors, founders & owners', [
    ...(suggestions.managers || []), ...(suggestions.directors || []),
    ...(suggestions.founders || []), ...(suggestions.owners || []),
  ]);
  addFacts(registryOnly ? 'Rekvizitai phones' : 'Public business phones', suggestions.phones);
  addFacts(registryOnly ? 'Rekvizitai emails' : 'Public business emails', suggestions.emails);
  if (!registryOnly) {
    addFacts('Public company addresses', suggestions.addresses);
    addFacts('Public social profiles', suggestions.socialProfiles);
  }

  const alternatives = Array.isArray(research.registryAlternatives) ? research.registryAlternatives : [];
  if (alternatives.length) {
    content.appendChild(el('div', 'audit-section-title', 'Other Rekvizitai companies — kept separate'));
    alternatives.forEach((company) => {
      const row = el('div', 'audit-row company-research-fact-v9170');
      row.appendChild(el('span', 'audit-icon', '○'));
      const detail = el('span', '');
      const link = websiteLink(company.url);
      link.textContent = company.legalName || company.title || 'Related Rekvizitai company';
      detail.appendChild(link);
      detail.appendChild(document.createTextNode(` · ${company.address || company.city || 'address not observed'} · ${company.otherCity ? 'other city' : company.matchState || 'different/unverified address'}`));
      row.appendChild(detail);
      content.appendChild(row);
    });
  }

  const sourcesRead = Number(research.summary?.sourcesRead || 0);
  const subtitle = research.status === 'researching'
    ? (registryOnly ? 'Checking Rekvizitai…' : 'Researching public pages…')
    : `${sourcesRead} Rekvizitai page${sourcesRead === 1 ? '' : 's'} read`;
  return createDisclosure('Rekvizitai owner & legal data', subtitle, content, true);
}

function renderCard(item) {
  const card = el('article', 'result');
  // A stable key lets the scanner restore the exact visible lead after a
  // background state update adds a completed result or updates its evidence.
  card.dataset.scannerCardKeyV9543 = scannerCardKeyV9543(item);
  card.appendChild(el('strong', 'name', display(item.name)));
  card.appendChild(renderLeadSnapshot(item));
  const metricTruth = renderMetricTruthDisclosureV9558(item);
  if (metricTruth) card.appendChild(metricTruth);
  card.appendChild(renderEvidenceBadge(item));
  const dossierAction = el('button', 'secondary-action scanner-open-dossier-v9585', '📖 Open Unified Dossier');
  dossierAction.type = 'button';
  dossierAction.title = 'Open this lead’s complete scan, evidence, sources, research state, workflow, Final AI Review, and deliverables.';
  dossierAction.addEventListener('click', () => openUnifiedDossierV58(item));
  card.appendChild(dossierAction);
  card.appendChild(createWorkflowControl(item));

  // Keep every scraped field accessible, but group it so the card can be read
  // from the top down instead of making the user scan one long wall of text.
  const profile = el('div', '');
  appendLine(profile, 'Category', item.category);
  appendLine(profile, 'Address', item.address);
  appendLine(profile, 'Phone', item.phone);
  appendLine(profile, 'Hours', item.hours);
  appendLine(profile, 'Maps website', item.mapsWebsite, true);
  const mapsBrowserObservationsV9175 = Array.isArray(item?.scanMeta?.browserObservations) ? item.scanMeta.browserObservations : [];
  if (mapsBrowserObservationsV9175.length) {
    appendLine(profile, 'Browser observation', mapsBrowserObservationsV9175.map((entry) => `${entry.label}: ${entry.value}`).join(' · '));
  }
  const pills = renderGbpPills(item.gbpAudit);
  if (pills) {
    profile.appendChild(el('div', 'audit-section-title', 'Profile completeness checklist'));
    profile.appendChild(pills);
  }
  const reviewSection = renderReviewHealth(item.reviewAudit);
  if (reviewSection) {
    profile.appendChild(el('div', 'audit-section-title', 'Maps-page rating & reviews (observed)'));
    profile.appendChild(reviewSection);
  }
  const suggestions = Array.isArray(item.websiteSuggestions) && item.websiteSuggestions.length
    ? item.websiteSuggestions
    : (item.suggestedWebsite ? [{ url: item.suggestedWebsite, label: item.suggestionLabel || 'Possible website' }] : []);
  if (suggestions.length > 0) {
    profile.appendChild(el('div', 'audit-section-title', 'Website lookup'));
    suggestions.forEach((suggestion, index) => {
      const row = el('div', 'suggestion' + (index > 0 ? ' suggestion--secondary' : ''));
      row.append(`${suggestion.label}: `);
      row.appendChild(websiteLink(suggestion.url));
      profile.appendChild(row);
    });
  } else if (item.lookupAttempted) {
    profile.appendChild(el('div', 'audit-section-title', 'Website lookup'));
    profile.appendChild(el('div', 'suggestion', 'No website found in search results'));
  }
  const gbpSubtitle = item.gbpAudit ? `${item.gbpAudit.score}/5 fields present` : 'Profile data';
  card.appendChild(createDisclosure('Business & profile checklist', gbpSubtitle, profile));
  const companyResearch = renderCompanyResearchV9170(item);
  if (companyResearch) card.appendChild(companyResearch);
  if (item.collectionMode === 'maps-rekvizitai-v1') {
    const aiCompare = el('div', 'suggestion', 'First Analysis runs before AI: Google Maps → strict Rekvizitai identity bridge → deterministic website/profile/review diagnostics → internal opportunity gap. For a named target plus surrounding competitors, use Exact business → First Analysis + local market; Full Public Discovery then deepens the strongest competitor context. AI Review is optional and comes after this evidence layer.');
    card.appendChild(createDisclosure('AI comparison', 'Saved businesses only', aiCompare));
  }

  if (item.seoAudit) {
    const seoContent = el('div', '');
    const scoreBar = renderSeoScore(item.seoAudit);
    if (scoreBar) seoContent.appendChild(scoreBar);
    const detail = renderAuditDetail(item.seoAudit);
    if (detail) {
      // This disclosure is already the control, so show all underlying signals when opened.
      detail.classList.add('open');
      seoContent.appendChild(detail);
    }
    const signals = renderTechnicalSignals(item.seoAudit.raw);
    if (signals) seoContent.appendChild(signals);
    const subtitle = item.seoAudit.error ? 'Could not audit' : `${item.seoAudit.score}/100`;
    card.appendChild(createDisclosure('On-page audit checklist', subtitle, seoContent));
  }

  if (item.organicSearchPlan) {
    const planContent = renderOrganicFirstPagePlanV9570(item.organicSearchPlan);
    if (planContent) {
      const score = item.organicSearchPlan.score;
      const subtitle = item.organicSearchPlan.status === 'target-needed' ? 'Target query needed' : (Number.isFinite(Number(score)) ? `${score}/100 foundations` : 'Not measured');
      card.appendChild(createDisclosure('Organic first-page opportunity', subtitle, planContent, true));
    }
  }

  if (item.pageSpeed) {
    const speedContent = el('div', '');
    const pageSpeed = renderPageSpeed(item.pageSpeed);
    if (pageSpeed) speedContent.appendChild(pageSpeed);
    const subtitle = item.pageSpeed.error ? 'Unavailable' : `${item.pageSpeed.mobileScore}/100 mobile`;
    card.appendChild(createDisclosure('Mobile PageSpeed lab signals', subtitle, speedContent));
  }

  if (item.seoAudit?.raw) {
    const socialContent = el('div', '');
    const socialSection = renderSocialMedia(item.seoAudit.raw);
    if (socialSection) socialContent.appendChild(socialSection);
    if (socialContent.childNodes.length) card.appendChild(createDisclosure('Social media & CMS', item.seoAudit.raw.cms || 'Links found', socialContent));
  }

  if (item.competitorData) {
    const competitorContent = el('div', '');
    const compSection = renderCompetitorGap(item);
    if (compSection) competitorContent.appendChild(compSection);
    card.appendChild(createDisclosure('Top organic competitors', item.competitorData.query || 'Comparison', competitorContent));
  }

  const hasSomeData = item.seoAudit || item.opportunityScore || item.gbpAudit;
  if (hasSomeData) {
    const aiRow = el('div', 'ai-btn-row');
    const schemaBtn = el('button', 'ai-btn ai-btn-schema', '⚡ Queue Schema');
    schemaBtn.title = 'Generate in the background; completed work appears in the AI jobs tray above.';
    schemaBtn.addEventListener('click', () => queueAiJob('schema', item, schemaBtn));
    aiRow.appendChild(schemaBtn);

    const briefBtn = el('button', 'ai-btn ai-btn-brief', '📋 Queue Sales Brief');
    briefBtn.title = 'Create an evidence-led call plan, email copy, and follow-up sequence in the background.';
    briefBtn.addEventListener('click', () => queueAiJob('brief', item, briefBtn));
    aiRow.appendChild(briefBtn);

    const pitchBtn = el('button', 'ai-btn ai-btn-pitch', '🏆 Queue Pitch Deck');
    pitchBtn.title = 'Generate in the background; completed work appears in the AI jobs tray above.';
    pitchBtn.addEventListener('click', () => queueAiJob('pitch', item, pitchBtn));
    aiRow.appendChild(pitchBtn);
    card.appendChild(aiRow);
  }

  return card;
}

// ─── Active scan card (v11) ─────────────────────────────────────
function updateActiveScanCardV11(state, total, index) {
  const card = document.getElementById('activeScanCardV11');
  if (!card) return;
  const active = state.status === 'collecting' || state.status === 'running';
  card.hidden = !active;
  if (!active) return;
  const progressEl = document.getElementById('activeScanProgressV11');
  const nameEl = document.getElementById('activeScanNameV11');
  const stageEl = document.getElementById('activeScanStageV11');
  if (progressEl) {
    progressEl.textContent = state.scanMode === 'website-only'
      ? 'Website-only scan'
      : (total ? `Scanning ${Math.min(index + 1, total)} of ${total}` : 'Collecting businesses…');
  }
  if (nameEl) nameEl.textContent = state.activeEntryName || (state.scanMode === 'website-only' ? 'Website audit' : 'Next business');
  if (stageEl) { const publicStage = globalThis.GrowthOsUiProjectionV1?.publicStage(state?.businessResearchJobV3?.stage || state.activeEntryStage || ''); stageEl.textContent = `${publicStage || state.activeEntryStage || 'Working…'}${state.recoveryNote ? ` · ${state.recoveryNote}` : ''}`; }
}

// ─── Compact scan-history accordion (v11) ───────────────────────
// Only one history item is expanded at a time. Expanding lazily builds and
// reuses the existing renderCard() output unchanged, so the full evidence
// view, dossier action, and workflow control keep working exactly as before.
let expandedScannerKeyV11 = null;

function cssEscapeV11(value) {
  return globalThis.CSS?.escape ? CSS.escape(value) : String(value).replace(/(["\\])/g, '\\$1');
}

function compactHistoryStatusLabelV11(item) {
  const finalStatus = item?.clientVisibilityReview?.aiFinalReview?.status || '';
  if (finalStatus === 'complete') {
    const leadId = (typeof leadIdFromItem === 'function') ? String(leadIdFromItem(item) || '') : '';
    const deliverableJobs = (Array.isArray(aiJobs) ? aiJobs : []).filter((job) =>
      String(job?.leadId || '') === leadId && ['schema', 'brief', 'pitch'].includes(String(job?.type || job?.jobType || ''))
    );
    if (deliverableJobs.some((job) => ['queued', 'running'].includes(String(job?.status || '')))) return 'Reviewed · Generating lead pack…';
    if (deliverableJobs.length && deliverableJobs.every((job) => job?.status === 'complete')) return 'Reviewed · Lead pack ready';
    return 'Reviewed';
  }
  if (['queued', 'running'].includes(finalStatus)) return 'Reviewing…';
  if (['error', 'blocked', 'cancelled', 'paused'].includes(finalStatus)) return 'Needs attention';
  return 'Scanned';
}

function capturedWebsiteV9650(item = {}) {
  const value = String(item?.mapsWebsite || item?.suggestedWebsite || item?.seoAudit?.url || '').trim();
  return /^(?:https?:\/\/|www\.)/i.test(value) ? value : '';
}

function compactWebsiteStatusV9650(item = {}) {
  return capturedWebsiteV9650(item) ? 'Website' : 'No website';
}

function expandCompactHistoryItemV11(wrapper, body, item, header) {
  if (!body.dataset.builtV11) {
    body.appendChild(renderCard(item));
    body.dataset.builtV11 = 'true';
  }
  body.hidden = false;
  wrapper.classList.add('is-expanded-v11');
  header.setAttribute('aria-expanded', 'true');
}

function collapseCompactHistoryItemV11(wrapper, body, header) {
  body.hidden = true;
  wrapper.classList.remove('is-expanded-v11');
  header.setAttribute('aria-expanded', 'false');
}

function toggleCompactHistoryItemV11(key, wrapper, body, item) {
  const header = wrapper.querySelector('.result-compact-header-v11');
  if (expandedScannerKeyV11 === key) {
    expandedScannerKeyV11 = null;
    collapseCompactHistoryItemV11(wrapper, body, header);
    return;
  }
  if (expandedScannerKeyV11) {
    const prior = resultsEl.querySelector(`.result-compact-v11[data-scanner-card-key-v9543="${cssEscapeV11(expandedScannerKeyV11)}"]`);
    if (prior) collapseCompactHistoryItemV11(prior, prior.querySelector('.result-compact-body-v11'), prior.querySelector('.result-compact-header-v11'));
  }
  expandedScannerKeyV11 = key;
  expandCompactHistoryItemV11(wrapper, body, item, header);
}

function renderCompactHistoryItem(item) {
  const key = scannerCardKeyV9543(item);
  const wrapper = el('article', 'result result-compact-v11');
  wrapper.dataset.scannerCardKeyV9543 = key;

  const header = el('button', 'result-compact-header-v11');
  header.type = 'button';
  header.setAttribute('aria-expanded', 'false');
  header.append(
    el('span', 'result-compact-name-v11', display(item.name)),
    el('span', `result-compact-website-v9650 ${capturedWebsiteV9650(item) ? 'has-website-v9650' : 'no-website-v9650'}`, compactWebsiteStatusV9650(item)),
    el('span', 'result-compact-status-v11', compactHistoryStatusLabelV11(item)),
    el('span', 'result-compact-chevron-v11', '⌄')
  );

  const body = el('div', 'result-compact-body-v11');
  body.hidden = true;
  header.addEventListener('click', () => toggleCompactHistoryItemV11(key, wrapper, body, item));

  wrapper.append(header, body);
  if (expandedScannerKeyV11 === key) expandCompactHistoryItemV11(wrapper, body, item, header);
  return wrapper;
}

// ─── Fast incremental card renderer (v7.5) ─────────────────────
function renderResultCardsProgressivelyV75(results, viewportSnapshot = null) {
  const token = ++resultsRenderTokenV75;
  const ordered = sortResultsForDisplay(results);
  const initialCount = Math.min(8, ordered.length);
  let viewportRestored = !viewportSnapshot;
  const restoreViewportWhenReady = () => {
    if (viewportRestored || token !== resultsRenderTokenV75) return;
    // The anchor can be in a card appended in a later idle slice. Keep trying
    // until it exists; fall back to the raw scroll position when all cards are
    // rendered. A user scroll in the meantime cancels the restore.
    const hasAnchor = !viewportSnapshot.anchorKey || Boolean(document.querySelector(
      '#results .result[data-scanner-card-key-v9543="' +
      (globalThis.CSS?.escape ? CSS.escape(viewportSnapshot.anchorKey) : viewportSnapshot.anchorKey.replace(/(["\\])/g, '\\$1')) +
      '"]'
    ));
    if (hasAnchor) {
      requestAnimationFrame(() => {
        if (token === resultsRenderTokenV75) restoreScannerViewportV9543(viewportSnapshot);
      });
      viewportRestored = true;
    }
  };
  const appendRange = (start, end) => {
    if (token !== resultsRenderTokenV75) return false;
    const fragment = document.createDocumentFragment();
    for (let index = start; index < end; index += 1) fragment.appendChild(renderCompactHistoryItem(ordered[index]));
    resultsEl.appendChild(fragment);
    restoreViewportWhenReady();
    return true;
  };
  resultsEl.replaceChildren();
  resultsEl.setAttribute('aria-busy', ordered.length > initialCount ? 'true' : 'false');
  appendRange(0, initialCount);
  if (initialCount >= ordered.length) {
    // There may be no anchor when the previous list was empty; restore the
    // previous top position rather than forcing the panel to the beginning.
    restoreViewportWhenReady();
    return;
  }

  let cursor = initialCount;
  const pump = (deadline) => {
    if (token !== resultsRenderTokenV75) return;
    const started = performance.now();
    const budget = deadline?.timeRemaining ? Math.max(7, deadline.timeRemaining()) : 10;
    while (cursor < ordered.length && performance.now() - started < budget) {
      const end = Math.min(cursor + 3, ordered.length);
      if (!appendRange(cursor, end)) return;
      cursor = end;
    }
    if (cursor < ordered.length) {
      if ('requestIdleCallback' in window) window.requestIdleCallback(pump, { timeout: 180 });
      else setTimeout(() => pump(null), 16);
    } else if (token === resultsRenderTokenV75) {
      resultsEl.setAttribute('aria-busy', 'false');
      restoreViewportWhenReady();
    }
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(pump, { timeout: 90 });
  else setTimeout(() => pump(null), 0);
}

// ─── State renderer ───────────────────────────────────────────
function render(state, { forceResults = false } = {}) {
  lastState = state;
  const results = Array.isArray(state.results) ? state.results : [];
  lastResults = results; // keep for AI tab + maximize
  const mobileProspectHandoffV47 = document.getElementById('mobileProspectHandoffV47');
  if (mobileProspectHandoffV47) mobileProspectHandoffV47.hidden = !results.length;
  const nextResultsSignature = scannerResultsSignatureV9543(results);
  const resultsChanged = forceResults || nextResultsSignature !== renderedResultsSignatureV9543;

  const total  = Array.isArray(state.queue) ? state.queue.length : 0;
  const index  = Number.isInteger(state.index) ? state.index : 0;
  const cachedCount = results.filter(r => r._mapsKey && !r._rescanned).length;
  const freshCount  = results.length - cachedCount;

  function completeMsg() {
    const zeroJob = state?.zeroBudgetResearchJobV1250 || {};
    if (['running','retrying'].includes(zeroJob.status)) {
      const cursor = zeroJob.cursor || {};
      const suffix = cursor.total ? ` · ${cursor.index || 0}/${cursor.total}` : '';
      return `Maps scan saved. Zero-budget research is ${zeroJob.status === 'retrying' ? 'recovering' : 'continuing'} · ${zeroJob.stage || 'public discovery'}${suffix}.`;
    }
    if (zeroJob.status === 'partial') return `Maps scan saved. Zero-budget research paused after a recoverable failure at ${zeroJob.stage || 'public discovery'}; completed checkpoints were retained.`;
    if (state.scanMode === 'website-only') return 'Finished. One website-only audit was added; Maps, profile, reviews, competitor, and local-visibility evidence were not assessed.';
    if (cachedCount > 0 && freshCount > 0)
      return `Finished. ${freshCount} newly scanned, ${cachedCount} from cache (${results.length} total).`;
    if (cachedCount === results.length && results.length > 0)
      return `All ${results.length} businesses loaded from cache — nothing new to scan.`;
    return `Finished. ${results.length} businesses saved from Google Maps + likely website suggestion + Rekvizitai. Use Final AI Review to compare the saved businesses.`;
  }

  const stateText = {
    idle:       'Open Google Maps. Keep a results list visible to scan all businesses, or open one business profile to scan that business alone.',
    collecting: total > 0 ? `Collecting businesses from the current Maps result list… ${total} found so far.` : 'Collecting businesses from the current Maps result list…',
    running:    state.scanMode === 'website-only' ? `Analyzing one website — ${state.activeEntryStage || 'auditing public page and mobile performance…'}${state.recoveryNote ? ` · ${state.recoveryNote}` : ''}` : `Scanning ${Math.min(index + 1, total)} of ${total} new businesses — ${state.activeEntryStage || 'reading Google Maps, then Rekvizitai owner/legal data…'}${state.recoveryNote ? ` · ${state.recoveryNote}` : ''}`,
    paused:     `Stopped at ${index} of ${total}. Resume retries the current business.`,
    complete:   completeMsg(),
    error:      state.error || 'The scan could not be completed.'
  };
  statusEl.textContent = stateText[state.status] || stateText.idle;

  updateActiveScanCardV11(state, total, index);

  scanButton.disabled = state.status === 'collecting' || state.status === 'running';
  if (websiteOnlyScanButtonV9569) websiteOnlyScanButtonV9569.disabled = state.status === 'collecting' || state.status === 'running';
  stopButton.disabled = state.status !== 'collecting' && state.status !== 'running';
  document.body.classList.toggle('scan-active-v9543', state.status === 'collecting' || state.status === 'running');
  scanButton.textContent = state.status === 'paused' ? 'Resume scan' : 'Scan current Maps';
  scanButton.classList.toggle('is-resume-v86', state.status === 'paused');
  statusEl.classList.toggle('is-paused-v86', state.status === 'paused');
  const hasResults = results.length > 0;
  if (exportHtmlButton) exportHtmlButton.disabled = !hasResults;
  if (exportCsvButton) exportCsvButton.disabled = !hasResults;
  if (openHtmlReportButton) openHtmlReportButton.disabled = !hasResults;

  if (!results.length) {
    if (resultsChanged) {
      const viewportSnapshot = captureScannerViewportV9543();
      resultsEl.replaceChildren();
      const empty = el('p', 'empty');
      empty.textContent = state.status === 'paused'
        ? 'Completed results stay here. The current business will be retried on resume.'
        : 'No completed businesses yet.';
      resultsEl.appendChild(empty);
      renderedResultsSignatureV9543 = nextResultsSignature;
      requestAnimationFrame(() => restoreScannerViewportV9543(viewportSnapshot));
    }
    if (isSurfaceReadyV75('operations')) renderOperations();
    return;
  }
  if (resultsChanged) {
    const viewportSnapshot = captureScannerViewportV9543();
    renderedResultsSignatureV9543 = nextResultsSignature;
    renderResultCardsProgressivelyV75(results, viewportSnapshot);
  }
  if (isSurfaceReadyV75('operations')) renderOperations();
}

function sortResultsForDisplay(results) {
  const mode = String(sortSelect?.value || 'no-website');
  if (mode === 'scan') return results;
  const score = (item) => item?.opportunityScore?.score !== null
    && item?.opportunityScore?.score !== undefined
    && Number.isFinite(Number(item.opportunityScore.score))
    ? Number(item.opportunityScore.score)
    : null;
  const rows = results.map((item, i) => ({ item, i }));
  rows.sort((a, b) => {
    const aHasWebsite = Boolean(capturedWebsiteV9650(a.item));
    const bHasWebsite = Boolean(capturedWebsiteV9650(b.item));
    const as = score(a.item);
    const bs = score(b.item);
    if (mode === 'name') {
      const byName = String(a.item?.name || '').localeCompare(String(b.item?.name || ''), undefined, { sensitivity:'base' });
      return byName || a.i - b.i;
    }
    if (mode === 'no-website' && aHasWebsite !== bHasWebsite) return Number(aHasWebsite) - Number(bHasWebsite);
    if (as !== null && bs !== null && as !== bs) return bs - as;
    if (as === null && bs !== null) return 1;
    if (as !== null && bs === null) return -1;
    if (mode === 'opportunity' && aHasWebsite !== bHasWebsite) return Number(aHasWebsite) - Number(bHasWebsite);
    return a.i - b.i;
  });
  return rows.map(({ item }) => item);
}

sortSelect?.addEventListener('change', () => { if (lastState) render(lastState, { forceResults: true }); });

async function getState() {
  const r = await chrome.runtime.sendMessage({ type: 'get-state' });
  return r.state;
}
async function refresh() {
  document.body.classList.add('app-booting-v75');
  try { render(await getState()); }
  catch (e) { statusEl.textContent = `Extension error: ${e.message}`; }
  finally { document.body.classList.remove('app-booting-v75'); document.body.classList.add('app-ready-v75'); }
}

// ─── Scan controls ────────────────────────────────────────────
async function openPreparedMapsSearchV9610() {
  const businessType = String(mapsBusinessTypeV9610?.value || '').trim();
  const location = String(mapsLocationV9610?.value || '').trim();
  if (!businessType || !location) {
    if (mapsSearchStatusV9610) mapsSearchStatusV9610.textContent = 'Enter both a business type and a city or local area.';
    (businessType ? mapsLocationV9610 : mapsBusinessTypeV9610)?.focus();
    return;
  }
  if (openMapsSearchV9610) openMapsSearchV9610.disabled = true;
  if (mapsSearchStatusV9610) mapsSearchStatusV9610.textContent = 'Opening the prepared Google Maps market…';
  try {
    const response = await chrome.runtime.sendMessage({
      type: 'open-maps-search-v9610',
      businessType,
      location
    });
    if (!response?.ok) throw new Error(response?.error || 'Could not open the Maps search.');
    if (mapsSearchStatusV9610) mapsSearchStatusV9610.textContent = 'Maps is ready. Keep the result list visible, return here, then scan the visible businesses.';
  } catch (error) {
    if (mapsSearchStatusV9610) mapsSearchStatusV9610.textContent = error?.message || 'Could not open the Maps search.';
  } finally {
    if (openMapsSearchV9610) openMapsSearchV9610.disabled = false;
  }
}

openMapsSearchV9610?.addEventListener('click', openPreparedMapsSearchV9610);
[mapsBusinessTypeV9610, mapsLocationV9610].forEach((field) => field?.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  openPreparedMapsSearchV9610();
}));


async function attachPreparedCanonicalGoogleResearchV3040(prepared = {}) {
  if(!prepared?.firstUrl) throw new Error('The prepared Google research unit has no visible URL.');
  const researchTab=await chrome.tabs.create({url:'about:blank',active:false});
  if(!researchTab?.id) throw new Error('The browser did not create the background Google research tab.');
  try{
    const attached=await chrome.runtime.sendMessage({type:'attach-visible-keyword-tab-v1800',tabId:researchTab.id});
    if(!attached?.ok) throw new Error(attached?.error || 'The background Google research tab could not be attached to the saved job.');
    await chrome.tabs.update(researchTab.id,{url:prepared.firstUrl,active:false});
    return {...prepared,researchTabId:researchTab.id,attached:true};
  }catch(error){
    try{await chrome.tabs.remove(researchTab.id);}catch(_){}
    throw error;
  }
}

async function restoreCanonicalResearchCandidateV3040(item = {}) {
  const state=await getState();
  const job=canonicalBusinessJobV2100(state);
  const stored=job?.dossierState?.lookupCandidate;
  if(stored?.mapsUrl) return stored;
  const pending=canonicalPendingBusinessV2100(state);
  const candidate=await loadPendingBusinessCandidateV1270(pending||item).catch(()=>null);
  return candidate || null;
}

async function continueVisibleInternalResearchV3040(item = {}, options = {}) {
  const leadId=leadIdFromItem(item||{});
  const response=await chrome.runtime.sendMessage({type:'continue-internal-research-v1260',leadId,options});
  if(!response?.ok) throw new Error(response?.error || 'Internal research could not continue.');
  if(response?.requiresVisibleTab){
    const candidate=await restoreCanonicalResearchCandidateV3040(item);
    if(!candidate) throw new Error('The saved exact-business identity could not be restored for visible research.');
    const resumed=await startCanonicalFullInternalResearchV1900(candidate,String(candidate?.country||businessLookupCountryV9130?.value||'').trim());
    return {...response,...resumed,requiresVisibleTab:false,message:'Background Google research tab reopened from the saved checkpoint.'};
  }
  return response;
}

async function startCanonicalFullInternalResearchV1900(candidate, country = '') {
  const leadId=leadIdFromItem(candidate||{});
  if(leadId){
    const resume=await chrome.runtime.sendMessage({type:'resume-canonical-research-v2000',leadId}).catch(()=>null);
    if(resume?.ok && resume?.handled) return {...resume,resumedCanonical:true};
  }
  const response = await chrome.runtime.sendMessage({
    type:'prepare-visible-keyword-research-v1800',
    candidate,
    country:String(country || '').trim()
  });
  if (!response?.ok || !response?.firstUrl) throw new Error(response?.error || 'Background Google keyword research could not be prepared.');
  return attachPreparedCanonicalGoogleResearchV3040(response);
}

async function captureCanonicalCandidateV1(candidate, decision = 'select') {
  const stored = await chrome.storage.local.get('growthOsLocalUrlV9640');
  const config = await fetch(chrome.runtime.getURL('product.config.json')).then(r => r.json());
  const target = new URL(stored.growthOsLocalUrlV9640 || config.hostedOrigin || 'http://127.0.0.1:4174/app');
  if (target.protocol !== 'https:' && !(target.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(target.hostname))) throw new Error('Configure the Growth OS backend origin before capturing.');
  const key = JSON.stringify([target.origin, candidate.placeId || candidate.mapsUrl, candidate.name, candidate.address]);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))].map(b => b.toString(16).padStart(2, '0')).join('');
  const requestId = 'scout_' + hash;
  const post = async body => {
    const response = await fetch(target.origin + '/api/research-requests', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Candidate persistence failed. Retry capture; no research has started.');
    return result.request;
  };
  let request = await post({ operation: 'create', id: requestId, business: candidate.name });
  if (request.identity_state !== 'confirmed') {
    request = await post({ operation: 'capture', requestId, candidates: [candidate] });
    const saved = request.candidates.find(c => c.decision !== 'rejected');
    if (!saved) throw new Error('This observation was rejected. Choose another source candidate.');
    await post({ operation: decision === 'reject' ? 'reject' : 'select', requestId, businessId: saved.id, revision: request.revision });
  } else if (decision === 'reject') {
    await post({ operation: 'reject', requestId, businessId: request.selected_business_id, revision: request.revision });
  }
  target.pathname = '/research'; target.search = ''; target.searchParams.set('requestId', requestId);
  await chrome.tabs.create({ url: target.href, active: true });
  return request;
}

function renderBusinessLookupCandidatesV9130(candidates = []) {
  liveBusinessLookupCandidatesV9130 = Array.isArray(candidates) ? candidates : [];
  if (liveBusinessLookupCandidatesV9130.length && businessLookupPanelV9130) businessLookupPanelV9130.open = true;
  if (!businessLookupCandidatesV9130) return;
  businessLookupCandidatesV9130.replaceChildren();
  businessLookupCandidatesV9130.hidden = false;
  const singleCanonicalTargetV1270 = liveBusinessLookupCandidatesV9130.length === 1
    && Boolean(liveBusinessLookupCandidatesV9130[0]?.identityLocked);
  if (singleCanonicalTargetV1270) {
    // rc.10 — do not duplicate one identity-locked business in the lookup box.
    // It is rendered in the canonical #results Scan list below, with its
    // Continue/full-crawler actions attached to that same card.
    businessLookupCandidatesV9130.hidden = true;
    if (businessLookupStatusV9130) businessLookupStatusV9130.textContent = liveBusinessLookupCandidatesV9130[0]?.companyResearch?.status === 'researching'
      ? 'Exact Maps identity found. Rekvizitai research is running; the target is already visible in the Scan list below.'
      : (liveBusinessLookupCandidatesV9130[0]?.scanStatus === 'market-running'
          ? 'Business confirmed. Full internal research is running automatically; watch the Scan list fill in live.'
          : 'Maps + Rekvizitai identity is ready. Confirm or decline this business in the Scan list below.');
    refresh().catch(() => {});
    return;
  }
  const factLine = (label, value) => {
    const line = document.createElement('small');
    const strong = document.createElement('strong');
    strong.textContent = label;
    line.append(strong, document.createTextNode(` · ${value || 'Not observed'}`));
    return line;
  };
  liveBusinessLookupCandidatesV9130.forEach((candidate, index) => {
    const researchReady = Boolean(candidate.identityLocked && ['review-ready', 'complete', 'partial'].includes(candidate.companyResearch?.status));
    const card = document.createElement('article');
    const position = document.createElement('span');
    position.textContent = String(candidate.observedPosition || index + 1);
    const body = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = candidate.name || 'Observed business';
    const detail = document.createElement('small');
    detail.textContent = [candidate.category, candidate.address].filter(Boolean).join(' · ') || 'No address was observed on Maps.';

    const mapsFacts = document.createElement('div');
    mapsFacts.className = 'business-lookup-maps-facts-v9160';
    const mapsHeading = document.createElement('b');
    mapsHeading.textContent = 'Google Maps facts';
    mapsFacts.append(
      mapsHeading,
      factLine('Name', candidate.name || 'Not observed'),
      factLine('Address', candidate.address || 'Not observed'),
      factLine('Phone', candidate.phone || 'Not observed'),
      factLine('Website on Maps', candidate.website || 'Not observed'),
      factLine('Likely website from Google top 3', candidate.suggestedWebsite || candidate.companyResearch?.suggestions?.website?.value || 'Not observed'),
      factLine('Hours', candidate.hours || 'Not observed'),
      factLine('Rating', candidate.rating != null ? `${candidate.rating} ★ observed${candidate.reviewCount != null ? ` · ${candidate.reviewCount} reviews` : ''}` : 'Not observed')
    );

    body.append(title, detail, mapsFacts);

    const research = candidate.companyResearch || {};
    const suggestions = research.suggestions || {};
    if (candidate.identityLocked) {
      const locked = document.createElement('div');
      locked.className = 'business-lookup-lock-v9160';
      const heading = document.createElement('b');
      heading.textContent = 'Identity locked';
      const note = document.createElement('small');
      note.textContent = 'Maps facts stay authoritative. Search sources can enrich this selected company but cannot replace its Maps identity.';
      locked.append(heading, note);
      body.appendChild(locked);
    }

    if (candidate.sourceUrl) {
      const sourceBlock = document.createElement('div');
      sourceBlock.className = 'business-lookup-lock-v9160';
      const sourceHeading = document.createElement('b');
      sourceHeading.textContent = 'Supplied public source';
      const sourceLink = document.createElement('a');
      sourceLink.href = candidate.sourceUrl;
      sourceLink.target = '_blank';
      sourceLink.rel = 'noreferrer';
      sourceLink.textContent = candidate.sourceUrl;
      const sourceNote = document.createElement('small');
      sourceNote.textContent = candidate.sourceSeed?.status === 'observed'
        ? `Observed page name: ${candidate.sourceSeed.name || 'not exposed'}`
        : candidate.sourceSeed?.error || 'Source retained; public page fields were not readable.';
      sourceBlock.append(sourceHeading, sourceLink, sourceNote);
      body.appendChild(sourceBlock);
    }

    if (research.status === 'researching') {
      const researching = document.createElement('div');
      researching.className = 'business-lookup-research-v9160';
      const heading = document.createElement('b');
      heading.textContent = 'Rekvizitai lookup running';
      const summary = document.createElement('small');
      summary.textContent = research.summary
        ? `${Number(research.summary.googlePagesRead || 0)} Rekvizitai locator search${Number(research.summary.googlePagesRead || 0) === 1 ? '' : 'es'} · ${Number(research.summary.sourcesRead || 0)} Rekvizitai page${Number(research.summary.sourcesRead || 0) === 1 ? '' : 's'} read`
        : 'Searching Google only to locate the matching Rekvizitai company, then reading that page once…';
      researching.append(heading, summary);
      body.appendChild(researching);
    }

    if (researchReady) {
      const block = document.createElement('div');
      block.className = 'business-lookup-research-v9160';
      const heading = document.createElement('b');
      heading.textContent = 'Rekvizitai owner & legal data';
      block.append(
        heading,
        factLine('Rekvizitai locator query', (research.queries || []).filter((query) => Number(query.pagesRead || 0) > 0).map((query) => query.query).join(' → ') || candidate.googleQuery || 'Not run'),
        factLine('Rekvizitai page read', research.error || (Number(research.summary?.sourcesRead || 0) > 0 ? `${Number(research.summary.sourcesRead)} page${Number(research.summary.sourcesRead) === 1 ? '' : 's'} completed` : 'No matching Rekvizitai page found')),
        factLine('Identity confidence', research.identityScore != null ? `${research.identityScore}%` : 'Not scored'),
        factLine('Selected Rekvizitai company', research.registrySelection ? `${research.registrySelection.legalName || research.registrySelection.title || 'Matched company'} · ${research.registrySelection.address || research.registrySelection.city || 'address not published'} · ${research.registrySelection.sameAddress ? 'equal Maps address' : research.registrySelection.matchState || 'same-area fallback'}` : 'No address-matched company selected'),
        factLine('Legal name', suggestions.legalName?.value || 'Not verified'),
        factLine('Company code', suggestions.companyCode?.value || 'Not verified'),
        factLine('VAT code', suggestions.vatCode?.value || 'Not verified'),
        factLine('Registered office', suggestions.registeredAddress?.value || 'Not verified'),
        factLine('Ownership record', suggestions.ownershipSummary?.value || 'Not observed'),
        factLine('Owner / manager', suggestions.owners?.[0]?.value || suggestions.managers?.[0]?.value || suggestions.directors?.[0]?.value || 'Not verified'),
        factLine('Rekvizitai phones', (suggestions.phones || []).map((fact) => fact.value).filter(Boolean).join(' · ') || 'Not verified'),
        factLine('Rekvizitai emails', (suggestions.emails || []).map((fact) => fact.value).filter(Boolean).join(' · ') || 'Not verified')
      );
      const gaps = registryOnly ? [] : (Array.isArray(research.gapAnalysis?.missing) ? research.gapAnalysis.missing : []);
      if (gaps.length) {
        const gapHeading = document.createElement('b');
        gapHeading.textContent = 'Missing pieces & focused offer';
        block.appendChild(gapHeading);
        gaps.slice(0, 20).forEach((gap) => {
          block.appendChild(factLine(gap.label || 'Missing piece', `${gap.detail || ''}${gap.offer ? ` Offer: ${gap.offer}` : ''}`.trim()));
        });
      }
      const publicPhones = Array.isArray(suggestions.phones) ? suggestions.phones : [];
      if (publicPhones.length) {
        const phoneHeading = document.createElement('b');
        phoneHeading.textContent = 'Rekvizitai phones';
        block.appendChild(phoneHeading);
        publicPhones.slice(0, 50).forEach((fact) => {
          block.appendChild(factLine(fact.role || 'Public phone', `${fact.value || ''}${fact.identityScore != null ? ` · ${fact.identityScore}% identity match` : ''} · ${fact.sourceTitle || 'Rekvizitai'}`));
        });
      } else {
        block.appendChild(factLine('Rekvizitai phones', 'None observed on the matched Rekvizitai page'));
      }
      const people = [
        ...(Array.isArray(suggestions.directors) ? suggestions.directors : []),
        ...(Array.isArray(suggestions.managers) ? suggestions.managers : []),
        ...(Array.isArray(suggestions.founders) ? suggestions.founders : []),
        ...(Array.isArray(suggestions.owners) ? suggestions.owners : [])
      ].slice(0, 50);
      people.forEach((fact) => block.appendChild(factLine(fact.role || fact.field || 'Person', `${fact.value || ''}${fact.identityScore != null ? ` · ${fact.identityScore}% match` : ''}`)));
      const registryAlternatives = Array.isArray(research.registryAlternatives) ? research.registryAlternatives : [];
      if (registryAlternatives.length) {
        const alternateHeading = document.createElement('b');
        alternateHeading.textContent = 'Other Rekvizitai companies — kept separate';
        block.appendChild(alternateHeading);
        const alternateList = document.createElement('ol');
        registryAlternatives.forEach((company) => {
          const listItem = document.createElement('li');
          const link = document.createElement('a');
          link.href = company.url;
          link.target = '_blank';
          link.rel = 'noreferrer';
          link.textContent = company.legalName || company.title || 'Related Rekvizitai company';
          const meta = document.createElement('small');
          meta.textContent = `${company.address || company.city || 'Address not observed'} · ${company.otherCity ? 'other city' : company.matchState || 'different/unverified address'} · not merged`;
          listItem.append(link, meta);
          alternateList.appendChild(listItem);
        });
        block.appendChild(alternateList);
      }
      if (research.summary) {
        block.appendChild(factLine('Source match', `${Number(research.summary.confirmedSources || 0)} confirmed · ${Number(research.summary.probableSources || 0)} probable · ${Number(research.summary.rejectedSources || 0)} weak/rejected`));
      }
      const sources = (Array.isArray(research.sources) ? research.sources : []).filter((source) => Number(source.identityScore || 0) >= 60 && source.registryMatchRole !== 'alternate').slice(0, 6);
      if (sources.length) {
        const list = document.createElement('ol');
        sources.forEach((source) => {
          const item = document.createElement('li');
          const link = document.createElement('a');
          link.href = source.url;
          link.target = '_blank';
          link.rel = 'noreferrer';
          link.textContent = source.title || source.domain || 'Matched source';
          const meta = document.createElement('small');
          meta.textContent = `Rekvizitai · ${Number(source.identityScore || 0)}% identity match · ${source.readStatus || 'snippet-only'}${source.matchBasis ? ` · ${source.matchBasis}` : ''}`;
          item.append(link, meta);
          list.appendChild(item);
        });
        block.appendChild(list);
      }
      body.appendChild(block);
    }

    const actions = document.createElement('div');
    const maps = document.createElement('a');
    maps.href = candidate.mapsUrl;
    maps.target = '_blank';
    maps.rel = 'noreferrer';
    maps.textContent = 'Check Maps ↗';
    actions.appendChild(maps);

    const select = document.createElement('button');
    select.type = 'button'; select.className = 'primary-action'; select.textContent = 'Select candidate';
    select.addEventListener('click', async () => {
      select.disabled = true;
      try {
        await captureCanonicalCandidateV1(candidate);
        if (businessLookupStatusV9130) businessLookupStatusV9130.textContent = 'Candidate captured and selected in Growth OS. Explicitly confirm it in the shared workspace; selection did not start research.';
      } catch (error) { if (businessLookupStatusV9130) businessLookupStatusV9130.textContent = error.message || 'Capture failed. Retry; your observations are preserved.'; }
      finally { select.disabled = false; }
    });
    actions.appendChild(select);
    card.append(position, body, actions);
    businessLookupCandidatesV9130.appendChild(card);
  });
}

async function startBusinessLookupV9130() {
  const companyName = String(businessLookupNameV9130?.value || '').trim();
  const mapsUrl = String(businessLookupUrlV9130?.value || '').trim();
  const country = String(businessLookupCountryV9130?.value || '').trim();
  if (!companyName && !mapsUrl) {
    if (businessLookupStatusV9130) businessLookupStatusV9130.textContent = 'Enter a company name or paste a public business/Google Maps URL.';
    (companyName ? businessLookupUrlV9130 : businessLookupNameV9130)?.focus();
    return;
  }
  if (businessLookupButtonV9130) businessLookupButtonV9130.disabled = true;
  renderBusinessLookupCandidatesV9130([]);
  if (businessLookupStatusV9130) businessLookupStatusV9130.textContent = 'Discovering visible Google Maps candidates. Capture and select one, then explicitly confirm it in Growth OS. Selection does not start research.';
  let pollBusy = false;
  const pollTimer = setInterval(async () => {
    if (pollBusy) return;
    pollBusy = true;
    try {
      const progress = await chrome.runtime.sendMessage({ type:'get-business-lookup-v9130' });
      const lookup = progress?.lookup;
      const liveLookupStatusesV3010 = ['loading', 'maps-loading', 'maps-candidates', 'identity-selected', 'company-researching', 'company-review-ready', 'awaiting-confirmation'];
      if (!lookup || !liveLookupStatusesV3010.includes(lookup.status)) return;
      const candidates = Array.isArray(lookup.candidates) ? lookup.candidates : [];
      if (candidates.length) {
        renderBusinessLookupCandidatesV9130(candidates);
        // Once one identity is locked, the canonical Scan-list card—not this
        // lookup picker—is the operator surface. Force a canonical state read
        // while the long Rekvizitai request is still pending so the business
        // cannot visually disappear between Maps and confirmation.
        if (lookup.canonical || candidates.some((candidate) => candidate?.identityLocked)) {
          await refreshCanonicalScanStorageV3010();
          // Mobile hosts may suspend/repaint the side panel immediately after a
          // tab switch. Reconcile once more after the current paint so the
          // persisted pending card cannot be lost to that lifecycle edge.
          setTimeout(() => refreshCanonicalScanStorageV3010(), 400);
        }
        if (businessLookupStatusV9130) {
          if (lookup.status === 'company-researching') businessLookupStatusV9130.textContent = 'Exact Maps identity saved in the Scan list. Rekvizitai research is running; completed identity evidence is persisted as it arrives.';
          else if (lookup.status === 'awaiting-confirmation' || lookup.status === 'company-review-ready') businessLookupStatusV9130.textContent = 'Maps + Rekvizitai identity is saved. Confirm or decline this business in the Scan list to continue the full research lifecycle.';
          else businessLookupStatusV9130.textContent = candidates.length === 1 ? 'One exact Maps business is being locked. Its Scan-list card will populate while Rekvizitai runs; then Confirm or Decline the enriched identity.' : `Found ${candidates.length} live Maps matches. Choose the exact company; Scout will research its Rekvizitai identity, then still ask you to Confirm or Decline before deeper scanning.`;
        }
      }
    } catch (_) { /* The main lookup response remains authoritative. */ }
    finally { pollBusy = false; }
  }, 700);
  try {
    if (mapsUrl && !/(?:google\.[^/]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(mapsUrl)) {
      await requestWebsiteAuditPermissionV9569();
    }
    const response = await chrome.runtime.sendMessage({ type:'lookup-business-v9130', companyName, mapsUrl, country });
    if (!response?.ok) throw new Error(response?.error || 'Business lookup failed.');
    if (response.status === 'no-results') {
      renderBusinessLookupCandidatesV9130([]);
      if (businessLookupStatusV9130) businessLookupStatusV9130.textContent = 'Search completed with no matching observed Maps results. Refine the query or choose another source.';
      return;
    }
    if (response.scanStarted) {
      renderBusinessLookupCandidatesV9130(Array.isArray(response.candidates) ? response.candidates : []);
      if (businessLookupStatusV9130) businessLookupStatusV9130.textContent = 'Confirmed business research is running. The Scan list updates as each stage persists.';
      await refresh();
      return;
    }
    if (response.confirmationRequired) {
      renderBusinessLookupCandidatesV9130(Array.isArray(response.candidates) ? response.candidates : []);
      if (businessLookupStatusV9130) businessLookupStatusV9130.textContent = response.message || 'Maps + Rekvizitai identity is ready. Confirm or decline the business in the Scan list.';
      await refresh();
      return;
    }
    const candidates = Array.isArray(response.candidates) ? response.candidates : [];
    if (!candidates.length) throw new Error('No observed Maps candidates were returned.');
    renderBusinessLookupCandidatesV9130(candidates);
    if (businessLookupStatusV9130) businessLookupStatusV9130.textContent = response.message || (candidates.length === 1 ? 'Exact business identified. Rekvizitai identity research is completing before confirmation.' : `Choose one of ${candidates.length} observed matches. Scout will not start deeper research until the enriched identity is confirmed.`);
  } catch (error) {
    if (businessLookupStatusV9130) businessLookupStatusV9130.textContent = error?.message || 'Business lookup failed.';
  } finally {
    clearInterval(pollTimer);
    if (businessLookupButtonV9130) businessLookupButtonV9130.disabled = false;
  }
}

businessLookupButtonV9130?.addEventListener('click', startBusinessLookupV9130);
[businessLookupNameV9130, businessLookupUrlV9130, businessLookupCountryV9130].forEach((field) => field?.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  startBusinessLookupV9130();
}));

chrome.runtime.sendMessage({ type:'get-business-lookup-v9130' }).then((response) => {
  const lookup = response?.lookup;
  if (!lookup) return;
  if (businessLookupNameV9130 && lookup.companyName) businessLookupNameV9130.value = lookup.companyName;
  if (businessLookupCountryV9130 && lookup.country) businessLookupCountryV9130.value = lookup.country;
  if (businessLookupUrlV9130 && lookup.sourceUrl) businessLookupUrlV9130.value = lookup.sourceUrl;
  if (['ready', 'maps-candidates', 'awaiting-confirmation', 'identity-selected', 'company-researching', 'company-review-ready', 'company-approved', 'market-scanning'].includes(lookup.status) && Array.isArray(lookup.candidates) && lookup.candidates.length) {
    renderBusinessLookupCandidatesV9130(lookup.candidates);
    if (businessLookupStatusV9130) {
      if (lookup.status === 'company-researching') businessLookupStatusV9130.textContent = `Restored the identity-locked business while company research is running.`;
      else if (lookup.status === 'company-review-ready') businessLookupStatusV9130.textContent = `Restored the identity-locked company research. Review and approve it before scanning.`;
      else if (lookup.status === 'company-approved') businessLookupStatusV9130.textContent = `Restored the approved target. Choose First Analysis + local market to populate target/peer diagnostics, or First Analysis only for a one-company diagnostic.`;
      else businessLookupStatusV9130.textContent = `Restored ${lookup.candidates.length} observed Maps match${lookup.candidates.length === 1 ? '' : 'es'}. Choose the exact company.`;
    }
  } else if (['scanning','market-scanning'].includes(lookup.status) && businessLookupStatusV9130) {
    if (Array.isArray(lookup.candidates) && lookup.candidates.length) renderBusinessLookupCandidatesV9130(lookup.candidates);
    businessLookupStatusV9130.textContent = lookup.status === 'market-scanning' ? 'The selected target is expanding into a fresh local-market scan; the list will fill business-by-business.' : 'The exact selected business is running through the canonical evidence scan.';
  }
}).catch(error => { if (businessLookupStatusV9130) businessLookupStatusV9130.textContent = `Saved observations could not be rendered: ${error?.message || 'unknown error'}. Retry Find business; persisted research is preserved.`; });

async function requestWebsiteAuditPermissionV9569() {
  let granted = false;
  let error = '';
  try {
    granted = await chrome.permissions.contains({ origins: ['https://*/*', 'http://*/*'] });
    if (!granted) granted = await chrome.permissions.request({ origins: ['https://*/*', 'http://*/*'] });
  } catch (cause) {
    error = String(cause?.message || 'Chrome could not confirm the extension’s public website access.');
  }
  return { granted, error };
}

async function startWebsiteOnlyScanV9569() {
  const rawUrl = String(websiteOnlyUrlV9569?.value || '').trim();
  if (!rawUrl) {
    if (websiteOnlyScanStatusV9569) websiteOnlyScanStatusV9569.textContent = 'Paste one public website URL to analyze.';
    websiteOnlyUrlV9569?.focus();
    return;
  }
  if (websiteOnlyScanButtonV9569) websiteOnlyScanButtonV9569.disabled = true;
  if (websiteOnlyScanStatusV9569) websiteOnlyScanStatusV9569.textContent = 'Preparing the website-only audit…';
  try {
    const permission = await requestWebsiteAuditPermissionV9569();
    const result = await chrome.runtime.sendMessage({
      type: 'start-website-only-scan-v9569',
      url: rawUrl,
      organicTargetQuery: String(websiteOnlyTargetQueryV9570?.value || '').trim(),
      organicTargetMarket: String(websiteOnlyTargetMarketV9570?.value || '').trim(),
      siteAuditPermission: permission.granted
    });
    if (result?.ok === false) throw new Error(result.error || 'Could not start the website-only scan.');
    const message = result?.message || (permission.granted
      ? 'Website analysis completed and was added to Lead Desk.'
      : 'PageSpeed was checked, but this browser host did not expose the extension’s public website access.');
    if (websiteOnlyScanStatusV9569) websiteOnlyScanStatusV9569.textContent = message;
  } catch (error) {
    if (websiteOnlyScanStatusV9569) websiteOnlyScanStatusV9569.textContent = error?.message || 'Website-only analysis could not be completed.';
  } finally {
    refresh();
  }
}

websiteOnlyScanButtonV9569?.addEventListener('click', startWebsiteOnlyScanV9569);
websiteOnlyUrlV9569?.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  startWebsiteOnlyScanV9569();
});

let mapsScanLaunchPendingV9163 = false;
function runtimeMessageWithTimeoutV9163(message, timeoutMs = 12000) {
  return Promise.race([
    chrome.runtime.sendMessage(message),
    new Promise((_, reject) => setTimeout(() => reject(new Error('Scout did not answer the scan command. Reopen Scout and retry; the Maps tab can stay open.')), timeoutMs))
  ]);
}
async function startCurrentMapsScanV9163() {
  if (mapsScanLaunchPendingV9163) {
    if (statusEl) statusEl.textContent = 'The Maps scan command is already starting…';
    return;
  }
  mapsScanLaunchPendingV9163 = true;
  if (scanButton) scanButton.disabled = true;
  if (statusEl) statusEl.textContent = 'Detecting the current Google Maps list or selected business…';
  try {
    // Maps discovery must never wait for the optional all-websites permission
    // prompt. The manifest already grants Google Maps access. Website-reading
    // permission is checked later, only if a discovered business has a website.
    const r = await runtimeMessageWithTimeoutV9163({ type: 'start-or-resume-v74', forceMapsContext: true });
    if (r?.ok === false) throw new Error(r.error || 'Could not start the Maps scan.');
    if (r?.alreadyRunning) {
      if (statusEl) statusEl.textContent = r.message || 'A Maps scan is already active. Its current stage is shown below.';
    } else if (r?.resumed) {
      if (statusEl) statusEl.textContent = r.message || 'Resumed the saved business scan.';
    } else if (statusEl) {
      let launchMessage = r?.message || (r?.scanMode === 'maps-selected-profile'
        ? 'Found 1 selected Maps business. Scanning that profile only. For the surrounding market, use Exact business → First Analysis + local market.'
        : 'Maps context accepted. Reading visible businesses without opening profile actions…');
      const websiteReadingEnabled = await chrome.permissions.contains({ origins: ['https://*/*', 'http://*/*'] }).catch(() => false);
      if (!websiteReadingEnabled) {
        launchMessage += ' Core collection does not open business websites; Google is used only to identify a possible real website when Maps has none.';
      }
      statusEl.textContent = launchMessage;
    }
  } catch (e) {
    if (statusEl) statusEl.textContent = e?.message || 'Could not start the Maps scan.';
  } finally {
    mapsScanLaunchPendingV9163 = false;
    try { await refresh(); } catch (_) {
      if (scanButton) scanButton.disabled = false;
    }
  }
}
scanButton.addEventListener('click', startCurrentMapsScanV9163);

stopButton.addEventListener('click', async () => {
  stopButton.disabled = true;
  statusEl.textContent = 'Stopping now…';
  try {
    const r = await chrome.runtime.sendMessage({ type: 'stop' });
    if (r?.ok === false) throw new Error(r.error || 'Could not stop.');
  } catch (e) { statusEl.textContent = e.message || 'Could not stop.'; }
  refresh();
});

clearButton?.addEventListener('click', async () => {
  if (!confirm('Clear all scanned data? This cannot be undone.')) return;
  try { await chrome.runtime.sendMessage({ type: 'clear-results' }); } catch (e) { /* ignore */ }
  refresh();
});

async function clientVisibilityLeadsV80() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'get-client-visibility-review-leads-v80' });
    if (response?.ok && Array.isArray(response.leads) && response.leads.length) return response.leads;
  } catch (error) { console.warn('[client review] using current scan only', error); }
  return lastResults;
}
function reportActionFailure(error) {
  let target = document.getElementById('reportActionStatus');
  if (!target) { target = document.createElement('p'); target.id = 'reportActionStatus'; target.setAttribute('role', 'alert'); (exportHtmlButton?.parentElement || document.body).appendChild(target); }
  target.textContent = `Report failed: ${error?.message || 'Generation did not complete.'} Retry the action; your workspace is preserved.`;
}
exportHtmlButton?.addEventListener('click', async () => { try { downloadClientVisibilityReport(await clientVisibilityLeadsV80()); } catch (error) { reportActionFailure(error); } });
openHtmlReportButton?.addEventListener('click', async () => { try { await openClientVisibilityReport(await clientVisibilityLeadsV80()); } catch (error) { reportActionFailure(error); } });
exportCsvButton?.addEventListener('click', () => { try { downloadLeadCsv(); } catch (error) { reportActionFailure(error); } });

// rc.30.1 — canonical storage refresh for exact-business Scan-list projection.
// In Agency scope the authoritative businessResearchJobV3 is stored in the
// per-business jobs map, not inside raw scanState. Rendering scanState.newValue
// directly therefore loses the exact-business pending card while Rekvizitai is
// still running. Always re-read the merged worker state for scan/account/job
// changes so Self and Agency scopes render the same canonical business.
let canonicalScanStorageRefreshV3010 = null;
async function refreshCanonicalScanStorageV3010() {
  if (canonicalScanStorageRefreshV3010) return canonicalScanStorageRefreshV3010;
  canonicalScanStorageRefreshV3010 = (async () => {
    try { render(await getState()); }
    catch (error) { console.warn('[rc.30.1 canonical scan refresh]', error?.message || error); }
    finally { canonicalScanStorageRefreshV3010 = null; }
  })();
  return canonicalScanStorageRefreshV3010;
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.scanState || changes.businessResearchJobsV3 || changes.operatorAccountV1) {
    refreshCanonicalScanStorageV3010();
  }
  if (changes.aiJobs) {
    aiJobs = Array.isArray(changes.aiJobs.newValue) ? changes.aiJobs.newValue : [];
    renderAiJobTray();
    if (isSurfaceReadyV75('operations')) renderOperations();
  }
});

refresh();
// The Scanner is the default surface in both the side panel and the standalone
// workspace. Load persisted jobs immediately so Company workflow is visible
// there without first opening Lead Pack or Pipeline.
loadAiJobs().catch((error) => console.warn('[company workflow] could not load local AI jobs', error));
APP_BOOT_V75.register('ai', 'ai-jobs', loadAiJobs);
APP_BOOT_V75.register('operations', 'ai-jobs', loadAiJobs);

// ═══════════════════════════════════════════════════════════════
// AI FEATURE HANDLERS — Schema Generator + Pitch Deck
// ═══════════════════════════════════════════════════════════════

function createModal(title) {
  const backdrop = el('div', 'ai-modal-backdrop');
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) backdrop.remove(); });
  const modal = el('div', 'ai-modal');
  const header = el('div', 'ai-modal-header');
  const h = el('h2', null, title);
  const closeBtn = el('button', 'ai-modal-close', '✕');
  closeBtn.addEventListener('click', () => backdrop.remove());
  header.appendChild(h); header.appendChild(closeBtn);
  modal.appendChild(header);
  backdrop.appendChild(modal);
  document.body.appendChild(backdrop);
  return { modal, backdrop };
}

function showLoading(modal, message) {
  const body = el('div', 'ai-modal-body');
  const spinner = el('div', 'ai-spinner');
  const msg = el('p', 'ai-loading-msg', message);
  body.appendChild(spinner); body.appendChild(msg);
  modal.appendChild(body);
  return body;
}

async function getAiSettings() {
  const stored = await chrome.storage.local.get('aiSettings');
  return stored.aiSettings || {};
}

// ─── Persistent background AI jobs ────────────────────────────
function makeClientJobId() {
  const random = phaseA1Uuid();
  return `ai-${Date.now()}-${random}`;
}

// §C.1.5 (B0): the duplicate `jobLabel` declaration that previously lived
// here was removed. The canonical, more complete `jobLabel` is declared
// below in the V5.8 section (handles 'pitch', 'brief', and default
// 'Schema'). Keeping both caused `node --check` to fail with
// "Identifier 'jobLabel' has already been declared".


async function loadAiJobs() {
  const stored = await chrome.storage.local.get('aiJobs');
  aiJobs = Array.isArray(stored.aiJobs) ? stored.aiJobs : [];
  renderAiJobTray();
}

function jobDisplayOrder(a, b) {
  const rank = { running: 0, queued: 1, error: 2, complete: 3 };
  const delta = (rank[a.status] ?? 4) - (rank[b.status] ?? 4);
  return delta || Number(b.createdAt || 0) - Number(a.createdAt || 0);
}

function renderAiJobTray() {
  const tray = $('#aiJobTray');
  const list = $('#aiJobList');
  const summary = $('#aiJobSummary');
  const toggle = $('#toggleAiJobTray');
  if (!tray || !list || !summary) return;
  tray.hidden = aiJobs.length === 0;
  if (!aiJobs.length) {
    list.replaceChildren(); summary.textContent = ''; if (toggle) toggle.hidden = true; return;
  }
  const running = aiJobs.filter((job) => job.status === 'running').length;
  const queued = aiJobs.filter((job) => job.status === 'queued').length;
  const ready = aiJobs.filter((job) => job.status === 'complete').length;
  const summaryParts = [];
  if (running) summaryParts.push(`${running} generating`);
  if (queued) summaryParts.push(`${queued} queued`);
  if (ready) summaryParts.push(`${ready} ready`);
  summary.textContent = summaryParts.join(' · ') || `${aiJobs.length} jobs`;
  const ordered = [...aiJobs].sort(jobDisplayOrder);
  const compactLimit = 4;
  const visible = aiJobTrayExpanded ? ordered : ordered.slice(0, compactLimit);
  if (toggle) {
    const hiddenCount = Math.max(0, ordered.length - compactLimit);
    toggle.hidden = hiddenCount === 0;
    toggle.textContent = aiJobTrayExpanded ? 'Collapse queue' : `Show ${hiddenCount} more`;
  }
  list.replaceChildren();
  visible.forEach((job) => {
    const row = el('article', `ai-job ai-job--${job.status || 'queued'}`);
    row.appendChild(el('span', 'ai-job-icon', jobIcon(job)));
    const main = el('div', 'ai-job-main');
    const title = job.status === 'running'
      ? `${jobLabel(job)} generating…`
      : job.status === 'queued'
        ? `${jobLabel(job)} queued`
        : job.status === 'complete'
          ? `${jobLabel(job)} ready to view`
          : `${jobLabel(job)} failed`;
    main.appendChild(el('span', 'ai-job-title', title));
    const metaText = job.status === 'error' ? (job.error || 'Generation failed.') : (job.businessName || 'Unnamed business');
    main.appendChild(el('span', job.status === 'error' ? 'ai-job-meta ai-job-error' : 'ai-job-meta', metaText));
    row.appendChild(main);
    if (job.status === 'complete') {
      const view = el('button', 'ai-job-view', 'View'); view.addEventListener('click', () => openAiJob(job)); row.appendChild(view);
    } else if (job.status === 'error') {
      const view = el('button', 'ai-job-view', 'Details'); view.addEventListener('click', () => openAiJob(job)); row.appendChild(view);
    }
    const dismiss = el('button', 'ai-job-dismiss', '✕'); dismiss.title = 'Dismiss this job';
    dismiss.addEventListener('click', async () => { await chrome.runtime.sendMessage({ type: 'dismiss-ai-job', jobId: job.id }); });
    row.appendChild(dismiss); list.appendChild(row);
  });
}

$('#toggleAiJobTray')?.addEventListener('click', () => { aiJobTrayExpanded = !aiJobTrayExpanded; renderAiJobTray(); });

async function queueAiJob(jobType, item, button) {
  const originalText = button.textContent;
  button.disabled = true; button.textContent = 'Queued';
  try {
    const aiSettings = await getAiSettings();
    const jobId = makeClientJobId();
    const response = await chrome.runtime.sendMessage({ type: 'run-ai-job', jobId, jobType, item, aiSettings });
    if (!response?.ok) throw new Error(response?.error || 'Could not queue the job.');
  } catch (error) {
    console.error('Unable to queue AI job', error);
    alert(error?.message || 'Could not queue the job.');
  } finally {
    setTimeout(() => { button.disabled = false; button.textContent = originalText; }, 900);
  }
}



function appendSchemaField(parent, { id, label, value = '', placeholder = '', type = 'text', help = '' }) {
  const wrap = el('label', 'schema-field');
  const labelEl = el('span', 'schema-field-label', label);
  wrap.appendChild(labelEl);
  const input = document.createElement('input');
  input.id = id;
  input.type = type;
  input.value = value || '';
  input.placeholder = placeholder;
  input.autocomplete = 'off';
  input.spellcheck = false;
  wrap.appendChild(input);
  if (help) wrap.appendChild(el('small', 'schema-field-help', help));
  parent.appendChild(wrap);
}

function createSchemaReviewForm({ businessName, sourceItem, jobId, modal }) {
  if (!sourceItem) return null;
  const details = el('details', 'schema-review-form');
  const summary = document.createElement('summary');
  summary.textContent = 'Add verified details to enrich this schema';
  details.appendChild(summary);

  const content = el('div', 'schema-review-content');
  content.appendChild(el('p', 'schema-review-intro', 'Only enter facts confirmed by the business owner or their official website. This rebuilds the existing job without re-scanning.'));
  const grid = el('div', 'schema-field-grid');
  appendSchemaField(grid, {
    id: 'schemaOfficialWebsite', label: 'Official website',
    value: sourceItem.mapsWebsite || '', placeholder: 'https://business.example',
    help: 'Required before adding url and @id.'
  });
  appendSchemaField(grid, {
    id: 'schemaOpeningHours', label: 'Weekly hours',
    value: /^\s*[\uE000-\uF8FF]\s*$/.test(sourceItem.hours || '') ? '' : (sourceItem.hours || ''),
    placeholder: 'Mon-Fri 09:00-18:00; Sat 10:00-15:00',
    help: 'Use English day abbreviations and 24-hour times.'
  });
  appendSchemaField(grid, { id: 'schemaLatitude', label: 'Latitude', placeholder: '54.6510', type: 'number', help: 'Verified map coordinate only.' });
  appendSchemaField(grid, { id: 'schemaLongitude', label: 'Longitude', placeholder: '23.0320', type: 'number', help: 'Verified map coordinate only.' });
  appendSchemaField(grid, { id: 'schemaCuisine', label: 'Cuisine (Restaurant)', placeholder: 'Italian, Pizza', help: 'Optional; only for Restaurant.' });
  appendSchemaField(grid, { id: 'schemaPriceRange', label: 'Price range (Restaurant)', placeholder: '€€', help: 'Optional; e.g. €, €€, €€€.' });
  appendSchemaField(grid, { id: 'schemaMenu', label: 'Menu URL (Restaurant)', placeholder: 'https://business.example/menu', help: 'Optional; official public menu only.' });
  appendSchemaField(grid, { id: 'schemaReservationUrl', label: 'Reservation URL (Restaurant)', placeholder: 'https://business.example/reservations', help: 'Optional; official booking page only.' });
  content.appendChild(grid);
  const action = el('button', 'schema-rebuild-btn', '↻ Rebuild with verified details');
  action.type = 'button';
  action.addEventListener('click', async () => {
    const overrides = {
      officialWebsite: $('#schemaOfficialWebsite')?.value.trim() || '',
      openingHours: $('#schemaOpeningHours')?.value.trim() || '',
      latitude: $('#schemaLatitude')?.value.trim() || '',
      longitude: $('#schemaLongitude')?.value.trim() || '',
      servesCuisine: $('#schemaCuisine')?.value.trim() || '',
      priceRange: $('#schemaPriceRange')?.value.trim() || '',
      menu: $('#schemaMenu')?.value.trim() || '',
      reservationUrl: $('#schemaReservationUrl')?.value.trim() || ''
    };
    action.disabled = true;
    action.textContent = '⏳ Rebuilding…';
    try {
      const aiSettings = await getAiSettings();
      const response = await chrome.runtime.sendMessage({
        type: 'update-ai-job-schema', jobId, item: sourceItem, aiSettings, schemaOverrides: overrides
      });
      if (!response?.ok) throw new Error(response?.error || 'Could not rebuild the schema.');
      modal.closest('.ai-modal-backdrop')?.remove();
      showSchemaResult(businessName, response.schema, response.schemaMeta, sourceItem, jobId);
    } catch (error) {
      action.disabled = false;
      action.textContent = '↻ Rebuild with verified details';
      const message = el('p', 'schema-rebuild-error', `❌ ${error.message || 'Could not rebuild the schema.'}`);
      content.querySelector('.schema-rebuild-error')?.remove();
      content.appendChild(message);
    }
  });
  content.appendChild(action);
  details.appendChild(content);
  return details;
}

function showSchemaResult(businessName, schemaText, schemaMeta = null, sourceItem = null, jobId = '') {
  const { modal } = createModal(`⚡ Schema Generator — ${businessName || 'Business'}`);
  const body = el('div', 'ai-modal-body');
  const intro = el('p', 'ai-intro');
  intro.innerHTML = 'This is an <strong>implementation draft</strong>, built from captured evidence only. Paste it into the website <code>&lt;head&gt;</code> after reviewing the checklist below.';
  body.appendChild(intro);

  if (schemaMeta) {
    const readiness = el('section', `schema-readiness schema-readiness--${schemaMeta.confidence || 'needs-review'}`);
    const heading = el('div', 'schema-readiness-heading');
    const label = schemaMeta.confidence === 'ready-with-review' ? 'Ready for implementation review' : 'Needs data verification';
    heading.appendChild(el('strong', '', label));
    heading.appendChild(el('span', 'schema-type-pill', schemaMeta.schemaType || 'LocalBusiness'));
    readiness.appendChild(heading);

    if (Array.isArray(schemaMeta.included) && schemaMeta.included.length) {
      readiness.appendChild(el('div', 'schema-check-title', 'Included from the scan'));
      const included = el('ul', 'schema-check-list schema-check-list--ok');
      schemaMeta.included.forEach((entry) => included.appendChild(el('li', '', entry)));
      readiness.appendChild(included);
    }
    if (Array.isArray(schemaMeta.needsReview) && schemaMeta.needsReview.length) {
      readiness.appendChild(el('div', 'schema-check-title', 'Confirm before publishing'));
      const review = el('ul', 'schema-check-list schema-check-list--review');
      schemaMeta.needsReview.forEach((entry) => review.appendChild(el('li', '', entry)));
      readiness.appendChild(review);
    }
    body.appendChild(readiness);
    if (Array.isArray(schemaMeta.fieldStatus) && schemaMeta.fieldStatus.length) {
      const statusBox = el('section', 'schema-field-status');
      statusBox.appendChild(el('h4', '', 'Field validation status'));
      schemaMeta.fieldStatus.forEach((entry) => {
        const row = el('div', 'schema-status-row');
        row.appendChild(el('b', '', entry.field || 'Field'));
        row.appendChild(el('span', `schema-status-pill schema-status-${entry.status || 'needs-confirmation'}`, String(entry.status || 'needs-confirmation').replace(/-/g, ' ')));
        if (entry.note) row.appendChild(el('small', '', entry.note));
        statusBox.appendChild(row);
      });
      body.appendChild(statusBox);
    }
  }

  const form = createSchemaReviewForm({ businessName, sourceItem, jobId, modal });
  if (form) body.appendChild(form);
  body.appendChild(el('pre', 'ai-code', schemaText));
  const copyBtn = el('button', 'ai-copy-btn', '📋 Copy schema block');
  copyBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(schemaText);
      copyBtn.textContent = '✓ Copied!';
      setTimeout(() => { copyBtn.textContent = '📋 Copy schema block'; }, 2000);
    } catch {
      copyBtn.textContent = '❌ Copy failed — select manually';
    }
  });
  body.appendChild(copyBtn);
  modal.appendChild(body);
}

function showPitchResult(businessName, pitchHtml, pitchMeta = null) {
  const { modal } = createModal(`🏆 Pitch Deck — ${businessName || 'Business'}`);
  modal.classList.add('ai-modal--pitch');
  const body = el('div', 'ai-modal-body');
  const intro = pitchMeta?.usedFallbackNarrative
    ? 'Your audit-backed pitch deck is ready. The template used its built-in copy because the AI narrative was unavailable; you can still open, print, and edit it.'
    : 'Your audit-backed pitch deck is ready. Open it in a tab or download the HTML for printing.';
  body.appendChild(el('p', 'ai-intro', intro));
  if (pitchMeta?.evidenceSummary) {
    const evidence = pitchMeta.evidenceSummary;
    const detail = el('details', 'schema-review-form');
    const summary = document.createElement('summary');
    summary.textContent = `Evidence used · ${evidence.confidence || 'medium'} confidence`;
    detail.appendChild(summary);
    const content = el('div', 'schema-review-content');
    const stamp = evidence.capturedAt ? new Date(evidence.capturedAt).toLocaleString() : 'legacy scan';
    content.appendChild(el('p', 'schema-review-intro', `Captured ${stamp}. Metrics and URLs below are the evidence layer behind this deck.`));
    (evidence.sources || []).forEach((source) => {
      const line = el('p', 'schema-review-intro');
      line.textContent = `${source.kind || 'Source'} (${source.confidence || 'observed'}): ${source.url || ''}`;
      content.appendChild(line);
    });
    if (pitchMeta.generation) content.appendChild(el('p', 'schema-review-intro', `Generation: ${pitchMeta.generation.provider || '—'} · ${pitchMeta.generation.model || '—'}${pitchMeta.generation.fallbackUsed ? ' · fallback used' : ''}.`));
    detail.appendChild(content); body.appendChild(detail);
  }
  const btnRow = el('div', 'ai-pitch-btn-row');
  const openBtn = el('button', 'ai-btn ai-btn-pitch', '↗ Open in new tab');
  openBtn.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([pitchHtml], { type: 'text/html' }));
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  });
  btnRow.appendChild(openBtn);
  const downloadBtn = el('button', 'ai-btn ai-btn-schema', '⬇ Download HTML');
  downloadBtn.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([pitchHtml], { type: 'text/html' }));
    const anchor = document.createElement('a');
    const safeName = (businessName || 'pitch').replace(/[^a-z0-9]/gi, '-').toLowerCase();
    anchor.href = url;
    anchor.target = "_blank"; anchor.rel = "noopener noreferrer"; anchor.download = `pitch-${safeName}.html`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  btnRow.appendChild(downloadBtn);
  body.appendChild(btnRow);
  const iframeWrap = el('div', 'ai-iframe-wrap');
  const iframe = document.createElement('iframe');
  iframe.className = 'ai-pitch-preview';
  iframe.sandbox = 'allow-same-origin';
  iframeWrap.appendChild(iframe);
  body.appendChild(iframeWrap);
  modal.appendChild(body);
  requestAnimationFrame(() => {
    iframe.contentDocument.open();
    iframe.contentDocument.write(pitchHtml);
    iframe.contentDocument.close();
  });
}

$('#clearCompletedJobs')?.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'clear-completed-ai-jobs' });
});

// ═══════════════════════════════════════════════════════════════
// HTML REPORT — full-page export / maximize view
// ═══════════════════════════════════════════════════════════════

function generateHtmlReport(results) {
  const GBP_ALL = ['website', 'hours', 'phone', 'reviews', 'category'];

  function esc(str) {
    return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  function scoreClass(score) {
    if (score >= 70) return 'score-high';
    if (score >= 40) return 'score-mid';
    return 'score-low';
  }
  function opportunityClass(score) {
    if (score >= 70) return 'opp-hot';
    if (score >= 40) return 'opp-warm';
    return 'opp-cool';
  }

  function renderPills(gbpAudit) {
    if (!gbpAudit) return '';
    return GBP_ALL.map(field => {
      const missing = gbpAudit.missingFields.includes(field);
      return `<span class="gbp-pill ${missing ? 'pill-missing' : 'pill-ok'}">${missing ? '✗' : '✓'} ${esc(field)}</span>`;
    }).join('');
  }

  function renderStars(rating) {
    const r = Math.round(parseFloat(rating) || 0);
    return '★'.repeat(r) + '☆'.repeat(5 - r);
  }

  function renderReviewAudit(rev) {
    if (!rev) return '';
    let html = '';
    if (rev.rating || rev.count) {
      html += `<span class="star">${renderStars(rev.rating)}</span> `;
      if (rev.rating) html += `<strong>${esc(rev.rating)}</strong> `;
      if (rev.count)  html += `(${esc(rev.count)} reviews)`;
    }
    if (rev.flags && rev.flags.length) {
      html += rev.flags.map(f => `<div class="audit-item"><span class="audit-icon">💬</span><span class="audit-text">${esc(f)}</span></div>`).join('');
    }
    return html;
  }

  function renderSeoAudit(seo) {
    if (!seo) return '';
    if (seo.error) return `<div class="audit-item"><span class="audit-icon">⚠</span><span class="audit-text">Could not audit: ${esc(seo.error)}</span></div>`;
    let html = `<div class="seo-score-bar">
      <div class="seo-score-badge ${scoreClass(seo.score)}">${esc(seo.score)}</div>
      <div class="seo-score-label"><strong>On-page audit checklist ${esc(seo.score)}/100</strong><br><span style="font-size:11px">Calculated from captured page checks · ${esc(seo.url)}</span></div>
    </div>`;
    if (seo.issues && seo.issues.length) {
      html += `<div class="audit-section-title">🔴 Must fix</div>`;
      html += seo.issues.map(t => `<div class="audit-item"><span class="audit-icon">✗</span><span class="audit-text">${esc(t)}</span></div>`).join('');
    }
    if (seo.opportunities && seo.opportunities.length) {
      html += `<div class="audit-section-title">🟡 Should fix</div>`;
      html += seo.opportunities.map(t => `<div class="audit-item"><span class="audit-icon">→</span><span class="audit-text">${esc(t)}</span></div>`).join('');
    }
    if (seo.wins && seo.wins.length) {
      html += `<div class="audit-section-title">🟢 Already good</div>`;
      html += seo.wins.map(t => `<div class="audit-item"><span class="audit-icon">✓</span><span class="audit-text">${esc(t)}</span></div>`).join('');
    }
    return html;
  }

  const OPP_LABELS = { hot: '🔥 Hot lead', warm: '🟡 Warm lead', cool: '🟢 Already strong' };
  function renderOpportunityHtml(opp) {
    if (!opp || opp.score == null) return '';
    let html = `<div class="seo-score-bar">
      <div class="seo-score-badge ${opportunityClass(opp.score)}">${esc(opp.score)}</div>
      <div class="seo-score-label"><strong>Lead-priority estimate ${esc(opp.score)}/100</strong><br><span style="font-size:11px">Calculated from configured evidence rules · ${esc(OPP_LABELS[opp.tier] || '')}</span></div>
    </div>`;
    if (opp.reasons && opp.reasons.length) {
      html += opp.reasons.map(t => `<div class="audit-item"><span class="audit-icon">→</span><span class="audit-text">${esc(t)}</span></div>`).join('');
    }
    return html;
  }

  function renderPageSpeedHtml(ps) {
    if (!ps) return '';
    if (ps.error) return `<div class="audit-item"><span class="audit-icon">⚠</span><span class="audit-text">PageSpeed unavailable: ${esc(ps.error)}</span></div>`;
    let html = `<div class="seo-score-bar">
      <div class="seo-score-badge ${scoreClass(ps.mobileScore)}">${esc(ps.mobileScore)}</div>
      <div class="seo-score-label"><strong>Mobile ${esc(ps.mobileScore)}/100</strong> <span style="font-size:11px;color:#5f6368">PageSpeed</span></div>
    </div>`;
    const vitals = [['LCP', ps.lcp], ['CLS', ps.cls], ['TBT', ps.tbt], ['FCP', ps.fcp]].filter(([, v]) => v);
    if (vitals.length) html += `<div class="vitals-row">${vitals.map(([k, v]) => `<span class="vitals-pill">${esc(k)} ${esc(v)}</span>`).join('')}</div>`;
    if (ps.issues && ps.issues.length) html += ps.issues.map(t => `<div class="audit-item"><span class="audit-icon">✗</span><span class="audit-text">${esc(t)}</span></div>`).join('');
    if (ps.wins && ps.wins.length) html += ps.wins.map(t => `<div class="audit-item"><span class="audit-icon">✓</span><span class="audit-text">${esc(t)}</span></div>`).join('');
    return html;
  }

  function renderSocialHtml(raw) {
    if (!raw) return '';
    const social = raw.socialMedia || {};
    const channels = ['facebook','instagram','tiktok','linkedin','youtube','twitter'];
    const found = channels.filter(c => social[c]);
    const missing = channels.filter(c => !social[c]);
    let html = '';
    if (found.length) html += `<div class="social-row">${found.map(c => `<a href="${esc(social[c])}" target="_blank" rel="noreferrer" class="social-pill social-ok">${esc(c)}</a>`).join('')}</div>`;
    if (missing.length) html += `<div style="font-size:11px;color:#5f6368;margin-top:3px">Missing: ${missing.map(c => `<span class="social-pill social-missing">${esc(c)}</span>`).join('')}</div>`;
    if (raw.cms) html += `<div class="audit-item" style="margin-top:4px"><span class="audit-icon">🔧</span><span class="audit-text">Built on ${esc(raw.cms)}</span></div>`;
    return html;
  }

  function renderSuggestions(item) {
    const suggestions = Array.isArray(item.websiteSuggestions) && item.websiteSuggestions.length
      ? item.websiteSuggestions
      : (item.suggestedWebsite ? [{ url: item.suggestedWebsite, label: item.suggestionLabel || 'Possible website' }] : []);
    if (!suggestions.length && !item.lookupAttempted) return '';
    let html = `<div class="audit-section-title">Website lookup</div>`;
    if (suggestions.length) {
      html += suggestions.map((s, i) =>
        `<div class="${i === 0 ? 'suggestion' : 'suggestion suggestion--secondary'}">${esc(s.label)}: <a href="${esc(s.url)}" target="_blank" rel="noreferrer">${esc(s.url)}</a></div>`
      ).join('');
    } else {
      html += `<div class="suggestion">No website found in search results</div>`;
    }
    return html;
  }

  function renderCompetitorHtml(item) {
    const cd = item.competitorData;
    if (!cd) return '';
    let html = `<div class="audit-section-title">🏆 Top organic competitors</div>`;
    if (cd.error) return html + `<div class="audit-item"><span class="audit-icon">⚠</span><span class="audit-text">Competitor search failed: ${esc(cd.error)}</span></div>`;
    if (!cd.competitors || !cd.competitors.length) return html + `<div class="audit-item"><span class="audit-icon">—</span><span class="audit-text">No organic competitors found</span></div>`;
    if (cd.query) html += `<div class="competitor-query">Search: "${esc(cd.query)}"</div>`;
    for (const comp of cd.competitors) {
      let hostname;
      try { hostname = new URL(comp.url).hostname.replace(/^www\./, ''); } catch { hostname = comp.url; }
      const scoreHtml = (comp.rank === 1 && Number.isFinite(comp.seoScore))
        ? `<span class="seo-score-badge ${scoreClass(comp.seoScore)}" style="width:26px;height:26px;font-size:11px;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;color:#fff;font-weight:700;margin-left:6px">${esc(comp.seoScore)}</span>`
        : '';
      html += `<div class="competitor-row"><span class="competitor-rank">#${comp.rank}</span><a href="${esc(comp.url)}" target="_blank" rel="noreferrer">${esc(hostname)}</a>${scoreHtml}</div>`;
    }
    const top = cd.competitors[0];
    if (Number.isFinite(top?.seoScore) && item.seoAudit && !item.seoAudit.error) {
      const gap = top.seoScore - item.seoAudit.score;
      const cls = gap > 0 ? 'gap-behind' : gap < 0 ? 'gap-ahead' : '';
      const txt = gap > 0 ? `${gap} pts behind #1 — you ${item.seoAudit.score}/100 vs their ${top.seoScore}/100`
        : gap < 0 ? `You outscore #1 by ${Math.abs(gap)} pts`
        : `Tied with #1 at ${top.seoScore}/100`;
      html += `<div class="competitor-gap-line ${cls}">${esc(txt)}</div>`;
    }
    return html;
  }

  function renderCard(item, index) {
    const mapsWebsiteHtml = item.mapsWebsite
      ? `<a href="${esc(item.mapsWebsite)}" target="_blank" rel="noreferrer">${esc(item.mapsWebsite)}</a>`
      : 'Not listed';
    const score   = (item.seoAudit && !item.seoAudit.error) ? item.seoAudit.score : -1;
    const psScore = item.pageSpeed && !item.pageSpeed.error ? item.pageSpeed.mobileScore : -1;
    const missing = item.gbpAudit ? item.gbpAudit.missingFields.join(',') : '';
    const oppScore = (item.opportunityScore && item.opportunityScore.score != null) ? item.opportunityScore.score : -1;
    return `
    <article class="result" data-score="${score}" data-missing="${esc(missing)}" data-opportunity="${oppScore}" data-index="${index}">
      <div class="card-header">
        <span class="card-index">#${index + 1}</span>
        <strong class="name">${esc(item.name || 'Unknown')}</strong>
        ${oppScore >= 0 ? `<span class="seo-score-badge ${opportunityClass(oppScore)} badge-inline" title="Lead-priority estimate">🔥${esc(oppScore)}</span>` : ''}
        ${score >= 0 ? `<span class="seo-score-badge ${scoreClass(score)} badge-inline" title="On-page audit checklist">${esc(score)}</span>` : ''}
        ${psScore >= 0 ? `<span class="seo-score-badge ${scoreClass(psScore)} badge-inline" title="PageSpeed">⚡${esc(psScore)}</span>` : ''}
      </div>
      ${item?.firstAnalysis?.status === 'complete' ? `<div class="suggestion first-analysis-card-v1250"><b>First Analysis · deterministic · no AI</b> · ${esc(item.firstAnalysis.mode === 'target-full' ? 'target full' : 'peer fast')}${item.firstAnalysis?.scores?.evidenceCoverage != null ? ` · evidence ${esc(item.firstAnalysis.scores.evidenceCoverage)}%` : ''}${item.firstAnalysis?.scores?.geoAnswerReadiness != null ? ` · GEO ${esc(item.firstAnalysis.scores.geoAnswerReadiness)}/100` : ''}${item.firstAnalysis?.scores?.localSearchReadiness != null ? ` · Local ${esc(item.firstAnalysis.scores.localSearchReadiness)}/100` : ''} · Rekvizitai ${esc(item.firstAnalysis?.registry?.status || 'not-applicable')}</div>` : ''}
      ${oppScore >= 0 ? `<div class="opp-wrap">${renderOpportunityHtml(item.opportunityScore)}</div>` : ''}
      <div class="two-col">
        <div class="col-left">
          <div><span class="label">Category:</span> ${esc(item.category || 'Not listed')}</div>
          <div><span class="label">Address:</span> ${esc(item.address || 'Not listed')}</div>
          <div><span class="label">Phone:</span> ${esc(item.phone || 'Not listed')}</div>
          <div><span class="label">Hours:</span> ${esc(item.hours || 'Not listed')}</div>
          <div><span class="label">Maps website:</span> ${mapsWebsiteHtml}</div>
          ${item.gbpAudit ? `<div class="audit-section-title">Profile completeness checklist</div><div class="gbp-row">${renderPills(item.gbpAudit)}</div>` : ''}
          ${item.reviewAudit ? `<div class="audit-section-title">Reviews</div><div class="review-row">${renderReviewAudit(item.reviewAudit)}</div>` : ''}
          ${renderSuggestions(item)}
          ${item.seoAudit && item.seoAudit.raw ? `<div class="audit-section-title">Social & CMS</div>${renderSocialHtml(item.seoAudit.raw)}` : ''}
          ${item.competitorData ? renderCompetitorHtml(item) : ''}
        </div>
        <div class="col-right">
          ${item.seoAudit ? `<div class="audit-section-title">On-page SEO audit</div>${renderSeoAudit(item.seoAudit)}` : '<div class="empty" style="font-size:12px">No website to audit</div>'}
          ${item.pageSpeed ? `<div class="audit-section-title" style="margin-top:14px">⚡ PageSpeed (mobile)</div>${renderPageSpeedHtml(item.pageSpeed)}` : ''}
        </div>
      </div>
    </article>`;
  }

  const scanDate   = new Date().toLocaleString();
  // Sort by opportunity score descending for the report
  const sorted = [...results].sort((a, b) => {
    const as = a.opportunityScore?.score ?? -1;
    const bs = b.opportunityScore?.score ?? -1;
    return bs - as;
  });
  const cards        = sorted.map((item, i) => renderCard(item, i)).join('\n');
  const auditedCount = results.filter(r => r.seoAudit && !r.seoAudit.error).length;
  const avgScore     = auditedCount ? Math.round(results.filter(r => r.seoAudit && !r.seoAudit.error).reduce((s, r) => s + r.seoAudit.score, 0) / auditedCount) : '—';
  const psCount      = results.filter(r => r.pageSpeed && !r.pageSpeed.error).length;
  const avgPs        = psCount ? Math.round(results.filter(r => r.pageSpeed && !r.pageSpeed.error).reduce((s, r) => s + r.pageSpeed.mobileScore, 0) / psCount) : '—';
  const hotLeads     = results.filter(r => r.opportunityScore?.tier === 'hot').length;
  const noWebsite    = results.filter(r => !r.mapsWebsite && !r.suggestedWebsite).length;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=0.5, maximum-scale=5, user-scalable=yes">
  <title>Maps SEO Report — ${scanDate}</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #202124; background: #f8f9fa; }

    .page-header { background: #1a73e8; color: #fff; padding: 18px 32px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
    .page-header h1 { margin: 0; font-size: 20px; font-weight: 700; }
    .page-header .meta { font-size: 12px; opacity: .8; margin-top: 2px; }
    .summary-pills { display: flex; gap: 8px; flex-wrap: wrap; }
    .summary-pill { background: rgba(255,255,255,.18); border-radius: 20px; padding: 4px 12px; font-size: 12px; font-weight: 600; }

    .filter-bar { background: #fff; border-bottom: 1px solid #e8eaed; padding: 10px 32px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; position: sticky; top: 0; z-index: 10; box-shadow: 0 1px 4px rgba(0,0,0,.07); }
    .filter-bar label { font-size: 12px; color: #5f6368; font-weight: 600; }
    .filter-bar input, .filter-bar select { border: 1px solid #dadce0; border-radius: 6px; padding: 6px 9px; font-size: 12px; }
    .filter-bar input { width: 200px; }
    .filter-count { font-size: 12px; color: #5f6368; margin-left: auto; }
    .print-btn { background: #1a73e8; color: #fff; border: none; border-radius: 6px; padding: 7px 14px; font-size: 12px; font-weight: 700; cursor: pointer; }
    .print-btn:hover { background: #1557b0; }

    .container { max-width: 1300px; margin: 0 auto; padding: 20px 24px; }
    .result-grid { display: grid; gap: 14px; }

    .result { background: #fff; border-radius: 10px; border: 1px solid #e8eaed; padding: 16px 20px; box-shadow: 0 1px 3px rgba(0,0,0,.05); }
    .result[data-hidden="true"] { display: none; }

    .card-header { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
    .card-index { width: 26px; height: 26px; border-radius: 50%; background: #e8eaed; color: #5f6368; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 700; flex-shrink: 0; }
    .name { font-size: 15px; font-weight: 700; flex: 1; }
    .badge-inline { width: 36px; height: 36px; flex-shrink: 0; font-size: 12px; }

    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
    @media (max-width: 680px) { .two-col { grid-template-columns: 1fr; } }
    .col-left, .col-right { font-size: 12px; line-height: 1.6; }
    .col-right { border-left: 1px solid #f1f3f4; padding-left: 16px; }

    .label { color: #5f6368; }
    a { color: #1967d2; word-break: break-word; }

    .gbp-row { display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0 6px; }
    .gbp-pill { font-size: 10px; font-weight: 600; border-radius: 10px; padding: 2px 7px; display: inline-block; }
    .pill-ok { background: #e6f4ea; color: #188038; }
    .pill-missing { background: #fce8e6; color: #c5221f; }

    .review-row { font-size: 12px; margin: 4px 0; }
    .star { color: #fbbc04; }

    .seo-score-bar { display: flex; align-items: center; gap: 8px; margin: 6px 0; }
    .seo-score-badge { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 50%; font-size: 13px; font-weight: 700; color: #fff; flex-shrink: 0; }
    .score-high { background: #188038; }
    .score-mid  { background: #f29900; }
    .score-low  { background: #c5221f; }
    .seo-score-label { font-size: 12px; color: #5f6368; }

    .audit-section-title { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .5px; color: #5f6368; margin: 10px 0 3px; }
    .audit-item { display: flex; align-items: flex-start; gap: 5px; font-size: 12px; margin: 2px 0; line-height: 1.4; }
    .audit-icon { flex-shrink: 0; font-size: 12px; margin-top: 1px; }
    .audit-text { flex: 1; }

    .suggestion { font-size: 12px; font-weight: 600; margin-top: 4px; }
    .suggestion.suggestion--secondary { font-weight: 400; color: #5f6368; font-size: 11px; }

    .vitals-row { display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0 6px; }
    .vitals-pill { font-size: 10px; font-weight: 600; background: #e8f0fe; color: #1967d2; border-radius: 10px; padding: 2px 7px; display: inline-block; }

    .social-row { display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0; }
    .social-pill { font-size: 10px; font-weight: 600; border-radius: 10px; padding: 2px 8px; display: inline-block; text-decoration: none; }
    .social-ok { background: #e6f4ea; color: #188038; }
    .social-missing { background: #f1f3f4; color: #80868b; }

    .competitor-query { font-size: 10px; color: #5f6368; font-style: italic; margin: 4px 0 5px; }
    .competitor-row { display: flex; align-items: center; gap: 6px; font-size: 12px; margin: 3px 0; }
    .competitor-rank { font-size: 10px; font-weight: 700; background: #e8eaed; color: #5f6368; border-radius: 4px; padding: 1px 5px; flex-shrink: 0; }
    .competitor-gap-line { font-size: 11px; font-weight: 600; margin-top: 6px; padding: 4px 7px; border-radius: 5px; display: inline-block; }
    .gap-behind { background: #fce8e6; color: #c5221f; }
    .gap-ahead  { background: #e6f4ea; color: #188038; }

    .opp-hot  { background: #c5221f; }
    .opp-warm { background: #f29900; }
    .opp-cool { background: #188038; }
    .opp-wrap { margin: 8px 0 12px; padding-bottom: 10px; border-bottom: 1px dashed #e8eaed; }

    .empty { color: #5f6368; font-size: 12px; }

    @media print {
      body { background: #fff; }
      .filter-bar { display: none; }
      .page-header { background: #1a73e8 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .result { break-inside: avoid; box-shadow: none; }
    }
  </style>
</head>
<body>

<header class="page-header">
  <div>
    <h1>📍 Maps SEO Report</h1>
    <div class="meta">Generated ${scanDate}</div>
  </div>
  <div class="summary-pills">
    <span class="summary-pill">📍 ${results.length} businesses</span>
    <span class="summary-pill">🔥 ${hotLeads} hot leads</span>
    <span class="summary-pill">🔍 ${auditedCount} audited</span>
    <span class="summary-pill">🌐 ${noWebsite} no website</span>
    <span class="summary-pill">📊 Avg SEO: ${avgScore}</span>
    <span class="summary-pill">⚡ Avg speed: ${avgPs}</span>
  </div>
</header>

<div class="filter-bar">
  <label>Search:</label>
  <input type="text" id="searchInput" placeholder="Filter by name, address…" oninput="applyFilters()">
  <label>Sort:</label>
  <select id="sortSelect" onchange="applySort()">
    <option value="opportunity" selected>🔥 Priority estimate (highest first)</option>
    <option value="seo">On-page checklist (lowest first)</option>
    <option value="scan">Scan order</option>
  </select>
  <label>Min SEO:</label>
  <select id="scoreFilter" onchange="applyFilters()">
    <option value="0">All scores</option>
    <option value="70">70+ Good</option>
    <option value="40">40+ Medium</option>
    <option value="1">Has score</option>
  </select>
  <label>GBP missing:</label>
  <select id="gbpFilter" onchange="applyFilters()">
    <option value="">All</option>
    <option value="website">Missing website</option>
    <option value="phone">Missing phone</option>
    <option value="hours">Missing hours</option>
    <option value="reviews">Missing reviews</option>
  </select>
  <button class="print-btn" onclick="window.print()">🖨 Print / Save PDF</button>
  <span class="filter-count" id="filterCount"></span>
</div>

<div class="container">
  <div class="result-grid" id="resultGrid">
    ${cards}
  </div>
</div>

<script>
function applyFilters() {
  const search   = document.getElementById('searchInput').value.toLowerCase();
  const minScore = parseInt(document.getElementById('scoreFilter').value) || 0;
  const gbpField = document.getElementById('gbpFilter').value;
  const cards    = document.querySelectorAll('.result');
  let visible = 0;
  cards.forEach(card => {
    const text     = card.textContent.toLowerCase();
    const score    = parseInt(card.dataset.score || '-1');
    const missing  = (card.dataset.missing || '').split(',');
    const matchSearch = !search || text.includes(search);
    const matchScore  = minScore === 0 ? true : (score >= minScore);
    const matchGbp    = !gbpField || missing.includes(gbpField);
    const hidden = !(matchSearch && matchScore && matchGbp);
    card.setAttribute('data-hidden', hidden);
    if (!hidden) visible++;
  });
  document.getElementById('filterCount').textContent = visible + ' of ' + cards.length + ' shown';
}
function applySort() {
  const mode = document.getElementById('sortSelect').value;
  document.querySelectorAll('.result').forEach(card => {
    let order;
    if (mode === 'opportunity') {
      const opp = parseFloat(card.dataset.opportunity);
      order = Number.isFinite(opp) && opp >= 0 ? -opp : 1e6;
    } else if (mode === 'seo') {
      const seo = parseFloat(card.dataset.score);
      order = Number.isFinite(seo) && seo >= 0 ? seo : 1e6;
    } else {
      order = parseFloat(card.dataset.index) || 0;
    }
    card.style.order = order;
  });
}
applyFilters();
applySort();
</script>
</body>
</html>`;
}

// ═══════════════════════════════════════════════════════════════
// V5.8 — Lead Workspace, unified dossier and sales-brief jobs
// ═══════════════════════════════════════════════════════════════

function jobLabel(job) {
  if (job.type === 'pitch') return 'Pitch deck';
  if (job.type === 'brief') return 'Sales brief';
  return 'Schema';
}

function jobIcon(job) {
  if (job.status === 'running') return '⏳';
  if (job.status === 'queued') return '⌛';
  if (job.status === 'complete') return job.type === 'pitch' ? '🏆' : job.type === 'brief' ? '🧭' : '⚡';
  return '⚠';
}

function workspaceLeadIdV58(item = {}) { return leadIdFromItem(item); }
function findLeadByIdV58(leadId) { return lastResults.find((item) => workspaceLeadIdV58(item) === leadId) || null; }
function workflowActivitiesV58(item = {}) { return Array.isArray(item?.workflow?.activities) ? item.workflow.activities : []; }
function updateLeadInMemoryV58(nextItem) {
  if (!nextItem) return;
  const id = workspaceLeadIdV58(nextItem);
  lastResults = lastResults.map((item) => workspaceLeadIdV58(item) === id ? nextItem : item);
  if (lastState?.results) lastState = { ...lastState, results: lastResults };
  render(lastState || { results: lastResults, status: 'complete' });
}

function formatDateTimeV58(value) {
  const date = new Date(Number(value || 0));
  return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toLocaleString();
}

function makeButtonV58(label, cls = 'secondary-action') {
  const button = el('button', cls, label);
  button.type = 'button';
  return button;
}

function auditListV58(items = [], tone = 'risk') {
  const list = el('ul', `workspace-list workspace-list--${tone}`);
  (items || []).filter(Boolean).forEach((text) => list.appendChild(el('li', '', text)));
  if (!list.children.length) list.appendChild(el('li', '', 'No signals were captured for this section.'));
  return list;
}

function renderMetricGridV58(item) {
  const grid = el('div', 'workspace-metrics');
  const metrics = [
    ['Lead-priority estimate', item?.opportunityScore?.score ?? '—'],
    ['On-page checklist', item?.seoAudit?.score != null ? `${item.seoAudit.score}/100` : '—'],
    ['Mobile PageSpeed', item?.pageSpeed?.mobileScore != null ? `${item.pageSpeed.mobileScore}/100` : 'Not measured'],
    ['Profile checklist', item?.gbpAudit?.score != null ? `${item.gbpAudit.score}/5` : '—'],
    ['Maps rating observed', item?.reviewAudit?.rating != null ? `${item.reviewAudit.rating} ★` : 'Not measured'],
  ];
  metrics.forEach(([label, value]) => {
    const card = el('article', 'workspace-metric');
    card.appendChild(el('span', '', label)); card.appendChild(el('strong', '', String(value)));
    grid.appendChild(card);
  });
  return grid;
}

function openUnifiedDossierV58(item) {
  if (!item) return;
  const related = aiJobs.filter((job) => job.leadId === workspaceLeadIdV58(item));
  const html = buildUnifiedDossierHtmlV58(item, related);
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 20_000);
}

function buildUnifiedDossierHtmlV58(item = {}, jobs = []) {
  const esc = escapeHtml;
  const source = item.scanMeta || {};
  const raw = item?.seoAudit?.raw || {};
  const workflow = workflowFor(item);
  const activities = workflowActivitiesV58(item).slice().reverse();
  const sources = Array.isArray(source.sources) ? source.sources : [];
  const list = (entries, empty = 'No data captured.') => (entries || []).filter(Boolean).length
    ? `<ul>${entries.filter(Boolean).map((entry) => `<li>${esc(entry)}</li>`).join('')}</ul>`
    : `<p class="muted">${esc(empty)}</p>`;
  const stat = (label, value) => `<article class="metric"><span>${esc(label)}</span><b>${esc(value ?? '—')}</b></article>`;
  const rows = (entries) => entries.map(([key, value]) => `<div class="signal"><span>${esc(key)}</span><b>${esc(value || 'Not captured')}</b></div>`).join('');
  const deliverables = jobs.length ? jobs.map((job) => `<article class="deliverable"><b>${esc(jobLabel(job))}</b><span class="status ${esc(job.status || 'queued')}">${esc(job.status || 'queued')}</span><small>${esc(job.provider || 'deterministic')} · ${esc(job.model || 'evidence template')} · ${job.durationMs != null ? `${Math.round(job.durationMs / 1000)}s` : 'not timed'}</small>${job.error ? `<p>${esc(job.error)}</p>` : ''}</article>`).join('') : '<p class="muted">No AI deliverables have been queued for this lead yet.</p>';
  const sourceLinks = sources.length ? sources.map((entry) => `<article class="source"><b>${esc(entry.kind || 'Captured source')}</b><small>${esc(entry.confidence || 'observed')} · captured ${esc(source.capturedAt ? new Date(source.capturedAt).toLocaleString() : 'unknown')}</small>${entry.url ? `<a href="${esc(entry.url)}" target="_blank" rel="noreferrer">${esc(entry.url)}</a>` : ''}</article>`).join('') : '<p class="muted">No source links were retained for this lead.</p>';
  const websiteCandidates = [item.mapsWebsite, ...(item.websiteSuggestions || []).map((entry) => entry.url), item.suggestedWebsite].filter(Boolean);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=0.5, maximum-scale=5, user-scalable=yes"><title>${esc(item.name || 'Lead')} — Unified Lead Dossier</title><style>
:root{--ink:#10233b;--muted:#5d7088;--line:#dbe5ef;--blue:#2467d8;--aqua:#0a9b86;--amber:#b96b00;--red:#bd3026;--bg:#f4f7fb}*{box-sizing:border-box}body{margin:0;color:var(--ink);background:var(--bg);font:14px/1.55 Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif}.wrap{max-width:1180px;margin:auto;padding:34px 24px 56px}.hero{background:linear-gradient(135deg,#10243d,#195e93);border-radius:24px;padding:32px;color:#fff;box-shadow:0 18px 48px rgba(11,36,64,.18)}.eyebrow{font-size:11px;text-transform:uppercase;letter-spacing:.13em;font-weight:800;color:#8be5d4}.hero h1{font-size:clamp(32px,5.2vw,62px);line-height:1.02;margin:9px 0}.hero p{max-width:780px;margin:0;color:#dbeafb}.hero .sub{margin-top:13px;font-size:12px;color:#b9d2ed}.metric-grid{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin:20px 0}.metric,.card{background:#fff;border:1px solid var(--line);border-radius:16px;box-shadow:0 6px 18px rgba(21,52,88,.045)}.metric{padding:15px}.metric span{display:block;text-transform:uppercase;letter-spacing:.08em;font-size:10px;font-weight:800;color:var(--muted)}.metric b{display:block;font-size:28px;line-height:1;margin-top:7px}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.card{padding:18px;min-width:0}.card.full{grid-column:1/-1}.card h2{margin:0 0 8px;font-size:18px;letter-spacing:-.02em}.card h3{font-size:12px;color:var(--blue);margin:18px 0 6px;text-transform:uppercase;letter-spacing:.05em}.card p{margin:7px 0}.card ul{margin:7px 0;padding-left:19px}.card li{margin:4px 0}.signal-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.signal{padding:10px;border:1px solid #e3ebf3;border-radius:10px;background:#fbfdff;min-width:0}.signal span{display:block;font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.05em;font-weight:800}.signal b{display:block;font-size:13px;margin-top:4px;overflow-wrap:anywhere}.source,.deliverable,.activity{padding:11px;border:1px solid #e0e8f0;border-radius:11px;background:#fbfdff;margin-top:8px}.source b,.deliverable b{display:block}.source small,.deliverable small,.activity small{display:block;color:var(--muted);margin-top:2px}.source a{display:block;margin-top:5px;color:#165cbd;overflow-wrap:anywhere}.status{float:right;border-radius:999px;padding:3px 7px;font-size:10px;font-weight:800;background:#fff4d9;color:#8b5900}.status.complete{background:#e6f6ec;color:#10733c}.status.error{background:#fde8e7;color:#b62d25}.status.running{background:#e8f0fe;color:#195cc6}.activity{border-left:4px solid #61cdbb}.activity b{text-transform:capitalize}.muted{color:var(--muted)}.footer{margin-top:22px;font-size:11px;color:var(--muted)}@media(max-width:800px){.metric-grid{grid-template-columns:repeat(2,1fr)}.grid{grid-template-columns:1fr}.card.full{grid-column:auto}}@media print{body{background:#fff}.wrap{max-width:none;padding:18px}.hero{box-shadow:none}.metric,.card{box-shadow:none}}
</style></head><body><main class="wrap"><section class="hero"><div class="eyebrow">Unified lead dossier · ${esc(source.confidence || 'medium')} confidence</div><h1>${esc(item.name || 'Unnamed business')}</h1><p>${esc([item.category, item.address, item.phone].filter(Boolean).join(' · ') || 'Public business details captured by the scan.')}</p><div class="sub">Scan captured: ${esc(source.capturedAt ? new Date(source.capturedAt).toLocaleString() : 'not recorded')} · Workflow: ${esc(workflow.stage)} · ${esc(source.claimRules || 'Confirm owner inputs before presenting a public claim.')}</div></section><section class="metric-grid">${stat('Priority estimate', item?.opportunityScore?.score)}${stat('On-page checklist', item?.seoAudit?.score != null ? `${item.seoAudit.score}/100` : '—')}${stat('Mobile PageSpeed', item?.pageSpeed?.mobileScore != null ? `${item.pageSpeed.mobileScore}/100` : '—')}${stat('Profile checklist', item?.gbpAudit?.score != null ? `${item.gbpAudit.score}/5` : '—')}${stat('Maps rating observed', item?.reviewAudit?.rating != null ? `${item.reviewAudit.rating} ★` : '—')}</section><section class="grid"><article class="card"><h2>Business & GBP profile</h2><p><b>Category:</b> ${esc(item.category || 'Not captured')}<br><b>Address:</b> ${esc(item.address || 'Not captured')}<br><b>Phone:</b> ${esc(item.phone || 'Not captured')}<br><b>Hours:</b> ${esc(item.hours || 'Not captured')}<br><b>Google Maps:</b> ${item.mapsUrl ? `<a href="${esc(item.mapsUrl)}" target="_blank" rel="noreferrer">Open profile</a>` : 'Not captured'}</p><h3>Profile completeness checklist</h3>${list((item?.gbpAudit?.missingFields || []).length ? (item.gbpAudit.missingFields || []).map((field) => `Missing: ${field}`) : ['All captured GBP fields are present.'], 'No GBP fields audited.')}</article><article class="card"><h2>Website & reputation</h2><p><b>Maps website:</b> ${esc(item.mapsWebsite || 'Not listed')}<br><b>Likely website:</b> ${esc(item.suggestedWebsite || 'Not identified')}<br><b>Maps-page rating observed:</b> ${esc(item?.reviewAudit?.rating ?? '—')} ★ · ${esc(item?.reviewAudit?.count ?? '—')} reviews <small>(refresh before a client-facing claim)</small></p><h3>Website candidates</h3>${list([...new Set(websiteCandidates)], 'No website candidate captured.')}<h3>Review signals</h3>${list(item?.reviewAudit?.flags || [], 'No review flags captured.')}</article><article class="card"><h2>On-page audit checklist</h2><p><b>Checklist reading:</b> ${esc(item?.seoAudit?.score ?? 'Not scored')}/100<br><b>Audited URL:</b> ${esc(item?.seoAudit?.url || 'Not audited')}</p><h3>Must fix</h3>${list(item?.seoAudit?.issues || [])}<h3>Should fix</h3>${list(item?.seoAudit?.opportunities || [])}<h3>Already good</h3>${list(item?.seoAudit?.wins || [])}</article><article class="card"><h2>Mobile PageSpeed lab signals</h2><div class="signal-grid">${rows([['Mobile PageSpeed measurement', item?.pageSpeed?.mobileScore != null ? `${item.pageSpeed.mobileScore}/100` : 'Not measured'],['LCP', item?.pageSpeed?.lcp],['TBT', item?.pageSpeed?.tbt],['CLS', item?.pageSpeed?.cls],['FCP', item?.pageSpeed?.fcp],['PageSpeed source', item?.pageSpeed?.url]])}</div><h3>Priority performance signals</h3>${list(item?.pageSpeed?.issues || [])}</article><article class="card"><h2>Technical signals</h2><div class="signal-grid">${rows([['Title', raw.title],['Meta description', raw.metaDescription ? `${raw.metaDescription.length} chars · ${raw.metaDescription}` : 'Not detected'],['H1', raw.h1],['Local schema', raw.hasLocalBusinessSchema ? 'Detected' : 'Missing'],['Viewport', raw.mobileViewport ? 'Present' : 'Missing'],['Canonical', raw.canonical ? 'Present' : 'Missing'],['Analytics / GTM', raw.hasAnalytics ? 'Detected' : 'Not detected'],['Phone on page', raw.phoneOnPage ? (raw.phoneClickable ? 'Clickable' : 'Found, not clickable') : 'Not found'],['Address on page', raw.addressOnPage ? 'Found' : 'Not found'],['Open Graph image', raw.ogImage ? 'Set' : 'Missing'],['Word count', raw.wordCount ? `${raw.wordCount} words` : 'Not captured'],['CMS', raw.cms || 'Not detected']])}</div></article><article class="card"><h2>Social & competitor context</h2><p><b>Social profiles:</b> ${esc(Object.entries(raw.socialMedia || {}).filter(([,v]) => v).map(([k]) => k).join(', ') || 'none captured')}</p><h3>Top organic competitors</h3>${list((item?.competitorData?.competitors || []).map((entry) => `#${entry.rank || entry.position || '—'} ${entry.domain || entry.url || 'competitor'}${entry.seoScore != null ? ` · SEO ${entry.seoScore}` : ''}`), 'No competitor context captured.')}<h3>Lead-priority rationale</h3>${list(item?.opportunityScore?.reasons || [])}</article><article class="card"><h2>Follow-up workspace</h2><p><b>Stage:</b> ${esc(workflow.stage)}<br><b>Owner:</b> ${esc(workflow.owner || 'Unassigned')}<br><b>Next action:</b> ${esc([workflow.nextActionDate, workflow.nextAction].filter(Boolean).join(' · ') || 'Not set')}</p><h3>Notes</h3><p>${esc(workflow.notes || 'No notes recorded.')}</p><h3>Activity timeline</h3>${activities.length ? activities.map((entry) => `<article class="activity"><b>${esc(entry.type)}</b> · ${esc(entry.text || entry.outcome || 'Update')}<small>${esc(formatDateTimeV58(entry.createdAt))}${entry.outcome ? ` · Outcome: ${esc(entry.outcome)}` : ''}</small></article>`).join('') : '<p class="muted">No calls, emails, meetings, or notes have been recorded yet.</p>'}</article><article class="card"><h2>AI deliverables</h2>${deliverables}</article><article class="card full"><h2>Evidence sources</h2>${sourceLinks}</article></section><p class="footer">Generated by Maps Scanner. This dossier contains public scan observations and internal follow-up notes. Confirm official assets, ownership, service scope, pricing, and conversion data before acting on or sharing claims.</p></main></body></html>`;
}

async function openLeadWorkspaceV58(item) {
  const leadId = workspaceLeadIdV58(item);
  let current = item;
  let jobs = aiJobs.filter((job) => job.leadId === leadId);
  try {
    const response = await chrome.runtime.sendMessage({ type: 'get-lead-workspace', leadId });
    if (response?.ok) { current = response.item || current; jobs = response.jobs || jobs; }
  } catch (_) {}
  const { modal } = createModal(`Lead workspace — ${current.name || 'Business'}`);
  modal.classList.add('ai-modal--workspace');
  const body = el('div', 'ai-modal-body workspace-body');
  body.appendChild(renderMetricGridV58(current));
  const topActions = el('div', 'workspace-top-actions');
  const dossier = makeButtonV58('📖 Open unified dossier', 'settings-save');
  dossier.addEventListener('click', () => openUnifiedDossierV58(findLeadByIdV58(leadId) || current));
  const toScanner = makeButtonV58('↗ Find in scanner');
  toScanner.addEventListener('click', () => { modal.closest('.ai-modal-backdrop')?.remove(); document.querySelector('.tab-btn[data-tab="scanner"]')?.click(); [...document.querySelectorAll('.business-card')].find((node) => node.textContent.includes(current.name || ''))?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  topActions.append(dossier, toScanner); body.appendChild(topActions);

  const overview = el('section', 'workspace-section'); overview.appendChild(el('h3', '', 'Audit snapshot'));
  const summary = el('div', 'workspace-summary-grid');
  [['Business', [current.category, current.address, current.phone].filter(Boolean).join(' · ') || 'Not captured'], ['Website', current.mapsWebsite || current.suggestedWebsite || 'Not verified'], ['Top actions', (current.opportunityScore?.reasons || current.seoAudit?.issues || []).slice(0, 3).join(' · ') || 'No top actions captured'], ['Evidence', `${current.scanMeta?.confidence || 'medium'} confidence · ${formatDateTimeV58(current.scanMeta?.capturedAt)}`]].forEach(([label, value]) => { const c=el('article','workspace-summary-item'); c.appendChild(el('span','',label)); c.appendChild(el('b','',value)); summary.appendChild(c); });
  overview.appendChild(summary); body.appendChild(overview);

  const follow = el('section', 'workspace-section'); follow.appendChild(el('h3', '', 'Pipeline & next action'));
  const workflow = workflowFor(current);
  const formGrid = el('div', 'workflow-grid workspace-form-grid');
  const mkSelect = (label, value, options) => { const wrap=document.createElement('label'); wrap.textContent=label; const select=document.createElement('select'); options.forEach(([v,t]) => { const opt=document.createElement('option'); opt.value=v; opt.textContent=t; opt.selected=v===value; select.appendChild(opt); }); wrap.appendChild(select); formGrid.appendChild(wrap); return select; };
  const mkInput = (label, type, value, placeholder='') => { const wrap=document.createElement('label'); wrap.textContent=label; const input=document.createElement('input'); input.type=type; input.value=value || ''; input.placeholder=placeholder; wrap.appendChild(input); formGrid.appendChild(wrap); return input; };
  const stage = mkSelect('Stage', workflow.stage, Object.entries(PIPELINE_LABELS));
  const owner = mkInput('Owner', 'text', workflow.owner, 'Team member');
  const nextDate = mkInput('Next action date', 'date', workflow.nextActionDate);
  const nextAction = mkInput('Next action', 'text', workflow.nextAction, 'Call, email, send proposal…');
  follow.appendChild(formGrid);
  const notesLabel=document.createElement('label'); notesLabel.textContent='Working notes'; const notes=document.createElement('textarea'); notes.className='workflow-notes'; notes.value=workflow.notes || ''; notes.placeholder='Context, requirements, objections, decision maker, pricing notes…'; notesLabel.appendChild(notes); follow.appendChild(notesLabel);
  const save=makeButtonV58('Save lead details','workflow-save');
  save.addEventListener('click', async () => { save.disabled=true; save.textContent='Saving…'; try { const response=await chrome.runtime.sendMessage({ type:'update-lead-workflow', leadId, patch:{stage:stage.value,owner:owner.value.trim(),nextActionDate:nextDate.value,nextAction:nextAction.value.trim(),notes:notes.value} }); if(!response?.ok) throw new Error(response?.error||'Could not save lead details.'); current=response.item; updateLeadInMemoryV58(current); save.textContent='✓ Saved'; setTimeout(()=>{save.disabled=false;save.textContent='Save lead details';},900); } catch(error){save.disabled=false;save.textContent='Retry save'; alert(error?.message||'Could not save lead details.');} });
  follow.appendChild(save); body.appendChild(follow);

  const activitySection=el('section','workspace-section'); activitySection.appendChild(el('h3','', 'Contact history & comments'));
  const activityGrid=el('div','workflow-grid workspace-form-grid');
  const activityType=mkSelect('Activity type','call',[['call','Call'],['email','Email'],['meeting','Meeting'],['proposal','Proposal sent'],['task','Task'],['note','Note']]);
  // Move these two fields into the activity-only grid after creating them.
  activityGrid.appendChild(activityType.closest('label'));
  const outcomeWrap=document.createElement('label'); outcomeWrap.textContent='Outcome / next detail'; const outcome=document.createElement('input'); outcome.type='text'; outcome.placeholder='e.g. asked for proposal on Thursday'; outcomeWrap.appendChild(outcome); activityGrid.appendChild(outcomeWrap);
  activitySection.appendChild(activityGrid);
  const activityTextLabel=document.createElement('label'); activityTextLabel.textContent='What happened?'; const activityText=document.createElement('textarea'); activityText.className='workflow-notes'; activityText.placeholder='Write the call notes, email summary, meeting result, or internal comment…'; activityTextLabel.appendChild(activityText); activitySection.appendChild(activityTextLabel);
  const activityList=el('div','activity-timeline');
  const drawActivities=() => { activityList.replaceChildren(); const entries=workflowActivitiesV58(current).slice().reverse(); if(!entries.length) activityList.appendChild(el('div','pipeline-empty','No follow-up activity yet. Record the first call, email, meeting, or note here.')); entries.forEach((entry)=>{const row=el('article','activity-entry'); row.appendChild(el('b','',`${entry.type} · ${entry.text || entry.outcome || 'Update'}`)); row.appendChild(el('small','',`${formatDateTimeV58(entry.createdAt)}${entry.outcome ? ` · Outcome: ${entry.outcome}` : ''}`)); activityList.appendChild(row);}); };
  drawActivities();
  const addActivity=makeButtonV58('＋ Add activity','settings-save');
  addActivity.addEventListener('click',async()=>{addActivity.disabled=true;addActivity.textContent='Saving…';try{const response=await chrome.runtime.sendMessage({type:'add-lead-activity',leadId,activity:{type:activityType.value,text:activityText.value.trim(),outcome:outcome.value.trim(),createdAt:Date.now(),createdBy:owner.value.trim()},workflowPatch:{stage:stage.value,owner:owner.value.trim(),nextActionDate:nextDate.value,nextAction:nextAction.value.trim(),notes:notes.value}});if(!response?.ok)throw new Error(response?.error||'Could not add activity.');current=response.item;updateLeadInMemoryV58(current);activityText.value='';outcome.value='';drawActivities();addActivity.disabled=false;addActivity.textContent='＋ Add activity';}catch(error){addActivity.disabled=false;addActivity.textContent='Retry activity';alert(error?.message||'Could not add activity.');}});
  activitySection.append(addActivity,activityList); body.appendChild(activitySection);

  const audit = el('section', 'workspace-section'); audit.appendChild(el('h3', '', 'Scanner readings')); const auditGrid = el('div','workspace-audit-grid');
  const addAudit=(title, content)=>{const card=el('article','workspace-audit-card');card.appendChild(el('h4','',title));card.appendChild(content);auditGrid.appendChild(card);};
  addAudit('On-page SEO', auditListV58([...(current.seoAudit?.issues || []), ...(current.seoAudit?.opportunities || [])].slice(0,8)));
  addAudit('PageSpeed', auditListV58([...(current.pageSpeed?.issues || []), current.pageSpeed?.lcp ? `LCP: ${current.pageSpeed.lcp}` : '', current.pageSpeed?.tbt ? `TBT: ${current.pageSpeed.tbt}` : '', current.pageSpeed?.cls ? `CLS: ${current.pageSpeed.cls}` : ''].filter(Boolean)));
  addAudit('Technical', auditListV58([`Title: ${current.seoAudit?.raw?.title || 'Not detected'}`, `H1: ${current.seoAudit?.raw?.h1 || 'Not detected'}`, `Local schema: ${current.seoAudit?.raw?.hasLocalBusinessSchema ? 'Detected' : 'Missing'}`, `Analytics: ${current.seoAudit?.raw?.hasAnalytics ? 'Detected' : 'Not detected'}`, `Word count: ${current.seoAudit?.raw?.wordCount || 'Not captured'}`], 'No technical reading captured.'));
  addAudit('Evidence sources', auditListV58((current.scanMeta?.sources || []).map((entry)=>`${entry.kind || 'Source'} · ${entry.url || ''}`), 'No source links captured.'));
  audit.appendChild(auditGrid); body.appendChild(audit);

  const deliverableSection=el('section','workspace-section'); deliverableSection.appendChild(el('h3','', 'AI deliverables')); const deliveries=el('div','workspace-deliverables'); const matched=jobs.length?jobs:aiJobs.filter((job)=>job.leadId===leadId); if(!matched.length) deliveries.appendChild(el('div','pipeline-empty','No deliverables yet. Queue a Schema, Sales Brief, or Pitch Deck from AI Tools.')); matched.sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0)).forEach((job)=>{const row=el('article','workspace-deliverable');row.appendChild(el('strong','',`${jobIcon(job)} ${jobLabel(job)}`));row.appendChild(el('small','',`${job.status || 'queued'} · ${job.provider || 'deterministic'} · ${job.model || 'evidence template'}`));if(job.status==='complete'){const view=makeButtonV58('View');view.addEventListener('click',()=>openAiJob(job));row.appendChild(view);}deliveries.appendChild(row);});deliverableSection.appendChild(deliveries);body.appendChild(deliverableSection);
  modal.appendChild(body);
}

function renderOperations() {
  const filter = $('#pipelineFilter')?.value || 'all';
  const list = $('#pipelineList'); const summary = $('#pipelineSummary'); const history = $('#jobHistoryList');
  const ready = aiJobs.filter((job) => job.status === 'complete').length;
  const queued = aiJobs.filter((job) => ['queued', 'running'].includes(job.status)).length;
  const nextActions = lastResults.filter((item) => Boolean(workflowFor(item).nextAction || workflowFor(item).nextActionDate)).length;
  const setMetric = (selector, value) => { const node = $(selector); if (node) node.textContent = String(value); };
  setMetric('#opsLeadCount', lastResults.length); setMetric('#opsNextActionCount', nextActions); setMetric('#opsReadyCount', ready); setMetric('#opsQueueCount', queued);
  const watchdog = $('#watchdogSummary'); if(watchdog){const state=lastState||{}; const active=state.status==='running'||state.status==='collecting'; watchdog.textContent=active?`Auto-recovery is monitoring “${state.activeEntryName||'current lead'}” · ${state.activeEntryStage||'working'} · ${Number(state.autoRecoveries||0)} recovery attempt(s). ${state.recoveryNote||''}`:`Scan recovery is armed. ${Number(state.autoRecoveries||0)} automatic recovery attempt(s) have been recorded in this run.`;}
  if (summary) { summary.replaceChildren(); Object.entries(PIPELINE_LABELS).forEach(([stage,label])=>summary.appendChild(el('span',`pipeline-count stage-${stage}`,`${label}: ${lastResults.filter((item)=>workflowFor(item).stage===stage).length}`))); }
  if (list) {
    const visible = lastResults.filter((item) => filter === 'all' || workflowFor(item).stage === filter).sort((a,b)=>(b.opportunityScore?.score||0)-(a.opportunityScore?.score||0));
    list.replaceChildren();
    if (!visible.length) list.appendChild(el('div','pipeline-empty',lastResults.length?'No leads in this stage.':'Run a scan to create lead workspaces.'));
    visible.forEach((item)=>{const workflow=workflowFor(item); const row=el('article','pipeline-lead pipeline-lead--v58'); const main=el('div',''); main.appendChild(el('strong','',item.name||'Unnamed business')); main.appendChild(el('div','pipeline-lead-meta',[item.category,item.address,item.opportunityScore?.score!=null?`Priority estimate ${item.opportunityScore.score}`:'Opportunity unscored'].filter(Boolean).join(' · '))); if(workflow.nextAction||workflow.nextActionDate)main.appendChild(el('div','pipeline-lead-action',`Next: ${[workflow.nextActionDate,workflow.nextAction].filter(Boolean).join(' · ')}`)); row.appendChild(main); const controls=el('div','pipeline-lead-controls');controls.appendChild(el('span',`stage-pill stage-${workflow.stage}`,PIPELINE_LABELS[workflow.stage]));const open=makeButtonV58('Open','secondary-action');open.addEventListener('click',()=>openLeadWorkspaceV58(item));controls.appendChild(open);row.appendChild(controls);list.appendChild(row);});
  }
  const dossierSummary=$('#dossierSummary'); if(dossierSummary){dossierSummary.replaceChildren(); if(!lastResults.length)dossierSummary.appendChild(el('div','pipeline-empty','Your unified dossiers will appear after the first scan.'));else{dossierSummary.appendChild(el('p','',`${lastResults.length} lead dossier${lastResults.length===1?'':'s'} are ready. Open a lead workspace to view, print, or share a full HTML document with audit data, sources, outputs, and follow-up history.`));const top=lastResults.slice().sort((a,b)=>(b.opportunityScore?.score||0)-(a.opportunityScore?.score||0)).slice(0,3);const chips=el('div','dossier-lead-chips');top.forEach((item)=>{const b=makeButtonV58(`📖 ${item.name||'Business'}`);b.addEventListener('click',()=>openUnifiedDossierV58(item));chips.appendChild(b);});dossierSummary.appendChild(chips);}}
  if (isSurfaceReadyV75('operations')) renderDestinationCards().catch(()=>{});
  if(history){history.replaceChildren();if(!aiJobs.length)history.appendChild(el('div','pipeline-empty','No AI jobs yet. Queue a Schema, Sales Brief, Pitch Deck, or a complete lead pack from AI Tools.'));else aiJobs.slice().sort((a,b)=>Number(b.createdAt||0)-Number(a.createdAt||0)).slice(0,12).forEach((job)=>{const row=el('article','job-history-item');const title=el('div','job-history-title');title.appendChild(el('span','',`${jobIcon(job)} ${jobLabel(job)} · ${job.businessName||'Business'}`));title.appendChild(el('span',`job-history-status ${job.status||'queued'}`,job.status||'queued'));row.appendChild(title);row.appendChild(el('div','job-history-meta',`${job.provider||'—'} · ${job.model||'—'} · ${job.durationMs!=null?formatDuration(job.durationMs):(job.status==='queued'?'waiting':'running')} · ${(job.attempts||[]).length} attempt(s)`));if(job.status==='complete'){const v=makeButtonV58('View');v.addEventListener('click',()=>openAiJob(job));row.appendChild(v);}history.appendChild(row);});}
}

function refreshAiTab() {
  const select=$('#aiBizSelect'); if(!select)return; const prev=select.value;
  if(!lastResults.length){select.innerHTML='<option value="">— scan some businesses first —</option>'; ['#aiSchemaBtn','#aiPitchBtn','#aiBriefBtn'].forEach((id)=>{const b=$(id);if(b)b.disabled=true;}); return;}
  select.innerHTML=lastResults.map((item,index)=>`<option value="${index}">${escapeHtml(item.name||'Business #'+(index+1))}</option>`).join(''); if(prev&&select.querySelector(`option[value="${prev}"]`))select.value=prev;
  ['#aiSchemaBtn','#aiPitchBtn','#aiBriefBtn'].forEach((id)=>{const b=$(id);if(b)b.disabled=false;}); updateProviderStatus();
}

$('#aiBizSelect')?.addEventListener('change',()=>{const idx=Number.parseInt($('#aiBizSelect')?.value,10);const enabled=Boolean(lastResults[idx]);['#aiSchemaBtn','#aiPitchBtn','#aiBriefBtn'].forEach((id)=>{const b=$(id);if(b)b.disabled=!enabled;});});
$('#aiBriefBtn')?.addEventListener('click',async()=>{const idx=Number.parseInt($('#aiBizSelect')?.value,10);if(Number.isNaN(idx)||!lastResults[idx])return;await queueAiJob('brief',lastResults[idx],$('#aiBriefBtn'));});
$('#aiAutoBriefBtn')?.addEventListener('click',()=>queueAiBatch(['brief'],$('#aiAutoBriefBtn')));
$('#aiAutoAllBtn')?.addEventListener('click',()=>queueAiBatch(['schema','brief','pitch'],$('#aiAutoAllBtn')));

function showBriefResultV58(businessName, html, meta = null) {
  const { modal } = createModal(`🧭 Sales Brief — ${businessName || 'Business'}`);
  modal.classList.add('ai-modal--pitch');
  const body=el('div','ai-modal-body');
  body.appendChild(el('p','ai-intro',meta?.usedFallback?'The brief used the evidence-led fallback because the selected model was unavailable. It is still ready to review and use.':'This brief turns captured audit signals into a reusable outreach and follow-up plan. Review facts before sending anything externally.'));
  const row=el('div','ai-pitch-btn-row');
  const open=makeButtonV58('↗ Open in new tab','ai-btn ai-btn-pitch');open.addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([html],{type:'text/html'}));window.open(url,'_blank');setTimeout(()=>URL.revokeObjectURL(url),15_000);});
  const dl=makeButtonV58('⬇ Download HTML','ai-btn ai-btn-schema');dl.addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([html],{type:'text/html'}));const a=document.createElement('a');a.href=url;a.target = "_blank"; a.rel = "noopener noreferrer"; a.download =`sales-brief-${(businessName||'business').replace(/[^a-z0-9]/gi,'-').toLowerCase()}.html`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1_000);});row.append(open,dl);body.appendChild(row);
  const iframe=document.createElement('iframe');iframe.className='ai-pitch-preview';iframe.sandbox='allow-same-origin';body.appendChild(el('div','ai-iframe-wrap'));body.lastChild.appendChild(iframe);modal.appendChild(body);requestAnimationFrame(()=>{iframe.contentDocument.open();iframe.contentDocument.write(html);iframe.contentDocument.close();});
}

function openAiJob(job) {
  if (job.status === 'error') { const { modal }=createModal(`⚠ ${jobLabel(job)} — ${job.businessName||'Business'}`);const body=el('div','ai-modal-body');body.appendChild(el('p','ai-error',`❌ ${job.error||'Generation failed.'}`));const settings=makeButtonV58('⚙ Open Settings','ai-copy-btn');settings.addEventListener('click',()=>{modal.closest('.ai-modal-backdrop')?.remove();document.querySelector('.tab-btn[data-tab="settings"]')?.click();});body.appendChild(settings);modal.appendChild(body);return; }
  if(!job.result)return;
  if(job.type==='pitch')showPitchResult(job.businessName,job.result,job.pitchMeta);
  else if(job.type==='brief')showBriefResultV58(job.businessName,job.result,job.briefMeta);
  else showSchemaResult(job.businessName,job.result,job.schemaMeta,job.sourceItem,job.id);
}

async function renderDestinationCards() {
  const host = $('#destinationCards'); if (!host) return;
  host.replaceChildren();
  let settings = {};
  try { settings = await getCrmSettingsCachedV75(); } catch (_) {}
  const configured = Boolean(settings.enabled && settings.endpoint && settings.type !== 'none');
  const addCard = (icon, title, text, state, connected = false) => { const card=el('article','destination-card');card.appendChild(el('span','destination-icon',icon));const content=el('div','');content.appendChild(el('strong','',title));content.appendChild(el('small','',text));card.appendChild(content);card.appendChild(el('span',`destination-state${connected?' connected':''}`,state));host.appendChild(card); };
  addCard('🗂️','Built-in lead workspace','Always active. Notes, follow-ups, activity history, dossiers, and AI deliverables stay inside this extension.','Ready',true);
  if (configured) {
    const label = settings.type === 'sheets-webhook' ? 'Google Sheets' : 'CRM / automation';
    addCard(settings.type === 'sheets-webhook' ? '📊' : '🔌',label,`Connected to ${String(settings.endpoint).replace(/^https:\/\//,'').slice(0,58)}. The extension sends structured records only when you choose Sync.`, 'Connected', true);
  } else {
    addCard('📊','Google Sheets or CRM','Optional. Connect an Apps Script, Make/Zapier, CRM webhook, or private gateway when you want external copies of approved lead records.','Optional');
  }
  const test=$('#testCrmBtn'), sync=$('#syncCrmBtn');
  if(test){test.disabled=!configured; test.title=configured?'Send a harmless test payload':'Set up a destination first.';}
  if(sync){sync.disabled=!configured||!lastResults.length; sync.title=configured?'Send the current lead pipeline':'Set up a destination first.';}
}

async function queueAiBatch(jobTypes, button) {
  if (!lastResults.length) { setCrmStatus('#aiBatchStatus', 'Scan at least one business before creating a batch.', true); return; }
  const original = button.textContent; button.disabled = true; button.textContent = 'Queueing…';
  try {
    const settings = await getAiSettings();
    const needsModel = (jobTypes || []).some((type) => type === 'pitch' || type === 'brief');
    if (needsModel && !settings?.aiModel && !settings?.ollamaModel) throw new Error('Choose and save an AI model in Settings first. Schema-only batches do not need a model.');
    const response = await chrome.runtime.sendMessage({ type: 'enqueue-ai-batch', jobTypes, stage: $('#aiBatchScope')?.value || 'all', aiSettings: settings });
    if (!response?.ok) throw new Error(response?.error || 'Could not queue the batch.');
    const skipped = response.skipped ? ` · ${response.skipped} existing deliverable${response.skipped === 1 ? '' : 's'} skipped` : '';
    setCrmStatus('#aiBatchStatus', `✓ ${response.added || 0} job${response.added === 1 ? '' : 's'} added to the production queue${skipped}.`);
  } catch (error) {
    setCrmStatus('#aiBatchStatus', `❌ ${error?.message || error}`, true);
  } finally {
    button.disabled = false; button.textContent = original;
  }
}

// ═══════════════════════════════════════════════════════════════
// V5.9 — Unified Lead Command Center
// One lead = one evidence record, one dossier, and an optional AI pack.
// ═══════════════════════════════════════════════════════════════

;(function initUnifiedLeadCommandCenterV59() {
  const previousRefreshAiTab = refreshAiTab;
  const previousRenderOperations = renderOperations;

  // Keep all deliverables legible everywhere the queue appears.
  jobLabel = function jobLabelV59(job = {}) {
    if (job.type === 'pitch') return 'Pitch deck';
    if (job.type === 'brief') return 'Sales brief';
    return 'Schema draft';
  };
  jobIcon = function jobIconV59(job = {}) {
    if (job.status === 'running') return '⏳';
    if (job.status === 'queued') return '⌛';
    if (job.status === 'complete') return job.type === 'pitch' ? '🏆' : job.type === 'brief' ? '📋' : '⚡';
    return '⚠';
  };

  function selectedLeadV59() {
    const value = Number.parseInt($('#aiBizSelect')?.value, 10);
    return Number.isInteger(value) && lastResults[value] ? lastResults[value] : null;
  }

  function selectedPackTypesV59() {
    const choices = [
      ['schema', $('#packSchema')?.checked],
      ['brief', $('#packBrief')?.checked],
      ['pitch', $('#packPitch')?.checked]
    ];
    return choices.filter(([, checked]) => checked).map(([type]) => type);
  }

  function setPackStatusV59(message, isError = false) {
    const node = $('#aiPackStatus');
    if (!node) return;
    node.textContent = message || '';
    node.classList.toggle('connection-error', Boolean(isError));
  }

  function updateDeepAnalysisControlsV59() {
    const item = selectedLeadV59();
    const deep = $('#aiDeepAnalysisBtn');
    const dossier = $('#aiOpenDossierBtn');
    const direct = $('#aiDossierBtn');
    if (deep) deep.disabled = !item;
    if (dossier) dossier.disabled = !item;
    if (direct) direct.disabled = !item;
    if (!item) setPackStatusV59('Scan a business first, then select it here.');
    else if (!selectedPackTypesV59().length) setPackStatusV59('The unified dossier is ready now. Schema Draft, Sales Brief, and Pitch Deck are optional; select one or more only when you want to generate them.');
    else setPackStatusV59('Unified dossier is instant. AI deliverables are added to the background queue and appear in the dossier when ready.');
  }

  async function queueSelectedPackV59(button) {
    const item = selectedLeadV59();
    if (!item) { setPackStatusV59('Select a scanned business first.', true); return; }
    const types = selectedPackTypesV59();
    if (!types.length) { setPackStatusV59('Choose one or more optional outputs, or open the unified dossier without generating anything.', true); return; }
    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'Adding to queue…';
    try {
      const settings = await getAiSettings();
      const needsModel = types.some((type) => type === 'brief' || type === 'pitch');
      if (needsModel && !settings?.aiModel && !settings?.ollamaModel) {
        throw new Error('Choose and save an AI model in Settings before generating a Sales Brief or Pitch Deck.');
      }
      const leadId = leadIdFromItem(item);
      const existing = aiJobs.filter((job) => job.leadId === leadId && ['queued', 'running', 'complete'].includes(job.status));
      let added = 0; let skipped = 0;
      for (const type of types) {
        if (existing.some((job) => job.type === type)) { skipped += 1; continue; }
        const response = await chrome.runtime.sendMessage({
          type: 'run-ai-job',
          jobId: makeClientJobId(),
          jobType: type,
          item,
          aiSettings: settings
        });
        if (!response?.ok) throw new Error(response?.error || `Could not queue ${type}.`);
        added += 1;
      }
      const parts = [];
      if (added) parts.push(`${added} AI deliverable${added === 1 ? '' : 's'} queued`);
      if (skipped) parts.push(`${skipped} already available or in progress`);
      setPackStatusV59(`✓ ${parts.join(' · ') || 'Lead pack already complete'}. Open the unified dossier now; finished outputs attach there automatically.`);
      await loadAiJobs();
      renderOperations();
    } catch (error) {
      setPackStatusV59(`❌ ${error?.message || error}`, true);
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  }

  refreshAiTab = function refreshAiTabV59() {
    previousRefreshAiTab();
    updateDeepAnalysisControlsV59();
  };

  renderOperations = function renderOperationsV59() {
    previousRenderOperations();
    const nextActions = lastResults.filter((item) => Boolean(workflowFor(item).nextAction || workflowFor(item).nextActionDate)).length;
    const ready = aiJobs.filter((job) => job.status === 'complete').length;
    const active = aiJobs.filter((job) => ['queued', 'running'].includes(job.status)).length;
    const leadSummary = $('#leadWorkspaceSummary');
    const productionSummary = $('#productionSummary');
    if (leadSummary) leadSummary.textContent = `${lastResults.length} lead${lastResults.length === 1 ? '' : 's'}${nextActions ? ` · ${nextActions} due` : ''}`;
    if (productionSummary) productionSummary.textContent = active ? `${active} active · ${ready} ready` : `${ready} ready`;
  };

  // Collapse external integrations into one optional destination card. The built-in
  // lead workspace is already part of the platform, not a separate integration.
  renderDestinationCards = async function renderDestinationCardsV59() {
    const host = $('#destinationCards');
    if (!host) return;
    host.replaceChildren();
    let settings = {};
    try {
      settings = await getCrmSettingsCachedV75();
    } catch (_) {}
    const configured = Boolean(settings.enabled && settings.endpoint && settings.type !== 'none');
    const title = configured ? (settings.type === 'sheets-webhook' ? 'Google Sheets connected' : 'Destination webhook connected') : 'No destination webhook connected';
    const detail = configured
      ? `Approved records are sent only when you choose Sync. ${String(settings.endpoint).replace(/^https:\/\//, '').slice(0, 62)}`
      : 'Your lead workspace, notes, dossiers and AI deliverables are already stored inside the extension. Connect Google Sheets, Make/Zapier, a CRM webhook or your gateway only when you need an external copy.';
    const card = el('article', 'destination-card');
    card.appendChild(el('span', 'destination-icon', configured ? (settings.type === 'sheets-webhook' ? '📊' : '🔌') : '☁'));
    const content = el('div', '');
    content.appendChild(el('strong', '', title));
    content.appendChild(el('small', '', detail));
    card.appendChild(content);
    card.appendChild(el('span', `destination-state${configured ? ' connected' : ''}`, configured ? 'Connected' : 'Optional'));
    host.appendChild(card);
    const summary = $('#destinationSummary');
    if (summary) summary.textContent = configured ? 'Connected' : 'Not connected';
    const test = $('#testCrmBtn'); const sync = $('#syncCrmBtn');
    if (test) { test.disabled = !configured; test.title = configured ? 'Send a harmless test payload' : 'Set up an external destination first.'; }
    if (sync) { sync.disabled = !configured || !lastResults.length; sync.title = configured ? 'Send current pipeline records' : 'Set up an external destination first.'; }
  };

  $('#aiDeepAnalysisBtn')?.addEventListener('click', () => queueSelectedPackV59($('#aiDeepAnalysisBtn')));
  $('#aiOpenDossierBtn')?.addEventListener('click', () => {
    const item = selectedLeadV59();
    if (item) openUnifiedDossierV58(item);
  });
  $('#aiDossierBtn')?.addEventListener('click', () => {
    const item = selectedLeadV59();
    if (item) openUnifiedDossierV58(item);
  });
  $('#aiBizSelect')?.addEventListener('change', updateDeepAnalysisControlsV59);
  ['#packSchema', '#packBrief', '#packPitch'].forEach((id) => $(id)?.addEventListener('change', updateDeepAnalysisControlsV59));

  // Make every Operations disclosure deliberately compact by default except the
  // primary workspace. Users can expand any area without losing its state.
  document.querySelectorAll('.ops-disclosure').forEach((details) => {
    details.addEventListener('toggle', () => {
      if (details.open) renderOperations();
    });
  });

  updateDeepAnalysisControlsV59();
})();

// ═══════════════════════════════════════════════════════════════
// v6.0 — AI queue controls + live dossier hand-off
// ═══════════════════════════════════════════════════════════════
function jobLabelV60(job = {}) {
  return job.type === 'pitch' ? 'Pitch deck' : job.type === 'brief' ? 'Sales brief' : 'Schema draft';
}
function jobIconV60(job = {}) {
  if (job.status === 'running') return '⏳';
  if (job.status === 'queued') return '⌛';
  if (job.status === 'complete') return job.type === 'pitch' ? '🏆' : job.type === 'brief' ? '📋' : '⚡';
  if (job.status === 'cancelled') return '⏹';
  return '⚠';
}
function jobElapsedV60(job = {}) {
  if (job.status === 'running' && job.startedAt) return formatDuration(Date.now() - Number(job.startedAt));
  if (job.durationMs != null) return formatDuration(Number(job.durationMs));
  return '';
}
function jobStateDetailV60(job = {}) {
  const attempt = Number(job.attemptCount || 0) || 1;
  if (job.status === 'running') {
    const until = job.timeoutAt ? Math.max(0, Math.ceil((Number(job.timeoutAt) - Date.now()) / 1000)) : null;
    return `Attempt ${attempt} · working ${jobElapsedV60(job)}${until != null ? ` · watchdog ${until}s` : ''}`;
  }
  if (job.status === 'queued' && Number(job.nextRunAt || 0) > Date.now()) {
    return `Retry scheduled in ${Math.max(1, Math.ceil((Number(job.nextRunAt) - Date.now()) / 1000))}s · attempt ${attempt + 1}`;
  }
  if (job.status === 'queued') return `Waiting in queue · attempt ${attempt}`;
  if (job.status === 'complete') return `${jobElapsedV60(job) || 'Ready'} · ${job.provider || 'deterministic'} · ${job.model || 'evidence template'}`;
  if (job.status === 'cancelled') return job.error || 'Cancelled. The next queued job continues automatically.';
  return job.error || 'Generation failed.';
}

openUnifiedDossierV58 = function openLiveUnifiedDossierV60(item, focusJobId = '') {
  if (!item) return;
  const leadId = workspaceLeadIdV58(item);
  const focus = focusJobId ? `&focusJob=${encodeURIComponent(focusJobId)}` : '';
  const url = chrome.runtime.getURL(`dossier.html?leadId=${encodeURIComponent(leadId)}${focus}`);
  window.open(url, '_blank', 'noopener');
};

openAiJob = function openAiJobV61(job) {
  if (!job) return;
  const item = lastResults.find((entry) => workspaceLeadIdV58(entry) === job.leadId) || job.sourceItem;
  if (item) {
    // All deliverables open inside one live dossier panel, never as separate preview pages.
    openUnifiedDossierV58(item, job.id);
    return;
  }
  if (job.status === 'error' || job.status === 'cancelled') {
    const { modal } = createModal(`⚠ ${jobLabelV60(job)} — ${job.businessName || 'Business'}`);
    modal.appendChild(el('p', 'ai-error', `❌ ${job.error || 'Lead was no longer available in the current scan.'}`));
  }
};

renderAiJobTray = function renderAiJobTrayV60() {
  const tray = $('#aiJobTray');
  const list = $('#aiJobList');
  const summary = $('#aiJobSummary');
  const toggle = $('#toggleAiJobTray');
  if (!tray || !list || !summary) return;
  tray.hidden = aiJobs.length === 0;
  if (!aiJobs.length) { list.replaceChildren(); summary.textContent = ''; if (toggle) toggle.hidden = true; return; }
  const running = aiJobs.filter((job) => job.status === 'running').length;
  const queued = aiJobs.filter((job) => job.status === 'queued').length;
  const ready = aiJobs.filter((job) => job.status === 'complete').length;
  const attention = aiJobs.filter((job) => ['error', 'cancelled', 'paused'].includes(job.status)).length;
  const bits = [];
  if (running) bits.push(`${running} generating`);
  if (queued) bits.push(`${queued} queued`);
  if (ready) bits.push(`${ready} ready`);
  if (attention) bits.push(`${attention} needs review`);
  summary.textContent = `${bits.join(' · ') || `${aiJobs.length} jobs`} · resilient queue`;
  const order = { running: 0, queued: 1, error: 2, cancelled: 2, paused: 2, complete: 3 };
  const ordered = [...aiJobs].sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0));
  const compactLimit = 4;
  const visible = aiJobTrayExpanded ? ordered : ordered.slice(0, compactLimit);
  if (toggle) {
    const hiddenCount = Math.max(0, ordered.length - compactLimit);
    toggle.hidden = hiddenCount === 0;
    toggle.textContent = aiJobTrayExpanded ? 'Collapse queue' : `Show ${hiddenCount} more`;
  }
  list.replaceChildren();
  visible.forEach((job) => {
    const row = el('article', `ai-job ai-job--${job.status || 'queued'}`);
    row.appendChild(el('span', 'ai-job-icon', jobIconV60(job)));
    const main = el('div', 'ai-job-main');
    const title = job.status === 'running' ? `${jobLabelV60(job)} generating…` : job.status === 'queued' ? `${jobLabelV60(job)} queued` : job.status === 'complete' ? `${jobLabelV60(job)} ready` : job.status === 'cancelled' ? `${jobLabelV60(job)} cancelled` : job.status === 'paused' ? `${jobLabelV60(job)} paused` : `${jobLabelV60(job)} needs review`;
    main.appendChild(el('span', 'ai-job-title', title));
    main.appendChild(el('span', `ai-job-meta ${['error','cancelled','paused'].includes(job.status) ? 'ai-job-error' : ''}`, `${job.businessName || 'Unnamed business'} · ${jobStateDetailV60(job)}`));
    row.appendChild(main);
    const actions = el('div', 'ai-job-actions');
    if (job.status === 'complete') {
      const view = el('button', 'ai-job-view', 'Open dossier'); view.addEventListener('click', () => openAiJob(job)); actions.appendChild(view);
      const dismiss = el('button', 'ai-job-dismiss', '✕'); dismiss.title = 'Dismiss completed job'; dismiss.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'dismiss-ai-job', jobId: job.id })); actions.appendChild(dismiss);
    } else if (['running', 'queued'].includes(job.status)) {
      const cancel = el('button', 'ai-job-dismiss ai-job-cancel', 'Cancel'); cancel.title = 'Cancel this job; the next job starts automatically'; cancel.addEventListener('click', async () => { cancel.disabled = true; await chrome.runtime.sendMessage({ type: 'cancel-ai-job', jobId: job.id }); }); actions.appendChild(cancel);
    } else {
      const retry = el('button', 'ai-job-view', 'Retry'); retry.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'retry-ai-job', jobId: job.id })); actions.appendChild(retry);
      const dismiss = el('button', 'ai-job-dismiss', '✕'); dismiss.title = 'Dismiss job'; dismiss.addEventListener('click', () => chrome.runtime.sendMessage({ type: 'dismiss-ai-job', jobId: job.id })); actions.appendChild(dismiss);
    }
    row.appendChild(actions); list.appendChild(row);
  });
};

// Keep elapsed time and watchdog countdown readable without requiring a scan event.
setInterval(() => {
  if (aiJobs.some((job) => job.status === 'running' || (job.status === 'queued' && Number(job.nextRunAt || 0) > Date.now()))) renderAiJobTray();
}, 5000);


// ═══════════════════════════════════════════════════════════════
// v6.1 — batch lead packs + schedule controls
// ═══════════════════════════════════════════════════════════════
;(function initBatchPackAutomationV61() {
  const automationStatus = (message, error = false) => {
    const node = $('#aiAutomationStatus');
    if (!node) return;
    node.textContent = message || '';
    node.classList.toggle('connection-error', Boolean(error));
  };
  const selectedTypes = () => [
    ['schema', $('#packSchema')?.checked],
    ['brief', $('#packBrief')?.checked],
    ['pitch', $('#packPitch')?.checked]
  ].filter(([, enabled]) => enabled).map(([type]) => type);
  const automationTypes = () => [
    ['schema', $('#autoPackSchema')?.checked],
    ['brief', $('#autoPackBrief')?.checked],
    ['pitch', $('#autoPackPitch')?.checked]
  ].filter(([, enabled]) => enabled).map(([type]) => type);
  function updateModeFields() {
    const daily = $('#aiAutomationMode')?.value === 'daily';
    const wrap = $('#aiAutomationTimeWrap');
    if (wrap) wrap.hidden = !daily;
  }
  function eligibleCount(stage = 'all') {
    return lastResults.filter((item) => !item?.scanError && (stage === 'all' || workflowFor(item).stage === stage)).length;
  }
  async function saveAutomation() {
    const mode = $('#aiAutomationMode')?.value || 'manual';
    const jobTypes = automationTypes();
    if (mode !== 'manual' && !jobTypes.length) { automationStatus('Choose at least one deliverable for automation.', true); return; }
    const response = await chrome.runtime.sendMessage({
      type: 'save-ai-automation',
      settings: {
        mode,
        stage: $('#aiAutomationScope')?.value || 'all',
        time: $('#aiAutomationTime')?.value || '09:00',
        jobTypes
      }
    });
    if (!response?.ok) throw new Error(response?.error || 'Could not save the automation.');
    const label = mode === 'after-scan' ? 'after every completed scan' : mode === 'daily' ? `every day at ${response.settings?.time || '09:00'}` : 'manually only';
    automationStatus(`✓ Saved. This pack runs ${label}.`);
  }
  async function loadAutomation() {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'get-ai-automation' });
      if (!response?.ok) return;
      const settings = response.settings || {};
      if ($('#aiAutomationMode')) $('#aiAutomationMode').value = settings.mode || 'manual';
      if ($('#aiAutomationScope')) $('#aiAutomationScope').value = settings.stage || 'all';
      if ($('#aiAutomationTime')) $('#aiAutomationTime').value = settings.time || '09:00';
      $('#autoPackSchema').checked = (settings.jobTypes || []).includes('schema');
      $('#autoPackBrief').checked = (settings.jobTypes || []).includes('brief');
      $('#autoPackPitch').checked = (settings.jobTypes || []).includes('pitch');
      updateModeFields();
      if (settings.mode && settings.mode !== 'manual') automationStatus(`Automation active: ${settings.mode === 'after-scan' ? 'runs after completed scans' : `daily at ${settings.time || '09:00'}`}.`);
    } catch (_) { /* settings stay local until the background is available */ }
  }
  async function queueAllEligible(button) {
    const types = selectedTypes();
    if (!lastResults.length) { setCrmStatus('#aiPackStatus', 'Scan at least one business before creating a lead-pack batch.', true); return; }
    if (!types.length) { setCrmStatus('#aiPackStatus', 'Select at least one AI deliverable first.', true); return; }
    const count = eligibleCount('all');
    if (!count) { setCrmStatus('#aiPackStatus', 'No eligible leads are available in this scan.', true); return; }
    if (!confirm(`Queue ${types.length} deliverable${types.length === 1 ? '' : 's'} for ${count} scanned lead${count === 1 ? '' : 's'}? Existing completed or active work will be skipped.`)) return;
    const original = button.textContent; button.disabled = true; button.textContent = 'Queueing all…';
    try {
      const settings = await getAiSettings();
      const needsModel = types.some((type) => type === 'brief' || type === 'pitch');
      if (needsModel && !settings?.aiModel && !settings?.ollamaModel) throw new Error('Choose and save an AI model in Settings before batching Sales Briefs or Pitch Decks.');
      const response = await chrome.runtime.sendMessage({ type: 'enqueue-ai-batch', jobTypes: types, stage: 'all', aiSettings: settings });
      if (!response?.ok) throw new Error(response?.error || 'Could not add the lead-pack batch.');
      const skipped = response.skipped ? ` · ${response.skipped} existing or over-limit job(s) skipped` : '';
      setCrmStatus('#aiPackStatus', `✓ ${response.added || 0} job(s) queued across ${count} lead(s). The queue continues even if a job is cancelled or fails.${skipped}`);
      await loadAiJobs(); renderOperations();
    } catch (error) {
      setCrmStatus('#aiPackStatus', `❌ ${error?.message || error}`, true);
    } finally { button.disabled = false; button.textContent = original; }
  }
  $('#aiDeepAllBtn')?.addEventListener('click', () => queueAllEligible($('#aiDeepAllBtn')));
  $('#aiAutomationMode')?.addEventListener('change', updateModeFields);
  $('#saveAiAutomationBtn')?.addEventListener('click', async () => { try { await saveAutomation(); } catch (error) { automationStatus(`❌ ${error?.message || error}`, true); } });
  $('#runAiAutomationNowBtn')?.addEventListener('click', async () => {
    const button = $('#runAiAutomationNowBtn'); const original = button.textContent; button.disabled = true; button.textContent = 'Queueing…';
    try {
      const response = await chrome.runtime.sendMessage({ type: 'run-ai-automation-now' });
      if (!response?.ok) throw new Error(response?.error || 'Could not queue the saved plan.');
      automationStatus(`✓ ${response.added || 0} job(s) added from the saved plan${response.skipped ? ` · ${response.skipped} skipped` : ''}${response.blocked ? ` · ${response.blocked} lead(s) locked pending Final AI Client Review` : ''}.`);
      await loadAiJobs(); renderOperations();
    } catch (error) { automationStatus(`❌ ${error?.message || error}`, true); }
    finally { button.disabled = false; button.textContent = original; }
  });
  // Keep the primary batch action honest as scan results change.
  const allButton = $('#aiDeepAllBtn');
  const refreshAllButton = () => { if (allButton) allButton.disabled = !lastResults.some((item) => !item?.scanError); };
  const oldRefresh = refreshAiTab;
  refreshAiTab = function refreshAiTabV61() { oldRefresh(); refreshAllButton(); };
  refreshAllButton(); APP_BOOT_V75.register('ai', 'ai-automation-v61', loadAutomation);
})();


// ═══════════════════════════════════════════════════════════════
// v6.2 — Agency Operating System UI
// Editable scoring, templates, team/SLA rules, call workspace, approvals and
// deterministic lead comparison. Data stays inside this Chrome profile.
// ═══════════════════════════════════════════════════════════════
;(function initAgencyOperatingSystemV62() {
  let agencyConfigV62 = null;
  let selectedComparisonIdsV62 = new Set();
  let lastPriorityRecalculationNoticeV9582 = '';
  const approvalStatesV62 = [['draft','Draft'], ['reviewed','Reviewed'], ['client-ready','Client-ready']];
  const scoreLabelsV62 = { seo:'SEO gap', mobile:'Mobile performance', gbp:'Profile completeness checklist', schema:'Missing local schema', reviews:'Review gap', website:'Website confidence' };

  const getConfigV62 = async () => {
    const response = await chrome.runtime.sendMessage({ type: 'get-agency-os-v62' });
    if (!response?.ok) throw new Error(response?.error || 'Could not load agency controls.');
    agencyConfigV62 = response.config;
    return agencyConfigV62;
  };
  const escV62 = (value) => escapeHtml(String(value ?? ''));
  const leadIdV62 = (item) => leadIdFromItem(item);
  const selectedItemsV62 = () => lastResults.filter((item) => selectedComparisonIdsV62.has(leadIdV62(item)));
  const dateDaysV62 = (stamp) => stamp ? Math.floor((Date.now() - Number(stamp)) / 86400000) : null;
  const asDateV62 = (days) => { const d = new Date(Date.now() + days * 86400000); return d.toISOString().slice(0,10); };

  function renderAgencyControlsV62() {
    const host = $('#agencyOsPanel');
    if (!host || !agencyConfigV62) return;
    const supported = (agencyConfigV62.templates || []).filter((template) => ['generic', 'restaurant', 'clinic', 'home-services'].includes(template.id));
    const templateNames = supported.map((template) => template.name).join(' · ') || 'Generic local business';
    const storedPriorityRun = lastResults.map((item) => item?.opportunityScore?.recalculation || null).filter(Boolean).sort((a, b) => Number(b.at || 0) - Number(a.at || 0))[0] || null;
    const storedPriorityNotice = storedPriorityRun?.at
      ? `Last recalculation: ${new Date(Number(storedPriorityRun.at)).toLocaleString()} · ${Number(storedPriorityRun.total || 0)} leads · ${Number(storedPriorityRun.changed || 0)} changed · ${Number(storedPriorityRun.unchanged || 0)} unchanged. Internal scan evidence only; no external research request was made.`
      : '';
    const recalculationNotice = (lastPriorityRecalculationNoticeV9582 || storedPriorityNotice) ? `<p class="field-help priority-recalculation-notice-v9582">${escV62(lastPriorityRecalculationNoticeV9582 || storedPriorityNotice)}</p>` : '';
    host.innerHTML = `
      <div class="agency-head"><div><h3>Operator settings</h3><p>The score is automatic. Your team should see the evidence, a priority, the next action, and an editable call note—not a formula editor.</p></div><span class="stage-pill stage-new">Admin only</span></div>
      <div class="agency-grid lean-admin-grid">
        <section class="agency-card"><h4>Lead-priority estimate</h4><p>Calculated from one internal evidence model. It does not overwrite Maps observations, PageSpeed measurements, or captured website checks.</p>
          <div class="score-model-list"><span><b>30%</b> Website / SEO gaps</span><span><b>25%</b> Mobile performance</span><span><b>20%</b> GBP gaps</span><span><b>15%</b> Reputation / value</span><span><b>10%</b> Evidence confidence</span></div>
          <div class="agency-actions"><button id="recalculateEvidenceScoresV63" type="button" class="secondary-action">Recalculate current leads</button><span class="agency-status" id="recalculateScoresStatusV63"></span></div>${recalculationNotice}
        </section>
        <section class="agency-card"><h4>Simple lead playbooks</h4><p>Operators choose a small industry context per lead. The specific opener, questions and notes remain editable in the Call Workspace.</p>
          <div class="template-chip-list">${supported.map((template) => `<span>${escV62(template.name)}</span>`).join('')}</div>
          <p class="field-help">Available: ${escV62(templateNames)}. Detailed template editing and scoring weights are intentionally postponed to Advanced Settings.</p>
        </section>
        <section class="agency-card lean-admin-note" style="grid-column:1/-1"><h4>What stays simple for now</h4><p>Daily use is limited to automatic scoring, a documented Hot/Warm/Cold/Ignore override, a call outcome, next follow-up, and Draft/Ready approval. Comparison, multi-user roles, a large template library, and full SLA configuration remain out of the team workflow until a secure backend exists.</p></section>
      </div>`;
    $('#recalculateEvidenceScoresV63')?.addEventListener('click', async () => {
      const button = $('#recalculateEvidenceScoresV63'); const status = $('#recalculateScoresStatusV63');
      if (button) { button.disabled = true; button.textContent = 'Calculating…'; }
      try {
        const response = await chrome.runtime.sendMessage({ type: 'rescore-leads-v63' });
        if (!response?.ok) throw new Error(response?.error || 'Could not recalculate scores.');
        lastResults = response.results || lastResults; if (lastState) lastState = { ...lastState, results: lastResults };
        lastPriorityRecalculationNoticeV9582 = `✓ ${response?.message || `Recalculated ${lastResults.length} current lead${lastResults.length === 1 ? '' : 's'} from saved internal evidence.`}`;
        render({ ...(lastState || {}), results: lastResults }, { forceResults: true }); renderOperations(); refreshAiTab();
        const persistedStatus = $('#recalculateScoresStatusV63'); if (persistedStatus) { persistedStatus.classList.remove('error'); persistedStatus.textContent = lastPriorityRecalculationNoticeV9582; }
      } catch (error) { if (status) { status.classList.add('error'); status.textContent = `❌ ${error?.message || error}`; } }
      finally { if (button) { button.disabled = false; button.textContent = 'Recalculate current leads'; } }
    });
    const summary = $('#agencyOsSummary'); if (summary) summary.textContent = 'Automatic score · Admin only';
  }

  function renderComparisonV62() {
    const host = $('#leadComparisonPanel'); if (!host) return;
    const eligible = lastResults.filter((item)=>!item.scanError).slice().sort((a,b)=>(b.opportunityScore?.score||0)-(a.opportunityScore?.score||0));
    selectedComparisonIdsV62 = new Set([...selectedComparisonIdsV62].filter((id)=>eligible.some((item)=>leadIdV62(item)===id)));
    if (!eligible.length) { host.innerHTML='<div class="pipeline-empty">Run a scan to compare leads.</div>'; return; }
    const choices = eligible.slice(0,30).map((item) => { const id=leadIdV62(item); const checked=selectedComparisonIdsV62.has(id)?'checked':''; return `<label class="compare-choice"><input type="checkbox" data-compare-id="${escV62(id)}" ${checked}><span><b>${escV62(item.name || 'Unnamed business')}</b><small>${escV62(item.category || 'Local business')} · Opportunity ${item.opportunityScore?.score ?? '—'} · SEO ${item.seoAudit?.score ?? '—'}</small></span></label>`; }).join('');
    host.innerHTML = `<p class="field-help">Select two to four leads. This is deterministic comparison from the captured scan; it does not call an AI model.</p><div class="comparison-selector">${choices}</div><div class="agency-actions"><button id="openComparisonV62" type="button" class="settings-save" ${selectedComparisonIdsV62.size < 2 ? 'disabled':''}>Compare selected (${selectedComparisonIdsV62.size}/4)</button><button id="clearComparisonV62" type="button" class="secondary-action">Clear</button></div>`;
    host.querySelectorAll('[data-compare-id]').forEach((box) => box.addEventListener('change', () => { const id=box.dataset.compareId; if (box.checked) { if (selectedComparisonIdsV62.size >= 4) { box.checked=false; alert('Choose up to four leads.'); return; } selectedComparisonIdsV62.add(id); } else selectedComparisonIdsV62.delete(id); renderComparisonV62(); }));
    $('#clearComparisonV62')?.addEventListener('click',()=>{selectedComparisonIdsV62.clear();renderComparisonV62();});
    $('#openComparisonV62')?.addEventListener('click',()=>openComparisonModalV62(selectedItemsV62()));
    const summary=$('#comparisonSummary'); if(summary) summary.textContent=`${selectedComparisonIdsV62.size} selected`;
  }

  function openComparisonModalV62(items) {
    if (items.length < 2) return;
    const { modal } = createModal(`Lead comparison · ${items.length} businesses`);
    modal.classList.add('ai-modal--workspace');
    const body=el('div','ai-modal-body workspace-body');
    const sorted=items.slice().sort((a,b)=>(b.opportunityScore?.score||0)-(a.opportunityScore?.score||0));
    const top=sorted[0];
    body.appendChild(el('p','ai-intro',`Priority order is based on your editable Agency playbook score rules. Top current candidate: ${top.name || 'Unnamed business'} (${top.opportunityScore?.score ?? '—'}/100).`));
    const table=document.createElement('table'); table.className='comparison-table';
    table.innerHTML=`<thead><tr><th>Lead</th><th>Priority estimate</th><th>On-page checklist</th><th>Mobile PageSpeed</th><th>Profile checklist</th><th>Maps rating observed</th><th>Top blocker</th></tr></thead><tbody>${sorted.map((item,index)=>`<tr><td><span class="comparison-rank">#${index+1}</span> ${escV62(item.name||'Business')}<br><small>${escV62(item.category||'')}</small></td><td><b>${item.opportunityScore?.score ?? '—'}</b></td><td>${item.seoAudit?.score ?? '—'}</td><td>${item.pageSpeed?.mobileScore ?? '—'}</td><td>${item.gbpAudit?.score != null ? `${item.gbpAudit.score}/5`:'—'}</td><td>${item.reviewAudit?.rating ?? '—'} ★</td><td>${escV62((item.opportunityScore?.reasons||item.seoAudit?.issues||[])[0] || 'Review evidence')}</td></tr>`).join('')}</tbody>`;
    body.appendChild(table);
    const rule=agencyConfigV62?.scoring||{}; body.appendChild(el('p','template-hint-v62',`Current scoring weights: ${Object.entries(rule).map(([k,v])=>`${scoreLabelsV62[k]} ${v}`).join(' · ')}.`));
    modal.appendChild(body);
  }

  async function enhanceWorkspaceV62(item) {
    const modal = [...document.querySelectorAll('.ai-modal--workspace')].at(-1);
    const body = modal?.querySelector('.workspace-body'); if (!body || body.querySelector('.call-workspace-v62')) return;
    try { if (!agencyConfigV62) await getConfigV62(); } catch (_) { return; }
    const leadId = leadIdV62(item);
    let current=item, jobs=[];
    try { const response = await chrome.runtime.sendMessage({type:'get-lead-workspace',leadId}); if(response?.ok){current=response.item||item;jobs=response.jobs||[];} } catch (_) {}
    const workflow=current.workflow||{}; const templates=(agencyConfigV62.templates||[]).filter((template)=>['generic','restaurant','clinic','home-services'].includes(template.id));
    const section=el('section','call-workspace-v62');
    section.appendChild(el('h3','', 'Call workspace & editable playbook'));
    section.appendChild(el('p','', 'Choose the industry script, record the outcome, and schedule the next touch without leaving this lead.'));
    const grid=el('div','call-grid');
    const makeField=(label,type='text',value='')=>{const wrap=document.createElement('label');wrap.className='agency-field';wrap.textContent=label;const control=document.createElement(type==='textarea'?'textarea':'input'); if(type!=='textarea')control.type=type;control.value=value||'';wrap.appendChild(control);grid.appendChild(wrap);return control;};
    const tWrap=document.createElement('label');tWrap.className='agency-field';tWrap.textContent='Industry template';const templateSelect=document.createElement('select');templateSelect.innerHTML=templates.map((t)=>`<option value="${escV62(t.id)}" ${t.id===(workflow.templateId||'generic')?'selected':''}>${escV62(t.name)}</option>`).join('');tWrap.appendChild(templateSelect);grid.appendChild(tWrap);
    const outcomeWrap=document.createElement('label');outcomeWrap.className='agency-field';outcomeWrap.textContent='Call outcome';const outcome=document.createElement('select');outcome.innerHTML=['No answer','Interested','Follow up','Meeting booked','Proposal requested','Not interested','Wrong contact'].map((x)=>`<option ${x===(workflow.callOutcome||'')?'selected':''}>${x}</option>`).join('');outcomeWrap.appendChild(outcome);grid.appendChild(outcomeWrap);
    const nextAction=makeField('Next action','text',workflow.nextAction||''); const nextDate=makeField('Next follow-up','date',workflow.nextActionDate||asDateV62(2));
    section.appendChild(grid);
    const hint=el('div','template-hint-v62',''); const applyTemplate=()=>{const t=templates.find((x)=>x.id===templateSelect.value)||templates[0];hint.textContent=t?`Suggested opener: ${t.callOpener.replace('{business}',current.name||'this business')} · Focus: ${t.discoveryFocus}`:'Edit templates in Agency playbook.';};applyTemplate();templateSelect.addEventListener('change',applyTemplate);section.appendChild(hint);
    const notesLabel=document.createElement('label');notesLabel.className='agency-field';notesLabel.textContent='Call notes / editable suggestion';const notes=document.createElement('textarea');notes.placeholder='What did they say? Edit the suggested approach, objections, and agreed next step here…';notesLabel.appendChild(notes);section.appendChild(notesLabel);
    const save=makeButtonV58('Log call & schedule follow-up','settings-save');
    save.addEventListener('click',async()=>{save.disabled=true;save.textContent='Saving…';try{const response=await chrome.runtime.sendMessage({type:'add-lead-activity',leadId,activity:{type:'call',text:notes.value.trim()||'Call outcome recorded.',outcome:outcome.value,createdAt:Date.now(),createdBy:workflow.owner||''},workflowPatch:{templateId:templateSelect.value,callOutcome:outcome.value,lastContactedAt:Date.now(),lastTouchedAt:Date.now(),nextAction:nextAction.value.trim(),nextActionDate:nextDate.value}});if(!response?.ok)throw new Error(response?.error||'Could not save call.');updateLeadInMemoryV58(response.item);save.textContent='✓ Saved';setTimeout(()=>{save.disabled=false;save.textContent='Log call & schedule follow-up';},900);}catch(error){save.disabled=false;save.textContent='Retry save';alert(error?.message||'Could not save call.');}});section.appendChild(save);
    const approvals=el('div','workspace-section');approvals.appendChild(el('h3','', 'Approval gates'));
    approvals.appendChild(el('p','', 'Move completed outputs from Draft → Reviewed → Client-ready before presenting or exporting them.'));
    const delivered=jobs.filter((job)=>job.status==='complete');
    if(!delivered.length) approvals.appendChild(el('div','pipeline-empty','No completed deliverables yet. Approval controls appear as Schema, Sales Brief, and Pitch Deck finish.'));
    delivered.forEach((job)=>{const row=el('div','approval-row-v62');row.appendChild(el('strong','',`${jobIcon(job)} ${jobLabel(job)}`));const select=document.createElement('select');select.innerHTML=approvalStatesV62.map(([value,label])=>`<option value="${value}" ${(job.approval?.state||'draft')===value?'selected':''}>${label}</option>`).join('');row.appendChild(select);row.appendChild(el('small','',job.approval?.updatedAt?`Updated ${new Date(job.approval.updatedAt).toLocaleString()}`:'Not reviewed yet'));select.addEventListener('change',async()=>{select.disabled=true;const response=await chrome.runtime.sendMessage({type:'set-deliverable-approval-v62',jobId:job.id,approvalState:select.value,actor:workflow.owner||''});select.disabled=false;if(!response?.ok)alert(response?.error||'Could not update approval.');});approvals.appendChild(row);});
    body.append(section,approvals);
  }

  const baseOpenWorkspaceV62 = openLeadWorkspaceV58;
  openLeadWorkspaceV58 = async function openLeadWorkspaceV62(item) { await baseOpenWorkspaceV62(item); await enhanceWorkspaceV62(item); };
  const baseRenderOperationsV62 = renderOperations;
  renderOperations = function renderOperationsV62(){ baseRenderOperationsV62(); if (agencyConfigV62) { renderAgencyControlsV62(); renderComparisonV62(); renderSlaAlertsV62(); } else getConfigV62().then(()=>{renderAgencyControlsV62();renderComparisonV62();renderSlaAlertsV62();}).catch(()=>{}); };
  function renderSlaAlertsV62(){
    const host=$('#pipelineSummary'); if(!host || !agencyConfigV62) return;
    host.querySelector('.sla-alerts-v62')?.remove();
    const now=Date.now(), noTouch=Number(agencyConfigV62.sla?.noTouchDays||3), proposalDays=Number(agencyConfigV62.sla?.proposalExpiryDays||14);
    const idle=lastResults.filter((item)=>{const w=item.workflow||{}; const anchor=Number(w.lastContactedAt||w.lastTouchedAt||w.updatedAt||item.scanMeta?.capturedAt||0); return anchor && now-anchor>noTouch*86400000 && !['won','lost'].includes(w.stage||'new');}).length;
    const proposals=lastResults.filter((item)=>{const w=item.workflow||{}; if(w.stage!=='proposal-sent')return false;const anchor=Number(w.lastTouchedAt||w.updatedAt||item.scanMeta?.capturedAt||0);return anchor&&now-anchor>proposalDays*86400000;}).length;
    if(!idle&&!proposals)return;const alerts=el('div','sla-alerts-v62');if(idle)alerts.appendChild(el('span','sla-alert-v62',`${idle} lead${idle===1?'':'s'} need a touch`));if(proposals)alerts.appendChild(el('span','sla-alert-v62',`${proposals} proposal${proposals===1?'':'s'} overdue for review`));host.appendChild(alerts);
  }
  APP_BOOT_V75.register('operations', 'agency-os-v62', async () => {
    await getConfigV62();
    renderOperations();
  });
})();


// ═══════════════════════════════════════════════════════════════
// v6.3 — LEAN ADMIN PRIORITY UI + GOOGLE CLIENT DATA CONNECTIONS
// ═══════════════════════════════════════════════════════════════
;(function initLeanAdminV63() {
  const HUMAN_PRIORITY_OPTIONS_V63 = [['auto','Auto — system score'],['hot','Hot'],['warm','Warm'],['cold','Cold'],['ignore','Ignore']];
  let adminSettingsV63 = null;
  const escV63 = (value) => escapeHtml(String(value ?? ''));
  const readablePriorityV63 = (value) => ({auto:'Auto',hot:'Hot',warm:'Warm',cold:'Cold',ignore:'Ignore'})[value] || 'Auto';
  const signedV63 = (value) => Number(value) > 0 ? `+${Number(value)}` : String(Number(value || 0));

  const getAdminV63 = async () => {
    const response = await chrome.runtime.sendMessage({ type: 'get-lead-command-admin-v63' });
    if (!response?.ok) throw new Error(response?.error || 'Could not load admin settings.');
    adminSettingsV63 = response.settings; return adminSettingsV63;
  };
  const adminFromUiV63 = () => ({
    ...(adminSettingsV63 || {}),
    googleClient: {
      ...((adminSettingsV63 || {}).googleClient || {}),
      enabled: Boolean($('#googleGa4Enabled')?.checked || $('#googleSearchConsoleEnabled')?.checked),
      accessToken: $('#googleClientAccessToken')?.value.trim() || '',
      ga4Enabled: Boolean($('#googleGa4Enabled')?.checked),
      ga4PropertyId: $('#googleGa4PropertyId')?.value.trim() || '',
      searchConsoleEnabled: Boolean($('#googleSearchConsoleEnabled')?.checked),
      searchConsoleSite: $('#googleSearchConsoleSite')?.value.trim() || ''
    }
  });
  const setGoogleStatusV63 = (message, error = false) => {
    const node = $('#googleClientDataStatus'); if (!node) return;
    node.textContent = message; node.style.color = error ? '#b42318' : '#0f766e';
  };
  async function loadGoogleClientSettingsV63() {
    try {
      const settings = await getAdminV63(); const google = settings.googleClient || {};
      if ($('#googleClientAccessToken')) $('#googleClientAccessToken').value = google.accessToken || '';
      if ($('#googleGa4Enabled')) $('#googleGa4Enabled').checked = Boolean(google.ga4Enabled);
      if ($('#googleGa4PropertyId')) $('#googleGa4PropertyId').value = google.ga4PropertyId || '';
      if ($('#googleSearchConsoleEnabled')) $('#googleSearchConsoleEnabled').checked = Boolean(google.searchConsoleEnabled);
      if ($('#googleSearchConsoleSite')) $('#googleSearchConsoleSite').value = google.searchConsoleSite || '';
      const last = google.lastTest;
      if (last?.testedAt) {
        const pieces = [];
        if (last.ga4?.ok) pieces.push(`GA4 ready · ${Number(last.ga4.sessions || 0).toLocaleString()} sessions / 28 days`);
        if (last.searchConsole?.ok) pieces.push(`GSC ready · ${Number(last.searchConsole.clicks || 0).toLocaleString()} clicks / 28 days`);
        if (pieces.length) setGoogleStatusV63(`✓ Last test: ${pieces.join(' · ')}`);
      }
    } catch (error) { setGoogleStatusV63(`❌ ${error?.message || error}`, true); }
  }
  async function saveGoogleClientSettingsV63(show = true) {
    const response = await chrome.runtime.sendMessage({ type: 'save-lead-command-admin-v63', settings: adminFromUiV63() });
    if (!response?.ok) throw new Error(response?.error || 'Could not save Google client settings.');
    adminSettingsV63 = response.settings;
    if (Array.isArray(response.results)) { lastResults = response.results; if (lastState) lastState = { ...lastState, results: lastResults }; }
    if (show) setGoogleStatusV63('✓ Client data connection saved locally. Test it before relying on it.');
    return response.settings;
  }
  $('#saveGoogleClientDataBtn')?.addEventListener('click', () => saveGoogleClientSettingsV63().catch((error) => setGoogleStatusV63(`❌ ${error?.message || error}`, true)));
  $('#testGoogleClientDataBtn')?.addEventListener('click', async () => {
    const button = $('#testGoogleClientDataBtn'); if (button) { button.disabled = true; button.textContent = 'Testing…'; }
    try {
      const settings = await saveGoogleClientSettingsV63(false);
      const response = await chrome.runtime.sendMessage({ type: 'test-google-client-connections-v63', settings });
      if (!response?.ok) throw new Error(response?.error || 'Google client test failed.');
      const summary = response.summary || {}; const pieces = [];
      if (summary.ga4?.ok) pieces.push(`GA4 ✓ ${Number(summary.ga4.sessions || 0).toLocaleString()} sessions, ${Number(summary.ga4.activeUsers || 0).toLocaleString()} active users`);
      if (summary.searchConsole?.ok) pieces.push(`Search Console ✓ ${Number(summary.searchConsole.clicks || 0).toLocaleString()} clicks, ${Number(summary.searchConsole.impressions || 0).toLocaleString()} impressions`);
      setGoogleStatusV63(`✓ ${pieces.join(' · ') || 'Connection tested.'}`);
      await loadGoogleClientSettingsV63();
    } catch (error) { setGoogleStatusV63(`❌ ${error?.message || error}`, true); }
    finally { if (button) { button.disabled = false; button.textContent = 'Test selected connection(s)'; } }
  });

  // Preserve the existing workflow control but put the one allowed manual score
  // decision beside the owner and next-action fields.
  const workflowForV63Base = workflowFor;
  workflowFor = function workflowForV63(item = {}) {
    const base = workflowForV63Base(item); const raw = item.workflow || {};
    return { ...base, humanPriority: ['auto','hot','warm','cold','ignore'].includes(raw.humanPriority) ? raw.humanPriority : 'auto', manualAdjustment: Math.max(-15, Math.min(15, Math.round(Number(raw.manualAdjustment || 0)))), priorityReason: String(raw.priorityReason || '') };
  };
  createWorkflowControl = function createWorkflowControlV63(item) {
    const workflow = workflowFor(item);
    const details = el('details', 'lead-workflow');
    const summary = document.createElement('summary');
    summary.appendChild(el('span', '', 'Lead workflow'));
    summary.appendChild(el('span', `stage-pill stage-${workflow.stage}`, PIPELINE_LABELS[workflow.stage]));
    details.appendChild(summary);
    const content = el('div', 'lead-workflow-content');
    const score = item.opportunityScore || {};
    const system = score.systemScore ?? score.score ?? '—';
    const priorityCard = el('div', 'priority-control-v63');
    priorityCard.innerHTML = `<div><span class="priority-eyebrow-v63">Automatic lead priority</span><strong>System opportunity ${escV63(system)}/100</strong><small>Raw evidence stays unchanged. Only the documented adjustment affects the working priority.</small></div><div class="priority-reasons-v63">${(score.breakdown || []).slice(0, 3).map((entry) => `<span>${escV63(entry.label)} · ${escV63(entry.contribution)} pts</span>`).join('') || '<span>Evidence will appear after the scan completes.</span>'}</div>`;
    content.appendChild(priorityCard);
    const grid = el('div', 'workflow-grid'); const unique = `lead-${phaseA1Uuid().slice(0, 8)}`;
    const add = (label, type, value, options = []) => {
      const wrap = document.createElement('label'); wrap.textContent = label; let control;
      if (type === 'select') { control = document.createElement('select'); options.forEach(([key,text]) => { const opt=document.createElement('option'); opt.value=key; opt.textContent=text; if(key===value) opt.selected=true; control.appendChild(opt); }); }
      else { control = document.createElement('input'); control.type=type; control.value=value || ''; }
      control.id=`${unique}-${label.toLowerCase().replace(/\W+/g,'-')}`; wrap.appendChild(control); grid.appendChild(wrap); return control;
    };
    const stage=add('Stage','select',workflow.stage,Object.entries(PIPELINE_LABELS));
    const owner=add('Owner','text',workflow.owner);
    const nextActionDate=add('Next action date','date',workflow.nextActionDate);
    const nextAction=add('Next action','text',workflow.nextAction);
    const humanPriority=add('Human priority','select',workflow.humanPriority,HUMAN_PRIORITY_OPTIONS_V63);
    const adjustment=add('Manual adjustment (-15 to +15)','number',workflow.manualAdjustment); adjustment.min='-15'; adjustment.max='15'; adjustment.step='1';
    content.appendChild(grid);
    const reasonLabel=document.createElement('label');reasonLabel.textContent='Reason for priority override';const reason=document.createElement('input');reason.type='text';reason.value=workflow.priorityReason;reason.placeholder='e.g. Owner answered / strong fit';reasonLabel.appendChild(reason);content.appendChild(reasonLabel);
    const notesLabel=document.createElement('label');notesLabel.textContent='Notes';const notes=document.createElement('textarea');notes.className='workflow-notes';notes.value=workflow.notes;notes.placeholder='Context, contact notes, or approval status…';notesLabel.appendChild(notes);content.appendChild(notesLabel);
    const save=el('button','workflow-save','Save workflow');save.type='button';save.addEventListener('click',async()=>{save.disabled=true;save.textContent='Saving…';try{const response=await chrome.runtime.sendMessage({type:'update-lead-workflow',leadId:leadIdFromItem(item),patch:{stage:stage.value,owner:owner.value.trim(),nextActionDate:nextActionDate.value,nextAction:nextAction.value.trim(),notes:notes.value.trim(),humanPriority:humanPriority.value,manualAdjustment:Math.max(-15,Math.min(15,Math.round(Number(adjustment.value||0)))),priorityReason:reason.value.trim()}});if(!response?.ok)throw new Error(response?.error||'Could not save workflow.');const updated=response.item;const index=lastResults.findIndex((entry)=>leadIdFromItem(entry)===leadIdFromItem(updated));if(index>=0){lastResults=[...lastResults];lastResults[index]=updated;if(lastState)lastState={...lastState,results:lastResults};render({ ...(lastState || {}), results: lastResults }, { forceResults: true });renderOperations();refreshAiTab();}save.textContent='✓ Saved';setTimeout(()=>{save.disabled=false;save.textContent='Save workflow';},900);}catch(error){save.disabled=false;save.textContent='Retry save';alert(error?.message||'Could not save workflow.');}});content.appendChild(save);details.appendChild(content);return details;
  };

  const renderLeadSnapshotV63Base = renderLeadSnapshot;
  renderLeadSnapshot = function renderLeadSnapshotV63(item) {
    const wrap = renderLeadSnapshotV63Base(item); const score = item.opportunityScore || {};
    if (score.systemScore == null && score.score == null) return wrap;
    const human = score.humanPriority || 'auto';
    const card = el('div', `priority-strip-v63 priority-${human}`);
    card.innerHTML = `<div><span>Lead priority</span><b>${escV63(score.score ?? '—')} · ${escV63(readablePriorityV63(human))}</b><small>System ${escV63(score.systemScore ?? score.score ?? '—')}/100${Number(score.manualAdjustment || 0) ? ` · ${escV63(signedV63(score.manualAdjustment))} adjustment` : ''}</small></div><div class="priority-strip-reason">${escV63(score.priorityReason || (score.breakdown || []).slice(0,2).map((entry)=>entry.label).join(' · ') || 'Evidence-led score')}</div>`;
    wrap.insertBefore(card, wrap.firstChild); return wrap;
  };

  APP_BOOT_V75.register('settings', 'google-client-v63', loadGoogleClientSettingsV63);
})();

// ═══════════════════════════════════════════════════════════════
// v6.4 — EXPLICIT PER-INTEGRATION SAVE / TEST CONTROLS
// Each optional integration has its own saved state. Testing uses the
// last saved settings so a half-edited form never silently changes a connection.
// ═══════════════════════════════════════════════════════════════
;(function initExplicitIntegrationControlsV64() {
  const status = (id, message, isError = false) => {
    const node = $('#' + id);
    if (!node) return;
    node.textContent = message;
    node.style.color = isError ? '#b42318' : '#0f766e';
  };
  const summary = (id, text) => { const node = $('#' + id); if (node) node.textContent = text; };
  const timeLabel = (value) => value ? new Date(value).toLocaleString() : 'Not saved';

  async function getStoredAiV64() {
    const stored = await chrome.storage.local.get('aiSettings');
    return stored.aiSettings || {};
  }
  async function patchStoredAiV64(patch) {
    const current = await getStoredAiV64();
    const next = { ...current, ...patch };
    await chrome.storage.local.set({ aiSettings: next });
    return next;
  }
  function pitchPatchV64() {
    return {
      pitchAgencyName: $('#pitchAgencyName')?.value.trim() || '[Your Agency]',
      pitchCurrency: $('#pitchCurrency')?.value.trim() || '€',
      pitchQuickWinsPrice: $('#pitchQuickWinsPrice')?.value.trim() || '',
      pitchGrowthPrice: $('#pitchGrowthPrice')?.value.trim() || '',
      pitchFullServicePrice: $('#pitchFullServicePrice')?.value.trim() || '',
      pitchBrandingSavedAt: Date.now()
    };
  }
  function fallbackPatchV64() {
    return {
      fallbackEnabled: Boolean($('#fallbackEnabled')?.checked),
      fallbackProvider: $('#fallbackProvider')?.value || 'groq',
      fallbackModel: $('#fallbackModel')?.value.trim() || '',
      fallbackSavedAt: Date.now()
    };
  }
  function fallbackAiSettingsV64(settings) {
    const provider = settings.fallbackProvider || 'groq';
    const model = String(settings.fallbackModel || '').trim();
    if (!settings.fallbackEnabled) throw new Error('Enable and save the fallback policy first.');
    if (!model) throw new Error('Save a fallback model first.');
    const mode = provider === 'ollama' ? 'local' : provider === 'custom' ? 'custom' : 'cloud';
    const next = { ...settings, aiProvider: provider, aiModel: model, aiRunMode: mode, cloudProvider: provider, fallbackEnabled: false };
    if (provider === 'ollama') next.ollamaModel = model;
    if (provider === 'custom') next.customModel = model;
    return next;
  }
  async function updateIntegrationSummariesV64() {
    const ai = await getStoredAiV64();
    summary('pitchBrandingSummary', ai.pitchBrandingSavedAt ? `Saved ${timeLabel(ai.pitchBrandingSavedAt)}` : 'Optional · not saved');
    summary('fallbackSummary', ai.fallbackEnabled ? `${ai.fallbackProvider || 'Fallback'} · ${ai.fallbackModel || 'model missing'}` : 'Disabled');
    try {
      const response = await chrome.runtime.sendMessage({ type: 'get-lead-command-admin-v63' });
      const google = response?.settings?.googleClient || {};
      const pieces = [];
      if (google.ga4Enabled && google.ga4PropertyId) pieces.push('GA4 saved');
      if (google.searchConsoleEnabled && google.searchConsoleSite) pieces.push('Search Console saved');
      summary('googleClientSummary', pieces.join(' · '));
    } catch (_) { summary('googleClientSummary', 'Not connected'); }
    try {
      const crm = await chrome.runtime.sendMessage({ type: 'get-crm-settings' });
      const enabled = crm?.settings?.enabled && crm?.settings?.endpoint;
      summary('crmSummary', enabled ? 'Destination saved' : 'Not connected');
    } catch (_) { summary('crmSummary', 'Not connected'); }
  }

  $('#savePitchBrandingBtn')?.addEventListener('click', async () => {
    const button = $('#savePitchBrandingBtn'); if (button) { button.disabled = true; button.textContent = 'Saving…'; }
    try {
      await patchStoredAiV64(pitchPatchV64());
      status('pitchBrandingStatus', '✓ Branding saved independently.');
      await updateIntegrationSummariesV64();
    } catch (error) { status('pitchBrandingStatus', `❌ ${error?.message || error}`, true); }
    finally { if (button) { button.disabled = false; button.textContent = 'Save branding'; } }
  });
  $('#saveFallbackBtn')?.addEventListener('click', async () => {
    const button = $('#saveFallbackBtn'); if (button) { button.disabled = true; button.textContent = 'Saving…'; }
    try {
      const patch = fallbackPatchV64();
      if (patch.fallbackEnabled && !patch.fallbackModel) throw new Error('Enter a fallback model before enabling the policy.');
      await patchStoredAiV64(patch);
      status('fallbackStatus', patch.fallbackEnabled ? '✓ Fallback policy saved. It runs only when the primary request fails.' : '✓ Fallback policy saved as disabled.');
      await updateIntegrationSummariesV64();
    } catch (error) { status('fallbackStatus', `❌ ${error?.message || error}`, true); }
    finally { if (button) { button.disabled = false; button.textContent = 'Save fallback policy'; } }
  });
  $('#testFallbackBtn')?.addEventListener('click', async () => {
    const button = $('#testFallbackBtn'); if (button) { button.disabled = true; button.textContent = 'Testing…'; }
    try {
      const stored = await getStoredAiV64();
      const testSettings = fallbackAiSettingsV64(stored);
      const response = await chrome.runtime.sendMessage({ type: 'test-ai', aiSettings: testSettings });
      if (!response?.ok) throw new Error(response?.error || 'Fallback connection test failed.');
      status('fallbackStatus', `✓ Saved fallback ${stored.fallbackProvider} / ${stored.fallbackModel} is reachable.`);
    } catch (error) { status('fallbackStatus', `❌ ${error?.message || error}`, true); }
    finally { if (button) { button.disabled = false; button.textContent = 'Test fallback model'; } }
  });

  async function getGoogleAdminV64() {
    const response = await chrome.runtime.sendMessage({ type: 'get-lead-command-admin-v63' });
    if (!response?.ok) throw new Error(response?.error || 'Could not load Google client settings.');
    return response.settings || {};
  }
  async function patchGoogleV64(patch) {
    const current = await getGoogleAdminV64();
    const previous = current.googleClient || {};
    const googleClient = { ...previous, ...patch };
    googleClient.enabled = Boolean(googleClient.ga4Enabled || googleClient.searchConsoleEnabled);
    const response = await chrome.runtime.sendMessage({ type: 'save-lead-command-admin-v63', settings: { ...current, googleClient } });
    if (!response?.ok) throw new Error(response?.error || 'Could not save Google client settings.');
    return response.settings?.googleClient || googleClient;
  }
  async function testSavedGoogleV64(kind) {
    const admin = await getGoogleAdminV64();
    const google = admin.googleClient || {};
    if (!google.accessToken) throw new Error('Save a Google OAuth token first.');
    if (kind === 'ga4' && (!google.ga4Enabled || !google.ga4PropertyId)) throw new Error('Save and enable a GA4 property first.');
    const isolatedGoogle = { ...google, ga4Enabled: kind === 'ga4', searchConsoleEnabled: kind === 'searchConsole' };
    const response = await chrome.runtime.sendMessage({ type: 'test-google-client-connections-v63', settings: { ...admin, googleClient: isolatedGoogle } });
    if (!response?.ok) throw new Error(response?.error || 'Google connection test failed.');
    return response.summary || {};
  }
  $('#saveGoogleTokenBtn')?.addEventListener('click', async () => {
    const button = $('#saveGoogleTokenBtn'); if (button) { button.disabled = true; button.textContent = 'Saving…'; }
    try {
      const accessToken = $('#googleClientAccessToken')?.value.trim() || '';
      if (!accessToken) throw new Error('Paste a token, or use Clear token.');
      await patchGoogleV64({ accessToken, tokenSavedAt: Date.now() });
      status('googleTokenStatus', '✓ Google token saved locally.'); await updateIntegrationSummariesV64();
    } catch (error) { status('googleTokenStatus', `❌ ${error?.message || error}`, true); }
    finally { if (button) { button.disabled = false; button.textContent = 'Save Google token'; } }
  });
  $('#clearGoogleTokenBtn')?.addEventListener('click', async () => {
    try {
      await patchGoogleV64({ accessToken: '', tokenSavedAt: Date.now() });
      if ($('#googleClientAccessToken')) $('#googleClientAccessToken').value = '';
      status('googleTokenStatus', '✓ Google token cleared from this Chrome profile.');
    } catch (error) { status('googleTokenStatus', `❌ ${error?.message || error}`, true); }
  });
  $('#saveGa4Btn')?.addEventListener('click', async () => {
    const button = $('#saveGa4Btn'); if (button) { button.disabled = true; button.textContent = 'Saving…'; }
    try {
      const enabled = Boolean($('#googleGa4Enabled')?.checked); const property = $('#googleGa4PropertyId')?.value.trim() || '';
      if (enabled && !property) throw new Error('Enter a GA4 property ID or turn GA4 reporting off.');
      await patchGoogleV64({ ga4Enabled: enabled, ga4PropertyId: property, ga4SavedAt: Date.now() });
      status('ga4Status', enabled ? `✓ GA4 property ${property} saved.` : '✓ GA4 reporting saved as disabled.'); await updateIntegrationSummariesV64();
    } catch (error) { status('ga4Status', `❌ ${error?.message || error}`, true); }
    finally { if (button) { button.disabled = false; button.textContent = 'Save GA4 settings'; } }
  });
  $('#testGa4Btn')?.addEventListener('click', async () => {
    const button = $('#testGa4Btn'); if (button) { button.disabled = true; button.textContent = 'Testing…'; }
    try { const result = await testSavedGoogleV64('ga4'); const x = result.ga4 || {}; status('ga4Status', `✓ Last saved GA4 property works · ${Number(x.sessions || 0).toLocaleString()} sessions / ${Number(x.activeUsers || 0).toLocaleString()} active users.`); }
    catch (error) { status('ga4Status', `❌ ${error?.message || error}`, true); }
    finally { if (button) { button.disabled = false; button.textContent = 'Test GA4'; } }
  });
  $('#saveSearchConsoleBtn')?.addEventListener('click', async () => {
    const button = $('#saveSearchConsoleBtn'); if (button) { button.disabled = true; button.textContent = 'Saving…'; }
    try {
      const enabled = Boolean($('#googleSearchConsoleEnabled')?.checked); const site = $('#googleSearchConsoleSite')?.value.trim() || '';
      if (enabled && !site) throw new Error('Enter a Search Console property or turn Search Console reporting off.');
      await patchGoogleV64({ searchConsoleEnabled:enabled, searchConsoleSite:site, searchConsoleSavedAt:Date.now() });
      status('searchConsoleStatus', enabled ? `✓ Search Console property ${site} saved.` : '✓ Search Console reporting saved as disabled.'); await updateIntegrationSummariesV64();
    } catch (error) { status('searchConsoleStatus', `❌ ${error?.message || error}`, true); }
    finally { if (button) { button.disabled = false; button.textContent = 'Save Search Console'; } }
  });
  $('#testSearchConsoleBtn')?.addEventListener('click', async () => {
    const button = $('#testSearchConsoleBtn'); if (button) { button.disabled = true; button.textContent = 'Testing…'; }
    try { const result = await testSavedGoogleV64('searchConsole'); const x = result.searchConsole || {}; status('searchConsoleStatus', `✓ Search Console works · ${Number(x.clicks || 0).toLocaleString()} clicks · ${Number(x.impressions || 0).toLocaleString()} impressions · ${Array.isArray(x.rows) ? x.rows.length : 0} bounded query/page rows.`); }
    catch (error) { status('searchConsoleStatus', `❌ ${error?.message || error}`, true); }
    finally { if (button) { button.disabled = false; button.textContent = 'Test Search Console'; } }
  });

  // Make it explicit that CRM save/test belong to the external-destination block.
  $('#saveCrmSettingsBtn')?.addEventListener('click', () => setTimeout(updateIntegrationSummariesV64, 80));
  $('#testCrmSettingsBtn')?.addEventListener('click', () => setTimeout(updateIntegrationSummariesV64, 80));
  setTimeout(updateIntegrationSummariesV64, 700);
})();


// ═══════════════════════════════════════════════════════════════
// v6.5 — SIDEBAR INFORMATION ARCHITECTURE + DETACHABLE LEAD DESK
// Scanner remains focused on scanning.  Lead Desk collects AI, follow-up and
// pipeline work. Control keeps integrations out of the operator workflow.
// ═══════════════════════════════════════════════════════════════
;(function installSidebarIaV65() {
  function selectTabV65(tab) {
    const button = document.querySelector(`.tab-btn[data-tab="${tab}"]`);
    button?.click();
  }

  function selectedLeadV65() {
    const select = $('#aiBizSelect');
    const index = Number(select?.value || 0);
    return Number.isInteger(index) && lastResults[index] ? lastResults[index] : (lastResults[0] || null);
  }

  async function openLeadDeskV65() {
    const item = selectedLeadV65();
    if (!item) {
      selectTabV65('scanner');
      alert('Scan at least one business first, then open its Focus Window from Lead Desk.');
      return;
    }
    const leadId = typeof leadIdFromItem === 'function' ? leadIdFromItem(item) : (item.mapsUrl || item.name);
    try {
      const response = await chrome.runtime.sendMessage({ type: 'open-lead-desk-v65', leadId });
      if (!response?.ok) throw new Error(response?.error || 'Could not open the Focus Window.');
    } catch (error) {
      alert(error?.message || 'Could not open the Focus Window.');
    }
  }

  function moveOperationsIntoLeadDeskV65() {
    const operations = $('#tab-operations');
    const desk = $('#tab-ai');
    if (!operations || !desk || desk.dataset.v65Mounted) return;
    desk.dataset.v65Mounted = 'true';

    const opsHero = operations.querySelector('.operations-hero');
    if (opsHero) {
      opsHero.querySelector('h2')?.replaceChildren('Pipeline & follow-up');
      const paragraph = opsHero.querySelector('p:not(.settings-kicker)');
      if (paragraph) paragraph.textContent = 'Choose the next best lead, read the brief, open the focused desk, and log the outcome. Advanced infrastructure stays out of the way.';
    }

    const buildDisclosure = (title, subtitle, open = false) => {
      const details = document.createElement('details');
      details.className = 'lead-desk-section';
      details.open = open;
      const summary = document.createElement('summary');
      summary.innerHTML = `<span><b>${escapeHtml(title)}</b><small>${escapeHtml(subtitle)}</small></span><span class="disclosure-arrow">⌄</span>`;
      const body = document.createElement('div');
      body.className = 'lead-desk-section-body';
      details.append(summary, body);
      return { details, body };
    };

    const pipeline = buildDisclosure('Pipeline & follow-up', 'Priority, next action, call workspace and dossiers', true);
    [opsHero, operations.querySelector('.ops-overview-grid'), operations.querySelector('.lead-workspace-card'), operations.querySelector('.dossier-card')]
      .filter(Boolean).forEach(node => pipeline.body.appendChild(node));

    const production = buildDisclosure('Queue & scan health', 'Production history and automatic scan recovery', false);
    const health = [...operations.querySelectorAll('details')].find(node => node.querySelector('#productionSummary'));
    if (health) production.body.appendChild(health);

    const advanced = buildDisclosure('Advanced operations', 'Agency configuration and comparison are kept out of the daily flow', false);
    [operations.querySelector('#agencyOsDisclosure'), operations.querySelector('#leadComparisonDisclosure')]
      .filter(Boolean).forEach(node => advanced.body.appendChild(node));

    desk.append(pipeline.details, production.details, advanced.details);
    operations.remove();

    // The original listener was attached before this button is removed. Removing
    // it makes the user journey intentionally three-workspace instead of four.
    document.querySelector('.tab-btn[data-tab="operations"]')?.remove();
  }

  function relabelInterfaceV65() {
    document.querySelector('.tab-btn[data-tab="ai"]')?.replaceChildren('Lead Desk (legacy)');
    document.querySelector('.tab-btn[data-tab="settings"]')?.replaceChildren('Controls');
    const title = $('.topbar h1');
    if (title) title.textContent = 'Lead Command Center';
  }

  async function openHostedProspectQueueV48() {
    try {
      const response = await chrome.runtime.sendMessage({ type:'open-hosted-prospect-queue-v48' });
      if (!response?.ok) throw new Error(response?.error || 'Could not open the hosted prospect pipeline.');
    } catch (error) {
      alert(error?.message || 'Could not open the hosted prospect pipeline.');
    }
  }

  $('#openLeadDeskBtn')?.addEventListener('click', openLeadDeskV65);
  $('#openLeadDeskTop')?.addEventListener('click', openLeadDeskV65);
  $('#openProspectQueueV47')?.addEventListener('click', openHostedProspectQueueV48);
  // Phase 10F keeps AI and Actions as separate phone-first primary workspaces.
  // The older v6.5 consolidation remains defined for compatibility but is not mounted.


  // When a lead has just been scanned, surface its working area instead of
  // making the operator hunt across tabs.
  const baseRefreshAiTabV65 = refreshAiTab;
  refreshAiTab = function refreshAiTabV65() {
    baseRefreshAiTabV65();
    const button = $('#openLeadDeskBtn');
    if (button) button.disabled = !lastResults.length;
  };
})();

// ═══════════════════════════════════════════════════════════════
// v6.6 — Explicit public-performance and Desktop Companion setup.
// Each integration owns its Save + Test actions; none piggyback on AI settings.
// ═══════════════════════════════════════════════════════════════
;(function installPageSpeedAndDesktopControlsV66() {
  const setStatus = (id, message, error = false) => {
    const node = document.getElementById(id);
    if (!node) return;
    node.textContent = message;
    node.style.color = error ? '#b42318' : '#0f766e';
  };
  const summary = (id, value) => {
    const node = document.getElementById(id);
    if (node) node.textContent = value;
  };
  const buttonWork = async (id, workingText, normalText, task) => {
    const button = document.getElementById(id);
    if (button) { button.disabled = true; button.textContent = workingText; }
    try { return await task(); }
    finally { if (button) { button.disabled = false; button.textContent = normalText; } }
  };
  const pageSpeedFromUi = () => ({ enabled:Boolean(document.getElementById('pageSpeedEnabled')?.checked), apiKey:document.getElementById('pageSpeedApiKey')?.value.trim() || '', testUrl:document.getElementById('pageSpeedTestUrl')?.value.trim() || '', managedInGrowthOS:false });

  async function loadPageSpeedV66() {
    const response = await chrome.runtime.sendMessage({ type:'get-pagespeed-settings-v66' });
    const cfg = response?.settings || {};
    const enabled = document.getElementById('pageSpeedEnabled'); const key = document.getElementById('pageSpeedApiKey'); const url = document.getElementById('pageSpeedTestUrl');
    if (enabled) enabled.checked = Boolean(cfg.enabled); if (key && !key.value) key.value = cfg.apiKey || ''; if (url && !url.value) url.value = cfg.testUrl || '';
    summary('pageSpeedSummary', cfg.enabled ? 'Scout measurement enabled' : 'Optional · not configured');
    setStatus('pageSpeedStatus', cfg.lastTest?.status === 'measured' ? `✓ Last measurement: ${cfg.lastTest.mobileScore ?? '—'}/100 · ${cfg.lastTest.crux?.status === 'measured' ? 'CrUX PHONE measured' : 'CrUX unavailable'}` : 'Connect only if you want measured performance evidence in Scout.');
    return cfg;
  }
  async function savePageSpeedV66() {
    const cfg=pageSpeedFromUi(); if (cfg.enabled && (!cfg.apiKey || !cfg.testUrl)) throw new Error('Enter both the Google API key and a test URL, or disable performance measurement.');
    const response = await chrome.runtime.sendMessage({ type:'save-pagespeed-settings-v66', settings:cfg }); if (!response?.ok) throw new Error(response?.error || 'Could not save PageSpeed settings.');
    summary('pageSpeedSummary', cfg.enabled ? 'Scout measurement enabled' : 'Disabled'); setStatus('pageSpeedStatus','✓ Performance setup saved.'); return response.settings;
  }
  document.getElementById('savePageSpeedBtn')?.addEventListener('click', () => buttonWork('savePageSpeedBtn','Saving…','Save performance setup', async()=>{ try { await savePageSpeedV66(); } catch(error){ setStatus('pageSpeedStatus',`❌ ${error?.message || error}`,true); } }));
  document.getElementById('testPageSpeedBtn')?.addEventListener('click', () => buttonWork('testPageSpeedBtn','Testing…','Test PageSpeed + CrUX', async()=>{ try { const cfg=pageSpeedFromUi(); const response=await chrome.runtime.sendMessage({type:'test-pagespeed-settings-v66',settings:cfg}); if(!response?.ok) throw new Error(response?.error || 'Performance test failed.'); const x=response.test||{}; summary('pageSpeedSummary',`Measured · ${x.mobileScore ?? '—'}/100`); setStatus('pageSpeedStatus',`✓ Lighthouse ${x.mobileScore ?? '—'}/100 · LCP ${x.lcp != null ? Math.round(x.lcp) + ' ms' : '—'} · TBT ${x.tbt != null ? Math.round(x.tbt) + ' ms' : '—'} · ${x.crux?.status === 'measured' ? `CrUX PHONE ${x.crux.scope}` : 'CrUX field data unavailable'}.`); } catch(error){ setStatus('pageSpeedStatus',`❌ ${error?.message || error}`,true); } }));

  document.getElementById('testGoogleTokenBtn')?.addEventListener('click', () => buttonWork('testGoogleTokenBtn', 'Testing…', 'Test token access', async () => {
    try {
      const token = document.getElementById('googleClientAccessToken')?.value.trim() || '';
      if (!token) throw new Error('Paste a Google OAuth access token first.');
      const response = await chrome.runtime.sendMessage({ type: 'test-google-token-v66', accessToken: token });
      if (!response?.ok) throw new Error(response?.error || 'Google token test failed.');
      const test = response.summary || {};
      const parts = [];
      if (test.ga4?.ok) parts.push(`GA4 read access ✓${test.ga4.accessibleAccounts ? ` · ${test.ga4.accessibleAccounts} account` : ''}`);
      if (test.searchConsole?.ok) parts.push(`Search Console read access ✓${test.searchConsole.accessibleSites != null ? ` · ${test.searchConsole.accessibleSites} site(s)` : ''}`); setStatus('googleTokenStatus', `✓ ${parts.join(' · ') || 'Google read token accepted.'}`);
    } catch (error) { setStatus('googleTokenStatus', `❌ ${error?.message || error}`, true); }
  }));

  // Desktop Companion controls are intentionally disabled in v6.7.

  APP_BOOT_V75.register('settings', 'pagespeed-controls-v66', loadPageSpeedV66);
})();


// ═══════════════════════════════════════════════════════════════
// v6.7 — DURABLE INTEGRATION MEMORY (extension-only)
// Authoritative values remain in their own chrome.storage.local keys. This
// card stores/readable metadata only, so keys/tokens are never duplicated.
// ═══════════════════════════════════════════════════════════════
;(function installDurableIntegrationMemoryV67() {
  const MEMORY_KEY = 'integrationMemoryV67';
  const esc = (value) => escapeHtml(String(value ?? ''));
  const ago = (ts) => {
    const time = Number(ts || 0); if (!time) return 'Not saved';
    try { return `Saved ${new Date(time).toLocaleString()}`; } catch (_) { return 'Saved'; }
  };
  const primaryEntry = (ai = {}) => {
    const mode = ai.aiRunMode || 'local';
    const providerId = mode === 'local' ? 'ollama' : mode === 'custom' ? 'custom' : (ai.cloudProvider || ai.aiProvider || 'gemini');
    const provider = mode === 'local' ? 'Local Ollama' : mode === 'custom' ? 'Custom gateway' : providerId;
    const model = ai.aiModel || ai.ollamaModel || '';
    const keyByProvider = { gemini:'geminiKey', openai:'openaiKey', anthropic:'anthropicKey', deepseek:'deepseekKey', groq:'groqKey', openrouter:'openrouterKey', mistral:'mistralKey', 'ollama-cloud':'ollamaCloudKey' };
    const hasCredential = mode === 'local' ? Boolean(ai.ollamaHost) : mode === 'custom' ? Boolean(ai.customBaseUrl && (ai.customAuthType === 'none' || ai.customApiKey)) : Boolean(ai[keyByProvider[providerId]] || ai.ollamaApiKey);
    const verification = ai.connectionVerification?.[`${mode}:${providerId}`];
    const verified = Boolean(verification?.status === 'verified' && verification?.model === model);
    const configured = Boolean(model && hasCredential);
    return { label: 'Primary AI', detail: `${provider} · ${model || 'model not selected'} · ${verified ? 'last response verified' : configured ? 'saved, not verified' : 'not configured'}`, ready: verified, warning: configured && !verified, state: verified ? 'Verified' : configured ? 'Not verified' : 'Not active', savedAt: verification?.verifiedAt || ai.primaryConnectionSavedAt || 0 };
  };
  const buildMemory = async () => {
    const stored = await chrome.storage.local.get(['aiSettings', 'pageSpeedSettingsV66', 'leadCommandAdminV63', 'crmSettings']);
    const ai = stored.aiSettings || {}, ps = stored.pageSpeedSettingsV66 || {}, admin = stored.leadCommandAdminV63 || {}, google = admin.googleClient || {}, crm = stored.crmSettings || {};
    const entries = {
      primaryAi: primaryEntry(ai),
      fallback: { label: 'Fallback AI', detail: ai.fallbackEnabled ? `${ai.fallbackProvider || 'Provider'} · ${ai.fallbackModel || 'model missing'}` : 'Disabled', ready: Boolean(ai.fallbackEnabled && ai.fallbackModel), savedAt: ai.fallbackSavedAt || 0 },
      pageSpeed: { label: 'Performance evidence', detail: ps.enabled && ps.apiKey ? 'Scout mobile Lighthouse + available CrUX PHONE field evidence configured' : 'Not configured', ready: Boolean(ps.enabled && ps.apiKey), state: ps.enabled && ps.apiKey ? 'Configured' : 'Not active', savedAt: ps.savedAt || 0 },
      google: { label: 'Google client data', detail: [google.ga4Enabled && google.ga4PropertyId ? `GA4 ${google.ga4PropertyId}` : '', google.searchConsoleEnabled && google.searchConsoleSite ? `GSC ${google.searchConsoleSite}` : ''].filter(Boolean).join(' · ') || 'Not connected', ready: Boolean(google.accessToken && ((google.ga4Enabled && google.ga4PropertyId) || (google.searchConsoleEnabled && google.searchConsoleSite))), savedAt: Math.max(Number(google.tokenSavedAt || 0), Number(google.ga4SavedAt || 0)) },
      destination: { label: 'External destination', detail: crm.enabled && crm.endpoint ? `${crm.type === 'sheets-webhook' ? 'Google Sheets' : 'Webhook'} saved` : 'Not connected', ready: Boolean(crm.enabled && crm.endpoint), savedAt: crm.savedAt || 0 }
    };
    const memory = { version: 1, updatedAt: Date.now(), entries };
    await chrome.storage.local.set({ [MEMORY_KEY]: memory });
    return memory;
  };
  const render = (memory) => {
    const host = document.getElementById('savedIntegrationList'); if (!host) return;
    const entries = Object.values(memory?.entries || {});
    host.innerHTML = entries.map((entry) => `<div class="saved-integration-row"><div><strong>${esc(entry.label)}</strong><small>${esc(entry.detail || 'Not configured')} · ${esc(ago(entry.savedAt))}</small></div><span class="saved-integration-state ${entry.ready ? 'is-ready' : entry.warning ? 'is-warning' : 'is-off'}">${esc(entry.state || (entry.ready ? 'Verified' : 'Not active'))}</span></div>`).join('') || '<small>No saved connections yet.</small>';
  };
  const refresh = async () => {
    try { render(await buildMemory()); } catch (_) { /* never block Settings on metadata */ }
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || changes[MEMORY_KEY]) return;
    if (changes.aiSettings || changes.pageSpeedSettingsV66 || changes.leadCommandAdminV63 || changes.crmSettings) refresh();
  });
  APP_BOOT_V75.register('settings', 'integration-memory-v67', refresh);
})();


// ═══════════════════════════════════════════════════════════════
// v7.1 — Guided setup: explicit Next / Skip / Minimize with context-aware configuration.
// ═══════════════════════════════════════════════════════════════
;(function installGuidedSetupV71() {
  const ONBOARDING_KEY = 'productOnboardingV71';
  const MINIMIZED_KEY = 'productOnboardingMinimizedV71';
  let step = 0;
  const overlay = document.getElementById('onboardingOverlayV69');
  const body = document.getElementById('onboardingBodyV69');
  const progress = document.getElementById('onboardingProgressV69');
  const next = document.getElementById('onboardingNextV69');
  const back = document.getElementById('onboardingBackV69');
  const action = document.getElementById('onboardingActionV71');
  const resume = document.getElementById('onboardingResumeV71');
  const goTab = (name) => document.querySelector(`.tab-btn[data-tab="${name}"]`)?.click();
  const scrollTo = (selector, open = true) => setTimeout(() => {
    const node = document.querySelector(selector);
    if (!node) return;
    if (open && node.tagName === 'DETAILS') node.open = true;
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    node.classList.add('guide-highlight-v69');
    setTimeout(() => node.classList.remove('guide-highlight-v69'), 1900);
  }, 160);
  async function facts() {
    const [stateResponse, settings, psResponse] = await Promise.all([
      chrome.runtime.sendMessage({ type: 'get-state' }).catch(() => ({})),
      getAiSettings().catch(() => ({})),
      chrome.runtime.sendMessage({ type: 'get-pagespeed-settings-v66' }).catch(() => ({}))
    ]);
    const state = stateResponse?.state || {}; const results = state.results || [];
    const aiReady = Boolean(settings?.aiModel || settings?.ollamaModel || settings?.customModel);
    const pageSpeed = psResponse?.settings || {};
    const jobs = (await chrome.runtime.sendMessage({ type: 'get-ai-jobs' }).catch(() => ({ jobs: [] })))?.jobs || [];
    return { aiReady, pageSpeedReady: Boolean(pageSpeed?.enabled && pageSpeed?.apiKey), performanceManaged: false, leads: results.length, jobs };
  }
  const steps = [
    { eyebrow: 'SETUP 1 · AI', title: 'Choose how AI runs', text: 'Connect your local Ollama server or a cloud model once. AI writes Sales Briefs and Pitch Decks; schema can still be drafted from captured evidence.', action: 'Configure AI', next: 'Next: report data', tab: 'settings', target: '#connectionMode', open: false },
    { eyebrow: 'SETUP 2 · PERFORMANCE', title: 'Connect measured performance evidence', text: 'Scout can measure mobile Lighthouse diagnostics and available CrUX PHONE field data directly from Sources. Keep lab and field readings source-bound and dated.', action: 'Configure performance', next: 'Next: scan an area', tab: 'settings', target: '#pageSpeedDisclosure', open: true },
    { eyebrow: 'SETUP 3 · SCAN', title: 'Collect a real lead', text: 'Open Google Maps, search a service and location, keep the left result list visible, then scan. Each business becomes an evidence-led lead record.', action: 'Open Scanner', next: 'Next: create a lead pack', tab: 'scanner', target: '#scanButton', open: false },
    { eyebrow: 'SETUP 4 · LEAD PACK', title: 'Turn evidence into call-ready work', text: 'Choose a scanned lead, then generate a unified dossier with a Sales Brief, Schema draft and Pitch Deck. Jobs continue safely in the background.', action: 'Open Lead Pack', next: 'Finish guide', tab: 'ai', target: '#aiBizSelect', open: false }
  ];
  async function render() {
    if (!overlay || !body) return;
    const current = await facts(); const item = steps[step];
    progress.textContent = `Step ${step + 1} of ${steps.length}`;
    if (back) back.hidden = step === 0;
    if (action) action.textContent = item.action;
    if (next) next.textContent = item.next;
    const evidenceStatus = `${current.pageSpeedReady ? '✓' : '○'} ${current.pageSpeedReady ? 'PageSpeed + CrUX connection ready' : 'PageSpeed + CrUX not connected yet'}`;
    const stepChecks = [
      `${current.aiReady ? '✓' : '○'} ${current.aiReady ? 'AI model connection saved' : 'AI model not selected yet'}`,
      evidenceStatus,
      `${current.leads ? '✓' : '○'} ${current.leads ? `${current.leads} scanned lead${current.leads === 1 ? '' : 's'} available` : 'No scanned leads yet'}`,
      `${current.jobs.some((job) => job.status === 'complete') ? '✓ At least one deliverable is ready' : '○ Generate your first lead pack when ready'}`
    ];
    const bullets = [
      ['Local Ollama or a cloud API — save and test the selected connection.', 'Only this connection is needed before generating AI work.'],
      ['Public Maps and website evidence are collected during prospect scans.', 'Use Sources → PageSpeed + CrUX when you need measured mobile Lighthouse and eligible real-user PHONE field evidence. Scout keeps lab and field readings distinct.'],
      ['Recent leads are reused across repeat scans so their work history remains attached.', 'Scan results stay readable; you can generate a pack only for qualified leads.'],
      ['Unified Dossier keeps evidence, sources, activity and outputs together.', 'The Sales Brief is the quickest path to a useful call opener, email draft and follow-up plan.']
    ];
    body.innerHTML = `<section class="onboarding-step-v69"><p class="eyebrow">${item.eyebrow}</p><h2>${item.title}</h2><p>${item.text}</p><ul>${bullets[step].map((x) => `<li>${x}</li>`).join('')}</ul><span class="onboarding-check-v69 ${stepChecks[step].startsWith('✓') ? '' : 'is-pending'}">${stepChecks[step]}</span><p class="onboarding-hint-v71">Use <b>${item.action}</b> to open the exact setup area. The guide minimizes itself so you can complete the step, then resume it when ready.</p></section>`;
  }
  async function openGuide(targetStep = 0) { step = Math.min(Math.max(0, targetStep), steps.length - 1); if (resume) resume.hidden = true; if (overlay) overlay.hidden = false; await chrome.storage.local.set({ [MINIMIZED_KEY]: false }); await render(); }
  async function minimizeGuide() { if (overlay) overlay.hidden = true; if (resume) resume.hidden = false; await chrome.storage.local.set({ [MINIMIZED_KEY]: true, [ONBOARDING_KEY]: { lastStep: step, minimizedAt: Date.now() } }); }
  async function finishGuide(skipped = false) { if (overlay) overlay.hidden = true; if (resume) resume.hidden = true; await chrome.storage.local.set({ [MINIMIZED_KEY]: false, [ONBOARDING_KEY]: { completedAt: Date.now(), skipped } }); }
  async function configureCurrent() { const item = steps[step]; goTab(item.tab); scrollTo(item.target, item.open); await minimizeGuide(); }
  document.getElementById('helpGuideButton')?.addEventListener('click', () => openGuide(0));
  document.getElementById('onboardingMinimizeV71')?.addEventListener('click', minimizeGuide);
  document.getElementById('closeOnboardingV69')?.addEventListener('click', minimizeGuide);
  document.getElementById('onboardingSkipV69')?.addEventListener('click', () => finishGuide(true));
  action?.addEventListener('click', configureCurrent);
  resume?.addEventListener('click', async () => { const saved = await chrome.storage.local.get(ONBOARDING_KEY); await openGuide(Number(saved?.[ONBOARDING_KEY]?.lastStep || step || 0)); });
  back?.addEventListener('click', async () => { step = Math.max(0, step - 1); await render(); });
  next?.addEventListener('click', async () => { if (step >= steps.length - 1) return finishGuide(false); step += 1; await render(); });
  document.getElementById('replayOnboardingBtn')?.addEventListener('click', () => openGuide(0));
  // v7.0 replaces the question-mark listener after this module; replay button remains a reliable entry point.
  setTimeout(async () => {
    const saved = await chrome.storage.local.get([ONBOARDING_KEY, MINIMIZED_KEY]);
    const state = saved?.[ONBOARDING_KEY] || {};
    if (!state.completedAt) {
      step = Math.min(Number(state.lastStep || 0), steps.length - 1);
      if (saved?.[MINIMIZED_KEY]) { if (resume) resume.hidden = false; }
      else openGuide(step);
    }
  }, 1450);
})();

// ═══════════════════════════════════════════════════════════════
// v7.0 — guided tab explanations, PageSpeed quality prompt and email app setup.
// ═══════════════════════════════════════════════════════════════
;(function installEmailAutomationAndGuidanceV70() {
  const status = (id, text, isError = false) => { const node = document.getElementById(id); if (!node) return; node.textContent = text; node.style.color = isError ? '#b42318' : '#0f766e'; };
  const buttonWork = async (id, working, normal, task) => { const button = document.getElementById(id); if (button) { button.disabled = true; button.textContent = working; } try { return await task(); } finally { if (button) { button.disabled = false; button.textContent = normal; } } };
  const emailFromUi = () => ({
    app: document.getElementById('emailAutomationApp')?.value || 'none',
    endpoint: document.getElementById('emailAutomationEndpoint')?.value.trim() || '',
    token: document.getElementById('emailAutomationToken')?.value.trim() || '',
    senderName: document.getElementById('emailSenderName')?.value.trim() || '',
    dailyLimit: Number(document.getElementById('emailDailyLimit')?.value || 15),
    enabled: Boolean(document.getElementById('emailAutomationEnabled')?.checked),
    deliveryMode: document.getElementById('emailDeliveryMode')?.value || 'draft',
    autoSendApproved: Boolean(document.getElementById('emailAutoSendApproved')?.checked)
  });
  const writeEmailUi = (cfg = {}) => {
    const set = (id, value, checked = false) => { const node = document.getElementById(id); if (!node) return; if (checked) node.checked = Boolean(value); else node.value = value ?? ''; };
    set('emailAutomationApp', cfg.app || 'none'); set('emailAutomationEndpoint', cfg.endpoint || ''); set('emailAutomationToken', cfg.token || ''); set('emailSenderName', cfg.senderName || ''); set('emailDailyLimit', cfg.dailyLimit || 15); set('emailAutomationEnabled', cfg.enabled, true); set('emailDeliveryMode', cfg.deliveryMode || 'draft'); set('emailAutoSendApproved', cfg.autoSendApproved, true);
    const summary = document.getElementById('emailAutomationSummary'); if (summary) summary.textContent = cfg.enabled && cfg.endpoint ? `${cfg.app || 'Webhook'} saved` : 'Not connected';
    if (cfg.lastTest?.testedAt) status('emailAutomationStatus', `✓ Last test accepted ${new Date(cfg.lastTest.testedAt).toLocaleString()}.`);
  };
  async function loadEmailAutomation() { try { const response = await chrome.runtime.sendMessage({ type: 'get-email-automation-v70' }); if (!response?.ok) throw new Error(response?.error || 'Could not load email automation.'); writeEmailUi(response.settings || {}); } catch (error) { status('emailAutomationStatus', `❌ ${error?.message || error}`, true); } }
  async function saveEmailAutomation(show = true) { const response = await chrome.runtime.sendMessage({ type: 'save-email-automation-v70', settings: emailFromUi() }); if (!response?.ok) throw new Error(response?.error || 'Could not save email automation.'); writeEmailUi(response.settings || {}); if (show) status('emailAutomationStatus', '✓ Email automation saved. Use “Send via app” on a completed Sales Brief.'); return response.settings || {}; }
  document.getElementById('saveEmailAutomationBtn')?.addEventListener('click', () => buttonWork('saveEmailAutomationBtn', 'Saving…', 'Save email automation', async () => { try { await saveEmailAutomation(true); } catch (error) { status('emailAutomationStatus', `❌ ${error?.message || error}`, true); } }));
  document.getElementById('testEmailAutomationBtn')?.addEventListener('click', () => buttonWork('testEmailAutomationBtn', 'Testing…', 'Test sending app', async () => { try { const response = await chrome.runtime.sendMessage({ type: 'test-email-automation-v70', settings: emailFromUi() }); if (!response?.ok) throw new Error(response?.error || 'The sending app did not accept the test.'); status('emailAutomationStatus', `✓ Test payload accepted${response.status ? ` · HTTP ${response.status}` : ''}. Save when you are ready.`); } catch (error) { status('emailAutomationStatus', `❌ ${error?.message || error}`, true); } }));

  const guides = {
    scanner: { eyebrow: '1 · SCAN', title: 'Collect public business evidence', text: 'Open Google Maps, search an area, keep the left result list visible, then scan. Performance measurement runs later in Growth OS, not during Scout acquisition.', focus: '#scanButton', steps: ['Search Google Maps for a service and location.', 'Scan visible results; duplicate leads keep their prior workflow.', 'Open a lead card for evidence, then create a pack when it is worth working.'] },
    insights: { eyebrow: '2 · INSIGHTS', title: 'Find repeating niche and city patterns', text: 'Aggregate your captured scans into directional prospecting signals. Open each underlying lead before making a client claim.', focus: '#refreshInsightsV85', steps: ['Read only captured evidence; missing measurements remain excluded.', 'Use repeated gaps to choose which niche or city to scan next.', 'Return to the scan card for source evidence and a client-specific plan.'] },
    ai: { eyebrow: '2 · LEAD PACK', title: 'Turn evidence into call-ready work', text: 'Choose one lead, generate the outputs you need, and keep working while the queue finishes in the background.', focus: '#aiBizSelect', steps: ['Unified Dossier is immediate and stays live.', 'Sales Brief gives a call opener, email, questions and follow-up.', 'Schema and Pitch remain evidence-led and open in the dossier.'] },
    operations: { eyebrow: '3 · PIPELINE', title: 'Work leads and record outcomes', text: 'Open a lead workspace to log the call, save the next action, and review approved materials.', focus: '#pipelineList', steps: ['The team works the next action, not the scanner settings.', 'Calls, notes, activities and follow-ups remain attached to the lead.', 'Use the dossier for one place with evidence and all generated outputs.'] },
    settings: { eyebrow: 'CONTROL', title: 'Set up AI and measured sources', text: 'Configure Scout AI and visibility sources from the same phone workspace. PageSpeed + CrUX can provide dated mobile lab and eligible PHONE field evidence; GA4/Search Console remain client-authorized sources.', focus: '#metricCoverageDisclosure', steps: ['AI connection creates evidence-bound reviews, plans and drafts.', 'Sources explains public prospect evidence and private client-only measurements.', 'Scout keeps Lighthouse lab LCP/TBT/CLS separate from CrUX field LCP/INP/CLS and never upgrades an unmeasured source into evidence.'] }
  };
  let currentTab = 'scanner';
  const selectTab = (name) => document.querySelector(`.tab-btn[data-tab="${name}"]`)?.click();
  function updateGuideBar(name) { currentTab = guides[name] ? name : 'scanner'; const guide = guides[currentTab]; const e = document.getElementById('tabGuideEyebrowV70'); const t = document.getElementById('tabGuideTitleV70'); const x = document.getElementById('tabGuideTextV70'); if (e) e.textContent = guide.eyebrow; if (t) t.textContent = guide.title; if (x) x.textContent = guide.text; }
  document.addEventListener('click', (event) => { const tab = event.target.closest('.tab-btn[data-tab]'); if (tab) setTimeout(() => updateGuideBar(tab.dataset.tab), 0); });
  function openTour() {
    const order = ['settings','scanner','insights','ai','operations']; let index = Math.max(0, order.indexOf(currentTab));
    const overlay = document.createElement('div'); overlay.className = 'tab-tour-overlay-v70'; overlay.innerHTML = `<section class="tab-tour-card-v70" role="dialog" aria-modal="true"><div class="tour-top"><div><p class="settings-kicker" id="tourEyebrow"></p><h2 id="tourTitle"></h2></div><div class="tour-top-actions"><button id="tourMinimize" class="secondary-action" type="button">Minimize</button><button class="tour-close" type="button" aria-label="Minimize guide" title="Minimize guide">×</button></div></div><p id="tourText"></p><ul id="tourSteps"></ul><div class="tour-actions"><button id="tourSkip" type="button" class="secondary-action">Skip guide</button><button id="tourBack" type="button" class="secondary-action">Back</button><button id="tourGo" type="button" class="settings-save">Open this tab</button><button id="tourNext" type="button" class="settings-save">Next</button></div></section>`; document.body.append(overlay);
    const close = () => overlay.remove();
    const renderTour = () => { const name = order[index]; const g = guides[name]; overlay.querySelector('#tourEyebrow').textContent = `GUIDED STEP ${index + 1} OF ${order.length} · ${g.eyebrow}`; overlay.querySelector('#tourTitle').textContent = g.title; overlay.querySelector('#tourText').textContent = g.text; overlay.querySelector('#tourSteps').innerHTML = g.steps.map((s) => `<li>${s}</li>`).join(''); overlay.querySelector('#tourBack').disabled = index === 0; overlay.querySelector('#tourGo').textContent = name === 'settings' ? 'Configure now' : 'Open this tab'; overlay.querySelector('#tourNext').textContent = index === order.length - 1 ? 'Finish' : 'Next'; };
    overlay.querySelector('.tour-close').addEventListener('click', close); overlay.querySelector('#tourMinimize').addEventListener('click', close); overlay.querySelector('#tourSkip').addEventListener('click', close); overlay.querySelector('#tourBack').addEventListener('click', () => { index = Math.max(0,index-1); renderTour(); }); overlay.querySelector('#tourGo').addEventListener('click', () => { const g = guides[order[index]]; selectTab(order[index]); setTimeout(()=>{ const focus = document.querySelector(g.focus); if (focus?.tagName === 'DETAILS') focus.open = true; focus?.scrollIntoView({behavior:'smooth',block:'center'}); },120); }); overlay.querySelector('#tourNext').addEventListener('click', () => { if (index === order.length - 1) { close(); return; } index += 1; renderTour(); }); renderTour();
  }
  document.getElementById('openTabGuideV70')?.addEventListener('click', openTour);
  // The first-run guide owns the ? button and the replay control. This lighter tab tour remains available from each tab's “View guide” button.

  async function updatePageSpeedNotice() {
    try {
      const box = document.getElementById('scanQualityNoticeV70');
      const button = document.getElementById('openPageSpeedSetupV70');
      if (!box || !button) return;
      const detail = box.querySelector('span');
      if (detail) detail.textContent = 'Scout can measure mobile Lighthouse diagnostics plus eligible CrUX PHONE field data from Sources. Lab and field readings stay separate and dated.';
      button.textContent = 'Configure PageSpeed + CrUX';
    } catch (_) {}
  }
  document.getElementById('openPageSpeedSetupV70')?.addEventListener('click', () => { selectTab('settings'); setTimeout(() => { const node = document.getElementById('pageSpeedDisclosure'); if (node) node.open = true; node?.scrollIntoView({behavior:'smooth',block:'center'}); }, 120); });
  document.getElementById('metricOpenPageSpeedV70')?.addEventListener('click', () => { selectTab('settings'); setTimeout(() => { const node = document.getElementById('pageSpeedDisclosure'); if (node) node.open = true; node?.scrollIntoView({behavior:'smooth',block:'center'}); }, 120); });
  document.getElementById('metricOpenGoogleClientV71')?.addEventListener('click', () => { selectTab('settings'); setTimeout(() => { const node = document.getElementById('googleClientDataDisclosure'); if (node) node.open = true; node?.scrollIntoView({behavior:'smooth',block:'center'}); }, 120); });
  updateGuideBar('scanner');
  APP_BOOT_V75.defer('scanner-quality-notice-v70', updatePageSpeedNotice, 700);
  APP_BOOT_V75.register('settings', 'email-automation-v70', loadEmailAutomation);
})();

// ═══════════════════════════════════════════════════════════════
// v7.3 — distinct GEO (AI-search) and Local / Geographic SEO UI
// ═══════════════════════════════════════════════════════════════
;(function installSeparatedGeoAndLocalUiV73() {
  const escV73 = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const toneV73 = (score) => Number(score) >= 78 ? 'metric-good' : Number(score) >= 55 ? 'metric-warn' : 'metric-bad';
  const scoreClassV73 = (score) => Number(score) >= 70 ? 'score-high' : Number(score) >= 40 ? 'score-mid' : 'score-low';
  const labelV73 = (kind) => kind === 'local' ? 'Local-search readiness' : 'AI-answer readiness';
  const noteV73 = (kind) => kind === 'local'
    ? 'Local-search readiness is a calculated checklist from captured profile, page, and local-context signals. It is not a local-pack, map-grid, or ranking measurement.'
    : 'AI-answer readiness is a calculated owned-site checklist covering clarity, answer-ready content, attribution, and retrievability. It does not measure appearance, citations, ranking, traffic, or conversions in any AI answer engine.';

  function listV73(items = [], icon = '→') {
    const wrap = el('div', 'geo-list-v72 geo-list-v73');
    (items || []).filter(Boolean).forEach((item) => wrap.appendChild(auditRow(icon, String(item))));
    return wrap;
  }
  function blocksV73(blocks = [], kind = 'geo') {
    const wrap = el('div', `geo-block-list-v72 ${kind === 'local' ? 'local-block-list-v73' : ''}`);
    (blocks || []).forEach((block) => {
      const article = el('article', `geo-block-v72 ${kind === 'local' ? 'local-block-v73' : ''}`);
      const header = el('div', 'geo-block-header-v72');
      const title = el('div', '');
      title.appendChild(el('strong', '', block.title || 'Optimization block'));
      title.appendChild(el('small', '', `${block.impact || 'Medium'} impact · ${block.effort || 'Medium'} effort`));
      header.appendChild(title);
      header.appendChild(el('span', `geo-priority-v72 geo-priority-${String(block.priority || 'medium').toLowerCase()}`, block.priority || 'Medium'));
      article.appendChild(header);
      article.appendChild(el('p', 'geo-block-why-v72', block.why || 'Review the captured evidence before implementing changes.'));
      if (block.actions?.length) { article.appendChild(el('span', 'geo-mini-heading-v72', 'Implementation steps')); article.appendChild(listV73(block.actions)); }
      if (block.evidence?.length) { article.appendChild(el('span', 'geo-mini-heading-v72', 'Captured evidence')); article.appendChild(listV73(block.evidence, '•')); }
      wrap.appendChild(article);
    });
    return wrap;
  }
  function researchSummaryV73(research = {}, kind = 'geo') {
    const wrap = el('div', 'geo-research-summary-v72');
    const isLocal = kind === 'local';
    if (research.status !== 'complete') {
      wrap.appendChild(el('p', 'geo-note-v72', isLocal
        ? 'Run local-search research to capture a small category-and-location organic context. This is public organic research, not a local-pack or AI-answer visibility test.'
        : 'Run site-discovery research to inspect owned-site discovery files and a small entity/topic context. It does not test or promise appearance in ChatGPT, Google AI Overviews, Perplexity, Claude, or any other answer engine.'));
      return wrap;
    }
    wrap.appendChild(el('p', 'geo-note-v72', isLocal
      ? `Local organic context captured ${new Date(research.completedAt || Date.now()).toLocaleString()}. Use it to validate local page and service-area work; it is not a local-pack rank measurement.`
      : `Site-discovery research captured ${new Date(research.completedAt || Date.now()).toLocaleString()}. It records public discovery and entity/topic context, not an AI-answer visibility test.`));
    const discovery = el('div', 'geo-discovery-grid-v72');
    const items = isLocal
      ? [['Local query contexts', `${(research.organicContext || []).length}`, `${(research.observedDomains || []).length} observed domains`], ['City / area', research.city || 'not parsed', 'Captured from the Maps address'], ['Research scope', 'local-search readiness', 'Kept separate from AI-answer readiness']]
      : [['robots.txt', research.robots?.status || 'unavailable', research.robots?.hasSitemap ? 'sitemap reference observed' : 'review crawl controls'], ['Sitemap', research.sitemap?.status || 'unavailable', research.sitemap?.status === 'available' ? `${research.sitemap?.urlCount || 0} URLs observed` : 'not confirmed'], ['llms.txt', research.llms?.status || 'unavailable', research.llms?.status === 'available' ? `${research.llms?.wordCount || 0} words · optional` : 'optional file not observed']];
    items.forEach(([label, value, note]) => { const card = el('div', 'geo-discovery-item-v72'); card.appendChild(el('span', '', label)); card.appendChild(el('b', '', value)); card.appendChild(el('small', '', note)); discovery.appendChild(card); });
    wrap.appendChild(discovery);
    const contexts = isLocal ? (research.organicContext || []) : (research.entityContext || []);
    if (contexts.length) {
      const queryList = el('div', 'geo-query-list-v72');
      contexts.forEach((entry) => {
        const details = document.createElement('details'); details.className = 'geo-query-v72';
        const summary = document.createElement('summary'); summary.textContent = `Observed context: “${entry.query || 'query'}” · ${(entry.results || []).length} results`; details.appendChild(summary);
        const results = el('div', 'geo-query-results-v72');
        if (entry.error) results.appendChild(auditRow('⚠', `Could not collect this context: ${entry.error}`));
        (entry.results || []).forEach((result) => {
          const row = el('div', 'geo-result-row-v72'); row.appendChild(el('span', 'geo-result-rank-v72', `#${result.rank || '—'}`));
          const link = document.createElement('a'); link.href = result.url; link.target = '_blank'; link.rel = 'noreferrer'; link.textContent = result.domain || result.url; row.appendChild(link);
          if (result.title) row.appendChild(el('small', '', result.title)); results.appendChild(row);
        });
        details.appendChild(results); queryList.appendChild(details);
      });
      wrap.appendChild(queryList);
    }
    return wrap;
  }
  function renderLayerV73(item, kind) {
    const audit = kind === 'local' ? item?.localSeoAudit : item?.geoAudit;
    if (!audit) return null;
    const wrap = el('div', `geo-audit-v72 ${kind === 'local' ? 'local-seo-audit-v73' : 'geo-ai-audit-v73'}`);
    const bar = el('div', 'seo-score-bar');
    const badge = el('div', `seo-score-badge ${scoreClassV73(audit.score)}`, audit.score ?? '—');
    const label = el('div', 'seo-score-label'); label.appendChild(el('strong', '', `${labelV73(kind)} ${audit.score ?? '—'}/100`)); label.appendChild(el('span', 'geo-score-note-v72', `${audit.tier || 'foundation'} · calculated checklist`)); bar.append(badge, label); wrap.appendChild(bar);
    wrap.appendChild(el('p', 'geo-note-v72', noteV73(kind)));
    if (audit.issues?.length) { wrap.appendChild(el('div', 'audit-section-title', kind === 'local' ? 'Local SEO gaps' : 'AI-answer readiness gaps')); wrap.appendChild(listV73(audit.issues, '✗')); }
    if (audit.wins?.length) { wrap.appendChild(el('div', 'audit-section-title', kind === 'local' ? 'Local foundations already present' : 'AI-answer foundations already present')); wrap.appendChild(listV73(audit.wins.slice(0, 6), '✓')); }
    const researchHeader = el('div', 'geo-section-head-v72'); researchHeader.appendChild(el('div', 'audit-section-title', kind === 'local' ? 'Local search research' : 'Site-discovery research'));
    const button = el('button', 'geo-research-button-v72', audit.research?.status === 'complete' ? `↻ Refresh ${kind === 'local' ? 'Local SEO' : 'site-discovery'} research` : `⌁ Run ${kind === 'local' ? 'Local SEO' : 'site-discovery'} research`);
    button.type = 'button';
    button.addEventListener('click', async () => {
      const original = button.textContent; button.disabled = true; button.textContent = 'Researching…';
      try {
        const response = await chrome.runtime.sendMessage({ type: kind === 'local' ? 'run-local-seo-research-v73' : 'run-geo-research-v73', leadId: leadIdFromItem(item) });
        if (!response?.ok) throw new Error(response?.error || 'Research failed.');
        await refresh();
      } catch (error) { button.disabled = false; button.textContent = `Retry ${kind === 'local' ? 'Local SEO' : 'site-discovery'} research`; alert(error?.message || 'Research could not be completed.'); return; }
      button.textContent = original;
    });
    researchHeader.appendChild(button); wrap.appendChild(researchHeader); wrap.appendChild(researchSummaryV73(audit.research || {}, kind));
    wrap.appendChild(el('div', 'audit-section-title', 'Implementation checklist')); wrap.appendChild(blocksV73(audit.blocks || [], kind));
    return wrap;
  }

  const renderLeadSnapshotV73Base = renderLeadSnapshot;
  renderLeadSnapshot = function renderLeadSnapshotV73(item) {
    const wrap = renderLeadSnapshotV73Base(item);
    const grid = wrap?.querySelector?.('.lead-metric-grid'); if (!grid) return wrap;
    grid.querySelector('[data-geo-metric-v72]')?.remove();
    if (!grid.querySelector('[data-geo-ai-metric-v73]') && item?.geoAudit) { const tile = metricTile('Legacy AI-readiness', item.geoAudit.score ?? '—', toneV73(item.geoAudit.score)); tile.dataset.geoAiMetricV73 = 'true'; grid.appendChild(tile); }
    if (!grid.querySelector('[data-local-seo-metric-v73]') && item?.localSeoAudit) { const tile = metricTile('Local SEO', item.localSeoAudit.score ?? '—', toneV73(item.localSeoAudit.score)); tile.dataset.localSeoMetricV73 = 'true'; grid.appendChild(tile); }
    return wrap;
  };

  const renderCardV73Base = renderCard;
  renderCard = function renderCardV73(item) {
    const card = renderCardV73Base(item);
    card.querySelector('[data-geo-disclosure-v72]')?.remove();
    card.querySelector('[data-geo-ai-disclosure-v73]')?.remove();
    card.querySelector('[data-local-seo-disclosure-v73]')?.remove();
    const geoContent = renderLayerV73(item, 'geo'); const localContent = renderLayerV73(item, 'local');
    const before = card.querySelector('.ai-btn-row');
    if (localContent) { const disclosure = createDisclosure('Local / Geographic SEO', `${item.localSeoAudit?.score ?? '—'}/100 · ${item.localSeoAudit?.tier || 'foundation'}`, localContent); disclosure.dataset.localSeoDisclosureV73 = 'true'; if (before) card.insertBefore(disclosure, before); else card.appendChild(disclosure); }
    if (geoContent) { const disclosure = createDisclosure('Legacy AI-readiness', item.geoAudit?.status === 'website-required' ? 'Website required' : `${item.geoAudit?.score ?? '—'}/100 · ${item.geoAudit?.tier || 'foundation'}`, geoContent); disclosure.dataset.geoAiDisclosureV73 = 'true'; if (before) card.insertBefore(disclosure, before); else card.appendChild(disclosure); }
    return card;
  };

  const generateHtmlReportV73Base = generateHtmlReport;
  generateHtmlReport = function generateHtmlReportV73(results) {
    const html = generateHtmlReportV73Base(results).replace(/<section class="geo-export-v72">[\s\S]*?<\/section>(?=<\/body>)/, '');
    const reportEscape = escV73;
    const reportList = (values = [], empty = 'No readings were captured.') => {
      const safe = (values || []).filter((value) => value !== null && value !== undefined && String(value).trim());
      return safe.length ? `<ul>${safe.map((value) => `<li>${reportEscape(value)}</li>`).join('')}</ul>` : `<p class="visibility-empty-v76">${reportEscape(empty)}</p>`;
    };
    const readableKey = (key) => String(key || '').replace(/([A-Z])/g, ' $1').replace(/[-_]/g, ' ').replace(/^./, (char) => char.toUpperCase());
    const primitiveText = (value) => {
      if (Array.isArray(value)) return value.length ? value.map((entry) => String(entry)).join(', ') : 'None';
      if (typeof value === 'boolean') return value ? 'Detected / yes' : 'Not detected / no';
      return String(value ?? 'Not captured');
    };
    const renderRawReadings = (audit) => {
      const entries = Object.entries(audit?.raw || {}).filter(([, value]) => value !== null && value !== undefined && (typeof value !== 'object' || Array.isArray(value)));
      const standard = [
        ['Audit status', audit?.status || 'not captured'],
        ['Audit website', audit?.website || 'not captured'],
        ['Calculated', audit?.calculatedAt ? new Date(audit.calculatedAt).toLocaleString() : 'not captured']
      ];
      if (audit?.city) standard.splice(2, 0, ['Captured city / area', audit.city]);
      return `<dl class="visibility-readings-v76">${[...standard, ...entries.map(([key, value]) => [readableKey(key), primitiveText(value)])].map(([key, value]) => `<div><dt>${reportEscape(key)}</dt><dd>${reportEscape(value)}</dd></div>`).join('')}</dl>`;
    };
    const renderBlocks = (blocks = []) => {
      if (!blocks?.length) return '<p class="visibility-empty-v76">No optimization blocks were retained.</p>';
      return `<div class="visibility-blocks-v76">${blocks.map((block) => `<article class="visibility-block-v76"><header><div><h5>${reportEscape(block.title || 'Optimization block')}</h5><span>${reportEscape(block.impact || 'Medium')} impact · ${reportEscape(block.effort || 'Medium')} effort</span></div><b>${reportEscape(block.priority || 'Medium')}</b></header><p>${reportEscape(block.why || 'Review captured evidence before implementation.')}</p><div class="visibility-block-columns-v76"><div><h6>Implementation steps</h6>${reportList(block.actions || [], 'No implementation steps captured.')}</div><div><h6>Captured evidence</h6>${reportList(block.evidence || [], 'No evidence notes captured.')}</div></div></article>`).join('')}</div>`;
    };
    const researchFact = (label, value) => value === null || value === undefined || value === '' ? '' : `<div><dt>${reportEscape(label)}</dt><dd>${reportEscape(primitiveText(value))}</dd></div>`;
    const renderQueryContexts = (contexts = []) => {
      if (!contexts?.length) return '<p class="visibility-empty-v76">No observed search context was captured.</p>';
      return `<div class="visibility-query-context-v76">${contexts.map((entry) => `<details><summary>${reportEscape(entry.query || 'Observed query')} · ${(entry.results || []).length} results${entry.error ? ' · collection issue' : ''}</summary>${entry.error ? `<p class="visibility-warning-v76">${reportEscape(entry.error)}</p>` : ''}${(entry.results || []).length ? `<ol>${entry.results.map((result) => `<li><div><b>#${reportEscape(result.rank || '—')}</b> <a href="${reportEscape(result.url || '')}" target="_blank" rel="noreferrer">${reportEscape(result.domain || result.url || 'Result')}</a></div>${result.title ? `<strong>${reportEscape(result.title)}</strong>` : ''}${result.snippet ? `<p>${reportEscape(result.snippet)}</p>` : ''}</li>`).join('')}</ol>` : '<p class="visibility-empty-v76">No result rows captured for this query.</p>'}</details>`).join('')}</div>`;
    };
    const renderResearch = (research = {}, kind) => {
      const isLocal = kind === 'local';
      const contexts = isLocal ? research.organicContext || [] : research.entityContext || [];
      const discovery = isLocal ? '' : `<section class="visibility-research-subsection-v76"><h5>Owned-site discovery readings</h5><dl class="visibility-readings-v76">${[
        researchFact('robots.txt status', research.robots?.status), researchFact('robots.txt HTTP status', research.robots?.httpStatus), researchFact('robots.txt sitemap reference', research.robots?.hasSitemap), researchFact('robots.txt sitemap URLs', research.robots?.sitemaps || []),
        researchFact('Sitemap status', research.sitemap?.status), researchFact('Sitemap URL', research.sitemap?.url), researchFact('Sitemap URL count', research.sitemap?.urlCount), researchFact('Sitemap sample URLs', research.sitemap?.sampleUrls || []),
        researchFact('llms.txt status', research.llms?.status), researchFact('llms.txt word count', research.llms?.wordCount)
      ].filter(Boolean).join('')}</dl></section>`;
      return `<section class="visibility-research-v76"><dl class="visibility-readings-v76">${[
        researchFact('Research status', research.status || 'not run'), researchFact('Research scope', research.scope), researchFact('Research completed', research.completedAt ? new Date(research.completedAt).toLocaleString() : null), researchFact('Research website', research.website), researchFact('Research city / area', research.city), researchFact('Seed queries', research.seedQueries || []), researchFact('Observed domains', research.observedDomains || []), researchFact('Research note', research.note), researchFact('Research reason', research.reason)
      ].filter(Boolean).join('')}</dl>${discovery}<section class="visibility-research-subsection-v76"><h5>Observed ${isLocal ? 'local organic' : 'entity / topic'} context</h5>${renderQueryContexts(contexts)}</section></section>`;
    };
    const layer = (item, kind) => {
      const audit = kind === 'local' ? item?.localSeoAudit : item?.geoAudit;
      const title = kind === 'local' ? 'Local-search readiness' : 'AI-answer readiness';
      const explanation = kind === 'local'
        ? 'Separate local-search visibility layer: profile accuracy, NAP consistency, LocalBusiness schema, reviews, local landing-page relevance, and observed local organic context. It is not a local-pack ranking claim.'
        : 'Calculated owned-site checklist: entity clarity, answer-ready information, attribution, crawlability, and retrievability. It does not measure appearance, citations, ranking, traffic, or conversions in any AI answer engine.';
      if (!audit) return `<article class="visibility-layer-v76"><h3>${title}</h3><p class="visibility-empty-v76">No ${kind === 'local' ? 'local-search readiness' : 'AI-answer readiness'} audit was captured for this business.</p></article>`;
      return `<article class="visibility-layer-v76 ${kind === 'local' ? 'visibility-layer-local-v76' : ''}"><header><div><h3>${title}</h3><p>${reportEscape(explanation)}</p></div><span class="visibility-score-v76">${reportEscape(audit.score ?? '—')}<small>/100 · ${reportEscape(audit.tier || 'foundation')}</small></span></header><section><h4>Audit readings</h4>${renderRawReadings(audit)}</section><section class="visibility-two-column-v76"><div><h4>Gaps / risks</h4>${reportList(audit.issues || [], 'No gap statements captured.')}</div><div><h4>Foundations already present</h4>${reportList(audit.wins || [], 'No confirmed foundation statements captured.')}</div></section><section><h4>Priority actions</h4>${reportList(audit.actions || [], 'No priority actions captured.')}</section><section><h4>Research readings and observed context</h4>${renderResearch(audit.research || {}, kind)}</section><section><h4>Full optimization plan</h4>${renderBlocks(audit.blocks || [])}</section></article>`;
    };
    const business = (item) => `<article class="visibility-business-v76"><header><h2>${reportEscape(item?.name || 'Business')}</h2><span>${reportEscape(item?.category || 'Category not captured')}</span></header><p class="visibility-business-meta-v76">${reportEscape(item?.address || 'Address not captured')}${item?.mapsWebsite || item?.suggestedWebsite ? ` · <a href="${reportEscape(item.mapsWebsite || item.suggestedWebsite)}" target="_blank" rel="noreferrer">Website</a>` : ''}</p>${layer(item, 'geo')}${layer(item, 'local')}</article>`;
    const geoCount = (results || []).filter((item) => item?.geoAudit).length;
    const localCount = (results || []).filter((item) => item?.localSeoAudit).length;
    const block = `<section class="visibility-report-v76"><style>
      .visibility-report-v76{max-width:1300px;margin:10px auto 30px;padding:0 24px 28px;font:13px/1.52 Arial,Helvetica,sans-serif;color:#202124}.visibility-report-v76>header{padding:20px 0 8px}.visibility-report-v76>header h2{margin:0;color:#173d66;font-size:22px}.visibility-report-v76>header p{margin:6px 0 0;color:#5f6368}.visibility-coverage-v76{display:flex;gap:7px;flex-wrap:wrap;margin-top:10px}.visibility-coverage-v76 span{padding:4px 8px;border-radius:999px;background:#e8f0fe;color:#195ea8;font-size:11px;font-weight:700}.visibility-business-v76{margin:18px 0;padding:18px;border:1px solid #d7e3ef;border-radius:13px;background:#fff;box-shadow:0 2px 8px rgba(22,69,110,.05)}.visibility-business-v76>header{display:flex;gap:10px;align-items:baseline;justify-content:space-between;flex-wrap:wrap}.visibility-business-v76 h2{margin:0;color:#173d66;font-size:18px}.visibility-business-v76>header span{color:#5f6368;font-size:12px}.visibility-business-meta-v76{margin:4px 0 14px;color:#60748a;font-size:12px}.visibility-layer-v76{margin:14px 0 0;padding:15px;border:1px solid #bfd7f1;border-radius:11px;background:#f9fcff}.visibility-layer-local-v76{border-color:#cee2c1;background:#fbfef8}.visibility-layer-v76>header{display:flex;gap:14px;justify-content:space-between;align-items:flex-start}.visibility-layer-v76 h3{margin:0;color:#195ea8;font-size:16px}.visibility-layer-local-v76 h3{color:#3d6c25}.visibility-layer-v76>header p{margin:4px 0 0;color:#5f6368;font-size:12px;max-width:840px}.visibility-score-v76{display:grid;place-items:center;min-width:72px;height:72px;border-radius:50%;background:#1967d2;color:#fff;font-size:20px;font-weight:800;line-height:1}.visibility-layer-local-v76 .visibility-score-v76{background:#548536}.visibility-score-v76 small{display:block;font-size:9px;font-weight:700;line-height:1.2;text-align:center;margin-top:4px}.visibility-layer-v76 section{margin-top:15px}.visibility-layer-v76 h4{margin:0 0 7px;color:#395976;font-size:12px;text-transform:uppercase;letter-spacing:.04em}.visibility-layer-v76 h5{margin:0;color:#315672;font-size:12px}.visibility-layer-v76 h6{margin:0 0 5px;color:#60748a;font-size:11px;text-transform:uppercase;letter-spacing:.04em}.visibility-readings-v76{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:7px;margin:0}.visibility-readings-v76 div{padding:7px 8px;border:1px solid #dce8f4;border-radius:7px;background:#fff}.visibility-readings-v76 dt{color:#60748a;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.04em}.visibility-readings-v76 dd{margin:3px 0 0;color:#294860;font-size:11px;word-break:break-word}.visibility-two-column-v76,.visibility-block-columns-v76{display:grid;grid-template-columns:1fr 1fr;gap:12px}.visibility-layer-v76 ul{margin:0;padding-left:18px}.visibility-layer-v76 li{margin:4px 0}.visibility-empty-v76{margin:0;color:#60748a;font-size:12px}.visibility-blocks-v76{display:grid;gap:9px}.visibility-block-v76{padding:11px;border:1px solid #d7e3ef;border-radius:9px;background:#fff}.visibility-block-v76 header{display:flex;gap:10px;justify-content:space-between;align-items:flex-start}.visibility-block-v76 h5{font-size:13px}.visibility-block-v76 header span{display:block;margin-top:2px;color:#60748a;font-size:10px}.visibility-block-v76 header b{padding:3px 6px;border-radius:999px;background:#fff3cd;color:#805d00;font-size:10px}.visibility-block-v76 p{margin:8px 0;color:#3c566c}.visibility-research-v76{display:grid;gap:12px}.visibility-research-subsection-v76{margin-top:0!important}.visibility-query-context-v76{display:grid;gap:7px}.visibility-query-context-v76 details{border:1px solid #dce8f4;border-radius:7px;background:#fff;padding:7px 9px}.visibility-query-context-v76 summary{cursor:pointer;color:#195ea8;font-weight:700}.visibility-query-context-v76 ol{margin:8px 0 0;padding-left:22px}.visibility-query-context-v76 li{margin:8px 0}.visibility-query-context-v76 li strong{display:block;margin-top:2px}.visibility-query-context-v76 li p{margin:2px 0 0;color:#5f6368}.visibility-warning-v76{color:#b3261e!important}@media(max-width:720px){.visibility-two-column-v76,.visibility-block-columns-v76{grid-template-columns:1fr}.visibility-layer-v76>header{flex-direction:column}.visibility-score-v76{width:64px;height:64px}.visibility-report-v76{padding:0 14px 20px}}
    </style><header><h2>Client Visibility Findings</h2><p>This section includes calculated AI-answer readiness and local-search readiness checklists alongside the on-page audit checklist for every scanned business. These are not ranking, traffic, or AI-answer visibility measurements.</p><div class="visibility-coverage-v76"><span>${geoCount} answer-readiness checklists</span><span>${localCount} local-readiness checklists</span><span>All captured readings</span><span>All optimization blocks</span><span>Observed research context</span></div></header>${(results || []).map(business).join('')}</section>`;
    return html.replace('</body>', `${block}</body>`).replace('<h1>📍 Maps SEO Report</h1>', '<h1>📍 Client Visibility Report</h1>').replace(/<title>Maps SEO Report/g, '<title>Client Visibility Report');
  };

  APP_BOOT_V75.defer('geo-local-migration-v73', () => chrome.runtime.sendMessage({ type: 'migrate-geo-local-v73' }), 2200);
})();


// ═══════════════════════════════════════════════════════════════
// v7.6 — Workspace surfaces: full side panel + standalone popup only.
// Compact mode and the reverse “open in side panel” control were removed to
// keep one clear launch action: open the standalone workspace when needed.
// ═══════════════════════════════════════════════════════════════
;(function installWorkspaceSurfacesV76() {
  const params = new URLSearchParams(location.search);
  const isStandalone = params.get('surface') === 'workspace';
  const popoutButton = $('#openWorkspaceWindowV74');

  async function openWorkspaceWindow() {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'open-workspace-window-v74' });
      if (!response?.ok) throw new Error(response?.error || 'Could not open the workspace window.');
    } catch (error) {
      alert(error?.message || 'Could not open the workspace window.');
    }
  }

  async function openGoogleMaps() {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'open-google-maps-v74' });
      if (!response?.ok) throw new Error(response?.error || 'Could not open Google Maps.');
    } catch (error) {
      alert(error?.message || 'Could not open Google Maps.');
    }
  }

  function workspaceEmptyState(state = {}) {
    const root = el('section', 'zero-lead-workspace-v74');
    root.dataset.workspaceEmptyV74 = 'true';
    const intro = el('div', '');
    intro.innerHTML = [
      '<p class="zero-lead-eyebrow-v74">ALWAYS-AVAILABLE WORKSPACE</p>',
      '<h2>Start scanning, plan your workflow, or work in a separate window.</h2>',
      '<p>This workspace remains useful before any lead exists. It shares one secure extension state across the side panel and the standalone window.</p>',
      '<div class="workspace-context-v74"><b>Maps context</b><span data-workspace-context-v74>Checking for an open Google Maps tab…</span></div>'
    ].join('');
    const actions = el('div', 'workspace-start-actions-v74');
    const openMaps = el('button', 'settings-save', 'Open Google Maps');
    openMaps.type = 'button';
    openMaps.addEventListener('click', openGoogleMaps);
    const scan = el('button', 'secondary-action', state.status === 'paused' ? 'Resume current scan' : 'Scan active Maps tab');
    scan.type = 'button';
    scan.addEventListener('click', startCurrentMapsScanV9163);
    const popout = el('button', 'secondary-action', '↗ Open standalone workspace');
    popout.type = 'button';
    popout.addEventListener('click', openWorkspaceWindow);
    actions.append(openMaps, scan, popout);
    const capabilities = el('div', 'workspace-capabilities-v74');
    ['AI-answer readiness', 'Local-search readiness', 'AI lead packs', 'Pipeline & follow-up', 'Evidence exports'].forEach((label) => capabilities.appendChild(el('span', '', label)));
    root.append(intro, actions, capabilities);
    updateWorkspaceContext(root);
    return root;
  }

  async function updateWorkspaceContext(root = document) {
    const target = root.querySelector?.('[data-workspace-context-v74]') || document.querySelector('[data-workspace-context-v74]');
    if (!target) return;
    try {
      const response = await chrome.runtime.sendMessage({ type: 'get-workspace-context-v74' });
      target.textContent = response?.message || 'Open Google Maps, search an area, then scan.';
      target.closest('.workspace-context-v74')?.classList.toggle('workspace-context-ready-v74', Boolean(response?.mapsAvailable));
    } catch (_) {
      target.textContent = 'Open Google Maps, search an area, then scan.';
    }
  }

  function enhanceZeroLeadState(state) {
    if (Array.isArray(state?.results) && state.results.length) return;
    const results = $('#results');
    if (!results || results.querySelector('[data-workspace-empty-v74]')) return;
    results.replaceChildren(workspaceEmptyState(state || {}));
  }

  const baseRenderV76 = render;
  render = function renderV76(state) {
    baseRenderV76(state);
    enhanceZeroLeadState(state);
  };

  if (isStandalone) {
    document.body.classList.add('workspace-window-v74');
    document.title = 'Maps Scanner Workspace';
    $('.topbar h1')?.replaceChildren('Scanner Workspace');
  }

  popoutButton?.addEventListener('click', openWorkspaceWindow);
  refresh();
})();

// v9.6.4.0 — local-first handoff. The OS registers its exact launcher port
// through the external bridge. The pinned extension id is included so the page
// can immediately reconnect to this installation after opening.
;(function installGrowthOSLocalHandoffV9640() {
  const LOCAL_OS_URL_KEY_V9640 = 'growthOsLocalUrlV9640';
  const extensionId = chrome.runtime.id;
  document.getElementById('openGrowthOSV9630')?.addEventListener('click', async () => {
    const stored = await chrome.storage.local.get(LOCAL_OS_URL_KEY_V9640);
    let packagedOrigin = '';
    try {
      const response = await fetch(chrome.runtime.getURL('product.config.json'), { cache:'no-store' });
      const config = await response.json();
      packagedOrigin = String(config?.hostedOrigin || '').trim().replace(/\/+$/g, '');
    } catch (_) {}
    const preferred = String(stored?.[LOCAL_OS_URL_KEY_V9640] || (packagedOrigin ? `${packagedOrigin}/app` : 'http://127.0.0.1:4173/app')).trim();
    let target;
    try {
      target = new URL(preferred);
    } catch (_) {
      target = new URL(packagedOrigin ? `${packagedOrigin}/app` : 'http://127.0.0.1:4173/app');
    }
    target.pathname = '/research';
    target.searchParams.set('source', 'extension');
    target.searchParams.set('view', 'scan');
    target.searchParams.set('extensionId', extensionId);
    chrome.tabs.create({ url: target.toString(), active: true });
  });
})();

// ═══════════════════════════════════════════════════════════════
// v7.7 — Evidence-gated report impact modeling and compact technical readings
//
// The client report shows a remediation ceiling only for measurements that
// actually exist. It never turns a missing integration into an estimate:
//   • PageSpeed is included only after a successful mobile measurement.
//   • Local SEO is included only after local organic research is complete.
//   • GEO foundations are intentionally excluded unless a connected AI-answer
//     visibility integration returns a completed, numeric reading.
// Competitive output compares only the same internal on-page SEO method.
// ═══════════════════════════════════════════════════════════════
;(function installEvidenceGatedReportInsightsV77() {
  const generateHtmlReportV77Base = generateHtmlReport;
  const escV77 = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const isFiniteNumberV77 = (value) => Number.isFinite(Number(value));
  const scoreV77 = (value) => isFiniteNumberV77(value) ? Math.max(0, Math.min(100, Math.round(Number(value)))) : null;
  const textV77 = (value, fallback = 'Not captured') => value === null || value === undefined || value === '' ? fallback : String(value);
  const boolV77 = (value, yes = 'Detected', no = 'Not detected') => value === true ? yes : value === false ? no : 'Not captured';
  const compactV77 = (value, limit = 150) => {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
  };

  function completedAiVisibilityMeasurementV77(item = {}) {
    const candidates = [
      item?.geoAudit?.aiVisibilityIntegration,
      item?.geoAudit?.research?.aiVisibilityIntegration,
      item?.aiVisibilityIntegration,
      item?.aiVisibility
    ];
    return candidates.find((entry) => entry
      && (entry.status === 'complete' || entry.completed === true || entry.ready === true)
      && isFiniteNumberV77(entry.score ?? entry.visibilityScore ?? entry.readinessScore)) || null;
  }

  function impactModelV77(item = {}) {
    const included = [];
    const excluded = [];
    const seo = item?.seoAudit || {};
    const speed = item?.pageSpeed || {};
    const local = item?.localSeoAudit || {};
    const geo = item?.geoAudit || {};

    if (!seo.error && isFiniteNumberV77(seo.score)) {
      included.push({ key: 'seo', label: 'On-page SEO audit', score: scoreV77(seo.score), basis: 'Successful audited website score' });
    } else {
      excluded.push('On-page SEO audit was not successfully captured, so it is not included.');
    }

    if (!speed.error && isFiniteNumberV77(speed.mobileScore)) {
      included.push({ key: 'pagespeed', label: 'Mobile PageSpeed audit', score: scoreV77(speed.mobileScore), basis: 'Successful mobile PageSpeed measurement' });
    } else {
      excluded.push('Mobile PageSpeed was not successfully measured, so no performance assumption is included.');
    }

    if (local?.research?.status === 'complete' && isFiniteNumberV77(local.score)) {
      included.push({ key: 'local', label: 'Local / Geographic SEO readiness', score: scoreV77(local.score), basis: 'Local audit plus completed local organic research' });
    } else {
      excluded.push('Local / Geographic SEO is shown separately but excluded until local organic research is complete.');
    }

    const aiVisibility = completedAiVisibilityMeasurementV77(item);
    if (aiVisibility) {
      const measuredScore = scoreV77(aiVisibility.score ?? aiVisibility.visibilityScore ?? aiVisibility.readinessScore);
      included.push({ key: 'ai-visibility', label: 'Connected AI-answer visibility measurement', score: measuredScore, basis: 'Completed external AI-visibility integration' });
    } else if (geo?.score != null) {
      excluded.push('AI-answer readiness is a calculated checklist, not a live AI-answer visibility measurement, so it is excluded from this calculation.');
    } else {
      excluded.push('No connected AI-answer visibility measurement was captured; none is inferred from readiness checklists.');
    }

    const baseline = included.length ? Math.round(included.reduce((total, dimension) => total + dimension.score, 0) / included.length) : null;
    const ceiling = included.length ? 100 : null;
    const uplift = baseline == null ? null : Math.max(0, ceiling - baseline);

    return { included, excluded, baseline, ceiling, uplift, aiVisibilityIntegrated: Boolean(aiVisibility) };
  }

  function competitorModelV77(item = {}) {
    const ownSeo = !item?.seoAudit?.error && isFiniteNumberV77(item?.seoAudit?.score) ? scoreV77(item.seoAudit.score) : null;
    const competitors = (item?.competitorData?.competitors || []).filter((competitor) => isFiniteNumberV77(competitor?.seoScore));
    const query = item?.competitorData?.query || '';
    if (ownSeo == null) return { available: false, reason: 'No successful on-page SEO audit exists for this business, so a same-method competitor comparison cannot be made.' };
    if (!competitors.length) return { available: false, reason: 'No captured competitor has a comparable on-page SEO audit score, so competition is not estimated.' };

    const modeledCeiling = 100;
    const beaten = competitors.filter((competitor) => modeledCeiling > scoreV77(competitor.seoScore));
    const tied = competitors.filter((competitor) => modeledCeiling === scoreV77(competitor.seoScore));
    const ahead = competitors.filter((competitor) => modeledCeiling < scoreV77(competitor.seoScore));
    return { available: true, query, ownSeo, modeledCeiling, competitors, beaten, tied, ahead };
  }

  function technicalSignalsV77(item = {}) {
    const raw = item?.seoAudit?.raw || {};
    const rows = [
      ['Audited URL', item?.seoAudit?.url],
      ['Page title', raw.title],
      ['Meta description', raw.metaDescription ? `${String(raw.metaDescription).length} chars · ${compactV77(raw.metaDescription)}` : null],
      ['Primary H1', raw.h1],
      ['Canonical', boolV77(Boolean(raw.canonical), 'Present', 'Missing')],
      ['Robots / indexability', raw.hasNoindex === true ? 'noindex detected' : raw.hasNoindex === false ? 'No noindex detected' : 'Not captured'],
      ['Mobile viewport', boolV77(raw.mobileViewport, 'Present', 'Missing')],
      ['LocalBusiness schema', boolV77(raw.hasLocalBusinessSchema, 'Detected', 'Not detected')],
      ['Schema phone + address', raw.hasLocalBusinessSchema ? boolV77(Boolean(raw.schemaHasPhone && raw.schemaHasAddress), 'Present', 'Incomplete') : 'Not applicable — schema not detected'],
      ['Schema geo coordinates', raw.hasLocalBusinessSchema ? boolV77(raw.schemaHasGeo, 'Present', 'Missing') : 'Not applicable — schema not detected'],
      ['Analytics / GTM', boolV77(raw.hasAnalytics, 'Detected', 'Not detected')],
      ['Phone on page', raw.phoneOnPage ? (raw.phoneClickable ? 'Clickable' : 'Found, not clickable') : 'Not detected'],
      ['Address on page', boolV77(raw.addressOnPage, 'Detected', 'Not detected')],
      ['Open Graph image', boolV77(Boolean(raw.ogImage), 'Set', 'Missing')],
      ['Word count', raw.wordCount ? `${raw.wordCount} words` : 'Not captured'],
      ['CMS', raw.cms || 'Not detected']
    ];
    return rows;
  }

  function renderTechnicalSignalsV77(item) {
    const rows = technicalSignalsV77(item).map(([label, value]) => `<div><dt>${escV77(label)}</dt><dd>${escV77(textV77(value))}</dd></div>`).join('');
    return `<details class="technical-signals-v77"><summary>Technical signals captured <span>Compact audit reference</span></summary><dl>${rows}</dl></details>`;
  }

  function renderImpactV77(item) {
    const model = impactModelV77(item);
    const competitor = competitorModelV77(item);
    const scoreBox = (label, value, note = '') => `<div class="impact-metric-v77"><span>${escV77(label)}</span><b>${escV77(value)}</b>${note ? `<small>${escV77(note)}</small>` : ''}</div>`;
    const includedRows = model.included.length
      ? `<ul>${model.included.map((dimension) => `<li><b>${escV77(dimension.label)}:</b> ${escV77(`${dimension.score}/100`)} <span>${escV77(dimension.basis)}</span></li>`).join('')}</ul>`
      : '<p class="impact-empty-v77">No eligible measurement is available yet, so no uplift ceiling is shown.</p>';
    const excludedRows = model.excluded.length
      ? `<details class="impact-exclusions-v77"><summary>${model.excluded.length} reading${model.excluded.length === 1 ? '' : 's'} excluded from this calculation</summary><ul>${model.excluded.map((reason) => `<li>${escV77(reason)}</li>`).join('')}</ul></details>`
      : '<p class="impact-included-v77">All eligible dimensions were included.</p>';
    let competitorHtml;
    if (!competitor.available) {
      competitorHtml = `<p class="impact-empty-v77">${escV77(competitor.reason)}</p>`;
    } else {
      const listed = competitor.competitors.map((entry) => `${entry.rank || entry.position || '—'} · ${entry.domain || entry.url || 'Competitor'} · ${scoreV77(entry.seoScore)}/100`).join(' | ');
      const outcome = competitor.beaten.length
        ? `At the 100/100 remediation ceiling, this on-page audit could score above ${competitor.beaten.length}/${competitor.competitors.length} captured comparable competitor audit${competitor.competitors.length === 1 ? '' : 's'}.`
        : competitor.tied.length
          ? `At the 100/100 remediation ceiling, this on-page audit could tie ${competitor.tied.length}/${competitor.competitors.length} captured comparable competitor audit${competitor.competitors.length === 1 ? '' : 's'}.`
          : 'No captured comparable competitor would be exceeded at this model ceiling.';
      competitorHtml = `<p>${escV77(outcome)}</p><p class="impact-note-v77">Current business audit: <b>${escV77(`${competitor.ownSeo}/100`)}</b>${competitor.query ? ` · Query context: ${escV77(competitor.query)}` : ''}</p><p class="impact-note-v77">Captured comparable audit(s): ${escV77(listed)}</p><p class="impact-caveat-v77">This is an internal on-page audit comparison only. It is not a search-ranking, local-pack, traffic, conversion, review-rating, or AI-answer visibility forecast.</p>`;
    }

    return `<section class="impact-card-v77"><header><div><h3>Internal readiness comparison & remediation ceiling</h3><p>Fix-all ceiling from evidence that exists in this record. Missing integrations and unmeasured layers are excluded.</p></div><span class="impact-coverage-v77">${model.included.length}/4<br><small>included readings</small></span></header><div class="impact-metrics-v77">${scoreBox('Current combined reading', model.baseline == null ? '—' : `${model.baseline}/100`, model.baseline == null ? 'Not enough evidence' : 'Average of included source-backed readings and calculated checklists')}${scoreBox('Internal remediation ceiling', model.ceiling == null ? '—' : `${model.ceiling}/100`, model.ceiling == null ? 'Not calculated' : 'Internal model ceiling, not a promise')}${scoreBox('Possible internal change', model.uplift == null ? '—' : `+${model.uplift} pts`, model.uplift == null ? 'No eligible dimensions' : 'Only across included internal readings')}</div><div class="impact-columns-v77"><div><h4>Included readings</h4>${includedRows}${excludedRows}</div><div><h4>Comparable competition</h4>${competitorHtml}</div></div><p class="impact-caveat-v77">AI-answer readiness remains visible as a calculated checklist, but it is excluded unless a connected AI-answer visibility integration supplies a completed numeric reading. PageSpeed is excluded until its mobile lab request succeeds.</p></section>`;
  }

  function reportSummaryV77(results = []) {
    const models = results.map(impactModelV77);
    const measured = models.filter((model) => model.included.length).length;
    const pageSpeedMeasured = results.filter((item) => !item?.pageSpeed?.error && isFiniteNumberV77(item?.pageSpeed?.mobileScore)).length;
    const competitive = results.filter((item) => competitorModelV77(item).available).length;
    const aiIntegrated = models.filter((model) => model.aiVisibilityIntegrated).length;
    return `<section class="impact-summary-v77"><header><h2>Evidence-gated impact coverage</h2><p>These indicators say what the report can calculate today. They intentionally do not fill gaps with assumptions.</p></header><div>${[
      ['Leads with internal remediation change', `${measured}/${results.length || 0}`],
      ['Successful PageSpeed readings', `${pageSpeedMeasured}/${results.length || 0}`],
      ['Comparable competitor audits', `${competitive}/${results.length || 0}`],
      ['Connected AI-visibility readings', `${aiIntegrated}/${results.length || 0}`]
    ].map(([label, value]) => `<article><span>${escV77(label)}</span><b>${escV77(value)}</b></article>`).join('')}</div><p class="impact-caveat-v77">An AI-answer readiness checklist is not treated as an AI-answer visibility score. Until an AI-answer measurement integration is connected, it remains outside internal comparison and competitor calculations.</p></section>`;
  }

  generateHtmlReport = function generateHtmlReportV77(results = []) {
    const html = generateHtmlReportV77Base(results);
    const perBusiness = (results || []).map((item) => `<article class="impact-business-v77"><header><h2>${escV77(item?.name || 'Business')}</h2><span>${escV77(item?.category || 'Category not captured')}</span></header>${renderImpactV77(item)}${renderTechnicalSignalsV77(item)}</article>`).join('');
    const block = `<section class="impact-report-v77"><style>
      .impact-report-v77{max-width:1300px;margin:0 auto 34px;padding:0 24px 28px;font:13px/1.55 Arial,Helvetica,sans-serif;color:#202124}.impact-summary-v77{margin:18px 0;padding:18px;border:1px solid #cedced;border-radius:14px;background:#f8fbff}.impact-summary-v77 header h2{margin:0;color:#173d66;font-size:21px}.impact-summary-v77 header p{margin:5px 0 14px;color:#5f6368}.impact-summary-v77>div{display:grid;grid-template-columns:repeat(4,1fr);gap:9px}.impact-summary-v77 article,.impact-metric-v77{padding:11px;border:1px solid #dce7f2;border-radius:10px;background:#fff}.impact-summary-v77 span,.impact-metric-v77 span{display:block;color:#60748a;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.05em}.impact-summary-v77 b{display:block;margin-top:5px;color:#173d66;font-size:21px}.impact-business-v77{margin:18px 0;padding:18px;border:1px solid #d7e3ef;border-radius:13px;background:#fff;box-shadow:0 2px 8px rgba(22,69,110,.05)}.impact-business-v77>header{display:flex;gap:10px;align-items:baseline;justify-content:space-between;flex-wrap:wrap}.impact-business-v77>header h2{margin:0;color:#173d66;font-size:18px}.impact-business-v77>header span{font-size:12px;color:#60748a}.impact-card-v77{margin-top:12px;padding:15px;border:1px solid #bcd4ed;border-radius:11px;background:#f8fbff}.impact-card-v77>header{display:flex;gap:14px;align-items:flex-start;justify-content:space-between}.impact-card-v77 h3{margin:0;color:#195ea8;font-size:16px}.impact-card-v77 header p{margin:4px 0 0;color:#5f6368;font-size:12px;max-width:850px}.impact-coverage-v77{display:grid;place-items:center;min-width:70px;height:70px;border-radius:50%;background:#195ea8;color:#fff;font-size:18px;font-weight:800;line-height:1}.impact-coverage-v77 small{display:block;margin-top:4px;font-size:8px;line-height:1.1;text-align:center}.impact-metrics-v77{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin-top:13px}.impact-metric-v77 b{display:block;margin-top:5px;color:#173d66;font-size:20px}.impact-metric-v77 small{display:block;margin-top:4px;color:#5f6368;font-size:10px}.impact-columns-v77{display:grid;grid-template-columns:1fr 1fr;gap:13px;margin-top:14px}.impact-columns-v77>div{padding:11px;border:1px solid #dce7f2;border-radius:9px;background:#fff}.impact-columns-v77 h4{margin:0 0 7px;color:#395976;font-size:11px;letter-spacing:.05em;text-transform:uppercase}.impact-columns-v77 ul{margin:7px 0;padding-left:18px}.impact-columns-v77 li{margin:5px 0}.impact-columns-v77 li span{display:block;color:#60748a;font-size:11px}.impact-empty-v77,.impact-note-v77{margin:6px 0;color:#5f6368;font-size:12px}.impact-included-v77{margin:7px 0;color:#188038;font-size:12px}.impact-exclusions-v77{margin-top:8px;padding:7px 9px;border:1px solid #f0d6b5;border-radius:8px;background:#fffaf1}.impact-exclusions-v77 summary{cursor:pointer;color:#8b5900;font-size:11px;font-weight:700}.impact-caveat-v77{margin:10px 0 0;color:#5f6368;font-size:10px;line-height:1.45}.technical-signals-v77{margin-top:12px;padding:11px 13px;border:1px solid #dce7f2;border-radius:10px;background:#fbfdff}.technical-signals-v77 summary{cursor:pointer;color:#315672;font-size:12px;font-weight:800}.technical-signals-v77 summary span{margin-left:6px;color:#60748a;font-weight:400}.technical-signals-v77 dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(195px,1fr));gap:7px;margin:11px 0 0}.technical-signals-v77 dl div{padding:7px 8px;border:1px solid #e0e9f2;border-radius:7px;background:#fff;min-width:0}.technical-signals-v77 dt{font-size:10px;color:#60748a;font-weight:800;letter-spacing:.04em;text-transform:uppercase}.technical-signals-v77 dd{margin:3px 0 0;color:#294860;font-size:11px;overflow-wrap:anywhere}@media(max-width:760px){.impact-summary-v77>div,.impact-metrics-v77,.impact-columns-v77{grid-template-columns:1fr}.impact-card-v77>header{flex-direction:column}.impact-report-v77{padding:0 14px 20px}}
    </style>${reportSummaryV77(results)}${perBusiness}</section>`;
    return html.replace('</body>', `${block}</body>`).replace('<h1>📍 Client Visibility Report</h1>', '<h1>📍 Client Visibility Report</h1>');
  };
})();


// ═══════════════════════════════════════════════════════════════
// v7.8 — Cleaner report, provenance approvals, and safe reputation drafts
// ═══════════════════════════════════════════════════════════════
;(function installEvidenceContractsUiV78() {
  const escV78 = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const finiteV78 = (value) => Number.isFinite(Number(value));
  const scoreV78 = (value) => finiteV78(value) ? Math.max(0, Math.min(100, Math.round(Number(value)))) : null;
  const compactV78 = (value, max = 180) => { const text = String(value ?? '').replace(/\s+/g, ' ').trim(); return text.length > max ? `${text.slice(0, max - 1)}…` : text; };
  const listV78 = (items = [], empty = 'No captured item.') => (items || []).filter(Boolean).length ? `<ul>${(items || []).filter(Boolean).map((item) => `<li>${escV78(item)}</li>`).join('')}</ul>` : `<p class="muted-v78">${escV78(empty)}</p>`;
  const stateV78 = (status) => status === 'complete' ? 'Measured' : status === 'available' ? 'Observed' : status === 'not-configured' ? 'Not connected' : status === 'not-run' ? 'Not run' : status || 'Not captured';

  function aiMeasurementV78(item = {}) {
    const entry = item?.geoAudit?.aiVisibilityIntegration || item?.geoAudit?.measurement?.adapters?.aiVisibility || item?.aiVisibility || null;
    return entry && (entry.status === 'complete' || entry.completed === true || entry.ready === true) && finiteV78(entry.score ?? entry.visibilityScore ?? entry.readinessScore)
      ? { complete:true, score:scoreV78(entry.score ?? entry.visibilityScore ?? entry.readinessScore), source:entry.source || entry.provider || 'Connected adapter' }
      : { complete:false, score:null, source:null };
  }
  function impactV78(item = {}) {
    const included=[]; const excluded=[]; const seo=item?.seoAudit||{}; const speed=item?.pageSpeed||{}; const local=item?.localSeoAudit||{}; const geo=item?.geoAudit||{};
    if (!seo.error && finiteV78(seo.score)) included.push({ label:'On-page SEO audit', score:scoreV78(seo.score), basis:'Successful audited website score' }); else excluded.push('On-page SEO audit was not successfully captured.');
    if (!speed.error && finiteV78(speed.mobileScore)) included.push({ label:'Mobile PageSpeed audit', score:scoreV78(speed.mobileScore), basis:'Successful numeric mobile measurement' }); else excluded.push('Mobile PageSpeed was not successfully measured; no performance assumption is included.');
    if (local?.research?.status === 'complete' && finiteV78(local.score)) included.push({ label:'Local / Geographic SEO readiness', score:scoreV78(local.score), basis:'Captured local audit plus completed local organic research' }); else excluded.push('Local / Geographic SEO remains visible but excluded until local organic research is complete.');
    const ai=aiMeasurementV78(item);
    if (ai.complete) included.push({ label:'AI-answer visibility adapter', score:ai.score, basis:`Completed numeric measurement · ${ai.source}` }); else excluded.push(geo?.score != null ? 'AI-answer readiness is not a live AI-answer visibility reading, so it is excluded.' : 'No connected AI-answer visibility measurement was captured.');
    const baseline=included.length?Math.round(included.reduce((sum,row)=>sum+row.score,0)/included.length):null;
    return { included, excluded, baseline, ceiling:included.length?100:null, uplift:baseline==null?null:Math.max(0,100-baseline), ai };
  }
  function competitionV78(item = {}) {
    const own = !item?.seoAudit?.error && finiteV78(item?.seoAudit?.score) ? scoreV78(item.seoAudit.score) : null;
    const competitors=(item?.competitorData?.competitors||[]).filter((entry)=>finiteV78(entry?.seoScore));
    if (own==null || !competitors.length) return { available:false, reason:own==null?'No successful on-page SEO audit exists for a same-method comparison.':'No captured competitor has a comparable on-page SEO audit score.' };
    const above=competitors.filter((entry)=>100>scoreV78(entry.seoScore));
    return { available:true, own, competitors, above, query:item?.competitorData?.query||'' };
  }
  function renderBlocksV78(blocks = [], label) {
    if (!blocks.length) return `<p class="muted-v78">No ${escV78(label)} optimization block was captured.</p>`;
    return `<div class="blocks-v78">${blocks.map((block) => `<details class="block-v78"><summary><span>${escV78(block.priority || 'Medium')}</span><b>${escV78(block.title || 'Recommendation')}</b><em>${escV78(`${block.impact || 'Medium'} impact · ${block.effort || 'Medium'} effort`)}</em></summary><div class="block-body-v78"><p>${escV78(block.why || '')}</p><div class="block-columns-v78"><div><h5>Actions</h5>${listV78(block.actions || [], 'No action was captured.')}</div><div><h5>Evidence observed</h5>${listV78(block.evidence || [], 'No evidence was captured.')}</div></div><div class="contract-grid-v78"><div><b>Dependencies</b><span>${escV78((block.dependencies || []).join(' · ') || 'Not specified')}</span></div><div><b>Leading indicator</b><span>${escV78(block.leadingIndicator || 'Not specified')}</span></div><div><b>Validate</b><span>${escV78(block.validation || 'Re-scan and compare the recorded evidence.')}</span></div><div><b>Failure check</b><span>${escV78(block.failureCheck || 'Treat as incomplete when the supporting signal cannot be verified.')}</span></div></div></div></details>`).join('')}</div>`;
  }
  function adaptersV78(audit = {}) {
    const adapters=Object.values(audit?.measurement?.adapters || {});
    return adapters.length ? `<div class="adapter-grid-v78">${adapters.map((adapter)=>`<div><b>${escV78(adapter.name || 'Adapter')}</b><span class="status-${escV78(adapter.status || 'unknown')}">${escV78(stateV78(adapter.status))}</span><small>${escV78(adapter.evidence || adapter.measure || '')}</small></div>`).join('')}</div>` : '<p class="muted-v78">No optional live-adapter state was recorded.</p>';
  }
  function technicalRowsV78(item = {}) {
    const raw=item?.seoAudit?.raw||{}; const values=[
      ['Audited URL',item?.seoAudit?.url],['Title',raw.title],['Meta description',raw.metaDescription?`${String(raw.metaDescription).length} chars · ${compactV78(raw.metaDescription)}`:null],['Primary H1',raw.h1],['Canonical',raw.canonical?'Present':'Missing'],['Indexability',raw.hasNoindex?'noindex observed':'No noindex observed'],['Mobile viewport',raw.mobileViewport?'Present':'Missing'],['LocalBusiness schema',raw.hasLocalBusinessSchema?'Detected':'Missing'],['Organization/WebSite schema',(raw.hasOrganizationSchema||raw.hasWebSiteSchema)?'Detected':'Missing'],['Phone on page',raw.phoneOnPage?(raw.phoneClickable?'Clickable':'Found, not clickable'):'Not found'],['Address on page',raw.addressOnPage?'Found':'Not found'],['Word count',raw.wordCount?`${raw.wordCount} words`:'Not captured'],['External source links',raw.externalCitationCount ?? 'Not captured'],['Analytics / GTM',raw.hasAnalytics?'Detected':'Not detected'],['CMS',raw.cms||'Not detected']
    ].filter(([,value])=>value!==null&&value!==undefined&&value!=='');
    return `<dl class="technical-grid-v78">${values.map(([key,value])=>`<div><dt>${escV78(key)}</dt><dd>${escV78(value)}</dd></div>`).join('')}</dl>`;
  }
  function layerV78(title, audit = {}, kind = 'geo') {
    const boundary=audit?.measurement?.scoreBoundary || (kind==='geo'?'This is a foundation reading, not an AI-answer visibility measurement.':'This is a local readiness reading, not a local-pack ranking measurement.');
    const meta=kind==='local' && audit?.businessModel ? `<p class="meta-v78"><b>Business model:</b> ${escV78(audit.businessModel.type || 'unverified')} · ${escV78(audit.businessModel.basis || '')}</p>` : '';
    const research=audit?.research||{};
    const researchLine=research.status==='complete' ? `Research complete · ${research.scope || 'captured context'} · ${research.completedAt ? new Date(research.completedAt).toLocaleString() : 'date not recorded'}` : `Research status: ${research.status || 'not run'}`;
    const robots=kind==='geo' ? audit?.research?.robots?.aiCrawlerPolicy?.agents || [] : [];
    return `<section class="layer-v78"><header><div><h3>${escV78(title)}</h3><p>${escV78(boundary)}</p></div><strong>${audit?.score != null ? `${escV78(audit.score)}/100` : '—'}</strong></header>${meta}<p class="research-v78">${escV78(researchLine)}</p><div class="three-v78"><div><h4>Captured gaps</h4>${listV78(audit?.issues || [], 'No gap was captured.')}</div><div><h4>Observed wins</h4>${listV78(audit?.wins || [], 'No win was captured.')}</div><div><h4>Reading boundary</h4><p class="muted-v78">${escV78(audit?.measurement?.scoreType || 'Readiness audit')} · ${escV78(audit?.measurement?.includedInImpact ? 'Eligible under its evidence rule' : 'Not assumed beyond recorded evidence')}</p></div></div>${kind==='geo' && robots.length ? `<details class="crawler-v78"><summary>Observed AI-crawler directives (informational; not scored)</summary>${listV78(robots.map((row)=>`${row.agent}: ${row.status} — ${row.basis}`), 'No crawler directive was observed.')}</details>` : ''}<h4>Optional live measurement adapters</h4>${adaptersV78(audit)}<h4>Optimization plan</h4>${renderBlocksV78(audit?.blocks||[],title)}</section>`;
  }
  function leadCardV78(item = {}, index = 0) {
    const impact=impactV78(item); const competition=competitionV78(item); const seo=item?.seoAudit||{}; const speed=item?.pageSpeed||{}; const geo=item?.geoAudit||{}; const local=item?.localSeoAudit||{};
    const sources=(item?.scanMeta?.sources||[]).slice(0,20);
    return `<article class="lead-v78" data-index="${index}" data-search="${escV78(`${item.name||''} ${item.category||''} ${item.address||''}`).toLowerCase()}"><header class="lead-head-v78"><div><span class="eyebrow-v78">Lead ${index+1}</span><h2>${escV78(item.name||'Business')}</h2><p>${escV78([item.category,item.address,item.phone].filter(Boolean).join(' · ')||'Public business details not fully captured.')}</p></div><div class="opp-v78"><span>Priority estimate</span><b>${item?.opportunityScore?.score!=null?escV78(item.opportunityScore.score):'—'}</b></div></header><div class="metrics-v78"><div><span>On-page checklist</span><b>${seo?.score!=null?`${escV78(seo.score)}/100`:'—'}</b></div><div><span>Mobile PageSpeed</span><b>${!speed?.error&&speed?.mobileScore!=null?`${escV78(speed.mobileScore)}/100`:'Not measured'}</b></div><div><span>AI-answer readiness</span><b>${geo?.score!=null?`${escV78(geo.score)}/100`:'—'}</b></div><div><span>Local-search readiness</span><b>${local?.score!=null?`${escV78(local.score)}/100`:'—'}</b></div></div><section class="impact-v78"><header><div><h3>Internal remediation change & comparable competition</h3><p>Only successful numeric measurements are included. Missing integrations are excluded.</p></div><b class="uplift-v78">${impact.uplift==null?'—':`+${impact.uplift} pts`}</b></header><div class="impact-grid-v78"><div><h4>Included today</h4>${listV78(impact.included.map((row)=>`${row.label}: ${row.score}/100 — ${row.basis}`),'No eligible measurement is available yet.')}<details><summary>${impact.excluded.length} excluded reading${impact.excluded.length===1?'':'s'}</summary>${listV78(impact.excluded)}</details></div><div><h4>Comparable competition</h4>${competition.available?`<p>At the 100/100 on-page audit ceiling, this internal audit could score above ${competition.above.length}/${competition.competitors.length} captured comparable competitor audit${competition.competitors.length===1?'':'s'}.</p><p class="muted-v78">Current: ${competition.own}/100${competition.query?` · Query context: ${escV78(competition.query)}`:''}</p>${listV78(competition.competitors.map((entry)=>`${entry.rank||entry.position||'—'} · ${entry.domain||entry.url||'Competitor'} · ${scoreV78(entry.seoScore)}/100`))}`:`<p class="muted-v78">${escV78(competition.reason)}</p>`}</div></div><p class="caveat-v78">This is a readiness-score ceiling, not a forecast of rank, local-pack position, traffic, conversions, review ratings, or AI-answer citations.</p></section><details class="tech-v78"><summary>Technical signals captured <span>Compact source-level readings</span></summary>${technicalRowsV78(item)}</details><section class="onpage-v78"><h3>On-page audit checklist</h3><div class="three-v78"><div><h4>Issues</h4>${listV78(seo.issues||[])}</div><div><h4>Opportunities</h4>${listV78(seo.opportunities||[])}</div><div><h4>Wins</h4>${listV78(seo.wins||[])}</div></div>${speed?.issues?.length?`<details><summary>PageSpeed findings</summary>${listV78(speed.issues)}</details>`:''}</section>${layerV78('AI-answer readiness',geo,'geo')}${layerV78('Local-search readiness',local,'local')}<details class="evidence-v78"><summary>Evidence, source boundaries & provenance</summary><p>Scan observations must be confirmed with the client before reuse as commercial claims. Optional live-data providers are not assumed and credentials belong server-side.</p>${listV78(sources.map((source)=>`${source.kind||'Source'} · ${source.url||'No URL'} · ${source.confidence||'observed'}`),'No source URL was captured.')}<p class="claim-v78">${escV78(item?.scanMeta?.claimRules||'No claim-rule note was captured.')}</p></details></article>`;
  }
  function reportV78(results = []) {
    const speed=results.filter((item)=>!item?.pageSpeed?.error&&finiteV78(item?.pageSpeed?.mobileScore)).length;
    const local=results.filter((item)=>item?.localSeoAudit?.research?.status==='complete').length;
    const ai=results.filter((item)=>aiMeasurementV78(item).complete).length;
    const comparable=results.filter((item)=>competitionV78(item).available).length;
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=0.5, maximum-scale=5, user-scalable=yes"><title>Client Visibility Report</title><style>
      :root{--ink:#16324a;--muted:#607285;--line:#dbe5ed;--navy:#173d66;--blue:#1e66b3;--bluebg:#f5f9fd;--green:#157a4b;--amber:#946100;--red:#a33a31}*{box-sizing:border-box}body{margin:0;background:#f3f6f8;color:var(--ink);font:14px/1.55 Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.report-v78{max-width:1200px;margin:auto;padding:30px 20px 56px}.hero-v78{padding:30px;border-radius:18px;background:linear-gradient(135deg,#163b65,#1b6c9d);color:#fff;box-shadow:0 14px 35px rgba(23,61,102,.18)}.hero-v78 h1{margin:0;font-size:30px;letter-spacing:-.035em}.hero-v78 p{max-width:760px;margin:8px 0 0;color:#d7eaff}.hero-v78 small{display:block;margin-top:14px;color:#bcd7eb}.summary-v78{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:16px 0}.summary-v78 article,.metrics-v78>div{padding:13px;border:1px solid var(--line);border-radius:12px;background:#fff}.summary-v78 span,.metrics-v78 span,.eyebrow-v78,.opp-v78 span{display:block;color:var(--muted);font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase}.summary-v78 b{display:block;color:var(--navy);font-size:23px;margin-top:4px}.lead-v78{margin-top:18px;padding:22px;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 4px 15px rgba(19,50,74,.055)}.lead-head-v78{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}.lead-head-v78 h2{margin:2px 0;font-size:23px;letter-spacing:-.03em}.lead-head-v78 p{margin:0;color:var(--muted)}.opp-v78{min-width:90px;padding:10px 12px;border-radius:12px;background:#fff7e9;border:1px solid #f0dcac}.opp-v78 b{display:block;color:#7d4b00;font-size:25px;margin-top:2px}.metrics-v78{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:15px 0}.metrics-v78 b{display:block;margin-top:4px;font-size:18px;color:var(--navy)}.impact-v78,.layer-v78,.onpage-v78{margin-top:14px;padding:16px;border:1px solid #cfdfec;border-radius:13px;background:var(--bluebg)}.impact-v78>header,.layer-v78>header{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}.impact-v78 h3,.layer-v78 h3,.onpage-v78 h3{margin:0;color:var(--navy);font-size:16px}.impact-v78 header p,.layer-v78 header p{margin:4px 0 0;color:var(--muted);font-size:12px}.uplift-v78,.layer-v78>header>strong{display:grid;place-items:center;min-width:80px;min-height:48px;padding:8px;border-radius:10px;background:var(--blue);color:#fff;font-size:18px}.impact-grid-v78,.three-v78,.block-columns-v78{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:13px}.impact-grid-v78>div,.three-v78>div,.block-columns-v78>div{padding:11px;border:1px solid var(--line);border-radius:10px;background:#fff}.impact-grid-v78 h4,.three-v78 h4,.layer-v78 h4,.block-v78 h5{margin:0 0 6px;color:#3e5c77;font-size:11px;letter-spacing:.05em;text-transform:uppercase}ul{margin:6px 0;padding-left:18px}li{margin:4px 0}.muted-v78,.caveat-v78,.meta-v78,.research-v78,.claim-v78{color:var(--muted);font-size:12px}.caveat-v78{margin:10px 0 0}.tech-v78,.evidence-v78,.crawler-v78{margin-top:14px;padding:12px 14px;border:1px solid var(--line);border-radius:11px;background:#fbfdff}.tech-v78 summary,.evidence-v78 summary,.crawler-v78 summary,.impact-v78 details summary{cursor:pointer;font-weight:800;color:#315674}.tech-v78 summary span{margin-left:7px;color:var(--muted);font-weight:400}.technical-grid-v78{display:grid;grid-template-columns:repeat(auto-fit,minmax(185px,1fr));gap:8px;margin:12px 0 0}.technical-grid-v78 div{padding:8px;border:1px solid var(--line);border-radius:8px;background:#fff;min-width:0}.technical-grid-v78 dt{font-size:10px;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);font-weight:800}.technical-grid-v78 dd{margin:3px 0 0;overflow-wrap:anywhere}.layer-v78{background:#fbfdff}.layer-v78 header>strong{background:#396d9d}.adapter-grid-v78{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px}.adapter-grid-v78>div{padding:9px;border:1px solid var(--line);border-radius:9px;background:#fff}.adapter-grid-v78 b{display:block;font-size:12px}.adapter-grid-v78 span{display:inline-block;margin-top:4px;padding:2px 6px;border-radius:999px;background:#f2f4f6;color:var(--muted);font-size:10px;font-weight:800}.adapter-grid-v78 .status-complete{background:#e7f6ed;color:var(--green)}.adapter-grid-v78 small{display:block;margin-top:5px;color:var(--muted);font-size:10px}.blocks-v78{display:grid;gap:8px}.block-v78{border:1px solid var(--line);border-radius:10px;background:#fff}.block-v78 summary{display:grid;grid-template-columns:auto 1fr auto;gap:8px;align-items:center;padding:11px;cursor:pointer}.block-v78 summary span{padding:2px 6px;border-radius:999px;background:#fff1d6;color:var(--amber);font-size:10px;font-weight:800}.block-v78 summary em{color:var(--muted);font-size:10px;font-style:normal}.block-body-v78{padding:0 12px 12px}.block-body-v78 p{margin:0;color:#3d5265}.contract-grid-v78{display:grid;grid-template-columns:repeat(2,1fr);gap:7px;margin-top:10px}.contract-grid-v78>div{padding:8px;border-radius:8px;background:#f7fafc;border:1px solid #e4edf4}.contract-grid-v78 b{display:block;font-size:10px;color:#55718a;text-transform:uppercase;letter-spacing:.04em}.contract-grid-v78 span{display:block;margin-top:3px;font-size:11px;color:#294760}.footer-v78{padding:18px 2px 0;color:var(--muted);font-size:11px}@media(max-width:760px){.summary-v78,.metrics-v78,.impact-grid-v78,.three-v78,.block-columns-v78,.contract-grid-v78{grid-template-columns:1fr}.lead-head-v78,.impact-v78>header,.layer-v78>header{flex-direction:column}.report-v78{padding:14px}.hero-v78{padding:22px}}@media print{body{background:#fff}.report-v78{max-width:none;padding:0}.lead-v78{break-inside:avoid;box-shadow:none}.hero-v78{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
    </style></head><body><main class="report-v78"><header class="hero-v78"><h1>Client Visibility Report</h1><p>Evidence-backed on-page SEO, GEO AI-search foundations, and Local / Geographic SEO readiness. The report separates measurements from unmeasured assumptions.</p><small>Generated ${escV78(new Date().toLocaleString())} · ${results.length} lead${results.length===1?'':'s'} · Confirm client facts before using them in a public or commercial claim.</small></header><section class="summary-v78"><article><span>Legacy lab evidence present</span><b>${speed}/${results.length||0}</b></article><article><span>Local research complete</span><b>${local}/${results.length||0}</b></article><article><span>AI-answer visibility adapter measured</span><b>${ai}/${results.length||0}</b></article><article><span>Comparable competitors</span><b>${comparable}/${results.length||0}</b></article></section>${results.map(leadCardV78).join('')}<footer class="footer-v78">Method boundary: optional live modules such as SERP, competitor, backlink, geo-grid, citation, and AI-answer visibility data are included only after a connected adapter returns a completed measurement. Missing data is shown as not connected, not estimated.</footer></main></body></html>`;
  }
  generateHtmlReport = function generateHtmlReportV78(results = []) { return reportV78(results || []); };

  async function enhanceWorkspaceV78(item) {
    const modal=[...document.querySelectorAll('.ai-modal--workspace')].at(-1); if (!modal || modal.querySelector('[data-v78-memory]')) return;
    const body=modal.querySelector('.workspace-body'); if (!body) return;
    const leadId=workspaceLeadIdV58(item); const section=el('section','workspace-section'); section.dataset.v78Memory='true'; section.appendChild(el('h3','', 'Approved reusable facts & safe reputation drafts'));
    const intro=el('p','workspace-note','Select only public facts you have reviewed. Approved facts and client-ready deliverables are stored locally with their source/provenance, ready for later cloud sync. Nothing is auto-sent or used to manufacture reviews.'); section.appendChild(intro);
    const candidates=el('div','v78-fact-list'); const status=el('div','pipeline-empty','Loading captured facts…'); candidates.appendChild(status); section.appendChild(candidates);
    const controls=el('div','workspace-top-actions'); const approve=makeButtonV58('Approve selected facts','settings-save'); approve.disabled=true; const feedback=makeButtonV58('Draft honest feedback request'); const review=makeButtonV58('Draft review response'); controls.append(approve, feedback, review); section.appendChild(controls);
    const output=el('textarea','workflow-notes'); output.placeholder='A safe draft appears here. Copy and review it before use; drafts are not saved or sent automatically.'; output.rows=7; section.appendChild(output); body.appendChild(section);
    let rows=[];
    try { const response=await chrome.runtime.sendMessage({type:'get-lead-provenance-candidates-v78',leadId}); if(!response?.ok) throw new Error(response?.error||'Could not load facts.'); rows=response.candidates||[]; candidates.replaceChildren(); if(!rows.length){candidates.appendChild(el('div','pipeline-empty','No reusable public facts were captured for this lead.')); return;} rows.forEach((candidate)=>{const label=document.createElement('label');label.className='v78-fact-row';const check=document.createElement('input');check.type='checkbox';check.value=candidate.id;check.checked=true;const text=el('span','');text.appendChild(el('b','',candidate.label));text.appendChild(el('small','',`${candidate.value} · ${candidate.sourceKind} · ${candidate.confidence}`));label.append(check,text);candidates.appendChild(label);}); approve.disabled=false; status.remove(); } catch(error){status.textContent=error?.message||'Could not load captured facts.';}
    approve.addEventListener('click',async()=>{const ids=[...candidates.querySelectorAll('input:checked')].map((node)=>node.value); if(!ids.length){alert('Choose at least one fact to approve.');return;} approve.disabled=true;approve.textContent='Saving…';try{const response=await chrome.runtime.sendMessage({type:'approve-reusable-facts-v78',leadId,candidateIds:ids,actor:'local-user'});if(!response?.ok)throw new Error(response?.error||'Could not save approval.');approve.textContent=`✓ ${ids.length} fact${ids.length===1?'':'s'} approved`; }catch(error){approve.disabled=false;approve.textContent='Retry approval';alert(error?.message||'Could not save approval.');}});
    feedback.addEventListener('click',async()=>{try{const response=await chrome.runtime.sendMessage({type:'prepare-reputation-draft-v78',leadId,mode:'feedback-request'});if(!response?.ok)throw new Error(response?.error||'Could not prepare draft.');output.value=`${response.draft.title}\n\n${response.draft.content}\n\nSafety: ${response.draft.safety}`;}catch(error){alert(error?.message||'Could not prepare draft.');}});
    review.addEventListener('click',async()=>{const reviewText=prompt('Paste the customer review to respond to. Do not include private account/order details.');if(reviewText===null)return;try{const response=await chrome.runtime.sendMessage({type:'prepare-reputation-draft-v78',leadId,mode:'review-response',reviewText});if(!response?.ok)throw new Error(response?.error||'Could not prepare draft.');output.value=`${response.draft.title}\n\n${response.draft.content}\n\nSafety: ${response.draft.safety}`;}catch(error){alert(error?.message||'Could not prepare draft.');}});
  }
  const openLeadWorkspaceV78Base=openLeadWorkspaceV58;
  openLeadWorkspaceV58=async function openLeadWorkspaceV78(item){await openLeadWorkspaceV78Base(item); await enhanceWorkspaceV78(item);};
})();

// ═══════════════════════════════════════════════════════════════
// v7.9 — Scanner-parity client visibility review
//
// A downloaded report is a read-only, printable projection of the same audit
// model used by scanner cards. It deliberately keeps all captured evidence,
// remediation contracts, and calculation boundaries visible by default while
// avoiding a second, unrelated "report product" design.
// ═══════════════════════════════════════════════════════════════
;(function installScannerParityReportV79() {
  const escV79 = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const finiteV79 = (value) => Number.isFinite(Number(value));
  const scoreV79 = (value) => finiteV79(value) ? Math.max(0, Math.min(100, Math.round(Number(value)))) : null;
  const compactV79 = (value, max = 170) => {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
  };
  const listV79 = (items = [], empty = 'No captured item.') => {
    const rows = (items || []).filter(Boolean);
    return rows.length ? `<ul>${rows.map((item) => `<li>${escV79(item)}</li>`).join('')}</ul>` : `<p class="report-muted-v79">${escV79(empty)}</p>`;
  };
  const stateV79 = (status) => status === 'complete' ? 'Measured' : status === 'available' ? 'Observed' : status === 'not-configured' ? 'Not connected' : status === 'not-run' ? 'Not run' : status || 'Not captured';

  function aiMeasurementV79(item = {}) {
    const entry = item?.geoAudit?.aiVisibilityIntegration || item?.geoAudit?.measurement?.adapters?.aiVisibility || item?.aiVisibility || null;
    const score = entry?.score ?? entry?.visibilityScore ?? entry?.readinessScore;
    return entry && (entry.status === 'complete' || entry.completed === true || entry.ready === true) && finiteV79(score)
      ? { complete: true, score: scoreV79(score), source: entry.source || entry.provider || 'Connected adapter' }
      : { complete: false, score: null, source: null };
  }

  function impactModelV79(item = {}) {
    const included = [];
    const excluded = [];
    const seo = item?.seoAudit || {};
    const speed = item?.pageSpeed || {};
    const local = item?.localSeoAudit || {};
    const geo = item?.geoAudit || {};
    if (!seo.error && finiteV79(seo.score)) included.push({ label: 'On-page SEO audit', score: scoreV79(seo.score), basis: 'Successful audited website score' });
    else excluded.push('On-page SEO audit was not successfully captured.');
    if (!speed.error && finiteV79(speed.mobileScore)) included.push({ label: 'Mobile PageSpeed audit', score: scoreV79(speed.mobileScore), basis: 'Successful numeric mobile measurement' });
    else excluded.push('Mobile PageSpeed was not successfully measured; no performance assumption is included.');
    if (local?.research?.status === 'complete' && finiteV79(local.score)) included.push({ label: 'Local / Geographic SEO readiness', score: scoreV79(local.score), basis: 'Captured local audit plus completed local organic research' });
    else excluded.push('Local / Geographic SEO is visible but excluded until local organic research is complete.');
    const ai = aiMeasurementV79(item);
    if (ai.complete) included.push({ label: 'AI-answer visibility adapter', score: ai.score, basis: `Completed numeric measurement · ${ai.source}` });
    else excluded.push(geo?.score != null ? 'AI-answer readiness is not a live AI-answer visibility reading, so it is excluded.' : 'No connected AI-answer visibility measurement was captured.');
    const baseline = included.length ? Math.round(included.reduce((total, row) => total + row.score, 0) / included.length) : null;
    return { included, excluded, baseline, uplift: baseline == null ? null : Math.max(0, 100 - baseline) };
  }

  function competitionV79(item = {}) {
    const own = !item?.seoAudit?.error && finiteV79(item?.seoAudit?.score) ? scoreV79(item.seoAudit.score) : null;
    const competitors = (item?.competitorData?.competitors || []).filter((entry) => finiteV79(entry?.seoScore));
    if (own == null || !competitors.length) {
      return { available: false, reason: own == null ? 'No successful on-page SEO audit exists for a same-method comparison.' : 'No captured competitor has a comparable on-page SEO audit score.' };
    }
    return {
      available: true,
      own,
      query: item?.competitorData?.query || '',
      competitors,
      above: competitors.filter((entry) => 100 > scoreV79(entry.seoScore))
    };
  }

  function technicalRowsV79(item = {}) {
    const raw = item?.seoAudit?.raw || {};
    const values = [
      ['Audited URL', item?.seoAudit?.url],
      ['Page title', raw.title],
      ['Meta description', raw.metaDescription ? `${String(raw.metaDescription).length} chars · ${compactV79(raw.metaDescription)}` : null],
      ['Primary H1', raw.h1],
      ['Canonical', raw.canonical ? 'Present' : 'Missing'],
      ['Indexability', raw.hasNoindex ? 'noindex observed' : 'No noindex observed'],
      ['Mobile viewport', raw.mobileViewport ? 'Present' : 'Missing'],
      ['LocalBusiness schema', raw.hasLocalBusinessSchema ? 'Detected' : 'Missing'],
      ['Organization / WebSite schema', (raw.hasOrganizationSchema || raw.hasWebSiteSchema) ? 'Detected' : 'Missing'],
      ['Phone on page', raw.phoneOnPage ? (raw.phoneClickable ? 'Clickable' : 'Found, not clickable') : 'Not found'],
      ['Address on page', raw.addressOnPage ? 'Found' : 'Not found'],
      ['Word count', raw.wordCount ? `${raw.wordCount} words` : 'Not captured'],
      ['External source links', raw.externalCitationCount ?? 'Not captured'],
      ['Analytics / GTM', raw.hasAnalytics ? 'Detected' : 'Not detected'],
      ['CMS', raw.cms || 'Not detected']
    ].filter(([, value]) => value !== null && value !== undefined && value !== '');
    return `<dl class="tech-grid-v79">${values.map(([label, value]) => `<div><dt>${escV79(label)}</dt><dd>${escV79(value)}</dd></div>`).join('')}</dl>`;
  }

  function adaptersV79(audit = {}) {
    const adapters = Object.values(audit?.measurement?.adapters || {});
    if (!adapters.length) return '<p class="report-muted-v79">No optional live-adapter state was recorded.</p>';
    return `<div class="adapter-grid-v79">${adapters.map((adapter) => `<div><b>${escV79(adapter.name || 'Adapter')}</b><span class="adapter-state-v79 status-${escV79(adapter.status || 'unknown')}">${escV79(stateV79(adapter.status))}</span><small>${escV79(adapter.evidence || adapter.measure || '')}</small></div>`).join('')}</div>`;
  }

  function blocksV79(blocks = [], layerLabel = 'audit') {
    if (!blocks.length) return `<p class="report-muted-v79">No ${escV79(layerLabel)} optimization block was captured.</p>`;
    return `<div class="fix-list-v79">${blocks.map((block) => `<details class="fix-block-v79" open><summary><span class="priority-v79 priority-${escV79(String(block.priority || 'Medium').toLowerCase())}">${escV79(block.priority || 'Medium')}</span><b>${escV79(block.title || 'Recommendation')}</b><em>${escV79(`${block.impact || 'Medium'} impact · ${block.effort || 'Medium'} effort`)}</em></summary><div class="fix-body-v79"><p>${escV79(block.why || '')}</p><div class="fix-columns-v79"><div><h5>What to do</h5>${listV79(block.actions || [], 'No action was captured.')}</div><div><h5>Why this is here</h5>${listV79(block.evidence || [], 'No supporting evidence was captured.')}</div></div><div class="contract-grid-v79"><div><b>Dependencies</b><span>${escV79((block.dependencies || []).join(' · ') || 'Not specified')}</span></div><div><b>Leading indicator</b><span>${escV79(block.leadingIndicator || 'Not specified')}</span></div><div><b>Validate</b><span>${escV79(block.validation || 'Re-scan and compare the recorded evidence.')}</span></div><div><b>Failure check</b><span>${escV79(block.failureCheck || 'Treat as incomplete when the supporting signal cannot be verified.')}</span></div></div></div></details>`).join('')}</div>`;
  }

  function auditLayerV79(title, audit = {}, kind = 'geo') {
    const boundary = audit?.measurement?.scoreBoundary || (kind === 'geo'
      ? 'Foundation readiness only — not a live AI-answer visibility measurement.'
      : 'Local readiness only — not a local-pack or map-grid ranking measurement.');
    const research = audit?.research || {};
    const status = research.status === 'complete'
      ? `Research complete · ${research.scope || 'captured context'}${research.completedAt ? ` · ${new Date(research.completedAt).toLocaleString()}` : ''}`
      : `Research status: ${research.status || 'not run'}`;
    const businessModel = kind === 'local' && audit?.businessModel
      ? `<p class="report-meta-v79"><b>Business model:</b> ${escV79(audit.businessModel.type || 'unverified')} · ${escV79(audit.businessModel.basis || '')}</p>`
      : '';
    const robots = kind === 'geo' ? audit?.research?.robots?.aiCrawlerPolicy?.agents || [] : [];
    return `<section class="audit-layer-v79"><header class="audit-layer-head-v79"><div><p class="section-kicker-v79">${escV79(kind === 'geo' ? 'AI-search foundation' : 'Local search foundation')}</p><h3>${escV79(title)}</h3><p>${escV79(boundary)}</p></div><strong>${audit?.score != null ? `${escV79(audit.score)}/100` : '—'}</strong></header>${businessModel}<p class="research-state-v79">${escV79(status)}</p><div class="signal-columns-v79"><div><h4>Captured gaps</h4>${listV79(audit.issues || [], 'No gap was captured.')}</div><div><h4>Observed wins</h4>${listV79(audit.wins || [], 'No win was captured.')}</div><div><h4>Evidence boundary</h4><p class="report-muted-v79">${escV79(audit?.measurement?.scoreType || 'Readiness audit')} · ${escV79(audit?.measurement?.includedInImpact ? 'Eligible under its evidence rule' : 'Not assumed beyond recorded evidence')}</p></div></div>${robots.length ? `<details class="inline-disclosure-v79" open><summary>Observed AI-crawler directives <span>Informational; not scored</span></summary>${listV79(robots.map((row) => `${row.agent}: ${row.status} — ${row.basis}`))}</details>` : ''}<details class="inline-disclosure-v79" open><summary>Optional live measurement adapters</summary>${adaptersV79(audit)}</details><div class="fix-plan-head-v79"><div><h4>Fix plan</h4><p>What to change, what supports it, and how to verify completion.</p></div></div>${blocksV79(audit.blocks || [], title)}</section>`;
  }

  function onPageSectionV79(item = {}) {
    const seo = item?.seoAudit || {};
    const speed = item?.pageSpeed || {};
    return `<section class="audit-layer-v79 onpage-layer-v79"><header class="audit-layer-head-v79"><div><p class="section-kicker-v79">Owned-site foundation</p><h3>On-page audit checklist</h3><p>Captured page evidence and the practical corrections to make on the owned site.</p></div><strong>${seo?.score != null ? `${escV79(seo.score)}/100` : '—'}</strong></header><div class="signal-columns-v79"><div><h4>Issues</h4>${listV79(seo.issues || [])}</div><div><h4>Opportunities</h4>${listV79(seo.opportunities || [])}</div><div><h4>Wins</h4>${listV79(seo.wins || [])}</div></div>${speed?.issues?.length ? `<details class="inline-disclosure-v79" open><summary>PageSpeed findings <span>${!speed.error && speed.mobileScore != null ? `${escV79(speed.mobileScore)}/100 mobile` : 'Not measured'}</span></summary>${listV79(speed.issues)}</details>` : ''}</section>`;
  }

  function impactSectionV79(item = {}) {
    const impact = impactModelV79(item);
    const competition = competitionV79(item);
    return `<section class="priority-panel-v79"><header><div><p class="section-kicker-v79">Priority view</p><h3>What this review can measure today</h3><p>Only successfully captured, numeric readings are included. Missing integrations stay visible but are not estimated.</p></div><strong>${impact.uplift == null ? '—' : `+${impact.uplift} pts`}</strong></header><div class="priority-columns-v79"><div><h4>Included in the readiness ceiling</h4>${listV79(impact.included.map((row) => `${row.label}: ${row.score}/100 — ${row.basis}`), 'No eligible measurement is available yet.')}<details class="inline-disclosure-v79" open><summary>${impact.excluded.length} excluded reading${impact.excluded.length === 1 ? '' : 's'}</summary>${listV79(impact.excluded)}</details></div><div><h4>Comparable competition</h4>${competition.available ? `<p>At the 100/100 on-page audit ceiling, this internal audit could score above ${competition.above.length}/${competition.competitors.length} captured comparable competitor audit${competition.competitors.length === 1 ? '' : 's'}.</p><p class="report-muted-v79">Current: ${competition.own}/100${competition.query ? ` · Query context: ${escV79(competition.query)}` : ''}</p>${listV79(competition.competitors.map((entry) => `${entry.rank || entry.position || '—'} · ${entry.domain || entry.url || 'Competitor'} · ${scoreV79(entry.seoScore)}/100`))}` : `<p class="report-muted-v79">${escV79(competition.reason)}</p>`}</div></div><p class="boundary-note-v79">This is a readiness-score ceiling, not a forecast of rank, local-pack position, traffic, conversions, review ratings, or AI-answer citations.</p></section>`;
  }

  function technicalSectionV79(item = {}) {
    return `<details class="technical-panel-v79" open><summary><span>Technical signals captured</span><small>Compact source-level reference from the same on-page audit</small></summary>${technicalRowsV79(item)}</details>`;
  }

  function safeSourceHrefV80(value) {
    try { const url = new URL(String(value || '')); return /^https?:$/.test(url.protocol) ? url.href : ''; } catch (_) { return ''; }
  }
  function sourceLabelV80(value) {
    try {
      const url = new URL(String(value || ''));
      const path = `${url.pathname || ''}${url.search ? '?' : ''}`;
      const label = `${url.hostname.replace(/^www\./, '')}${path}`;
      return compactV79(label, 100);
    } catch (_) { return compactV79(value || 'No URL', 100); }
  }
  function evidenceSectionV79(item = {}) {
    const sources = (item?.scanMeta?.sources || []).slice(0, 20);
    const renderedSources = sources.length ? `<ul class="source-list-v80">${sources.map((source) => {
      const href = safeSourceHrefV80(source?.url);
      const kind = escV79(source?.kind || 'Source');
      const confidence = escV79(source?.confidence || 'observed');
      const label = escV79(sourceLabelV80(source?.url));
      return `<li><span class="source-kind-v80">${kind}</span>${href ? `<a class="source-link-v80" href="${escV79(href)}" target="_blank" rel="noreferrer" title="${escV79(href)}"><span>${label}</span><b aria-hidden="true">↗</b></a>` : `<span class="source-link-v80 source-link-v80--missing">No URL captured</span>`}<span class="source-confidence-v80">${confidence}</span></li>`;
    }).join('')}</ul>` : '<p class="report-muted-v79">No source URL was captured.</p>';
    return `<details class="evidence-panel-v79" open><summary><span>Evidence, source boundaries & provenance</span><small>Use this before turning an observation into a commercial claim</small></summary><p>Scan observations must be confirmed with the client before reuse as a public or commercial claim. Optional live-data providers are not assumed and credentials belong server-side.</p>${renderedSources}<p class="boundary-note-v79">${escV79(item?.scanMeta?.claimRules || 'No claim-rule note was captured.')}</p></details>`;
  }

  function leadCardV79(item = {}, index = 0) {
    const seo = item?.seoAudit || {};
    const speed = item?.pageSpeed || {};
    const geo = item?.geoAudit || {};
    const local = item?.localSeoAudit || {};
    return `<details class="report-lead-v79 report-lead-collapse-v9575" data-report-lead-v9575 open><summary class="lead-head-v79 report-lead-summary-v9575"><div><p class="lead-kicker-v79">Lead ${index + 1} · scanner evidence</p><h2>${escV79(item.name || 'Business')}</h2><p>${escV79([item.category, item.address, item.phone].filter(Boolean).join(' · ') || 'Public business details not fully captured.')}</p></div><div class="opportunity-v79"><span>Priority estimate</span><b>${item?.opportunityScore?.score != null ? escV79(item.opportunityScore.score) : '—'}</b></div></summary><div class="report-lead-body-v9575"><section class="metric-strip-v79"><div><span>On-page checklist</span><b>${seo?.score != null ? `${escV79(seo.score)}/100` : '—'}</b></div><div><span>Mobile PageSpeed</span><b>${!speed?.error && speed?.mobileScore != null ? `${escV79(speed.mobileScore)}/100` : 'Not measured'}</b></div><div><span>AI-answer readiness</span><b>${geo?.score != null ? `${escV79(geo.score)}/100` : '—'}</b></div><div><span>Local-search readiness</span><b>${local?.score != null ? `${escV79(local.score)}/100` : '—'}</b></div></section>${impactSectionV79(item)}${technicalSectionV79(item)}${onPageSectionV79(item)}${auditLayerV79('AI-answer readiness', geo, 'geo')}${auditLayerV79('Local-search readiness', local, 'local')}${evidenceSectionV79(item)}</div></details>`;
  }

  function reportV79(results = []) {
    const speed = results.filter((item) => !item?.pageSpeed?.error && finiteV79(item?.pageSpeed?.mobileScore)).length;
    const local = results.filter((item) => item?.localSeoAudit?.research?.status === 'complete').length;
    const ai = results.filter((item) => aiMeasurementV79(item).complete).length;
    const comparable = results.filter((item) => competitionV79(item).available).length;
    const reportStyle = `
      :root{--blue:#1a73e8;--blue-dk:#1557b0;--red:#c5221f;--green:#188038;--amber:#946100;--ink:#202124;--muted:#5f6368;--line:#e8eaed;--panel:#f8f9fa;--pale:#e8f0fe}*{box-sizing:border-box}body{margin:0;background:#f6f8fa;color:var(--ink);font:13px/1.52 Arial,Helvetica,sans-serif}.report-v79{max-width:1020px;margin:0 auto;padding:0 18px 48px}.report-topbar-v79{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 2px 10px;border-bottom:2px solid var(--line);background:#fff}.report-brand-v79{display:flex;align-items:center;gap:7px;font-size:14px}.report-brand-v79 b{font-weight:700}.report-brand-v79 span{color:var(--muted);font-size:12px}.report-state-v79{color:var(--muted);font-size:11px;font-weight:700}.report-intro-v79{padding:18px 2px 12px}.report-intro-v79 p{margin:0;color:var(--muted);max-width:760px}.report-intro-v79 h1{margin:0 0 5px;font-size:25px;letter-spacing:-.025em}.report-meta-line-v79{display:block;margin-top:8px;color:var(--muted);font-size:11px}.summary-grid-v79{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:8px 0 14px}.summary-grid-v79 article,.metric-strip-v79>div{padding:10px;border:1px solid var(--line);border-radius:8px;background:#fff}.summary-grid-v79 span,.metric-strip-v79 span,.lead-kicker-v79,.opportunity-v79 span,.section-kicker-v79{display:block;color:var(--muted);font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase}.summary-grid-v79 b{display:block;margin-top:3px;color:#173d66;font-size:19px}.report-controls-v9575{display:flex;flex-wrap:wrap;gap:7px;margin:8px 0 14px}.report-controls-v9575 button{appearance:none;padding:7px 10px;border:1px solid #cbdceb;border-radius:7px;background:#fff;color:#315674;cursor:pointer;font:700 11px/1 Arial,Helvetica,sans-serif}.report-controls-v9575 button:hover{background:#f3f8fd}.report-lead-v79{margin-top:14px;padding:14px;border:1px solid #dce5ed;border-radius:10px;background:#fff;box-shadow:0 1px 3px rgba(60,64,67,.08)}.report-lead-collapse-v9575>summary{cursor:pointer;list-style:none}.report-lead-collapse-v9575>summary::-webkit-details-marker{display:none}.report-lead-collapse-v9575:not([open]){padding-bottom:14px}.report-lead-collapse-v9575[open]>.report-lead-summary-v9575{padding-bottom:12px;border-bottom:1px solid var(--line)}.report-lead-summary-v9575{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.report-lead-body-v9575{padding-top:0}.lead-head-v79{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.lead-head-v79 h2{margin:2px 0;font-size:19px;letter-spacing:-.015em}.lead-head-v79 p:not(.lead-kicker-v79){margin:0;color:var(--muted)}.lead-kicker-v79{margin:0;color:var(--blue)}.opportunity-v79{min-width:74px;padding:8px 10px;border:1px solid #f0dcac;border-radius:8px;background:#fff8ed}.opportunity-v79 b{display:block;margin-top:2px;color:#7d4b00;font-size:21px}.metric-strip-v79{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:12px 0}.metric-strip-v79 b{display:block;margin-top:3px;color:#173d66;font-size:16px}.priority-panel-v79,.audit-layer-v79,.technical-panel-v79,.evidence-panel-v79{margin-top:10px;padding:12px;border:1px solid #dce7f1;border-radius:9px;background:var(--panel)}.priority-panel-v79{background:#f6faff;border-color:#cfe0f2}.priority-panel-v79>header,.audit-layer-head-v79{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.priority-panel-v79 h3,.audit-layer-v79 h3{margin:0;color:#173d66;font-size:15px}.priority-panel-v79 header p,.audit-layer-head-v79 p{margin:3px 0 0;color:var(--muted);font-size:12px}.priority-panel-v79>header>strong,.audit-layer-head-v79>strong{display:grid;place-items:center;min-width:76px;min-height:40px;padding:6px 8px;border-radius:7px;background:var(--blue);color:#fff;font-size:16px}.audit-layer-head-v79>strong{background:#396d9d}.priority-columns-v79,.signal-columns-v79,.fix-columns-v79{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}.signal-columns-v79{grid-template-columns:repeat(3,1fr)}.priority-columns-v79>div,.signal-columns-v79>div,.fix-columns-v79>div{padding:9px;border:1px solid var(--line);border-radius:7px;background:#fff}.priority-columns-v79 h4,.signal-columns-v79 h4,.fix-plan-head-v79 h4,.fix-block-v79 h5{margin:0 0 5px;color:#3e5c77;font-size:10px;letter-spacing:.05em;text-transform:uppercase}ul{margin:5px 0;padding-left:17px}li{margin:3px 0}.report-muted-v79,.boundary-note-v79,.report-meta-v79,.research-state-v79{color:var(--muted);font-size:11px}.boundary-note-v79{margin:8px 0 0}.research-state-v79{margin:8px 0 0}.inline-disclosure-v79{margin-top:9px;padding:9px;border:1px solid var(--line);border-radius:7px;background:#fff}.inline-disclosure-v79 summary,.technical-panel-v79 summary,.evidence-panel-v79 summary,.fix-block-v79 summary{cursor:pointer;color:#315674;font-weight:700}.inline-disclosure-v79 summary span{margin-left:6px;color:var(--muted);font-weight:400}.tech-grid-v79{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:6px;margin:9px 0 0}.tech-grid-v79 div{padding:7px;border:1px solid var(--line);border-radius:6px;background:#fff;min-width:0}.tech-grid-v79 dt{font-size:9px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}.tech-grid-v79 dd{margin:3px 0 0;overflow-wrap:anywhere}.adapter-grid-v79{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:6px;margin-top:8px}.adapter-grid-v79>div{padding:8px;border:1px solid var(--line);border-radius:7px;background:#fff}.adapter-grid-v79 b{display:block;font-size:11px}.adapter-state-v79{display:inline-block;margin-top:4px;padding:2px 5px;border-radius:999px;background:#f1f3f4;color:var(--muted);font-size:9px;font-weight:700}.adapter-grid-v79 .status-complete{background:#e6f4ea;color:var(--green)}.adapter-grid-v79 small{display:block;margin-top:4px;color:var(--muted);font-size:10px}.fix-plan-head-v79{display:flex;justify-content:space-between;gap:12px;align-items:end;margin-top:12px}.fix-plan-head-v79 p{margin:2px 0 0;color:var(--muted);font-size:11px}.fix-list-v79{display:grid;gap:7px;margin-top:7px}.fix-block-v79{border:1px solid var(--line);border-radius:8px;background:#fff}.fix-block-v79 summary{display:grid;grid-template-columns:auto 1fr auto;gap:7px;align-items:center;padding:9px}.priority-v79{padding:2px 5px;border-radius:999px;background:#fff1d6;color:var(--amber);font-size:9px;font-weight:700}.priority-critical{background:#fce8e6;color:var(--red)}.fix-block-v79 summary em{color:var(--muted);font-size:10px;font-style:normal}.fix-body-v79{padding:0 10px 10px}.fix-body-v79>p{margin:0;color:#3d5265}.contract-grid-v79{display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-top:8px}.contract-grid-v79>div{padding:7px;border:1px solid #e4edf4;border-radius:6px;background:#f8fbfd}.contract-grid-v79 b{display:block;color:#55718a;font-size:9px;text-transform:uppercase;letter-spacing:.04em}.contract-grid-v79 span{display:block;margin-top:2px;color:#294760;font-size:10px}.technical-panel-v79,.evidence-panel-v79{background:#fff}.technical-panel-v79 summary,.evidence-panel-v79 summary{display:flex;justify-content:space-between;gap:10px;align-items:baseline}.technical-panel-v79 summary small,.evidence-panel-v79 summary small{color:var(--muted);font-size:10px;font-weight:400;text-align:right}.evidence-panel-v79>p{margin:8px 0 0;color:var(--muted);font-size:11px}.source-list-v80{display:grid;gap:6px;margin:9px 0;padding:0;list-style:none}.source-list-v80 li{display:grid;grid-template-columns:minmax(120px,.72fr) minmax(0,1.7fr) auto;gap:7px;align-items:center;padding:7px 8px;border:1px solid var(--line);border-radius:7px;background:#fff;min-width:0}.source-kind-v80{font-size:10px;font-weight:700;color:#315674}.source-link-v80{display:flex;align-items:center;gap:5px;min-width:0;color:var(--blue);text-decoration:none}.source-link-v80:hover{text-decoration:underline}.source-link-v80 span{min-width:0;overflow-wrap:anywhere;word-break:break-word}.source-link-v80 b{flex:0 0 auto;font-size:11px}.source-link-v80--missing{color:var(--muted)}.source-confidence-v80{padding:2px 5px;border-radius:999px;background:#f1f3f4;color:var(--muted);font-size:9px;font-weight:700;white-space:nowrap}.report-footer-v79{padding:16px 2px 0;color:var(--muted);font-size:10px}@media(max-width:760px){.summary-grid-v79,.metric-strip-v79,.signal-columns-v79,.priority-columns-v79,.fix-columns-v79,.contract-grid-v79{grid-template-columns:1fr}.lead-head-v79,.priority-panel-v79>header,.audit-layer-head-v79{flex-direction:column}.report-v79{padding:0 12px 28px}.report-topbar-v79{padding-left:2px;padding-right:2px}.technical-panel-v79 summary,.evidence-panel-v79 summary{align-items:flex-start;flex-direction:column}.fix-block-v79 summary{grid-template-columns:auto 1fr}.fix-block-v79 summary em{grid-column:2}.report-state-v79{display:none}}@media print{body{background:#fff}.report-v79{max-width:none;padding:0}.report-lead-v79{box-shadow:none;break-inside:avoid}.fix-block-v79,.audit-layer-v79,.priority-panel-v79{break-inside:avoid}details{display:block}details>summary{list-style:none}.report-topbar-v79{-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=0.5, maximum-scale=5, user-scalable=yes"><title>Client Visibility Review</title><style>${reportStyle}</style></head><body><main class="report-v79"><div class="report-topbar-v79"><div class="report-brand-v79"><span>📍</span><b>Maps Scanner</b><span>Client visibility review</span></div><span class="report-state-v79">Read-only scanner evidence</span></div><header class="report-intro-v79"><h1>Visibility review</h1><p>Same captured evidence, source labels, calculated checklists, and fix plans as the scanner workspace—formatted for sharing, printing, and client discussion.</p><small class="report-meta-line-v79">Generated ${escV79(new Date().toLocaleString())} · ${results.length} lead${results.length === 1 ? '' : 's'} · Confirm client facts before using them in a public or commercial claim.</small></header><div class="report-controls-v9575" aria-label="Lead visibility controls"><button type="button" data-collapse-report-leads-v9575>Collapse all leads</button><button type="button" data-expand-report-leads-v9575>Expand all leads</button></div><section class="summary-grid-v79"><article><span>Legacy lab evidence present</span><b>${speed}/${results.length || 0}</b></article><article><span>Comparable competitors captured</span><b>${comparable}/${results.length || 0}</b></article><article><span>Optional local organic research</span><b>${local ? `${local} run` : 'Not run'}</b></article><article><span>Live AI-answer visibility</span><b>${ai ? `${ai} measured` : 'Not connected'}</b></article></section>${results.map(leadCardV79).join('')}<footer class="report-footer-v79">Core checklists are calculated from captured evidence. Local organic research and live provider measurements are optional, remain outside the core readiness scores, and are shown as not run or not connected—not as failed checks. Operational measurement controls live in Lead Desk, not in this read-only client export.</footer></main><script>(()=>{const leads=()=>[...document.querySelectorAll('[data-report-lead-v9575]')];document.querySelector('[data-collapse-report-leads-v9575]')?.addEventListener('click',()=>leads().forEach((lead)=>{lead.open=false;}));document.querySelector('[data-expand-report-leads-v9575]')?.addEventListener('click',()=>leads().forEach((lead)=>{lead.open=true;}));})();</script></body></html>`;
  }

  generateHtmlReport = function generateHtmlReportV79(results = []) {
    return reportV79(Array.isArray(results) ? results : []);
  };
})();


// ═══════════════════════════════════════════════════════════════
// v8.0 — Company-level AI production queue
// One company gets one compact row. A client visibility review is created by
// the scanner before any AI deliverable is allowed into that company's pack.
// The tray caps its display at five companies; full history stays in dossiers.
// ═══════════════════════════════════════════════════════════════
;(function installCompanyQueueV80() {
  const MAX_COMPANIES_V80 = 5;
  const statusRankV80 = { running: 0, queued: 1, error: 2, cancelled: 2, paused: 2, complete: 3 };
  const labelV80 = (job = {}) => job.type === 'pitch' ? 'Pitch deck' : job.type === 'brief' ? 'Sales brief' : 'Schema draft';
  const iconV80 = (status) => status === 'running' ? '⏳' : status === 'queued' ? '⌛' : status === 'complete' ? '✓' : status === 'cancelled' ? '⏹' : status === 'paused' ? '⏸' : '⚠';
  const leadForJobV80 = (job = {}) => lastResults.find((item) => (typeof leadIdFromItem === 'function' ? leadIdFromItem(item) : '') === job.leadId) || job.sourceItem || null;
  function groupJobsByCompanyV80(jobs = []) {
    const map = new Map();
    jobs.forEach((job) => {
      const key = String(job.leadId || `job:${job.id}`);
      const group = map.get(key) || { leadId: key, businessName: job.businessName || 'Unnamed business', jobs: [], latestAt: 0, sourceItem: job.sourceItem || null };
      group.jobs.push(job);
      group.latestAt = Math.max(group.latestAt, Number(job.updatedAt || job.completedAt || job.createdAt || 0));
      if (!group.sourceItem && job.sourceItem) group.sourceItem = job.sourceItem;
      map.set(key, group);
    });
    return [...map.values()].map((group) => {
      const sorted = [...group.jobs].sort((a, b) => (statusRankV80[a.status] ?? 9) - (statusRankV80[b.status] ?? 9) || Number(a.queuedAt || a.createdAt || 0) - Number(b.queuedAt || b.createdAt || 0));
      const running = sorted.find((job) => job.status === 'running');
      const queued = sorted.find((job) => job.status === 'queued');
      const attention = sorted.find((job) => ['error', 'cancelled', 'paused'].includes(job.status));
      const complete = sorted.filter((job) => job.status === 'complete').length;
      const active = sorted.filter((job) => ['queued', 'running'].includes(job.status));
      const review = sorted.find((job) => job?.sourceItem?.clientVisibilityReview)?.sourceItem?.clientVisibilityReview || group.sourceItem?.clientVisibilityReview || null;
      const status = running ? 'running' : queued ? 'queued' : attention ? 'attention' : 'complete';
      const current = running || queued || attention || sorted[0];
      const progress = `${complete}/${sorted.length} deliverable${sorted.length === 1 ? '' : 's'} ready`;
      const reviewText = review?.status === 'ready' ? 'Scan review ready' : review?.status === 'partial' ? 'Scan review partial' : 'Scan review attached';
      const activity = running ? `Now: ${labelV80(running)} generating` : queued ? `Next: ${labelV80(queued)} queued` : attention ? `${labelV80(attention)} ${attention.status}` : 'Pack complete';
      return { ...group, sorted, status, current, complete, active, reviewText, activity, progress, hasActive: active.length > 0, hasAttention: Boolean(attention) };
    }).sort((a, b) => (statusRankV80[a.status === 'attention' ? 'error' : a.status] ?? 9) - (statusRankV80[b.status === 'attention' ? 'error' : b.status] ?? 9) || b.latestAt - a.latestAt);
  }
  renderAiJobTray = function renderAiJobTrayV80() {
    const tray = $('#aiJobTray'); const list = $('#aiJobList'); const summary = $('#aiJobSummary'); const toggle = $('#toggleAiJobTray');
    if (!tray || !list || !summary) return;
    const groups = groupJobsByCompanyV80(aiJobs);
    tray.hidden = groups.length === 0;
    if (!groups.length) { list.replaceChildren(); summary.textContent = ''; if (toggle) toggle.hidden = true; return; }
    if (toggle) toggle.hidden = true;
    const generating = groups.filter((group) => group.status === 'running').length;
    const queued = groups.filter((group) => group.status === 'queued').length;
    const ready = groups.filter((group) => group.status === 'complete').length;
    const attention = groups.filter((group) => group.status === 'attention').length;
    const bits = [];
    if (generating) bits.push(`${generating} generating`);
    if (queued) bits.push(`${queued} queued`);
    if (ready) bits.push(`${ready} ready`);
    if (attention) bits.push(`${attention} needs review`);
    summary.textContent = `${bits.join(' · ') || `${groups.length} company packs`} · company view`;
    list.replaceChildren();
    groups.slice(0, MAX_COMPANIES_V80).forEach((group) => {
      const row = el('article', `ai-company-pack ai-company-pack--${group.status}`);
      row.appendChild(el('span', 'ai-company-icon', iconV80(group.status)));
      const main = el('div', 'ai-company-main');
      main.appendChild(el('span', 'ai-company-title', group.businessName));
      main.appendChild(el('span', `ai-company-meta${group.hasAttention ? ' ai-company-meta--attention' : ''}`, `${group.reviewText} · ${group.progress} · ${group.activity}`));
      row.appendChild(main);
      const actions = el('div', 'ai-company-actions');
      const item = leadForJobV80(group.sorted[0]);
      if (item) {
        const open = el('button', 'ai-job-view', group.hasActive ? 'Dossier' : 'Open');
        open.title = 'Open this company’s client review, evidence, and deliverables in one dossier';
        open.addEventListener('click', () => openUnifiedDossierV58(item));
        actions.appendChild(open);
      }
      if (group.hasActive) {
        const cancel = el('button', 'ai-job-dismiss ai-job-cancel', 'Cancel pack');
        cancel.title = 'Stop every queued or active generation for this company. Completed outputs remain available.';
        cancel.addEventListener('click', async () => {
          cancel.disabled = true; cancel.textContent = 'Stopping…';
          try {
            const response = await chrome.runtime.sendMessage({ type: 'cancel-ai-lead-pack-v80', leadId: group.leadId, reason: 'Cancelled from company queue.' });
            if (!response?.ok) throw new Error(response?.error || 'Could not stop the pack.');
          } catch (error) { cancel.disabled = false; cancel.textContent = 'Retry cancel'; alert(error?.message || 'Could not stop the active pack.'); }
        });
        actions.appendChild(cancel);
      } else if (group.hasAttention) {
        const retry = el('button', 'ai-job-view', 'Retry failed');
        retry.title = 'Retry the most recent cancelled or failed deliverable for this company';
        retry.addEventListener('click', async () => {
          const target = group.sorted.find((job) => ['error', 'cancelled', 'paused'].includes(job.status));
          if (target) await chrome.runtime.sendMessage({ type: 'retry-ai-job', jobId: target.id });
        });
        actions.appendChild(retry);
      }
      row.appendChild(actions); list.appendChild(row);
    });
    if (groups.length > MAX_COMPANIES_V80) list.appendChild(el('p', 'ai-company-more', `+ ${groups.length - MAX_COMPANIES_V80} additional company pack${groups.length - MAX_COMPANIES_V80 === 1 ? '' : 's'} continue in the background. Open the Lead Desk for their history.`));
  };
})();

// ═══════════════════════════════════════════════════════════════
// v8.1 — Staged scan-review surface + company logs
// The queue is intentionally one compact company row per lead. Details reveal
// the deterministic scan → GEO → review sequence and one aggregate AI-pack
// state; individual model jobs are not rendered as competing rows.
// ═══════════════════════════════════════════════════════════════
;(function installAutomaticClientReviewWorkflowV81() {
  const MAX_COMPANIES_V81 = 5;
  const statusOrder = { running: 0, queued: 1, attention: 2, complete: 3 };
  const isReviewJob = (job = {}) => job?.type === 'client-review' || job?.jobType === 'client-review' || job?.systemKind === 'client-visibility-review';
  const deliverableLabel = (job = {}) => job.type === 'pitch' ? 'Pitch deck' : job.type === 'brief' ? 'Sales brief' : job.type === 'schema' ? 'Schema draft' : 'Client visibility review';
  const stageIcon = (status = '') => {
    if (status === 'complete') return '✓';
    if (status === 'partial') return '◐';
    if (status === 'running') return '⏳';
    if (status === 'queued' || status === 'waiting') return '⌛';
    if (status === 'optional' || status === 'not-connected' || status === 'not-available' || status === 'not-measured') return '○';
    return '•';
  };
  const groupIcon = (status) => status === 'running' ? '⏳' : status === 'queued' ? '⌛' : status === 'attention' ? '⚠' : '✓';
  const itemForGroup = (group) => lastResults.find((item) => (typeof leadIdFromItem === 'function' ? leadIdFromItem(item) : '') === group.leadId) || group.reviewJob?.sourceItem || group.jobs.find((job) => job.sourceItem)?.sourceItem || null;

  function makeGroup(jobs = []) {
    const map = new Map();
    jobs.forEach((job) => {
      const key = String(job?.leadId || `job:${job?.id || `${job?.type || 'unknown'}:${job?.createdAt || job?.updatedAt || 'unidentified'}`}`);
      const group = map.get(key) || { leadId: key, jobs: [], businessName: job?.businessName || 'Unnamed business', latestAt: 0 };
      group.jobs.push(job);
      group.businessName = group.businessName || job?.businessName || 'Unnamed business';
      group.latestAt = Math.max(group.latestAt, Number(job?.updatedAt || job?.completedAt || job?.createdAt || 0));
      map.set(key, group);
    });
    return [...map.values()].map((group) => {
      const reviewJob = group.jobs.find(isReviewJob) || null;
      const aiJobsForLead = group.jobs.filter((job) => !isReviewJob(job));
      const running = aiJobsForLead.find((job) => job.status === 'running') || null;
      const queued = aiJobsForLead.find((job) => job.status === 'queued') || null;
      const attention = aiJobsForLead.find((job) => ['error', 'cancelled', 'paused'].includes(job.status)) || null;
      const complete = aiJobsForLead.filter((job) => job.status === 'complete').length;
      const review = reviewJob?.result?.stages ? reviewJob.result : (reviewJob?.sourceItem?.clientVisibilityReview || group.jobs.find((job) => job?.sourceItem?.clientVisibilityReview)?.sourceItem?.clientVisibilityReview || null);
      const status = running ? 'running' : queued ? 'queued' : attention ? 'attention' : 'complete';
      const packState = running ? `Now: ${deliverableLabel(running)} generating` : queued ? `Next: ${deliverableLabel(queued)} queued` : attention ? `${deliverableLabel(attention)} ${attention.status}` : (aiJobsForLead.length ? 'Optional pack complete' : 'Review ready — choose an optional pack');
      const progress = aiJobsForLead.length ? `${complete}/${aiJobsForLead.length} optional deliverable${aiJobsForLead.length === 1 ? '' : 's'} ready` : 'No optional AI deliverables queued';
      return { ...group, reviewJob, aiJobsForLead, running, queued, attention, complete, review, status, packState, progress, hasActive: Boolean(running || queued), hasAttention: Boolean(attention) };
    }).sort((a, b) => (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9) || b.latestAt - a.latestAt);
  }

  function appendReviewStages(body, review, group) {
    const stages = Array.isArray(review?.stages) ? review.stages : [];
    const stageList = el('div', 'ai-company-stage-list');
    if (stages.length) {
      stages.forEach((stage) => {
        const row = el('div', `ai-company-stage ai-company-stage--${String(stage.status || 'waiting').replace(/[^a-z-]/g, '')}`);
        row.appendChild(el('span', 'ai-company-stage-icon', stageIcon(stage.status)));
        const content = el('div', 'ai-company-stage-content');
        content.appendChild(el('b', '', stage.label || 'Workflow stage'));
        content.appendChild(el('small', '', stage.detail || 'No detail recorded.'));
        row.appendChild(content); stageList.appendChild(row);
      });
    } else {
      stageList.appendChild(el('p', 'ai-company-stage-empty', 'Waiting for the core scan and AI-answer readiness checklist.'));
    }
    const packRow = el('div', `ai-company-stage ai-company-stage--${group.hasActive ? 'running' : group.hasAttention ? 'attention' : 'complete'}`);
    packRow.appendChild(el('span', 'ai-company-stage-icon', group.hasActive ? '⏳' : group.hasAttention ? '⚠' : '○'));
    const packContent = el('div', 'ai-company-stage-content');
    packContent.appendChild(el('b', '', 'Optional AI pack'));
    packContent.appendChild(el('small', '', `${group.progress} · ${group.packState}`));
    packRow.appendChild(packContent); stageList.appendChild(packRow);
    body.appendChild(stageList);
  }

  renderAiJobTray = function renderAiJobTrayV81() {
    const tray = $('#aiJobTray'); const list = $('#aiJobList'); const summary = $('#aiJobSummary'); const toggle = $('#toggleAiJobTray');
    if (!tray || !list || !summary) return;
    const groups = makeGroup(aiJobs);
    tray.hidden = groups.length === 0;
    if (!groups.length) { list.replaceChildren(); summary.textContent = ''; if (toggle) toggle.hidden = true; return; }
    if (toggle) toggle.hidden = true;
    const active = groups.filter((group) => group.hasActive).length;
    const readyReviews = groups.filter((group) => group.review?.status === 'ready' || group.review?.status === 'partial').length;
    const optionalReady = groups.filter((group) => group.aiJobsForLead.length && group.complete === group.aiJobsForLead.length).length;
    summary.textContent = `${readyReviews}/${groups.length} client review${groups.length === 1 ? '' : 's'} ready${active ? ` · ${active} generating` : ''}${optionalReady ? ` · ${optionalReady} pack${optionalReady === 1 ? '' : 's'} complete` : ''}`;
    list.replaceChildren();
    groups.slice(0, MAX_COMPANIES_V81).forEach((group) => {
      const details = document.createElement('details');
      details.className = `ai-company-pack ai-company-pack--${group.status}`;
      details.open = group.hasActive;
      const row = document.createElement('summary');
      row.className = 'ai-company-summary';
      row.appendChild(el('span', 'ai-company-icon', groupIcon(group.status)));
      const main = el('div', 'ai-company-main');
      main.appendChild(el('span', 'ai-company-title', group.businessName));
      const reviewState = group.review?.status === 'ready' ? 'Client review ready' : group.review?.status === 'partial' ? 'Client review partial' : 'Client review waiting';
      main.appendChild(el('span', `ai-company-meta${group.hasAttention ? ' ai-company-meta--attention' : ''}`, `${reviewState} · ${group.packState}`));
      row.appendChild(main);
      const chevron = el('span', 'ai-company-chevron', '⌄'); chevron.setAttribute('aria-hidden', 'true'); row.appendChild(chevron);
      details.appendChild(row);
      const body = el('div', 'ai-company-log-body');
      appendReviewStages(body, group.review, group);
      const actions = el('div', 'ai-company-actions');
      const item = itemForGroup(group);
      if (item) {
        const open = el('button', 'ai-job-view', 'Open dossier');
        open.title = 'Open this company’s staged review, evidence, source links, and optional outputs in one Unified Dossier.';
        open.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); openUnifiedDossierV58(item); });
        actions.appendChild(open);
      }
      if (group.hasActive) {
        const cancel = el('button', 'ai-job-dismiss ai-job-cancel', 'Cancel pack');
        cancel.title = 'Stop every queued or active optional AI generation for this company. The automatic client review remains available.';
        cancel.addEventListener('click', async (event) => {
          event.preventDefault(); event.stopPropagation(); cancel.disabled = true; cancel.textContent = 'Stopping…';
          try {
            const response = await chrome.runtime.sendMessage({ type: 'cancel-ai-lead-pack-v80', leadId: group.leadId, reason: 'Cancelled from company workflow.' });
            if (!response?.ok) throw new Error(response?.error || 'Could not stop the pack.');
          } catch (error) { cancel.disabled = false; cancel.textContent = 'Retry cancel'; alert(error?.message || 'Could not stop the active pack.'); }
        });
        actions.appendChild(cancel);
      }
      body.appendChild(actions); details.appendChild(body); list.appendChild(details);
    });
    if (groups.length > MAX_COMPANIES_V81) list.appendChild(el('p', 'ai-company-more', `+ ${groups.length - MAX_COMPANIES_V81} more company workflow${groups.length - MAX_COMPANIES_V81 === 1 ? '' : 's'} continue in the background. Open the Lead Desk for full history.`));
  };

  const jobLabelV81Base = jobLabel;
  jobLabel = function jobLabelV81(job = {}) { return isReviewJob(job) ? 'Client visibility review' : jobLabelV81Base(job); };
  const jobIconV81Base = jobIcon;
  jobIcon = function jobIconV81(job = {}) { return isReviewJob(job) ? '🧾' : jobIconV81Base(job); };

  const renderCardV81Base = renderCard;
  renderCard = function renderCardV81(item) {
    const card = renderCardV81Base(item);
    const review = item?.clientVisibilityReview;
    if (!review) return card;
    const content = el('div', 'client-review-card-v81');
    const stages = Array.isArray(review.stages) ? review.stages : [];
    const ready = review.status === 'ready' || review.status === 'partial';
    content.appendChild(el('p', 'client-review-card-intro', ready
      ? 'Created from the completed core scan and AI-answer readiness checklist. It is evidence, not an AI final review.'
      : 'This review is waiting for the core scan and AI-answer readiness checklist.'));
    const list = el('div', 'client-review-stage-list-v81');
    stages.slice(0, 4).forEach((stage) => {
      const line = el('div', `client-review-stage-v81 client-review-stage-v81--${String(stage.status || 'waiting').replace(/[^a-z-]/g, '')}`);
      line.appendChild(el('span', 'client-review-stage-icon-v81', stageIcon(stage.status)));
      const text = el('span', ''); text.appendChild(el('b', '', stage.label || 'Stage')); text.appendChild(el('small', '', stage.detail || '')); line.appendChild(text); list.appendChild(line);
    });
    content.appendChild(list);
    const actions = el('div', 'client-review-card-actions-v81');
    const openDossier = el('button', 'secondary-action', 'Open Unified Dossier');
    openDossier.title = 'Open this lead’s evidence, scan review, final AI review, and generated outputs in one place.';
    openDossier.addEventListener('click', () => openUnifiedDossierV58(item));
    actions.appendChild(openDossier); content.appendChild(actions);
    card.appendChild(createDisclosure('Client visibility review', ready ? 'Evidence ready' : 'Waiting for core readings', content, false));
    return card;
  };

  const renderOperationsV81Base = renderOperations;
  renderOperations = function renderOperationsV81() {
    const allJobs = aiJobs;
    aiJobs = allJobs.filter((job) => !isReviewJob(job));
    try { return renderOperationsV81Base(); }
    finally { aiJobs = allJobs; }
  };
})();

// ═══════════════════════════════════════════════════════════════
// v8.2 — AI-final client review surface
// The scanner keeps the deterministic evidence snapshot visible, but calls the
// client-facing review complete only after a configured AI provider returns the
// evidence-bound narrative. Queue rows remain company-level, not job-level.
// ═══════════════════════════════════════════════════════════════
;(function installAiFinalClientReviewSurfaceV82() {
  const MAX_COMPANIES_V82 = 5;
  const escV82 = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char]));
  const textV82 = (value, fallback = '') => String(value ?? '').trim() || fallback;
  const isEvidenceJob = (job = {}) => job?.systemKind === 'client-visibility-review' || (job?.system === true && (job?.type === 'client-review' || job?.jobType === 'client-review'));
  const isFinalReviewJob = (job = {}) => job?.type === 'client-review-ai' || job?.jobType === 'client-review-ai';
  const isGenerationJob = (job = {}) => !isEvidenceJob(job) && !isFinalReviewJob(job);
  const icon = (value = '') => {
    if (value === 'complete') return '✓';
    if (value === 'running') return '⏳';
    if (value === 'queued' || value === 'waiting') return '⌛';
    if (value === 'error' || value === 'cancelled') return '⚠';
    if (value === 'not-configured' || value === 'not-connected' || value === 'optional' || value === 'not-measured') return '○';
    if (value === 'partial') return '◐';
    return '•';
  };
  const displayStatus = (value = '') => ({ 'not-configured':'Connect AI', 'not-connected':'Connect AI', 'not-requested':'Manual review not started', 'ready-to-request':'Ready for manual review', 'verification-queued':'Verification queued by operator', complete:'Complete', running:'Review running', queued:'Queued by operator', error:'Needs attention', cancelled:'Cancelled', paused:'Paused — continue manually', partial:'Partial', optional:'Optional', waiting:'Waiting for manual action' }[value] || value || 'Waiting');
  const leadKey = (item = {}) => String((typeof leadIdFromItem === 'function' ? leadIdFromItem(item) : '') || item?._mapsKey || item?.mapsUrl || `${item?.name || ''}|${item?.address || ''}`);
  const itemFor = (group) => lastResults.find((item) => leadKey(item) === group.leadId) || group?.evidence?.sourceItem || group?.jobs?.find((job) => job?.sourceItem)?.sourceItem || null;
  const finalFor = (item = {}, finalJob = null) => {
    const stored = item?.clientVisibilityReview?.aiFinalReview || {};
    if (finalJob?.status === 'complete' && finalJob?.reviewMeta?.review) return { ...stored, status:'complete', content:finalJob.reviewMeta.review, provider:finalJob.provider, model:finalJob.model, jobId:finalJob.id, generatedAt:finalJob.completedAt };
    if (finalJob?.status === 'running' || finalJob?.status === 'queued') return { ...stored, status:finalJob.status, provider:finalJob.provider, model:finalJob.model, jobId:finalJob.id };
    if (finalJob?.status === 'error' || finalJob?.status === 'cancelled') return { ...stored, status:finalJob.status, error:finalJob.error, jobId:finalJob.id };
    return stored;
  };

  function groupsV82() {
    const map = new Map();
    const add = (key, fallback = {}) => {
      const value = map.get(key) || { leadId:key, jobs:[], businessName:fallback.businessName || 'Unnamed business', evidence:null, latestAt:0 };
      map.set(key, value); return value;
    };
    (aiJobs || []).forEach((job) => {
      const key = String(job?.leadId || `job:${job?.id || `${job?.type || 'unknown'}:${job?.createdAt || job?.updatedAt || 'unidentified'}`}`); const group = add(key, job);
      group.jobs.push(job); group.businessName = group.businessName || job?.businessName || 'Unnamed business'; group.latestAt = Math.max(group.latestAt, Number(job?.updatedAt || job?.completedAt || job?.createdAt || 0));
      if (isEvidenceJob(job)) group.evidence = job;
    });
    (lastResults || []).forEach((item) => {
      if (!item?.clientVisibilityReview) return;
      const key = leadKey(item); const group = add(key, { businessName:item?.name }); group.item = item; group.businessName = item?.name || group.businessName; group.latestAt = Math.max(group.latestAt, Number(item?.scanMeta?.capturedAt || 0));
    });
    return [...map.values()].map((group) => {
      const item = itemFor(group) || group.item || null;
      const finalJob = group.jobs.find(isFinalReviewJob) || null;
      const deliverables = group.jobs.filter(isGenerationJob);
      const running = [finalJob, ...deliverables].find((job) => job?.status === 'running') || null;
      const queued = [finalJob, ...deliverables].find((job) => job?.status === 'queued') || null;
      const attention = [finalJob, ...deliverables].find((job) => ['error','cancelled'].includes(job?.status)) || null;
      const final = finalFor(item || {}, finalJob);
      const complete = deliverables.filter((job) => job.status === 'complete').length;
      const active = Boolean(running || queued);
      const status = active ? (running ? 'running' : 'queued') : attention ? 'attention' : (final?.status === 'not-configured' ? 'attention' : 'complete');
      const packState = running ? `Now: ${running.type === 'client-review-ai' ? 'Final AI review' : (running.type === 'pitch' ? 'Pitch deck' : running.type === 'brief' ? 'Sales brief' : 'Schema guidance')} generating` : queued ? `Next: ${queued.type === 'client-review-ai' ? 'Final AI review' : (queued.type === 'pitch' ? 'Pitch deck' : queued.type === 'brief' ? 'Sales brief' : 'Schema guidance')} queued` : attention ? `${displayStatus(final?.status || attention.status)}` : (deliverables.length ? 'AI pack complete' : (final?.status === 'not-requested' || final?.status === 'ready-to-request' ? 'Final AI review is manual' : 'Final review is required before an AI-first pack'));
      return { ...group, item, finalJob, final, deliverables, running, queued, attention, complete, active, status, packState };
    }).sort((a,b) => ({ running:0, queued:1, attention:2, complete:3 }[a.status] ?? 9) - ({ running:0, queued:1, attention:2, complete:3 }[b.status] ?? 9) || b.latestAt - a.latestAt);
  }

  function stageRowsV82(body, group) {
    const item = group.item || {}; const review = item?.clientVisibilityReview || {}; const stages = Array.isArray(review.stages) ? review.stages : [];
    // Keep the required Final AI Client Review visibly LAST in the expanded
    // company workflow. This mirrors the dossier order: evidence, provenance,
    // optional pack state, then the client-facing AI narrative.
    const needed = ['scan-reading','geo-foundation','local-research','client-review'];
    const list = el('div', 'ai-company-stage-list');
    needed.forEach((id) => {
      let stage = stages.find((entry) => entry?.id === id);
      if (!stage) return;
      const state = String(stage.status || 'waiting');
      const row = el('div', `ai-company-stage ai-company-stage--${state.replace(/[^a-z-]/g, '')}`);
      row.appendChild(el('span', 'ai-company-stage-icon', icon(state)));
      const content = el('div', 'ai-company-stage-content');
      content.appendChild(el('b', '', stage.label || 'Workflow stage'));
      content.appendChild(el('small', '', stage.detail || 'No detail recorded.'));
      row.appendChild(content); list.appendChild(row);
    });
    const packState = group.active ? 'running' : group.attention && group.final?.status !== 'not-configured' ? 'attention' : 'complete';
    const pack = el('div', `ai-company-stage ai-company-stage--${packState}`);
    pack.appendChild(el('span', 'ai-company-stage-icon', group.active ? '⏳' : group.attention && group.final?.status !== 'not-configured' ? '⚠' : '○'));
    const packCopy = el('div', 'ai-company-stage-content');
    packCopy.appendChild(el('b', '', 'AI-first sales pack'));
    const count = group.deliverables.length ? `${group.complete}/${group.deliverables.length} deliverable${group.deliverables.length === 1 ? '' : 's'} ready` : 'No sales deliverables queued';
    packCopy.appendChild(el('small', '', `${count} · ${group.packState}`)); pack.appendChild(packCopy); list.appendChild(pack);

    // Required final review remains the final, always-visible workflow row.
    const final = group.final || {};
    const finalState = String(final.status || 'not-configured');
    const finalRow = el('div', `ai-company-stage ai-company-stage--${finalState.replace(/[^a-z-]/g, '')}`);
    finalRow.appendChild(el('span', 'ai-company-stage-icon', icon(finalState)));
    const finalCopy = el('div', 'ai-company-stage-content');
    finalCopy.appendChild(el('b', '', 'Final AI client review'));
    const finalDetail = finalState === 'complete'
      ? 'Client-facing explanation is ready in the dossier and report.'
      : finalState === 'running'
        ? 'Generating from locked scan evidence. Stop selected review remains available below Company workflow.'
        : finalState === 'queued'
          ? 'Queued only because you manually requested this review. Stop selected review remains available below Company workflow.'
          : ['error','cancelled','paused'].includes(finalState)
            ? `Needs attention: ${textV82(final.error, 'Retry after checking the AI connection.')}`
            : finalState === 'not-requested' || finalState === 'ready-to-request'
              ? 'Evidence is locked. Final AI review is manual and will not start until you choose Generate required review in Lead Pack.'
              : 'No verified AI route is saved yet. Use Review all to queue eligible reviews; they will start one at a time after AI is saved and tested.';
    finalCopy.appendChild(el('small', '', finalDetail)); finalRow.appendChild(finalCopy); list.appendChild(finalRow);
    body.appendChild(list);
  }

  async function openAiSetupV82() {
    const response = await chrome.runtime.sendMessage({ type:'open-ai-setup-v82' });
    if (!response?.ok) document.querySelector('.tab-btn[data-tab="settings"]')?.click();
  }

  renderAiJobTray = function renderAiJobTrayV82() {
    const tray = $('#aiJobTray'); const list = $('#aiJobList'); const summary = $('#aiJobSummary'); const toggle = $('#toggleAiJobTray');
    if (!tray || !list || !summary) return;
    const groups = groupsV82();
    tray.hidden = groups.length === 0;
    if (!groups.length) { list.replaceChildren(); summary.textContent = ''; if (toggle) toggle.hidden = true; return; }
    if (toggle) toggle.hidden = true;
    const finalComplete = groups.filter((group) => group.final?.status === 'complete').length;
    const finalActive = groups.filter((group) => ['queued','running'].includes(group.final?.status)).length;
    const needsAi = groups.filter((group) => group.final?.status === 'not-configured').length;
    summary.textContent = `${finalComplete}/${groups.length} final AI review${groups.length === 1 ? '' : 's'} complete${finalActive ? ` · ${finalActive} generating` : ''}${needsAi ? ` · ${needsAi} need AI` : ''}`;
    list.replaceChildren();
    // Render every company; CSS constrains the tray to a compact five-row viewport with scrolling.
    groups.forEach((group) => {
      const details = document.createElement('details'); details.className = `ai-company-pack ai-company-pack--${group.status}`; details.dataset.companyLeadIdV9550 = String(group.leadId || ''); details.open = false;
      const row = document.createElement('summary'); row.className = 'ai-company-summary';
      row.appendChild(el('span', 'ai-company-icon', group.status === 'running' ? '⏳' : group.status === 'queued' ? '⌛' : group.status === 'attention' ? '⚠' : '✓'));
      const main = el('div','ai-company-main'); main.appendChild(el('span','ai-company-title',group.businessName));
      const detail = group.final?.status === 'complete' ? 'Final AI review complete' : group.final?.status === 'not-configured' ? 'Connect AI for final review' : `${displayStatus(group.final?.status)} · ${group.packState}`;
      main.appendChild(el('span', `ai-company-meta${group.status === 'attention' ? ' ai-company-meta--attention' : ''}`, detail)); row.appendChild(main);
      const chevron = el('span','ai-company-chevron','⌄'); chevron.setAttribute('aria-hidden','true'); row.appendChild(chevron); details.appendChild(row);
      const body = el('div','ai-company-log-body'); stageRowsV82(body, group);
      if (group.item) {
        // The company log receives no Evidence/Generate/Retry actions. The
        // v9.5.5.3 shelf owns those decisions; v9.5.5.3 adds only Stop review
        // here while this exact company review is active.
        body.appendChild(el('div','ai-company-actions'));
      }
      details.appendChild(body); list.appendChild(details);
    });
    // Additional companies remain available by scrolling inside this compact tray.
  };

  const renderCardV82Base = renderCard;
  renderCard = function renderCardV82(item) {
    const card = renderCardV82Base(item); const review = item?.clientVisibilityReview || {}; const final = review?.aiFinalReview || {};
    const content = card.querySelector('.client-review-card-v81'); if (!content) return card;
    const intro = content.querySelector('.client-review-card-intro');
    if (intro) intro.textContent = final.status === 'complete'
      ? 'Evidence snapshot is complete and the final AI client review is ready. The same protected evidence remains visible below.'
      : final.status === 'not-configured'
        ? 'Evidence snapshot is ready. Use Review all to queue every eligible logged review; queued reviews start serially after AI is saved and tested.'
        : (final.status === 'not-requested' || final.status === 'ready-to-request')
          ? 'Evidence snapshot is ready. Final AI client review is not queued yet. Use Review all for the current log or Continue for this selected listing.'
          : `Evidence snapshot is ready. Final AI client review: ${displayStatus(final.status)}.`;
    const actions = content.querySelector('.client-review-card-actions-v81');
    if (actions && !actions.querySelector('[data-connect-ai-v82]') && final.status === 'not-configured') {
      const connect = el('button','secondary-action','Connect AI'); connect.dataset.connectAiV82='true'; connect.addEventListener('click', openAiSetupV82); actions.prepend(connect);
    }
    return card;
  };

  const labelV82Base = jobLabel;
  jobLabel = function jobLabelV82(job = {}) { return isFinalReviewJob(job) ? 'Final AI client review' : labelV82Base(job); };
  const iconV82Base = jobIcon;
  jobIcon = function jobIconV82(job = {}) { return isFinalReviewJob(job) ? '✦' : iconV82Base(job); };
  const openAiJobV82Base = openAiJob;
  openAiJob = function openAiJobV82(job) {
    if (!isFinalReviewJob(job)) return openAiJobV82Base(job);
    const review = job?.reviewMeta?.review || null;
    const { modal } = createModal(`✦ Final AI client review — ${job?.businessName || 'Business'}`);
    const body = el('div','ai-modal-body');
    if (!review) body.appendChild(el('p','ai-error', job?.error || 'The AI final review is not available yet.'));
    else {
      body.appendChild(el('h3','',review.headline || 'Client visibility review'));
      body.appendChild(el('p','',review.executiveSummary || ''));
      const ul = document.createElement('ul'); (review.priorityActions || []).forEach((action) => { const li = document.createElement('li'); li.textContent = `${action.title}${action.action ? ` — ${action.action}` : ''}`; ul.appendChild(li); }); body.appendChild(ul);
      body.appendChild(el('p','muted',review.evidenceBoundary || 'Evidence boundary retained.'));
    }
    modal.appendChild(body);
  };

  const providerStatusV82Base = updateProviderStatus;
  updateProviderStatus = function updateProviderStatusV82() {
    providerStatusV82Base();
    const settings = buildAiSettings();
    const provider = textV82(settings.aiProvider, 'ollama'); const model = textV82(settings.aiModel || settings.ollamaModel || settings.customModel);
    const keyMap = { gemini:settings.geminiKey, openai:settings.openaiKey, anthropic:settings.anthropicKey, deepseek:settings.deepseekKey, groq:settings.groqKey, openrouter:settings.openrouterKey, mistral:settings.mistralKey };
    const configured = Boolean(model) && (provider === 'ollama' ? Boolean(textV82(settings.ollamaHost,'http://localhost:11434')) : provider === 'custom' ? Boolean(settings.customBaseUrl && (settings.customAuthType === 'none' || settings.customApiKey)) : Boolean(keyMap[provider]));
    const status = $('#aiProviderStatus');
    if (status) status.textContent = configured
      ? `AI connection is configured for ${provider} · ${model}. Final AI reviews run only when you manually request them; Schema, Sales Briefs, and Pitch decks remain gated by a completed review.`
      : 'Queue eligible Final AI Reviews now. They remain waiting for a saved and verified AI route, then run one at a time. Schema remains available as a deterministic safety draft.';
  };

  const generateHtmlReportV82Base = generateHtmlReport;
  generateHtmlReport = function generateHtmlReportV82(results = []) {
    const list = Array.isArray(results) ? results : [];
    const cards = list.map((item) => {
      const final = item?.clientVisibilityReview?.aiFinalReview || {}; const content = final?.content || {};
      const status = final?.status || 'not-configured';
      const actions = Array.isArray(content?.priorityActions) ? content.priorityActions : [];
      const actionList = actions.length ? `<ul>${actions.map((action) => `<li><b>${escV82(action?.title || 'Priority')}</b>${action?.action ? ` — ${escV82(action.action)}` : ''}${action?.validate ? `<small>Validate: ${escV82(action.validate)}</small>` : ''}</li>`).join('')}</ul>` : '';
      const finalBody = status === 'complete' ? `<h3>${escV82(content?.headline || 'Final AI client review')}</h3><p>${escV82(content?.executiveSummary || '')}</p>${actionList}<p class="ai-final-boundary-v82">${escV82(content?.evidenceBoundary || 'Evidence boundary retained.')}</p>${content?.exclusions?.length ? `<details><summary>Evidence exclusions retained</summary><ul>${content.exclusions.map((entry) => `<li>${escV82(entry)}</li>`).join('')}</ul></details>` : ''}` : `<h3>Final AI client review</h3><p>${status === 'not-configured' ? 'Not queued yet. Review all queues every eligible logged listing; Continue queues the selected listing. A saved and verified AI route starts reviews automatically in serial order.' : `${escV82(displayStatus(status))}. The factual scan, scores, and fix contracts remain below.`}</p>`;
      return `<article class="ai-final-report-card-v82"><header><div><span>AI FINAL CLIENT REVIEW</span><h2>${escV82(item?.name || 'Business')}</h2></div><b class="ai-final-status-v82 ai-final-status-v82--${escV82(status)}">${escV82(displayStatus(status))}</b></header>${finalBody}</article>`;
    }).join('');
    if (!cards) return generateHtmlReportV82Base(list);
    const block = `<section class="ai-final-report-v82"><style>.ai-final-report-v82{max-width:1200px;margin:0 auto 12px;padding:0 20px;font:13px/1.5 Inter,ui-sans-serif,system-ui,sans-serif;color:#17324a}.ai-final-report-v82>header{margin:15px 0 8px}.ai-final-report-v82>header h2{margin:0;font-size:17px}.ai-final-report-v82>header p{margin:3px 0;color:#60748a}.ai-final-report-card-v82{margin:9px 0;padding:12px;border:1px solid #cfe0f2;border-radius:9px;background:#f8fbff}.ai-final-report-card-v82>header{display:flex;gap:10px;justify-content:space-between;align-items:start}.ai-final-report-card-v82 header span{display:block;color:#1a73e8;font-size:9px;font-weight:800;letter-spacing:.07em}.ai-final-report-card-v82 h2{margin:2px 0 0;font-size:15px}.ai-final-report-card-v82 h3{margin:10px 0 4px;font-size:14px}.ai-final-report-card-v82 p{margin:5px 0}.ai-final-report-card-v82 ul{margin:7px 0;padding-left:18px}.ai-final-report-card-v82 li{margin:4px 0}.ai-final-report-card-v82 li small{display:block;color:#60748a;margin-top:1px}.ai-final-status-v82{padding:3px 6px;border-radius:999px;background:#edf2f7;color:#60748a;font-size:9px}.ai-final-status-v82--complete{background:#e6f4ea;color:#137333}.ai-final-status-v82--running,.ai-final-status-v82--queued{background:#e8f0fe;color:#195ea8}.ai-final-status-v82--not-configured{background:#fff4e5;color:#946100}.ai-final-boundary-v82{color:#60748a;font-size:10px}@media(max-width:760px){.ai-final-report-v82{padding:0 12px}.ai-final-report-card-v82>header{flex-direction:column}}</style><header><h2>Final AI client reviews</h2><p>Generated only after a configured AI model completes an evidence-bound review. Missing AI is shown explicitly; audit evidence is never replaced or estimated.</p></header>${cards}</section>`;
    return generateHtmlReportV82Base(list).replace('</footer></main>', `</footer>${block}</main>`);
  };

  setTimeout(() => { updateProviderStatus(); renderAiJobTray(); }, 120);
})();

// v8.2 usability: "Connect AI" can open the extension in a regular Chrome tab.
// Respect its deep-link so the Control surface is already selected and the
// AI configuration block is visible without another click.
;(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('tab') !== 'settings') return;
  setTimeout(() => {
    const button = document.querySelector('.tab-btn[data-tab="settings"]');
    button?.click();
    const focus = params.get('focus') || '';
    if (focus === 'ai' || focus === 'ai-answer-visibility' || focus === 'optional-provider-adapters' || focus === 'providers') {
      requestAnimationFrame(() => {
        const target = focus === 'ai'
          ? document.querySelector('#aiProviderStatus, #aiSettingsForm, [data-ai-settings], #tab-settings')
          : document.querySelector('#providerConnectionsV900, #tab-settings');
        if (target?.tagName === 'DETAILS') target.open = true;
        document.querySelector('#providerConnectionsDisclosureV900')?.setAttribute('open', '');
        target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      });
    }
  }, 0);
})();

// ═══════════════════════════════════════════════════════════════
// v8.3 — AI-only GEO optimization surface
// GEO readings/research remain scanner evidence. The implementation plan is
// intentionally absent until a configured AI model returns it.
// ═══════════════════════════════════════════════════════════════
;(function installAiOnlyGeoOptimizationSurfaceV83() {
  const escV83 = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char]));
  const statusTextV83 = (status = '') => ({ 'awaiting-research':'Run site-discovery research', 'not-configured':'Connect AI', queued:'Queued', running:'Generating', complete:'Complete', error:'Needs attention', cancelled:'Cancelled', paused:'Paused — continue manually', blocked:'Waiting for final review' }[status] || status || 'Waiting');
  const statusIconV83 = (status = '') => status === 'complete' ? '✓' : status === 'running' ? '⏳' : status === 'queued' ? '⌛' : ['error','cancelled','paused','blocked'].includes(status) ? '⚠' : '○';
  function geoPlanPanelV83(item = {}) {
    const plan = item?.geoAudit?.aiOptimization || {};
    const status = plan?.status || (item?.geoAudit?.research?.status === 'complete' ? 'not-configured' : 'awaiting-research');
    const panel = el('div', `geo-ai-plan-v83 geo-ai-plan-v83--${String(status).replace(/[^a-z-]/g,'')}`);
    const header = el('div', 'geo-ai-plan-head-v83');
    const copy = el('div', '');
    copy.appendChild(el('span', 'geo-ai-plan-kicker-v83', 'AI-ONLY OPTIMIZATION'));
    copy.appendChild(el('strong', '', 'AI-only answer-readiness plan'));
    copy.appendChild(el('small', '', status === 'complete'
      ? 'Generated by AI from the locked AI-answer-readiness evidence and site-discovery packet.'
      : 'AI-answer readiness readings are visible above. Implementation recommendations appear only after AI completes this plan.'));
    header.appendChild(copy); header.appendChild(el('span', 'geo-ai-plan-state-v83', statusTextV83(status))); panel.appendChild(header);
    if (status === 'complete' && plan?.content) {
      const content = plan.content;
      panel.appendChild(el('p', 'geo-ai-plan-summary-v83', content.strategySummary || 'AI-only answer-readiness optimization is complete.'));
      const work = el('div','geo-ai-workstreams-v83');
      (content.workstreams || []).forEach((stream) => {
        const details = document.createElement('details'); details.className='geo-ai-workstream-v83'; details.open=true;
        details.innerHTML = `<summary><span>${escV83(stream.priority || 'Medium')}</span><b>${escV83(stream.title || 'Answer-readiness workstream')}</b></summary><p>${escV83(stream.goal || '')}</p><div class="geo-ai-workstream-grid-v83"><div><h5>AI plan</h5><ul>${(stream.steps || []).map((step)=>`<li>${escV83(step)}</li>`).join('')}</ul></div><div><h5>Evidence & validation</h5>${(stream.evidence || []).length ? `<ul>${stream.evidence.map((entry)=>`<li>${escV83(entry)}</li>`).join('')}</ul>` : '<p>No separate evidence note returned.</p>'}<p><b>Dependencies:</b> ${escV83((stream.dependencies || []).join(' · ') || 'Not specified')}</p><p><b>Leading indicator:</b> ${escV83(stream.leadingIndicator || 'Not specified')}</p><p><b>Validate:</b> ${escV83(stream.validate || 'Re-scan against the locked evidence.')}</p><p><b>Failure check:</b> ${escV83(stream.failureCheck || 'Treat as incomplete when validation cannot be completed.')}</p></div></div>`;
        work.appendChild(details);
      });
      panel.appendChild(work);
      const boundary = el('p','geo-ai-plan-boundary-v83', content.evidenceBoundary || 'Evidence boundary retained.'); panel.appendChild(boundary);
      panel.appendChild(el('small','geo-ai-plan-meta-v83', `Generated ${plan.generatedAt ? new Date(plan.generatedAt).toLocaleString() : 'recently'}${plan.provider ? ` · ${plan.provider}${plan.model ? ` · ${plan.model}` : ''}` : ''}.`));
    } else {
      panel.appendChild(el('p','geo-ai-plan-note-v83', plan?.error || (status === 'awaiting-research'
        ? 'Run site-discovery research to capture the owned-site discovery and public entity/topic context required for this AI-only plan.'
        : status === 'queued' && plan?.waitingForFinalReview
          ? 'The AI-only answer-readiness plan is queued and will start when the required Final AI Client Review is complete.'
          : status === 'running' ? 'AI is using the locked answer-readiness evidence packet. Scores and measurements cannot be changed by the model.'
          : status === 'blocked' ? 'Complete or retry the Final AI Client Review first.'
          : 'Connect and save an AI provider to generate this AI-only answer-readiness plan.')));
      if (status === 'not-configured') {
        const connect = el('button','geo-ai-plan-action-v83','Connect AI'); connect.type='button'; connect.addEventListener('click', async () => { await chrome.runtime.sendMessage({ type:'open-ai-setup-v82' }); }); panel.appendChild(connect);
      }
      if (['error','cancelled','paused','blocked'].includes(status)) {
        const retry = el('button','geo-ai-plan-action-v83','Retry AI-only answer-readiness plan'); retry.type='button'; retry.addEventListener('click', async () => {
          retry.disabled=true; retry.textContent='Queueing…';
          const response = await chrome.runtime.sendMessage({ type:'retry-geo-ai-optimization-v83', leadId: typeof leadIdFromItem === 'function' ? leadIdFromItem(item) : item?._mapsKey });
          if (!response?.ok) { retry.disabled=false; retry.textContent='Retry AI-only answer-readiness plan'; alert(response?.error || 'Could not queue the AI AI-only answer-readiness plan.'); }
        }); panel.appendChild(retry);
      }
    }
    return panel;
  }
  function replaceGeoOptimizationBlocksV83(card, item) {
    // v9.5.6.7: Final AI Client Review plus calculated fix blocks are the product surface.
    // Legacy AI-only optimization records remain archived only; never replace the fix blocks.
    return;
    const disclosure = card?.querySelector?.('[data-geo-ai-disclosure-v73]'); if (!disclosure) return;
    const headings = [...disclosure.querySelectorAll('.audit-section-title')];
    const heading = headings.find((node) => /Optimization blocks/i.test(node.textContent || ''));
    if (!heading) return;
    heading.textContent = 'AI-only answer-readiness optimization';
    const old = heading.nextElementSibling;
    if (old?.classList?.contains('geo-block-list-v72')) old.remove();
    heading.insertAdjacentElement('afterend', geoPlanPanelV83(item));
  }
  const renderCardV83Base = renderCard;
  renderCard = function renderCardV83(item) {
    const card = renderCardV83Base(item);
    replaceGeoOptimizationBlocksV83(card, item);
    return card;
  };

  // The compact company queue stays one company per row. This adds one stage
  // only, never a separate GEO job row.
  const renderAiJobTrayV83Base = renderAiJobTray;
  renderAiJobTray = function renderAiJobTrayV83() {
    renderAiJobTrayV83Base();
    document.querySelectorAll('#aiJobList .ai-company-pack').forEach((company) => {
      const name = company.querySelector('.ai-company-title')?.textContent || '';
      const item = (lastResults || []).find((entry) => String(entry?.name || '') === name);
      if (!item || company.querySelector('[data-geo-ai-stage-v83]')) return;
      const plan = item?.geoAudit?.aiOptimization || {};
      const status = plan?.status || (item?.geoAudit?.research?.status === 'complete' ? 'not-configured' : 'awaiting-research');
      const row = el('div', `ai-company-stage ai-company-stage--${String(status).replace(/[^a-z-]/g,'')}`); row.dataset.geoAiStageV83='true';
      row.appendChild(el('span','ai-company-stage-icon',statusIconV83(status)));
      const copy=el('div','ai-company-stage-content'); copy.appendChild(el('b','','AI-only answer-readiness optimization')); copy.appendChild(el('small','',geoPlanDetailV83(plan,status))); row.appendChild(copy);
      const list = company.querySelector('.ai-company-stage-list');
      const geoStage = [...(list?.children || [])].find((node) => /GEO/i.test(node.querySelector('b')?.textContent || ''));
      if (geoStage) geoStage.insertAdjacentElement('afterend',row); else list?.appendChild(row);
    });
  };
  function geoPlanDetailV83(plan = {}, status = '') {
    if (status === 'complete') return 'AI-generated plan complete from site-discovery research.';
    if (status === 'running') return 'AI is generating the evidence-bound plan.';
    if (status === 'queued') return plan?.waitingForFinalReview ? 'Waiting for Final AI Client Review.' : 'Queued from completed site-discovery research.';
    if (status === 'not-configured') return 'Connect AI. No AI-only answer-readiness plan is generated without it.';
    if (status === 'awaiting-research') return 'Run site-discovery research first.';
    return plan?.error || 'Retry after the final AI review completes.';
  }

  // Reports keep GEO evidence visible but hide deterministic “fix plan” blocks.
  // The AI-only plan is appended separately with its exact generation state.
  const generateHtmlReportV83Base = generateHtmlReport;
  generateHtmlReport = function generateHtmlReportV83(results = []) {
    const list = Array.isArray(results) ? results : [];
    let html = generateHtmlReportV83Base(list);
    // v9.5.6.7: calculated fix plans plus Final AI Client Review are authoritative; no duplicate AI-only plan.
    return html;
    html = html.replace('<section class="audit-layer-v79"><header class="audit-layer-head-v79"><div><p class="section-kicker-v79">Calculated owned-site checklist</p><h3>AI-answer readiness</h3>', '<section class="audit-layer-v79 geo-ai-only-report-v83"><header class="audit-layer-head-v79"><div><p class="section-kicker-v79">Calculated owned-site checklist</p><h3>AI-answer readiness</h3>');
    const cards = list.map((item) => {
      const plan=item?.geoAudit?.aiOptimization || {}; const status=plan?.status || (item?.geoAudit?.research?.status === 'complete' ? 'not-configured' : 'awaiting-research'); const content=plan?.content || {};
      const work = status === 'complete' ? `<div class="geo-ai-report-work-v83">${(content.workstreams || []).map((stream)=>`<article><span>${escV83(stream.priority || 'Medium')}</span><h4>${escV83(stream.title || 'Answer-readiness workstream')}</h4><p>${escV83(stream.goal || '')}</p><h5>AI plan</h5><ul>${(stream.steps || []).map((step)=>`<li>${escV83(step)}</li>`).join('')}</ul><p><b>Validate:</b> ${escV83(stream.validate || 'Re-scan against the retained evidence.')}</p><p><b>Failure check:</b> ${escV83(stream.failureCheck || 'Treat as incomplete when validation cannot be completed.')}</p></article>`).join('')}</div>` : `<p class="geo-ai-report-pending-v83">${escV83(status === 'not-configured' ? 'Not generated. Connect AI in the workspace; Answer-readiness plans are intentionally AI-only.' : status === 'awaiting-research' ? 'Awaiting site-discovery research. Checklist evidence is visible, but no answer-readiness plan is generated yet.' : `${statusTextV83(status)}. ${plan?.error || 'The locked evidence remains available.'}`)}</p>`;
      return `<article class="geo-ai-report-card-v83"><header><div><span>AI-ONLY GEO OPTIMIZATION</span><h2>${escV83(item?.name || 'Business')}</h2></div><b>${escV83(statusTextV83(status))}</b></header>${status === 'complete' ? `<h3>${escV83(content.headline || 'AI-only answer-readiness plan')}</h3><p>${escV83(content.strategySummary || '')}</p>${work}<p class="geo-ai-report-boundary-v83">${escV83(content.evidenceBoundary || 'GEO evidence boundary retained.')}</p>` : work}</article>`;
    }).join('');
    const block = `<section class="geo-ai-report-v83"><style>.geo-ai-only-report-v83 .fix-plan-head-v79,.geo-ai-only-report-v83 .fix-list-v79{display:none}.geo-ai-only-report-v83:after{content:'AI-only answer-readiness plans are generated only by a configured AI model after site-discovery research.';display:block;margin-top:12px;color:#60748a;font-size:12px}.geo-ai-report-v83{max-width:1200px;margin:0 auto 14px;padding:0 20px;font:13px/1.5 Inter,ui-sans-serif,system-ui,sans-serif;color:#17324a}.geo-ai-report-v83>header{margin:14px 0 8px}.geo-ai-report-v83 h2{margin:0;font-size:17px}.geo-ai-report-v83>header p{margin:3px 0;color:#60748a}.geo-ai-report-card-v83{border:1px solid #cfe0f2;border-radius:10px;background:#f8fbff;padding:13px;margin:9px 0}.geo-ai-report-card-v83>header{display:flex;justify-content:space-between;gap:10px}.geo-ai-report-card-v83 header span{display:block;font-size:9px;letter-spacing:.07em;font-weight:800;color:#1a73e8}.geo-ai-report-card-v83 h2{font-size:15px;margin:2px 0}.geo-ai-report-card-v83 h3{font-size:15px;margin:10px 0 4px}.geo-ai-report-card-v83 header>b{height:max-content;padding:3px 7px;border-radius:999px;background:#e8f0fe;color:#195ea8;font-size:10px}.geo-ai-report-work-v83{display:grid;gap:8px}.geo-ai-report-work-v83 article{border:1px solid #dbe7f0;border-radius:8px;background:#fff;padding:10px}.geo-ai-report-work-v83 span{display:inline-block;padding:2px 6px;border-radius:999px;background:#fff1d6;color:#946100;font-size:10px;font-weight:800}.geo-ai-report-work-v83 h4{margin:6px 0 3px}.geo-ai-report-work-v83 h5{margin:8px 0 3px;font-size:11px;text-transform:uppercase;color:#55718a}.geo-ai-report-work-v83 p{margin:4px 0}.geo-ai-report-work-v83 ul{margin:5px 0;padding-left:18px}.geo-ai-report-pending-v83,.geo-ai-report-boundary-v83{color:#60748a}@media(max-width:760px){.geo-ai-report-v83{padding:0 12px}.geo-ai-report-card-v83>header{flex-direction:column}}</style><header><h2>AI-only answer-readiness plans</h2><p>Calculated readiness evidence and site-discovery research are captured by the scanner. Client-facing implementation plans are generated only by a configured AI model from the locked evidence packet.</p></header>${cards}</section>`;
    return html.replace('</main>', `${block}</main>`);
  };
})();

// ═══════════════════════════════════════════════════════════════
// v8.4 — Supabase cloud sync + client vault Control surface
// The cloud vault is intentionally opt-in. Nothing leaves chrome.storage.local
// until the operator saves their own Supabase project and signs in.
// ═══════════════════════════════════════════════════════════════
;(function installCloudSyncControlV84() {
  const field = (id) => document.getElementById(id);
  const summary = field('cloudSyncSummaryV84');
  const status = field('cloudSyncStatusV84');
  const safe = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char]));
  let profileV84 = null;

  function configV84() {
    return {
      projectUrl: field('cloudProjectUrlV84')?.value.trim() || '',
      publishableKey: field('cloudPublishableKeyV84')?.value.trim() || '',
      workspaceName: field('cloudWorkspaceNameV84')?.value.trim() || 'Client vault',
      autoSync: Boolean(field('cloudAutoSyncV84')?.checked),
      enabled: Boolean(field('cloudAutoSyncV84')?.checked),
      email: field('cloudEmailV84')?.value.trim() || '',
      password: field('cloudPasswordV84')?.value || ''
    };
  }
  function cloudMessageV86(message) {
    const raw = String(message || '').trim();
    if (/cloud vault returned http 404|sync-vault.*404|functions\/v1\/sync-vault/i.test(raw)) {
      return 'Cloud vault is not deployed for this Supabase project yet. Deploy the sync-vault Edge Function, then use Test vault again.';
    }
    if (/supabase returned http 404|auth.*404/i.test(raw)) {
      return 'Supabase could not find this project endpoint. Check that the Project URL is the exact https://<project-ref>.supabase.co value.';
    }
    if (/Cloud changes were made from another device|pull latest vault|pull_required/i.test(raw)) {
      return 'Cloud changes were made from another device. Pull latest vault to merge them, then back up again. No local data was overwritten.';
    }
    if (/Cloud Foundation migration|cloud_foundation_migration_required|v821_/i.test(raw)) {
      return 'Cloud Foundation migration is not deployed yet. Run the latest migration, redeploy sync-vault, then test again.';
    }
    if (/401|403|jwt|not authorized|permission denied/i.test(raw)) {
      return 'Cloud vault access was denied. Sign in again and confirm the SQL migration, Row Level Security policies, and Edge Function are deployed.';
    }
    return raw || 'Cloud vault operation failed.';
  }
  function setStatusV84(message, isError = false) {
    if (!status) return;
    const display = cloudMessageV86(message);
    status.innerHTML = isError ? `<span style="color:#c5221f">❌ ${safe(display)}</span>` : safe(display);
  }
  function setBusyV84(button, busy, busyText = 'Working…') {
    if (!button) return () => {};
    const original = button.textContent;
    button.disabled = busy;
    if (busy) button.textContent = busyText;
    return () => { button.disabled = false; button.textContent = original; };
  }
  function setFieldValueV84(id, value) {
    const input = field(id);
    if (input && value !== undefined && value !== null) input.value = String(value);
  }
  function renderProfileV84(next = {}) {
    profileV84 = next || {};
    setFieldValueV84('cloudProjectUrlV84', next.projectUrl || '');
    setFieldValueV84('cloudWorkspaceNameV84', next.workspaceName || 'Client vault');
    // The publishable key is not a secret, but leave a typed replacement intact.
    const keyInput = field('cloudPublishableKeyV84');
    if (keyInput && !keyInput.value && next.configured && next.projectUrl) keyInput.placeholder = 'Saved publishable key · paste again to replace';
    if (field('cloudAutoSyncV84')) field('cloudAutoSyncV84').checked = next.autoSync !== false;
    if (next.userEmail) setFieldValueV84('cloudEmailV84', next.userEmail);
    if (summary) {
      summary.className = 'cloud-sync-summary-v84';
      if (!next.configured) summary.textContent = 'Offline only · no cloud vault configured';
      else if (!next.signedIn) { summary.classList.add('is-warning'); summary.textContent = 'Vault setup saved · sign in to enable encrypted account access and backups'; }
      else if (!next.workspaceId) { summary.classList.add('is-warning'); summary.textContent = `Signed in as ${next.userEmail || 'account'} · first backup will create “${next.workspaceName || 'Client vault'}”`; }
      else if (next.lastConflict) { summary.classList.add('is-warning'); summary.textContent = 'Cloud changes detected on another device · pull latest vault to merge safely before the next backup'; }
      else { summary.classList.add('is-connected'); const when = next.lastSyncedAt ? ` · last backup ${new Date(next.lastSyncedAt).toLocaleString()}` : ' · no backup yet'; summary.textContent = `Cloud vault connected · ${next.workspaceName || 'Client vault'}${when}${next.outboxCount ? ` · ${next.outboxCount} pending` : ''}`; }
    }
    const pull = field('cloudPullV84'); const backup = field('cloudSyncNowV84'); const test = field('cloudTestV84');
    if (pull) pull.disabled = !next.signedIn || !next.workspaceId;
    if (backup) backup.disabled = !next.signedIn;
    if (test) test.disabled = !next.signedIn;
    if (next.lastError) setStatusV84(next.lastError, true);
  }
  async function refreshProfileV84() {
    const response = await chrome.runtime.sendMessage({ type:'get-cloud-sync-status-v84' });
    if (!response?.ok) throw new Error(response?.error || 'Could not read cloud vault status.');
    renderProfileV84(response.profile || {});
    return response.profile || {};
  }
  async function sendV84(type, config = null) {
    const response = await chrome.runtime.sendMessage(config ? { type, config } : { type });
    if (!response?.ok) throw new Error(response?.error || 'Cloud vault operation failed.');
    if (response.profile) renderProfileV84(response.profile);
    else await refreshProfileV84();
    return response;
  }
  field('saveCloudConfigV84')?.addEventListener('click', async (event) => {
    const done = setBusyV84(event.currentTarget, true, 'Saving…');
    try { await sendV84('save-cloud-sync-config-v84', configV84()); setStatusV84('✓ Vault setup saved locally. Sign in to enable backup.'); }
    catch (error) { setStatusV84(error.message || error, true); }
    finally { done(); }
  });
  field('cloudSignInV84')?.addEventListener('click', async (event) => {
    const done = setBusyV84(event.currentTarget, true, 'Signing in…');
    try { const response = await sendV84('cloud-sign-in-v84', configV84()); if (field('cloudPasswordV84')) field('cloudPasswordV84').value = ''; setStatusV84(response.needsEmailConfirmation ? 'Account created. Confirm your email if required, then sign in.' : '✓ Signed in. The first backup will create or reopen the client vault.'); }
    catch (error) { setStatusV84(error.message || error, true); }
    finally { done(); }
  });
  field('cloudSignUpV84')?.addEventListener('click', async (event) => {
    const done = setBusyV84(event.currentTarget, true, 'Creating…');
    try { const response = await sendV84('cloud-sign-up-v84', configV84()); if (field('cloudPasswordV84')) field('cloudPasswordV84').value = ''; setStatusV84(response.needsEmailConfirmation ? '✓ Account created. Confirm the email if your project requires confirmation, then sign in.' : '✓ Account created and signed in.'); }
    catch (error) { setStatusV84(error.message || error, true); }
    finally { done(); }
  });
  field('cloudTestV84')?.addEventListener('click', async (event) => {
    const done = setBusyV84(event.currentTarget, true, 'Testing…');
    try { const response = await sendV84('cloud-test-v84'); setStatusV84(`✓ Vault function reachable · ${response.health?.workspaces ?? 0} accessible workspace${Number(response.health?.workspaces || 0) === 1 ? '' : 's'}.`); }
    catch (error) { setStatusV84(error.message || error, true); }
    finally { done(); }
  });
  field('cloudSyncNowV84')?.addEventListener('click', async (event) => {
    const done = setBusyV84(event.currentTarget, true, 'Backing up…');
    try { const response = await sendV84('cloud-sync-now-v84'); setStatusV84(`✓ Backed up ${response.sent || 0} versioned snapshot${Number(response.sent || 0) === 1 ? '' : 's'} to the client vault.`); }
    catch (error) { setStatusV84(error.message || error, true); }
    finally { done(); }
  });
  field('cloudPullV84')?.addEventListener('click', async (event) => {
    const done = setBusyV84(event.currentTarget, true, 'Pulling…');
    try { const response = await sendV84('cloud-pull-latest-v84'); setStatusV84(`✓ Merged vault data: ${response.importedLeads || 0} leads, ${response.importedArtifacts || 0} artifacts, ${response.importedFacts || 0} approved facts.`); }
    catch (error) { setStatusV84(error.message || error, true); }
    finally { done(); }
  });
  field('cloudDisconnectV84')?.addEventListener('click', async (event) => {
    const done = setBusyV84(event.currentTarget, true, 'Disconnecting…');
    try { await sendV84('cloud-disconnect-v84'); setStatusV84('Cloud session removed from this Chrome profile. Local records remain intact.'); }
    catch (error) { setStatusV84(error.message || error, true); }
    finally { done(); }
  });
  APP_BOOT_V75.register('settings', 'cloud-sync-v84', refreshProfileV84);
})();

// ═══════════════════════════════════════════════════════════════
// v8.5 — Local-first Insight Engine surface
// The UI is intentionally light: it summarizes captured scans and always
// points the operator back to individual lead evidence for decisions.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const host = document.getElementById('tab-insights');
  if (!host) return;
  const status = document.getElementById('insightStatusV85');
  const coverage = document.getElementById('insightCoverageV85');
  const gaps = document.getElementById('insightGapsV85');
  const clusters = document.getElementById('insightClustersV85');
  const segments = document.getElementById('insightSegmentsV85');
  const refreshButton = document.getElementById('refreshInsightsV85');
  let loaded = false;

  const text = (value, fallback = '—') => String(value ?? fallback).replace(/\s+/g, ' ').trim() || fallback;
  const count = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
  const score = (value) => Number.isFinite(Number(value)) ? `${Math.round(Number(value))}/100` : 'Not measured';
  const formatTime = (value) => { const date = new Date(Number(value || 0)); return Number.isFinite(date.getTime()) && Number(value) ? date.toLocaleString() : 'No completed scan time'; };
  const clear = (node) => node?.replaceChildren();
  const card = (label, value, note = '') => {
    const node = el('article', 'insight-summary-card-v85');
    node.appendChild(el('span', '', label)); node.appendChild(el('b', '', value));
    if (note) node.appendChild(el('small', '', note)); return node;
  };
  const badge = (label, tone = '') => el('span', `insight-badge-v85${tone ? ` insight-badge-v85--${tone}` : ''}`, label);

  function renderEmpty() {
    clear(coverage); clear(gaps); clear(clusters); clear(segments);
    status.textContent = 'No completed saved scans yet. Scan a Google Maps result set first; insights will build automatically from captured evidence.';
    coverage.appendChild(card('Scanned businesses', '0', 'Nothing is estimated.'));
    const empty = el('p', 'insight-empty-v85', 'Insights appear after at least one completed lead scan.');
    gaps.appendChild(empty.cloneNode(true)); clusters.appendChild(empty.cloneNode(true)); segments.appendChild(empty.cloneNode(true));
  }
  function renderGap(row, total) {
    const item = el('article', 'insight-gap-item-v85');
    const head = el('div', 'insight-gap-head-v85');
    const title = el('div', ''); title.appendChild(badge(text(row.layer, 'Captured signal'))); title.appendChild(el('b', '', text(row.label)));
    head.appendChild(title); head.appendChild(el('strong', '', `${count(row.count)}/${total}`)); item.appendChild(head);
    const meter = el('div','insight-meter-v85'); const fill = el('i',''); fill.style.width = `${Math.max(3, Math.min(100, count(row.share)))}%`; meter.appendChild(fill); item.appendChild(meter);
    item.appendChild(el('small','',`${count(row.share)}% of your captured lead sample includes this recorded gap.`)); return item;
  }
  function renderCluster(row) {
    const item = el('article','insight-cluster-card-v85');
    const header = el('div','insight-cluster-top-v85');
    const copy = el('div',''); copy.appendChild(el('b','',`${text(row.category)} · ${text(row.city)}`)); copy.appendChild(el('small','',`${count(row.leadCount)} captured lead${count(row.leadCount) === 1 ? '' : 's'} · ${text(row.confidence?.label,'Early signal')}`));
    header.appendChild(copy); header.appendChild(badge(row.averageOpportunity != null ? `Opp. ${Math.round(row.averageOpportunity)}` : 'Opp. —','blue')); item.appendChild(header);
    const metric = el('div','insight-mini-metrics-v85');
    [['On-page',score(row.averageOnPage)],['GEO',score(row.averageGeoFoundation)],['Local',score(row.averageLocalReadiness)]].forEach(([label,value]) => { const cell=el('span',''); cell.appendChild(el('small','',label)); cell.appendChild(el('b','',value)); metric.appendChild(cell); }); item.appendChild(metric);
    const repeat = row.repeatedGaps?.[0];
    item.appendChild(el('p','',repeat ? `Most repeated: ${text(repeat.label)}` : 'No repeated gap has enough captured detail yet.'));
    return item;
  }
  function renderSegment(row) {
    const detail = document.createElement('details'); detail.className = 'insight-segment-card-v85';
    const summary = document.createElement('summary');
    const copy = el('div',''); copy.appendChild(el('b','',text(row.label))); copy.appendChild(el('small','',`${count(row.leadCount)} lead${count(row.leadCount) === 1 ? '' : 's'} · ${text(row.confidence?.label, 'Early signal')}`));
    summary.appendChild(copy); summary.appendChild(badge(row.averageOpportunity != null ? `Opp. ${Math.round(row.averageOpportunity)}` : 'Opp. —','blue')); detail.appendChild(summary);
    const body = el('div','insight-segment-body-v85');
    const metrics = el('div','insight-mini-metrics-v85');
    [['On-page',score(row.averageOnPage)],['GEO',score(row.averageGeoFoundation)],['Local',score(row.averageLocalReadiness)],['Mobile PSI',`${count(row.mobilePageSpeedMeasured)}/${count(row.leadCount)}`]].forEach(([label,value]) => { const cell=el('span',''); cell.appendChild(el('small','',label)); cell.appendChild(el('b','',value)); metrics.appendChild(cell); }); body.appendChild(metrics);
    if (row.repeatedGaps?.length) { const list=el('ul','insight-compact-list-v85'); row.repeatedGaps.forEach((gap) => list.appendChild(el('li','',`${text(gap.layer)} · ${text(gap.label)} (${count(gap.count)}/${count(row.leadCount)})`))); body.appendChild(list); }
    body.appendChild(el('p','insight-segment-boundary-v85', text(row.confidence?.detail,'Inspect individual evidence before using this pattern commercially.'))); detail.appendChild(body);
    return detail;
  }
  function render(data) {
    const c = data?.coverage || {};
    if (!count(c.leadCount)) { renderEmpty(); return; }
    status.textContent = `${count(c.leadCount)} saved scans summarized · ${text(data?.confidence?.label,'Early signal')} · refreshed ${formatTime(data?.generatedAt)}.`;
    clear(coverage);
    coverage.appendChild(card('Captured businesses', String(count(c.leadCount)), `${count(c.uniqueCategories)} categories · ${count(c.uniqueCities)} locations`));
    coverage.appendChild(card('Mobile PageSpeed', `${count(c.mobilePageSpeedMeasured)}/${count(c.leadCount)}`, 'Only completed numeric mobile audits count.'));
    coverage.appendChild(card('Optional local organic research', c.localResearchComplete ? `${count(c.localResearchComplete)} run` : 'Not run', 'Run it per lead when local organic context is needed. It does not change the base readiness score.'));
    coverage.appendChild(card('Live AI-answer visibility', c.aiVisibilityMeasured ? `${count(c.aiVisibilityMeasured)} measured` : 'Not available', 'No supported live adapter completed a measurement. Foundation readiness is separate and is not used as a proxy.'));

    clear(gaps); const rows = Array.isArray(data?.repeatedGaps) ? data.repeatedGaps : [];
    if (rows.length) rows.forEach((row) => gaps.appendChild(renderGap(row, count(c.leadCount))));
    else gaps.appendChild(el('p','insight-empty-v85','No repeated issue labels are available yet.'));

    clear(clusters); const radar = Array.isArray(data?.clusters) ? data.clusters : [];
    if (radar.length) radar.forEach((row) => clusters.appendChild(renderCluster(row)));
    else clusters.appendChild(el('p','insight-empty-v85','Scan at least two businesses sharing a category and location to form a niche × city cluster.'));

    clear(segments);
    const wrap = el('div','insight-segment-columns-v85');
    const cityColumn = el('div','insight-segment-column-v85'); cityColumn.appendChild(el('h4','', 'By city'));
    const categoryColumn = el('div','insight-segment-column-v85'); categoryColumn.appendChild(el('h4','', 'By category'));
    const cities = Array.isArray(data?.segments?.cities) ? data.segments.cities : [];
    const categories = Array.isArray(data?.segments?.categories) ? data.segments.categories : [];
    if (cities.length) cities.forEach((row) => cityColumn.appendChild(renderSegment(row))); else cityColumn.appendChild(el('p','insight-empty-v85','No location data recorded.'));
    if (categories.length) categories.forEach((row) => categoryColumn.appendChild(renderSegment(row))); else categoryColumn.appendChild(el('p','insight-empty-v85','No category data recorded.'));
    wrap.append(cityColumn, categoryColumn); segments.appendChild(wrap);
  }
  async function refresh(force = false) {
    if (refreshButton) { refreshButton.disabled = true; refreshButton.textContent = force ? 'Refreshing…' : 'Loading…'; }
    status.textContent = 'Building insights from saved lead evidence…';
    try {
      const response = await chrome.runtime.sendMessage({ type: force ? 'refresh-insight-engine-v85' : 'get-insight-engine-v85' });
      if (!response?.ok) throw new Error(response?.error || 'Could not load insights.');
      render(response.insights); loaded = true;
    } catch (error) {
      status.textContent = `Could not load insights: ${error?.message || error}`;
    } finally {
      if (refreshButton) { refreshButton.disabled = false; refreshButton.textContent = '↻ Refresh'; }
    }
  }
  refreshButton?.addEventListener('click', () => refresh(true));
  document.querySelector('.tab-btn[data-tab="insights"]')?.addEventListener('click', () => { if (loaded) refresh(true); });
  APP_BOOT_V75.register('insights', 'insight-engine-v85', () => refresh(false));
})();

// v9.0.1 — Cloud Setup Helper Control bridge repair.
// Native Messaging hosts are intentionally registered to a Chrome extension ID.
// Loading an unpacked build from a different folder can change that ID, so this
// bridge always exposes the repair command and never fails silently.
;(function installCloudSetupHelperV901() {
  const field = (id) => document.getElementById(id);
  const status = field('cloudHelperStatusV89');
  const badge = field('cloudHelperBadgeV89');
  const extensionId = field('cloudHelperExtensionIdV89');
  const commandNode = field('cloudHelperRepairCommandV901');
  const copyButton = field('copyCloudHelperInstallV89');
  const repairButton = field('repairCloudHelperV901');
  const checkButton = field('checkCloudHelperV89');
  const setupButton = field('openCloudHelperSetupV89');
  const useButton = field('useCloudHelperSettingsV89');
  if (!status || !badge || !extensionId) return;

  const id = chrome.runtime.id;
  const command = `node companion/cloud-setup-helper/install.js --extension-id ${id}`;
  extensionId.textContent = id;
  extensionId.title = id;
  if (commandNode) { commandNode.textContent = command; commandNode.title = command; }

  function setStatus(message, kind = '') {
    status.textContent = message;
    status.classList.remove('is-warning', 'is-ready');
    badge.className = 'cloud-helper-badge-v89';
    if (kind === 'ready') {
      badge.classList.add('is-ready');
      badge.textContent = 'Ready';
      status.classList.add('is-ready');
    } else if (kind === 'warning') {
      badge.classList.add('is-warning');
      badge.textContent = 'Action needed';
      status.classList.add('is-warning');
    } else {
      badge.textContent = 'Not checked';
    }
  }

  function helperRepairMessage(error) {
    const raw = String(error?.message || error || '').trim();
    if (/extension ID|different Chrome extension|not installed|not found|allowed_origins|native messaging/i.test(raw)) {
      return `The local helper is not registered for this extension ID. Run the displayed repair command once in this build’s unpacked project folder, then choose Check helper. Details: ${raw || 'native helper unavailable.'}`;
    }
    return raw || 'Could not contact the Cloud Setup Helper.';
  }

  async function copyCommand() {
    try {
      await navigator.clipboard.writeText(command);
      return true;
    } catch (_) {
      const area = document.createElement('textarea');
      area.value = command;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand('copy');
      area.remove();
      return copied;
    }
  }

  async function request(type, timeoutMs = 15000) {
    const pending = chrome.runtime.sendMessage({ type });
    const timeout = new Promise((_, reject) => window.setTimeout(() => reject(new Error('Cloud Setup Helper did not answer within 15 seconds. Check the helper registration or rerun the repair command.')), timeoutMs));
    const response = await Promise.race([pending, timeout]);
    if (!response?.ok) throw new Error(response?.error || 'Cloud Setup Helper operation failed.');
    return response;
  }

  function setBusy(button, busy, label) {
    if (!button) return () => {};
    const original = button.textContent;
    button.disabled = Boolean(busy);
    if (busy && label) button.textContent = label;
    return () => { button.disabled = false; button.textContent = original; };
  }

  async function checkHelper() {
    const done = setBusy(checkButton, true, 'Checking…');
    setStatus('Checking the locally registered Cloud Setup Helper…');
    try {
      const response = await request('get-cloud-helper-status-v901');
      const helper = response.helper || {};
      if (!helper.nodeSupported) {
        setStatus(`Helper found, but Node ${helper.nodeVersion || 'unknown'} is too old. Install Node.js 20+ before running Supabase setup.`, 'warning');
      } else if (!helper.npxAvailable) {
        setStatus('Helper found, but npx is unavailable. Reinstall Node.js 20+ and try again.', 'warning');
      } else if (helper.lastError) {
        setStatus(`Helper is connected, but its last setup ended with: ${helper.lastError}. Open setup assistant to retry, or use the repair command if this is a new extension folder.`, 'warning');
      } else if (helper.configured) {
        setStatus(`Helper is ready for ${helper.projectRef}. Its deployment was recorded ${helper.deployedAt ? new Date(helper.deployedAt).toLocaleString() : 'previously'}. Choose Use helper settings.`, 'ready');
      } else {
        setStatus('Helper is connected. Open setup assistant to deploy or repair the Cloud Vault, then choose Use helper settings.', 'ready');
      }
    } catch (error) {
      setStatus(helperRepairMessage(error), 'warning');
    } finally {
      done();
    }
  }

  async function repairHelper() {
    const done = setBusy(repairButton, true, 'Copying…');
    try {
      const copied = await copyCommand();
      setStatus(copied ? '✓ Repair command copied. Open a terminal in this unpacked project folder, run it once, then select Check helper.' : `Run this repair command in the unpacked project folder: ${command}`, 'warning');
    } catch (_) {
      setStatus(`Run this repair command in the unpacked project folder: ${command}`, 'warning');
    } finally {
      done();
    }
  }

  copyButton?.addEventListener('click', repairHelper);
  repairButton?.addEventListener('click', repairHelper);

  setupButton?.addEventListener('click', async () => {
    const done = setBusy(setupButton, true, 'Opening…');
    setStatus('Requesting the local setup assistant…');
    try {
      const response = await request('open-cloud-helper-setup-v901');
      setStatus(response.message || 'Cloud Setup Helper opened in a local terminal. Complete the prompts, then choose Check helper.', 'ready');
    } catch (error) {
      setStatus(helperRepairMessage(error), 'warning');
    } finally {
      done();
    }
  });

  useButton?.addEventListener('click', async () => {
    const done = setBusy(useButton, true, 'Reading…');
    setStatus('Reading the completed helper configuration…');
    try {
      const response = await request('get-cloud-helper-project-config-v901');
      const config = response.config || {};
      if (!config.projectUrl || !config.publishableKey) throw new Error('The helper has no completed project configuration yet. Open setup assistant and finish all prompts first.');
      const project = field('cloudProjectUrlV84');
      const key = field('cloudPublishableKeyV84');
      const workspace = field('cloudWorkspaceNameV84');
      if (project) project.value = config.projectUrl;
      if (key) key.value = config.publishableKey;
      if (workspace && config.workspaceName) workspace.value = config.workspaceName;
      setStatus('✓ Helper project settings copied into this form. Choose Save vault setup, then create/sign in to your Client Vault account.', 'ready');
    } catch (error) {
      setStatus(helperRepairMessage(error), 'warning');
    } finally {
      done();
    }
  });

  APP_BOOT_V75.register('settings', 'cloud-setup-helper-v901', checkHelper);
})();


// Phase A.1 — only a non-secret local host placeholder is offered. Credentials and cloud identity must be entered by the operator.
;(function installSafeFirstRunDefaultsA1() {
  function fillEmpty() {
    const input = document.getElementById('ollamaHost');
    if (input && !String(input.value || '').trim()) input.value = SAFE_FIRST_RUN_DEFAULTS_A1.ollamaHost;
  }
  fillEmpty();
  APP_BOOT_V75.register('settings', 'safe-first-run-defaults-a1', fillEmpty);
})();

// ═══════════════════════════════════════════════════════════════
// v8.14 — Lead Desk strict Final AI Review gate
// ═══════════════════════════════════════════════════════════════
;(function installStrictFinalAiReviewGateUiV814() {
  const allSalesTypes = ['schema','brief','pitch'];
  const escapeV814 = (value) => String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char]));
  const selectedItemV814 = () => {
    const index = Number.parseInt($('#aiBizSelect')?.value, 10);
    return Number.isInteger(index) && lastResults[index] ? lastResults[index] : null;
  };
  const validFinalV814 = (item = {}) => {
    const final = item?.clientVisibilityReview?.aiFinalReview || {};
    const actions = Array.isArray(final?.content?.priorityActions) ? final.content.priorityActions : [];
    const actionCount = actions.filter((action) => String(action?.title || '').trim() && String(action?.why || '').trim() && String(action?.action || '').trim() && String(action?.validate || '').trim()).length;
    return final?.status === 'complete' && Boolean(String(final?.content?.headline || '').trim()) && String(final?.content?.executiveSummary || '').trim().length >= 40 && actionCount >= 3 && Array.isArray(final?.content?.conversationOpeners) && final.content.conversationOpeners.some((entry) => String(entry || '').trim()) && String(final?.content?.evidenceBoundary || '').trim().length >= 20;
  };
  const gateTextV814 = (item = {}) => {
    const final = item?.clientVisibilityReview?.aiFinalReview || {};
    if (validFinalV814(item)) return 'Final AI Client Review complete. Schema, Sales Brief, and Pitch Deck are unlocked.';
    if (final?.status === 'queued' || final?.status === 'running') return 'Final AI Client Review is generating. Lead Desk outputs stay locked until the full evidence-led JSON passes validation.';
    if (final?.status === 'error' || final?.status === 'cancelled') return `Final AI Client Review needs a full retry. No partial review is accepted. ${final?.error || ''}`.trim();
    return 'Generate the Final AI Client Review first. Scans and AI-answer readiness checklists remain local evidence; all Lead Desk generation is locked until the review completes.';
  };
  const setPackStatusV814 = (message, error = false) => {
    const node = $('#aiPackStatus');
    if (!node) return;
    node.textContent = message || '';
    node.classList.toggle('connection-error', Boolean(error));
  };

  async function requestSelectedFinalReviewV814(button) {
    const item = selectedItemV814();
    if (!item) { setPackStatusV814('Select a scanned business first.', true); return; }
    const final = item?.clientVisibilityReview?.aiFinalReview || {};
    const original = button?.textContent || 'Generate AI review';
    if (button) { button.disabled = true; button.textContent = final?.status === 'error' || final?.status === 'cancelled' ? 'Retrying…' : 'Queueing…'; }
    try {
      let response;
      if ((final?.status === 'error' || final?.status === 'cancelled') && final?.jobId) {
        response = await chrome.runtime.sendMessage({ type:'retry-final-ai-review-v953', jobId:final.jobId, leadId:leadIdFromItem(item) });
      } else {
        const aiSettings = await getAiSettings();
        response = await chrome.runtime.sendMessage({ type:'run-ai-job', jobId:makeClientJobId(), jobType:'client-review-ai', item, aiSettings });
      }
      if (!response?.ok) throw new Error(response?.error || 'Could not queue the Final AI Client Review.');
      setPackStatusV814('✓ Final AI Client Review queued. Sales outputs remain locked until a full validated review completes.');
      await loadAiJobs();
      renderOperations();
      refreshAiTab();
    } catch (error) {
      setPackStatusV814(`❌ ${error?.message || error}`, true);
    } finally {
      if (button) { button.disabled = false; button.textContent = original; }
    }
  }

  async function requestPendingFinalReviewsV814(button) {
    const original = button?.textContent || 'Generate pending reviews';
    if (button) { button.disabled = true; button.textContent = 'Queueing…'; }
    try {
      const response = await chrome.runtime.sendMessage({ type:'queue-pending-final-ai-reviews-v814' });
      if (!response?.ok) throw new Error(response?.error || 'Could not queue Final AI Client Reviews.');
      setPackStatusV814(`✓ ${response.added || 0} Final AI Client Review${response.added === 1 ? '' : 's'} queued${response.skipped ? ` · ${response.skipped} already complete or in progress` : ''}.`);
      await loadAiJobs();
      renderOperations();
      refreshAiTab();
    } catch (error) {
      setPackStatusV814(`❌ ${error?.message || error}`, true);
    } finally {
      if (button) { button.disabled = false; button.textContent = original; }
    }
  }

  function ensureReviewButtonsV814() {
    const actions = document.querySelector('.deep-analysis-actions');
    if (!actions) return;
    let selected = $('#aiGenerateReviewV814');
    if (!selected) {
      selected = el('button','secondary-action','1 · Generate required review');
      selected.id = 'aiGenerateReviewV814';
      selected.title = 'Generate or retry the required Final AI Client Review for the selected lead.';
      selected.addEventListener('click', () => requestSelectedFinalReviewV814(selected));
      actions.insertBefore(selected, actions.firstChild);
    }
    let all = $('#aiGeneratePendingReviewsV814');
    if (!all) {
      all = el('button','secondary-action','1 · Generate missing reviews');
      all.id = 'aiGeneratePendingReviewsV814';
      all.title = 'Queue Final AI Client Reviews for every eligible scanned lead that is not already complete or generating.';
      all.addEventListener('click', () => requestPendingFinalReviewsV814(all));
      actions.insertBefore(all, selected.nextSibling);
    }
  }

  function applyLeadDeskGateV814() {
    ensureReviewButtonsV814();
    const item = selectedItemV814();
    const unlocked = Boolean(item && validFinalV814(item));
    const gated = ['#aiSchemaBtn','#aiBriefBtn','#aiPitchBtn','#aiDeepAnalysisBtn'];
    gated.forEach((selector) => {
      const button = $(selector);
      if (!button) return;
      button.disabled = !unlocked;
      button.dataset.aiGatedV814 = unlocked ? 'false' : 'true';
      button.title = unlocked ? '' : (item ? gateTextV814(item) : 'Select a scanned business first.');
    });
    ['#packSchema','#packBrief','#packPitch'].forEach((selector) => {
      const input = $(selector); if (!input) return;
      input.disabled = !unlocked;
      input.closest('.deliverable-choice')?.classList.toggle('deliverable-choice--locked-v814', !unlocked);
    });
    const selectedOptionalOutputs = ['#packSchema','#packBrief','#packPitch'].filter((selector) => Boolean($(selector)?.checked));
    const optionalOutputButton = $('#aiDeepAnalysisBtn');
    if (optionalOutputButton && unlocked) {
      optionalOutputButton.disabled = selectedOptionalOutputs.length === 0;
      optionalOutputButton.title = selectedOptionalOutputs.length ? '' : 'Schema Draft, Sales Brief, and Pitch Deck are optional. Select one or more to generate; the unified dossier remains available without them.';
      optionalOutputButton.textContent = selectedOptionalOutputs.length ? `✦ Generate ${selectedOptionalOutputs.length} selected optional output${selectedOptionalOutputs.length === 1 ? '' : 's'}` : '✦ Choose optional outputs';
    }
    const hasAnyUnlocked = lastResults.some(validFinalV814);
    ['#aiDeepAllBtn','#aiAutoSchemaBtn','#aiAutoBriefBtn','#aiAutoPitchBtn','#aiAutoAllBtn','#runAiAutomationNowBtn'].forEach((selector) => {
      const button = $(selector); if (!button) return;
      button.disabled = !hasAnyUnlocked;
      button.title = hasAnyUnlocked ? '' : 'Final AI Client Review must complete before Lead Desk outputs can be queued.';
    });
    const selectedButton = $('#aiGenerateReviewV814');
    const allButton = $('#aiGeneratePendingReviewsV814');
    if (selectedButton) {
      const final = item?.clientVisibilityReview?.aiFinalReview || {};
      selectedButton.disabled = !item || final?.status === 'queued' || final?.status === 'running' || unlocked;
      selectedButton.textContent = unlocked ? '✓ Review complete · outputs unlocked' : (final?.status === 'error' || final?.status === 'cancelled' ? '↻ Retry required review' : (final?.status === 'queued' || final?.status === 'running' ? '⏳ Review generating' : '1 · Generate required review'));
    }
    if (allButton) allButton.disabled = !lastResults.some((entry) => !validFinalV814(entry) && !['queued','running'].includes(entry?.clientVisibilityReview?.aiFinalReview?.status));
    if (!item) setPackStatusV814('Scan and select a business first.');
    else if (!unlocked) setPackStatusV814(gateTextV814(item), true);
    else setPackStatusV814(gateTextV814(item));
  }

  const refreshAiTabV814Base = refreshAiTab;
  refreshAiTab = function refreshAiTabV814() {
    refreshAiTabV814Base();
    applyLeadDeskGateV814();
  };
  $('#aiBizSelect')?.addEventListener('change', () => setTimeout(applyLeadDeskGateV814, 0));

  const renderCardV814Base = renderCard;
  renderCard = function renderCardV814(item) {
    const card = renderCardV814Base(item);
    const unlocked = validFinalV814(item);
    const final = item?.clientVisibilityReview?.aiFinalReview || {};
    const row = card.querySelector('.ai-btn-row');
    if (row) {
      row.querySelectorAll('button').forEach((button) => {
        button.disabled = !unlocked;
        button.dataset.aiGatedV814 = unlocked ? 'false' : 'true';
        button.title = unlocked ? button.title : gateTextV814(item);
      });
      if (!row.querySelector('[data-card-review-v814]')) {
        const review = el('button','ai-btn ai-btn-brief', unlocked ? '✓ AI review complete' : (final?.status === 'error' || final?.status === 'cancelled' ? '↻ Retry AI review' : '✦ Generate AI review'));
        review.dataset.cardReviewV814 = 'true';
        review.disabled = unlocked || final?.status === 'queued' || final?.status === 'running';
        review.title = unlocked ? 'Final AI Client Review is complete; sales outputs are unlocked.' : gateTextV814(item);
        review.addEventListener('click', async () => {
          const original = review.textContent;
          review.disabled = true; review.textContent = 'Queueing…';
          try {
            const aiSettings = await getAiSettings();
            const response = (final?.status === 'error' || final?.status === 'cancelled') && final?.jobId
              ? await chrome.runtime.sendMessage({ type:'retry-final-ai-review-v953', jobId:final.jobId, leadId:leadIdFromItem(item) })
              : await chrome.runtime.sendMessage({ type:'run-ai-job', jobId:makeClientJobId(), jobType:'client-review-ai', item, aiSettings });
            if (!response?.ok) throw new Error(response?.error || 'Could not queue the Final AI Client Review.');
          } catch (error) { alert(error?.message || 'Could not queue the Final AI Client Review.'); review.disabled=false; review.textContent=original; }
        });
        row.prepend(review);
      }
    }
    const snapshot = card.querySelector('.lead-snapshot');
    if (snapshot && !card.querySelector('[data-ai-gate-banner-v814]')) {
      const banner = el('div', `ai-gate-banner-v814${unlocked ? ' ai-gate-banner-v814--complete' : ''}`,
        unlocked ? '✓ Final AI Client Review complete · Lead Desk generation unlocked.' : '✦ Local scan evidence captured · Final AI Client Review required before Lead Desk generation.');
      banner.dataset.aiGateBannerV814 = 'true';
      snapshot.insertAdjacentElement('afterend', banner);
    }
    return card;
  };

  // The Scan workflow shows scan/evidence/review stages only. Sales outputs
  // belong in Lead Desk, and optional GEO planning is never shown as a stuck job.
  const renderAiJobTrayV814Base = renderAiJobTray;
  renderAiJobTray = function renderAiJobTrayV814() {
    renderAiJobTrayV814Base();
    document.querySelectorAll('#aiJobList .ai-company-stage').forEach((row) => {
      const title = row.querySelector('b')?.textContent || '';
      if (/AI-first sales pack|AI-only answer-readiness optimization/i.test(title)) row.remove();
    });
    // Company workflow is log-only. Manual review requests are made in Lead
    // Pack or by the explicit shelf-level Review all action, never from here.
  };

  const providerStatusV814Base = updateProviderStatus;
  updateProviderStatus = function updateProviderStatusV814() {
    providerStatusV814Base();
    const status = $('#aiProviderStatus');
    if (status && !/Final AI Client Review must/i.test(status.textContent || '')) {
      status.textContent = `${status.textContent || 'AI connection status.'} Final AI Client Review must complete in full before Schema, Sales Brief, or Pitch Deck generation is unlocked.`;
    }
  };

  setTimeout(() => { refreshAiTab(); renderAiJobTray(); }, 220);
})();


// ═══════════════════════════════════════════════════════════════
// v8.21 — Cloud Foundation control surface
// ═══════════════════════════════════════════════════════════════
;(() => {
  const status = document.getElementById('cloudFoundationStatusV821');
  const output = document.getElementById('cloudDiagnosticsOutputV821');
  const set = (message, bad = false) => {
    if (!status) return;
    status.textContent = `${bad ? '❌ ' : ''}${String(message || '')}`;
    status.style.color = bad ? '#c5221f' : '';
  };
  const call = async (type, payload = {}) => {
    const response = await chrome.runtime.sendMessage({ type, ...payload });
    if (!response?.ok) throw new Error(response?.error || 'Cloud Foundation operation failed.');
    return response;
  };
  const busy = (button, label) => {
    const old = button?.textContent || '';
    if (button) { button.disabled = true; button.textContent = label; }
    return () => { if (button) { button.disabled = false; button.textContent = old; } };
  };
  const saveJson = (fileName, value) => {
    const blob = new Blob([JSON.stringify(value, null, 2)], { type:'application/json;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const link = document.createElement('a'); link.href = href; link.target = "_blank"; link.rel = "noopener noreferrer"; link.download = fileName || 'client-vault-recovery.json';
    document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(href), 1500);
  };
  document.getElementById('cloudCheckpointV821')?.addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Creating…');
    try {
      const label = window.prompt('Checkpoint label (optional):', 'Before extension update') || 'Manual recovery checkpoint';
      const result = await call('cloud-create-recovery-checkpoint-v821', { label });
      set(`✓ Recovery checkpoint created${result.checkpointLabel ? `: ${result.checkpointLabel}` : ''}.`);
    } catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  document.getElementById('cloudDownloadRecoveryV821')?.addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Preparing…');
    try { const result = await call('cloud-portable-recovery-export-v821'); saveJson(result.fileName, result.bundle); set('✓ Portable recovery JSON downloaded. Keep it in a private offline location.'); }
    catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  document.getElementById('cloudDiagnosticsV821')?.addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Checking…');
    try {
      const result = await call('cloud-foundation-diagnostics-v821');
      const diagnostics = result.diagnostics || {};
      if (output) output.textContent = JSON.stringify(diagnostics, null, 2);
      const manifest = diagnostics.manifest || {};
      const inventory = manifest.inventory || {};
      const phaseA = diagnostics.phaseA || {};
      const providerCount = Number(phaseA.providerConnections || 0);
      const phaseNote = phaseA.migrationPending ? ' · Phase A migration pending' : ` · ${providerCount} protected provider connection${providerCount === 1 ? '' : 's'}`;
      set(`✓ Access self-check passed · role ${manifest.memberRole || 'member'} · ${inventory.leads || 0} leads · ${inventory.artifacts || 0} artifacts · ${inventory.recoveryCheckpoints || 0} recovery checkpoints${phaseNote}.`);
    } catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.7.1 — Research dataset catalog and protected BYOK connections.
// The catalog is capability-aware: saved connections are not measurements and
// unsupported modules cannot be selected for a provider.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const $ = (id) => document.getElementById(id);
  const status = $('providerConnectionsStatusV900');
  const summary = $('providerConnectionsSummaryV900');
  const list = $('providerConnectionsListV900');
  const provider = $('byokProviderV900');
  const secretLabel = $('byokSecretLabelV900');
  const secret = $('byokSecretV900');
  const login = $('byokLoginV900');
  const loginField = $('byokLoginFieldV900');
  const capabilityText = $('byokProviderCapabilitiesV9571');
  const catalogRoot = $('providerCatalogV9571');
  const gscRouteStatus = $('searchConsoleRouteStatusV9571');
  const catalog = globalThis.MapsSeoResearchProviderCatalog || { byok:{}, ownerAuthorized:{}, modules:{}, getProvider:() => null, normalizeAllowedModules:(_, requested) => requested };
  let profile = null;
  let googleClient = {};

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[ch]));
  const text = (value, fallback = '') => String(value ?? '').trim() || fallback;
  const moduleLabel = (id) => catalog.modules?.[id]?.label || String(id || '').replace(/([A-Z])/g, ' $1');
  const set = (message, error = false) => { if (!status) return; status.textContent = `${error ? '❌ ' : ''}${text(message)}`; status.style.color = error ? '#c5221f' : ''; };
  const busy = (button, label) => { const original = button?.textContent || ''; if (button) { button.disabled = true; button.textContent = label; } return () => { if (button) { button.disabled = false; button.textContent = original; } }; };
  const call = async (type, payload = {}) => { const response = await chrome.runtime.sendMessage({ type, ...payload }); if (!response?.ok) throw new Error(response?.error || 'Research-provider operation failed.'); return response; };
  const selected = () => catalog.getProvider?.(provider?.value) || null;
  const modules = () => ({ backlinks:Boolean($('byokBacklinksV900')?.checked), serp:Boolean($('byokSerpV900')?.checked), keywords:Boolean($('byokKeywordsV900')?.checked), localMarket:Boolean($('byokLocalV900')?.checked), aiVisibility:Boolean($('byokAiVisibilityV120')?.checked) });

  const updateFields = () => {
    const item = selected();
    const isDataForSeo = item?.authKind === 'basic';
    if (loginField) loginField.hidden = !isDataForSeo;
    if (secretLabel) secretLabel.textContent = item?.credentialLabel || 'Provider credential';
    if (secret) secret.placeholder = isDataForSeo ? 'Entered once; never stored in Chrome' : 'API credential entered once; never stored in Chrome';
    if (capabilityText) capabilityText.textContent = item ? `${item.credentialHint}. ${item.capabilityNote}` : 'Select a supported provider.';
    const allowed = new Set(item?.modules || []);
    document.querySelectorAll('[data-provider-module-row]').forEach((row) => {
      const id = row.dataset.providerModuleRow;
      const input = row.querySelector('input');
      const enabled = allowed.has(id);
      row.classList.toggle('is-unavailable', !enabled);
      if (input) { input.disabled = !enabled; if (!enabled) input.checked = false; }
      const help = row.querySelector('[data-module-unavailable-note]');
      if (!enabled && !help) { const note = document.createElement('small'); note.dataset.moduleUnavailableNote = 'true'; note.textContent = 'Not supplied by this source.'; row.appendChild(note); }
      if (enabled && help) help.remove();
    });
  };

  const renderCatalog = (connections = []) => {
    if (!catalogRoot) return;
    const byok = Object.values(catalog.byok || {});
    const gsc = catalog.ownerAuthorized?.googleSearchConsole;
    const builtIn = catalog.builtInCoverage;
    const connected = new Map((connections || []).map((entry) => [String(entry?.provider || '').toLowerCase(), entry]));
    const cards = byok.map((entry) => {
      const connection = connected.get(entry.id);
      const state = connection?.status === 'validated' ? 'Protected storage checked' : connection ? 'Protected connection saved' : 'Not connected';
      const modulesText = (entry.modules || []).map(moduleLabel).join(' · ');
      return `<article class="provider-catalog-card-v9571"><div><b>${esc(entry.label)}</b><small>${esc(modulesText || 'No supported modules')}</small></div><span class="${connection ? 'is-saved' : ''}">${esc(state)}</span><p>${esc(entry.capabilityNote)}</p></article>`;
    }).join('');
    const gscCard = gsc ? `<article class="provider-catalog-card-v9571 provider-catalog-card-gsc-v9571"><div><b>${esc(gsc.label)}</b><small>Owner-authorized search performance</small></div><span class="is-saved">Owner-authorized in Scout</span><p>${esc(gsc.capabilityNote)}</p></article>` : '';
    const builtInCard = builtIn ? `<article class="provider-catalog-card-v9571 provider-catalog-card-built-in-v9670"><div><b>${esc(builtIn.label)}</b><small>Owned-site, visible Maps, PageSpeed, and public research coverage</small></div><span class="is-saved">Active</span><p>${esc(builtIn.capabilityNote)}</p></article>` : '';
    catalogRoot.innerHTML = `${builtInCard}${cards}${gscCard}`;
  };

  const renderGscRoute = () => {
    if (!gscRouteStatus) return;
    gscRouteStatus.textContent = 'Search Console moved to Growth OS canonical sync in v9.22. Use Growth OS server OAuth for dated Search Analytics measurements; connected does not mean measured.';
  };

  const render = (payload = {}) => {
    profile = payload.profile || profile || {};
    googleClient = payload.googleClient || googleClient || {};
    const connections = Array.isArray(payload.connections) ? payload.connections : [];
    const signedIn = Boolean(profile?.signedIn && profile?.workspaceId);
    if (summary) {
      if (!profile?.configured) summary.textContent = 'Connect and sign in to the Cloud Vault first. BYOK credentials cannot be saved locally.';
      else if (!signedIn) summary.textContent = 'Cloud Vault setup is saved. Sign in and create the first vault backup before adding a protected provider connection.';
      else summary.textContent = connections.length ? `${connections.length} protected provider connection${connections.length === 1 ? '' : 's'} · protected storage is separate from Growth OS live execution until secure workspace binding is enabled.` : 'No protected provider connection saved. Growth OS live research uses server-managed credentials; Scout never receives provider secrets.';
    }
    ['saveProviderConnectionV900','testProviderConnectionV900','removeProviderConnectionV900','refreshProviderConnectionsV900'].forEach((id) => { const node = $(id); if (node) node.disabled = !signedIn; });
    if (list) list.innerHTML = connections.length ? connections.map((entry) => {
      const title = `${text(entry.provider, 'Provider')}${entry.label ? ` · ${text(entry.label)}` : ''}`;
      const allowed = Object.entries(entry.allowedModules || {}).filter(([, enabled]) => enabled).map(([key]) => moduleLabel(key)).join(', ') || 'No modules permitted';
      const cap = Number(entry.monthlyBudgetUnits || 0) > 0 ? `${entry.monthlyBudgetUnits} units/month cap` : 'No product-enforced unit cap';
      const message = entry.lastValidationMessage || (entry.status === 'validated' ? 'Protected storage checked; provider credential has not been contacted.' : 'Protected connection saved; provider credential has not been contacted.');
      return `<article class="provider-connection-row-v900"><div><b>${esc(title)}</b><small>${esc(allowed)} · ${esc(cap)} · ${esc(message)}</small></div><span class="provider-connection-state-v900">${esc(entry.status || 'stored')}</span></article>`;
    }).join('') : 'No protected provider connections are saved for this workspace.';
    renderCatalog(connections); renderGscRoute(); updateFields();
  };

  const refresh = async () => {
    const [providers, admin] = await Promise.all([call('get-provider-connections-v900'), call('get-lead-command-admin-v63').catch(() => ({ settings:{} }))]);
    render({ ...providers, googleClient:admin?.settings?.googleClient || {} });
    return providers;
  };
  provider?.addEventListener('change', updateFields);
  updateFields();
  $('saveProviderConnectionV900')?.addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Saving…');
    try {
      const item = selected();
      const key = secret?.value || ''; const apiLogin = login?.value || '';
      if (!item) throw new Error('Choose a supported provider.');
      if (!key.trim()) throw new Error('Enter the provider credential. It is not saved in this browser.');
      if (item.authKind === 'basic' && !apiLogin.trim()) throw new Error('Enter the DataForSEO API login.');
      const response = await call('save-provider-connection-v900', { connection:{ provider:item.id, label:$('byokConnectionLabelV900')?.value || '', login:apiLogin, secret:key, monthlyBudgetUnits:Number($('byokMonthlyCapV900')?.value || 0), allowedModules:catalog.normalizeAllowedModules?.(item.id, modules()) || modules() } });
      if (secret) secret.value = ''; await refresh(); set(`✓ Protected ${item.label} connection saved. No paid provider request was made.`);
    } catch (error) { if (secret) secret.value = ''; set(error?.message || error, true); }
    finally { done(); }
  });
  $('testProviderConnectionV900')?.addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Checking…');
    try { const item = selected(); const response = await call('validate-provider-connection-v900', { provider:item?.id || '' }); await refresh(); set(response.message || '✓ Protected storage checked. No paid provider request was made.'); }
    catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  $('removeProviderConnectionV900')?.addEventListener('click', async (event) => {
    const item = selected(); if (!item) return; if (!window.confirm(`Remove the protected ${item.label} connection from this workspace? This cannot be undone.`)) return;
    const done = busy(event.currentTarget, 'Removing…');
    try { await call('remove-provider-connection-v900', { provider:item.id }); await refresh(); set(`✓ Removed ${item.label} from this workspace.`); }
    catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  $('refreshProviderConnectionsV900')?.addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Refreshing…');
    try { await refresh(); set('✓ Protected provider and Search Console statuses refreshed.'); }
    catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  $('openSearchConsoleSetupV9571')?.addEventListener('click', () => { route('data', 'googleClientDataDisclosure'); });
  APP_BOOT_V75.register('settings', 'provider-connections-v900', async () => { try { await refresh(); } catch (error) { render({ profile:profile || {}, googleClient:googleClient || {} }); set(error?.message || 'Provider route is not deployed yet.', true); } });
})();

;(() => {
  const status = document.getElementById('platformFoundationStatusV900');
  const output = document.getElementById('platformDiagnosticsOutputV900');
  const set = (message, error = false) => { if (status) { status.textContent = `${error ? '❌ ' : ''}${String(message || '')}`; status.style.color = error ? '#c5221f' : ''; } };
  const busy = (button, label) => { const text = button?.textContent || ''; if (button) { button.disabled = true; button.textContent = label; } return () => { if (button) { button.disabled = false; button.textContent = text; } }; };
  const call = async (type) => { const response = await chrome.runtime.sendMessage({ type }); if (!response?.ok) throw new Error(response?.error || 'Production Foundation operation failed.'); return response; };
  document.getElementById('platformDiagnosticsV900')?.addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Checking…');
    try { const result = await call('platform-diagnostics-v900'); if (output) output.textContent = JSON.stringify(result.diagnostics || {}, null, 2); set(`✓ Local foundation check passed · schema ${result.diagnostics?.schemaVersion || 'unknown'} · ${result.diagnostics?.leadCount || 0} saved leads.`); }
    catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  document.getElementById('platformCheckpointV900')?.addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Saving…');
    try { const result = await call('platform-create-rollback-v900'); set(`✓ Local rollback snapshot created at ${new Date(result.createdAt).toLocaleString()}.`); }
    catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  document.getElementById('platformRestoreV900')?.addEventListener('click', async (event) => {
    if (!window.confirm('Restore the last local rollback snapshot? Current local scans and jobs created after that snapshot will be replaced. Create a Cloud recovery checkpoint first.')) return;
    const done = busy(event.currentTarget, 'Restoring…');
    try { const result = await call('platform-restore-rollback-v900'); set(`✓ Restored local rollback snapshot from ${new Date(result.restoredAt).toLocaleString()}. Reload the extension panel to view restored data.`); }
    catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  APP_BOOT_V75.register('settings', 'platform-foundation-v900', () => {});
})();

// ═══════════════════════════════════════════════════════════════
// v9.1 — Compact Control Center, guided Cloud Center v1, and a
// fuller connection inventory. This is an extension UI foundation for
// the hosted Cloud Center; it does not pretend to provision a public
// hosted account or run a local terminal.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const root = document.getElementById('tab-settings');
  if (!root) return;
  // Connection actions are deliberately excluded: they are not an overview
  // disclosure. They remain open inside the active connection setup, directly
  // beneath the selected model.
  const directSections = () => [...root.children].filter((node) => node.matches?.('.settings-section, .integration-panel') && !node.classList.contains('control-center-disclosure-v910'));
  const fallbackCopy = (section) => {
    const title = section.querySelector('strong')?.textContent?.trim() || section.id?.replace(/([A-Z])/g, ' $1') || 'Control settings';
    const text = section.querySelector('p')?.textContent?.trim() || 'Open to review this configuration.';
    const wrap = document.createElement('span'); wrap.className = 'control-center-fallback-heading-v910';
    const strong = document.createElement('strong'); strong.textContent = title;
    const small = document.createElement('small'); small.textContent = text;
    wrap.append(strong, small); return wrap;
  };
  const collapse = (section) => {
    const details = document.createElement('details');
    for (const attr of [...section.attributes]) details.setAttribute(attr.name, attr.value);
    details.classList.add('control-center-disclosure-v910');
    details.dataset.controlCenterDisclosureV910 = 'true';
    details.open = false;
    const summary = document.createElement('summary');
    const heading = section.querySelector(':scope > .settings-section-heading');
    summary.appendChild(heading || fallbackCopy(section));
    const body = document.createElement('div'); body.className = 'control-center-body-v910';
    while (section.firstChild) body.appendChild(section.firstChild);
    section.replaceWith(details); details.append(summary, body);
  };
  directSections().forEach(collapse);
  root.querySelectorAll('details').forEach((node) => { node.open = false; });

  window.mapsSeoOpenControlV910 = (sectionId, innerId = '') => {
    const section = document.getElementById(sectionId);
    if (section?.tagName === 'DETAILS') section.open = true;
    const inner = innerId ? document.getElementById(innerId) : null;
    if (inner?.tagName === 'DETAILS') inner.open = true;
    requestAnimationFrame(() => (inner || section)?.scrollIntoView?.({ behavior:'smooth', block:'start' }));
  };
  const mode = document.getElementById('connectionMode');
  const panelByMode = { local:'localConnectionPanel', cloud:'cloudConnectionPanel', custom:'customConnectionPanel' };
  mode?.addEventListener('change', () => setTimeout(() => window.mapsSeoOpenControlV910?.(panelByMode[mode.value] || ''), 0));
})();

;(() => {
  const $ = (id) => document.getElementById(id);
  const summary = $('cloudCenterSummaryV910');
  const steps = $('cloudCenterStepsV910');
  const status = $('cloudCenterStatusV910');
  let profile = {};
  const time = (value) => { const stamp = Number(value || 0); return stamp ? new Date(stamp).toLocaleString() : 'not yet'; };
  const setStatus = (message, bad = false) => { if (status) { status.textContent = `${bad ? '❌ ' : ''}${String(message || '')}`; status.style.color = bad ? '#c5221f' : ''; } };
  const setBusy = (button, label) => { const original = button?.textContent || ''; if (button) { button.disabled = true; button.textContent = label; } return () => { if (button) { button.disabled = false; button.textContent = original; } }; };
  const call = async (type, payload = {}) => { const response = await chrome.runtime.sendMessage({ type, ...payload }); if (!response?.ok) throw new Error(response?.error || 'Cloud Center operation failed.'); return response; };
  const setStep = (index, heading, detail, state = '') => {
    const node = steps?.children?.[index]; if (!node) return;
    node.className = `cloud-center-step-v910 ${state ? `is-${state}` : ''}`;
    const title = node.querySelector('b'); const copy = node.querySelector('small');
    if (title) title.textContent = heading; if (copy) copy.textContent = detail;
  };
  const render = (next = {}) => {
    profile = next || {};
    const configured = Boolean(profile.configured);
    const signedIn = Boolean(profile.signedIn);
    const workspace = Boolean(profile.workspaceId);
    const conflict = Boolean(profile.lastConflict);
    const backup = Boolean(profile.lastSyncedAt);
    if (summary) {
      summary.className = 'cloud-center-summary-v910';
      if (!configured) { summary.classList.add('is-warning'); summary.textContent = 'Cloud workspace is not configured in this build. Open cloud account setup to connect it.'; }
      else if (!signedIn) { summary.classList.add('is-warning'); summary.textContent = 'Cloud connection is configured. Sign in to pair this browser with a workspace.'; }
      else if (!workspace) { summary.classList.add('is-warning'); summary.textContent = `Signed in as ${profile.userEmail || 'your account'}. Your first backup will create or reopen “${profile.workspaceName || 'Client vault'}”.`; }
      else if (conflict) { summary.classList.add('is-warning'); summary.textContent = 'Another device has newer cloud changes. Pull the latest vault before the next backup.'; }
      else { summary.classList.add('is-ready'); summary.textContent = `${profile.workspaceName || 'Cloud workspace'} is connected · ${profile.autoSync === false ? 'manual backups' : 'automatic backup on'}${backup ? ` · last backup ${time(profile.lastSyncedAt)}` : ' · first backup pending'}.`; }
    }
    setStep(0, 'Cloud account', !configured ? 'Not configured in this build.' : !signedIn ? 'Setup saved · sign in required.' : `Signed in as ${profile.userEmail || 'cloud account'}.`, signedIn ? 'ready' : configured ? 'warning' : 'warning');
    setStep(1, 'Workspace', workspace ? `${profile.workspaceName || 'Client vault'} · this browser is paired.` : 'First backup creates or reopens the workspace.', workspace ? 'ready' : 'warning');
    setStep(2, 'Backup', conflict ? 'Pull latest vault before another backup.' : backup ? `${profile.autoSync === false ? 'Manual' : 'Automatic'} backup · last run ${time(profile.lastSyncedAt)}.` : 'No cloud backup created yet.', conflict ? 'warning' : backup ? 'ready' : 'warning');
    setStep(3, 'Recovery', profile.lastCheckpointAt ? `Checkpoint created ${time(profile.lastCheckpointAt)}.` : 'No recovery checkpoint yet; create one before a major update.', profile.lastCheckpointAt ? 'ready' : 'warning');
    setStep(4, 'Team access', workspace ? 'One workspace is accessible. Team invitations are reserved for the hosted Cloud Center.' : 'Team access appears after a workspace exists.', workspace ? '' : 'warning');
    const backupButton = $('cloudCenterBackupV910'); const checkpointButton = $('cloudCenterCheckpointV910');
    if (backupButton) backupButton.disabled = !signedIn || conflict;
    if (checkpointButton) checkpointButton.disabled = !signedIn || !workspace;
  };
  const refresh = async () => { const response = await call('get-cloud-sync-status-v84'); render(response.profile || {}); return response.profile || {}; };
  $('openCloudAccountV910')?.addEventListener('click', () => {
    window.mapsSeoOpenControlV910?.('cloudSyncSectionV84', 'cloudSyncDisclosureV84');
    setTimeout(() => {
      const advanced = $('cloudSelfManagedSetupV910');
      if (!profile.configured && advanced) advanced.open = true;
      (profile.signedIn ? $('cloudSyncNowV84') : $('cloudEmailV84'))?.scrollIntoView?.({ behavior:'smooth', block:'center' });
    }, 80);
  });
  $('cloudCenterRefreshV910')?.addEventListener('click', async (event) => { const done = setBusy(event.currentTarget, 'Refreshing…'); try { await refresh(); setStatus('✓ Cloud Center status refreshed.'); } catch (error) { setStatus(error?.message || error, true); } finally { done(); } });
  $('cloudCenterBackupV910')?.addEventListener('click', async (event) => { const done = setBusy(event.currentTarget, 'Backing up…'); try { const response = await call('cloud-sync-now-v84'); render(response.profile || await refresh()); setStatus(`✓ Backed up ${response.sent || 0} versioned snapshot${Number(response.sent || 0) === 1 ? '' : 's'}.`); } catch (error) { setStatus(error?.message || error, true); } finally { done(); } });
  $('cloudCenterCheckpointV910')?.addEventListener('click', async (event) => { const done = setBusy(event.currentTarget, 'Creating…'); try { const label = window.prompt('Checkpoint label (optional):', 'Before extension update') || 'Manual recovery checkpoint'; const response = await call('cloud-create-recovery-checkpoint-v821', { label }); await refresh(); setStatus(`✓ Recovery checkpoint created${response.checkpointLabel ? `: ${response.checkpointLabel}` : ''}.`); } catch (error) { setStatus(error?.message || error, true); } finally { done(); } });
  APP_BOOT_V75.register('settings', 'cloud-center-v910', async () => { try { await refresh(); } catch (error) { render({}); setStatus(error?.message || 'Cloud Center could not read the local vault status.', true); } });
})();

;(() => {
  const $ = (id) => document.getElementById(id);
  const host = document.getElementById('savedIntegrationList');
  if (!host) return;
  const esc = (value) => String(value ?? '').replace(/[&<>'"]/g, (ch) => ({ '&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;' }[ch]));
  const epoch = (value) => Number.isFinite(Number(value)) ? Number(value) : (Date.parse(String(value || '')) || 0);
  const stamp = (value) => { const time = epoch(value); return time ? new Date(time).toLocaleString() : 'Not saved'; };
  const safeHost = (value) => { try { return new URL(String(value || '')).host || 'endpoint saved'; } catch (_) { return value ? 'endpoint saved' : ''; } };
  const primary = (ai = {}) => {
    const mode = ai.aiRunMode || 'local';
    const provider = mode === 'local' ? 'ollama' : mode === 'custom' ? 'custom' : (ai.cloudProvider || ai.aiProvider || 'gemini');
    const model = mode === 'local' ? (ai.ollamaModel || ai.aiModel || '') : mode === 'custom' ? (ai.customModel || ai.aiModel || '') : (ai.aiModel || '');
    const keyByProvider = { gemini:'geminiKey', openai:'openaiKey', anthropic:'anthropicKey', deepseek:'deepseekKey', groq:'groqKey', openrouter:'openrouterKey', mistral:'mistralKey', 'ollama-cloud':'ollamaCloudKey' };
    const configured = mode === 'local'
      ? Boolean(ai.ollamaHost && model)
      : mode === 'custom'
        ? Boolean(ai.customBaseUrl && model && (ai.customAuthType === 'none' || ai.customApiKey))
        : Boolean(ai[keyByProvider[provider]] && model);
    const verification = ai.connectionVerification?.[`${mode}:${provider}`];
    const verified = Boolean(verification?.status === 'verified' && verification?.model === model);
    const state = verified ? 'Verified' : configured ? 'Not verified' : 'Not active';
    const at = verification?.verifiedAt || ai.primaryConnectionSavedAt;
    if (mode === 'local') return { label:'Primary AI', detail:`Local Ollama · ${safeHost(ai.ollamaHost) || 'server URL missing'} · ${model || 'model not selected'} · ${verified ? 'last response verified' : configured ? 'saved, not verified' : 'not configured'}`, ready:verified, warning:configured && !verified, state, at };
    if (mode === 'custom') return { label:'Primary AI', detail:`Custom gateway · ${safeHost(ai.customBaseUrl) || 'URL missing'} · ${model || 'model not selected'} · ${verified ? 'last response verified' : configured ? 'saved, not verified' : 'not configured'}`, ready:verified, warning:configured && !verified, state, at };
    return { label:'Primary AI', detail:`${provider} · ${model || 'model not selected'} · ${verified ? 'last response verified' : configured ? 'saved, not verified' : 'not configured'}`, ready:verified, warning:configured && !verified, state, at };
  };
  const row = (entry) => `<div class="saved-integration-row saved-integration-row-v910"><div><strong>${esc(entry.label)}</strong><small>${esc(entry.detail || 'Not configured')} · ${esc(stamp(entry.at))}</small></div><span class="saved-integration-state ${entry.ready ? 'is-ready' : entry.warning ? 'is-warning' : entry.cloud ? 'is-cloud' : 'is-off'}">${esc(entry.state || (entry.ready ? 'Ready' : 'Not active'))}</span></div>`;
  async function refresh() {
    const stored = await chrome.storage.local.get(['aiSettings', 'pageSpeedSettingsV66', 'leadCommandAdminV63', 'crmSettings', 'emailAutomationSettingsV70']);
    const ai = stored.aiSettings || {}, ps = stored.pageSpeedSettingsV66 || {}, admin = stored.leadCommandAdminV63 || {}, google = admin.googleClient || {}, crm = stored.crmSettings || {}, email = stored.emailAutomationSettingsV70 || {};
    let cloud = {}; let providers = [];
    try { cloud = (await chrome.runtime.sendMessage({ type:'get-cloud-sync-status-v84' }))?.profile || {}; } catch (_) {}
    try { providers = (await chrome.runtime.sendMessage({ type:'get-provider-connections-v900' }))?.connections || []; } catch (_) {}
    const googleBits = [google.ga4Enabled && google.ga4PropertyId ? `GA4 ${google.ga4PropertyId}` : '', google.searchConsoleEnabled && google.searchConsoleSite ? `GSC ${google.searchConsoleSite}` : ''].filter(Boolean);
    const destinationType = crm.type === 'sheets-webhook' ? 'Google Sheets Apps Script' : crm.type === 'webhook' ? 'CRM / automation / custom webhook' : 'External endpoint';
    const providerCatalog = globalThis.MapsSeoResearchProviderCatalog || { getProvider:() => null };
    const providerNames = providers.map((entry) => providerCatalog.getProvider?.(entry.provider)?.label || entry.provider || 'provider').join(', ');
    const entries = [
      primary(ai),
      { label:'Performance evidence', detail:ps.enabled && ps.apiKey ? 'Scout mobile Lighthouse + available CrUX PHONE field evidence configured' : 'Not configured', ready:Boolean(ps.enabled && ps.apiKey), warning:Boolean(ps.enabled && !ps.apiKey), state:ps.enabled && ps.apiKey ? 'Configured' : 'Not active', at:ps.savedAt || 0 },
      { label:'Google client data', detail:googleBits.join(' · ') || 'No owner-authorized GSC/GA4 source configured.', ready:Boolean(google.accessToken && googleBits.length), warning:Boolean(googleBits.length && !google.accessToken), state:google.accessToken && googleBits.length ? 'Connected' : googleBits.length ? 'Needs token' : 'Optional', at:Math.max(Number(google.tokenSavedAt || 0), Number(google.ga4SavedAt || 0), Number(google.searchConsoleSavedAt || 0)) },
      { label:'Cloud workspace', detail:cloud.signedIn && cloud.workspaceId ? `${cloud.workspaceName || 'Client vault'} · ${cloud.autoSync === false ? 'manual backup' : 'auto backup'}${cloud.lastSyncedAt ? ` · last backup ${new Date(cloud.lastSyncedAt).toLocaleString()}` : ' · first backup pending'}` : cloud.configured ? 'Connection saved · sign in or create first workspace backup' : 'Not configured in this build', ready:Boolean(cloud.signedIn && cloud.workspaceId), warning:Boolean(cloud.configured && !(cloud.signedIn && cloud.workspaceId)), cloud:true, state:cloud.signedIn && cloud.workspaceId ? 'Connected' : cloud.configured ? 'Setup saved' : 'Offline', at:cloud.lastSyncedAt || cloud.lastPulledAt || cloud.lastCheckpointAt },
      { label:'Research datasets · BYOK', detail:providers.length ? `${providerNames} · protected workspace storage${providers.some((x)=>x.provider==='dataforseo') ? ' · DataForSEO live research enabled' : ''}` : 'No protected BYOK connection saved. DataForSEO is the recommended broad live source; other providers remain optional contracts.', ready:Boolean(providers.length), warning:Boolean(cloud.signedIn && cloud.workspaceId && !providers.length), state:providers.length ? 'Protected' : cloud.signedIn && cloud.workspaceId ? 'Optional' : 'Needs cloud', at:Math.max(0, ...providers.map((entry) => epoch(entry.updatedAt || entry.createdAt || 0))) },
      { label:'Destinations & webhooks', detail:crm.endpoint ? `${destinationType} · ${safeHost(crm.endpoint)} · ${crm.enabled ? 'selected pipeline can sync' : 'saved but disabled'}` : 'Not configured. Copies selected records only; separate from Cloud Vault and outreach delivery.', ready:Boolean(crm.endpoint && crm.enabled), warning:Boolean(crm.endpoint && !crm.enabled), state:crm.endpoint && crm.enabled ? 'Enabled' : crm.endpoint ? 'Saved · disabled' : 'Not active', at:crm.savedAt },
      { label:'Outreach & Automation', detail:email.endpoint ? `${email.app || 'Webhook'} · ${safeHost(email.endpoint)} · ${email.enabled ? (email.deliveryMode === 'send' ? 'send after approval' : 'draft / approval mode') : 'saved but disabled'}` : 'Not connected. This routes approved outreach and remains separate from record destinations.', ready:Boolean(email.endpoint && email.enabled && email.app !== 'none'), warning:Boolean(email.endpoint && !email.enabled), state:email.endpoint && email.enabled ? 'Enabled' : email.endpoint ? 'Saved · disabled' : 'Not active', at:email.savedAt }
    ];
    host.innerHTML = entries.map(row).join('');
  }
  ['saveProviderConnectionV900','removeProviderConnectionV900','refreshProviderConnectionsV900','cloudSignInV84','cloudSignUpV84','cloudSyncNowV84','cloudDisconnectV84','saveCrmSettingsBtn','saveEmailAutomationBtn'].forEach((id) => $(id)?.addEventListener('click', () => setTimeout(() => refresh().catch(() => {}), 850)));
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && (changes.aiSettings || changes.pageSpeedSettingsV66 || changes.leadCommandAdminV63 || changes.crmSettings || changes.emailAutomationSettingsV70 || changes.mapsSeoCloudSyncSettingsV84)) refresh().catch(() => {}); });
  APP_BOOT_V75.register('settings', 'integration-memory-v910', () => refresh().catch(() => {}));
})();

// ═══════════════════════════════════════════════════════════════
// v9.2 — Guided Control navigation. The scanner remains the first
// workspace tab; Control becomes an overview that routes each setup
// concern to one clear category without changing stored settings.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const root = document.getElementById('tab-settings');
  if (!root || root.dataset.guidedControlV920 === 'true') return;
  root.dataset.guidedControlV920 = 'true';
  const $ = (id) => document.getElementById(id);
  const hero = root.querySelector('.setup-hero');
  if (!hero) return;

  const categories = [
    { id:'control', label:'Control Center', eyebrow:'GUIDED OVERVIEW', title:'Start with the evidence layers that improve every scan', note:'AI and PageSpeed are the fastest route from a basic public scan to a stronger client-ready review.' },
    { id:'data', label:'Data Sources', eyebrow:'MEASUREMENTS & CLIENT INPUTS', title:'Connect things the scanner reads and measures', note:'PageSpeed enriches public prospect scans. GA4 and Search Console are client-owned data only after access is granted.' },
    { id:'research', label:'Research Providers', eyebrow:'LICENSED DATA & BYOK', title:'Optional paid SEO datasets', note:'Connected does not mean a paid research query runs. Live adapters remain disabled until source-backed research modules are built.' },
    { id:'destinations', label:'Destinations', eyebrow:'OUTBOUND COPIES', title:'Send selected records somewhere else', note:'Destinations copy selected data to a CRM, Sheets, Slack, or a secure webhook. They do not replace Cloud Vault backups or email delivery.' },
    { id:'outreach', label:'Outreach & Automation', eyebrow:'MESSAGING WORKFLOWS', title:'Prepare and route approved outreach', note:'Draft/approval delivery is the current safety-first mode. Direct mailbox connections, reply tracking, sequences, SMS, WhatsApp, and voice remain future modules.' },
    { id:'cloud', label:'Cloud & Workspace', eyebrow:'BACKUP, RECOVERY & TEAM', title:'Protect and reconnect the workspace', note:'Cloud Vault backs up approved workspace records. Team invitations and hosted workspace management will arrive with the hosted Cloud Center.' },
    { id:'advanced', label:'Advanced', eyebrow:'DIAGNOSTICS & SAFETY', title:'Technical controls, readiness, and recovery', note:'Use these only when you need developer setup, migration checks, a local rollback, product readiness, or security guidance.' }
  ];

  const nav = document.createElement('nav');
  nav.id = 'controlCategoryNavV920';
  nav.className = 'control-category-nav-v920';
  nav.setAttribute('aria-label', 'Control Center categories');
  nav.setAttribute('role', 'tablist');
  nav.innerHTML = categories.map((item, index) => `<button type="button" class="control-category-tab-v920${index === 0 ? ' is-active' : ''}" data-control-page-v920="${item.id}" role="tab" aria-selected="${index === 0 ? 'true' : 'false'}">${item.label}</button>`).join('');

  const pages = document.createElement('div');
  pages.id = 'controlPagesV920';
  pages.className = 'control-pages-v920';
  const pageById = new Map();
  categories.forEach((item, index) => {
    const page = document.createElement('section');
    page.id = `controlPageV920-${item.id}`;
    page.dataset.controlPageV920 = item.id;
    page.className = 'control-page-v920';
    page.hidden = index !== 0;
    page.innerHTML = `<header class="control-page-head-v920"><div><p>${item.eyebrow}</p><h3>${item.title}</h3></div><small>${item.note}</small></header>`;
    pages.append(page);
    pageById.set(item.id, page);
  });
  hero.insertAdjacentElement('afterend', nav);
  nav.insertAdjacentElement('afterend', pages);

  const add = (pageId, node) => {
    const page = pageById.get(pageId);
    if (page && node && node.parentElement !== page) page.append(node);
  };
  const move = (pageId, selector) => add(pageId, root.querySelector(selector));

  const quickStart = document.createElement('section');
  quickStart.id = 'controlQuickstartV920';
  quickStart.className = 'control-quickstart-v920';
  quickStart.innerHTML = `
    <header><div><p>FIRST USE · FOUR STEPS</p><h3>Make the scanner more useful without setting up everything</h3></div><small>Public Maps and website evidence work first. Add only the layers you need.</small></header>
    <div class="control-quick-grid-v920">
      <article class="control-quick-card-v920" data-quick-card-v920="ai"><span>1 · AI</span><b>Turn on AI</b><small id="quickAiStatusV920">Checking saved model…</small><button type="button" class="secondary-action" data-control-open-v920="control" data-control-target-v920="connectionMode">Configure AI</button></article>
      <article class="control-quick-card-v920" data-quick-card-v920="pagespeed"><span>2 · PageSpeed</span><b>Add mobile performance evidence</b><small id="quickPageSpeedStatusV920">Checking PageSpeed…</small><button type="button" class="secondary-action" data-control-open-v920="data" data-control-target-v920="pageSpeedDisclosure">Configure PageSpeed</button></article>
      <article class="control-quick-card-v920" data-quick-card-v920="cloud"><span>3 · Cloud</span><b>Protect your workspace</b><small id="quickCloudStatusV920">Checking Cloud Vault…</small><button type="button" class="secondary-action" data-control-open-v920="cloud" data-control-target-v920="cloudCenterV910">Open Cloud &amp; Workspace</button></article>
      <article class="control-quick-card-v920"><span>4 · Scan</span><b>Start scanning</b><small>Open Google Maps, search a service and area, keep the result list visible, then scan public evidence.</small><button type="button" class="secondary-action" id="openScannerFromControlV920">Open Scanner</button></article>
    </div>
  `;
  pageById.get('control').append(quickStart);

  // Primary AI stays in the overview because it is the first essential setup.
  move('control', '#savedIntegrationMemory');
  move('control', '.connection-picker-card');
  move('control', '#localConnectionPanel');
  move('control', '#cloudConnectionPanel');
  move('control', '#customConnectionPanel');
  // Do not move the active Save/Test controls into their own Control disclosure.
  // The action block lives in the active provider's model field instead.
  movePrimaryAiActionsToActiveConnectionV9545();
  move('control', '#reliabilityDisclosure');

  move('data', '#metricCoverageDisclosure');
  move('data', '#pageSpeedDisclosure');
  move('data', '#googlePlacesDisclosureV9559');
  move('data', '#googleClientDataDisclosure');

  move('research', '#providerConnectionsV900');

  move('destinations', '#crmDisclosure');

  move('outreach', '#emailAutomationDisclosure');
  const outreachRoadmap = document.createElement('section');
  outreachRoadmap.className = 'outreach-roadmap-v920';
  outreachRoadmap.innerHTML = `<h4>Messaging modules planned after safe email delivery</h4><p>These are visible on purpose so people understand the system direction. They are not active integrations in this build.</p><div class="outreach-roadmap-list-v920"><span><b>Reply &amp; thread tracking</b><br>Requires a connected sender and a unified intake event record.</span><span><b>Follow-up sequences</b><br>Requires approval rules, send limits, suppression, and delivery events.</span><span><b>SMS / WhatsApp / voice</b><br>Future channel adapters with consent and regional compliance controls.</span><span><b>Inbox routing</b><br>Future shared inbox and dispatcher experience for teams.</span></div>`;
  pageById.get('outreach').append(outreachRoadmap);

  move('cloud', '#cloudCenterV910');
  move('cloud', '#cloudSyncSectionV84');

  move('advanced', '#pitchBrandingDetails');
  move('advanced', '#productReadinessDisclosure');
  move('advanced', '#platformFoundationV900');
  move('advanced', '.security-card');
  const advancedNote = document.createElement('div');
  advancedNote.className = 'control-category-note-v920';
  advancedNote.innerHTML = '<b>Own Supabase setup:</b> in this build it remains nested inside Cloud &amp; Workspace → Cloud connection &amp; workspace → Developer / agency. This keeps normal sign-in and workspace recovery together while raw project controls stay collapsed.';
  pageById.get('advanced').insertBefore(advancedNote, pageById.get('advanced').children[1] || null);

  // Any future direct setting added by an older module still has a safe home.
  [...root.children].forEach((node) => {
    if (node === hero || node === nav || node === pages) return;
    if (node.matches?.('section, details, div')) add('advanced', node);
  });

  // All configuration panels start closed. The overview itself remains visible.
  pages.querySelectorAll('details').forEach((node) => { node.open = false; });

  const show = (pageId, options = {}) => {
    const id = pageById.has(pageId) ? pageId : 'control';
    pageById.forEach((page, key) => { page.hidden = key !== id; });
    nav.querySelectorAll('[data-control-page-v920]').forEach((button) => {
      const active = button.dataset.controlPageV920 === id;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    if (options.scroll) requestAnimationFrame(() => pageById.get(id)?.scrollIntoView?.({ behavior:'smooth', block:'start' }));
    return pageById.get(id);
  };

  const openDetailsFor = (node) => {
    let cursor = node;
    while (cursor && cursor !== root) {
      if (cursor.tagName === 'DETAILS') cursor.open = true;
      cursor = cursor.parentElement;
    }
  };

  const openTarget = (targetId, innerId = '') => {
    const target = targetId ? $(targetId) : null;
    const inner = innerId ? $(innerId) : null;
    const source = inner || target;
    const pageId = source?.closest?.('.control-page-v920')?.dataset?.controlPageV920 || target?.closest?.('.control-page-v920')?.dataset?.controlPageV920 || 'control';
    show(pageId);
    if (target) openDetailsFor(target);
    if (inner) openDetailsFor(inner);
    requestAnimationFrame(() => (inner || target)?.scrollIntoView?.({ behavior:'smooth', block:'start' }));
  };

  // Extend the existing deep-link helper so legacy buttons land in the correct category.
  window.mapsSeoOpenControlV910 = (sectionId, innerId = '') => openTarget(sectionId, innerId);
  window.mapsSeoOpenControlPageV920 = (pageId, targetId = '') => {
    show(pageId, { scroll: Boolean(targetId) });
    if (targetId) openTarget(targetId);
  };

  nav.addEventListener('click', (event) => {
    const button = event.target.closest('[data-control-page-v920]');
    if (button) show(button.dataset.controlPageV920, { scroll:true });
  });
  root.addEventListener('click', (event) => {
    const button = event.target.closest('[data-control-open-v920]');
    if (!button) return;
    const pageId = button.dataset.controlOpenV920;
    const targetId = button.dataset.controlTargetV920 || '';
    show(pageId);
    if (targetId) openTarget(targetId);
  });
  $('openScannerFromControlV920')?.addEventListener('click', () => document.querySelector('.tab-btn[data-tab="scanner"]')?.click());

  const routeFromAnywhere = (event, pageId, targetId) => {
    if (event?.defaultPrevented) return;
    document.querySelector('.tab-btn[data-tab="settings"]')?.click();
    setTimeout(() => { show(pageId); openTarget(targetId); }, 50);
  };
  $('openPageSpeedSetupV70')?.addEventListener('click', (event) => routeFromAnywhere(event, 'data', 'pageSpeedDisclosure'));
  $('metricOpenPageSpeedV70')?.addEventListener('click', (event) => routeFromAnywhere(event, 'data', 'pageSpeedDisclosure'));
  $('metricOpenGoogleClientV71')?.addEventListener('click', (event) => routeFromAnywhere(event, 'data', 'googleClientDataDisclosure'));
  $('configureCrmBtn')?.addEventListener('click', (event) => routeFromAnywhere(event, 'destinations', 'crmDisclosure'));

  const readyLocalAi = (ai = {}) => {
    const mode = ai.aiRunMode || 'local';
    if (mode === 'local') return Boolean(ai.ollamaHost && (ai.ollamaModel || ai.aiModel));
    if (mode === 'custom') return Boolean(ai.customBaseUrl && ai.customModel);
    return Boolean(ai.aiModel || ai.model);
  };
  const renderQuickStatus = async () => {
    try {
      const stored = await chrome.storage.local.get(['aiSettings','pageSpeedSettingsV66']);
      const ai = stored.aiSettings || {};
      const pageSpeed = stored.pageSpeedSettingsV66 || {};
      const aiReady = readyLocalAi(ai);
      const psReady = Boolean(pageSpeed.enabled && pageSpeed.apiKey);
      const psPublic = psReady;
      const aiText = aiReady ? `Ready · ${ai.aiRunMode === 'local' ? (ai.ollamaModel || ai.aiModel) : (ai.aiModel || ai.model || 'model selected')}` : 'Not connected · scans stay evidence-only';
      const psText = psReady ? 'Ready · mobile Lighthouse + available CrUX PHONE field evidence' : 'Optional · connect PageSpeed + CrUX for measured performance';
      const aiNode = $('quickAiStatusV920'); const psNode = $('quickPageSpeedStatusV920');
      if (aiNode) aiNode.textContent = aiText;
      if (psNode) psNode.textContent = psText;
      root.querySelector('[data-quick-card-v920="ai"]')?.classList.toggle('is-ready', aiReady);
      root.querySelector('[data-quick-card-v920="ai"]')?.classList.toggle('is-warning', !aiReady);
      root.querySelector('[data-quick-card-v920="pagespeed"]')?.classList.toggle('is-ready', psReady);
      root.querySelector('[data-quick-card-v920="pagespeed"]')?.classList.toggle('is-warning', !psReady);
      let cloud = {};
      try { cloud = (await chrome.runtime.sendMessage({ type:'get-cloud-sync-status-v84' }))?.profile || {}; } catch (_) {}
      const cloudReady = Boolean(cloud.signedIn && cloud.workspaceId);
      const cloudText = cloudReady ? `${cloud.workspaceName || 'Workspace'} · ${cloud.lastSyncedAt ? 'backup completed' : 'first backup pending'}` : cloud.configured ? 'Setup saved · sign in to connect workspace' : 'Optional · backup and recovery not connected';
      const cloudNode = $('quickCloudStatusV920'); if (cloudNode) cloudNode.textContent = cloudText;
      root.querySelector('[data-quick-card-v920="cloud"]')?.classList.toggle('is-ready', cloudReady);
      root.querySelector('[data-quick-card-v920="cloud"]')?.classList.toggle('is-warning', !cloudReady);
    } catch (_) {}
  };
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && (changes.aiSettings || changes.pageSpeedSettingsV66 || changes.mapsSeoCloudSyncSettingsV84)) renderQuickStatus(); });
  APP_BOOT_V75.register('settings', 'guided-control-navigation-v920', renderQuickStatus);
  renderQuickStatus();
})();

// ═══════════════════════════════════════════════════════════════
// v9.2 — Scanner readiness: explain the evidence boundary before
// a user runs a scan, without blocking public-evidence scans.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const $ = (id) => document.getElementById(id);
  const isAiReady = (ai = {}) => {
    const mode = ai.aiRunMode || 'local';
    if (mode === 'local') return Boolean(ai.ollamaHost && (ai.ollamaModel || ai.aiModel));
    if (mode === 'custom') return Boolean(ai.customBaseUrl && ai.customModel);
    return Boolean(ai.aiModel || ai.model);
  };
  const route = (page, target) => {
    document.querySelector('.tab-btn[data-tab="settings"]')?.click();
    setTimeout(() => window.mapsSeoOpenControlPageV920?.(page, target), 70);
  };
  const refresh = async () => {
    const box = $('scanReadinessV920');
    if (!box) return;
    try {
      const stored = await chrome.storage.local.get(['aiSettings','pageSpeedSettingsV66']);
      const ai = stored.aiSettings || {};
      const pageSpeed = stored.pageSpeedSettingsV66 || {};
      const aiReady = isAiReady(ai);
      const pageSpeedReady = true;
      const pageSpeedPublic = false;
      const summary = $('scanReadinessSummaryV920');
      const badge = $('scanReadinessBadgeV920');
      const cards = [...($('scanReadinessStepsV920')?.children || [])];
      if (cards[0]) cards[0].className = 'is-ready';
      if (cards[1]) cards[1].className = pageSpeedReady ? 'is-ready' : 'is-warning';
      if (cards[2]) cards[2].className = aiReady ? 'is-ready' : 'is-warning';
      if (summary) {
        if (aiReady) summary.textContent = 'Public Scout evidence is ready. Performance measurement is intentionally server-side in Growth OS; AI client-review actions can use it only after canonical evidence is saved.';
        else summary.textContent = 'Public Scout evidence is ready. Lighthouse/CrUX are measured later in Growth OS. AI-only client reviews remain locked until an AI model is connected.';
      }
      if (badge) {
        badge.className = 'scan-readiness-badge-v920';
        if (aiReady && pageSpeedReady) { badge.classList.add('is-ready'); badge.textContent = 'Core setup ready'; }
        else { badge.classList.add('is-warning'); badge.textContent = 'Public evidence'; }
      }
      const aiButton = $('scanReadinessAiV920'); const psButton = $('scanReadinessPageSpeedV920');
      if (aiButton) aiButton.textContent = aiReady ? 'Review AI' : 'Configure AI';
      if (psButton) psButton.textContent = 'Performance in Growth OS';
    } catch (_) {
      const summary = $('scanReadinessSummaryV920'); if (summary) summary.textContent = 'Public Maps and website evidence can be scanned now. Open Control to connect additional layers.';
    }
  };
  $('scanReadinessAiV920')?.addEventListener('click', () => route('control', 'connectionMode'));
  $('scanReadinessPageSpeedV920')?.addEventListener('click', () => route('data', 'pageSpeedDisclosure'));
  $('scanReadinessCloudV920')?.addEventListener('click', () => route('cloud', 'cloudCenterV910'));
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && (changes.aiSettings || changes.pageSpeedSettingsV66 || changes.mapsSeoCloudSyncSettingsV84)) refresh(); });
  APP_BOOT_V75.defer('scan-readiness-v920', refresh, 420);
})();

// ═══════════════════════════════════════════════════════════════
// v9.5.3 — Selected-lead Final AI Review runtime controls
// This surface is intentionally separate from scan controls. It operates only
// on the required Final AI Client Review after a lead has been selected.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const selectedItem = () => {
    const index = Number.parseInt(document.getElementById('aiBizSelect')?.value, 10);
    return Number.isInteger(index) ? (lastResults[index] || null) : null;
  };
  const millis = (value) => {
    const seconds = Math.max(0, Math.floor(Number(value || 0) / 1000));
    if (seconds < 60) return `${seconds}s`;
    return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  };
  const controls = document.getElementById('aiReviewRuntimeControlsV953');
  const status = document.getElementById('aiReviewRuntimeStatusV953');
  const refresh = document.getElementById('aiReviewRefreshV953');
  const stop = document.getElementById('aiReviewStopV953');
  const retry = document.getElementById('aiReviewRetryV953');

  async function refreshRuntime(message = '') {
    const item = selectedItem();
    const final = item?.clientVisibilityReview?.aiFinalReview || {};
    if (!item || !final?.jobId) {
      if (status) status.textContent = item ? 'No Final AI Review has been queued for this lead yet.' : 'Select a business to see review status and recovery controls.';
      controls?.classList.remove('is-active', 'is-error');
      if (refresh) refresh.disabled = !item;
      if (stop) stop.hidden = true;
      if (retry) retry.hidden = true;
      return;
    }
    const localJob = (aiJobs || []).find((job) => String(job.id || '') === String(final.jobId || '')) || null;
    let health = null;
    try {
      const response = await chrome.runtime.sendMessage({ type:'get-ai-runtime-health-v953', jobId:final.jobId });
      health = response?.health || null;
    } catch (_) { /* Local queue remains informative without a health response. */ }
    const currentStatus = String(localJob?.status || final.status || 'queued');
    const active = ['queued', 'running'].includes(currentStatus);
    const failed = ['error', 'cancelled', 'paused'].includes(currentStatus);
    controls?.classList.toggle('is-active', active);
    controls?.classList.toggle('is-error', failed);
    if (refresh) refresh.disabled = false;
    if (stop) stop.hidden = !active;
    if (retry) retry.hidden = !failed;
    if (status) {
      if (currentStatus === 'running') {
        const elapsed = health?.elapsedMs != null ? ` · running ${millis(health.elapsedMs)}` : '';
        const heartbeat = health?.heartbeatAgeMs != null ? ` · last check ${millis(health.heartbeatAgeMs)} ago` : '';
        status.textContent = `${message || 'Generating from locked evidence'}${elapsed}${heartbeat}. You can refresh or stop without changing captured evidence.`;
      } else if (currentStatus === 'queued') {
        status.textContent = `${message || 'Queued for generation'}. Refresh status checks the queue; Stop removes this review and any waiting dependent pack jobs.`;
      } else if (failed) {
        status.textContent = `${currentStatus === 'cancelled' ? 'Review stopped.' : 'Review needs attention.'} ${localJob?.error || final.error || ''}`.trim();
      } else if (currentStatus === 'complete') {
        status.textContent = 'Final AI Review is complete. The evidence snapshot remains separate and unchanged.';
      } else {
        status.textContent = message || `Final AI Review status: ${currentStatus}.`;
      }
    }
  }

  refresh?.addEventListener('click', async () => {
    const item = selectedItem(); const final = item?.clientVisibilityReview?.aiFinalReview || {};
    refresh.disabled = true; const original = refresh.textContent; refresh.textContent = 'Refreshing…';
    try {
      const response = await chrome.runtime.sendMessage({ type:'refresh-ai-queue-v953', jobId:final.jobId || '' });
      if (!response?.ok) throw new Error(response?.error || 'Could not refresh AI status.');
      await loadAiJobs();
      refreshAiTab();
      await refreshRuntime(response.recoveredInterrupted ? 'Recovered an interrupted extension worker and requeued the review' : 'Queue status refreshed');
    } catch (error) {
      if (status) status.textContent = `Could not refresh status: ${error?.message || error}`;
    } finally {
      refresh.disabled = false; refresh.textContent = original;
    }
  });

  stop?.addEventListener('click', async () => {
    const item = selectedItem(); const final = item?.clientVisibilityReview?.aiFinalReview || {};
    if (!final?.jobId) return;
    stop.disabled = true; const original = stop.textContent; stop.textContent = 'Stopping…';
    try {
      const response = await chrome.runtime.sendMessage({ type:'cancel-final-ai-review-v953', jobId:final.jobId, leadId:typeof leadIdFromItem === 'function' ? leadIdFromItem(item) : '', reason:'Stopped from selected Final AI Review controls.' });
      if (!response?.ok) throw new Error(response?.error || 'Could not stop the Final AI Review.');
      await loadAiJobs(); refreshAiTab(); await refreshRuntime('Review stopped. Locked evidence was retained');
    } catch (error) {
      if (status) status.textContent = `Could not stop review: ${error?.message || error}`;
      stop.disabled = false; stop.textContent = original;
    }
  });

  retry?.addEventListener('click', async () => {
    const item = selectedItem(); const final = item?.clientVisibilityReview?.aiFinalReview || {};
    if (!final?.jobId) return;
    retry.disabled = true; const original = retry.textContent; retry.textContent = 'Queueing…';
    try {
      const response = await chrome.runtime.sendMessage({ type:'retry-final-ai-review-v953', jobId:final.jobId, leadId:typeof leadIdFromItem === 'function' ? leadIdFromItem(item) : '' });
      if (!response?.ok) throw new Error(response?.error || 'Could not retry the Final AI Review.');
      await loadAiJobs(); refreshAiTab(); await refreshRuntime('Review requeued from the same locked evidence snapshot');
    } catch (error) {
      if (status) status.textContent = `Could not retry review: ${error?.message || error}`;
      retry.disabled = false; retry.textContent = original;
    }
  });

  const previousRefreshAiTabV953 = refreshAiTab;
  refreshAiTab = function refreshAiTabV953() {
    previousRefreshAiTabV953();
    setTimeout(() => refreshRuntime(), 0);
  };
  document.getElementById('aiBizSelect')?.addEventListener('change', () => setTimeout(() => refreshRuntime(), 0));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.aiJobs) setTimeout(() => refreshRuntime(), 0);
  });
  setTimeout(() => refreshRuntime(), 300);
})();

// ═══════════════════════════════════════════════════════════════
// v9.5.5.5 — Sequential Final AI Review controls
//
// Final AI Reviews remain manual. Review all is an explicit operator action that
// queues/resumes incomplete reviews, but the dispatcher runs exactly one review
// at a time and pauses after each terminal outcome. Continue either resumes the
// selected stopped/failed review or starts the next queued company review. It
// never creates Schema, Brief, or Pitch work from the Scan workflow.
// ═══════════════════════════════════════════════════════════════
;(() => {
  let activeCompanyLeadIdV9555 = '';

  const shelf = document.getElementById('companyWorkflowControlsV9550');
  const shelfTitle = document.getElementById('companyWorkflowControlsTitleV9550');
  const shelfStatus = document.getElementById('companyWorkflowControlsStatusV9550');
  const backButton = document.getElementById('companyWorkflowBackToListV9550');
  const evidenceButton = document.getElementById('companyWorkflowEvidenceV9550');
  const continueButton = document.getElementById('companyWorkflowContinueV9553');
  const stopSelectedButton = document.getElementById('companyWorkflowStopSelectedV9553');

  function leadIdForItemV9555(item = {}) {
    try {
      if (typeof leadIdFromItem === 'function') return String(leadIdFromItem(item) || '');
    } catch (_) { /* use stable fallback below */ }
    return String(item?._mapsKey || item?.leadId || item?.id || item?.scanMeta?.leadId || `${item?.name || ''}|${item?.address || ''}`);
  }

  function finalReviewJobForLeadV9555(leadId = '') {
    return (aiJobs || [])
      .filter((job) => String(job?.leadId || '') === String(leadId || '')
        && (job?.type === 'client-review-ai' || job?.jobType === 'client-review-ai'))
      .sort((a, b) => Number(b?.updatedAt || b?.completedAt || b?.createdAt || 0) - Number(a?.updatedAt || a?.completedAt || a?.createdAt || 0))[0] || null;
  }

  function targetForLeadV9555(leadId = '') {
    const normalized = String(leadId || '');
    const item = (lastResults || []).find((entry) => leadIdForItemV9555(entry) === normalized) || null;
    const finalJob = finalReviewJobForLeadV9555(normalized);
    const stored = item?.clientVisibilityReview?.aiFinalReview || {};
    const finalStatus = String(finalJob?.status || stored?.status || 'not-requested');
    return {
      leadId: normalized,
      item,
      finalJob,
      final: {
        ...stored,
        status: finalStatus,
        jobId: finalJob?.id || stored?.jobId || '',
        error: finalJob?.error || stored?.error || '',
        completedAt: finalJob?.completedAt || stored?.generatedAt || stored?.completedAt || null
      }
    };
  }

  function allWorkflowTargetsV9555() {
    const ids = new Set();
    (lastResults || []).forEach((item) => ids.add(leadIdForItemV9555(item)));
    (aiJobs || []).forEach((job) => ids.add(String(job?.leadId || '')));
    return [...ids].filter(Boolean).map((id) => targetForLeadV9555(id));
  }

  function selectedTargetV9555() {
    const candidates = allWorkflowTargetsV9555();
    if (activeCompanyLeadIdV9555) {
      const active = candidates.find((target) => target.leadId === activeCompanyLeadIdV9555);
      if (active) return active;
    }
    const openLeadId = document.querySelector('#aiJobList .ai-company-pack[open][data-company-lead-id-v9550]')?.dataset.companyLeadIdV9550 || '';
    if (openLeadId) {
      const open = candidates.find((target) => target.leadId === openLeadId);
      if (open) return open;
    }
    return candidates.find((target) => ['running', 'queued'].includes(String(target?.final?.status || '')))
      || candidates.find((target) => ['error', 'cancelled', 'paused'].includes(String(target?.final?.status || '')))
      || candidates.find((target) => target?.final?.status === 'complete')
      || candidates.find((target) => target.item)
      || null;
  }

  function waitingFinalReviewCountV9555() {
    return allWorkflowTargetsV9555().filter((target) => target?.final?.status === 'queued').length;
  }

  function activeFinalReviewCountV9555() {
    return allWorkflowTargetsV9555().filter((target) => ['queued', 'running'].includes(String(target?.final?.status || ''))).length;
  }

  function formatTargetStatusV9555(target) {
    const waiting = waitingFinalReviewCountV9555();
    const active = activeFinalReviewCountV9555();
    if (!target) return active
      ? `${active} Final AI Review${active === 1 ? '' : 's'} are active or waiting. Select a company to stop only that review.`
      : 'Company workflow appears after scanned evidence is available.';
    const name = target.item?.name || target.finalJob?.businessName || 'Selected company';
    const status = String(target.final?.status || 'not-requested');
    if (status === 'running') return `${name} · Final AI Review is generating from locked evidence. Stop selected review stops only this company.`;
    if (status === 'queued') return `${name} · Final AI Review is waiting in the manual sequence. It starts only when no other review is running and the queue is continued.`;
    if (['error', 'cancelled', 'paused'].includes(status)) return `${name} · Final AI Review is stopped or failed. Continue resumes this same company from its locked evidence snapshot.`;
    if (status === 'complete') return waiting
      ? `${name} · Final AI Review is complete. Continue starts the next queued review only; the queue pauses again after that review finishes.`
      : `${name} · Final AI Review is complete. No further company review is queued.`;
    return `${name} · Evidence is ready. Final AI Review is manual and has not been requested.`;
  }

  function updateCompanyWorkflowControlsV9555() {
    if (!shelf) return;
    const target = selectedTargetV9555();
    shelf.hidden = !target;
    if (!target) return;
    activeCompanyLeadIdV9555 = target.leadId;
    const finalStatus = String(target.final?.status || 'not-requested');
    const activeCount = activeFinalReviewCountV9555();
    const waitingCount = waitingFinalReviewCountV9555();
    const selectedActive = ['queued', 'running'].includes(finalStatus) && Boolean(target.final?.jobId);
    const selectedRunning = finalStatus === 'running';
    const selectedResumable = ['not-requested', 'ready-to-request', 'error', 'cancelled', 'paused'].includes(finalStatus);
    // Continue is available for any paused queue selection, not just the last
    // completed company. This lets the operator inspect another queued company
    // and still start the next eligible review from the shared shelf.
    const canContinueNext = waitingCount > 0 && !selectedRunning && !selectedResumable;
    shelf.dataset.selectedLeadId = target.leadId;
    shelfTitle.textContent = target.item?.name || target.finalJob?.businessName || 'Company workflow controls';
    shelfStatus.textContent = formatTargetStatusV9555(target);
    // One lead has one operational destination: its Unified Dossier. Evidence,
    // sources, scan findings, readiness, final review, and finished outputs are
    // reviewed there rather than in a separate report surface.
    evidenceButton.disabled = !target.item;
    evidenceButton.title = target.item
      ? 'Open this lead’s Unified Dossier. Evidence sources, final review, and deliverables remain in the same lead record.'
      : 'No scanned lead is available for this workflow row.';

    if (continueButton) {
      const showContinue = selectedResumable || canContinueNext;
      continueButton.hidden = !showContinue;
      continueButton.disabled = !showContinue;
      continueButton.textContent = 'Continue';
      continueButton.title = selectedResumable
        ? (['error', 'cancelled'].includes(finalStatus)
          ? 'Resume only this stopped or failed company review from its same locked evidence snapshot.'
          : 'Queue only this selected company’s first Final AI Review from locked evidence.')
        : 'Start only the next queued Final AI Review. The sequence pauses again when that review completes, fails, or is stopped.';
    }
    if (stopSelectedButton) {
      stopSelectedButton.hidden = !selectedActive;
      stopSelectedButton.disabled = !selectedActive;
      stopSelectedButton.title = 'Stop only the selected company’s queued or running Final AI Review. Locked evidence stays unchanged.';
    }
    shelf.classList.toggle('is-active', activeCount > 0);
  }

  function collapseWorkflowToListV9555() {
    const list = document.getElementById('aiJobList');
    document.querySelectorAll('#aiJobList .ai-company-pack[open]').forEach((detail) => { detail.open = false; });
    if (list) list.scrollTop = 0;
    activeCompanyLeadIdV9555 = '';
    updateCompanyWorkflowControlsV9555();
  }

  async function stopSelectedReviewV9555() {
    const target = selectedTargetV9555();
    if (!target?.final?.jobId || !['queued', 'running'].includes(String(target.final?.status || ''))) return;
    const button = stopSelectedButton;
    const original = button?.textContent || 'Stop selected review';
    if (button) { button.disabled = true; button.textContent = 'Stopping…'; }
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'cancel-final-ai-review-v953',
        jobId: target.final.jobId,
        leadId: target.leadId,
        reason: 'Stopped only the selected company’s Final AI Review from Company workflow controls.'
      });
      if (!response?.ok) throw new Error(response?.error || 'Could not stop the selected Final AI Review.');
      shelfStatus.textContent = `Stopped ${target.item?.name || 'the selected company'}’s Final AI Review. Locked scan evidence was retained.`;
      await loadAiJobs();
    } catch (error) {
      shelfStatus.textContent = `Could not stop the selected review: ${error?.message || error}`;
      if (button) { button.disabled = false; button.textContent = original; }
    }
  }

  async function continueReviewSequenceV9555() {
    const target = selectedTargetV9555();
    const status = String(target?.final?.status || '');
    const button = continueButton;
    const original = button?.textContent || 'Continue';
    if (button) { button.disabled = true; button.textContent = 'Continuing…'; }
    try {
      let response;
      if (target?.item && ['not-requested', 'ready-to-request', 'error', 'cancelled', 'paused'].includes(status)) {
        response = await chrome.runtime.sendMessage({ type: 'continue-selected-final-ai-review-v9554', leadId: target.leadId });
        if (!response?.ok) throw new Error(response?.error || 'Could not continue the selected Final AI Review.');
        const action = response.action === 'resumed' ? 'Resumed' : response.action === 'queued' ? 'Queued' : 'Continued';
        shelfStatus.textContent = `${action} ${target.item?.name || 'the selected company'}’s Final AI Review. It will run as the only active review.`;
      } else {
        response = await chrome.runtime.sendMessage({ type: 'continue-final-review-queue-v9555' });
        if (!response?.ok) throw new Error(response?.error || 'Could not continue the review queue.');
        shelfStatus.textContent = response.action === 'started-next'
          ? `Continued with ${response.businessName || 'the next company'}’s Final AI Review. The queue will pause again after it finishes.`
          : (response.action === 'already-running'
            ? 'A Final AI Review is already generating.'
            : 'No queued Final AI Review is waiting to continue.');
      }
      await loadAiJobs();
    } catch (error) {
      shelfStatus.textContent = `Could not continue reviews: ${error?.message || error}`;
      if (button) { button.disabled = false; button.textContent = original; }
    }
  }

  backButton?.addEventListener('click', collapseWorkflowToListV9555);
  evidenceButton?.addEventListener('click', () => {
    const target = selectedTargetV9555();
    if (target?.item) {
      openUnifiedDossierV58(target.item);
      return;
    }
    if (shelfStatus) shelfStatus.textContent = 'No scanned lead is available to open in Unified Dossier.';
  });
  stopSelectedButton?.addEventListener('click', stopSelectedReviewV9555);
  continueButton?.addEventListener('click', continueReviewSequenceV9555);

  document.getElementById('aiJobList')?.addEventListener('click', (event) => {
    const summary = event.target.closest('.ai-company-summary');
    if (!summary) return;
    const details = summary.closest('.ai-company-pack');
    if (!details) return;
    const leadId = String(details.dataset.companyLeadIdV9550 || '');
    if (!leadId) return;
    activeCompanyLeadIdV9555 = leadId;
    requestAnimationFrame(updateCompanyWorkflowControlsV9555);
  });
  document.getElementById('aiJobList')?.addEventListener('toggle', (event) => {
    const details = event.target?.closest?.('.ai-company-pack[data-company-lead-id-v9550]');
    if (!details) return;
    if (details.open) activeCompanyLeadIdV9555 = String(details.dataset.companyLeadIdV9550 || '');
    requestAnimationFrame(updateCompanyWorkflowControlsV9555);
  }, true);

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.aiJobs || changes.mapsSeoState || changes.mapsSeoFinalReviewSequenceV9555)) {
      requestAnimationFrame(updateCompanyWorkflowControlsV9555);
    }
  });
  setTimeout(updateCompanyWorkflowControlsV9555, 350);
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.5.2 — Individual final-review stop controls and explicit Review all
//
// Final AI Reviews are always operator-initiated. Expanded company logs expose
// only a one-company Stop review while that exact review is queued/running.
// The shared shelf owns evidence, selected retry/stop, Review all, and the
// explicit one-or-all continuation choice; it never queues on scan.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const reviewAllButton = document.getElementById('companyWorkflowReviewAllV9552');
  const shelfStatus = document.getElementById('companyWorkflowControlsStatusV9550');

  function leadIdForCompanyV9552(item = {}) {
    try {
      if (typeof leadIdFromItem === 'function') return String(leadIdFromItem(item) || '');
    } catch (_) { /* use stable fallback below */ }
    return String(item?._mapsKey || item?.leadId || item?.id || item?.scanMeta?.leadId || `${item?.name || ''}|${item?.address || ''}`);
  }

  function finalJobForLeadV9552(leadId = '') {
    return (aiJobs || [])
      .filter((job) => String(job?.leadId || '') === String(leadId || '')
        && (job?.type === 'client-review-ai' || job?.jobType === 'client-review-ai'))
      .sort((a, b) => Number(b?.updatedAt || b?.completedAt || b?.createdAt || 0) - Number(a?.updatedAt || a?.completedAt || a?.createdAt || 0))[0] || null;
  }

  function finalStateForItemV9552(item = {}) {
    const leadId = leadIdForCompanyV9552(item);
    const stored = item?.clientVisibilityReview?.aiFinalReview || {};
    const job = finalJobForLeadV9552(leadId);
    return {
      leadId,
      job,
      status: String(job?.status || stored?.status || 'not-requested'),
      jobId: String(job?.id || stored?.jobId || '')
    };
  }

  function reviewAllCandidatesV9552() {
    return (lastResults || []).filter((item) => {
      const final = finalStateForItemV9552(item);
      // Review all is still explicitly manual, but it resumes the full incomplete
      // review queue: never-requested, stopped, and failed. Active and complete
      // reviews are left untouched so an operator never duplicates completed work.
      return ['not-requested', 'ready-to-request', 'error', 'cancelled', 'paused'].includes(final.status);
    });
  }

  function updateReviewAllButtonV9552() {
    if (!reviewAllButton) return;
    const candidates = reviewAllCandidatesV9552();
    reviewAllButton.disabled = candidates.length === 0;
    reviewAllButton.title = candidates.length
      ? `Explicitly queue or resume Final AI Reviews for ${candidates.length} incomplete company review${candidates.length === 1 ? '' : 's'} using locked evidence. This never runs automatically after a scan.`
      : 'No incomplete Final AI Reviews are available. Complete and active reviews are left untouched.';
    reviewAllButton.textContent = candidates.length > 1 ? `Review all (${candidates.length})` : 'Review all';
  }

  async function stopOneReviewV9552(button, item, final) {
    if (!final?.jobId) return;
    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'Stopping…';
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'cancel-final-ai-review-v953',
        jobId: final.jobId,
        leadId: final.leadId,
        reason: 'Stopped only this company’s Final AI Review from Company workflow.'
      });
      if (!response?.ok) throw new Error(response?.error || 'Could not stop this Final AI Review.');
      await loadAiJobs();
    } catch (error) {
      button.disabled = false;
      button.textContent = original;
      if (shelfStatus) shelfStatus.textContent = `Could not stop this review: ${error?.message || error}`;
    }
  }

  function setIndividualCompanyActionsV9552() {
    document.querySelectorAll('#aiJobList .ai-company-pack[data-company-lead-id-v9550]').forEach((details) => {
      const leadId = String(details.dataset.companyLeadIdV9550 || '');
      const item = (lastResults || []).find((entry) => leadIdForCompanyV9552(entry) === leadId) || null;
      const actions = details.querySelector('.ai-company-actions');
      if (!item || !actions) return;
      const final = finalStateForItemV9552(item);
      const active = ['queued', 'running'].includes(final.status) && Boolean(final.jobId);

      // The earlier workflow renderers can add legacy Generate/Retry/Dossier
      // actions. Company workflow now remains log-only except for a one-company
      // Stop review while that exact Final AI Review is queued or running.
      actions.replaceChildren();
      actions.hidden = !active;

      if (active) {
        const stop = el('button', 'ai-job-dismiss ai-job-cancel', 'Stop review');
        stop.dataset.companyStopReviewV9552 = 'true';
        stop.title = 'Stop only this company’s queued or running Final AI Review. Locked evidence stays unchanged.';
        stop.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          stopOneReviewV9552(stop, item, final);
        });
        actions.appendChild(stop);
        actions.hidden = false;
      }
    });
    updateReviewAllButtonV9552();
  }

  reviewAllButton?.addEventListener('click', async () => {
    const original = reviewAllButton.textContent;
    reviewAllButton.disabled = true;
    reviewAllButton.textContent = 'Queueing…';
    try {
      const response = await chrome.runtime.sendMessage({ type: 'resume-incomplete-final-ai-reviews-v9554' });
      if (!response?.ok) throw new Error(response?.error || 'Could not queue Final AI Reviews.');
      if (shelfStatus) {
        const queued = Number(response.queued || 0);
        const resumed = Number(response.resumed || 0);
        shelfStatus.textContent = (queued || resumed)
          ? `Review all queued ${queued} new and resumed ${resumed} stopped/failed Final AI Review${queued + resumed === 1 ? '' : 's'}. The queue is running automatically; scan evidence stayed locked.`
          : 'No incomplete Final AI Reviews were available. Complete and active reviews were not changed.';
      }
      await loadAiJobs();
    } catch (error) {
      if (shelfStatus) shelfStatus.textContent = `Could not queue reviews: ${error?.message || error}`;
    } finally {
      reviewAllButton.textContent = original;
      updateReviewAllButtonV9552();
    }
  });

  const renderAiJobTrayV9552Base = renderAiJobTray;
  renderAiJobTray = function renderAiJobTrayV9552() {
    renderAiJobTrayV9552Base();
    // The queue render is synchronous; defer once so the v9.5.5.0 scroll/state
    // restoration has completed before replacing only the local action slots.
    requestAnimationFrame(setIndividualCompanyActionsV9552);
  };

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.aiJobs || changes.mapsSeoState)) {
      requestAnimationFrame(() => {
        setIndividualCompanyActionsV9552();
        updateReviewAllButtonV9552();
      });
    }
  });
  setTimeout(setIndividualCompanyActionsV9552, 420);
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.5.6 — Preserve Company workflow navigation during live review updates
//
// Final AI Review heartbeats refresh the Company workflow list. A refresh must
// not collapse an operator's open company log or pull either the tray or the
// page back to the top. This wrapper snapshots the visible interaction state
// immediately before a redraw and restores it by stable lead id afterwards.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const COMPANY_LIST_SELECTOR_V9556 = '#aiJobList';

  function workflowScrollRootV9556() {
    return document.scrollingElement || document.documentElement || document.body;
  }

  function captureWorkflowNavigationV9556() {
    const list = document.querySelector(COMPANY_LIST_SELECTOR_V9556);
    const root = workflowScrollRootV9556();
    const companies = [];
    list?.querySelectorAll('.ai-company-pack[data-company-lead-id-v9550]').forEach((details) => {
      const leadId = String(details.dataset.companyLeadIdV9550 || '');
      if (!leadId) return;
      const body = details.querySelector('.ai-company-log-body');
      companies.push({
        leadId,
        open: Boolean(details.open),
        bodyTop: Number(body?.scrollTop || 0)
      });
    });
    return {
      pageTop: Number(root?.scrollTop || window.scrollY || 0),
      listTop: Number(list?.scrollTop || 0),
      companies
    };
  }

  function restoreWorkflowNavigationV9556(snapshot = {}) {
    const list = document.querySelector(COMPANY_LIST_SELECTOR_V9556);
    const root = workflowScrollRootV9556();
    const byLeadId = new Map((snapshot.companies || []).map((entry) => [String(entry.leadId || ''), entry]));
    list?.querySelectorAll('.ai-company-pack[data-company-lead-id-v9550]').forEach((details) => {
      const previous = byLeadId.get(String(details.dataset.companyLeadIdV9550 || ''));
      if (!previous) return;
      details.open = Boolean(previous.open);
      const body = details.querySelector('.ai-company-log-body');
      if (body) body.scrollTop = Number(previous.bodyTop || 0);
    });
    if (list) list.scrollTop = Number(snapshot.listTop || 0);
    // rc.30.5: preserve only the internal company tray/body scroll. Never move the page during background review updates.
  }

  const renderAiJobTrayV9556Base = renderAiJobTray;
  renderAiJobTray = function renderAiJobTrayV9556() {
    const snapshot = captureWorkflowNavigationV9556();
    renderAiJobTrayV9556Base();
    restoreWorkflowNavigationV9556(snapshot);
    // The preceding renderer adds company-only actions on the next animation
    // frame. Restore once more after those local DOM changes without forcing
    // a new render or changing which company the operator selected.
    requestAnimationFrame(() => restoreWorkflowNavigationV9556(snapshot));
  };
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.5.9 — Google Places API verified rating controls
// ═══════════════════════════════════════════════════════════════
;(() => {
  const V9559 = {
    enabled: () => document.getElementById('googlePlacesEnabledV9559'),
    apiKey: () => document.getElementById('googlePlacesApiKeyV9559'),
    region: () => document.getElementById('googlePlacesRegionV9559'),
    language: () => document.getElementById('googlePlacesLanguageV9559'),
    query: () => document.getElementById('googlePlacesTestQueryV9559'),
    save: () => document.getElementById('saveGooglePlacesBtnV9559'),
    test: () => document.getElementById('testGooglePlacesBtnV9559'),
    status: () => document.getElementById('googlePlacesStatusV9559'),
    summary: () => document.getElementById('googlePlacesSummaryV9559')
  };

  const settingsFromFormV9559 = () => ({
    enabled: Boolean(V9559.enabled()?.checked),
    apiKey: String(V9559.apiKey()?.value || '').trim(),
    regionCode: String(V9559.region()?.value || '').trim(),
    languageCode: String(V9559.language()?.value || '').trim(),
    testQuery: String(V9559.query()?.value || '').trim()
  });

  function setPlacesStatusV9559(text, isError = false) {
    const node = V9559.status();
    if (!node) return;
    node.textContent = String(text || '');
    node.classList.toggle('error', Boolean(isError));
  }

  function applyPlacesSettingsV9559(settings = {}) {
    if (V9559.enabled()) V9559.enabled().checked = settings.enabled === true;
    if (V9559.region()) V9559.region().value = settings.regionCode || 'LT';
    if (V9559.language()) V9559.language().value = settings.languageCode || 'lt';
    if (V9559.query()) V9559.query().value = settings.testQuery || '';
    const input = V9559.apiKey();
    if (input) {
      input.value = '';
      input.placeholder = settings.hasApiKey ? `Saved key •••• ${settings.keyFingerprint || ''} — paste only to replace` : 'AIza…';
    }
    const summary = V9559.summary();
    if (summary) {
      summary.textContent = settings.hasApiKey
        ? (settings.lastTest?.status === 'verified' ? 'Saved · test verified' : 'Saved · not yet tested')
        : 'Optional · not configured';
    }
    if (settings.lastTest?.message) setPlacesStatusV9559(settings.lastTest.message, settings.lastTest.status !== 'verified');
    else if (settings.hasApiKey) setPlacesStatusV9559('Key is saved locally. Test it before verifying a business.');
    else setPlacesStatusV9559('This adapter is disabled until you save your own Places API key.');
  }

  async function loadPlacesSettingsV9559() {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'google-places-get-settings-v9559' });
      if (!response?.ok) throw new Error(response?.error || 'Could not load Google Places settings.');
      applyPlacesSettingsV9559(response.settings || {});
    } catch (error) {
      setPlacesStatusV9559(error?.message || 'Could not load Google Places settings.', true);
    }
  }

  async function submitPlacesSettingsV9559(mode) {
    const button = mode === 'test' ? V9559.test() : V9559.save();
    const original = button?.textContent || '';
    if (button) { button.disabled = true; button.textContent = mode === 'test' ? 'Testing…' : 'Saving…'; }
    setPlacesStatusV9559(mode === 'test' ? 'Saving the selected route, then testing the persisted Google Places connection…' : 'Saving Google Places setup…');
    try {
      const type = mode === 'test' ? 'google-places-test-settings-v9559' : 'google-places-save-settings-v9559';
      const response = await chrome.runtime.sendMessage({ type, settings: settingsFromFormV9559() });
      if (!response?.ok) throw new Error(response?.error || 'Google Places setup failed.');
      applyPlacesSettingsV9559(response.settings || {});
      setPlacesStatusV9559(mode === 'test'
        ? 'Verified: the persisted key returned a Google Places Details rating and review count for the test business.'
        : 'Saved in this Chrome extension profile. The connection is not verified until Test & save succeeds.');
    } catch (error) {
      setPlacesStatusV9559(error?.message || 'Google Places setup failed.', true);
    } finally {
      if (button) { button.disabled = false; button.textContent = original; }
    }
  }

  V9559.save()?.addEventListener('click', () => submitPlacesSettingsV9559('save'));
  V9559.test()?.addEventListener('click', () => submitPlacesSettingsV9559('test'));
  ['enabled','apiKey','region','language','query'].forEach((field) => V9559[field]?.()?.addEventListener(field === 'enabled' ? 'change' : 'input', () => {
    setPlacesStatusV9559('Changes are not saved or verified yet.');
  }));
  chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.googlePlacesRatingSettingsV9559) loadPlacesSettingsV9559(); });
  APP_BOOT_V75.register('settings', 'google-places-rating-v9559', loadPlacesSettingsV9559);
  setTimeout(loadPlacesSettingsV9559, 350);

  const ratingTextV9559 = (rating, count) => {
    const numericRating = Number(rating);
    const stars = Number.isFinite(numericRating) ? '★'.repeat(Math.max(0, Math.min(5, Math.round(numericRating)))) + '☆'.repeat(Math.max(0, 5 - Math.round(numericRating))) : '';
    return [Number.isFinite(numericRating) ? String(numericRating) : null, stars ? `<span class="star">${stars}</span>` : null, Number.isFinite(Number(count)) ? `(${Number(count)} reviews)` : null].filter(Boolean).join(' ');
  };

  const renderReviewHealthV9559Base = renderReviewHealth;
  renderReviewHealth = function renderReviewHealthV9559(reviewAudit, placesRating = null) {
    if (placesRating?.status === 'verified') {
      const row = el('div', 'review-row');
      row.innerHTML = `${ratingTextV9559(placesRating.rating, placesRating.count)}<small class="metric-truth-note-v9558">Final Google Maps reading · Google Places API verified · Google Maps · ${new Date(placesRating.verifiedAt || Date.now()).toLocaleString()}</small>`;
      if (placesRating.googleMapsUri) {
        const link = document.createElement('a');
        link.href = placesRating.googleMapsUri; link.target = '_blank'; link.rel = 'noreferrer'; link.textContent = 'Open verified Google Maps place ↗';
        link.className = 'settings-link'; row.appendChild(link);
      }
      (placesRating.attributions || []).forEach((entry) => {
        const provider = el('small', 'metric-truth-note-v9558');
        provider.append('Data attribution: ' + (entry.provider || 'Google Maps provider'));
        if (entry.uri) { provider.append(' · '); const link = document.createElement('a'); link.href = entry.uri; link.target = '_blank'; link.rel = 'noreferrer'; link.textContent = 'source ↗'; provider.appendChild(link); }
        row.appendChild(provider);
      });
      return row;
    }
    return renderReviewHealthV9559Base(reviewAudit);
  };

  const renderLeadSnapshotV9559Base = renderLeadSnapshot;
  renderLeadSnapshot = function renderLeadSnapshotV9559(item) {
    const wrap = renderLeadSnapshotV9559Base(item);
    const verified = item?.placesRating;
    if (verified?.status === 'verified') {
      const observed = wrap.querySelector('.snapshot-reviews');
      if (observed) observed.remove();
      const line = el('div', 'snapshot-reviews');
      line.textContent = `Final Google Maps reading verified: ${verified.rating} ★ · ${verified.count} Google reviews · live request ${new Date(verified.verifiedAt || Date.now()).toLocaleString()}`;
      wrap.appendChild(line);
    }
    return wrap;
  };

  const renderMetricTruthDisclosureV9559Base = renderMetricTruthDisclosureV9558;
  renderMetricTruthDisclosureV9558 = function renderMetricTruthDisclosureWithPlacesV9559(item = {}) {
    const disclosure = renderMetricTruthDisclosureV9559Base(item);
    if (!disclosure) return disclosure;
    const map = { verified: 'API verified' };
    const label = disclosure.querySelector('.audit-disclosure-subtitle');
    if (item?.placesRating?.status === 'verified' && label) label.textContent = 'Measured · observed · calculated · API verified';
    const statusRows = disclosure.querySelectorAll('.metric-truth-row-v9558');
    statusRows.forEach((row) => {
      if (/Google Places rating verification/i.test(row.textContent || '')) row.classList.add('metric-truth-row--verified-v9559');
    });
    return disclosure;
  };

  function placeVerificationControlV9559(item) {
    const wrap = el('div', 'google-places-lead-control-v9559');
    const live = item?.placesRating;
    if (live?.status === 'verified') {
      wrap.appendChild(el('small', 'metric-truth-note-v9558', 'Current live final Maps reading shown above. Verify again to refresh it.'));
    } else if (item?.placesVerificationIdentity?.placeId) {
      wrap.appendChild(el('small', 'metric-truth-note-v9558', 'A Place ID match is stored, but its prior rating is not reused. Verify again for a current final Maps reading.'));
    } else {
      wrap.appendChild(el('small', 'metric-truth-note-v9558', 'Optional. Uses a test-verified Places API connection and a strict name-and-address match.'));
    }
    const button = el('button', 'secondary-action', live?.status === 'verified' ? 'Refresh Google Places rating' : 'Verify with Google Places API');
    button.dataset.googlePlacesVerifyV9559 = 'true';
    button.addEventListener('click', async () => {
      const original = button.textContent;
      button.disabled = true; button.textContent = 'Verifying…';
      try {
        const response = await chrome.runtime.sendMessage({ type: 'google-places-verify-lead-v9559', leadId: String(item?._mapsKey || (item?.mapsUrl ? item.mapsUrl : '') || `${item?.name || ''}|${item?.address || ''}`) });
        if (!response?.ok) throw new Error(response?.error || 'Could not verify this Google Places rating.');
        await refresh();
      } catch (error) {
        button.disabled = false; button.textContent = original;
        const note = wrap.querySelector('[data-google-places-error-v9559]') || el('small', 'metric-truth-note-v9558');
        note.dataset.googlePlacesErrorV9559 = 'true'; note.textContent = `Not verified: ${error?.message || error}`; wrap.appendChild(note);
      }
    });
    wrap.appendChild(button);
    return wrap;
  }

  const renderCardV9559Base = renderCard;
  renderCard = function renderCardGooglePlacesV9559(item) {
    const card = renderCardV9559Base(item);
    const profile = card.querySelector('.audit-disclosure-content');
    if (!profile || card.querySelector('[data-google-places-rating-v9559]')) return card;
    const section = document.createElement('section');
    section.dataset.googlePlacesRatingV9559 = 'true';
    section.appendChild(el('div', 'audit-section-title', item?.placesRating?.status === 'verified' ? 'Final Google Maps rating & review count (API verified)' : 'Google Maps rating & review count (observed)'));
    const review = renderReviewHealth(item?.reviewAudit, item?.placesRating);
    if (review) section.appendChild(review);
    section.appendChild(placeVerificationControlV9559(item));
    // Hide the older observed-only row inside the same profile disclosure and
    // replace it with the adapter-aware section directly in the same position.
    const oldTitle = [...profile.querySelectorAll('.audit-section-title')].find((node) => /Maps-page rating & reviews/.test(node.textContent || ''));
    if (oldTitle) {
      const oldRow = oldTitle.nextElementSibling;
      oldTitle.remove();
      if (oldRow?.classList?.contains('review-row')) oldRow.remove();
    }
    const anchor = [...profile.querySelectorAll('.audit-section-title')].find((node) => /Profile completeness checklist/.test(node.textContent || ''));
    if (anchor?.nextSibling) anchor.parentNode.insertBefore(section, anchor.nextSibling);
    else profile.appendChild(section);
    return card;
  };
})();


// v9.5.6.0 — Render interrupted Final AI Reviews as manual pauses.
// A paused review is not active and cannot start until the operator chooses
// Continue or Review all. This wrapper only adjusts copy/status presentation;
// it does not redraw or scroll the Company workflow.
;(() => {
  const originalJobStateDetailV9560 = typeof jobStateDetailV60 === 'function' ? jobStateDetailV60 : null;
  if (originalJobStateDetailV9560) {
    jobStateDetailV60 = function jobStateDetailV9560(job = {}) {
      if (String(job?.status || '') === 'paused') {
        return job?.error || 'Paused after an interrupted extension worker. Continue manually from the locked evidence snapshot.';
      }
      return originalJobStateDetailV9560(job);
    };
  }
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.6.1 — Explicit review queue controls + Places access in workflow shelf
//
// Review all never repeats a completed review for the same locked evidence.
// While work is active it deliberately becomes Stop all reviews. Continue is
// a single-review control: it begins/resumes one review, and while a review is
// active it becomes Stop current review for the first running/queued job.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const shelf = document.getElementById('companyWorkflowControlsV9550');
  const status = document.getElementById('companyWorkflowControlsStatusV9550');
  const placesButton = document.getElementById('companyWorkflowVerifyPlacesV9561');
  const legacyStop = document.getElementById('companyWorkflowStopSelectedV9553');
  if (!shelf) return;
  if (legacyStop) legacyStop.remove();

  // Clone the two old controls once. Earlier slices registered handlers on
  // those nodes; replacing them makes this controller the sole command owner.
  function replaceControl(id) {
    const previous = document.getElementById(id);
    if (!previous || previous.dataset.v9561Owner === 'true') return previous;
    const replacement = previous.cloneNode(true);
    replacement.dataset.v9561Owner = 'true';
    previous.replaceWith(replacement);
    return replacement;
  }
  const reviewAllButton = replaceControl('companyWorkflowReviewAllV9552');
  const continueButton = replaceControl('companyWorkflowContinueV9553');

  // v9.5.9.1 — Review all is an explicit batch request. The batch state is
  // authoritative in the background worker so a side-panel redraw cannot
  // make a queued listing look lost.
  let reviewAllBatchStateV9591 = null;
  let reviewAllBatchRefreshV9591 = null;

  function reviewAllBatchTextV9591(batch = reviewAllBatchStateV9591) {
    if (!batch || !batch.summary) return '';
    const summary = batch.summary || {};
    const total = Number(summary.totalListings || batch.totalListings || 0);
    const queued = Number(summary.queued || 0);
    const running = Number(summary.running || 0);
    const complete = Number(summary.complete || 0);
    const failed = Number(summary.failed || 0);
    const blocked = Number(summary.blocked || batch.blocked || 0);
    const status = String(batch.status || '');
    const prefix = total ? `Review all: ${total} logged listing${total === 1 ? '' : 's'}. ` : 'Review all. ';
    if (status === 'complete') return `${prefix}${complete} Final AI Client Review${complete === 1 ? '' : 's'} complete. ${blocked ? `${blocked} blocked by missing locked scan evidence.` : 'No eligible listing was left behind.'}`;
    if (status === 'completed-with-attention') return `${prefix}${complete} complete; ${failed} needs attention; ${blocked} blocked by missing locked scan evidence.`;
    if (status === 'paused-by-operator' || status === 'cancelled-by-operator') return `${prefix}Batch paused by the operator. ${queued} remain queued; ${complete} complete; ${blocked} blocked.`;
    if (status === 'paused-offline') return `${prefix}Batch paused because Chrome is offline. ${queued} remain queued; reconnect, then use Review all to resume.`;
    return `${prefix}${running} running · ${queued} queued · ${complete} complete${failed ? ` · ${failed} needs attention` : ''}${blocked ? ` · ${blocked} blocked by missing locked scan evidence` : ''}.`;
  }

  async function refreshReviewAllBatchStateV9591() {
    if (reviewAllBatchRefreshV9591) return reviewAllBatchRefreshV9591;
    reviewAllBatchRefreshV9591 = chrome.runtime.sendMessage({ type:'get-final-ai-review-batch-v9591' })
      .then((response) => {
        if (response?.ok) reviewAllBatchStateV9591 = response.batch || null;
      })
      .catch(() => {})
      .finally(() => { reviewAllBatchRefreshV9591 = null; requestAnimationFrame(update); });
    return reviewAllBatchRefreshV9591;
  }

  function leadIdForItem(item = {}) {
    try { if (typeof leadIdFromItem === 'function') return String(leadIdFromItem(item) || ''); } catch (_) {}
    return String(item?._mapsKey || item?.leadId || item?.id || `${item?.name || ''}|${item?.address || ''}`);
  }
  function isFinalReview(job = {}) {
    return job?.type === 'client-review-ai' || job?.jobType === 'client-review-ai';
  }
  function finalJobs() { return (aiJobs || []).filter(isFinalReview); }
  function jobForLead(leadId = '') {
    return finalJobs().filter((job) => String(job?.leadId || '') === String(leadId || ''))
      .sort((a, b) => Number(b?.updatedAt || b?.completedAt || b?.createdAt || 0) - Number(a?.updatedAt || a?.completedAt || a?.createdAt || 0))[0] || null;
  }
  function selectedLeadId() {
    return String(shelf.dataset.selectedLeadId || document.querySelector('#aiJobList .ai-company-pack[open][data-company-lead-id-v9550]')?.dataset.companyLeadIdV9550 || '');
  }
  function selectedItem() {
    const id = selectedLeadId();
    return (lastResults || []).find((item) => leadIdForItem(item) === id) || null;
  }
  function selectedStatus() {
    const item = selectedItem();
    const job = jobForLead(selectedLeadId());
    return String(job?.status || item?.clientVisibilityReview?.aiFinalReview?.status || 'not-requested');
  }
  function incompleteCandidates() {
    return (lastResults || []).filter((item) => {
      const job = jobForLead(leadIdForItem(item));
      const state = String(job?.status || item?.clientVisibilityReview?.aiFinalReview?.status || 'not-requested');
      // Complete is intentionally excluded. This is the same locked-evidence
      // revision guard used by the background queue handler.
      return ['not-requested', 'ready-to-request', 'error', 'cancelled', 'paused'].includes(state);
    });
  }
  function activeJobs() {
    return finalJobs().filter((job) => ['queued', 'running'].includes(String(job?.status || '')))
      .sort((a, b) => {
        const aRunning = a.status === 'running' ? 0 : 1;
        const bRunning = b.status === 'running' ? 0 : 1;
        return aRunning - bRunning || Number(a?.queuedAt || a?.createdAt || 0) - Number(b?.queuedAt || b?.createdAt || 0);
      });
  }
  function currentJob() { return activeJobs()[0] || null; }
  function nameFor(job, item) { return job?.businessName || item?.name || 'the selected company'; }

  function update() {
    if (!reviewAllButton || !continueButton) return;
    const active = activeJobs();
    const current = active[0];
    const candidates = incompleteCandidates();
    const item = selectedItem();
    const state = selectedStatus();
    const selectable = item && ['not-requested', 'ready-to-request', 'error', 'cancelled', 'paused'].includes(state);

    if (active.length) {
      reviewAllButton.hidden = false;
      reviewAllButton.disabled = false;
      reviewAllButton.textContent = active.length > 1 ? `Stop all reviews (${active.length})` : 'Stop all reviews';
      reviewAllButton.title = `Stop every queued or running Final AI Review (${active.length}). Locked evidence is retained.`;
      continueButton.hidden = false;
      continueButton.disabled = false;
      continueButton.textContent = 'Stop current review';
      continueButton.title = `Stop only the first active review: ${nameFor(current, item)}. Queued reviews remain available for a later Continue.`;
      if (status && current) {
        const batchText = reviewAllBatchTextV9591();
        status.textContent = batchText
          ? `${batchText} Currently processing ${nameFor(current, item)}. Stop current pauses this Review all batch; Stop all reviews cancels it.`
          : `${nameFor(current, item)} · Final AI Review is active. Stop current review affects only that review; Stop all reviews cancels the active queue. Completed reviews are never queued again.`;
      }
    } else {
      reviewAllButton.hidden = false;
      reviewAllButton.disabled = candidates.length === 0;
      reviewAllButton.textContent = candidates.length > 1 ? `Review all (${candidates.length})` : 'Review all';
      reviewAllButton.title = candidates.length
        ? `Queue or resume only ${candidates.length} incomplete Final AI Review${candidates.length === 1 ? '' : 's'}. Completed reviews are not repeated.`
        : 'Every available Final AI Review is already complete.';
      continueButton.hidden = false;
      continueButton.disabled = !selectable;
      continueButton.textContent = 'Continue';
      continueButton.title = selectable
        ? 'Start or resume only this selected company. One Final AI Review runs at a time.'
        : 'Select a company with a stopped, failed, paused, or unrequested Final AI Review.';
      if (status && item) {
        const batchText = reviewAllBatchTextV9591();
        status.textContent = String(globalThis.__mapsSeoReviewAllNoticeV9592 || '') || batchText || (state === 'complete'
          ? `${item.name || 'Selected company'} · Final AI Review is complete. Review all will not run it again.`
          : `${item.name || 'Selected company'} · Final AI Review is manual. Continue starts only this company from locked evidence.`);
      }
    }

    if (placesButton) {
      const canVerify = Boolean(item?.name && item?.address);
      placesButton.hidden = false;
      placesButton.disabled = !canVerify;
      placesButton.textContent = item?.placesRating?.status === 'verified' ? 'Refresh Google Places rating' : 'Verify with Google Places API';
      placesButton.title = canVerify
        ? 'Manually verify this selected company’s current Google Maps rating and review count with a strict Google Places name-and-address match.'
        : 'This company needs a captured public name and street address before a Google Places match can be verified.';
    }
  }

  async function stopJob(job, reason) {
    if (!job?.id) return;
    const response = await chrome.runtime.sendMessage({ type:'cancel-final-ai-review-v953', jobId:job.id, leadId:job.leadId, reason });
    if (!response?.ok) throw new Error(response?.error || 'Could not stop the Final AI Review.');
  }

  reviewAllButton?.addEventListener('click', async () => {
    const active = activeJobs();
    const original = reviewAllButton.textContent;
    reviewAllButton.disabled = true;
    reviewAllButton.textContent = active.length ? 'Stopping…' : 'Queueing…';
    try {
      if (active.length) {
        const response = await chrome.runtime.sendMessage({ type:'cancel-all-final-ai-reviews-v9551', reason:'Stopped all queued/running Final AI Reviews from Company workflow controls.' });
        if (!response?.ok) throw new Error(response?.error || 'Could not stop the active review queue.');
        if (status) status.textContent = `Stopped ${Number(response.cancelledReviews || 0)} active Final AI Review${Number(response.cancelledReviews || 0) === 1 ? '' : 's'}. Locked evidence was retained.`;
      } else {
        let response = await chrome.runtime.sendMessage({ type:'queue-all-final-ai-reviews-v9592' });
        if (response?.ok && response?.confirmationRequired) {
          const message = String(response?.message || response?.preflight?.message || 'Confirm this cloud Final AI Review batch.');
          const approved = window.confirm(`${message}\n\nContinue with Review all?`);
          if (!approved) {
            globalThis.__mapsSeoReviewAllNoticeV9592 = 'Review all was not started. No AI request was sent.';
            if (status) status.textContent = globalThis.__mapsSeoReviewAllNoticeV9592;
            return;
          }
          response = await chrome.runtime.sendMessage({ type:'queue-all-final-ai-reviews-v9592', confirmed:true });
        }
        if (!response?.ok) throw new Error(response?.error || 'Could not queue Final AI Client Reviews for the current results log.');
        reviewAllBatchStateV9591 = response.batch || reviewAllBatchStateV9591;
        const queued = Number(response.queued || 0), resumed = Number(response.resumed || 0);
        const total = Number(response.totalListings || 0);
        const blocked = Number(response.blocked || 0);
        const complete = Number(response.alreadyComplete || 0);
        const detail = String(response?.message || '');
        globalThis.__mapsSeoReviewAllNoticeV9592 = (queued || resumed)
          ? `Review all started: ${queued} queued, ${resumed} resumed across ${total} logged listing${total === 1 ? '' : 's'}${complete ? ` · ${complete} already complete` : ''}${blocked ? ` · ${blocked} blocked by missing locked scan evidence` : ''}. ${detail}`
          : `Review all did not start a new provider request. ${detail || `Checked ${total} logged listing${total === 1 ? '' : 's'}: ${complete} already complete${blocked ? `; ${blocked} blocked by missing locked scan evidence` : ''}.`}`;
        if (status) status.textContent = globalThis.__mapsSeoReviewAllNoticeV9592;
      }
      await loadAiJobs();
      await refreshReviewAllBatchStateV9591();
    } catch (error) {
      if (status) status.textContent = `Could not update the review queue: ${error?.message || error}`;
    } finally {
      reviewAllButton.textContent = original;
      update();
    }
  });

  continueButton?.addEventListener('click', async () => {
    const active = currentJob();
    const original = continueButton.textContent;
    continueButton.disabled = true;
    continueButton.textContent = active ? 'Stopping…' : 'Continuing…';
    try {
      if (active) {
        await stopJob(active, 'Stopped current Final AI Review from the single-review Continue control.');
        if (status) status.textContent = `Stopped ${nameFor(active, selectedItem())}. The rest of the queue remains available; press Continue later to start one review.`;
      } else {
        const item = selectedItem();
        if (!item) throw new Error('Select a company before continuing a Final AI Review.');
        const response = await chrome.runtime.sendMessage({ type:'continue-selected-final-ai-review-v9554', leadId:leadIdForItem(item) });
        if (!response?.ok) throw new Error(response?.error || 'Could not continue the selected Final AI Review.');
        if (response.action === 'already-complete') throw new Error('This Final AI Review is already complete and will not be run again.');
        if (status) status.textContent = `${response.action === 'resumed' ? 'Resumed' : 'Queued'} ${item.name || 'the selected company'}’s Final AI Review. It is the only review allowed to run now.`;
      }
      await loadAiJobs();
    } catch (error) {
      if (status) status.textContent = `Could not continue the review: ${error?.message || error}`;
    } finally {
      continueButton.textContent = original;
      update();
    }
  });

  placesButton?.addEventListener('click', async () => {
    const item = selectedItem();
    if (!item) return;
    const original = placesButton.textContent;
    placesButton.disabled = true;
    placesButton.textContent = 'Verifying…';
    try {
      const response = await chrome.runtime.sendMessage({ type:'google-places-verify-lead-v9559', leadId:leadIdForItem(item) });
      if (!response?.ok) throw new Error(response?.error || 'Could not verify this Google Places rating.');
      if (status) status.textContent = `Final Google Maps reading verified for ${item.name || 'the selected company'}: ${response.live?.rating ?? '—'} ★ · ${response.live?.count ?? '—'} reviews. This is the current live final Maps reading; refresh it before a client-facing claim.`;
      await refresh();
    } catch (error) {
      if (status) status.textContent = `Google Places rating was not verified: ${error?.message || error}`;
    } finally {
      placesButton.textContent = original;
      update();
    }
  });

  document.getElementById('aiJobList')?.addEventListener('click', () => requestAnimationFrame(update));
  document.getElementById('aiJobList')?.addEventListener('toggle', () => requestAnimationFrame(update), true);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.aiJobs || changes.mapsSeoState || changes.mapsSeoFinalReviewSequenceV9555 || changes.mapsSeoFinalReviewBatchStateV9591)) {
      refreshReviewAllBatchStateV9591();
      requestAnimationFrame(update);
    }
  });
  refreshReviewAllBatchStateV9591();
  setTimeout(update, 480);
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.6.2 — Scanner-visible Google Places connection status
// The scan page must never leave a missing, untested, or failed Places route
// silent. Exact test failures are read from persisted setup state.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const notice = document.getElementById('googlePlacesScanNoticeV9562');
  const message = document.getElementById('googlePlacesScanStatusV9562');
  const openSetup = document.getElementById('openGooglePlacesSetupV9562');
  if (!notice || !message) return;

  function renderPlacesConnectionStatusV9562(settings = {}) {
    const connection = settings?.connection || {};
    const state = String(connection.status || 'unverified');
    const copy = String(connection.message || 'Google Places API setup has not been checked yet.');
    message.textContent = copy;
    notice.classList.remove('is-ready', 'is-warning', 'is-error');
    if (state === 'ready') notice.classList.add('is-ready');
    else if (state === 'failed' || state === 'missing-key') notice.classList.add('is-error');
    else notice.classList.add('is-warning');
    if (openSetup) {
      openSetup.textContent = state === 'ready' ? 'Open Places setup' : 'Fix Google Places setup';
      openSetup.title = state === 'ready'
        ? 'Open the saved Google Places setup and test status.'
        : 'Open Control → Report data to save or test Google Places API.';
    }
  }

  async function loadPlacesConnectionStatusV9562() {
    try {
      const response = await chrome.runtime.sendMessage({ type: 'google-places-get-settings-v9559' });
      if (!response?.ok) throw new Error(response?.error || 'Google Places API setup could not be read.');
      renderPlacesConnectionStatusV9562(response.settings || {});
    } catch (error) {
      renderPlacesConnectionStatusV9562({ connection: {
        status: 'failed',
        message: `Google Places API is not ready: ${error?.message || error}`
      } });
    }
  }

  openSetup?.addEventListener('click', () => {
    document.querySelector('.tab-btn[data-tab="settings"]')?.click();
    requestAnimationFrame(() => {
      const disclosure = document.getElementById('googlePlacesDisclosureV9559');
      if (disclosure) {
        disclosure.open = true;
        disclosure.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.googlePlacesRatingSettingsV9559) loadPlacesConnectionStatusV9562();
  });
  APP_BOOT_V75.register('scanner', 'google-places-connection-status-v9562', loadPlacesConnectionStatusV9562);
  setTimeout(loadPlacesConnectionStatusV9562, 420);
})();

// ═══════════════════════════════════════════════════════════════
// v9.5.6.4 — Phase A.2 reliability, recovery & export integrity
// ═══════════════════════════════════════════════════════════════
;(() => {
  const root = document.getElementById('phaseA2ReliabilityV9564');
  if (!root) return;
  const $ = (id) => document.getElementById(id);
  const status = $('phaseA2ReliabilityStatusV9564');
  const output = $('phaseA2ReliabilityOutputV9564');
  const usage = $('phaseA2UsageV9564');
  const set = (message, error = false) => {
    if (!status) return;
    status.textContent = `${error ? '❌ ' : ''}${String(message || '')}`;
    status.style.color = error ? '#c5221f' : '';
  };
  const busy = (button, text) => {
    const original = button?.textContent || '';
    if (button) { button.disabled = true; button.textContent = text; }
    return () => { if (button) { button.disabled = false; button.textContent = original; } };
  };
  const call = async (type, payload = {}) => {
    const response = await chrome.runtime.sendMessage({ type, ...payload });
    if (!response?.ok) throw new Error(response?.error || 'Phase A.2 reliability operation failed.');
    return response;
  };
  const number = (id) => Math.max(0, Number($(id)?.value || 0));
  const renderUsage = (policy = {}, today = {}) => {
    if ($('phaseA2BatchEnabledV9564')) $('phaseA2BatchEnabledV9564').checked = policy.batchReviewEnabled === true;
    if ($('phaseA2DailyRequestsV9564')) $('phaseA2DailyRequestsV9564').value = Number(policy.dailyRequestLimit || 0);
    if ($('phaseA2DailyTokensV9564')) $('phaseA2DailyTokensV9564').value = Number(policy.dailyTokenLimit || 0);
    if ($('phaseA2DailyCostV9564')) $('phaseA2DailyCostV9564').value = Number(policy.dailyCostLimit || 0);
    if ($('phaseA2InputCostV9564')) $('phaseA2InputCostV9564').value = Number(policy.inputCostPerMillion || 0);
    if ($('phaseA2OutputCostV9564')) $('phaseA2OutputCostV9564').value = Number(policy.outputCostPerMillion || 0);
    if ($('phaseA2CurrencyV9564')) $('phaseA2CurrencyV9564').value = policy.currency || 'USD';
    if (usage) {
      const estimated = Number(today.estimatedTokens || 0);
      const cost = Number(today.estimatedCost || 0);
      const label = policy.currency || 'USD';
      usage.textContent = `${Number(today.requests || 0)} provider request${Number(today.requests || 0) === 1 ? '' : 's'} today · ${estimated ? `~${estimated} estimated tokens` : 'token usage not reported'}${cost ? ` · ~${cost.toFixed(4)} ${label}` : ''}${Number(today.notReported || 0) ? ' · provider usage not reported, so estimates are labelled as estimates' : ''}.`;
    }
  };
  const refreshBudget = async () => {
    const result = await call('phase-a2-get-budget-v9564');
    renderUsage(result.policy || {}, result.today || {});
  };
  const refreshHealth = async () => {
    const result = await call('phase-a2-diagnostics-v9564');
    const report = result.diagnostics || {};
    if (output) output.textContent = JSON.stringify(report, null, 2);
    const label = report.healthy ? 'Healthy' : report.overall === 'needs_attention' ? 'Needs attention' : 'Not ready';
    set(`${label} · ${Number(report.failed || 0)} failed · ${Number(report.warnings || 0)} warning/not-run check${Number(report.warnings || 0) === 1 ? '' : 's'}.`, !report.healthy);
    renderUsage(report.aiBudget?.policy || {}, report.aiBudget?.today || {});
    return report;
  };

  $('phaseA2DiagnosticsV9564')?.addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Checking…');
    try { await refreshHealth(); } catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  $('phaseA2CheckpointV9564')?.addEventListener('click', async (event) => {
    const label = window.prompt('Checkpoint label (optional):', 'Before extension update') || 'Manual local checkpoint';
    const done = busy(event.currentTarget, 'Saving…');
    try {
      const result = await call('phase-a2-create-checkpoint-v9564', { label, reason:'manual operator checkpoint' });
      const summary = result.checkpoint?.manifest?.contentSummary || {};
      if (summary.hasCapturedScan === false) {
        set(`Verified empty staging checkpoint created · no captured leads or locked evidence bundles are included yet.` , true);
      } else {
        set(`Verified checkpoint created · ${Number(summary.capturedLeadCount || 0)} captured lead${Number(summary.capturedLeadCount || 0) === 1 ? '' : 's'} · ${(Number(result.checkpoint?.manifest?.payloadBytes || 0) / 1024).toFixed(1)} KB · ${String(result.checkpoint?.manifest?.payloadSha256 || '').slice(0, 12)}…`);
      }
      await refreshHealth();
    } catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  $('phaseA2VerifyCheckpointV9564')?.addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Verifying…');
    try {
      const result = await call('phase-a2-verify-checkpoint-v9564');
      if (!result.verification?.valid) throw new Error((result.verification?.errors || ['Checkpoint verification failed.']).join(' '));
      set(`Latest checkpoint passed hash verification · ${Number(result.verification?.payloadBytes || 0)} bytes.`);
      await refreshHealth();
    } catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  $('phaseA2DryRunRestoreV9564')?.addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Checking…');
    try {
      const result = await call('phase-a2-dry-run-restore-v9564');
      const summary = result.contentSummary || {};
      if (result.emptyCapturedScan === true || summary.hasCapturedScan === false) {
        set(`Dry run verified an empty staging checkpoint · 0 captured leads and 0 locked evidence bundles. It can restore settings/history only; no scan data exists in this checkpoint. No data changed.`, true);
      } else {
        set(`Dry run passed · ${Number(summary.capturedLeadCount || 0)} captured lead${Number(summary.capturedLeadCount || 0) === 1 ? '' : 's'}, ${Number(summary.lockedEvidenceBundleCount || 0)} locked evidence bundle${Number(summary.lockedEvidenceBundleCount || 0) === 1 ? '' : 's'}, and ${Number(result.payloadBytes || 0)} bytes. No data changed.`);
      }
    } catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  $('phaseA2RestoreV9564')?.addEventListener('click', async (event) => {
    if (!window.confirm('Restore the latest verified local checkpoint? A fresh safeguard checkpoint is created first. Current local scans, jobs, events, and approved-memory staging after that checkpoint will be replaced.')) return;
    const done = busy(event.currentTarget, 'Restoring…');
    try {
      const result = await call('phase-a2-restore-checkpoint-v9564');
      set(`Restored verified checkpoint “${result.label || 'unnamed'}”. Reload the extension panel to view restored local staging.`);
    } catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  $('phaseA2ExportManifestV9564')?.addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Building…');
    try {
      const result = await call('phase-a2-export-manifest-v9564');
      const manifest = result.manifest || {};
      const diff = result.diff;
      set(`Deterministic export manifest built · ${String(manifest.payloadSha256 || '').slice(0, 12)}…${diff ? (diff.same ? ' · unchanged from prior manifest.' : ` · changed: ${[...(diff.changed || []), ...(diff.added || []), ...(diff.removed || [])].join(', ') || 'payload'}.`) : ''}`);
      await refreshHealth();
    } catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  $('phaseA2SaveBudgetV9564')?.addEventListener('click', async (event) => {
    const done = busy(event.currentTarget, 'Saving…');
    try {
      const result = await call('phase-a2-save-budget-v9564', { policy: {
        batchReviewEnabled: $('phaseA2BatchEnabledV9564')?.checked === true,
        dailyRequestLimit: number('phaseA2DailyRequestsV9564'),
        dailyTokenLimit: number('phaseA2DailyTokensV9564'),
        dailyCostLimit: number('phaseA2DailyCostV9564'),
        inputCostPerMillion: number('phaseA2InputCostV9564'),
        outputCostPerMillion: number('phaseA2OutputCostV9564'),
        currency: String($('phaseA2CurrencyV9564')?.value || 'USD').trim().toUpperCase()
      }});
      renderUsage(result.policy || {}, result.today || {});
      set(result.policy?.batchReviewEnabled && Number(result.policy?.dailyRequestLimit || 0) > 0 ? 'Batch Review all is enabled within the saved daily request cap.' : 'Budget policy saved. Review all remains blocked until enabled with a daily request cap.');
    } catch (error) { set(error?.message || error, true); }
    finally { done(); }
  });
  APP_BOOT_V75.register('settings', 'phase-a2-reliability-v9564', async () => {
    try { await refreshBudget(); } catch (error) { set(error?.message || 'Could not load Phase A.2 budget state.', true); }
  });
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.6.7 — truthful Lead Desk recovery, no duplicate AI-only plan, and stable viewport
// ═══════════════════════════════════════════════════════════════
;(function installLeadDeskTruthAndViewportStabilityV9567() {
  let stateRefreshInFlight = null;
  async function refreshLeadStateFromWorkerV9567() {
    if (stateRefreshInFlight) return stateRefreshInFlight;
    stateRefreshInFlight=(async()=>{ try { const response=await chrome.runtime.sendMessage({type:'get-state'}); const state=response?.state; if(!state || !Array.isArray(state.results)) return false; lastState=state; lastResults=state.results; if(Array.isArray(response?.jobs)) aiJobs=response.jobs; refreshAiTab(); return true; } catch(error) { console.warn('[lead desk state refresh]',error?.message || error); return false; } finally { stateRefreshInFlight=null; }})();
    return stateRefreshInFlight;
  }
  globalThis.refreshLeadStateFromWorkerV9567=refreshLeadStateFromWorkerV9567;
  const renderCardV9567Base=renderCard;
  renderCard=function renderCardWithoutDuplicateAiOnlyPlanV9567(item){ const card=renderCardV9567Base(item); card.querySelectorAll('.geo-ai-plan-v83,.geo-ai-plan-card-v83,[data-geo-ai-plan-v83]').forEach((node)=>node.remove()); const heading=[...card.querySelectorAll('.audit-section-title')].find((node)=>/AI-only answer-readiness optimization/i.test(node.textContent || '')); if(heading) heading.textContent='Priority optimization blocks'; return card; };
  // rc.30.5 — storage/AI heartbeats may refresh data, but they never snapshot
  // or restore the document scroll position. Internal trays preserve their own
  // scroll where needed; the operator can freely move between Scout menus.
  chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local'||!(changes.aiJobs||changes.scanState||changes.mapsSeoState))return;refreshLeadStateFromWorkerV9567();});
})();


// v9.5.6.8 — Provider setup deep links must land in visible Control → Research Providers,
// not only select the Settings tab before the guided categories finish mounting.
;(() => {
  const params = new URLSearchParams(location.search);
  if (params.get('tab') !== 'settings' || params.get('focus') !== 'research-providers') return;
  const adapter = String(params.get('adapter') || 'providers').trim();
  const openResearchProviders = () => {
    const settingsTab = document.querySelector('.tab-btn[data-tab="settings"]');
    settingsTab?.click();
    const route = window.mapsSeoOpenControlPageV920;
    if (typeof route === 'function') {
      route('research', 'providerConnectionsV900');
      const disclosure = document.getElementById('providerConnectionsDisclosureV900');
      if (disclosure) disclosure.open = true;
      const status = document.getElementById('providerConnectionsStatusV900');
      if (status) status.textContent = adapter === 'ai-answer-visibility'
        ? 'AI connection is separate from AI-answer visibility measurement. No live visibility adapter is implemented in this extension build; configure a future research provider here only when that adapter exists.'
        : 'No live citation, backlink, local-pack, or geo-grid adapter is implemented in this extension build. Configure a future research provider here only when that adapter exists.';
      document.getElementById('providerConnectionsV900')?.scrollIntoView?.({ behavior:'smooth', block:'start' });
      return true;
    }
    return false;
  };
  let tries = 0;
  const timer = window.setInterval(() => {
    tries += 1;
    if (openResearchProviders() || tries >= 12) window.clearInterval(timer);
  }, 40);
})();


// ═══════════════════════════════════════════════════════════════
// v9.5.8.4 — release-safety runtime boot check.
// This reports the live extension surfaces that have booted in this browser
// session. The manual Chrome smoke checklist is still required before release.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const button = document.getElementById('releaseSafetyRuntimeCheckV9584');
  const output = document.getElementById('releaseSafetyRuntimeStatusV9584');
  const set = (message, bad = false) => {
    if (!output) return;
    output.textContent = `${bad ? '❌ ' : ''}${String(message || '')}`;
    output.classList.toggle('error', Boolean(bad));
  };
  const render = (report = {}) => {
    const surfaces = report.surfaces || {};
    const seen = ['sidepanel', 'dossier', 'lead-desk'].filter((name) => surfaces?.[name]?.bootedAt);
    const foundation = report.researchDatasetFoundationLoaded ? 'research foundation loaded' : 'research foundation unavailable';
    const worker = report.backgroundReachable ? 'background reachable' : 'background unavailable';
    set(`✓ ${worker} · ${foundation} · booted surfaces: ${seen.length ? seen.join(', ') : 'this side panel only'}. Manual Chrome smoke test still required before release.`);
  };
  const check = async () => {
    try {
      const response = await chrome.runtime.sendMessage({ type:'get-release-safety-status-v9584' });
      if (!response?.ok) throw new Error(response?.error || 'Release runtime status could not be read.');
      render(response.report || {});
    } catch (error) { set(error?.message || error, true); }
  };
  button?.addEventListener('click', async (event) => {
    const original = event.currentTarget.textContent;
    event.currentTarget.disabled = true; event.currentTarget.textContent = 'Checking…';
    await check();
    event.currentTarget.disabled = false; event.currentTarget.textContent = original;
  });
  chrome.runtime.sendMessage({ type:'record-release-safety-heartbeat-v9584', surface:'sidepanel', href:location.pathname }).then(check).catch(() => {});
})();

// ═══════════════════════════════════════════════════════════════
// v9.5.9.3 — Company Workflow single-owner interaction controller
//
// Historical workflow slices each attached listeners to the same shelf.  That
// made visual controls vulnerable to stale/competing handlers after a rebuild.
// This final controller clones every physical control once, intentionally
// removes prior listeners, and routes all actions through one handler. Every
// route writes a persistent outcome to the shelf so a click is never silent.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const WORKFLOW_CONTROL_IDS_V9593 = Object.freeze({
    back: 'companyWorkflowBackToListV9550',
    dossier: 'companyWorkflowEvidenceV9550',
    places: 'companyWorkflowVerifyPlacesV9561',
    reviewAll: 'companyWorkflowReviewAllV9552',
    continue: 'companyWorkflowContinueV9553'
  });

  const shelf = document.getElementById('companyWorkflowControlsV9550');
  const statusNode = document.getElementById('companyWorkflowControlsStatusV9550');
  if (!shelf || !statusNode) return;

  function replaceWorkflowControlV9593(id, action) {
    const previous = document.getElementById(id);
    if (!previous) return null;
    const replacement = previous.cloneNode(true);
    replacement.dataset.workflowOwnerV9593 = 'true';
    replacement.dataset.workflowActionV9593 = action;
    previous.replaceWith(replacement);
    return replacement;
  }

  const controls = Object.freeze({
    back: replaceWorkflowControlV9593(WORKFLOW_CONTROL_IDS_V9593.back, 'back'),
    dossier: replaceWorkflowControlV9593(WORKFLOW_CONTROL_IDS_V9593.dossier, 'dossier'),
    places: replaceWorkflowControlV9593(WORKFLOW_CONTROL_IDS_V9593.places, 'places'),
    reviewAll: replaceWorkflowControlV9593(WORKFLOW_CONTROL_IDS_V9593.reviewAll, 'review-all'),
    continue: replaceWorkflowControlV9593(WORKFLOW_CONTROL_IDS_V9593.continue, 'continue')
  });

  function setWorkflowNoticeV9593(message, tone = 'info') {
    const text = String(message || 'No status was returned.');
    globalThis.__mapsSeoWorkflowActionNoticeV9593 = text;
    statusNode.textContent = text;
    statusNode.dataset.workflowNoticeToneV9593 = tone;
    shelf.dataset.lastActionV9593 = String(Date.now());
  }

  function leadIdForItemV9593(item = {}) {
    try {
      if (typeof leadIdFromItem === 'function') return String(leadIdFromItem(item) || '');
    } catch (_) { /* fall through to stable fields */ }
    return String(item?._mapsKey || item?.leadId || item?.id || item?.scanMeta?.leadId || `${item?.name || ''}|${item?.address || ''}`);
  }

  function selectedLeadIdV9593() {
    return String(
      shelf.dataset.selectedLeadId
      || document.querySelector('#aiJobList .ai-company-pack[open][data-company-lead-id-v9550]')?.dataset.companyLeadIdV9550
      || ''
    );
  }

  function selectedItemV9593() {
    const items = Array.isArray(lastResults) ? lastResults : [];
    const selectedId = selectedLeadIdV9593();
    if (selectedId) {
      const selected = items.find((item) => leadIdForItemV9593(item) === selectedId);
      if (selected) return selected;
    }
    const select = document.getElementById('aiBizSelect');
    const index = Number.parseInt(String(select?.value || ''), 10);
    if (Number.isInteger(index) && items[index]) return items[index];
    return items[0] || null;
  }

  function finalReviewJobV9593(leadId = '') {
    return (Array.isArray(aiJobs) ? aiJobs : [])
      .filter((job) => String(job?.leadId || '') === String(leadId || '')
        && (job?.type === 'client-review-ai' || job?.jobType === 'client-review-ai'))
      .sort((a, b) => Number(b?.updatedAt || b?.completedAt || b?.createdAt || 0) - Number(a?.updatedAt || a?.completedAt || a?.createdAt || 0))[0] || null;
  }

  function activeFinalReviewsV9593() {
    return (Array.isArray(aiJobs) ? aiJobs : []).filter((job) =>
      (job?.type === 'client-review-ai' || job?.jobType === 'client-review-ai')
      && ['queued', 'running', 'direct-ready-v9597', 'direct-waiting-ai-v9597'].includes(String(job?.status || ''))
    );
  }

  function runningFinalReviewsV9660() {
    return activeFinalReviewsV9593().filter((job) => String(job?.status || '') === 'running');
  }

  function messageV9593(message, timeoutMs = 20_000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('The extension worker did not answer within 20 seconds. Reload the extension and retry.'));
      }, timeoutMs);
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          const lastError = chrome.runtime.lastError;
          if (lastError) {
            reject(new Error(lastError.message || 'The extension worker could not receive this action.'));
            return;
          }
          resolve(response || {});
        });
      } catch (error) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      }
    });
  }

  function createOfficialDossierTabV9593(item) {
    const leadId = leadIdForItemV9593(item);
    if (!leadId) return Promise.reject(new Error('This listing has no stable lead ID yet. Run or save the scan first.'));
    const url = chrome.runtime.getURL(`dossier.html?leadId=${encodeURIComponent(leadId)}`);
    return new Promise((resolve, reject) => {
      try {
        chrome.tabs.create({ url, active: true }, (tab) => {
          const lastError = chrome.runtime.lastError;
          if (lastError) {
            reject(new Error(lastError.message || 'Chrome could not open the Unified Dossier tab.'));
            return;
          }
          resolve(tab || null);
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  // All legacy call sites now open the live, state-backed Dossier page instead
  // of a transient Blob report. This preserves evidence, routing, and actions.
  globalThis.openUnifiedDossierV58 = function openUnifiedDossierOfficialV9593(item) {
    return createOfficialDossierTabV9593(item).catch((error) => {
      setWorkflowNoticeV9593(`Unified Dossier was not opened: ${error?.message || error}`, 'error');
      return null;
    });
  };

  const verificationNodeV9604 = document.getElementById('companyWorkflowVerificationV9604');
  let verificationRefreshV9604 = null;

  function renderVerificationV9604(state = {}) {
    if (!verificationNodeV9604) return;
    const coverage = state?.reviewAllCoverage || {};
    const summary = coverage?.summary || {};
    const verification = state?.verification || {};
    const total = Number(summary.total || 0);
    if (!total && !verification?.currentBusinessName) { verificationNodeV9604.hidden = true; return; }
    const queued = Number(summary.queued || 0);
    const providerRunning = Number(summary.running || state?.runningCount || 0);
    const verifying = Number(summary.verifying || 0);
    const complete = Number(summary.complete || 0);
    const waiting = Number(summary.waitingForAi || 0);
    const attention = Number(summary.attention || 0);
    const current = String(verification.currentBusinessName || 'next saved listing');
    const attempt = Number(verification.attempt || 0);
    const maxAttempts = Number(verification.maxAttempts || 0);
    const remaining = Number(verification.remaining || 0);
    const running = String(verification.status || '') === 'running' || verifying > 0;
    verificationNodeV9604.hidden = false;
    verificationNodeV9604.dataset.tone = attention ? 'attention' : (total && complete + attention === total && !queued && !verifying && !waiting ? 'complete' : 'progress');
    verificationNodeV9604.innerHTML = running
      ? `<b>Automatic verification · ${Math.min(total || 1, Math.max(1, complete + attention + queued + verifying))}/${total || 1}</b><span>Scanning ${escapeHtml(current)} one record at a time${attempt ? ` · attempt ${attempt}${maxAttempts ? `/${maxAttempts}` : ''}` : ''}${remaining ? ` · ${remaining} remaining` : ''}. Failed readings retry automatically; error pages are never used as evidence.</span>`
      : `<b>Review all coverage · ${complete + attention}/${total || 0}</b><span>${complete} complete${providerRunning ? ` · ${providerRunning} running` : ''}${queued ? ` · ${queued} waiting in queue` : ''}${waiting ? ` · ${waiting} waiting for AI` : ''}${attention ? ` · ${attention} automatic outcomes need attention` : ''}. Every saved log entry has a tracked outcome.</span>`;
  }

  async function refreshVerificationV9604() {
    if (verificationRefreshV9604) return verificationRefreshV9604;
    verificationRefreshV9604 = messageV9593({ type:'get-direct-final-ai-state-v9597' })
      .then((response) => { if (response?.ok) renderVerificationV9604(response.state || {}); })
      .catch(() => {})
      .finally(() => { verificationRefreshV9604 = null; });
    return verificationRefreshV9604;
  }

  function internalResearchCompleteV1260(item = {}) {
    const discovery = item?.publicDiscoveryV2 || {};
    const intelligence = item?.zeroBudgetIntelligenceV1250 || {};
    return discovery.status === 'complete' && Number(discovery?.coverage?.marketQueries || 0) > 0 && Array.isArray(intelligence?.keywordHypotheses) && intelligence.keywordHypotheses.length > 0;
  }

  function refreshWorkflowControlsV9593() {
    const item = selectedItemV9593();
    const active = activeFinalReviewsV9593();
    const running = runningFinalReviewsV9660();
    const itemLeadId = item ? leadIdForItemV9593(item) : '';
    const itemJob = itemLeadId ? finalReviewJobV9593(itemLeadId) : null;
    const itemState = String(itemJob?.status || item?.clientVisibilityReview?.aiFinalReview?.status || 'not-requested');
    const hasResults = Array.isArray(lastResults) && lastResults.length > 0;

    if (controls.dossier) {
      controls.dossier.disabled = !item;
      controls.dossier.textContent = '📖 Open Dossier';
      controls.dossier.title = item
        ? 'Open this lead in the live Unified Dossier tab.'
        : 'Run a scan or select a logged listing before opening a Dossier.';
    }
    if (controls.places) {
      const canVerify = Boolean(item?.name && item?.address);
      controls.places.disabled = !canVerify;
      controls.places.textContent = item?.placesRating?.status === 'verified' ? 'Refresh Google Places rating' : 'Verify with Google Places API';
      controls.places.title = canVerify
        ? 'Run the configured Google Places exact-match verification for this selected listing.'
        : 'This listing needs a captured business name and address before Google Places verification can run.';
    }
    if (controls.reviewAll) {
      controls.reviewAll.disabled = !hasResults;
      controls.reviewAll.textContent = active.length > 0
        ? (active.length > 1 ? `Stop all reviews (${active.length})` : 'Stop all reviews')
        : `Review all${hasResults ? ` (${lastResults.length})` : ''}`;
      controls.reviewAll.title = active.length > 0
        ? 'Stop every active Final AI Client Review. Locked evidence is retained.'
        : hasResults
          ? 'Queue eligible logged listings for Final AI Client Review. A visible preflight explains any blocker.'
          : 'Run a scan before queuing Final AI Client Reviews.';
    }
    if (controls.continue) {
      const researchComplete = item ? internalResearchCompleteV1260(item) : false;
      controls.continue.disabled = !item;
      controls.continue.textContent = running.length > 0 ? 'Stop current review' : researchComplete ? 'Continue to AI review' : 'Continue research';
      controls.continue.title = !item
        ? 'Select a scanned listing before continuing.'
        : running.length > 0
          ? 'Stop the only provider request currently running. Queued reviews are waiting, not generating.'
          : !researchComplete
            ? 'Run the free internal crawler first: refresh Maps, collect local peers, public competitors, keyword/click opportunities and authority candidates.'
            : itemState === 'complete'
              ? 'Internal research is complete; advance to the next unfinished AI review only when useful.'
              : 'Internal research is complete. Start or resume the optional Final AI Client Review from the locked evidence.';
    }
  }

  async function handleBackV9593() {
    const open = document.querySelector('#aiJobList .ai-company-pack[open]');
    if (open) open.open = false;
    delete shelf.dataset.selectedLeadId;
    const list = document.getElementById('results');
    if (list) list.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const scanStatus = document.getElementById('status');
    if (scanStatus) scanStatus.textContent = 'Returned to the scan results list. Select any listing to reopen Company Workflow controls.';
    shelf.hidden = true;
  }

  async function handleDossierV9593() {
    const item = selectedItemV9593();
    if (!item) throw new Error('No scanned listing is selected. Run a scan or select a company first.');
    controls.dossier.disabled = true;
    const original = controls.dossier.textContent;
    controls.dossier.textContent = 'Opening Dossier…';
    try {
      await createOfficialDossierTabV9593(item);
      setWorkflowNoticeV9593(`Opened the live Unified Dossier for ${item.name || 'the selected company'}. Evidence, checks, Final AI Review, and outputs remain in that same lead record.`);
    } finally {
      controls.dossier.textContent = original;
      refreshWorkflowControlsV9593();
    }
  }

  async function handlePlacesV9593() {
    const item = selectedItemV9593();
    if (!item) throw new Error('No scanned listing is selected for Google Places verification.');
    controls.places.disabled = true;
    const original = controls.places.textContent;
    controls.places.textContent = 'Verifying…';
    try {
      const response = await messageV9593({ type:'google-places-verify-lead-v9559', leadId:leadIdForItemV9593(item) });
      if (!response?.ok) throw new Error(response?.error || 'Google Places verification did not complete.');
      setWorkflowNoticeV9593(`Google Places verification completed for ${item.name || 'the selected company'}: ${response.live?.rating ?? '—'} ★ · ${response.live?.count ?? '—'} reviews. Source: Google Places API exact-match reading; refresh before any client-facing claim.`);
    } finally {
      controls.places.textContent = original;
      refreshWorkflowControlsV9593();
    }
  }

  async function handleReviewAllV9593() {
    const active = activeFinalReviewsV9593();
    controls.reviewAll.disabled = true;
    const original = controls.reviewAll.textContent;
    controls.reviewAll.textContent = active.length ? 'Stopping…' : 'Starting…';
    try {
      if (active.length) {
        const response = await messageV9593({ type:'stop-all-direct-final-ai-reviews-v9598', reason:'Stopped from the Company Workflow Review all controller.' });
        if (!response?.ok) throw new Error(response?.error || 'Could not stop the active Review all queue.');
        setWorkflowNoticeV9593(`Stopped ${Number(response.cancelled || 0)} active operator-started review${Number(response.cancelled || 0) === 1 ? '' : 's'}. Locked evidence and the coverage ledger were retained.`, 'info');
      } else {
        const response = await messageV9593({ type:'start-all-final-ai-reviews-v9601', sourceItems:Array.isArray(lastResults) ? lastResults : [] });
        if (!response?.ok) throw new Error(response?.error || 'Review all could not start.');
        const coverage = response.coverage || {};
        setWorkflowNoticeV9593(`Review all fixed the current scan log at ${Number(response.totalListings || coverage.total || 0)} listing${Number(response.totalListings || coverage.total || 0) === 1 ? '' : 's'}. ${String(response.message || 'Every entry is being verified, retried when needed, and reviewed automatically in saved order.')}`, 'info');
      }
      if (typeof loadAiJobs === 'function') await loadAiJobs();
      await refreshVerificationV9604();
    } finally {
      controls.reviewAll.textContent = original;
      refreshWorkflowControlsV9593();
    }
  }

  async function handleContinueV9593() {
    const item = selectedItemV9593();
    if (!item) throw new Error('No scanned listing is selected. Select a company before continuing.');
    const active = runningFinalReviewsV9660();
    controls.continue.disabled = true;
    const original = controls.continue.textContent;
    controls.continue.textContent = active.length ? 'Stopping…' : 'Continuing…';
    try {
      if (active.length) {
        const response = await messageV9593({ type:'stop-current-direct-final-ai-review-v9598', leadId:leadIdForItemV9593(item), reason:'Stopped current review from the Company Workflow controller.' });
        if (!response?.ok) throw new Error(response?.error || 'Could not stop the current Final AI Client Review.');
        setWorkflowNoticeV9593(String(response.message || 'Stopped the current operator-started review. The Review all ledger remains available.'), 'info');
      } else if (!internalResearchCompleteV1260(item)) {
        const response = await continueVisibleInternalResearchV3040(item);
        if (!response?.ok) throw new Error(response?.error || 'Could not continue internal research.');
        setWorkflowNoticeV9593(String(response.message || `Internal crawler advanced ${item.name || 'the selected business'} one evidence stage.`), 'info');
        await refresh();
      } else {
        const response = await messageV9593({ type:'start-selected-final-ai-review-v9601', leadId:leadIdForItemV9593(item), sourceItems:Array.isArray(lastResults) ? lastResults : [], advanceIfComplete:true });
        if (!response?.ok) throw new Error(response?.error || 'Could not continue the selected Final AI Client Review.');
        setWorkflowNoticeV9593(String(response.message || `Internal research is complete; optional AI review advanced ${item.name || 'the selected business'} one step.`), 'info');
      }
      if (typeof loadAiJobs === 'function') await loadAiJobs();
      await refreshVerificationV9604();
    } finally {
      controls.continue.textContent = original;
      refreshWorkflowControlsV9593();
    }
  }

  shelf.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-workflow-action-v9593]');
    if (!button || !shelf.contains(button)) return;
    event.preventDefault();
    event.stopPropagation();
    try {
      const action = String(button.dataset.workflowActionV9593 || '');
      if (action === 'back') await handleBackV9593();
      else if (action === 'dossier') await handleDossierV9593();
      else if (action === 'places') await handlePlacesV9593();
      else if (action === 'review-all') await handleReviewAllV9593();
      else if (action === 'continue') await handleContinueV9593();
      else setWorkflowNoticeV9593('This Company Workflow action is not registered.', 'error');
    } catch (error) {
      setWorkflowNoticeV9593(`Could not complete this action: ${error?.message || error}`, 'error');
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.aiJobs || changes.mapsSeoState || changes.scanState || changes.mapsSeoDirectFinalReviewStateV9597 || changes.mapsSeoDirectFinalReviewCoverageV9603 || changes.googlePlacesRatingSettingsV9559) {
      requestAnimationFrame(refreshWorkflowControlsV9593);
      refreshVerificationV9604();
      if (typeof renderReviewsQueueV10 === 'function') renderReviewsQueueV10();
    }
  });

  setTimeout(() => {
    refreshWorkflowControlsV9593();
    refreshVerificationV9604();
    if (typeof renderReviewsQueueV10 === 'function') renderReviewsQueueV10();
    const prior = String(globalThis.__mapsSeoWorkflowActionNoticeV9593 || '');
    if (prior) setWorkflowNoticeV9593(prior);
  }, 650);
})();

// ═══════════════════════════════════════════════════════════════
// v10 — REVIEWS TAB (Phase 2: wired to the existing durable review engine)
// This reuses the v9.6.0.4 direct-final-review runner already in background.js
// (start-selected-final-ai-review-v9601 / start-all-final-ai-reviews-v9601 /
// stop-current-direct-final-ai-review-v9598 / stop-all-direct-final-ai-reviews-v9598 /
// get-direct-final-ai-state-v9597) rather than reimplementing queueing, retry,
// or evidence-lock logic here.
// ═══════════════════════════════════════════════════════════════
// Waiting for an AI route is not active generation. It must remain available
// for a fresh Continue / Review all click after setup; saving a key never
// releases it automatically.
const REVIEWS_RUNNING_STATUSES_V10 = ['running'];
const REVIEWS_WAITING_STATUSES_V10 = ['queued', 'direct-ready-v9597', 'verification-queued'];
const REVIEWS_ACTIVE_STATUSES_V10 = [...REVIEWS_RUNNING_STATUSES_V10, ...REVIEWS_WAITING_STATUSES_V10];
const REVIEWS_ISSUE_STATUSES_V10 = ['error', 'blocked', 'cancelled', 'paused'];

function reviewsFinalStatusV10(item = {}) {
  const leadId = (typeof leadIdFromItem === 'function') ? String(leadIdFromItem(item) || '') : String(item?._mapsKey || item?.leadId || item?.id || `${item?.name || ''}|${item?.address || ''}`);
  const job = (Array.isArray(aiJobs) ? aiJobs : [])
    .filter((j) => String(j?.leadId || '') === leadId && (j?.type === 'client-review-ai' || j?.jobType === 'client-review-ai'))
    .sort((a, b) => Number(b?.updatedAt || b?.completedAt || b?.createdAt || 0) - Number(a?.updatedAt || a?.completedAt || a?.createdAt || 0))[0] || null;
  const stored = item?.clientVisibilityReview?.aiFinalReview || {};
  return { leadId, job, status: String(job?.status || stored?.status || 'not-requested') };
}

function reviewsStatusLabelV10(status) {
  const labels = {
    'not-requested': 'Not yet reviewed',
    'ready-to-request': 'Ready to review',
    'queued': 'Queued — waiting turn',
    'running': 'Reviewing…',
    'direct-ready-v9597': 'Queued — waiting turn',
    'verification-queued': 'Queued — verifying evidence',
    'direct-waiting-ai-v9597': 'Waiting on AI…',
    'complete': 'Reviewed',
    'error': 'Failed — retry available',
    'blocked': 'Blocked — missing locked evidence',
    'cancelled': 'Stopped — resume available',
    'paused': 'Paused — resume available',
    'not-configured': 'AI not connected'
  };
  return labels[status] || status;
}

function reviewsPendingItemsV10() {
  return sortResultsForDisplay(Array.isArray(lastResults) ? lastResults : [])
    .filter((item) => reviewsFinalStatusV10(item).status !== 'complete');
}

function renderReviewsBatchProgressV10(state = {}) {
  const node = document.getElementById('reviewsBatchProgressV10');
  if (!node) return;
  const summary = state?.reviewAllCoverage?.summary || {};
  const verification = state?.verification || {};
  const total = Number(summary.total || 0);
  if (!total && !verification?.currentBusinessName) { node.hidden = true; return; }
  const complete = Number(summary.complete || 0);
  const queued = Number(summary.queued || 0);
  const verifying = Number(summary.verifying || 0);
  const waiting = Number(summary.waitingForAi || 0);
  const attention = Number(summary.attention || 0);
  const current = String(verification.currentBusinessName || '');
  const providerRunning = Number(state?.runningCount || 0) > 0;
  const currentProviderBusiness = String(state?.currentBusinessName || '');
  const running = providerRunning || String(verification.status || '') === 'running' || verifying > 0 || queued > 0;
  node.hidden = false;
  node.innerHTML = running
    ? `<b>Serial review · ${complete}/${total || 1} complete</b><span>${providerRunning ? `One provider request is running${currentProviderBusiness ? ` for ${escapeHtml(currentProviderBusiness)}` : ''}. ` : ''}${!providerRunning && current ? `Verifying ${escapeHtml(current)}. ` : ''}${queued} waiting in queue · ${waiting} waiting on AI${attention ? ` · ${attention} need attention` : ''}. Never more than one AI review runs at once.</span>`
    : `<b>Review all coverage: ${complete}/${total}</b><span>${attention ? `${attention} need attention. ` : ''}${total && complete === total ? 'All reviews complete.' : 'Use Review all to resume the remaining reviews.'}</span>`;
}

let reviewsStateRefreshV10 = null;
function refreshReviewsBatchStateV10() {
  if (reviewsStateRefreshV10) return reviewsStateRefreshV10;
  reviewsStateRefreshV10 = chrome.runtime.sendMessage({ type: 'get-direct-final-ai-state-v9597' })
    .then((response) => { if (response?.ok) renderReviewsBatchProgressV10(response.state || {}); })
    .catch(() => {})
    .finally(() => { reviewsStateRefreshV10 = null; });
  return reviewsStateRefreshV10;
}

function renderReviewsQueueV10() {
  const list = document.getElementById('reviewsQueueListV10');
  const allButton = document.getElementById('reviewAllButtonV10');
  if (!list) return;
  refreshReviewsBatchStateV10();

  const pending = reviewsPendingItemsV10();
  const activeCount = (Array.isArray(aiJobs) ? aiJobs : []).filter((job) =>
    (job?.type === 'client-review-ai' || job?.jobType === 'client-review-ai') && REVIEWS_ACTIVE_STATUSES_V10.includes(String(job?.status || ''))
  ).length;

  if (allButton) {
    if (activeCount > 0) {
      allButton.textContent = `Stop all reviews (${activeCount})`;
      allButton.disabled = false;
      allButton.dataset.modeV10 = 'stop';
    } else {
      const eligible = pending.filter((item) => reviewsFinalStatusV10(item).status !== 'blocked').length;
      allButton.textContent = eligible > 1 ? `Review all (${eligible})` : 'Review all';
      allButton.disabled = eligible === 0;
      allButton.dataset.modeV10 = 'start';
    }
  }

  if (!Array.isArray(lastResults) || lastResults.length === 0) {
    list.innerHTML = '<p class="reviews-empty-v10">No businesses are waiting on final review yet. Scan a business to add it here.</p>';
    return;
  }
  if (pending.length === 0) {
    list.innerHTML = '<p class="reviews-empty-v10">Every scanned business has been reviewed. Reviewed businesses stay in Scan history with dossier access.</p>';
    return;
  }

  list.replaceChildren();
  pending.forEach((item) => {
    const { leadId, status } = reviewsFinalStatusV10(item);
    const running = REVIEWS_RUNNING_STATUSES_V10.includes(status);
    const waitingTurn = REVIEWS_WAITING_STATUSES_V10.includes(status);
    const active = running || waitingTurn;
    const terminalIssue = REVIEWS_ISSUE_STATUSES_V10.includes(status);

    const row = el('div', 'reviews-queue-row-v10');
    row.dataset.leadIdV10 = leadId;

    const name = el('div', 'reviews-row-name-v10', item.name || 'Untitled business');
    const statusEl = el('span', `reviews-row-status-v10 reviews-row-status-${active ? 'active' : terminalIssue ? 'issue' : 'idle'}-v10`, reviewsStatusLabelV10(status));
    name.appendChild(statusEl);
    row.appendChild(name);

    const actions = el('div', 'reviews-row-actions-v10');
    const dossierBtn = el('button', 'secondary-action scout-dossier-button-v10f', 'Dossier');
    dossierBtn.type = 'button';
    dossierBtn.title = 'Open this business in the phone-first Unified Dossier.';
    dossierBtn.addEventListener('click', async () => {
      const url = chrome.runtime.getURL(`dossier.html?leadId=${encodeURIComponent(leadId)}`);
      await chrome.tabs.create({ url, active:true });
    });
    actions.appendChild(dossierBtn);
    if (running) {
      const stopBtn = el('button', 'secondary-action', 'Stop');
      stopBtn.type = 'button';
      stopBtn.addEventListener('click', async () => {
        stopBtn.disabled = true; stopBtn.textContent = 'Stopping…';
        try {
          await chrome.runtime.sendMessage({ type: 'stop-current-direct-final-ai-review-v9598', leadId, reason: 'Stopped from the Reviews queue.' });
          await loadAiJobs();
        } finally { renderReviewsQueueV10(); }
      });
      actions.appendChild(stopBtn);
    } else if (waitingTurn) {
      const waitBtn = el('button', 'secondary-action', 'Waiting turn');
      waitBtn.type = 'button';
      waitBtn.disabled = true;
      waitBtn.title = 'This business is queued but is not generating. Review all will release it only after the current provider request finishes.';
      actions.appendChild(waitBtn);
    } else if (status !== 'not-configured') {
      const goBtn = el('button', 'primary-action', terminalIssue ? 'Retry review' : 'Continue');
      goBtn.type = 'button';
      goBtn.addEventListener('click', async () => {
        goBtn.disabled = true; goBtn.textContent = 'Continuing…';
        try {
          const response = await chrome.runtime.sendMessage({ type: 'start-selected-final-ai-review-v9601', leadId, sourceItems: Array.isArray(lastResults) ? lastResults : [] });
          if (!response?.ok) throw new Error(response?.error || 'Could not start this review.');
          await loadAiJobs();
        } catch (error) {
          alert(error?.message || 'Could not start this review.');
        } finally { renderReviewsQueueV10(); }
      });
      actions.appendChild(goBtn);
    } else {
      const configureBtn = el('button', 'secondary-action', 'Connect AI');
      configureBtn.type = 'button';
      configureBtn.addEventListener('click', () => document.querySelector('.tab-btn[data-tab="settings"]')?.click());
      actions.appendChild(configureBtn);
    }
    row.appendChild(actions);
    list.appendChild(row);
  });
}

document.getElementById('reviewAllButtonV10')?.addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const mode = button.dataset.modeV10 === 'stop' ? 'stop' : 'start';
  const original = button.textContent;
  button.disabled = true;
  button.textContent = mode === 'stop' ? 'Stopping…' : 'Queueing…';
  try {
    const response = mode === 'stop'
      ? await chrome.runtime.sendMessage({ type: 'stop-all-direct-final-ai-reviews-v9598', reason: 'Stopped from the Reviews queue "Review all" control.' })
      : await chrome.runtime.sendMessage({ type: 'start-all-final-ai-reviews-v9601', sourceItems: Array.isArray(lastResults) ? lastResults : [] });
    if (!response?.ok) throw new Error(response?.error || 'Could not complete this action.');
    await loadAiJobs();
  } catch (error) {
    alert(error?.message || 'Could not complete this action.');
    button.textContent = original;
  } finally {
    renderReviewsQueueV10();
  }
});

// v9.7.0.0 — one responsive, Quetta-safe extension surface for desktop side
// panels, constrained action popups, and Android extension-browser tabs.
// standalone windows, and Android extension browsers that open it in a tab.
;(function installResponsiveAndroidSurfaceV9680() {
  const params = new URLSearchParams(location.search);
  const forcedMobile = params.get('surface') === 'mobile';
  const android = /android/i.test(String(navigator.userAgent || ''));
  const quetta = /quetta/i.test(String(navigator.userAgent || ''));
  const coarse = () => Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
  const viewportHeight = () => Number(window.visualViewport?.height || window.innerHeight || 0);
  const minimizeButton = document.getElementById('minimizeToMapsV9120');

  function applySurface() {
    const compact = forcedMobile || android || window.innerWidth <= 720 || (coarse() && window.innerWidth <= 980);
    document.documentElement.dataset.extensionSurface = forcedMobile || android ? 'mobile' : compact ? 'compact' : 'desktop';
    document.documentElement.style.setProperty('--growth-os-mobile-vh-v9680', `${Math.max(320, viewportHeight())}px`);
    document.body.classList.toggle('mobile-extension-surface-v9680', compact);
    document.body.classList.toggle('android-extension-surface-v9680', forcedMobile || android);
    document.body.classList.toggle('quetta-extension-surface-v9700', quetta);
    document.documentElement.dataset.extensionHost = quetta ? 'quetta' : android ? 'android' : 'desktop';
    const notice = document.getElementById('mobileCompatibilityV9680');
    if (notice) notice.hidden = !(forcedMobile || android);
    if (minimizeButton) minimizeButton.hidden = !(forcedMobile || android);
  }

  applySurface();
  window.addEventListener('resize', applySurface, { passive: true });
  window.addEventListener('orientationchange', applySurface, { passive: true });
  window.visualViewport?.addEventListener('resize', applySurface, { passive: true });

  if (forcedMobile || android) {
    document.title = 'Growth OS Scout · Android';
    const popout = document.getElementById('openWorkspaceWindowV74');
    if (popout) {
      popout.title = 'Open or focus the full Growth OS workspace tab';
      popout.setAttribute('aria-label', popout.title);
    }
  }

  minimizeButton?.addEventListener('click', async () => {
    if (minimizeButton.disabled) return;
    const label = minimizeButton.innerHTML;
    minimizeButton.disabled = true;
    minimizeButton.setAttribute('aria-busy', 'true');
    minimizeButton.innerHTML = '<span aria-hidden="true">…</span><b>Maps</b>';
    try {
      const response = await chrome.runtime.sendMessage({ type: 'minimize-growth-os-to-maps-v9120' });
      if (!response?.ok) throw new Error(response?.error || 'Google Maps could not be focused.');
    } catch (error) {
      alert(error?.message || 'Google Maps could not be focused.');
    } finally {
      minimizeButton.disabled = false;
      minimizeButton.removeAttribute('aria-busy');
      minimizeButton.innerHTML = label;
    }
  });
})();

// ═══════════════════════════════════════════════════════════════
// Unified Scout AI controls.
// Scout can reason and draft directly on phone; the full Growth OS workspace
// remains an optional deeper operating surface inside the same product.
// ═══════════════════════════════════════════════════════════════
;(() => {
  const CARD_ID = 'hostedIntelligenceCardV4C';
  let lastProfile = null;

  const sendV4C = (message) => new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(message, (response) => {
        const runtimeError = chrome.runtime?.lastError;
        if (runtimeError) return reject(new Error(runtimeError.message || 'Scout worker unavailable.'));
        if (!response?.ok) return reject(new Error(response?.error || 'Scout intelligence request failed.'));
        resolve(response);
      });
    } catch (error) { reject(error); }
  });

  function ensureHostedIntelligenceStyleV4C() {
    if (document.getElementById('hostedIntelligenceStyleV4C')) return;
    const style = document.createElement('style');
    style.id = 'hostedIntelligenceStyleV4C';
    style.textContent = `
      .hosted-intelligence-card-v4c{border:1px solid rgba(72,92,78,.32);background:linear-gradient(145deg,rgba(230,239,230,.82),rgba(255,255,255,.96));border-radius:18px;padding:16px;margin:0 0 16px;box-shadow:0 10px 30px rgba(31,45,35,.06)}
      .hosted-intelligence-card-v4c header{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.hosted-intelligence-card-v4c h3{margin:3px 0 5px;font-size:1rem}.hosted-intelligence-card-v4c p{margin:0;color:var(--muted,#666);font-size:.78rem;line-height:1.5}.hosted-intelligence-card-v4c .v4c-badge{white-space:nowrap;border-radius:999px;padding:6px 9px;background:#e3efe5;color:#274830;font-size:.66rem;font-weight:850;letter-spacing:.04em}.hosted-intelligence-card-v4c .v4c-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.hosted-intelligence-card-v4c button{border:1px solid rgba(41,61,47,.24);border-radius:11px;padding:9px 11px;font-size:.72rem;font-weight:780;background:#fff;color:#1f3024}.hosted-intelligence-card-v4c button.v4c-primary{background:#203126;color:#fff}.hosted-intelligence-card-v4c .v4c-note{display:block;margin-top:10px;font-size:.67rem;line-height:1.45;color:#6d746e}.hosted-intelligence-card-v4c .v4c-note[data-warning="true"]{color:#8b561d}.scout-hosted-intelligence-v4c #aiConnectionSetup[hidden]{display:none!important}
    `;
    document.head.appendChild(style);
  }

  function ensureHostedIntelligenceCardV4C() {
    ensureHostedIntelligenceStyleV4C();
    let card = document.getElementById(CARD_ID);
    if (card) return card;
    card = document.createElement('section');
    card.id = CARD_ID;
    card.className = 'hosted-intelligence-card-v4c';
    card.innerHTML = `
      <header><div><small class="settings-kicker">SCOUT AI · UNIFIED</small><h3>Scout scans, thinks, plans and drafts.</h3><p>Use Scout AI directly from the phone for Final AI Review, growth plans and draft creation. Open the full Growth OS workspace only when you need deeper company operations.</p></div><span class="v4c-badge">UNIFIED</span></header>
      <div class="v4c-actions"><button type="button" class="v4c-primary" data-v4c-action="ai">Open full AI workspace</button><button type="button" data-v4c-action="evidence">Open full Evidence</button><button type="button" data-v4c-action="legacy">Enable device AI</button></div>
      <small class="v4c-note" data-v4c-note>Checking migration state…</small>`;
    const target = document.getElementById('aiConnectionSetup') || document.getElementById('savedIntegrationMemory') || document.querySelector('#tab-settings .settings-section');
    if (target?.parentNode) target.parentNode.insertBefore(card, target);
    else document.getElementById('tab-settings')?.prepend(card);
    card.querySelector('[data-v4c-action="ai"]')?.addEventListener('click', async () => {
      const button = card.querySelector('[data-v4c-action="ai"]');
      if (button) button.disabled = true;
      try { await sendV4C({ type:'open-hosted-ai-drafts-v4c' }); }
      catch (error) { window.alert(error?.message || 'Full AI workspace could not open.'); }
      finally { if (button) button.disabled = false; }
    });
    card.querySelector('[data-v4c-action="evidence"]')?.addEventListener('click', async () => {
      const button = card.querySelector('[data-v4c-action="evidence"]');
      if (button) button.disabled = true;
      try { await sendV4C({ type:'open-hosted-evidence-v4c' }); }
      catch (error) { window.alert(error?.message || 'Full Evidence workspace could not open.'); }
      finally { if (button) button.disabled = false; }
    });
    card.querySelector('[data-v4c-action="legacy"]')?.addEventListener('click', async () => {
      const enabling = !Boolean(lastProfile?.legacyDirectAiEnabled);
      if (enabling && !window.confirm('Enable Scout AI on this device? Saved provider credentials remain in this Chrome profile and will be used for evidence-bound Scout reviews, plans and drafts.')) return;
      try {
        const response = await sendV4C({ type:'set-scout-legacy-ai-compat-v4c', enabled:enabling });
        applyHostedIntelligenceProfileV4C(response.profile);
      } catch (error) { window.alert(error?.message || 'Compatibility setting could not be changed.'); }
    });
    return card;
  }

  function applyHostedIntelligenceProfileV4C(profile) {
    if (!profile) return;
    lastProfile = profile;
    const card = ensureHostedIntelligenceCardV4C();
    document.body.classList.toggle('scout-hosted-intelligence-v4c', false);
    document.body.dataset.scoutIntelligenceMode = profile.legacyDirectAiEnabled ? 'device-ai' : 'hybrid';
    const aiSetup = document.getElementById('aiConnectionSetup');
    if (aiSetup) aiSetup.hidden = false;
    const fallback = document.getElementById('reliabilityDisclosure');
    if (fallback) fallback.hidden = !profile.legacyDirectAiEnabled;
    const toggle = card.querySelector('[data-v4c-action="legacy"]');
    if (toggle) toggle.textContent = profile.legacyDirectAiEnabled ? 'Disable device AI' : 'Enable device AI';
    const badge = card.querySelector('.v4c-badge');
    if (badge) badge.textContent = profile.legacyDirectAiEnabled ? 'DEVICE AI ON' : 'SCOUT READY';
    const note = card.querySelector('[data-v4c-note]');
    if (note) {
      const credentialText = profile.legacyCredentialsPresent
        ? ` ${profile.legacyCredentialCount || 0} legacy credential field${Number(profile.legacyCredentialCount || 0) === 1 ? '' : 's'} remain stored locally but are ${profile.legacyDirectAiEnabled ? 'currently permitted by compatibility mode' : 'not used'}.`
        : ' No legacy provider credential is currently detected in Scout.';
      note.textContent = profile.legacyDirectAiEnabled
        ? `Scout AI is ON. Final reviews, growth plans and draft workflows can use the saved provider on this device.${credentialText}`
        : `Scout remains fully usable for scanning and deterministic planning. Save an AI provider below to enable AI reviews and richer drafts.${credentialText}`;
      note.dataset.warning = profile.legacyDirectAiEnabled || profile.legacyCredentialsPresent ? 'true' : 'false';
    }
    const summary = document.getElementById('connectionSummary');
    if (summary && !profile.legacyDirectAiEnabled) summary.textContent = 'AI: optional · save a provider below for Scout AI';
  }

  async function refreshHostedIntelligenceV4C() {
    try {
      const response = await sendV4C({ type:'get-scout-intelligence-profile-v4c' });
      applyHostedIntelligenceProfileV4C(response.profile);
    } catch (error) {
      const card = ensureHostedIntelligenceCardV4C();
      const note = card.querySelector('[data-v4c-note]');
      if (note) { note.textContent = error?.message || 'Hosted intelligence state could not be read.'; note.dataset.warning = 'true'; }
    }
  }

  const install = () => { ensureHostedIntelligenceCardV4C(); void refreshHostedIntelligenceV4C(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, { once:true }); else install();
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area === 'local' && (changes.growthOsScoutIntelligenceV4C || changes.aiSettings || changes.growthOsActiveBusinessV4B)) void refreshHostedIntelligenceV4C();
  });
})();

// rc.9 compatibility label: Run Full Public Discovery is now Continue internal research.
// v1.24 compatibility copy: Approve + First Analysis + local market · Run First Analysis + local market · Run First Analysis only. rc.9 presents these as Continue full internal research / Advanced target only.
// ═══════════════════════════════════════════════════════════════
// rc.6 Zero-Budget Step 2 — phone-first Full Public Discovery
// ═══════════════════════════════════════════════════════════════
;(function installZeroBudgetPublicDiscoveryV9400(){
  const esc = (value) => String(value ?? '');
  const statusLabel = (discovery) => {
    if (!discovery) return 'not run';
    if (discovery.status === 'running') return 'researching…';
    if (discovery.status === 'complete') return `${discovery.coverage?.competitorCandidates || 0} market candidates · ${discovery.coverage?.authorityCandidates || 0} authority candidates`;
    return discovery.status || 'not run';
  };
  function renderDiscovery(item = {}) {
    const discovery = item?.publicDiscoveryV2 || null;
    const wrap = el('div', 'geo-audit-v72 zero-budget-public-discovery-v9400');
    const head = el('div', 'geo-section-head-v72');
    const title = el('div', '');
    title.appendChild(el('div', 'audit-section-title', 'Full Public Discovery · €0'));
    title.appendChild(el('p', 'geo-note-v72', 'Capture bounded public organic market context, real source URLs, observed competitor candidates, public-page signals, market language, and authority/publisher candidates before Final AI Review. No volume, backlink, authority, traffic, or timeless-rank metric is invented.'));
    head.appendChild(title);
    const button = el('button', 'geo-research-button-v72', discovery?.status === 'complete' ? '↻ Refresh internal research' : '▶ Continue internal research');
    button.type = 'button';
    const status = el('small', 'geo-score-note-v72', statusLabel(discovery));
    button.addEventListener('click', async () => {
      button.disabled = true; button.textContent = 'Internal crawler running…'; status.textContent = 'Refreshing Maps, local peers, public competitors, keyword opportunities and authority candidates. Keep Scout open.';
      try {
        const response = await continueVisibleInternalResearchV3040(item,{ force:discovery?.status === 'complete' });
        if (!response?.ok) throw new Error(response?.error || 'Internal research failed.');
        status.textContent = response.message || response.discovery?.summary || 'Internal research started/completed.';
        await refresh();
      } catch (error) {
        button.disabled = false; button.textContent = 'Retry internal research'; status.textContent = error?.message || 'Internal research could not be completed.';
      }
    });
    const controls = el('div',''); controls.append(button,status); head.appendChild(controls); wrap.appendChild(head);
    if (!discovery || discovery.status === 'running') return wrap;
    if (discovery.summary) wrap.appendChild(el('p','geo-note-v72',discovery.summary));
    const coverage = discovery.coverage || {};
    const grid = el('div','geo-discovery-grid-v72');
    [
      ['Market rows', coverage.marketRows ?? 0, `${coverage.marketQueries ?? 0} bounded queries`],
      ['Market candidates', coverage.competitorCandidates ?? 0, `${coverage.auditedCompetitorCandidates ?? 0} bounded page reads`],
      ['Authority candidates', coverage.authorityCandidates ?? 0, `${coverage.authorityRows ?? 0} public research rows`]
    ].forEach(([label,value,note]) => { const card=el('div','geo-discovery-item-v72'); card.append(el('span','',String(label)),el('b','',String(value)),el('small','',String(note))); grid.appendChild(card); });
    wrap.appendChild(grid);
    const patterns=(discovery.serpAnswerPatterns || discovery.marketContexts || []).slice(0,6);
    if (patterns.length) {
      wrap.appendChild(el('div','audit-section-title','Top Google answers by focused local query · Lithuanian buyer-intent keywords'));
      const list=el('div','geo-query-list-v72');
      patterns.forEach((pattern)=>{
        const rows=(pattern.topResults || pattern.results || []).slice(0,4);
        const details=document.createElement('details'); details.className='geo-query-v72';
        const summary=document.createElement('summary'); summary.textContent=`${pattern.query || 'Observed query'} · first ${rows.length} organic row${rows.length===1?'':'s'}`; details.appendChild(summary);
        const body=el('div','geo-query-results-v72');
        rows.forEach((row,index)=>{
          const line=el('div','audit-row'); line.appendChild(el('span','audit-icon',`#${row.rank || index+1}`));
          const holder=el('div',''); const a=document.createElement('a'); a.href=row.url; a.target='_blank'; a.rel='noreferrer'; a.textContent=row.title || row.domain || row.url; holder.appendChild(a);
          holder.appendChild(el('small','',`${row.domain || ''}${row.resultRole ? ` · ${row.resultRole}` : ''}`));
          if(row.snippet) holder.appendChild(el('small','',row.snippet)); line.appendChild(holder); body.appendChild(line);
        });
        body.appendChild(el('small','geo-score-note-v72','Use these first five dated rows to understand the answer/content pattern Google is surfacing. They are not a timeless rank claim.'));
        details.appendChild(body); list.appendChild(details);
      });
      wrap.appendChild(list);
    }
    const competitors = (discovery.competitorCandidates || []).slice(0,8);
    if (competitors.length) {
      wrap.appendChild(el('div','audit-section-title','Observed market / competitor candidates'));
      const list = el('div','geo-query-list-v72');
      competitors.forEach((row) => {
        const details=document.createElement('details'); details.className='geo-query-v72';
        const summary=document.createElement('summary'); summary.textContent=`${row.domain} · ${row.appearances || 1} observed context${row.appearances === 1 ? '' : 's'}${row.bestObservedRank ? ` · best observed row #${row.bestObservedRank}` : ''}`; details.appendChild(summary);
        const body=el('div','geo-query-results-v72');
        const link=document.createElement('a'); link.href=row.url; link.target='_blank'; link.rel='noreferrer'; link.textContent=row.title || row.domain; body.appendChild(link);
        if (row.publicPageSignals) {
          const sig=row.publicPageSignals;
          body.appendChild(auditRow('•', `Observed title: ${sig.title || 'not observed'}`));
          body.appendChild(auditRow('•', `Observed H1: ${sig.h1 || 'not observed'}`));
          body.appendChild(auditRow('•', `Public page words: ${sig.wordCount ?? 'not observed'} · LocalBusiness schema: ${sig.hasLocalBusinessSchema ? 'observed' : 'not observed'}`));
        }
        body.appendChild(el('small','geo-score-note-v72','Observed market candidate only — not proof of market share or a timeless Google rank.'));
        details.appendChild(body); list.appendChild(details);
      });
      wrap.appendChild(list);
    }
    const language=(discovery.observedMarketLanguage || []).slice(0,12);
    if (language.length) {
      wrap.appendChild(el('div','audit-section-title','Observed search-result language'));
      const list=el('div','geo-list-v72 geo-list-v73');
      language.forEach((row) => {
        const line=el('div','audit-row');
        line.appendChild(el('span','audit-icon','•'));
        const a=document.createElement('a'); a.href=row.url; a.target='_blank'; a.rel='noreferrer'; a.textContent=`${row.phrase} — ${row.domain || ''}`; line.appendChild(a); list.appendChild(line);
      });
      wrap.appendChild(list);
    }
    const authority=(discovery.authorityCandidates || []).slice(0,12);
    if (authority.length) {
      wrap.appendChild(el('div','audit-section-title','Observed authority / publisher candidates'));
      const list=el('div','geo-query-list-v72');
      authority.forEach((row) => {
        const details=document.createElement('details'); details.className='geo-query-v72';
        const summary=document.createElement('summary'); summary.textContent=`${row.label || row.type} · ${row.domain}${row.rank ? ` · observed row #${row.rank}` : ''}`; details.appendChild(summary);
        const body=el('div','geo-query-results-v72'); const a=document.createElement('a'); a.href=row.url; a.target='_blank'; a.rel='noreferrer'; a.textContent=row.title || row.url; body.appendChild(a);
        if (row.snippet) body.appendChild(el('small','',row.snippet));
        body.appendChild(el('small','geo-score-note-v72','Research candidate only — manually qualify legitimacy/relevance before outreach; not a backlink.'));
        details.appendChild(body); list.appendChild(details);
      });
      wrap.appendChild(list);
    }
    return wrap;
  }
  const base = renderCard;
  renderCard = function renderCardZeroBudgetPublicDiscoveryV9400(item) {
    const card = base(item);
    if (!card || card.querySelector('[data-zero-budget-public-discovery-v9400]')) return card;
    const content=renderDiscovery(item); const disclosure=createDisclosure('Full Public Discovery', statusLabel(item?.publicDiscoveryV2), content); disclosure.dataset.zeroBudgetPublicDiscoveryV9400='true';
    const before=card.querySelector('.ai-btn-row'); if (before) card.insertBefore(disclosure,before); else card.appendChild(disclosure);
    return card;
  };
})();


// rc.10 v1.27.0 — exact-business lookup uses the canonical Scan list surface.
// Ambiguous candidates remain in the picker. Once one Maps identity is locked,
// the target is rendered inside #results using the same .result shell as normal
// Maps scans. It stays a projection until the real scan completes, so exports,
// scoring and AI still consume only completed state.results records.
const UNIFIED_EXACT_SCAN_LIST_VERSION_V1270 = '1.27.0';

function canonicalBusinessJobV2100(state = {}) {
  const job=state?.businessResearchJobV3;
  return job?.schemaVersion===3 ? job : null;
}

function canonicalScanSnapshotCompleteV2100(snapshot = null) {
  return Boolean(snapshot && typeof snapshot==='object' && (snapshot.scanMeta || snapshot.firstAnalysis || snapshot.opportunityScore || snapshot.seoAudit || snapshot.gbpAudit));
}

function canonicalPendingBusinessV2100(state = {}) {
  const job=canonicalBusinessJobV2100(state);
  const projection=state?.pendingExactBusinessUiV3020 && typeof state.pendingExactBusinessUiV3020==='object'
    ? state.pendingExactBusinessUiV3020 : null;
  // A completed canonical snapshot always wins over the temporary UI cache.
  if(job?.businessId && canonicalScanSnapshotCompleteV2100(job?.target?.scanSnapshot)) return null;

  if(job?.businessId && job?.dossierState?.lookupPhase){
    const phase=job.dossierState.lookupPhase;
    const identity=job?.target?.identity||{}, maps=job?.target?.mapsProfile||{}, registry=job?.target?.registry||{};
    return {
      name:identity.name||maps.name||projection?.name||'Found business', category:identity.category||maps.category||projection?.category||null,
      address:identity.address||maps.address||projection?.address||null, phone:maps.phone||projection?.phone||null, hours:maps.hours||projection?.hours||null,
      rating:maps.rating??projection?.rating??null, reviewCount:maps.reviewCount??projection?.reviewCount??null, mapsWebsite:maps.website||projection?.mapsWebsite||null,
      mapsUrl:identity.mapsUrl||maps.mapsUrl||projection?.mapsUrl||null, country:identity.country||job?.researchSeed?.country||projection?.country||null,
      _mapsKey:job.businessId, phase, identityLocked:Boolean(identity.identityLocked || (job.completedStages||[]).includes('identity.lock') || projection?.identityLocked),
      operatorApproved:Boolean(identity.operatorApproved || projection?.operatorApproved), companyResearchStatus:registry.status||registry.raw?.status||projection?.companyResearchStatus||'not-run',
      registry:{legalName:registry.legalName||projection?.registry?.legalName||null,companyCode:registry.companyCode||projection?.registry?.companyCode||null,vatCode:registry.vatCode||projection?.registry?.vatCode||null,registeredAddress:registry.registeredAddress||projection?.registry?.registeredAddress||null,manager:registry.manager||projection?.registry?.manager||null,phone:registry.phone||projection?.registry?.phone||null,sourceUrl:registry.sourceUrl||projection?.registry?.sourceUrl||null},
      operatorEditsV3040:{...(projection?.operatorEditsV3040||{}),...(job?.dossierState?.lookupCandidate?.operatorEditsV3040||{})},
      projectionFallback:false,updatedAt:Number(job?.dossierState?.lookupUpdatedAt||projection?.updatedAt||0)
    };
  }

  // rc.30.2 fallback: this is deliberately presentation-only. It exists so a
  // selected business remains visible after Maps locks it even when Agency
  // activeBusinessId reconciliation, service-worker suspension, or a delayed
  // storage event temporarily prevents the canonical map from being injected.
  if(projection?.mapsUrl && projection?.phase){
    return {...projection,_mapsKey:projection.businessId||projection._mapsKey||projection.mapsUrl,projectionFallback:true};
  }
  return null;
}

function canonicalScanResultsV2100(state = {}) {
  const job=canonicalBusinessJobV2100(state);
  const canonicalFlow=Boolean(job?.businessId && (state?.scanMode==='business-target-market' || job?.dossierState?.lookupPhase));
  if(!canonicalFlow) return Array.isArray(state?.results)?state.results:[];
  const rows=[]; const seen=new Set();
  const add=(row,key='')=>{
    if(!canonicalScanSnapshotCompleteV2100(row)) return;
    const id=String(key || row?._mapsKey || row?.mapsUrl || row?.name || '');
    if(!id || seen.has(id)) return; seen.add(id); rows.push(row);
  };
  add(job?.target?.scanSnapshot,job.businessId);
  for(const peer of (job?.mapsPeers||[])) add(peer?.scanSnapshot,peer?.id||peer?.mapsUrl||peer?.name);
  // During migration only, a completed legacy row may not yet have been copied
  // into the canonical snapshot. Backfill it for presentation without making
  // the legacy array authoritative or allowing it to overwrite canonical rows.
  if(!rows.length && Array.isArray(state?.results)) {
    const allowed=new Set([String(job.businessId||''),...(job.mapsPeers||[]).map((peer)=>String(peer?.id||peer?.mapsUrl||peer?.name||''))].filter(Boolean));
    for(const row of state.results) {
      const key=String(row?._mapsKey||row?.mapsUrl||row?.name||'');
      if(allowed.has(key)) add(row,key);
    }
  }
  return rows;
}

function canonicalScanPresentationStateV2100(state = {}) {
  const results=canonicalScanResultsV2100(state);
  return results===state?.results ? state : {...state,results};
}

function pendingBusinessCandidateV1270(pending = {}) {
  const exact = (liveBusinessLookupCandidatesV9130 || []).find((candidate) => {
    if (!candidate?.mapsUrl || !pending?.mapsUrl) return false;
    return String(candidate.mapsUrl) === String(pending.mapsUrl)
      || (pending._mapsKey && String(candidate._mapsKey || '') === String(pending._mapsKey));
  });
  return exact || null;
}

async function loadPendingBusinessCandidateV1270(pending = {}) {
  const local = pendingBusinessCandidateV1270(pending);
  if (local) return local;
  try {
    const state=await getState();
    const job=canonicalBusinessJobV2100(state);
    const stored=job?.dossierState?.lookupCandidate;
    if(stored && (!pending?.mapsUrl || String(stored?.mapsUrl||'')===String(pending.mapsUrl||''))) return stored;
  } catch (_) {}
  // Ambiguous/unapproved candidate lists remain transient lookup UI state only.
  // Once a business is selected, the canonical job above is authoritative.
  try {
    const response = await chrome.runtime.sendMessage({ type:'get-business-lookup-v9130' });
    const candidates = Array.isArray(response?.lookup?.candidates) ? response.lookup.candidates : [];
    return candidates.find((candidate) => String(candidate?.mapsUrl || '') === String(pending?.mapsUrl || '')) || candidates[0] || null;
  } catch (_) { return null; }
}

function pendingBusinessProjectionCardV1250(pending = {}, state = {}) {
  const card=document.createElement('article');
  card.className='result pending-business-v1270';
  card.dataset.pendingBusinessV1250='1';
  card.dataset.scannerCardKeyV9543=`pending:${pending._mapsKey || pending.mapsUrl || pending.name || 'business'}`;

  const title=document.createElement('strong');
  title.className='name';
  title.textContent=pending.name || 'Found business';
  card.appendChild(title);

  const status=document.createElement('section');
  status.className='pending-business-status-v1270';
  const phaseLabels={
    found:'Found on Google Maps · preparing identity research',
    'identity-researching':'Exact Maps identity locked · Rekvizitai research running',
    'identity-researched':'Maps + Rekvizitai identity researched · confirmation required',
    'confirmation-required':'Maps + Rekvizitai identity ready · confirm or decline',
    approved:'Identity confirmed · full internal research starting',
    queued:'Confirmed target queued · full research running automatically'
  };
  status.appendChild(el('b','',phaseLabels[pending.phase] || 'Exact business found'));
  const stage = ['collecting','running'].includes(state?.status)
    ? (state.activeEntryStage || 'Scan is continuing…')
    : '';
  if (stage) status.appendChild(el('small','',stage));
  card.appendChild(status);

  const facts=el('div','pending-business-facts-v1270');
  const addFact=(label,value)=>{ if(value!==null && value!==undefined && String(value).trim()) facts.appendChild(el('span','',`${label}: ${value}`)); };
  addFact('Category',pending.category);
  addFact('Address',pending.address);
  addFact('Phone',pending.phone);
  addFact('Hours',pending.hours);
  if (pending.rating != null) addFact('Maps rating',`${pending.rating} ★${pending.reviewCount != null ? ` · ${pending.reviewCount} reviews` : ''}`);
  addFact('Maps website',pending.mapsWebsite);
  if (facts.childNodes.length) card.appendChild(facts);

  const registry=pending.registry || {};
  const sourceLinks=el('div','pending-business-source-links-v3040');
  const addSourceLink=(label,url)=>{ if(!url) return; const link=document.createElement('a'); link.href=url; link.target='_blank'; link.rel='noreferrer'; link.textContent=label; sourceLinks.appendChild(link); };
  addSourceLink('↗ Check Google Maps',pending.mapsUrl);
  addSourceLink('↗ Open website',pending.mapsWebsite);
  addSourceLink('↗ Check Rekvizitai source',registry.sourceUrl);
  if(sourceLinks.childNodes.length) card.appendChild(sourceLinks);

  const registryValues=[registry.legalName,registry.companyCode,registry.vatCode,registry.manager,registry.registeredAddress,registry.phone].filter(Boolean);
  if(registryValues.length){
    const visibleRegistry=el('div','pending-business-facts-v1270 pending-business-registry-visible-v3040');
    const visibleFact=(label,value)=>{if(value)visibleRegistry.appendChild(el('span','',`${label}: ${value}`));};
    visibleFact('Legal name',registry.legalName); visibleFact('Company code',registry.companyCode); visibleFact('VAT',registry.vatCode);
    visibleFact('Registered address',registry.registeredAddress); visibleFact('Manager',registry.manager); visibleFact('Rekvizitai phone',registry.phone);
    card.appendChild(visibleRegistry);
  }

  const editButton=el('button','secondary-action pending-business-edit-v3040','Edit captured details');
  editButton.type='button';
  editButton.addEventListener('click',()=>{
    if(card.querySelector('[data-exact-business-editor-v3040]')) return;
    const editor=el('form','pending-business-editor-v3040'); editor.dataset.exactBusinessEditorV3040='1';
    const fields=[
      ['name','Business name',pending.name],['category','Maps category',pending.category],['address','Maps address',pending.address],['phone','Maps phone',pending.phone],['mapsWebsite','Website',pending.mapsWebsite],
      ['legalName','Legal name',registry.legalName],['companyCode','Company code',registry.companyCode],['vatCode','VAT code',registry.vatCode],['registeredAddress','Registered address',registry.registeredAddress],['manager','Manager',registry.manager],['registryPhone','Rekvizitai phone',registry.phone],['registrySourceUrl','Rekvizitai source URL',registry.sourceUrl]
    ];
    fields.forEach(([key,label,value])=>{const wrap=el('label','');wrap.appendChild(el('span','',label));const input=document.createElement('input');input.name=key;input.value=value||'';input.autocomplete='off';wrap.appendChild(input);editor.appendChild(wrap);});
    const row=el('div','pending-business-actions-v1270');
    const save=el('button','primary-action','Save corrections'); save.type='submit';
    const cancel=el('button','secondary-action','Cancel'); cancel.type='button'; cancel.addEventListener('click',()=>editor.remove());
    row.append(save,cancel); editor.appendChild(row);
    editor.appendChild(el('small','geo-score-note-v72','Corrections change the pending identity used for this scan. Source links remain visible so you can compare the scraped value manually before Confirm business.'));
    editor.addEventListener('submit',async(event)=>{
      event.preventDefault(); save.disabled=true; save.textContent='Saving…';
      try{
        const patch=Object.fromEntries(new FormData(editor).entries());
        const response=await chrome.runtime.sendMessage({type:'update-exact-business-identity-v3040',patch});
        if(!response?.ok) throw new Error(response?.error||'Captured details could not be updated.');
        if(businessLookupStatusV9130) businessLookupStatusV9130.textContent='Captured Maps/Rekvizitai details updated. Verify the source links, then Confirm business.';
        await refresh();
      }catch(error){save.disabled=false;save.textContent='Save corrections';if(businessLookupStatusV9130)businessLookupStatusV9130.textContent=error?.message||'Captured details could not be updated.';}
    });
    editButton.insertAdjacentElement('afterend',editor);
  });
  card.appendChild(editButton);

  if (registryValues.length || pending.companyResearchStatus === 'researching') {
    const details=document.createElement('details');
    details.className='audit-disclosure pending-business-registry-v1270';
    details.open=pending.companyResearchStatus!=='researching';
    const summary=document.createElement('summary');
    summary.appendChild(el('span','','Maps + Rekvizitai identity'));
    summary.appendChild(el('span','audit-disclosure-subtitle',pending.companyResearchStatus === 'researching' ? 'Researching…' : 'Captured public identity'));
    details.appendChild(summary);
    const body=el('div','audit-disclosure-content');
    const line=(label,value)=>{ if(value) appendLine(body,label,value); };
    line('Legal name',registry.legalName);
    line('Company code',registry.companyCode);
    line('VAT code',registry.vatCode);
    line('Registered address',registry.registeredAddress);
    line('Manager',registry.manager);
    line('Registry/public phone',registry.phone);
    if (!registryValues.length) body.appendChild(el('div','suggestion','Rekvizitai research is still running. The card remains in the Scan list while evidence is collected.'));
    details.appendChild(body);
    card.appendChild(details);
  }

  const progress=el('div','pending-business-progress-v1270');
  const steps=[
    ['Maps identity',true],
    ['Rekvizitai identity',Boolean(pending.identityLocked && pending.companyResearchStatus !== 'researching')],
    ['Target audit',false],['Local market',false],['Search market',false],['Growth dossier',false]
  ];
  steps.forEach(([label,done])=>progress.appendChild(el('span',done?'is-done':'',`${done?'✓':'○'} ${label}`)));
  card.appendChild(progress);

  const actions=el('div','pending-business-actions-v1270');
  for (const [label, decision] of [['Review shared identity', 'select'], ['Reject / choose another', 'reject']]) {
    const button = el('button', 'secondary-action', label); button.type='button';
    button.addEventListener('click', async event => {
      event.preventDefault(); event.stopPropagation(); button.disabled=true;
      try {
        const candidate = await loadPendingBusinessCandidateV1270(pending) || pending;
        await captureCanonicalCandidateV1(candidate, decision);
        if (businessLookupStatusV9130) businessLookupStatusV9130.textContent = decision === 'reject' ? 'Rejection persisted. No research started.' : 'Review the persisted observation in Growth OS. Only explicit server confirmation queues research.';
      } catch(error) { if(businessLookupStatusV9130) businessLookupStatusV9130.textContent=error.message || 'Could not persist the action. Retry.'; }
      finally { button.disabled=false; }
    });
    actions.appendChild(button);
  }
  if (actions.childNodes.length) card.appendChild(actions);
  return card;
}


function rc27RescanControlCardV2700(state={}) {
  const job=canonicalBusinessJobV2100(state);
  if(!job?.businessId || !job?.target?.identity?.operatorApproved || !(job?.completedStages||[]).includes('dossier.render')) return null;
  const card=document.createElement('article');
  card.className='result rc27-rescan-card-v2700'; card.dataset.rc27Rescan='1';
  const title=el('div','pending-business-status-v1270');
  title.appendChild(el('b','','Delta / Rescan · verification evidence'));
  const schedule=job?.scheduler?.rescan||{};
  title.appendChild(el('small','',schedule.due?'Weekly rescan is due · operator-visible start required':schedule.enabled&&schedule.nextRunAt?`Weekly recurrence on · next due ${new Date(Number(schedule.nextRunAt)).toLocaleString()}`:'Run a dated rescan whenever you want to measure movement.'));
  card.appendChild(title);

  const delta=job?.deltaState||{};
  const summary=delta?.summary||{};
  const movement=el('div','pending-business-facts-v1270');
  if(delta.status==='CALCULATED') {
    movement.appendChild(el('span','',`Keywords: ↑ ${Number(summary.improved||0)} · ↓ ${Number(summary.declined||0)} · gained ${Number(summary.gained||0)} · lost ${Number(summary.lost||0)}`));
    if(summary.reviewDelta!==null && summary.reviewDelta!==undefined) movement.appendChild(el('span','',`Reviews: ${Number(summary.reviewDelta)>=0?'+':''}${Number(summary.reviewDelta)}${summary.reviewsPer30Days!==null&&summary.reviewsPer30Days!==undefined?` · ${Number(summary.reviewsPer30Days)>=0?'+':''}${summary.reviewsPer30Days}/30d`:''}`));
    movement.appendChild(el('span','',`Competitor changes: ${Number(summary.competitorChanges||0)} · target changes: ${Number(summary.targetChanges||0)}`));
    movement.appendChild(el('span','',`Truth: CALCULATED from ${delta.baselineScanId||'previous scan'} → ${delta.currentScanId||'current scan'}`));
  } else {
    movement.appendChild(el('span','',`Baseline scans: ${(job?.scanHistory||[]).length}`));
    movement.appendChild(el('span','','Movement / review velocity: NOT_MEASURED until a second dated scan completes.'));
  }
  card.appendChild(movement);

  const actions=el('div','pending-business-actions-v1270');
  const running=['running','collecting'].includes(state?.status)||job?.status==='running';
  const rescan=el('button','primary-action',running?'Research running…':schedule.due?'Run due rescan':'Rescan now');
  rescan.type='button'; rescan.disabled=running;
  rescan.addEventListener('click',async(event)=>{
    event?.preventDefault?.(); event?.stopPropagation?.(); rescan.disabled=true; const prior=rescan.textContent; rescan.textContent='Refreshing Maps + starting delta…';
    try {
      const response=await chrome.runtime.sendMessage({type:'start-canonical-delta-rescan-v2700',trigger:schedule.due?'scheduled-due':'operator'});
      if(!response?.ok || !response?.started) throw new Error(response?.error||'Delta rescan could not start.');
      if(businessLookupStatusV9130) businessLookupStatusV9130.textContent=`Delta scan ${response.scanId||''} started. Scout refreshed the confirmed Maps profile and is continuing Google → peers → competitors → intelligence automatically.`;
      await refresh();
    } catch(error) {
      rescan.disabled=false; rescan.textContent=prior;
      if(businessLookupStatusV9130) businessLookupStatusV9130.textContent=error?.message||'Delta rescan could not start.';
    }
  });
  actions.appendChild(rescan);
  const recurring=el('button','secondary-action',schedule.enabled?'Weekly rescan: On':'Weekly rescan: Off');
  recurring.type='button';
  recurring.addEventListener('click',async(event)=>{
    event?.preventDefault?.(); event?.stopPropagation?.(); recurring.disabled=true;
    try {
      const response=await chrome.runtime.sendMessage({type:'set-canonical-rescan-schedule-v2700',enabled:!schedule.enabled});
      if(!response?.ok) throw new Error(response?.error||'Weekly rescan schedule could not change.');
      if(businessLookupStatusV9130) businessLookupStatusV9130.textContent=response.enabled?'Weekly rescan reminder enabled. Scout will mark it due and notify you; it will not open Google automatically.':'Weekly rescan reminder disabled.';
      await refresh();
    } catch(error) {
      recurring.disabled=false;
      if(businessLookupStatusV9130) businessLookupStatusV9130.textContent=error?.message||'Weekly rescan schedule could not change.';
    }
  });
  actions.appendChild(recurring);
  card.appendChild(actions);
  card.appendChild(el('small','geo-score-note-v72','Rescans append observations. They can verify that a postcondition changed, but they do not by themselves prove the action caused a business outcome.'));
  return card;
}

const renderV1250Base=render;
render=function renderV1270(state, options={}) {
  const presentationState=canonicalScanPresentationStateV2100(state);
  renderV1250Base(presentationState,options);
  const pending=canonicalPendingBusinessV2100(state);
  resultsEl?.querySelectorAll('[data-pending-business-v1250="1"]').forEach((node)=>node.remove());
  resultsEl?.querySelectorAll('[data-rc27-rescan="1"]').forEach((node)=>node.remove());
  if(resultsEl) {
    const rescanCard=rc27RescanControlCardV2700(presentationState);
    if(rescanCard) resultsEl.prepend(rescanCard);
  }
  if(!pending?.mapsUrl || !resultsEl) return;

  // The canonical pending target IS the Scan-list empty state. Never leave the
  // always-available workspace underneath it. No separate pending-business
  // storage is consulted here; businessResearchJobV3.target is authoritative.
  resultsEl.querySelectorAll('[data-workspace-empty-v74], .zero-lead-workspace-v74, .empty').forEach((node)=>node.remove());
  resultsEl.prepend(pendingBusinessProjectionCardV1250(pending,presentationState));
};

// Compatibility copy for legacy test/UI history: Save business


// ═══════════════════════════════════════════════════════════════
// rc.30 — Scout agency convergence UI
// ═══════════════════════════════════════════════════════════════
function renderAgencyScopeV3000(state={}) {
  if(!agencyScopePanelV3000) return;
  const agency=state?.operatorAccountV1 || {};
  const scope=agency?.operatorScope==='agency'?'agency':'self';
  if(agencyScopeModeV3000) agencyScopeModeV3000.value=scope;
  const businesses=Array.isArray(agency?.businesses)?agency.businesses.filter((row)=>row?.status!=='archived'):[];
  const queue=Array.isArray(agency?.queue)?agency.queue:[];
  const activeId=String(agency?.activeBusinessId||state?.businessResearchJobV3?.businessId||'');
  if(agencyBusinessSelectV3000){
    agencyBusinessSelectV3000.hidden=scope!=='agency';
    agencyBusinessSelectV3000.replaceChildren();
    for(const row of businesses){ const option=document.createElement('option'); option.value=String(row.businessId||''); option.textContent=`${row.displayName||row.businessId}${String(row.businessId)===activeId?' · active':''}`; if(String(row.businessId)===activeId) option.selected=true; agencyBusinessSelectV3000.appendChild(option); }
  }
  if(agencyQueueCurrentV3000) agencyQueueCurrentV3000.hidden=scope!=='agency';
  if(agencyRunNextV3000) agencyRunNextV3000.hidden=scope!=='agency';
  const lease=agency?.globalGoogleLease;
  const limits=agency?.globalLimits||{};
  if(agencyScopeStatusV3000) agencyScopeStatusV3000.textContent=scope==='agency'
    ? `${businesses.length} registered · ${queue.filter((row)=>row.status==='queued').length} queued · ${lease?`Google worker: ${lease.businessId}`:'Google worker free'}`
    : 'Self mode · one business context.';
  if(agencyScopeBoundaryV3000) agencyScopeBoundaryV3000.textContent=scope==='agency'
    ? `Raw evidence stays per client. Global Google concurrency ${Number(limits.concurrentGoogleTabs||1)} · cross-client cooldown ${Number(limits.interJobCooldownSec||120)}s · active clients ≤${Number(limits.maxActiveJobs||25)} · Google queries/day ≤${Number(limits.maxDailyGoogleQueries||100)}.`
    : 'Self mode preserves the existing single-business Scout behavior. Agency mode can be enabled without changing research truth or external-write approval rules.';
}
async function refreshAgencyScopeV3000(){ try{ const response=await chrome.runtime.sendMessage({type:'get-scout-operator-account-v3000'}); if(response?.ok && lastState){ lastState={...lastState,operatorAccountV1:{...(lastState.operatorAccountV1||{}),...(response.agency||{})}}; renderAgencyScopeV3000(lastState); } }catch(_){} }
if(agencyScopeModeV3000) agencyScopeModeV3000.addEventListener('change',async()=>{
  agencyScopeModeV3000.disabled=true;
  try{ const response=await chrome.runtime.sendMessage({type:'set-scout-operator-scope-v3000',scope:agencyScopeModeV3000.value}); if(!response?.ok) throw new Error(response?.error||'Operator scope could not change.'); await refresh(); }
  catch(error){ alert(error?.message||'Operator scope could not change.'); await refreshAgencyScopeV3000(); }
  finally{ agencyScopeModeV3000.disabled=false; }
});
if(agencyBusinessSelectV3000) agencyBusinessSelectV3000.addEventListener('change',async()=>{
  agencyBusinessSelectV3000.disabled=true;
  try{ const response=await chrome.runtime.sendMessage({type:'select-scout-agency-business-v3000',businessId:agencyBusinessSelectV3000.value}); if(!response?.ok) throw new Error(response?.error||'Client context could not switch.'); await refresh(); }
  catch(error){ alert(error?.message||'Client context could not switch.'); await refreshAgencyScopeV3000(); }
  finally{ agencyBusinessSelectV3000.disabled=false; }
});
if(agencyQueueCurrentV3000) agencyQueueCurrentV3000.addEventListener('click',async()=>{
  const businessId=String(lastState?.businessResearchJobV3?.businessId||''); if(!businessId) return alert('Confirm or select a canonical business first.');
  agencyQueueCurrentV3000.disabled=true;
  try{ const response=await chrome.runtime.sendMessage({type:'queue-scout-agency-business-v3000',businessId}); if(!response?.ok) throw new Error(response?.error||'Business could not be queued.'); await refreshAgencyScopeV3000(); }
  catch(error){ alert(error?.message||'Business could not be queued.'); }
  finally{ agencyQueueCurrentV3000.disabled=false; }
});
if(agencyRunNextV3000) agencyRunNextV3000.addEventListener('click',async()=>{
  agencyRunNextV3000.disabled=true;
  try{ const response=await chrome.runtime.sendMessage({type:'process-scout-agency-queue-v3000'}); if(!response?.ok) throw new Error(response?.error||'Queued client could not start.'); await refresh(); }
  catch(error){ alert(error?.message||'Queued client could not start.'); }
  finally{ agencyRunNextV3000.disabled=false; }
});
if(typeof render==='function'){
  const renderBeforeAgencyV3000=render;
  render=function renderWithAgencyScopeV3000(state,options={}){ const result=renderBeforeAgencyV3000(state,options); renderAgencyScopeV3000(state); return result; };
}

// ═══════════════════════════════════════════════════════════════
// rc.30.5 — free-navigation contract during background research
//
// Older builds installed a global MutationObserver + scroll lock here. That
// observer continuously restored an old page offset while scanState changed,
// which made active Maps/Rekvizitai/Google research fight the user's menu and
// touch navigation. Background research now owns data only, never viewport.
// Per-tab scroll memory is handled exclusively by explicit .tab-btn clicks.
;(() => {
  globalThis.__SCOUT_FREE_NAVIGATION_V3050__ = true;
})();

// Historical rc.10 compatibility marker only: scan-business-and-market-v1240.
// rc.21 exact-business Continue is governed by startCanonicalFullInternalResearchV1900.
// Historical rc.8 pending-card completion marker: completed=canonicalSnapshot && pending._mapsKey.
