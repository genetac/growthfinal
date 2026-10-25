const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const panel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'sidepanel.css'), 'utf8');
const dossierCss = fs.readFileSync(path.join(root, 'dossier.css'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const mobileResultsFixture = fs.readFileSync(path.join(root, 'tests/fixtures/google-maps-mobile-results.html'), 'utf8');
const mobileProfileFixture = fs.readFileSync(path.join(root, 'tests/fixtures/google-maps-mobile-profile.html'), 'utf8');

assert.equal(manifest.version, JSON.parse(fs.readFileSync(path.join(root, 'product.config.json'), 'utf8')).extensionRuntimeVersion, 'manifest and canonical product configuration must agree');
assert.equal(manifest.options_ui?.page, 'sidepanel.html', 'Android hosts need a normal-tab options entrypoint');
assert.equal(manifest.options_ui?.open_in_tab, true, 'the options fallback must open as a full browser tab');
assert(background.includes('openExtensionTabV9680') && background.includes("surface=${surface}"), 'the toolbar must have a mobile tab fallback');
assert(background.includes('executeScriptWithMobileRetryV9680'), 'Android inactive-tab injection must have one visible-tab retry');
assert(background.includes('[role="article"]') && background.includes('[role="listitem"]'), 'mobile Maps semantic result-card selectors must stay enabled');
assert(background.includes('readSemanticCards') && background.includes('syntheticMapsUrl'), 'href-less mobile Maps cards must have a semantic fallback collector');
assert(background.includes('a[href*="cid="]'), 'mobile CID links must stay supported');
assert(panel.includes('installResponsiveAndroidSurfaceV9680'), 'the extension UI must detect its Android/full-tab surface');
assert(css.includes('.mobile-extension-surface-v9680') && css.includes('min-height:44px'), 'touch targets and narrow layouts must remain mobile-safe');
assert(dossierCss.includes('touch-safe unified dossier') && dossierCss.includes('flex-wrap:nowrap'), 'the unified dossier must retain its mobile tab rail');
assert(mobileResultsFixture.includes('role="listitem"') && mobileResultsFixture.includes('maps?cid='), 'the mobile results fixture must cover semantic cards and CID URLs');
assert(mobileProfileFixture.includes('application/ld+json') && mobileProfileFixture.includes('PostalAddress'), 'the mobile profile fixture must cover structured-data fallback');

const storage = {};
const listeners = { action: [], message: [] };
const event = (sink = []) => ({ addListener(fn) { sink.push(fn); }, removeListener() {} });
const allKeys = (keys) => {
  if (keys == null) return { ...storage };
  const list = Array.isArray(keys) ? keys : [keys];
  return Object.fromEntries(list.filter((key) => Object.prototype.hasOwnProperty.call(storage, key)).map((key) => [key, storage[key]]));
};
const createdTabs = [];
const updatedTabs = [];
const sandbox = {
  console: { log() {}, warn() {}, error() {} },
  URL,
  URLSearchParams,
  AbortController,
  TextEncoder,
  TextDecoder,
  crypto: { randomUUID: () => '00000000-0000-4000-8000-000000000001', subtle: globalThis.crypto?.subtle },
  navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Mobile' },
  innerWidth: 412,
  innerHeight: 780,
  scrollY: 0,
  matchMedia: () => ({ matches: true }),
  getComputedStyle: (node) => ({ overflowY: node?.overflowY || 'visible' }),
  scrollBy({ top = 0 } = {}) { this.scrollY += top; },
  setTimeout() { return 0; },
  clearTimeout() {},
  setInterval() { return 0; },
  clearInterval() {},
  performance: { now: () => 0 },
  fetch: async () => { throw new Error('Network is not used in mobile DOM regression tests.'); },
  location: { origin: 'https://www.google.com', href: 'https://www.google.com/maps/search/restaurants+vilnius' },
  chrome: {
    action: { onClicked: event(listeners.action) },
    storage: {
      local: {
        async get(keys) { return allKeys(keys); },
        async set(value) { Object.assign(storage, value); },
        async remove(keys) { (Array.isArray(keys) ? keys : [keys]).forEach((key) => delete storage[key]); }
      },
      onChanged: event()
    },
    runtime: {
      id: 'mobile-test-extension',
      getManifest: () => manifest,
      getURL: (value = '') => `chrome-extension://mobile-test-extension/${value}`,
      getPlatformInfo: async () => ({ os: 'android' }),
      onMessage: event(listeners.message),
      onMessageExternal: event(),
      onInstalled: event(),
      onStartup: event(),
      sendNativeMessage() {}
    },
    alarms: { create: async () => {}, onAlarm: event() },
    permissions: { contains: async () => true, request: async () => true },
    tabs: {
      async create(options) { const tab = { id: 100 + createdTabs.length, windowId: 1, ...options }; createdTabs.push(tab); return tab; },
      async remove() {},
      async query() { return []; },
      async get(id) { return createdTabs.find((tab) => Number(tab.id) === Number(id)) || null; },
      async update(id, options) { updatedTabs.push({ id, ...options }); return { ...(createdTabs.find((tab) => Number(tab.id) === Number(id)) || { id }), ...options }; },
      onActivated: event(),
      onUpdated: event()
    },
    windows: {
      async getAll() { return []; },
      async create() { throw new Error('Android should not create a popup window.'); },
      async get() { return null; },
      async update() { return null; },
      onBoundsChanged: event(),
      onRemoved: event()
    },
    scripting: { executeScript: async () => [] }
  }
};
sandbox.globalThis = sandbox;
const context = vm.createContext(sandbox);
sandbox.importScripts = (...files) => {
  for (const file of files) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
};
vm.runInContext(background, context, { filename: 'background.js' });
sandbox.setTimeout = (fn) => { fn(); return 0; };

function textNode(value, attributes = {}) {
  return {
    innerText: value,
    textContent: value,
    getAttribute(name) { return attributes[name] || null; }
  };
}

function makeResultCard({ name, href, rating, reviews, address = null, phone = null, website = null }) {
  const scroll = makeResultCard.scroll;
  const heading = textNode(name);
  const addressNode = address ? textNode(address, { 'aria-label': `Address: ${address}` }) : null;
  const phoneAnchor = phone ? { getAttribute: (key) => key === 'href' ? `tel:${phone}` : null } : null;
  const websiteAnchor = website ? { href: website } : null;
  const card = {
    innerText: `${name}\n${rating}\n${reviews} reviews${address ? `\n${address}` : ''}`,
    textContent: `${name} ${rating} ${reviews} reviews ${address || ''}`,
    parentElement: scroll,
    scrollHeight: 120,
    clientHeight: 120,
    querySelector(selector) {
      if (/qBF1Pd|fontHeadlineSmall|role=\"heading\"|h2|h3/.test(selector)) return heading;
      if (selector === 'a[href^="tel:"]') return phoneAnchor;
      if (/address/i.test(selector)) return addressNode;
      return null;
    },
    querySelectorAll(selector) { return selector === 'a[href^="http"]' && websiteAnchor ? [websiteAnchor] : []; }
  };
  const anchor = {
    href,
    textContent: name,
    parentElement: card,
    getAttribute(nameKey) { return nameKey === 'aria-label' ? name : null; },
    closest() { return card; }
  };
  return { card, anchor };
}

makeResultCard.scroll = {
  overflowY: 'auto',
  scrollHeight: 2200,
  clientHeight: 520,
  scrollTop: 0,
  parentElement: null,
  scrollBy({ top = 0 } = {}) { this.scrollTop = Math.min(this.scrollTop + top, this.scrollHeight - this.clientHeight); }
};
const firstCard = makeResultCard({
  name: 'Amber Table',
  href: 'https://www.google.com/maps/place/Amber+Table/@54.6,25.2,17z/data=!4m2!3m1!1sfixture-a',
  rating: '4.7',
  reviews: '128',
  address: 'Vilniaus g. 1, Vilnius',
  phone: '+37060000001',
  website: 'https://amber-table.example/'
});
const secondCard = makeResultCard({
  name: 'No Site Bistro',
  href: 'https://www.google.com/maps?cid=987654321',
  rating: '4.3',
  reviews: '47'
});
const duplicateCid = { ...secondCard.anchor };

sandbox.document = {
  body: { innerText: 'Results for restaurants in Vilnius' },
  documentElement: { scrollHeight: 780, clientHeight: 780, scrollTop: 0 },
  scrollingElement: { scrollHeight: 780, clientHeight: 780, scrollTop: 0 },
  querySelector(selector) {
    if (selector === 'div[role="feed"]') return null;
    return null;
  },
  querySelectorAll(selector) {
    if (selector === 'main, [role="main"], [role="list"], section, div') return [makeResultCard.scroll];
    return [firstCard.anchor, secondCard.anchor, duplicateCid];
  }
};

(async () => {
  assert.equal(vm.runInContext("isSupportedMapsUrlV74('https://www.google.de/maps?output=search')", context), true, 'country-domain mobile Maps URLs must be accepted');
  assert.equal(vm.runInContext("isSupportedMapsUrlV74('https://www.google.com/maps')", context), true, 'Maps root without a trailing slash must be accepted');
  assert.equal(vm.runInContext("isSupportedMapsUrlV74('https://example.com/maps')", context), false, 'non-Google lookalike URLs must be rejected');
  assert.equal(vm.runInContext("mapsPlaceKey('https://www.google.com/maps?cid=987654321')", context), 'cid:987654321');

  const results = await vm.runInContext('collectMapsResultEntries(60)', context);
  assert.equal(results.length, 2, 'mobile semantic results must be captured and CID duplicates removed');
  assert.equal(results[0].fallback.name, 'Amber Table');
  assert.equal(results[0].fallback.address, 'Vilniaus g. 1, Vilnius');
  assert.equal(results[0].fallback.phone, '+37060000001');
  assert.equal(results[0].fallback.mapsWebsite, 'https://amber-table.example/');
  assert.equal(results[0].fallback.mapsCapture.domMode, 'mobile');
  assert.equal(results[1].fallback.mapsWebsite, null, 'a missing website must remain unknown/null');
  assert.deepEqual(results.map((entry) => entry.observedPosition), [1, 2], 'visible mobile order must remain deterministic');


  // Regression: visible Maps cards may be clickable without a stable place href.
  // Scout must still collect them and create deterministic Maps search URLs.
  function hrefLessCard(name, rating, reviews, address) {
    const heading = textNode(name);
    return {
      innerText: `${name}\n${rating}\n${reviews} reviews\n${address}`,
      textContent: `${name} ${rating} ${reviews} reviews ${address}`,
      parentElement: makeResultCard.scroll,
      scrollHeight: 120,
      clientHeight: 120,
      getAttribute(key) { return key === 'role' ? 'article' : null; },
      closest(selector) { return /role="main"|main|role="feed"|role="list"/.test(selector) ? makeResultCard.scroll : null; },
      querySelector(selector) {
        if (/qBF1Pd|fontHeadlineSmall|NrDZNb|role="heading"|h2|h3/.test(selector)) return heading;
        return null;
      },
      querySelectorAll() { return []; }
    };
  }
  const hrefLessA = hrefLessCard('Card Only Restaurant', '4.6', '88', 'Gedimino pr. 10, Vilnius');
  const hrefLessB = hrefLessCard('Second Card Cafe', '4.4', '51', 'Pilies g. 3, Vilnius');
  sandbox.document = {
    body: { innerText: 'Restaurants nearby' },
    documentElement: { scrollHeight: 780, clientHeight: 780, scrollTop: 0 },
    scrollingElement: { scrollHeight: 780, clientHeight: 780, scrollTop: 0 },
    querySelector(selector) { if (selector === 'div[role="feed"]') return null; return null; },
    querySelectorAll(selector) {
      if (selector === '*') return [];
      if (/div\.Nv2PK|role="article"|role="listitem"|data-result-index|data-cid/.test(selector)) return [hrefLessA, hrefLessB];
      if (/main, \[role="main"\], \[role="list"\], section, div|div\[role="feed"\], \[role="list"\], \[role="main"\], main, section, div/.test(selector)) return [makeResultCard.scroll];
      return [];
    }
  };
  sandbox.location = { origin: 'https://www.google.com', href: 'https://www.google.com/maps/search/restaurants/@54.6872,25.2797,14z', pathname: '/maps/search/restaurants/@54.6872,25.2797,14z' };
  const hrefLessSignal = vm.runInContext('detectMapsResultListV9161()', context);
  assert.equal(hrefLessSignal.cardCount, 2, 'semantic cards must make a visible Maps list detectable even without hrefs');
  const hrefLessResults = await vm.runInContext('collectMapsResultEntries(60)', context);
  assert.equal(hrefLessResults.length, 2, 'href-less visible business cards must enter the scan queue');
  assert.equal(hrefLessResults[0].fallback.name, 'Card Only Restaurant');
  assert.equal(hrefLessResults[0].fallback.address, 'Gedimino pr. 10, Vilnius');
  assert.equal(hrefLessResults[0].selectedMapsListCandidate, true);
  assert.equal(hrefLessResults[0].allowListCardFallback, true);
  assert.match(hrefLessResults[0].url, /google\.com\/maps\/search\/Card%20Only%20Restaurant/);

  assert.equal(listeners.action.length, 1, 'toolbar fallback must be registered when sidePanel is unavailable');
  listeners.action[0]({ id: 44 });
  await new Promise((resolve) => setImmediate(resolve));
  assert(createdTabs.some((tab) => /sidepanel\.html\?surface=mobile/.test(tab.url)), 'Android toolbar click must open the full mobile workspace tab');

  const dispatchRuntimeMessage = (message, sender = {}) => new Promise((resolve, reject) => {
    let handled = false;
    for (const listener of listeners.message) {
      if (listener(message, sender, resolve) === true) handled = true;
    }
    if (!handled) reject(new Error(`No runtime listener handled ${message.type}`));
  });
  const firstMinimize = await dispatchRuntimeMessage({ type: 'minimize-growth-os-to-maps-v9120' });
  assert.equal(firstMinimize.ok, true, 'mobile minimize must return a successful tab handoff');
  assert.equal(firstMinimize.created, true, 'mobile minimize must create Maps when no Maps tab exists');
  const mapsTabsAfterFirstMinimize = createdTabs.filter((tab) => /^https:\/\/www\.google\.com\/maps/.test(tab.url));
  assert.equal(mapsTabsAfterFirstMinimize.length, 1, 'the first minimize must create exactly one Maps tab');
  const secondMinimize = await dispatchRuntimeMessage({ type: 'minimize-growth-os-to-maps-v9120' });
  assert.equal(secondMinimize.created, false, 'a remembered Maps tab must be reused');
  assert.equal(createdTabs.filter((tab) => /^https:\/\/www\.google\.com\/maps/.test(tab.url)).length, 1, 'repeated minimize must not duplicate Maps');
  assert(updatedTabs.some((entry) => entry.id === mapsTabsAfterFirstMinimize[0].id && entry.active === true), 'the remembered Maps tab must become active');

  const schemaScript = { textContent: mobileProfileFixture.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1] };
  const h1 = textNode('Amber Table');
  const tel = { getAttribute: (name) => name === 'href' ? 'tel:+37060000001' : null };
  const website = { href: 'https://amber-table.example/', getAttribute: (name) => name === 'aria-label' ? 'Website' : null, closest: () => null };
  const rating = textNode('4.7', { 'aria-label': '4.7 stars' });
  const reviews = textNode('128 reviews', { 'aria-label': '128 reviews' });
  sandbox.document = {
    title: 'Amber Table - Google Maps',
    body: { innerText: 'Amber Table 4.7 stars 128 reviews' },
    querySelector(selector) {
      if (/h1/.test(selector)) return h1;
      if (selector === 'a[href^="tel:"]') return tel;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === 'script[type="application/ld+json"]') return [schemaScript];
      if (selector === 'a[href^="http"]') return [website];
      if (selector === '[aria-label]') return [rating, reviews];
      return [];
    }
  };
  sandbox.location = { origin: 'https://www.google.com', href: 'https://www.google.com/maps/place/Amber+Table' };
  const profile = await vm.runInContext('extractMapsPlaceDetails()', context);
  assert.equal(profile.name, 'Amber Table');
  assert.equal(profile.address, 'Vilniaus g. 1, Vilnius, LT-01102, LT');
  assert.equal(profile.phone, '+37060000001');
  assert.equal(profile.rating, '4.7');
  assert.equal(profile.reviewCount, 128);
  assert.equal(profile.mapsWebsite, 'https://amber-table.example/');
  assert.equal(profile.mapsCapture.domMode, 'mobile');
  assert.equal(profile.mapsCapture.structuredDataUsed, true);

  console.log('mobile-maps-dom-v9680: passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
