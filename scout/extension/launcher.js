(() => {
  const note = document.getElementById('launcherPlatformNote');
  const status = document.getElementById('launcherStatusV9690');
  const desktopButton = document.getElementById('openDesktopSidePanelV9690');
  const fullWorkspace = document.getElementById('openFullWorkspaceV9690');

  const setStatus = (message, issue = false) => {
    if (!status) return;
    status.textContent = message;
    status.dataset.issue = issue ? 'true' : 'false';
  };

  fullWorkspace?.addEventListener('click', async (event) => {
    event.preventDefault();
    const url = fullWorkspace.href;
    fullWorkspace.setAttribute('aria-busy', 'true');
    setStatus('Opening the complete Growth OS workspace in a real browser tab…');
    try {
      const response = await chrome.runtime.sendMessage({ type: 'open-growth-os-full-tab-v9700' });
      if (!response?.ok || response?.surface !== 'tab') {
        throw new Error(response?.error || 'The browser did not create a full tab.');
      }
      setStatus(response.reused ? 'Your existing Growth OS workspace tab is now active.' : 'Full Growth OS workspace opened in a browser tab.');
      window.setTimeout(() => window.close(), 160);
    } catch (workerError) {
      try {
        if (!chrome.tabs?.create) throw workerError;
        await chrome.tabs.create({ url, active: true });
        setStatus('Full Growth OS workspace opened in a browser tab.');
        window.setTimeout(() => window.close(), 160);
      } catch (_) {
        // Preserve the original worker-independent recovery path for unusual
        // extension hosts that expose neither a live worker nor chrome.tabs.
        setStatus('Quetta could not create a tab automatically. Opening the workspace directly…', true);
        window.location.assign(url);
      }
    } finally {
      fullWorkspace.removeAttribute('aria-busy');
    }
  });

  const mapsButton = document.getElementById('openMapsV4B');
  const currentButton = document.getElementById('openCurrentBusinessV4B');
  const hostedButton = document.getElementById('openHostedGrowthOsV4B');
  const currentBusiness = document.getElementById('currentBusinessV4B');
  const aiDraftsButton = document.getElementById('openHostedAiDraftsV4C');
  const intelligenceStatus = document.getElementById('scoutIntelligenceV4C');

  const refreshCurrentBusinessV4B = async () => {
    try {
      const response = await chrome.runtime.sendMessage({ type:'get-growth-os-active-business-v4b' });
      const name = String(response?.business?.name || '').trim();
      if (currentBusiness) currentBusiness.querySelector('strong').textContent = name || 'Not pinned yet';
      if (currentButton) currentButton.disabled = !name;
    } catch (_) { if (currentButton) currentButton.disabled = true; }
  };
  mapsButton?.addEventListener('click', async () => {
    setStatus('Opening the active Google Maps tab…');
    const response = await chrome.runtime.sendMessage({ type:'open-google-maps-v4b' }).catch((error) => ({ ok:false, error:error?.message }));
    if (!response?.ok) return setStatus(response?.error || 'Maps could not open.', true);
    window.setTimeout(() => window.close(), 120);
  });
  const openHostedV4B = async () => {
    setStatus('Opening the unified mobile Growth OS workspace…');
    const response = await chrome.runtime.sendMessage({ type:'open-hosted-mobile-operator-v4b' }).catch((error) => ({ ok:false, error:error?.message }));
    if (!response?.ok) return setStatus(response?.error || 'Mobile Growth OS could not open.', true);
    window.setTimeout(() => window.close(), 120);
  };
  currentButton?.addEventListener('click', openHostedV4B);
  hostedButton?.addEventListener('click', openHostedV4B);
  const refreshIntelligenceV4C = async () => {
    try {
      const response = await chrome.runtime.sendMessage({ type:'get-scout-intelligence-profile-v4c' });
      const profile = response?.profile;
      const strong = intelligenceStatus?.querySelector('strong');
      if (strong) strong.textContent = profile?.legacyDirectAiEnabled ? 'Scout · device AI ready' : 'Scout · connected';
      if (intelligenceStatus) intelligenceStatus.dataset.warning = profile?.legacyDirectAiEnabled ? 'true' : 'false';
    } catch (_) {
      const strong = intelligenceStatus?.querySelector('strong');
      if (strong) strong.textContent = 'Scout connection unavailable';
    }
  };
  aiDraftsButton?.addEventListener('click', async () => {
    setStatus('Opening the unified AI workspace…');
    const response = await chrome.runtime.sendMessage({ type:'open-hosted-ai-drafts-v4c' }).catch((error) => ({ ok:false, error:error?.message }));
    if (!response?.ok) return setStatus(response?.error || 'AI workspace could not open.', true);
    window.setTimeout(() => window.close(), 120);
  });
  void refreshCurrentBusinessV4B();
  void refreshIntelligenceV4C();

  desktopButton?.addEventListener('click', async () => {
    desktopButton.disabled = true;
    setStatus('Opening the desktop side panel…');
    try {
      const response = await chrome.runtime.sendMessage({ type: 'open-growth-os-launcher-v9690' });
      if (!response?.ok) throw new Error(response?.error || 'The side panel is unavailable.');
      setStatus(response.surface === 'side-panel' ? 'Desktop side panel opened.' : 'Full workspace opened in a tab.');
      window.setTimeout(() => window.close(), 160);
    } catch (error) {
      setStatus(`${error?.message || 'The side panel is unavailable.'} Use Open full workspace instead.`, true);
      desktopButton.disabled = false;
    }
  });

  (async () => {
    let platformOs = '';
    try {
      platformOs = String((await chrome.runtime.getPlatformInfo())?.os || '').toLowerCase();
    } catch (_) { /* feature detection below remains authoritative */ }
    const android = platformOs === 'android' || /android/i.test(navigator.userAgent || '');
    const desktopSidePanel = !android && Boolean(chrome.sidePanel && typeof chrome.sidePanel.open === 'function');
    document.body.classList.toggle('launcher-android-v9690', android);
    if (fullWorkspace && !android) fullWorkspace.href = 'sidepanel.html?surface=workspace';
    if (desktopButton) desktopButton.hidden = !desktopSidePanel;
    if (note) {
      note.textContent = android
        ? 'Quetta, Lemur and other Android extension browsers use the complete workspace in a real browser tab. This avoids their unsupported desktop Side Panel API and constrained popup view.'
        : 'Open the complete workspace in a normal tab, or use Chrome’s native side panel below.';
    }
  })();
})();
