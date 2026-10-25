/* Growth OS RC34 -> unified platform compatibility bridge.

   Purpose:
   - preserve the mature RC34 Scout/app product shell during migration;
   - feed its canonical businessResearchJobV3 observations into the new
     Source Reach -> Evidence -> Digital Twin -> OIL runtime;
   - keep the integration one-way: legacy state is OBSERVED input, while the
     new platform owns its own evidence/claim/action/event lineage;
   - persist the new runtime snapshot separately so browser service-worker
     restarts do not erase OIL/Research state.

   This is a transitional compatibility adapter (blueprint §56), not a second
   source of truth and not a permanent excuse to keep duplicate architecture. */
(() => {
  'use strict';

  const VERSION = 'rc40-rc34-compat-v1';
  const STORAGE_KEY = 'growthOsUnifiedRuntimeV4000';
  const WORKSPACE_ID = 'ws_scout_local';
  const WORKSPACE_NAME = 'Scout Local Workspace';
  let runtime = null;
  let runtimePromise = null;
  let latestJob = null;

  const t = (v) => String(v ?? '').trim();
  const arr = (v) => Array.isArray(v) ? v : [];
  const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
  const iso = (v) => { const d = typeof v === 'string' ? new Date(v) : new Date(Number(v || Date.now())); return isFinite(d.getTime()) ? d.toISOString() : new Date().toISOString(); };
  const Ledger = () => globalThis.ScoutGrowthLedgerV3700 || globalThis.ScoutOilLedgerV3600;
  const hash = (v) => Ledger().hashString(Ledger().canonicalize(v));
  const safeId = (prefix, v) => `${prefix}_${hash(v).slice(0, 16)}`;

  function targetOf(job = {}) { return job?.target?.identity || {}; }
  function legacyBusinessKey(job = {}) {
    const id = targetOf(job);
    return t(job.businessId || id.businessId || id.mapsUrl || id.name);
  }
  function platformBusinessId(job = {}) {
    const key = legacyBusinessKey(job);
    return key ? safeId('biz', key) : null;
  }
  function observedAt(job = {}) {
    return iso(job?.siteObservation?.capturedAt || job?.updatedAt || Date.now());
  }

  async function readSnapshot() {
    try {
      if (globalThis.chrome?.storage?.local?.get) {
        const row = await chrome.storage.local.get(STORAGE_KEY);
        return row?.[STORAGE_KEY] || null;
      }
    } catch (_) {}
    return null;
  }

  async function writeSnapshot(rt) {
    try {
      if (globalThis.chrome?.storage?.local?.set) {
        await chrome.storage.local.set({ [STORAGE_KEY]: rt.snapshot() });
      }
    } catch (error) {
      console.warn('[growth-os bridge] runtime snapshot persistence failed', error?.message || error);
    }
  }

  function factsFromJob(job = {}, mode = 'read') {
    const identity = targetOf(job);
    const registry = job?.target?.registry || {};
    const site = job?.siteObservation || {};
    const facts = [];
    const push = (subject, predicate, value, content) => {
      if (value === undefined || value === null || value === '') return;
      facts.push({ subject, predicate, value, content: content || null });
    };
    const business = t(identity.name) || 'business';
    push(business, 'name', identity.name);
    push(business, 'category', identity.category);
    push(business, 'address', identity.address);
    push(business, 'country', identity.country);
    push(business, 'maps_url', identity.mapsUrl);
    push(business, 'website_url', site.finalUrl || job?.target?.scanSnapshot?.mapsWebsite || job?.target?.scanSnapshot?.website);
    push(business, 'legal_name', registry.legalName || registry.companyName);
    push(business, 'company_code', registry.companyCode || registry.code);
    push(business, 'vat_code', registry.vatCode);
    push(business, 'manager', registry.manager || registry.director);
    push(business, 'phone', registry.phone || job?.target?.mapsProfile?.phone);
    push(business, 'site_page_count', arr(site.pages).length || null);
    push(business, 'audit_composite', job?.auditV2?.composite ?? null);
    push(business, 'keyword_cluster_count', arr(job?.keywordEngine?.clusters).length || null);
    push(business, 'opportunity_count', arr(job?.opportunityQueue?.items).length || null);
    push(business, 'direct_competitor_count', arr(job?.competitors).filter(c => c?.class === 'DIRECT').length || null);
    if (mode === 'search') {
      for (const [queryId, result] of Object.entries(job?.googleResults || {})) {
        const spec = arr(job?.keywordQueries).find(q => q?.id === queryId) || {};
        push(`query:${queryId}`, 'query', spec.text || spec.query || queryId);
        push(`query:${queryId}`, 'organic_result_count', arr(result?.rows).length);
      }
    }
    if (mode === 'discover') {
      for (const competitor of arr(job?.competitors).slice(0, 20)) {
        const id = t(competitor.id || competitor.domain || competitor.mapsUrl || competitor.name);
        if (!id) continue;
        push(`competitor:${id}`, 'name', competitor.name || competitor.domain || id);
        push(`competitor:${id}`, 'class', competitor.class);
        push(`competitor:${id}`, 'domain', competitor.domain);
        push(`competitor:${id}`, 'rating', competitor.rating ?? null);
        push(`competitor:${id}`, 'review_count', competitor.reviewCount ?? null);
      }
    }
    return facts;
  }

  function registerLegacyAdapter(registry) {
    const capabilityHealth = () => {
      if (!latestJob || !legacyBusinessKey(latestJob)) return { status: 'UNAVAILABLE', authState: 'NONE', latencyMs: 1 };
      return { status: 'HEALTHY', authState: 'NONE', latencyMs: 1 };
    };
    const normalize = (raw) => arr(raw?.facts).map(f => ({
      subject: t(f.subject), predicate: t(f.predicate), value: f.value,
      content: f.content || null, extractionConfidence: 0.96,
      readDepth: raw?.kind === 'search' || raw?.kind === 'discover' ? 'DISCOVER' : 'READ',
      observedAt: raw?.observedAt || observedAt(latestJob),
      extractionMethod: 'rc34-canonical-compatibility-adapter'
    })).filter(f => f.subject && f.predicate);
    const mk = ({ id, source, capabilities, mode, reliability = 0.88 }) => ({
      id, source, capabilities, reliability, freshnessClass: 'RECENT', typicalLatencyMs: 1,
      costClass: 'FREE', auth: { state: 'NONE' },
      probe() {
        const base = capabilityHealth();
        if (base.status !== 'HEALTHY') return { ...base, availableCapabilities: [] };
        let available = capabilities.slice();
        if (source === 'search' && !Object.keys(latestJob.googleResults || {}).length) available = [];
        if (source === 'google-maps' && !arr(latestJob.competitors).length && !targetOf(latestJob).mapsUrl) available = [];
        if (source === 'registry' && !Object.keys(latestJob?.target?.registry || {}).length) available = [];
        return { ...base, status: available.length ? 'HEALTHY' : 'DEGRADED', availableCapabilities: available };
      },
      search(request) {
        return [{ kind: 'search', sourceQuery: request?.query || null, observedAt: observedAt(latestJob), facts: factsFromJob(latestJob, 'search') }];
      },
      discover(request) {
        return [{ kind: 'discover', sourceQuery: request?.query || null, observedAt: observedAt(latestJob), facts: factsFromJob(latestJob, 'discover') }];
      },
      read(request) {
        return [{ kind: mode || 'read', sourceUrl: request?.url || latestJob?.siteObservation?.finalUrl || null, observedAt: observedAt(latestJob), facts: factsFromJob(latestJob, mode || 'read') }];
      },
      normalize
    });
    registry.register(mk({ id: 'rc34-web-cache', source: 'web', capabilities: ['READ', 'PROFILE', 'BUSINESS_PROFILE'], mode: 'read', reliability: 0.90 }));
    registry.register(mk({ id: 'rc34-search-cache', source: 'search', capabilities: ['SEARCH', 'DISCOVER'], mode: 'search', reliability: 0.86 }));
    registry.register(mk({ id: 'rc34-maps-cache', source: 'google-maps', capabilities: ['DISCOVER', 'PROFILE', 'REVIEWS', 'BUSINESS_PROFILE'], mode: 'discover', reliability: 0.91 }));
    registry.register(mk({ id: 'rc34-registry-cache', source: 'registry', capabilities: ['READ', 'PROFILE', 'PEOPLE', 'BUSINESS_PROFILE'], mode: 'read', reliability: 0.94 }));
    return registry;
  }

  function createRegistry() {
    const registry = globalThis.ScoutSourceReachV3700.createRegistry();
    return registerLegacyAdapter(registry);
  }

  async function ensureRuntime() {
    if (runtime) return runtime;
    if (runtimePromise) return runtimePromise;
    runtimePromise = (async () => {
      const initialState = await readSnapshot();
      const registry = createRegistry();
      runtime = globalThis.ScoutGrowthOsV4000.createRuntime({
        initialState: initialState || {},
        registry,
        policy: { maxAutonomyLevel: 'L3', requireApprovalForMutations: true }
      });
      if (!runtime.store.get('workspaces', WORKSPACE_ID)) {
        runtime.workspaces.createWorkspace({ id: WORKSPACE_ID, name: WORKSPACE_NAME });
      }
      return runtime;
    })();
    try { return await runtimePromise; }
    finally { runtimePromise = null; }
  }

  function putObservation(rt, job, businessId, subject, predicate, value, input = {}) {
    if (value === undefined || value === null || value === '') return null;
    const workspaceId = WORKSPACE_ID;
    const payload = { businessId, subject, predicate, value, runId: job?.runId || null, capturedAt: observedAt(job) };
    const id = safeId('sobrc34', payload);
    let obs = rt.store.get('sourceObservations', id);
    if (!obs) {
      obs = {
        id, workspaceId, businessId,
        sourceType: input.sourceType || 'legacy-rc34-canonical',
        sourceAdapterId: 'rc34-canonical-cache',
        sourceUrl: input.sourceUrl || job?.siteObservation?.finalUrl || targetOf(job).mapsUrl || null,
        sourceQuery: input.sourceQuery || null,
        observedAt: input.observedAt || observedAt(job), retrievedAt: new Date().toISOString(),
        subject, predicate, value, content: input.content || null,
        rawHash: hash(payload), readDepth: input.readDepth || 'READ',
        degradedProvenance: false, fallbackFrom: null, authClass: 'NONE',
        extractionMethod: 'rc34-canonical-compatibility-adapter',
        sourceReliability: 0.88, extractionConfidence: 0.96,
        researchMissionId: null, researchBranchId: null, researchRunId: null,
        dedupeKey: hash(payload)
      };
      rt.store.put('sourceObservations', obs);
    }
    const ingested = rt.evidenceGraph.ingestObservation(obs);
    return { observation: obs, evidence: ingested.evidence };
  }

  function ensureClaim(rt, job, businessId, subject, predicate, value, evidenceId) {
    if (!evidenceId || value === undefined || value === null || value === '') return null;
    let claim = rt.store.list('claims', c => c.businessId === businessId && c.subject === subject && c.predicate === predicate && Ledger().canonicalize(c.value) === Ledger().canonicalize(value))[0];
    if (!claim) {
      claim = rt.evidenceGraph.addClaim({ workspaceId: WORKSPACE_ID, businessId, subject, predicate, value, origin: 'OBSERVED', reason: 'Imported from the RC34 canonical observation through the compatibility bridge.' });
    }
    rt.evidenceGraph.link({ claimId: claim.id, evidenceId, relation: 'SUPPORTS' });
    const promoted = rt.evidenceGraph.promoteToTwin({ claimId: claim.id, actor: { type: 'system', id: 'rc34-bridge' } });
    return { claimId: claim.id, promoted };
  }

  function ensureBusiness(rt, job) {
    const businessId = platformBusinessId(job);
    if (!businessId) return null;
    const identity = targetOf(job);
    const first = putObservation(rt, job, businessId, t(identity.name) || 'business', 'identity_observed', true, { sourceUrl: identity.mapsUrl || null });
    let business = rt.store.get('businesses', businessId);
    if (!business) {
      business = rt.core.registerBusiness({
        id: businessId,
        identity: {
          name: t(identity.name) || 'Observed business',
          displayName: t(identity.name) || 'Observed business',
          category: t(identity.category) || null,
          segmentClass: t(job?.researchSeed?.category || identity.category) || null,
          primaryUrl: t(job?.siteObservation?.finalUrl || job?.target?.scanSnapshot?.mapsWebsite || job?.target?.scanSnapshot?.website) || null,
          locale: t(job?.researchSeed?.language) || null
        },
        website: { url: t(job?.siteObservation?.finalUrl || job?.target?.scanSnapshot?.mapsWebsite || job?.target?.scanSnapshot?.website) || null },
        gbp: { url: t(identity.mapsUrl) || null, verified: null, claimed: null },
        evidenceRefs: [first?.evidence?.id || first?.observation?.id || `rc34:${legacyBusinessKey(job)}`],
        tags: ['legacy-rc34-bridge', `legacy-id:${legacyBusinessKey(job)}`]
      });
    }
    const ws = rt.store.get('workspaces', WORKSPACE_ID);
    if (ws && !ws.businessIds.includes(businessId)) rt.workspaces.attachBusiness(WORKSPACE_ID, businessId, { actor: { type: 'system', id: 'rc34-bridge' }, reason: 'Attach canonical Scout business to the local Growth OS workspace.' });
    return rt.store.get('businesses', businessId);
  }

  function ingestIdentityFacts(rt, job, businessId) {
    const identity = targetOf(job);
    const registry = job?.target?.registry || {};
    const siteUrl = t(job?.siteObservation?.finalUrl || job?.target?.scanSnapshot?.mapsWebsite || job?.target?.scanSnapshot?.website);
    const facts = [
      ['business', 'name', t(identity.name)],
      ['business', 'category', t(identity.category)],
      ['business', 'address', t(identity.address)],
      ['business', 'country', t(identity.country)],
      ['business', 'maps_url', t(identity.mapsUrl)],
      ['business', 'website_url', siteUrl],
      ['business', 'legal_name', t(registry.legalName || registry.companyName)],
      ['business', 'company_code', t(registry.companyCode || registry.code)],
      ['business', 'vat_code', t(registry.vatCode)],
      ['business', 'manager', t(registry.manager || registry.director)],
      ['business', 'phone', t(registry.phone || job?.target?.mapsProfile?.phone)]
    ];
    const promoted = [];
    for (const [subject, predicate, value] of facts) {
      if (!value) continue;
      const pair = putObservation(rt, job, businessId, subject, predicate, value, { sourceUrl: predicate === 'maps_url' ? value : siteUrl || identity.mapsUrl || null });
      if (pair?.evidence?.id) promoted.push(ensureClaim(rt, job, businessId, subject, predicate, value, pair.evidence.id));
    }
    return promoted.filter(Boolean);
  }

  function syncScanAndOpportunities(rt, job, businessId) {
    if (!job?.siteObservation || !job?.auditV2 || !globalThis.ScoutSegmentCompilerV3500) return { scan: null, segmentPlan: null };
    const observation = clone(job.siteObservation);
    observation.runId = t(observation.runId || job?.activeScan?.scanId || job?.runId || safeId('scanrc34', { businessId, at: observation.capturedAt || job.updatedAt || 0 }));
    observation.capturedAt = t(observation.capturedAt) || observedAt(job);
    observation.finalUrl = t(observation.finalUrl || job?.target?.scanSnapshot?.mapsWebsite || job?.target?.scanSnapshot?.website || targetOf(job).mapsUrl);
    const segmentPlan = globalThis.ScoutSegmentCompilerV3500.compileSegments(observation, job.auditV2);
    let scan = rt.store.get('observations', observation.runId);
    if (!scan) scan = rt.core.registerScan(businessId, observation, job.auditV2, segmentPlan, { actor: { type: 'system', id: 'rc34-bridge' } });

    /* Preserve non-technical RC34 opportunities where they have real evidence.
       The OIL refuses evidence-free opportunities by design. */
    for (const item of arr(job?.opportunityQueue?.items).slice(0, 50)) {
      if (item?.type === 'technical-fix') continue; // segment plan already covers these
      const refs = arr(item?.evidenceRefs).map(t).filter(Boolean);
      if (!refs.length) continue;
      const exists = rt.store.list('opportunities', o => o.businessId === businessId && o.title === t(item.title))[0];
      if (exists) continue;
      rt.core.createOpportunity({
        businessId,
        title: t(item.title) || 'RC34 observed opportunity',
        hypothesis: t(item.reason) || 'Observed by the RC34 competitive-intelligence pipeline.',
        source: { type: t(item.type) || 'legacy-rc34', scanId: observation.runId, checkIds: [] },
        evidenceRefs: refs,
        expectedImpact: { primaryMetric: null, direction: null, estimatedLiftLow: null, estimatedLiftHigh: null, basis: 'evidence' },
        effort: item?.priority === 'P0' ? 'high' : item?.priority === 'P1' ? 'medium' : 'low',
        confidence: Math.min(0.95, Math.max(0.4, Number(item?.score || 50) / 100)),
        actor: { type: 'system', id: 'rc34-bridge' }
      });
    }
    return { scan, segmentPlan };
  }

  function syncCompetitors(rt, job, businessId) {
    const registered = [];
    for (const c of arr(job?.competitors).slice(0, 25)) {
      const legacyId = t(c?.id || c?.domain || c?.mapsUrl || c?.name);
      const name = t(c?.name || c?.domain || legacyId);
      if (!legacyId || !name) continue;
      const cmpId = safeId('cmp', { businessId, legacyId });
      if (rt.store.get('competitors', cmpId)) continue;
      const pair = putObservation(rt, job, businessId, `competitor:${legacyId}`, 'observed_competitor', name, { sourceUrl: c?.website || c?.mapsUrl || null, readDepth: 'DISCOVER' });
      const evidenceId = pair?.evidence?.id;
      if (!evidenceId) continue;
      try {
        registered.push(rt.marketMemory.registerCompetitor({
          id: cmpId, workspaceId: WORKSPACE_ID, businessId, name,
          domain: t(c?.domain) || null, category: t(c?.category) || null,
          evidenceRefs: [evidenceId], notes: `RC34 classification: ${t(c?.class) || 'unclassified'}`
        }));
      } catch (_) {}
    }
    return registered;
  }

  function storeCanonicalArtifact(rt, job, businessId) {
    const name = `rc34-canonical-${t(job?.runId || 'current')}.json`;
    const path = `/business/${businessId}/snapshots/${name}`;
    const exists = rt.store.list('artifacts', a => a.workspaceId === WORKSPACE_ID && a.businessId === businessId && a.path === path)[0];
    if (exists) return exists;
    return rt.artifacts.store({
      workspaceId: WORKSPACE_ID, businessId, category: 'snapshots', name, path,
      contentType: 'application/json', content: clone(job), actor: { type: 'system', id: 'rc34-bridge' }
    });
  }

  async function syncCanonicalJob(job = {}, input = {}) {
    latestJob = clone(job);
    if (!legacyBusinessKey(job)) return { ok: false, status: 'NO_BUSINESS' };
    const rt = await ensureRuntime();
    const business = ensureBusiness(rt, job);
    if (!business) return { ok: false, status: 'NO_BUSINESS' };
    const businessId = business.id;
    const identityPromotions = ingestIdentityFacts(rt, job, businessId);
    const { scan, segmentPlan } = syncScanAndOpportunities(rt, job, businessId);
    const competitors = syncCompetitors(rt, job, businessId);
    const artifact = storeCanonicalArtifact(rt, job, businessId);
    await writeSnapshot(rt);
    return {
      ok: true, status: 'SYNCED', version: VERSION,
      workspaceId: WORKSPACE_ID, businessId,
      legacyBusinessId: legacyBusinessKey(job),
      scanId: scan?.scanId || scan?.id || null,
      segmentSummary: segmentPlan?.summary || null,
      identityPromotions: identityPromotions.length,
      competitorsAdded: competitors.length,
      opportunityCount: rt.store.list('opportunities', o => o.businessId === businessId).length,
      artifactId: artifact?.id || null
    };
  }

  async function runResearch(input = {}) {
    const rt = await ensureRuntime();
    const job = latestJob;
    if (!job || !legacyBusinessKey(job)) throw new Error('runResearch: no canonical RC34 business is loaded');
    const businessId = platformBusinessId(job);
    ensureBusiness(rt, job);
    const identity = targetOf(job);
    const ctx = {
      name: t(identity.name), locality: t(job?.researchSeed?.city || identity.address),
      primaryUrl: t(job?.siteObservation?.finalUrl || job?.target?.scanSnapshot?.mapsWebsite || job?.target?.scanSnapshot?.website),
      hasWebsite: !!t(job?.siteObservation?.finalUrl || job?.target?.scanSnapshot?.mapsWebsite || job?.target?.scanSnapshot?.website),
      hasLocalPresence: !!t(identity.mapsUrl),
      category: t(job?.researchSeed?.category || identity.category)
    };
    const mission = rt.research.createMission({
      workspaceId: WORKSPACE_ID, businessId,
      goal: t(input.goal) || `Update evidence-backed market and growth research for ${ctx.name || 'the confirmed business'}.`,
      difficulty: Number(input.difficulty || 5), concurrencyBudget: Number(input.concurrencyBudget || 3),
      businessContext: ctx, actor: input.actor || { type: 'operator', id: 'operator' }
    });
    rt.research.planMission(mission.id, { facets: input.facets, businessContext: ctx });
    const result = rt.research.runMission(mission.id, { businessContext: ctx });
    await writeSnapshot(rt);
    return { mission: rt.store.get('researchMissions', mission.id), result };
  }

  async function status() {
    const rt = await ensureRuntime();
    const workspaces = rt.store.list('workspaces');
    const businesses = rt.store.list('businesses');
    return {
      version: VERSION,
      workspaceCount: workspaces.length,
      businessCount: businesses.length,
      sourceHealth: rt.sourceReach.probeAll({}),
      counts: {
        observations: rt.store.count('sourceObservations'), evidence: rt.store.count('evidence'), claims: rt.store.count('claims'),
        opportunities: rt.store.count('opportunities'), actions: rt.store.count('actions'), missions: rt.store.count('researchMissions'),
        competitors: rt.store.count('competitors'), marketMemory: rt.store.count('marketMemoryRecords'), events: rt.store.count('ledgerEvents')
      },
      ledgerValid: rt.verifyChain()
    };
  }

  async function resetRuntime() {
    runtime = null; runtimePromise = null;
    try { if (globalThis.chrome?.storage?.local?.remove) await chrome.storage.local.remove(STORAGE_KEY); } catch (_) {}
    return { ok: true };
  }

  globalThis.ScoutLegacyRc34BridgeV4000 = Object.freeze({
    version: VERSION,
    STORAGE_KEY, WORKSPACE_ID,
    ensureRuntime, syncCanonicalJob, runResearch, status, resetRuntime,
    platformBusinessId, createRegistry
  });
})();
