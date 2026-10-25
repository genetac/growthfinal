// Growth OS Maps Gateway + mobile workspace toggle.
//
// v9.16.2: the content script is now a persistent Maps evidence gateway on
// every supported Maps tab. It continuously observes the live result list so
// Android MV3 worker suspension / one-shot script injection cannot make a
// visibly populated Maps list look empty. The floating GO button remains
// mobile-only; the evidence gateway runs on desktop and mobile.
;(function installGrowthOsMapsGatewayV9162() {
  if (window !== window.top) return;
  if (globalThis.__growthOsMapsGatewayV9185Installed) return;
  globalThis.__growthOsMapsGatewayV9185Installed = true;

  const clean = (value) => String(value || '').replace(/\s+/g, ' ').trim();
  const usableName = (value) => {
    const name = clean(value);
    if (!name || name.length < 2 || name.length > 160) return false;
    if (/^(?:directions?|website|phone|address|share|save|nearby|open|closed|results?|filters?|photos?|menu|reviews?|overview|updates?|search|back|more)$/i.test(name)) return false;
    return /[A-Za-zÀ-žĄČĘĖĮŠŲŪŽąčęėįšųūž]/.test(name);
  };
  const roots = () => {
    const output = [document];
    try {
      for (const node of document.querySelectorAll('*')) if (node?.shadowRoot) output.push(node.shadowRoot);
    } catch (_) {}
    return output;
  };
  const qsa = (selector) => {
    const output = []; const seen = new Set();
    for (const root of roots()) {
      let nodes = [];
      try { nodes = root.querySelectorAll?.(selector) || []; } catch (_) { nodes = []; }
      for (const node of nodes) if (!seen.has(node)) { seen.add(node); output.push(node); }
    }
    return output;
  };
  const externalWebsite = (href) => {
    try {
      const parsed = new URL(href, location.href);
      return /(^|\.)(google\.|gstatic\.com|googleusercontent\.com)/i.test(parsed.hostname) ? null : parsed.href;
    } catch (_) { return null; }
  };
  const normalizeMapsUrl = (href) => {
    try {
      const url = new URL(href, location.href);
      if (!/^https:$/.test(url.protocol) || !/(^|\.)google\./i.test(url.hostname)) return null;
      const placePath = /\/(?:maps\/)?place\/[^/]+/i.test(url.pathname);
      const stableId = ['cid','query_place_id','place_id','ftid'].some((name) => String(url.searchParams.get(name) || '').trim()) || /^place_id\s*:/i.test(String(url.searchParams.get('q') || ''));
      if (!placePath && !stableId) return null;
      url.hash = '';
      return url.href;
    } catch (_) { return null; }
  };
  const placeIdentity = (href) => {
    try {
      const url = new URL(href, location.href);
      for (const name of ['cid','query_place_id','place_id','ftid']) {
        const value = String(url.searchParams.get(name) || '').trim();
        if (value) return `${name}:${value}`.toLowerCase();
      }
      const queryId = String(url.searchParams.get('q') || '').trim().match(/^place_id\s*:\s*(.+)$/i);
      if (queryId?.[1]) return `place_id:${queryId[1]}`.toLowerCase();
      const path = url.pathname.match(/\/(?:maps\/)?place\/[^/]+\/?/i)?.[0] || url.pathname;
      return decodeURIComponent(path).toLowerCase();
    } catch (_) { return clean(href).toLowerCase(); }
  };
  const queryText = (root, selectors) => {
    for (const selector of selectors) {
      try {
        const node = root?.querySelector?.(selector);
        const value = clean(node?.getAttribute?.('aria-label') || node?.innerText || node?.textContent);
        if (value) return value;
      } catch (_) {}
    }
    return '';
  };
  const likelyAddressFromLines = (raw, name) => {
    const lines = String(raw || '').split(/\n+/).map(clean).filter(Boolean).filter((line) => line !== name);
    return lines.find((line) => ((/\d/.test(line) && /(?:\bg\.|\bpr\.|gatv|street|\bst\.?\b|road|\brd\.?\b|avenue|\bave\.?\b|plentas|prospekt|alėja|aikšt|kelias|road|street)/i.test(line)) || /(?:LT-)?\d{5}/i.test(line))) || '';
  };
  const cardFacts = (card, anchor = null, forcedName = '') => {
    const raw = String(card?.innerText || card?.textContent || '');
    const text = clean(raw);
    const anchorName = clean(anchor?.getAttribute?.('aria-label') || anchor?.textContent);
    const name = (usableName(forcedName) ? clean(forcedName) : '')
      || (usableName(anchorName) ? anchorName : '')
      || queryText(card, ['.qBF1Pd','.fontHeadlineSmall','.NrDZNb','[role="heading"]','h2','h3']);
    if (!usableName(name)) return null;
    const ratingMatch = text.match(/(?:^|\s)([0-5][.,][0-9])(?:\s|$)/);
    const reviewMatch = text.match(/(?:\(|\b)(\d[\d\s,.]*)\s*(?:review|atsiliep|reseña|avis)/i);
    let address = queryText(card, ['[data-item-id="address"]','[aria-label^="Address:"]','[aria-label^="Adresas:"]','[aria-label^="Dirección:"]','[aria-label^="Adresse:"]']);
    address = address ? address.replace(/^(address|adresas|dirección|adresse)\s*:\s*/i, '') : likelyAddressFromLines(raw, name);
    const phoneCandidates = [];
    try {
      for (const node of card?.querySelectorAll?.('a[href^="tel:"], [data-item-id^="phone"], [aria-label*="phone" i], [aria-label*="telefon" i]') || []) {
        for (const rawValue of [node.getAttribute?.('href'), node.getAttribute?.('data-item-id'), node.getAttribute?.('aria-label'), node.innerText || node.textContent]) {
          const value = clean(rawValue).replace(/^phone:tel:/i, '').replace(/^tel:/i, '').replace(/^(?:phone|telefonas)\s*:?\s*/i, '');
          const match = value.match(/(?:\+?\d[\d\s().-]{5,}\d)/);
          if (match) phoneCandidates.push(clean(match[0]));
        }
      }
    } catch (_) {}
    const hours = queryText(card, [
      '[data-item-id="oh"]','[data-item-id^="oh:"]',
      '[aria-label*="opening hours" i]','[aria-label*="business hours" i]',
      '[aria-label*="darbo laikas" i]','[aria-label*="darbo valandos" i]'
    ]);
    let site = null;
    try { site = [...(card?.querySelectorAll?.('a[href^="http"]') || [])].map((node) => externalWebsite(node.href)).find(Boolean) || null; } catch (_) {}
    return {
      name,
      address: address || null,
      phone: phoneCandidates[0] || null,
      hours: hours || null,
      rating: ratingMatch?.[1] ? Number(String(ratingMatch[1]).replace(',', '.')) : null,
      reviewCount: reviewMatch ? Number(reviewMatch[1].replace(/[^\d]/g, '')) : null,
      mapsWebsite: site || null
    };
  };
  const findCardForHeading = (heading) => {
    let current = heading;
    for (let depth = 0; current && depth < 9; depth += 1, current = current.parentElement) {
      const role = String(current.getAttribute?.('role') || '').toLowerCase();
      const cls = String(current.className || '');
      if (role === 'article' || role === 'listitem' || /\bNv2PK\b/.test(cls) || current.hasAttribute?.('data-result-index') || current.hasAttribute?.('data-cid')) return current;
      const parent = current.parentElement;
      if (parent && String(parent.getAttribute?.('role') || '').toLowerCase() === 'feed') return current;
    }
    return heading?.parentElement || null;
  };
  const businessSignal = (card) => {
    const text = clean(card?.innerText || card?.textContent);
    if (!text) return false;
    return /(?:[0-5][.,][0-9]|reviews?|atsiliep|stars?|žvaigžd|open|closed|atidar|uždar|€|\$)/i.test(text)
      || Boolean(card?.getAttribute?.('data-cid'))
      || ['article','listitem'].includes(String(card?.getAttribute?.('role') || '').toLowerCase())
      || Boolean(card?.closest?.('div[role="feed"], [role="list"]'));
  };

  // v9.18.5 — persistent ACTIVE PROFILE observation, read-only. Result cards are useful
  // for market scans, but an opened Maps business profile is a different DOM
  // surface and its hours are often lazy-rendered. Keep the strongest observed
  // profile facts across mutations so a later scan cannot miss what the user
  // already saw on screen.
  let liveActiveProfile = {};
  const profileTextValue = (node) => clean(node?.getAttribute?.('aria-label') || node?.getAttribute?.('data-tooltip') || node?.getAttribute?.('title') || node?.innerText || node?.textContent);
  const suspiciousHoursUiV1260 = (raw) => /(?:\b360\s*view\b|street\s*view|photo\s*sphere|panorama|photos?\s*(?:view|gallery)?)/iu.test(clean(raw));
  const mergeActiveProfile = (prior = {}, fresh = {}) => {
    const out = { ...(prior || {}) };
    if (suspiciousHoursUiV1260(out.hours)) out.hours = null;
    for (const field of ['name','address','phone','hours','mapsWebsite','category']) {
      const value = clean(fresh?.[field]);
      if (value) {
        if (field === 'hours') {
          if (suspiciousHoursUiV1260(value)) continue;
          const score = (v) => {
            const text = clean(v);
            const days = (text.match(/(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|pirmadien|antradien|tre[cč]iadien|ketvirtadien|penktadien|[šs]e[šs]tadien|sekmadien|(?:^|[;,:\s])(?:pr|an|tr|kt|pn|[šs]t|sk)(?=$|[;,:\s]))/giu) || []).length;
            return days * 100 + Math.min(80, text.length);
          };
          if (!out.hours || score(value) >= score(out.hours)) out.hours = value;
        } else if (!out[field] || value.length >= clean(out[field]).length) out[field] = value;
      }
    }
    for (const field of ['rating','reviewCount']) if (fresh?.[field] !== null && fresh?.[field] !== undefined && fresh?.[field] !== '') out[field] = fresh[field];
    if (fresh?.activeProfileDetected) out.activeProfileDetected = true;
    out.mapsObservationStatus = { ...(prior?.mapsObservationStatus || {}), ...(fresh?.mapsObservationStatus || {}) };
    out.observedMapsUrl = fresh?.observedMapsUrl || prior?.observedMapsUrl || location.href;
    out.mapsCapture = { ...(prior?.mapsCapture || {}), ...(fresh?.mapsCapture || {}), source:'maps-content-live-profile' };
    return out;
  };
  const readActiveProfileHours = () => {
    const dayPattern = /(?:monday|mon\b|tuesday|tue(?:s)?\b|wednesday|wed\b|thursday|thu(?:rs)?\b|friday|fri\b|saturday|sat\b|sunday|sun\b|pirmadien|antradien|tre[cč]iadien|ketvirtadien|penktadien|[šs]e[šs]tadien|sekmadien|(?:^|[;,:\s])(?:pr|an|tr|kt|pn|[šs]t|sk)(?=$|[;,:\s]))/giu;
    const clockTimePattern = /(?:\b(?:[01]?\d|2[0-3])(?::[0-5]\d)\s*(?:am|pm)?\b|\b(?:1[0-2]|0?[1-9])\s*(?:am|pm)\b)/iu;
    const explicitStatusPattern = /(?:open\s+now|closed\s+now|currently\s+(?:open|closed)|atidaryta|u[žz]daryta|dabar\s+(?:atidaryta|u[žz]daryta))/iu;
    const scheduleWordPattern = /(?:24\s*(?:hours?|val(?:andas?)?)|vis[aą]\s+par[aą]|closes?\s+(?:at\s+)?\d|opens?\s+(?:at\s+)?\d|atidaryt|u[žz]daryt|atidarom|u[žz]darom|atsidar|u[žz]sidar|dirba|veikia)/iu;
    const nonHoursUiPattern = /(?:\b360\s*view\b|street\s*view|photo\s*sphere|panorama|photos?\s*(?:view|gallery)?)/iu;
    const timePattern = /(?:\b(?:[01]?\d|2[0-3])(?::[0-5]\d)\s*(?:am|pm)?\b|\b(?:1[0-2]|0?[1-9])\s*(?:am|pm)\b|24\s*(?:hours?|val(?:andas?)?)|vis[aą]\s+par[aą]|closes?\s+(?:at\s+)?\d|opens?\s+(?:at\s+)?\d|open\s+now|closed\s+now|currently\s+(?:open|closed)|atidaryt|u[žz]daryt|atidarom|u[žz]darom|atsidar|u[žz]sidar|dirba|veikia)/iu;
    const candidates = [];
    const add = (raw, base = 0) => {
      const value = clean(raw).replace(/^(?:opening|business)\s+hours?\s*:?\s*/iu, '').replace(/^darbo\s+(?:laikas|valandos)\s*:?\s*/iu, '');
      if (!value || value.length > 700 || nonHoursUiPattern.test(value)) return;
      const days = value.match(dayPattern) || [];
      const hasClock = clockTimePattern.test(value);
      const hasStatus = explicitStatusPattern.test(value);
      const hasSchedule = scheduleWordPattern.test(value);
      // Bare Maps controls such as “Opens 360 view” are navigation affordances,
      // not business-hour evidence. Require an actual time/day/status signal.
      if (!days.length && !hasClock && !hasStatus && !hasSchedule) return;
      if (/\bopens?\b/iu.test(value) && !days.length && !hasClock && !hasStatus && !/opens?\s+(?:at\s+)?\d/iu.test(value)) return;
      const score = base + days.length * 100 + (hasClock ? 25 : 0) + (hasStatus ? 15 : 0) + Math.min(60, value.length);
      if (!candidates.some((entry) => entry.value === value)) candidates.push({ value, score });
    };
    const selectors = [
      '[data-item-id="oh"]','[data-item-id^="oh:"]',
      '[aria-label*="opening hours" i]','[aria-label*="business hours" i]',
      '[aria-label*="darbo laikas" i]','[aria-label*="darbo valandos" i]',
      '[aria-label*="atidaryt" i]','[aria-label*="uždaryt" i]','[aria-label*="uzdaryt" i]',
      '[aria-label*="atidarom" i]','[aria-label*="uždarom" i]','[aria-label*="uzdarom" i]',
      '[aria-label*="closes" i]','[aria-label*="opens" i]','[aria-label*="dirba" i]',
      '[data-tooltip*="hours" i]','[data-tooltip*="laikas" i]','[data-tooltip*="valand" i]'
    ].join(',');
    for (const node of qsa(selectors)) {
      add(node.getAttribute?.('aria-label'), 180);
      add(node.getAttribute?.('data-tooltip'), 170);
      add(node.getAttribute?.('title'), 150);
      add(node.innerText || node.textContent, 120);
    }
    const individualRows = [];
    for (const node of qsa('[aria-label], [data-tooltip]')) {
      for (const raw of [node.getAttribute?.('aria-label'), node.getAttribute?.('data-tooltip')]) {
        const value = clean(raw);
        if (!value || value.length > 220) continue;
        const days = value.match(dayPattern) || [];
        if (days.length >= 2 && timePattern.test(value)) add(value, 250);
        else if (days.length >= 1 && timePattern.test(value) && !individualRows.includes(value)) individualRows.push(value);
      }
    }
    if (individualRows.length >= 2) add(individualRows.slice(0,7).join('; '), 320);
    else if (individualRows.length === 1) add(individualRows[0], 140);
    const lines = String(document.body?.innerText || '').split(/\n+/).map(clean).filter(Boolean);
    const pairs = [];
    for (let i=0;i<lines.length;i+=1) {
      const line = lines[i];
      if (!nonHoursUiPattern.test(line) && /(?:open|closed|closes?|opens?|atidaryt|u[žz]daryt|atidarom|u[žz]darom|atsidar|u[žz]sidar|dirba|veikia)/iu.test(line) && timePattern.test(line) && line.length <= 220) add(line, 110);
      if (!(line.match(dayPattern) || []).length) continue;
      let combined = line;
      if (!timePattern.test(combined)) {
        for (let j=1;j<=2 && i+j<lines.length;j+=1) {
          const next=lines[i+j];
          if ((next.match(dayPattern)||[]).length) break;
          if (timePattern.test(next)) { combined=`${line} ${next}`; break; }
        }
      }
      if (timePattern.test(combined) && !pairs.includes(combined)) pairs.push(combined);
    }
    if (pairs.length >= 2) add(pairs.slice(0,7).join('; '), 300);
    return candidates.sort((a,b)=>b.score-a.score || b.value.length-a.value.length)[0]?.value || null;
  };
  const readActiveProfile = () => {
    const name = queryText(document, ['h1.DUwDvf','h1.fontHeadlineLarge','[role="main"] h1','main h1','[role="main"] [role="heading"][aria-level="1"]']);
    if (!usableName(name)) return null;
    let address = queryText(document, ['[data-item-id="address"]','[aria-label^="Address:" i]','[aria-label^="Adresas:" i]']);
    address = clean(address).replace(/^(?:address|adresas)\s*:?\s*/iu,'') || '';
    let phone = '';
    for (const node of qsa('a[href^="tel:"], [data-item-id^="phone"], [aria-label*="phone" i], [aria-label*="telefon" i]')) {
      const raw = [node.getAttribute?.('href'),node.getAttribute?.('data-item-id'),node.getAttribute?.('aria-label'),node.innerText||node.textContent].map(clean).join(' ');
      const match = raw.replace(/phone:tel:|tel:/ig,' ').match(/(?:\+?\d[\d\s().-]{5,}\d)/);
      if (match) { phone=clean(match[0]); break; }
    }
    let mapsWebsite = null;
    for (const node of qsa('a[data-item-id="authority"], [data-item-id="authority"] a[href^="http"], a[aria-label*="website" i], a[aria-label*="svetain" i]')) {
      mapsWebsite = externalWebsite(node.href || node.getAttribute?.('href'));
      if (mapsWebsite) break;
    }
    const hours = readActiveProfileHours();
    const activeProfileDetected = Boolean(name && (address || phone || hours || mapsWebsite || qsa('[data-item-id="address"], [data-item-id^="phone"]')[0]));
    const facts = {
      name, address:address||null, phone:phone||null, hours:hours||null, mapsWebsite:mapsWebsite||null, activeProfileDetected,
      mapsObservationStatus:{ name:'observed', address:address?'observed':'not-observed', phone:phone?'observed':'not-observed', hours:hours?'observed':'not-observed', website:mapsWebsite?'observed':'not-observed' },
      observedMapsUrl:location.href, mapsCapture:{ evidenceScope:'active-place-profile', source:'maps-content-live-profile', domMode:/android|mobile/i.test(String(navigator.userAgent||''))||innerWidth<=768?'mobile':'desktop' }
    };
    return facts;
  };
  const refreshActiveProfile = () => {
    try {
      const facts=readActiveProfile();
      if (facts?.name) {
        const priorName=clean(liveActiveProfile?.name).toLowerCase();
        const nextName=clean(facts.name).toLowerCase();
        if (priorName && nextName && priorName!==nextName) liveActiveProfile={};
        liveActiveProfile=mergeActiveProfile(liveActiveProfile,facts);
      }
    } catch (_) {}
    return liveActiveProfile;
  };
  const expandHoursAndRefresh = async () => {
    // v9.18.5 — compatibility name retained for older callers, but this is
    // deliberately READ-ONLY. Never click the Maps hours row (or any Maps UI
    // element); a stale selector can otherwise open Photos or another action.
    refreshActiveProfile();
    await new Promise((resolve)=>setTimeout(resolve,120));
    refreshActiveProfile();
    return liveActiveProfile;
  };

  const live = new Map();
  let lastContextKey = '';
  let mutationTimer = 0;
  const contextKey = () => {
    try {
      const url = new URL(location.href);
      return `${url.pathname}|${url.searchParams.get('q') || ''}`;
    } catch (_) { return location.href; }
  };
  const syntheticMapsUrl = (facts) => {
    const query = [facts?.name, facts?.address].filter(Boolean).join(' ').trim();
    return query ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}` : null;
  };
  const add = (facts, url = '', node = null) => {
    if (!facts?.name) return;
    const stableUrl = normalizeMapsUrl(url || '');
    const key = stableUrl ? placeIdentity(stableUrl) : `card:${clean(facts.name).toLowerCase()}|${clean(facts.address).toLowerCase()}`;
    if (!key) return;
    const existing = live.get(key) || {};
    live.set(key, {
      ...existing,
      url: stableUrl || existing.url || syntheticMapsUrl(facts),
      _mapsKey: key,
      fallback: {
        ...(existing.fallback || {}),
        ...facts,
        mapsCapture: {
          ...(existing.fallback?.mapsCapture || {}),
          domMode: /android|mobile/i.test(String(navigator.userAgent || '')) || innerWidth <= 768 ? 'mobile' : 'desktop',
          evidenceScope: 'persistent-visible-search-result-card',
          source: 'maps-content-gateway',
          syntheticMapsUrl: !stableUrl
        }
      },
      selectedMapsListCandidate: true,
      allowListCardFallback: true,
      syntheticMapsSearch: !stableUrl,
      observedAt: Date.now()
    });
  };
  const scanDom = () => {
    const key = contextKey();
    if (key !== lastContextKey) {
      // Search navigation should start a fresh list snapshot. Preserve data when
      // only virtualized cards disappear within the same search context.
      live.clear();
      liveActiveProfile = {};
      lastContextKey = key;
    }

    refreshActiveProfile();

    const anchorSelector = 'a.hfpxzc[href], a[href*="/maps/place/"], a[href*="/place/"], a[href*="cid="], a[href*="query_place_id="], a[href*="place_id="], a[href*="ftid="]';
    for (const anchor of qsa(anchorSelector)) {
      const stableUrl = normalizeMapsUrl(anchor.href);
      if (!stableUrl) continue;
      const card = anchor.closest?.('div.Nv2PK, [role="article"], [role="listitem"], article, li, [data-result-index], [data-cid]') || findCardForHeading(anchor) || anchor.parentElement;
      const facts = cardFacts(card, anchor);
      if (facts && businessSignal(card)) add(facts, stableUrl, card);
    }

    const cards = qsa('div.Nv2PK, [role="article"], [role="listitem"], [data-result-index], [data-cid]');
    for (const card of cards) {
      if (!businessSignal(card)) continue;
      let anchor = null;
      try { anchor = card.querySelector?.(anchorSelector); } catch (_) {}
      const facts = cardFacts(card, anchor);
      if (facts) add(facts, anchor?.href || '', card);
    }

    // The strongest markup-independent fallback: Google still needs accessible
    // names for result headings. Ascend from each heading to its result row.
    for (const heading of qsa('div[role="feed"] [role="heading"], [role="list"] [role="heading"], div[role="feed"] h2, div[role="feed"] h3, [role="list"] h2, [role="list"] h3')) {
      const name = clean(heading.getAttribute?.('aria-label') || heading.innerText || heading.textContent);
      if (!usableName(name)) continue;
      const card = findCardForHeading(heading);
      if (!card || !businessSignal(card)) continue;
      let anchor = null;
      try { anchor = card.querySelector?.(anchorSelector); } catch (_) {}
      const facts = cardFacts(card, anchor, name);
      if (facts) add(facts, anchor?.href || '', card);
    }
    return snapshot();
  };
  const snapshot = (maxResults = 100) => {
    const entries = [...live.values()].sort((a,b) => Number(a.observedAt || 0) - Number(b.observedAt || 0)).slice(0, Math.max(1, Number(maxResults || 100)));
    return entries.map((entry, index) => ({ ...entry, observedPosition: index + 1 }));
  };
  const findScrollTarget = () => {
    const feed = qsa('div[role="feed"]')[0] || null;
    if (feed && Number(feed.scrollHeight || 0) > Number(feed.clientHeight || 0) + 8) return feed;
    const candidates = qsa('[role="list"], [role="main"], main, section, div');
    for (const node of candidates.slice(0, 600)) {
      if (Number(node.scrollHeight || 0) <= Number(node.clientHeight || 0) + 8) continue;
      let overflow = '';
      try { overflow = getComputedStyle(node).overflowY || ''; } catch (_) {}
      if (/(auto|scroll|overlay)/i.test(overflow)) return node;
    }
    return document.scrollingElement || document.documentElement;
  };
  const scrollAndCollect = async (maxResults = 100) => {
    scanDom();
    const target = findScrollTarget();
    let unchanged = 0;
    let previousCount = live.size;
    let previousTop = Number(target?.scrollTop || window.scrollY || 0);
    for (let step = 0; step < 34 && live.size < maxResults; step += 1) {
      const distance = Math.max(420, Math.floor(Number(target?.clientHeight || innerHeight || 700) * 0.82));
      try {
        if (target === document.scrollingElement || target === document.documentElement || target === document.body) window.scrollBy({ top: distance, behavior: 'auto' });
        else if (typeof target?.scrollBy === 'function') target.scrollBy({ top: distance, behavior: 'auto' });
        else if (target) target.scrollTop = Number(target.scrollTop || 0) + distance;
      } catch (_) {}
      await new Promise((resolve) => setTimeout(resolve, 430));
      scanDom();
      const top = Number(target?.scrollTop || window.scrollY || 0);
      if (live.size === previousCount && top === previousTop) unchanged += 1; else unchanged = 0;
      previousCount = live.size; previousTop = top;
      if (unchanged >= 4) break;
    }
    return snapshot(maxResults);
  };

  scanDom();
  try {
    const observer = new MutationObserver(() => {
      clearTimeout(mutationTimer);
      mutationTimer = setTimeout(() => { try { scanDom(); } catch (_) {} }, 180);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href','aria-label','role','data-cid','data-result-index'] });
  } catch (_) {}
  window.addEventListener('popstate', () => setTimeout(scanDom, 50));
  window.addEventListener('hashchange', () => setTimeout(scanDom, 50));

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const type = String(message?.type || '');
    if (!['growth-os-maps-snapshot-v9162','growth-os-maps-collect-v9162','growth-os-maps-active-profile-v9185'].includes(type)) return;
    (async () => {
      const maxResults = Math.max(1, Math.min(200, Number(message?.maxResults || 100)));
      const entries = type === 'growth-os-maps-collect-v9162' ? await scrollAndCollect(maxResults) : (scanDom(), snapshot(maxResults));
      await expandHoursAndRefresh();
      sendResponse({ ok: true, entries, count: entries.length, activeProfile: liveActiveProfile?.name ? { ...liveActiveProfile } : null, hasFeed: Boolean(qsa('div[role="feed"], [role="list"]').length), url: location.href, gatewayVersion: '9.18.5' });
    })().catch((error) => sendResponse({ ok: false, error: error?.message || 'Maps gateway collection failed.' }));
    return true;
  });

  // Mobile workspace toggle (UI only). The evidence gateway above remains
  // installed on desktop too.
  if (document.getElementById('growth-os-maps-toggle-v9120')) return;
  const workspaceUrlV9151 = chrome.runtime.getURL('sidepanel.html?surface=mobile');
  const mobileSurface = /android|mobile/i.test(String(navigator.userAgent || ''))
    || Boolean(window.matchMedia?.('(pointer: coarse)')?.matches)
    || (Number(navigator.maxTouchPoints || 0) > 0 && window.innerWidth <= 1100);
  if (!mobileSurface) return;

  const host = document.createElement('div');
  host.id = 'growth-os-maps-toggle-v9120';
  host.setAttribute('data-growth-os-control', 'workspace-toggle');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host{all:initial}
      button{position:fixed;right:max(14px,env(safe-area-inset-right));bottom:calc(92px + env(safe-area-inset-bottom));z-index:2147483646;display:grid;place-items:center;width:58px;height:58px;margin:0;padding:0;border:2px solid rgba(255,255,255,.94);border-radius:18px;background:linear-gradient(145deg,#1c6ca5,#12466f);color:#fff;box-shadow:0 8px 24px rgba(8,43,70,.35);font:900 15px/1 Arial,Helvetica,sans-serif;letter-spacing:.03em;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;transition:transform .14s ease,box-shadow .14s ease,opacity .14s ease}
      button:hover{transform:translateY(-2px);box-shadow:0 11px 27px rgba(8,43,70,.4)} button:active{transform:scale(.96)} button:focus-visible{outline:3px solid #ffca64;outline-offset:3px} button[aria-busy="true"]{opacity:.76;cursor:wait}
      small{position:absolute;right:0;bottom:64px;width:max-content;max-width:150px;padding:6px 8px;border-radius:8px;background:rgba(17,45,67,.94);color:#fff;font:700 10px/1.25 Arial,Helvetica,sans-serif;letter-spacing:0;opacity:0;pointer-events:none;transform:translateY(4px);transition:opacity .14s ease,transform .14s ease}
      button:hover small,button:focus-visible small{opacity:1;transform:translateY(0)} @media(max-height:520px){button{bottom:calc(18px + env(safe-area-inset-bottom))}} @media(prefers-reduced-motion:reduce){button,small{transition:none}}
    </style>
    <button type="button" title="Open or maximize Growth OS" aria-label="Open or maximize Growth OS"><span aria-hidden="true">GO</span><small aria-hidden="true">Open Growth OS</small></button>`;

  const button = shadow.querySelector('button');
  button.addEventListener('click', async () => {
    if (button.getAttribute('aria-busy') === 'true') return;
    button.setAttribute('aria-busy', 'true');
    const mark = button.querySelector('span'); const original = mark.textContent; mark.textContent = '…';
    try {
      const response = await chrome.runtime.sendMessage({ type: 'open-growth-os-full-tab-v9700' });
      if (!response?.ok) throw new Error(response?.error || 'Growth OS could not open.');
    } catch (_) { window.open(workspaceUrlV9151, '_blank', 'noopener'); }
    finally { button.removeAttribute('aria-busy'); mark.textContent = original; }
  });
  document.documentElement.appendChild(host);
})();
