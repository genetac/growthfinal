// Research dataset catalog v1.20 unified source control
// Scout and Growth OS share one protected source layer. Credentials remain server-side;
// DataForSEO has a live protected executor, while other BYOK entries remain optional contracts.
(() => {
  const MODULES = Object.freeze({
    backlinks: Object.freeze({ id:'backlinks', label:'Backlinks & referring domains' }),
    serp: Object.freeze({ id:'serp', label:'SERP & competitors' }),
    keywords: Object.freeze({ id:'keywords', label:'Keyword research' }),
    localMarket: Object.freeze({ id:'localMarket', label:'Local-market research' }),
    aiVisibility: Object.freeze({ id:'aiVisibility', label:'Google AI Mode / GEO visibility' })
  });
  const byok = Object.freeze({
    dataforseo: Object.freeze({
      id:'dataforseo', label:'DataForSEO', authKind:'basic', credentialLabel:'DataForSEO API password', credentialHint:'API login + API password',
      modules:Object.freeze(['backlinks','serp','keywords','localMarket','aiVisibility']),
      capabilityNote:'Unified Scout has a protected server executor for keyword ideas, live organic SERP, Local Finder, backlink summary and Google AI Mode. Credentials stay encrypted server-side; only successful dated requests become measured evidence.'
    }),
    ahrefs: Object.freeze({
      id:'ahrefs', label:'Ahrefs', authKind:'api-key', credentialLabel:'Ahrefs API key', credentialHint:'API key from an API-enabled Ahrefs account',
      modules:Object.freeze(['backlinks','serp','keywords']),
      capabilityNote:'Protected Ahrefs credential storage is available, but Growth OS v9.23 does not execute Ahrefs datasets. No Ahrefs metric is presented unless a server-owned adapter is implemented.'
    }),
    semrush: Object.freeze({
      id:'semrush', label:'Semrush', authKind:'api-key', credentialLabel:'Semrush API key', credentialHint:'API key and API units from an eligible Semrush account',
      modules:Object.freeze(['backlinks','serp','keywords']),
      capabilityNote:'Protected Semrush credential storage is available, but Growth OS v9.23 does not execute Semrush datasets. No Semrush metric is presented unless a server-owned adapter is implemented.'
    }),
    moz: Object.freeze({
      id:'moz', label:'Moz', authKind:'api-key', credentialLabel:'Moz API access token', credentialHint:'API access token from a Moz API-enabled account',
      modules:Object.freeze(['backlinks']),
      capabilityNote:'Protected Moz credential storage is available only. Growth OS v9.23 does not execute Moz datasets and never substitutes Moz data for DataForSEO measurements.'
    }),
    serpapi: Object.freeze({
      id:'serpapi', label:'SerpAPI', authKind:'api-key', credentialLabel:'SerpAPI API key', credentialHint:'API key from a SerpAPI account',
      modules:Object.freeze(['serp']),
      capabilityNote:'Growth OS has a server-owned SERP fallback adapter for this provider when a server runtime credential is configured. Scout protected storage is not yet a live runtime credential.'
    }),
    valueserp: Object.freeze({
      id:'valueserp', label:'ValueSERP', authKind:'api-key', credentialLabel:'ValueSERP API key', credentialHint:'API key from a ValueSERP account',
      modules:Object.freeze(['serp']),
      capabilityNote:'Growth OS has a server-owned SERP fallback adapter for this provider when a server runtime credential is configured. Scout protected storage is not yet a live runtime credential.'
    })
  });
  const ownerAuthorized = Object.freeze({
    googleSearchConsole: Object.freeze({
      id:'google-search-console', label:'Google Search Console', authKind:'oauth-owner-authorized',
      modules:Object.freeze(['searchPerformance']),
      capabilityNote:'Owner-authorized Search Analytics can supply Google first-party clicks, impressions, CTR, average position, and scoped query/page/device/country evidence for an accessible property. Growth OS treats detail rows as bounded top-row evidence, not an exhaustive keyword database. It is not public prospect data and is not a backlink, keyword-volume, or third-party rank-tracker dataset.'
    })
  });
  const builtInCoverage = Object.freeze({
    id:'growth-os-public-validation',
    label:'Growth OS public validation',
    modules:Object.freeze(['ownedWebsite','visibleMaps','researchHypotheses','placementUrlVerification']),
    capabilityNote:'Active without a licensed research key: captured website/crawl evidence and deterministic entity-readiness observations, visible Google Maps listings, server-side Lighthouse/CrUX performance evidence when measured in Growth OS, deterministic keyword/content hypotheses, and public research links. The unified OS can also verify an exact placement URL supplied by an operator. This coverage does not create backlink totals, referring-domain counts, keyword volume/difficulty, tracked SERP positions, geo-grid rankings, or Search Console owner data.'
  });
  const providerIds = Object.freeze(Object.keys(byok));
  const getProvider = (id) => byok[String(id || '').trim().toLowerCase()] || null;
  const normalizeAllowedModules = (providerId, requested = {}) => {
    const provider = getProvider(providerId);
    const allowed = new Set(provider?.modules || []);
    return Object.freeze({
      backlinks: allowed.has('backlinks') && Boolean(requested.backlinks),
      serp: allowed.has('serp') && Boolean(requested.serp),
      keywords: allowed.has('keywords') && Boolean(requested.keywords),
      localMarket: allowed.has('localMarket') && Boolean(requested.localMarket),
      aiVisibility: allowed.has('aiVisibility') && Boolean(requested.aiVisibility)
    });
  };
  globalThis.MapsSeoResearchProviderCatalog = Object.freeze({
    version:'1.20.0',
    modules:MODULES,
    byok,
    ownerAuthorized,
    builtInCoverage,
    providerIds,
    getProvider,
    normalizeAllowedModules
  });
})();
