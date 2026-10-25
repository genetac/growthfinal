// Read-only source readiness. Consent choices are exclusively operator actions.
export function classifyMapsSnapshot(snapshot) {
  let url; try { url = new URL(snapshot.url); } catch { return 'MAPS_NOT_READY'; }
  if (url.hostname === 'consent.google.com' || snapshot.consentForm) return 'CONSENT_REQUIRED';
  if (url.protocol === 'chrome-error:' || /ERR_(?:NETWORK|INTERNET|PROXY|CONNECTION|NAME_|TUNNEL)|net::ERR_/i.test(snapshot.navigationError || '') || /Your Internet access is blocked/.test(snapshot.text || '')) return 'NETWORK_FAILED';
  if (/\/sorry\//.test(url.pathname) || /unusual traffic|verify (?:that )?you are human/i.test(snapshot.text || '')) return 'VERIFICATION_REQUIRED';
  const mapsUrl = url.protocol === 'https:' && /^(?:www|maps)\.google\.(?:com|lt|co\.uk)$/.test(url.hostname) && url.pathname.startsWith('/maps');
  if (mapsUrl && ((snapshot.search && snapshot.scene) || (snapshot.main && (snapshot.feed || snapshot.place)))) return 'MAPS_READY';
  return 'MAPS_NOT_READY';
}

export async function inspectMapsPage(page, navigationError) {
  const snapshot = await page.evaluate(() => ({
    url: location.href,
    text: (document.body?.innerText || '').slice(0, 8000),
    consentForm: [...document.querySelectorAll('form[action]')].some(form => { try { return new URL(form.action).hostname === 'consent.google.com'; } catch { return false; } }),
    main: !!document.querySelector('[role="main"], main'),
    search: !!document.querySelector('#searchboxinput, input[role="combobox"], input[aria-label*="Search Google Maps" i]'),
    scene: !!document.querySelector('#scene, [aria-label="Map"] canvas'),
    feed: !!document.querySelector('[role="main"] [role="feed"], main [role="feed"]'),
    place: !!document.querySelector('[role="main"] h1, main h1') && !!document.querySelector('[data-item-id="address"], [data-item-id^="phone:"]'),
  })).catch(() => ({ url: page.url(), text: '', main: false }));
  if (navigationError) snapshot.navigationError = navigationError;
  return { ...snapshot, state: classifyMapsSnapshot(snapshot) };
}

export async function waitForMapsInterface(page, { timeoutMs = 30000, pollMs = 400, navigationError } = {}) {
  const deadline = Date.now() + timeoutMs;
  let snapshot;
  do {
    if (page.isClosed()) return { state: 'CLOSED', url: page.url() };
    snapshot = await inspectMapsPage(page, navigationError);
    if (snapshot.state !== 'MAPS_NOT_READY') return snapshot;
    await page.waitForTimeout(Math.min(pollMs, Math.max(0, deadline - Date.now())));
  } while (Date.now() < deadline);
  return snapshot;
}

export async function ensureMapsReady(page, { originalUrl, chooseConsent, onState = () => {}, timeoutMs = 30000, pollMs = 400 }) {
  while (!page.isClosed()) {
    let navigationError;
    try { await page.goto(originalUrl, { waitUntil: 'domcontentloaded', timeout: timeoutMs }); }
    catch (error) { navigationError = error.message; }
    const snapshot = await waitForMapsInterface(page, { timeoutMs, pollMs, navigationError });
    await onState(snapshot);
    if (snapshot.state !== 'CONSENT_REQUIRED' || !chooseConsent) return snapshot;
    // The callback must wait for a human choice. Never click Accept/Reject here.
    if (await chooseConsent(snapshot) === false) return snapshot;
    // Resume the exact original Maps URL, never a consent URL's arbitrary return parameter.
  }
  return { state: 'CLOSED', url: originalUrl };
}
