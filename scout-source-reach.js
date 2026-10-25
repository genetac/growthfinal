/* RC37 — Source Reach: the Growth OS-native external intelligence layer.
   Clean-room reimplementation of the useful architectural pattern observed in
   Agent-Reach (MIT): platform "channels" with ORDERED backend candidates where
   backends[0] is preferred and the rest are fallbacks; real execution probes
   (installed != healthy); operator overrides that can never hide working
   backends; capability-aware health. No Agent-Reach source is copied.

   Honesty rules enforced here (blueprint §11–§14, §69):
   - registered != healthy: health exists only after a real probe;
   - a failing adapter NEVER crashes the full health report;
   - raw source output never reaches the Digital Twin — only normalized
     SourceObservations leave this subsystem;
   - fallback is allowed only for recoverable failures and always recorded as
     degraded provenance on every observation it produced;
   - policy denial / source disabled / tenant violation / invalid request /
     unsafe auth NEVER silently fall back;
   - credentials are scrubbed from URLs and never persisted in observations
     or ledger events;
   - Source Reliability and Extraction Confidence stay separate numbers. */
(() => {
  'use strict';

  const t = v => String(v ?? '').trim();
  const nowIso = now => new Date(now()).toISOString();

  /* §9 SourceCapability vocabulary. */
  const CAPABILITIES = Object.freeze([
    'SEARCH', 'READ', 'DISCOVER', 'PROFILE', 'COMMENTS', 'REVIEWS', 'MEDIA',
    'TRANSCRIPT', 'BUSINESS_PROFILE', 'PEOPLE', 'HISTORICAL'
  ]);

  /* §11 canonical health states. */
  const HEALTH_STATUS = Object.freeze(['HEALTHY', 'DEGRADED', 'UNAVAILABLE', 'AUTH_REQUIRED', 'RATE_LIMITED', 'ERROR']);
  const AUTH_STATES = Object.freeze(['NONE', 'READY', 'REQUIRED', 'EXPIRED', 'UNKNOWN']);

  /* §10 initial source families (reference list; not all have adapters yet). */
  const SOURCE_FAMILIES = Object.freeze([
    'web', 'search', 'google-maps', 'registry', 'linkedin', 'reddit', 'facebook',
    'instagram', 'x', 'youtube', 'rss', 'github', 'ga4', 'search-console', 'page-speed'
  ]);

  /* §13 fallback policy — the only failure classes that may fall back. */
  const RECOVERABLE_FAILURES = Object.freeze([
    'NETWORK_FAILURE', 'RATE_LIMITED', 'BACKEND_UNAVAILABLE', 'UNSUPPORTED_CAPABILITY', 'PARSER_FAILURE'
  ]);
  const NON_FALLBACK_FAILURES = Object.freeze([
    'POLICY_DENIAL', 'SOURCE_DISABLED', 'TENANT_VIOLATION', 'INVALID_REQUEST', 'UNSAFE_AUTH_STATE'
  ]);

  const COST_CLASSES = Object.freeze(['FREE', 'LOW', 'STANDARD']);
  const FRESHNESS_CLASSES = Object.freeze(['LIVE', 'RECENT', 'ARCHIVED']);

  /* Source-governance metadata travels with every normalized observation.
     This is policy/provenance metadata, not a claim that a provider contract
     grants a right that has not been configured by the operator. */
  const SOURCE_PURPOSES = Object.freeze(['business-intelligence', 'sales-research', 'delivery-verification', 'customer-reporting']);
  const DEFAULT_SOURCE_GOVERNANCE = Object.freeze({
    allowedPurpose: Object.freeze(['business-intelligence', 'sales-research']),
    storagePolicy: 'normalized-observation',
    redistributionPolicy: 'derived-only',
    customerVisibility: 'summary-only'
  });

  function normalizeGovernance(governance = {}) {
    const allowed = Array.isArray(governance.allowedPurpose)
      ? [...new Set(governance.allowedPurpose.map(t).filter(p => SOURCE_PURPOSES.includes(p)))]
      : [...DEFAULT_SOURCE_GOVERNANCE.allowedPurpose];
    return Object.freeze({
      allowedPurpose: Object.freeze(allowed.length ? allowed : [...DEFAULT_SOURCE_GOVERNANCE.allowedPurpose]),
      storagePolicy: t(governance.storagePolicy) || DEFAULT_SOURCE_GOVERNANCE.storagePolicy,
      redistributionPolicy: t(governance.redistributionPolicy) || DEFAULT_SOURCE_GOVERNANCE.redistributionPolicy,
      customerVisibility: t(governance.customerVisibility) || DEFAULT_SOURCE_GOVERNANCE.customerVisibility
    });
  }

  /* §12 configurable scoring weights (the blueprint's example configuration). */
  const ROUTER_WEIGHTS = Object.freeze({
    capabilityFit: 0.30, healthScore: 0.20, reliability: 0.20, freshnessFit: 0.10,
    historicalSuccess: 0.10, latencyFit: 0.05, costFit: 0.05
  });

  const HEALTH_SCORE = Object.freeze({ HEALTHY: 1, DEGRADED: 0.5, UNAVAILABLE: 0, AUTH_REQUIRED: 0, RATE_LIMITED: 0, ERROR: 0 });
  const COST_FIT = Object.freeze({ FREE: 1, LOW: 0.6, STANDARD: 0.2 });
  const FRESHNESS_MATCH = Object.freeze({
    CURRENT: { LIVE: 1, RECENT: 0.5, ARCHIVED: 0 },
    RECENT: { LIVE: 0.75, RECENT: 1, ARCHIVED: 0.25 },
    HISTORICAL: { LIVE: 0.1, RECENT: 0.4, ARCHIVED: 1 }
  });

  /* ---------- credential hygiene ---------- */

  const SECRET_URL_KEYS = /(token|key|api[-_]?key|secret|password|passwd|credential|auth|session|sid|signature)/i;

  /* Scrub userinfo and credential-looking query params from a URL. */
  function scrubUrl(url) {
    if (!url || typeof url !== 'string') return url || null;
    let scrubbed = url.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/@:]+:[^/@]+@/i, (m) => m.replace(/:[^/@]+@/, ':[REDACTED]@'));
    try {
      const idx = scrubbed.indexOf('?');
      if (idx === -1) return scrubbed;
      const base = scrubbed.slice(0, idx);
      const qs = scrubbed.slice(idx + 1).split('&').filter(Boolean);
      const kept = qs.filter(pair => {
        const key = decodeURIComponent(pair.split('=')[0] || '');
        return !SECRET_URL_KEYS.test(key);
      });
      return kept.length ? base + '?' + kept.join('&') : base;
    } catch { return scrubbed; }
  }

  /* Deep-scan a JSON value for literal secret strings; replace with [REDACTED]. */
  function redactSecrets(value, secrets) {
    if (!secrets || !secrets.length) return value;
    let out = value;
    for (const s of secrets) {
      if (!s || typeof s !== 'string' || s.length < 4) continue;
      out = JSON.parse(JSON.stringify(out, (k, v) => (typeof v === 'string' && v.includes(s) ? v.split(s).join('[REDACTED]') : v)));
    }
    return out;
  }

  /* ---------- §11 SourceHealth ---------- */

  function normalizeHealth(adapter, probeResult, error) {
    if (error) {
      return {
        adapterId: adapter.id, source: adapter.source,
        status: 'ERROR', availableCapabilities: [], unavailableCapabilities: adapter.capabilities.slice(),
        latencyMs: null, checkedAt: null, authState: 'UNKNOWN', errorCode: 'PROBE_THREW:' + String(error.message || error).slice(0, 120)
      };
    }
    const pr = probeResult || {};
    let status = HEALTH_STATUS.includes(pr.status) ? pr.status : 'ERROR';
    const authState = AUTH_STATES.includes(pr.authState) ? pr.authState : 'UNKNOWN';
    /* An expired or missing credential downgrades health regardless of the probe claim. */
    if ((authState === 'REQUIRED' || authState === 'EXPIRED') && status === 'HEALTHY') status = 'AUTH_REQUIRED';
    if (status === 'HEALTHY' && pr.authState === 'UNKNOWN') status = 'DEGRADED';
    const caps = adapter.capabilities.slice();
    const available = Array.isArray(pr.availableCapabilities) && pr.availableCapabilities.length
      ? pr.availableCapabilities.filter(c => caps.includes(c)) : caps;
    return {
      adapterId: adapter.id, source: adapter.source,
      status,
      availableCapabilities: available,
      unavailableCapabilities: caps.filter(c => !available.includes(c)),
      latencyMs: typeof pr.latencyMs === 'number' && isFinite(pr.latencyMs) ? Math.round(pr.latencyMs) : null,
      checkedAt: pr.checkedAt || null,
      authState,
      errorCode: pr.errorCode || null
    };
  }

  /* ---------- §10 SourceRegistry ---------- */

  function createRegistry() {
    const byId = new Map();
    function validateAdapter(adapter) {
      if (!adapter || typeof adapter !== 'object') throw new Error('register: adapter must be an object');
      if (!t(adapter.id)) throw new Error('register: adapter.id is required');
      if (!t(adapter.source)) throw new Error('register: adapter.source is required');
      if (!Array.isArray(adapter.capabilities) || !adapter.capabilities.length) {
        throw new Error(`register(${adapter.id}): capabilities[] is required — an adapter without capabilities can never be routed`);
      }
      for (const c of adapter.capabilities) {
        if (!CAPABILITIES.includes(c)) throw new Error(`register(${adapter.id}): unknown capability ${c}`);
      }
      if (typeof adapter.probe !== 'function') throw new Error(`register(${adapter.id}): probe() is required — installed != healthy, health is only ever measured`);
      if (typeof adapter.normalize !== 'function') throw new Error(`register(${adapter.id}): normalize() is required — raw output never leaves this subsystem`);
    }
    return Object.freeze({
      register(adapter) {
        validateAdapter(adapter);
        if (byId.has(adapter.id)) throw new Error(`register: adapter ${adapter.id} is already registered`);
        byId.set(adapter.id, Object.freeze({ ...adapter, governance: normalizeGovernance(adapter.governance) }));
      },
      unregister(adapterId) { return byId.delete(String(adapterId)); },
      getAdapter(id) { return byId.get(String(id)) || null; },
      listForSource(source) { return [...byId.values()].filter(a => a.source === source); },
      listByCapability(capability) { return [...byId.values()].filter(a => a.capabilities.includes(capability)); },
      listAll() { return [...byId.values()]; }
    });
  }

  /* ---------- health engine ---------- */

  function createHealthEngine({ registry, store, ledger, now = () => Date.now() }) {
    if (!registry) throw new Error('createHealthEngine: registry is required');

    /* probeAll — a failing adapter is isolated into its own ERROR record and
       NEVER crashes the report (§11). Each probe result is persisted as the
       adapter's latest health snapshot. */
    function probeAll(ctx = {}) {
      const checkedAt = nowIso(now);
      const at = ctx.now ? () => ctx.now : now;
      const report = [];
      for (const adapter of registry.listAll()) {
        let health;
        try {
          health = normalizeHealth(adapter, adapter.probe({ ...ctx, now: at }), null);
        } catch (e) {
          health = normalizeHealth(adapter, null, e);
        }
        health.checkedAt = checkedAt;
        if (store) {
          store.put('sourceHealthSnapshots', { id: adapter.id, ...health, sourceAdapter: { id: adapter.id, source: adapter.source, tier: adapter.tier ?? 1 } });
        }
        report.push(health);
      }
      if (ledger && report.length) {
        ledger.append({
          type: 'source_health_checked', entityType: 'source_reach', entityId: 'health-engine',
          reason: `Probed ${report.length} source adapter(s): ${report.filter(h => h.status === 'HEALTHY').length} healthy, ${report.filter(h => h.status !== 'HEALTHY').length} not healthy.`,
          payload: { healthy: report.filter(h => h.status === 'HEALTHY').map(h => h.adapterId), unhealthy: report.filter(h => h.status !== 'HEALTHY').map(h => h.adapterId) }
        });
      }
      return report;
    }

    function healthOf(adapterId) {
      return store ? store.get('sourceHealthSnapshots', adapterId) : null;
    }

    return Object.freeze({ probeAll, healthOf });
  }

  /* ---------- §12 SourceRouter ---------- */

  function createRouter({ registry, healthEngine, policy = {}, historicalSuccess = {} }) {
    /* Operator override: preferredBackends[source] moves the named backend to
       the FRONT of the candidate list. Unknown values are ignored so a stale
       override can never hide working backends (Agent-Reach pattern). */
    function applyOverride(entries, source) {
      const override = policy.preferredBackends?.[source];
      if (!override) return entries;
      const idx = entries.findIndex(e => e.adapter.id === override);
      if (idx > 0) {
        const [picked] = entries.splice(idx, 1);
        entries.unshift(picked);
      }
      return entries;
    }

    function scoreCandidate(adapter, request, health) {
      const capabilityFit = request.capabilities.every(c => adapter.capabilities.includes(c)) ? 1 : 0;
      if (capabilityFit === 0) return null; /* cannot serve the request at all */
      const healthScore = HEALTH_SCORE[health?.status] || 0;
      const reliability = typeof adapter.reliability === 'number' ? Math.min(1, Math.max(0, adapter.reliability)) : 0.5;
      const freshnessFit = FRESHNESS_MATCH[request.freshnessNeed || 'CURRENT']?.[adapter.freshnessClass || 'LIVE'] ?? 0.5;
      const hist = historicalSuccess[adapter.id];
      const successPrior = (hist && typeof hist.rate === 'number') ? hist.rate : 0.5; /* neutral when unsampled */
      const latency = adapter.typicalLatencyMs;
      const latencyFit = latency == null ? 0.5 : (latency <= 500 ? 1 : latency <= 2000 ? 0.5 : 0.25);
      const costFit = COST_FIT[adapter.costClass || 'FREE'];
      return Math.round(1000 * (
        capabilityFit * ROUTER_WEIGHTS.capabilityFit + healthScore * ROUTER_WEIGHTS.healthScore +
        reliability * ROUTER_WEIGHTS.reliability + freshnessFit * ROUTER_WEIGHTS.freshnessFit +
        successPrior * ROUTER_WEIGHTS.historicalSuccess + latencyFit * ROUTER_WEIGHTS.latencyFit +
        costFit * ROUTER_WEIGHTS.costFit
      )) / 1000;
    }

    /* route(request) -> { candidates: [{adapter, health, score}], rejected: [...] } */
    function route(request) {
      const capabilities = (request.capabilities && request.capabilities.length)
        ? request.capabilities : (request.capability ? [request.capability] : null);
      if (!capabilities || !capabilities.every(c => CAPABILITIES.includes(c))) {
        throw new Error('route: request.capability (or capabilities[]) with known values is required');
      }
      const healthMap = new Map((healthEngine.probeAll({})).map(h => [h.adapterId, h]));
      let pool = registry.listAll();
      if (request.source) pool = pool.filter(a => a.source === request.source);
      if (policy.disabledSources?.length) pool = pool.filter(a => !policy.disabledSources.includes(a.source));
      if (policy.allowedSourcesPerWorkspace?.[request.workspaceId]) {
        const allowed = policy.allowedSourcesPerWorkspace[request.workspaceId];
        pool = pool.filter(a => allowed.includes(a.source));
      }
      const rejected = [];
      const scored = [];
      for (const adapter of pool) {
        const health = healthMap.get(adapter.id) || null;
        const score = scoreCandidate(adapter, { ...request, capabilities }, health);
        if (score == null || (health && health.status !== 'HEALTHY' && health.status !== 'DEGRADED')) {
          rejected.push({ adapterId: adapter.id, healthStatus: health?.status || 'UNKNOWN', reason: score == null ? 'CAPABILITY_MISMATCH' : 'NOT_HEALTHY' });
          continue;
        }
        scored.push({ adapter, health, score });
      }
      scored.sort((a, b) => (b.score - a.score) || (a.adapter.id < b.adapter.id ? -1 : 1));
      const source = scored.length ? scored[0].adapter.source : request.source || null;
      const candidates = applyOverride(scored.map(s => ({ ...s, adapter: s.adapter })), source)
        .map(s => ({ adapter: s.adapter, health: s.health, score: s.score }));
      return { candidates, rejected };
    }

    return Object.freeze({ route, applyOverride, scoreCandidate });
  }

  /* ---------- §14 SourceNormalizer ---------- */

  /* validateNormalizeOutput — the framework enforces the observation contract
     so no adapter can smuggle unnormalized raw payloads into the store. */
  function validateNormalizeOutput(items, adapter) {
    if (!Array.isArray(items)) throw new Error(`normalize(${adapter.id}): must return an array`);
    return items.map((it, i) => {
      const subject = t(it?.subject);
      const predicate = t(it?.predicate);
      if (!subject || !predicate) {
        throw new Error(`normalize(${adapter.id}): item ${i} requires subject and predicate — observations are subject/predicate/value facts, not blobs`);
      }
      return {
        subject, predicate,
        value: it.value === undefined ? null : it.value,
        content: typeof it?.content === 'string' ? it.content : null,
        extractionConfidence: typeof it?.extractionConfidence === 'number' && isFinite(it.extractionConfidence)
          ? Math.min(1, Math.max(0, it.extractionConfidence)) : 0.5,
        readDepth: ['SNIPPET', 'READ', 'DISCOVER'].includes(it?.readDepth) ? it.readDepth : 'READ',
        observedAt: t(it?.observedAt) || null,
        extractionMethod: t(it?.extractionMethod) || 'adapter-normalizer'
      };
    });
  }

  /* ---------- assembled Source Reach service ---------- */

  function createSourceReach(deps = {}) {
    const {
      registry = createRegistry(), store, ledger, now = () => Date.now(), idFactory,
      policy = {}, historicalSuccess = {}
    } = deps;
    if (!store) throw new Error('createSourceReach: store is required');
    if (!ledger) throw new Error('createSourceReach: ledger is required');
    let nextId = idFactory || ((p) => p + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7));

    const healthEngine = createHealthEngine({ registry, store, ledger, now });
    const router = createRouter({ registry, healthEngine, policy, historicalSuccess });

    const hashes = globalThis.ScoutGrowthLedgerV3700 || globalThis.ScoutOilLedgerV3600;
    const rawHashOf = (raw) => hashes.hashString(hashes.canonicalize(raw ?? null));

    function setPolicy(patch) {
      Object.assign(policy, patch);
      return { ...policy };
    }

    /* execute(adapter, request, ctx) -> { ok, rawResults } | { ok:false, errorClass, errorCode }
       The §9 contract exposes three operations; capabilities beyond SEARCH and
       DISCOVER (BUSINESS_PROFILE, PEOPLE, REVIEWS, ...) are reads of a specific
       subject, so they route to adapter.read(). */
    function execute(adapter, request, ctx) {
      const op = request.capabilities.includes('SEARCH') && adapter.search ? 'search'
        : request.capabilities.includes('DISCOVER') && adapter.discover ? 'discover'
          : adapter.read ? 'read' : null;
      if (!op) return { ok: false, errorClass: 'UNSUPPORTED_CAPABILITY', errorCode: `adapter ${adapter.id} does not implement the requested operation` };
      try {
        const rawResults = adapter[op](request, ctx) || [];
        return { ok: true, op, rawResults: Array.isArray(rawResults) ? rawResults : [rawResults] };
      } catch (e) {
        const err = String(e?.errorClass || e?.message || e);
        const known = [...RECOVERABLE_FAILURES, ...NON_FALLBACK_FAILURES].find(c => err.includes(c));
        return { ok: false, errorClass: known || 'PARSER_FAILURE', errorCode: String(e?.message || e).slice(0, 200) };
      }
    }

    /* persistObservation — dedupe by rawHash+subject+predicate+value (§37 idempotent ingestion). */
    function persistObservation(fields, secrets) {
      const dedupeKey = ['rawHash', 'subject', 'predicate'].map(k => fields[k]).join('|') + '|' + hashes.canonicalize(fields.value ?? null);
      const existing = store.list('sourceObservations', o => o.dedupeKey === dedupeKey);
      if (existing.length) return { observation: existing[0], duplicate: true };
      const observation = redactSecrets({
        id: nextId('sob'),
        workspaceId: fields.workspaceId,
        businessId: fields.businessId || null,
        sourceType: fields.sourceType,
        sourceAdapterId: fields.sourceAdapterId,
        sourceUrl: scrubUrl(fields.sourceUrl),
        sourceQuery: fields.sourceQuery || null,
        observedAt: fields.observedAt,
        retrievedAt: fields.retrievedAt,
        subject: fields.subject,
        predicate: fields.predicate,
        value: fields.value === undefined ? null : fields.value,
        content: fields.content || null,
        rawHash: fields.rawHash,
        readDepth: fields.readDepth,
        degradedProvenance: !!fields.degradedProvenance,
        fallbackFrom: fields.fallbackFrom || null,
        authClass: fields.authClass,
        extractionMethod: fields.extractionMethod,
        sourceReliability: fields.sourceReliability,
        extractionConfidence: fields.extractionConfidence,
        allowedPurpose: fields.allowedPurpose || [],
        storagePolicy: fields.storagePolicy || DEFAULT_SOURCE_GOVERNANCE.storagePolicy,
        redistributionPolicy: fields.redistributionPolicy || DEFAULT_SOURCE_GOVERNANCE.redistributionPolicy,
        customerVisibility: fields.customerVisibility || DEFAULT_SOURCE_GOVERNANCE.customerVisibility,
        researchMissionId: fields.researchMissionId || null,
        researchBranchId: fields.researchBranchId || null,
        researchRunId: fields.researchRunId || null,
        dedupeKey
      }, secrets);
      store.put('sourceObservations', observation);
      return { observation, duplicate: false };
    }

    /* fetch(request, ctx) — THE entry point. Returns only normalized observations. */
    function fetch(request, ctx = {}) {
      const capabilities = (request.capabilities && request.capabilities.length)
        ? request.capabilities : (request.capability ? [request.capability] : null);
      if (!capabilities) return { status: 'INVALID_REQUEST', reason: 'capability or capabilities[] is required' };
      if (!t(request.workspaceId)) return { status: 'TENANT_VIOLATION', reason: 'workspaceId is required — every source request is tenant scoped' };
      if (request.businessId) {
        const ws = store.get('workspaces', request.workspaceId);
        if (ws && !ws.businessIds.includes(request.businessId)) {
          return { status: 'TENANT_VIOLATION', reason: `business ${request.businessId} does not belong to workspace ${request.workspaceId}` };
        }
      }
      const secrets = (ctx.secrets || []).filter(s => typeof s === 'string' && s.length >= 4);
      const purpose = t(request.purpose) || 'business-intelligence';
      if (!SOURCE_PURPOSES.includes(purpose)) return { status: 'INVALID_REQUEST', reason: `unknown source purpose ${purpose}` };
      const { candidates, rejected } = router.route({ ...request, capabilities });
      if (!candidates.length) {
        return { status: 'NO_BACKEND', reason: 'no healthy adapter can serve this request', rejected };
      }

      const attempts = [];
      let lastError = null;
      for (let i = 0; i < candidates.length; i++) {
        const { adapter } = candidates[i];
        const health = store.get('sourceHealthSnapshots', adapter.id);
        if (['AUTH_REQUIRED', 'UNAVAILABLE'].includes(health?.status)) {
          attempts.push({ adapterId: adapter.id, outcome: 'SKIPPED', reason: `health ${health.status}` });
          continue;
        }
        ledger.append({
          type: 'source_request', entityType: 'source_reach_request', entityId: adapter.id,
          businessId: request.businessId || null,
          payload: { adapterId: adapter.id, source: adapter.source, capabilities, request: { url: scrubUrl(request.url), query: request.query, freshnessNeed: request.freshnessNeed, purpose } }
        });
        const governance = normalizeGovernance(adapter.governance);
        if (!governance.allowedPurpose.includes(purpose)) {
          attempts.push({ adapterId: adapter.id, outcome: 'FAILED', errorClass: 'POLICY_DENIAL', errorCode: `purpose ${purpose} is not allowed by adapter governance` });
          return { status: 'FAILED', errorClass: 'POLICY_DENIAL', reason: `Adapter ${adapter.id} does not allow purpose ${purpose}.`, attempts };
        }
        const exec = execute(adapter, { ...request, capabilities, purpose }, ctx);
        if (!exec.ok) {
          attempts.push({ adapterId: adapter.id, outcome: 'FAILED', errorClass: exec.errorClass, errorCode: exec.errorCode });
          ledger.append({
            type: 'source_request_failed', entityType: 'source_reach_request', entityId: adapter.id,
            businessId: request.businessId || null,
            reason: `Adapter ${adapter.id} failed with ${exec.errorClass}: ${exec.errorCode}`
          });
          if (NON_FALLBACK_FAILURES.includes(exec.errorClass)) {
            /* Forbidden fallback: fail the whole request immediately. */
            return { status: 'FAILED', errorClass: exec.errorClass, reason: exec.errorCode, attempts };
          }
          lastError = exec;
          continue; /* recoverable — try the next backend (§13) */
        }
        /* Success: normalize, scrub, dedupe, persist. A normalizer failure is a
           RECOVERABLE parser failure (§13): the request falls back to the next
           backend instead of crashing the fetch. */
        let normalizedAll;
        try {
          normalizedAll = exec.rawResults.map(raw => ({ raw, normalized: validateNormalizeOutput(adapter.normalize(raw, ctx), adapter) }));
        } catch (e) {
          attempts.push({ adapterId: adapter.id, outcome: 'FAILED', errorClass: 'PARSER_FAILURE', errorCode: String(e?.message || e).slice(0, 200) });
          ledger.append({
            type: 'source_request_failed', entityType: 'source_reach_request', entityId: adapter.id,
            businessId: request.businessId || null,
            reason: `Normalizer for ${adapter.id} failed on the raw payload: ${String(e?.message || e).slice(0, 140)}`
          });
          lastError = { errorClass: 'PARSER_FAILURE', errorCode: String(e?.message || e) };
          continue;
        }
        const observations = [];
        let duplicates = 0;
        for (const { raw, normalized } of normalizedAll) {
          const rawHash = rawHashOf(raw?.raw ?? raw);
          const retrievedAt = nowIso(now);
          const authClass = adapter.auth?.state || 'NONE';
          for (const n of normalized) {
            const { observation, duplicate } = persistObservation({
              workspaceId: request.workspaceId,
              businessId: request.businessId || raw?.businessId || null,
              sourceType: adapter.source,
              sourceAdapterId: adapter.id,
              sourceUrl: raw?.sourceUrl || raw?.url || null,
              sourceQuery: raw?.sourceQuery || request.query || null,
              observedAt: n.observedAt || (raw?.observedAt ? t(raw.observedAt) : retrievedAt),
              retrievedAt,
              subject: n.subject, predicate: n.predicate, value: n.value, content: n.content,
              rawHash,
              readDepth: n.readDepth,
              degradedProvenance: i > 0,
              fallbackFrom: i > 0 ? candidates[0].adapter.id : null,
              authClass,
              extractionMethod: n.extractionMethod,
              sourceReliability: typeof adapter.reliability === 'number' ? adapter.reliability : 0.5,
              extractionConfidence: n.extractionConfidence,
              allowedPurpose: governance.allowedPurpose,
              storagePolicy: governance.storagePolicy,
              redistributionPolicy: governance.redistributionPolicy,
              customerVisibility: governance.customerVisibility,
              researchMissionId: request.researchMissionId || null,
              researchBranchId: request.researchBranchId || null,
              researchRunId: request.researchRunId || null
            }, secrets);
            if (duplicate) { duplicates++; continue; }
            observations.push(observation);
            ledger.append({
              type: 'source_observation_recorded', entityType: 'source_observation', entityId: observation.id,
              businessId: observation.businessId, evidenceRefs: [observation.id],
              reason: `Observed ${observation.subject} ${observation.predicate} via ${adapter.id}${i > 0 ? ' (fallback, degraded provenance)' : ''}.`,
              payload: { subject: observation.subject, predicate: observation.predicate, readDepth: observation.readDepth, degradedProvenance: observation.degradedProvenance }
            });
          }
        }
        if (i > 0) {
          ledger.append({
            type: 'source_fallback_used', entityType: 'source_reach_request', entityId: adapter.id,
            businessId: request.businessId || null,
            reason: `Preferred backend ${candidates[0].adapter.id} failed recoverably (${lastError?.errorClass}); fell back to ${adapter.id}. Observations carry degraded provenance.`,
            payload: { preferred: candidates[0].adapter.id, used: adapter.id, errorClass: lastError?.errorClass }
          });
        }
        return {
          status: 'OK', adapterId: adapter.id, op: exec.op,
          degradedProvenance: i > 0, fallbackFrom: i > 0 ? candidates[0].adapter.id : null,
          observations, duplicates, attempts, rejected
        };
      }
      return { status: 'FAILED', errorClass: lastError?.errorClass || 'ALL_BACKENDS_FAILED', reason: lastError?.errorCode || 'no backend succeeded', attempts, rejected };
    }

    return Object.freeze({
      kind: 'scout-source-reach',
      version: 'rc37-source-reach-v1',
      registry, healthEngine, router,
      CAPABILITIES: Object.freeze(CAPABILITIES),
      fetch, setPolicy,
      probeAll: (ctx) => healthEngine.probeAll(ctx)
    });
  }

  globalThis.ScoutSourceReachV3700 = Object.freeze({
    version: 'rc37-source-reach-v1',
    CAPABILITIES, HEALTH_STATUS, AUTH_STATES, SOURCE_FAMILIES,
    RECOVERABLE_FAILURES, NON_FALLBACK_FAILURES, ROUTER_WEIGHTS,
    COST_CLASSES, FRESHNESS_CLASSES, SOURCE_PURPOSES, DEFAULT_SOURCE_GOVERNANCE,
    scrubUrl, redactSecrets, normalizeGovernance, normalizeHealth,
    createRegistry, createHealthEngine, createRouter, createSourceReach
  });
})();
