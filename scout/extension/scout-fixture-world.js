/* RC40 — Fixture World: the deterministic simulation environment for the
   full lifecycle proof (blueprint §63), failure injection (§64), security (§66)
   and research quality (§65). No real external APIs are required.

   The world contains:
   - FixtureBusiness  "Alma Chaab" (Lebanese restaurant, Vilnius)
   - FixtureCompetitorA "Beirut Grill"
   - FixtureCompetitorB "Cedars Table"
   - deterministic source adapters for web / search / google-maps / registry /
     reddit, each with REAL probe behavior and controllable failure injection
     (fail N times with an error class, expire auth, rate limit, malformed
     responses, partial HTML).

   Every adapter failure class is one of the §13 failure classes so the Source
   Reach fallback policy reacts exactly as it would in production. */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();

  /* ------------------------- the fixture dataset ------------------------- */

  function createDataset(seed = {}) {
    return {
      businesses: {
        'alma-chaab': {
          name: 'Alma Chaab', category: 'restaurant', locality: 'Vilnius',
          primaryUrl: 'https://alma.example/',
          legalName: 'UAB Alma Chaab', registryCode: '304050607',
          address: 'Vilniaus g. 1, Vilnius',
          phone: '+370600100200',
          rating: 4.6, reviewCount: 31,
          hours: 'Mon-Sun 11:00-23:00',
          bookingSteps: 5,
          title: 'Alma Chaab',
          metaDescription: '',
          h1: 'Welcome',
          top3Keywords: 4, organicSessions: 620, gbpCalls: 31,
          glutenFreeRequests: 12
        }
      },
      competitors: {
        'beirut-grill': { name: 'Beirut Grill', domain: 'beirutgrill.example', rating: 4.4, reviewCount: 87, bookingSteps: 3 },
        'cedars-table': { name: 'Cedars Table', domain: 'cedarstable.example', rating: 4.7, reviewCount: 122, bookingSteps: 2 }
      },
      marketMetrics: {
        review_velocity: 4, price_index: 100, authority: 21,
        competitor_service_count: 3, demand_signal: 55, competitor_visibility_share: 0.34
      },
      customerVoices: [
        'Does Alma Chaab have gluten-free options?',
        'Has anyone booked a table at Alma Chaab online?',
        'Alma Chaab reviews — worth the hype?'
      ],
      ...seed
    };
  }

  /* ------------------------- failure injection ------------------------- */

  function createFailureGate() {
    const state = new Map(); /* adapterId -> { failTimes, errorClass, authState, offline } */
    const get = (id) => state.get(id) || (state.set(id, {}), state.get(id));
    return {
      /* Inject N recoverable op failures (probe unaffected — probes stay healthy). */
      fail(adapterId, { times = 1, errorClass = 'NETWORK_FAILURE' } = {}) {
        const s = get(adapterId); s.failTimes = (s.failTimes || 0) + times; s.errorClass = errorClass;
      },
      /* Take the adapter fully offline: its real probe reports UNAVAILABLE. */
      takeOffline(adapterId) { get(adapterId).offline = true; },
      expireAuth(adapterId) { get(adapterId).authState = 'EXPIRED'; },
      requireAuth(adapterId) { get(adapterId).authState = 'REQUIRED'; },
      setAuthReady(adapterId) { get(adapterId).authState = 'READY'; },
      clear(adapterId) { state.delete(adapterId); },
      stateOf(adapterId) { return { ...get(adapterId) }; },
      /* Op-level check: returns an Error to throw or null when the call may proceed.
         Probes NEVER consume op-failure budget (§11: health and requests differ). */
      check(adapterId, kind) {
        if (kind === 'probe') return null;
        const s = get(adapterId);
        if (s.failTimes > 0) {
          s.failTimes -= 1;
          const msg = s.errorClass === 'RATE_LIMITED' ? 'RATE_LIMITED: 429 from upstream'
            : s.errorClass === 'PARSER_FAILURE' ? 'PARSER_FAILURE: unparseable payload'
              : s.errorClass === 'BACKEND_UNAVAILABLE' ? 'BACKEND_UNAVAILABLE: upstream 503'
                : `${s.errorClass}: simulated failure`;
          return new Error(msg);
        }
        return null;
      },
      isOffline(adapterId) { return get(adapterId).offline === true; },
      authState(adapterId) { return get(adapterId).authState || 'NONE'; }
    };
  }

  /* ------------------------- fixture adapters ------------------------- */

  /* Observation template helper: one raw result -> many S/P/V observations. */
  function facts(raw, pairs) {
    return pairs.filter(([, v]) => v !== undefined && v !== null);
  }

  function createAdapters({ dataset, gate, callLog, malformedAdapters }) {
    const adapters = [];

    const wrap = (def) => {
      const probe = def.probe;
      const wrapped = {
        ...def,
        probe(ctx) {
          if (gate.isOffline(def.id)) {
            return { status: 'UNAVAILABLE', authState: gate.authState(def.id), latencyMs: null, errorCode: 'SIMULATED_UNAVAILABLE' };
          }
          const authState = gate.authState(def.id);
          if (authState === 'EXPIRED' || authState === 'REQUIRED') {
            return { status: 'HEALTHY', authState, latencyMs: 30, availableCapabilities: def.capabilities.slice() };
          }
          return probe(ctx);
        }
      };
      for (const op of ['read', 'search', 'discover']) {
        if (typeof def[op] === 'function') {
          wrapped[op] = (req, ctx) => {
            callLog.push({ adapterId: def.id, op, request: { url: req.url, query: req.query, capability: req.capabilities?.[0] } });
            const err = gate.check(def.id, op);
            if (err) throw err;
            return def[op](req, ctx);
          };
        }
      }
      return wrapped;
    };

    const mal = (id) => (malformedAdapters || []).includes(id);

    /* web.primary — prefers fixture pages; emits malformed payloads when injected. */
    adapters.push(wrap({
      id: 'web.primary', source: 'web', capabilities: ['READ', 'PROFILE'],
      tier: 0, reliability: 0.92, costClass: 'FREE', typicalLatencyMs: 180, freshnessClass: 'LIVE',
      auth: { state: 'NONE' },
      probe: () => ({ status: 'HEALTHY', authState: 'NONE', latencyMs: 120 }),
      read: (req) => {
        const url = req.url || 'https://alma.example/';
        const b = dataset.businesses['alma-chaab'];
        if (mal('web.primary')) return { sourceUrl: url, raw: '<<html><bo', partial: true };
        return {
          sourceUrl: url, observedAt: new Date().toISOString(),
          raw: { html: '<title>Alma Chaab</title>', pages: [] },
          normalized: [
            { subject: 'alma-chaab', predicate: 'website_title', value: b.title },
            { subject: 'alma-chaab', predicate: 'h1', value: b.h1 },
            { subject: 'alma-chaab', predicate: 'booking_steps', value: b.bookingSteps },
            { subject: 'alma-chaab', predicate: 'website_url', value: url }
          ]
        };
      },
      normalize: (raw) => {
        if (raw?.partial === true || typeof raw?.raw === 'string') {
          throw new Error('PARSER_FAILURE: partial HTML cannot be normalized');
        }
        return (raw.normalized || []).map(n => ({ subject: n.subject, predicate: n.predicate, value: n.value, extractionConfidence: 0.92, readDepth: 'READ', observedAt: raw.observedAt }));
      }
    }));

    /* web.backup — same knowledge, lower reliability (fallback tier). */
    adapters.push(wrap({
      id: 'web.backup', source: 'web', capabilities: ['READ', 'PROFILE'],
      tier: 0, reliability: 0.7, costClass: 'FREE', typicalLatencyMs: 420, freshnessClass: 'LIVE',
      auth: { state: 'NONE' },
      probe: () => ({ status: 'HEALTHY', authState: 'NONE', latencyMs: 300 }),
      read: (req) => {
        const url = req.url || 'https://alma.example/';
        const b = dataset.businesses['alma-chaab'];
        return {
          sourceUrl: url, raw: { html: '<title>Alma Chaab</title>' },
          normalized: [
            { subject: 'alma-chaab', predicate: 'website_title', value: b.title },
            { subject: 'alma-chaab', predicate: 'booking_steps', value: b.bookingSteps }
          ]
        };
      },
      normalize: (raw) => (raw.normalized || []).map(n => ({ ...n, extractionConfidence: 0.8, readDepth: 'READ' }))
    }));

    /* maps.primary — Google Business Profile knowledge; auth-aware. */
    adapters.push(wrap({
      id: 'maps.primary', source: 'google-maps', capabilities: ['BUSINESS_PROFILE', 'SEARCH', 'REVIEWS'],
      tier: 1, reliability: 0.95, costClass: 'FREE', typicalLatencyMs: 140, freshnessClass: 'LIVE',
      auth: { state: 'READY' },
      probe: () => ({ status: 'HEALTHY', authState: 'READY', latencyMs: 90 }),
      read: () => {
        const b = dataset.businesses['alma-chaab'];
        return {
          sourceUrl: 'https://maps.google.com/?q=Alma+Chaab+Vilnius', sourceQuery: 'Alma Chaab Vilnius',
          raw: { profile: true },
          normalized: [
            { subject: 'alma-chaab', predicate: 'gbp_rating', value: b.rating },
            { subject: 'alma-chaab', predicate: 'review_count', value: b.reviewCount },
            { subject: 'alma-chaab', predicate: 'gbp_phone', value: b.phone },
            { subject: 'alma-chaab', predicate: 'business_hours', value: b.hours },
            { subject: 'alma-chaab', predicate: 'gbp_calls_monthly', value: b.gbpCalls }
          ]
        };
      },
      search: (req) => {
        const results = Object.entries(dataset.competitors).map(([id, c], i) => ({
          sourceQuery: req.query, raw: { pos: i + 1 },
          normalized: [
            { subject: 'alma-chaab', predicate: `competitor_${i + 1}`, value: c.name },
            { subject: 'alma-chaab', predicate: `competitor_${i + 1}_booking_steps`, value: c.bookingSteps }
          ]
        }));
        results.push({
          sourceQuery: req.query, raw: { pos: 0 },
          normalized: [
            { subject: 'alma-chaab', predicate: 'maps_presence', value: true },
            { subject: 'alma-chaab', predicate: 'top3_keywords', value: dataset.businesses['alma-chaab'].top3Keywords }
          ]
        });
        return results;
      },
      normalize: (raw) => (raw.normalized || []).map(n => ({ ...n, extractionConfidence: 0.9, readDepth: 'READ' }))
    }));

    /* maps.backup — same source family for fallback tests. */
    adapters.push(wrap({
      id: 'maps.backup', source: 'google-maps', capabilities: ['BUSINESS_PROFILE', 'REVIEWS'],
      tier: 1, reliability: 0.65, costClass: 'FREE', typicalLatencyMs: 700, freshnessClass: 'LIVE',
      auth: { state: 'NONE' },
      probe: () => ({ status: 'DEGRADED', authState: 'NONE', latencyMs: 650 }),
      read: () => ({ sourceUrl: 'https://maps.google.com/backup', raw: {}, normalized: [{ subject: 'alma-chaab', predicate: 'gbp_rating', value: dataset.businesses['alma-chaab'].rating }] }),
      normalize: (raw) => (raw.normalized || []).map(n => ({ ...n, extractionConfidence: 0.7, readDepth: 'READ' }))
    }));

    /* search.primary — SERP knowledge; SNIPPET-level read depth. */
    adapters.push(wrap({
      id: 'search.primary', source: 'search', capabilities: ['SEARCH'],
      tier: 0, reliability: 0.85, costClass: 'LOW', typicalLatencyMs: 260, freshnessClass: 'LIVE',
      auth: { state: 'NONE' },
      probe: () => ({ status: 'HEALTHY', authState: 'NONE', latencyMs: 200 }),
      search: (req) => {
        const b = dataset.businesses['alma-chaab'];
        return [{
          sourceQuery: req.query, raw: { serp: ['r1', 'r2', 'r3'] },
          normalized: [
            { subject: 'alma-chaab', predicate: 'top3_keywords', value: b.top3Keywords },
            { subject: 'alma-chaab', predicate: 'organic_sessions_monthly', value: b.organicSessions },
            { subject: 'alma-chaab', predicate: 'competitor_visibility_share', value: dataset.marketMetrics.competitor_visibility_share }
          ]
        }];
      },
      normalize: (raw) => (raw.normalized || []).map(n => ({ ...n, extractionConfidence: 0.8, readDepth: 'SNIPPET' }))
    }));

    /* registry.official — legal facts; HISTORICAL freshness class. */
    adapters.push(wrap({
      id: 'registry.official', source: 'registry', capabilities: ['BUSINESS_PROFILE', 'HISTORICAL', 'PEOPLE'],
      tier: 0, reliability: 0.98, costClass: 'FREE', typicalLatencyMs: 90, freshnessClass: 'ARCHIVED',
      auth: { state: 'NONE' },
      probe: () => ({ status: 'HEALTHY', authState: 'NONE', latencyMs: 60 }),
      read: () => {
        const b = dataset.businesses['alma-chaab'];
        return {
          sourceUrl: 'https://registru.centras.lt/304050607', raw: { registry: true },
          normalized: [
            { subject: 'alma-chaab', predicate: 'legal_name', value: b.name },
            { subject: 'alma-chaab', predicate: 'registry_code', value: b.registryCode },
            { subject: 'alma-chaab', predicate: 'registered_address', value: b.address }
          ]
        };
      },
      normalize: (raw) => (raw.normalized || []).map(n => ({ ...n, extractionConfidence: 0.98, readDepth: 'READ' }))
    }));

    /* reddit.public — customer language; requires no auth in the fixture. */
    adapters.push(wrap({
      id: 'reddit.public', source: 'reddit', capabilities: ['COMMENTS', 'REVIEWS'],
      tier: 0, reliability: 0.6, costClass: 'FREE', typicalLatencyMs: 300, freshnessClass: 'LIVE',
      auth: { state: 'NONE' },
      probe: () => ({ status: 'HEALTHY', authState: 'NONE', latencyMs: 240 }),
      read: () => ({
        sourceUrl: 'https://reddit.com/r/vilnius/search?q=alma+chaab', raw: { threads: dataset.customerVoices.length },
        normalized: [
          { subject: 'alma-chaab', predicate: 'gluten_free_requests', value: dataset.businesses['alma-chaab'].glutenFreeRequests },
          { subject: 'alma-chaab', predicate: 'customer_voice_theme', value: 'gluten-free options and online booking' }
        ]
      }),
      search: (req) => dataset.customerVoices.map((voice, i) => ({
        sourceQuery: req.query, raw: { thread: i },
        normalized: [{ subject: 'alma-chaab', predicate: `customer_voice_${i + 1}`, value: voice }]
      })),
      normalize: (raw) => (raw.normalized || []).map(n => ({ ...n, extractionConfidence: 0.75, readDepth: 'READ' }))
    }));

    return adapters;
  }

  /* ------------------------- the assembled world ------------------------- */

  function createFixtureWorld(opts = {}) {
    const Reach = globalThis.ScoutSourceReachV3700;
    if (!Reach) throw new Error('createFixtureWorld requires rc37/scout-source-reach.js to be loaded first');
    const dataset = createDataset(opts.dataset);
    const gate = createFailureGate();
    const callLog = [];
    const registry = Reach.createRegistry();
    for (const adapter of createAdapters({ dataset, gate, callLog, malformedAdapters: opts.malformedAdapters || [] })) {
      registry.register(adapter);
    }
    return {
      kind: 'scout-fixture-world',
      version: 'rc40-fixture-world-v1',
      dataset, gate, callLog, registry,
      fixtureBusiness: dataset.businesses['alma-chaab'],
      fixtureCompetitorA: dataset.competitors['beirut-grill'],
      fixtureCompetitorB: dataset.competitors['cedars-table'],
      /* Market metric mutator for delta-detection scenarios (§45). */
      setMarketMetric(key, value) { dataset.marketMetrics[key] = value; },
      setBusinessMetric(key, value) { dataset.businesses['alma-chaab'][key] = value; },
      callsTo(adapterId) { return callLog.filter(c => c.adapterId === adapterId); }
    };
  }

  globalThis.ScoutFixtureWorldV4000 = Object.freeze({
    version: 'rc40-fixture-world-v1',
    createDataset, createFailureGate, createFixtureWorld
  });
})();
