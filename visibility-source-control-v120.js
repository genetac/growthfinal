// Growth OS Unified v1.20 — phone-first Visibility Source Control Center.
// One place to understand readiness, run measured research, and keep provider
// measurements explicitly separate from AI suggestions and public observations.
;(function installVisibilitySourceControlV120() {
  const VERSION = '1.20';
  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const fmt = (n) => n == null || n === '' ? '—' : Number(n).toLocaleString();
  const when = (v) => { try { return v ? new Date(v).toLocaleString() : 'Not measured'; } catch { return 'Not measured'; } };

  function makeSection() {
    if ($('visibilitySourceCenterV120')) return $('visibilitySourceCenterV120');
    const anchor = $('providerConnectionsV900');
    if (!anchor) return null;
    const section = document.createElement('section');
    section.id = 'visibilitySourceCenterV120';
    section.className = 'settings-section visibility-source-center-v120';
    section.innerHTML = `
      <div class="settings-section-heading visibility-source-head-v120">
        <span class="settings-step">3</span>
        <div><h3>Visibility Sources</h3><p>One phone-first control center for public evidence, AI reasoning, performance, paid research and owner-authorized client data.</p></div>
        <span class="visibility-source-version-v120">v${VERSION}</span>
      </div>
      <div id="visibilitySourceReadinessV120" class="visibility-source-readiness-v120">Checking source readiness…</div>
      <details class="setup-disclosure visibility-source-runner-v120" open>
        <summary>Run measured visibility research</summary>
        <div class="setup-disclosure-content">
          <p class="field-help"><b>Recommended lean stack:</b> public Scout scan + Scout AI + PageSpeed/CrUX + DataForSEO. Add GSC/GA4 only after the business owner authorizes access. A connected API is never treated as measured evidence until a dated request succeeds.</p>
          <div class="visibility-source-form-v120">
            <label>Query<input id="visibilityQueryV120" type="text" placeholder="e.g. Lebanese restaurant Kėdainiai" autocomplete="off" spellcheck="false"></label>
            <label>Location<input id="visibilityLocationV120" type="text" placeholder="e.g. Kėdainiai, Lithuania" autocomplete="off" spellcheck="false"></label>
            <label>Website / domain<input id="visibilityTargetV120" type="text" placeholder="example.com" autocomplete="off" spellcheck="false"></label>
            <label>Language<input id="visibilityLanguageV120" type="text" value="en" maxlength="12" autocomplete="off" spellcheck="false"></label>
          </div>
          <div class="visibility-source-actions-v120">
            <button type="button" data-visibility-module-v120="keywords" class="secondary-action">Keywords + demand</button>
            <button type="button" data-visibility-module-v120="serp" class="secondary-action">Live SERP</button>
            <button type="button" data-visibility-module-v120="localMarket" class="secondary-action">Local Finder</button>
            <button type="button" data-visibility-module-v120="backlinks" class="secondary-action">Backlink baseline</button>
            <button type="button" data-visibility-module-v120="aiVisibility" class="secondary-action">Google AI Mode</button>
          </div>
          <div id="visibilitySourceRunStatusV120" class="connection-inline-status">Connect DataForSEO below before running paid research.</div>
        </div>
      </details>
      <details class="visibility-source-history-v120" open>
        <summary>Latest measured source evidence</summary>
        <div id="visibilitySourceHistoryV120" class="visibility-source-history-list-v120">No measured provider runs yet.</div>
      </details>`;
    anchor.parentNode.insertBefore(section, anchor);
    return section;
  }

  function badge(label, ready, detail, state='') {
    const cls = ready ? 'is-ready' : state === 'optional' ? 'is-optional' : 'is-missing';
    return `<div class="visibility-source-badge-v120 ${cls}"><div><b>${esc(label)}</b><small>${esc(detail)}</small></div><span>${ready ? 'READY' : state === 'optional' ? 'OPTIONAL' : 'CONNECT'}</span></div>`;
  }

  async function readiness() {
    const stored = await chrome.storage.local.get(['aiSettings','pageSpeedSettingsV66','leadCommandAdminV63','mapsSeoCloudSyncSettingsV84']);
    const ai = stored.aiSettings || {};
    const ps = stored.pageSpeedSettingsV66 || {};
    const google = stored.leadCommandAdminV63?.googleClient || {};
    let dataForSeo = null;
    try {
      const response = await chrome.runtime.sendMessage({type:'get-provider-connections-v900'});
      dataForSeo = (response?.connections || []).find((x) => x?.provider === 'dataforseo' && x?.enabled !== false) || null;
    } catch (_) {}
    const aiReady = Boolean(ai.aiModel || ai.ollamaModel) && (ai.aiRunMode === 'local' ? Boolean(ai.ollamaHost) : true);
    const psReady = Boolean(ps.enabled && ps.apiKey);
    const gscReady = Boolean(google.accessToken && google.searchConsoleEnabled && google.searchConsoleSite);
    const ga4Ready = Boolean(google.accessToken && google.ga4Enabled && google.ga4PropertyId);
    const host = $('visibilitySourceReadinessV120');
    if (!host) return;
    host.innerHTML = [
      badge('Public Scout evidence', true, 'Maps, website, competitors and public business facts are the default evidence layer.'),
      badge('Scout AI', aiReady, aiReady ? 'AI reasoning and draft creation configured.' : 'Connect a model for Final AI Review and drafts.'),
      badge('PageSpeed + CrUX', psReady, psReady ? 'Mobile lab + available PHONE field evidence configured.' : 'Recommended for measured website performance.'),
      badge('DataForSEO', Boolean(dataForSeo), dataForSeo ? 'Protected paid research connection is stored. Each successful run becomes dated measured evidence.' : 'Recommended single paid source for keywords, SERP, local, backlinks and AI Mode.'),
      badge('Search Console', gscReady, gscReady ? 'Owner-authorized first-party search performance configured.' : 'Add after client authorization for real clicks, impressions and query/page evidence.', 'optional'),
      badge('GA4', ga4Ready, ga4Ready ? 'Owner-authorized analytics configured.' : 'Add after client authorization for sessions, users and key events.', 'optional')
    ].join('');
  }

  function summaryFor(run) {
    const out = run?.output || {};
    if (run?.module === 'keywords') return `${out.keywords?.length || 0} keyword rows · top volume ${fmt(Math.max(0,...(out.keywords || []).map((x)=>Number(x.searchVolume)||0)))}`;
    if (run?.module === 'serp') return `${out.results?.length || 0} live SERP elements`;
    if (run?.module === 'localMarket') return `${out.businesses?.length || 0} Local Finder businesses`;
    if (run?.module === 'backlinks') return `${fmt(out.backlinks)} backlinks · ${fmt(out.referringDomains)} referring domains`;
    if (run?.module === 'aiVisibility') return `${out.references?.length || 0} cited/reference URLs extracted`;
    return 'Measured source result';
  }

  async function renderHistory() {
    const host = $('visibilitySourceHistoryV120');
    if (!host) return;
    const stored = await chrome.storage.local.get('visibilitySourceRunsV120');
    const runs = Array.isArray(stored.visibilitySourceRunsV120) ? stored.visibilitySourceRunsV120 : [];
    if (!runs.length) { host.innerHTML = '<small>No measured provider runs yet. Connection status alone is not evidence.</small>'; return; }
    host.innerHTML = runs.slice(0,12).map((run) => `<article class="visibility-source-run-v120">
      <div><b>${esc(run.module || 'research')}</b><span class="visibility-evidence-tier-v120">${esc(String(run.evidenceTier || 'unmeasured').toUpperCase())}</span></div>
      <p>${esc(summaryFor(run))}</p>
      <small>${esc(run.provider || 'Source')} · ${esc(when(run.measuredAt || run.source?.completedAt || run.localRecordedAt))}${run.source?.providerCostUsd != null ? ` · provider cost $${Number(run.source.providerCostUsd).toFixed(4)}` : ''}</small>
    </article>`).join('');
  }

  async function runModule(module, button) {
    const status = $('visibilitySourceRunStatusV120');
    const payload = {
      type:'run-visibility-research-v120', module,
      query:$('visibilityQueryV120')?.value.trim() || '',
      location:$('visibilityLocationV120')?.value.trim() || '',
      target:$('visibilityTargetV120')?.value.trim() || '',
      languageCode:$('visibilityLanguageV120')?.value.trim() || 'en',
      depth:20
    };
    const original = button.textContent;
    button.disabled = true; button.textContent = 'Running…';
    if (status) status.textContent = 'Running a paid provider request. The provider-returned task cost will be recorded separately from Scout request caps.';
    try {
      const response = await chrome.runtime.sendMessage(payload);
      if (!response?.ok) throw new Error(response?.error || 'Research run failed.');
      if (status) status.textContent = `✓ ${module} measured successfully. ${summaryFor(response.run)}`;
      await renderHistory(); await readiness();
    } catch (error) {
      if (status) status.textContent = `❌ ${error?.message || error}`;
    } finally { button.disabled=false; button.textContent=original; }
  }

  async function boot() {
    if (!makeSection()) return;
    document.querySelectorAll('[data-visibility-module-v120]').forEach((button) => button.addEventListener('click', () => runModule(button.dataset.visibilityModuleV120, button)));
    await Promise.allSettled([readiness(), renderHistory()]);
  }
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.aiSettings || changes.pageSpeedSettingsV66 || changes.leadCommandAdminV63 || changes.visibilitySourceRunsV120) Promise.allSettled([readiness(),renderHistory()]);
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true}); else boot();
})();
