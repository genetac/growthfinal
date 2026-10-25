(() => {
  const MIN_ZOOM_V9140 = 0.6;
  const MAX_ZOOM_V9140 = 2;
  const STEP_V9140 = 0.15;
  const STORAGE_KEY_V9140 = 'growthOsMobilePageZoomV9140';
  const VIEWPORT_V9140 = 'width=device-width, initial-scale=1, minimum-scale=0.5, maximum-scale=5, user-scalable=yes';

  const viewport = document.querySelector('meta[name="viewport"]');
  if (viewport) viewport.setAttribute('content', VIEWPORT_V9140);

  const params = new URLSearchParams(location.search);
  const userAgent = String(navigator.userAgent || '');
  const mobileSurface = params.get('surface') === 'mobile' ||
    /android|quetta|lemur/i.test(userAgent) ||
    Boolean(window.matchMedia?.('(pointer: coarse)')?.matches) ||
    window.innerWidth <= 720;

  if (!mobileSurface) return;
  document.documentElement.classList.add('growth-os-mobile-zoom-v9140');

  const clampV9140 = (value) => Math.min(MAX_ZOOM_V9140, Math.max(MIN_ZOOM_V9140, value));
  const roundedV9140 = (value) => Math.round(clampV9140(value) * 100) / 100;
  let currentZoomV9140 = 1;

  try {
    const saved = Number(localStorage.getItem(STORAGE_KEY_V9140));
    if (Number.isFinite(saved) && saved >= MIN_ZOOM_V9140 && saved <= MAX_ZOOM_V9140) {
      currentZoomV9140 = roundedV9140(saved);
    }
  } catch (_) { /* Local storage can be unavailable in constrained extension popups. */ }

  const controls = document.createElement('div');
  controls.className = 'growth-os-zoom-controls-v9140';
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Page zoom');
  controls.innerHTML = `
    <button type="button" data-growth-os-zoom-out-v9140 aria-label="Zoom out" title="Zoom out">−</button>
    <button type="button" data-growth-os-zoom-reset-v9140 aria-label="Reset page zoom" title="Reset page zoom">100%</button>
    <button type="button" data-growth-os-zoom-in-v9140 aria-label="Zoom in" title="Zoom in">+</button>
  `;
  document.body.appendChild(controls);

  const resetButton = controls.querySelector('[data-growth-os-zoom-reset-v9140]');

  function updateControlsV9140() {
    if (resetButton) {
      resetButton.textContent = `${Math.round(currentZoomV9140 * 100)}%`;
      resetButton.setAttribute('aria-label', `Reset page zoom. Current zoom ${Math.round(currentZoomV9140 * 100)} percent`);
    }
    controls.querySelector('[data-growth-os-zoom-out-v9140]').disabled = currentZoomV9140 <= MIN_ZOOM_V9140;
    controls.querySelector('[data-growth-os-zoom-in-v9140]').disabled = currentZoomV9140 >= MAX_ZOOM_V9140;
  }

  function applyCssFallbackV9140(value) {
    document.documentElement.style.setProperty('--growth-os-css-zoom-v9140', String(value));
    document.documentElement.style.setProperty('--growth-os-css-zoom-width-v9140', `${100 / value}%`);
    document.documentElement.classList.toggle('growth-os-css-zoom-fallback-v9140', Math.abs(value - 1) > 0.001);
  }

  async function applyNativeTabZoomV9140(value) {
    if (!globalThis.chrome?.tabs?.getCurrent || !globalThis.chrome?.tabs?.setZoom) return false;
    try {
      const tab = await chrome.tabs.getCurrent();
      if (!Number.isInteger(tab?.id)) return false;
      await chrome.tabs.setZoom(tab.id, value);
      return true;
    } catch (_) {
      return false;
    }
  }

  async function setZoomV9140(value) {
    currentZoomV9140 = roundedV9140(value);
    try { localStorage.setItem(STORAGE_KEY_V9140, String(currentZoomV9140)); } catch (_) { /* best effort */ }
    const nativeZoomApplied = await applyNativeTabZoomV9140(currentZoomV9140);
    applyCssFallbackV9140(nativeZoomApplied ? 1 : currentZoomV9140);
    updateControlsV9140();
  }

  controls.querySelector('[data-growth-os-zoom-out-v9140]')?.addEventListener('click', () => {
    void setZoomV9140(currentZoomV9140 - STEP_V9140);
  });
  controls.querySelector('[data-growth-os-zoom-in-v9140]')?.addEventListener('click', () => {
    void setZoomV9140(currentZoomV9140 + STEP_V9140);
  });
  resetButton?.addEventListener('click', () => { void setZoomV9140(1); });

  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey)) return;
    if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      void setZoomV9140(currentZoomV9140 + STEP_V9140);
    } else if (event.key === '-') {
      event.preventDefault();
      void setZoomV9140(currentZoomV9140 - STEP_V9140);
    } else if (event.key === '0') {
      event.preventDefault();
      void setZoomV9140(1);
    }
  });

  updateControlsV9140();
  void setZoomV9140(currentZoomV9140);
})();
