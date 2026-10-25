import { resolve } from 'node:path';
import { createBrowserWorkspace, mapsPageKind } from './browser-workspace.mjs';

export async function mapsSourceAttention(page) {
  const kind = mapsPageKind(page.url());
  if (kind === 'consent' || kind === 'verification') return kind;
  if (kind === 'maps' && await page.locator('form[action*="consent"], form[action*="/save"]').count()) return 'consent';
  return null;
}
export async function waitForMapsConsent(page, { onProgress, signal, deadline, now = Date.now }) {
  if (await mapsSourceAttention(page) !== 'consent') return null;
  onProgress({ stage: 'waiting-consent', detail: 'Google needs your consent choice. Use the live Maps panel below; this search continues after your choice.' });
  const until = Math.min(deadline - 18000, now() + 45000);
  while (now() < until) {
    signal?.throwIfAborted();
    await page.waitForTimeout(500);
    if (await mapsSourceAttention(page) !== 'consent') {
      onProgress({ stage: 'opening', detail: 'Google consent completed. Continuing this Maps search.' });
      return null;
    }
  }
  return { status: 'action-required', candidates: [], detail: 'Google is waiting for your consent choice in the live Maps panel. Choose there, then press Continue saved search. Your search is saved.' };
}

export function readMapsProfile() {
  const text = selector => document.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() || '';
  const aria = selector => document.querySelector(selector)?.getAttribute('aria-label') || '';
  const labelled = (selector, prefix) => (aria(selector) || text(selector)).replace(prefix, '').trim();
  const ratingText = aria('[role="img"][aria-label*="star"]') || aria('[role="img"][aria-label*="žvaigž"]') || text('.F7nice span[aria-hidden="true"]');
  const ratingMatch = ratingText.match(/([0-5](?:[.,]\d)?)/);
  const reviewText = aria('button[aria-label*="reviews"]') || aria('button[aria-label*="atsiliep"]') || text('.F7nice span[aria-label*="reviews"]') || text('.F7nice span[aria-label*="atsiliep"]');
  const reviewMatch = reviewText.match(/[\d][\d\s.,]*/);
  const reviewNumber = reviewMatch?.[0].replace(/\s/g, '').replace(/[.,](?=\d{3}(?:[.,]|$))/g, '') || '';
  const reviewCount = !/\d[\d.,]*\s*[kKmM]\b/.test(reviewText) && /^\d+$/.test(reviewNumber) ? Number(reviewNumber) : null;
  const websiteElement = document.querySelector('a[data-item-id="authority"]');
  let website = websiteElement?.getAttribute('href') || '';
  try { const url = new URL(website); if ((url.hostname === 'google.com' || url.hostname.endsWith('.google.com')) && url.pathname === '/url') website = url.searchParams.get('q') || url.searchParams.get('url') || ''; } catch { website = ''; }
  const placeId = new URL(location.href).searchParams.get('query_place_id') || '';
  return {
    name: text('h1.DUwDvf') || text('main h1') || text('h1'), category: text('button[jsaction*="category"]'),
    address: labelled('button[data-item-id="address"]', /^(Address|Adresas):\s*/i),
    phone: labelled('button[data-item-id^="phone:tel:"]', /^(Phone|Telefonas|Telefono numeris):\s*/i),
    website, placeId, mapsUrl: location.href, sourceUrl: location.href,
    socialProfiles: Array.from(document.querySelectorAll('main a[href], [role="main"] a[href]')).map(anchor => anchor.href).filter(value=>{try{return /(^|\.)(facebook\.com|fb\.com|instagram\.com|tiktok\.com|linkedin\.com)$/.test(new URL(value).hostname);}catch{return false;}}).slice(0,24),
    rating: ratingMatch ? Number(ratingMatch[1].replace(',', '.')) : null,
    reviewCount,
    websiteState: website ? 'observed-url' : 'unknown', observedAt: new Date().toISOString(),
    identityUncertainty: 'Observed public Maps profile. Confirm the exact business and location; website ownership is not verified.',
  };
}
// Keep observed result-card names/ratings when an individual profile is slow.
// Never substitute the input query for a name or infer an unobserved address.
export function readMapsSearchResults() {
  const seen = new Set();
  return Array.from(document.querySelectorAll('a[href*="/maps/place/"]')).flatMap(anchor => {
    const url = new URL(anchor.href);
    const name = (anchor.getAttribute('aria-label') || anchor.textContent || '').replace(/\s+/g, ' ').trim();
    if (!name || url.protocol !== 'https:' || url.hostname !== 'www.google.com' || seen.has(url.href)) return [];
    seen.add(url.href);
    const card = anchor.closest('.Nv2PK') || anchor.parentElement;
    const ratingText = card?.querySelector('.MW4etd')?.textContent || '';
    const reviewText = card?.querySelector('.UY7F9')?.textContent || '';
    const reviewNumber = reviewText.replace(/[()\s]/g, '').replace(/[.,](?=\d{3}(?:[.,]|$))/g, '');
    const rating = Number(ratingText.replace(',', '.'));
    return [{ name, mapsUrl: url.href, sourceUrl: url.href, rating: ratingText && rating >= 0 && rating <= 5 ? rating : null, reviewCount: /^\d+$/.test(reviewNumber) ? Number(reviewNumber) : null, observedAt: new Date().toISOString(), websiteState: 'unknown', identityUncertainty: 'Observed Maps result card. Profile details may be incomplete; confirm the exact location.' }];
  });
}
export function createMapsBrowserCollector({ profile = resolve('.growth-os-collector-profile'), headless = process.env.GROWTH_OS_COLLECTOR_HEADLESS !== 'false', launchContext } = {}) {
  let context, page, detailPage, collecting = false;
  const workspace = createBrowserWorkspace({ getPage: () => page, isCollecting: () => collecting });
  async function collect({ textQuery, limit = 5, mode = 'business', sourceMode = 'search', onProgress = () => {}, signal }) {
    if (sourceMode === 'current-view' && (!page || page.isClosed())) return { status: 'action-required', candidates: [], detail: 'Start a Maps search first. The live Maps panel has no open source to read.' };
    collecting = true;
    const abort = () => { void page?.close().catch(() => {}); void detailPage?.close().catch(() => {}); };
    signal?.addEventListener('abort', abort, { once: true });
    try {
    signal?.throwIfAborted();
    const deadline = Date.now() + 85000;
    const remaining = cap => Math.max(1, Math.min(cap, deadline - Date.now()));
    if (!context) {
      const chromium = launchContext ? { launchPersistentContext: launchContext } : (await import('@playwright/test')).chromium;
      const options = { timeout: remaining(15000), headless, locale: 'en-GB', viewport: { width: 1280, height: 900 } };
      try { context = await chromium.launchPersistentContext(profile, options); }
      catch (firstFailure) { try { context = await chromium.launchPersistentContext(profile, { ...options, channel: 'chrome' }); }
        catch (lastFailure) {
          const detail = String(lastFailure?.message || firstFailure?.message || 'Browser failed to start.');
          if (/SingletonLock|ProcessSingleton|already in use|user data directory.*in use/i.test(detail)) throw Error('The Growth OS collector browser profile is already in use. Close its previous browser window and restart the local launcher.');
          if (/executable.*exist|distribution.*not found/i.test(detail)) throw Error('Browser unavailable. Install Chromium once with npx playwright install chromium, or install Chrome.');
          throw Error('Collector browser could not start: ' + detail.slice(0, 350));
        } }
      context.on('close', () => { context = null; page = null; detailPage = null; });
      page = context.pages()[0] || await context.newPage();
    }
    if (!page || page.isClosed()) page = await context.newPage();
    signal?.throwIfAborted();
    onProgress({ stage: 'opening', detail: 'Loading the Maps search in the Growth OS browser.' });
    const searchUrl = 'https://www.google.com/maps/search/' + encodeURIComponent(textQuery) + '?hl=en';
    if (sourceMode !== 'current-view') await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: remaining(20000) });
    const consent = await waitForMapsConsent(page, { onProgress, signal, deadline });
    if (consent) return consent;
    if (await mapsSourceAttention(page) === 'verification') return { status: 'action-required', candidates: [], detail: 'Google requires verification. Complete it manually in the live Maps panel, then press Continue saved search.' };
    if (mapsPageKind(page.url()) !== 'maps') return { status: 'action-required', candidates: [], detail: 'The source has not returned to Maps. Use Retry saved search after completing Google’s requested action.' };
    // Observe a real rendered result, explicit empty notice, or consent state.
    try { await page.waitForFunction(() => document.querySelector('h1.DUwDvf, a[href*="/maps/place/"], form[action*="consent"]') || /No results found|Google Maps can.t find|Nieko nerasta/i.test(document.body.innerText), null, { timeout: remaining(15000) }); }
    catch { return { status: 'action-required', candidates: [], detail: 'Maps did not expose readable results. Inspect the collector browser for consent, verification, network errors or changed source markup.' }; }
    if (await mapsSourceAttention(page)) return { status: 'action-required', candidates: [], detail: 'Google needs a manual source action. Complete it in the live Maps panel, then press Continue saved search.' };
    onProgress({ stage: 'collecting', detail: 'Reading the visible Maps results. Businesses will appear for your confirmation.' });
    let cards = await page.evaluate(readMapsSearchResults);
    if (mode === 'market') {
      for (let attempt = 0; attempt < 4 && cards.length < limit && Date.now() < deadline - 15000; attempt++) {
        const feed = page.locator('[role="feed"]').first();
        if (!await feed.count()) break;
        const before = cards.length;
        await feed.evaluate(element => element.scrollBy(0, Math.max(500, element.clientHeight)));
        try { await page.waitForFunction(count => document.querySelectorAll('a[href*="/maps/place/"][aria-label]').length > count, before, { timeout: remaining(1500) }); } catch { /* A bounded scroll may reach the end. */ }
        cards = await page.evaluate(readMapsSearchResults);
        if (cards.length === before) break;
      }
    }
    const emptyObserved = !cards.length && /No results found|Google Maps can.t find|Nieko nerasta/i.test(await page.locator('body').innerText());
    const candidates = [];
    if (await page.locator('h1.DUwDvf').count()) {
      const observation = await page.evaluate(readMapsProfile);
      if (observation.name) candidates.push(observation);
    } else {
      if (!detailPage || detailPage.isClosed()) detailPage = await context.newPage();
      for (const [index, card] of cards.slice(0, limit).entries()) {
        signal?.throwIfAborted();
        if (Date.now() > deadline - 1000) { candidates.push(card); continue; }
        onProgress({ stage: 'collecting', detail: `Reading listing ${index + 1} of ${Math.min(limit, cards.length)}: ${card.name}` });
        try {
          await detailPage.goto(card.mapsUrl, { waitUntil: 'domcontentloaded', timeout: remaining(12000) });
          await detailPage.locator('h1.DUwDvf').waitFor({ timeout: remaining(4000) });
          const observation = await detailPage.evaluate(readMapsProfile);
          candidates.push(observation.name ? observation : card);
        } catch { signal?.throwIfAborted(); candidates.push(card); }
      }
    }
    if (!candidates.length && !emptyObserved) return { status: 'action-required', candidates: [], detail: 'No readable anchored profile was captured. Inspect Maps, then retry.' };
    return { status: 'complete', candidates, emptyObserved: !candidates.length && emptyObserved, truncated: cards.length >= limit || cards.length > candidates.length, detail: 'Bounded rendered Maps observations collected without Scout.' };
    } finally { collecting = false; signal?.removeEventListener('abort', abort); }
  }
  return { collect, ...workspace, close: async () => { await context?.close(); context = null; page = null; detailPage = null; } };
}
