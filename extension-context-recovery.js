// Growth OS extension-context recovery — v9.16.0.0
//
// Chrome invalidates every already-open extension page when an unpacked build
// is reloaded or an installed build is updated. Android extension browsers can
// leave that dead full-workspace tab visible. This guard turns the raw browser
// exception into one bounded reload while keeping scan/review state in
// chrome.storage.local untouched.
;(function installGrowthOsExtensionContextRecoveryV9151() {
  if (globalThis.__growthOsExtensionContextV9151?.installed) return;

  const INVALIDATED_PATTERN_V9151 = /extension context invalidated|context has been invalidated/i;
  const RELOAD_MARKER_V9151 = 'growthOsContextReloadAttemptV9151';
  const RECOVERY_MESSAGE_V9151 = 'Growth OS was updated or reloaded. Reconnecting this workspace…';
  let invalidatedV9151 = false;
  let reloadScheduledV9151 = false;
  let initialRuntimeIdV9151 = '';
  let initialManifestV9151 = null;
  let initialBaseUrlV9151 = '';
  let nativeRuntimeGetUrlV9151 = null;
  let nativeRuntimeGetManifestV9151 = null;

  try {
    initialRuntimeIdV9151 = String(chrome?.runtime?.id || '');
    nativeRuntimeGetUrlV9151 = typeof chrome?.runtime?.getURL === 'function'
      ? chrome.runtime.getURL.bind(chrome.runtime)
      : null;
    nativeRuntimeGetManifestV9151 = typeof chrome?.runtime?.getManifest === 'function'
      ? chrome.runtime.getManifest.bind(chrome.runtime)
      : null;
    initialManifestV9151 = nativeRuntimeGetManifestV9151?.() || null;
    initialBaseUrlV9151 = nativeRuntimeGetUrlV9151?.('') || '';
  } catch (_) { /* The startup check below handles an already-stale page. */ }

  function errorTextV9151(error) {
    return String(error?.message || error || '').trim();
  }

  function isContextInvalidatedErrorV9151(error) {
    return INVALIDATED_PATTERN_V9151.test(errorTextV9151(error));
  }

  function recoveryErrorV9151(cause) {
    const error = new Error('Growth OS was updated. Reload this workspace tab to reconnect; saved scans and reviews are preserved.');
    error.name = 'GrowthOsExtensionReloadRequired';
    if (cause) error.cause = cause;
    return error;
  }

  function runtimeIsLiveV9151() {
    try {
      return Boolean(chrome?.runtime?.id && nativeRuntimeGetUrlV9151?.(''));
    } catch (_) {
      return false;
    }
  }

  function safeExtensionUrlV9151(path = '') {
    try {
      if (runtimeIsLiveV9151()) return nativeRuntimeGetUrlV9151(String(path || ''));
    } catch (_) {}
    try { return new URL(String(path || ''), initialBaseUrlV9151).href; }
    catch (_) { return initialBaseUrlV9151 || String(path || ''); }
  }

  function reloadNowV9151() {
    try { globalThis.location.reload(); }
    catch (_) { globalThis.location.href = globalThis.location.href; }
  }

  function mountRecoveryV9151() {
    if (!globalThis.document || document.getElementById('growth-os-context-recovery-v9151')) return;
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', mountRecoveryV9151, { once:true });
      return;
    }
    const host = document.createElement('section');
    host.id = 'growth-os-context-recovery-v9151';
    host.setAttribute('role', 'alertdialog');
    host.setAttribute('aria-modal', 'true');
    host.setAttribute('aria-labelledby', 'growth-os-context-title-v9151');
    host.innerHTML = `
      <style>
        #growth-os-context-recovery-v9151{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:max(18px,env(safe-area-inset-top)) max(18px,env(safe-area-inset-right)) max(18px,env(safe-area-inset-bottom)) max(18px,env(safe-area-inset-left));background:rgba(8,25,40,.78);font-family:Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;box-sizing:border-box;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
        #growth-os-context-recovery-v9151 *{box-sizing:border-box}
        #growth-os-context-recovery-v9151>div{width:min(440px,100%);padding:22px;border:1px solid rgba(255,255,255,.58);border-radius:18px;background:#f8fbfd;color:#173b5b;box-shadow:0 24px 70px rgba(0,0,0,.35);text-align:left}
        #growth-os-context-recovery-v9151 span{display:grid;width:40px;height:40px;place-items:center;margin-bottom:13px;border-radius:12px;background:#dceef8;color:#1f628b;font-size:13px;font-weight:900}
        #growth-os-context-recovery-v9151 h2{margin:0 0 7px;font-size:18px;line-height:1.2}
        #growth-os-context-recovery-v9151 p{margin:0;color:#536c82;font-size:12px;line-height:1.55}
        #growth-os-context-recovery-v9151 button{width:100%;min-height:46px;margin-top:17px;padding:10px 14px;border:0;border-radius:11px;background:#1f628b;color:#fff;font:800 13px/1.2 inherit;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
        #growth-os-context-recovery-v9151 button:focus-visible{outline:3px solid #d4875a;outline-offset:3px}
        #growth-os-context-recovery-v9151 small{display:block;margin-top:10px;color:#708598;font-size:10px;line-height:1.45}
        @media(max-width:560px){#growth-os-context-recovery-v9151{place-items:end center;padding:12px max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}#growth-os-context-recovery-v9151>div{padding:19px;border-radius:17px}}
        @media(prefers-reduced-motion:no-preference){#growth-os-context-recovery-v9151>div{animation:growthOsContextEnterV9151 .18s ease-out}@keyframes growthOsContextEnterV9151{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}}
      </style>
      <div>
        <span aria-hidden="true">GO</span>
        <h2 id="growth-os-context-title-v9151">Growth OS is reconnecting</h2>
        <p>${RECOVERY_MESSAGE_V9151} Your scans, reviews, settings and dossiers remain saved on this device.</p>
        <button type="button" data-growth-os-context-reload-v9151>Reload Growth OS now</button>
        <small>If the browser keeps this old tab open, close it once and open Growth OS again from the extension icon.</small>
      </div>`;
    host.querySelector('[data-growth-os-context-reload-v9151]')?.addEventListener('click', reloadNowV9151);
    document.body.appendChild(host);
    host.querySelector('button')?.focus({ preventScroll:true });
  }

  function scheduleOneReloadV9151() {
    if (reloadScheduledV9151) return;
    reloadScheduledV9151 = true;
    let previousAttempt = 0;
    try { previousAttempt = Number(sessionStorage.getItem(RELOAD_MARKER_V9151) || 0); } catch (_) {}
    const now = Date.now();
    if (previousAttempt && now - previousAttempt < 12_000) return;
    try { sessionStorage.setItem(RELOAD_MARKER_V9151, String(now)); } catch (_) {}
    globalThis.setTimeout(reloadNowV9151, 650);
  }

  function handleInvalidContextV9151(error) {
    if (invalidatedV9151) return recoveryErrorV9151(error);
    invalidatedV9151 = true;
    document?.documentElement?.setAttribute('data-growth-os-context', 'invalidated');
    mountRecoveryV9151();
    try {
      globalThis.dispatchEvent(new CustomEvent('growth-os-extension-context-invalidated', {
        detail:{ message:RECOVERY_MESSAGE_V9151, runtimeId:initialRuntimeIdV9151, version:initialManifestV9151?.version || '' }
      }));
    } catch (_) {}
    scheduleOneReloadV9151();
    return recoveryErrorV9151(error);
  }

  function wrapChromePromiseMethodV9151(owner, methodName) {
    if (!owner || typeof owner[methodName] !== 'function') return false;
    const native = owner[methodName].bind(owner);
    const wrapped = function growthOsContextAwareChromeCallV9151(...args) {
      const callbackIndex = args.length && typeof args[args.length - 1] === 'function' ? args.length - 1 : -1;
      if (callbackIndex >= 0) {
        const callback = args[callbackIndex];
        args[callbackIndex] = (...callbackArgs) => {
          let lastError = '';
          try { lastError = chrome?.runtime?.lastError?.message || ''; } catch (_) {}
          if (isContextInvalidatedErrorV9151(lastError)) handleInvalidContextV9151(new Error(lastError));
          callback(...callbackArgs);
        };
      }
      try {
        const result = native(...args);
        if (result && typeof result.then === 'function') {
          return result.catch((error) => {
            if (isContextInvalidatedErrorV9151(error)) throw handleInvalidContextV9151(error);
            throw error;
          });
        }
        return result;
      } catch (error) {
        if (!isContextInvalidatedErrorV9151(error)) throw error;
        const recovered = handleInvalidContextV9151(error);
        if (callbackIndex >= 0) {
          const defer = globalThis.queueMicrotask || ((task) => globalThis.setTimeout(task, 0));
          defer(() => args[callbackIndex](undefined));
          return undefined;
        }
        return Promise.reject(recovered);
      }
    };
    try {
      Object.defineProperty(owner, methodName, { configurable:true, writable:true, value:wrapped });
      return owner[methodName] === wrapped;
    } catch (_) {
      try { owner[methodName] = wrapped; return owner[methodName] === wrapped; }
      catch (_) { return false; }
    }
  }

  function wrapRuntimeSyncHelpersV9151() {
    if (!globalThis.chrome?.runtime) return;
    const runtime = chrome.runtime;
    if (nativeRuntimeGetUrlV9151) {
      try {
        runtime.getURL = (path = '') => {
          try { return nativeRuntimeGetUrlV9151(path); }
          catch (error) {
            if (isContextInvalidatedErrorV9151(error)) handleInvalidContextV9151(error);
            return safeExtensionUrlV9151(path);
          }
        };
      } catch (_) {}
    }
    if (nativeRuntimeGetManifestV9151 && initialManifestV9151) {
      try {
        runtime.getManifest = () => {
          try { return nativeRuntimeGetManifestV9151(); }
          catch (error) {
            if (isContextInvalidatedErrorV9151(error)) handleInvalidContextV9151(error);
            return initialManifestV9151;
          }
        };
      } catch (_) {}
    }
  }

  globalThis.addEventListener?.('unhandledrejection', (event) => {
    if (!isContextInvalidatedErrorV9151(event?.reason)) return;
    event.preventDefault?.();
    handleInvalidContextV9151(event.reason);
  }, true);
  globalThis.addEventListener?.('error', (event) => {
    if (!isContextInvalidatedErrorV9151(event?.error || event?.message)) return;
    event.preventDefault?.();
    handleInvalidContextV9151(event?.error || new Error(event?.message));
  }, true);

  wrapRuntimeSyncHelpersV9151();
  wrapChromePromiseMethodV9151(globalThis.chrome?.runtime, 'sendMessage');
  wrapChromePromiseMethodV9151(globalThis.chrome?.runtime, 'getPlatformInfo');
  for (const areaName of ['local', 'session', 'sync', 'managed']) {
    const area = globalThis.chrome?.storage?.[areaName];
    for (const method of ['get', 'set', 'remove', 'clear', 'getBytesInUse', 'setAccessLevel']) {
      wrapChromePromiseMethodV9151(area, method);
    }
  }
  for (const method of ['create', 'get', 'query', 'update', 'reload', 'remove']) {
    wrapChromePromiseMethodV9151(globalThis.chrome?.tabs, method);
  }
  for (const method of ['create', 'get', 'getAll', 'update', 'remove']) {
    wrapChromePromiseMethodV9151(globalThis.chrome?.windows, method);
  }

  globalThis.__growthOsExtensionContextV9151 = {
    installed:true,
    version:'9.16.0.0',
    isContextInvalidatedError:isContextInvalidatedErrorV9151,
    handleInvalidContext:handleInvalidContextV9151,
    safeExtensionUrl:safeExtensionUrlV9151,
    reload:reloadNowV9151,
    runtimeIsLive:runtimeIsLiveV9151
  };

  if (runtimeIsLiveV9151()) {
    // A successful fresh page load proves the one-shot recovery worked. Clear
    // the loop guard after startup so a later real update can recover too.
    globalThis.setTimeout(() => {
      try { sessionStorage.removeItem(RELOAD_MARKER_V9151); } catch (_) {}
    }, 2_000);
  } else {
    handleInvalidContextV9151(new Error('Extension context invalidated.'));
  }
})();
