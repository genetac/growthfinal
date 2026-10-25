/* Canonical Research Facade — Convergence-2.
   One top-level research entrypoint for Growth OS.

   Authority boundary:
   - businessResearchJobV3 remains the durable Scout/business research job authority;
   - RC37 ResearchMission is a bounded analytical worker used only for relevant
     facets that are missing, stale, partial or explicitly forced;
   - the facade never creates a second durable business-job authority;
   - when no durable-job adapter exists (isolated kernel/tests), the run is
     explicitly labelled ANALYTICAL_FALLBACK and no durable-job update is claimed.
*/
(() => {
  'use strict';

  const VERSION = 'canonical-research-facade-v1';
  const t = (v) => String(v ?? '').trim();
  const arr = (v) => Array.isArray(v) ? v : [];
  const obj = (v) => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const iso = (ms) => new Date(ms).toISOString();

  const DEFAULT_CURRENT_TTL_MS = 24 * 60 * 60 * 1000;
  const DEFAULT_RECENT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

  function isFiniteTs(v) {
    const n = typeof v === 'string' ? Date.parse(v) : Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  function canonicalBusinessContext(input = {}, job = null) {
    const j = obj(job);
    const identity = obj(j.target?.identity);
    const scan = obj(j.target?.scanSnapshot);
    return {
      name: t(input.name || identity.name || scan.name || input.businessId),
      locality: t(input.locality || input.city || scan.city || scan.locality || identity.city || identity.address),
      primaryUrl: t(input.primaryUrl || scan.mapsWebsite || scan.suggestedWebsite || scan.website || '') || null,
      isLocalBusiness: input.isLocalBusiness !== false,
      wantContacts: input.wantContacts !== false,
      checkRegistry: input.checkRegistry !== false,
      analyzeCompetition: input.analyzeCompetition !== false,
      analyzeReputation: input.analyzeReputation !== false,
      analyzeCustomerLanguage: input.analyzeCustomerLanguage !== false,
      ...(obj(input.businessContext))
    };
  }

  function explicitFacetRecord(job, facetId) {
    return obj(job?.dossierState?.researchFacade?.facets?.[facetId]);
  }

  function deterministicFacetSeed(job, facetId, nowMs) {
    const j = obj(job);
    const complete = new Set(arr(j.completedStages).map(t));
    const identity = obj(j.target?.identity);
    const registry = obj(j.target?.registry);
    const maps = obj(j.target?.mapsProfile);
    const scan = obj(j.target?.scanSnapshot);
    const has = (v) => v !== null && v !== undefined && t(v) !== '';
    const at = isFiniteTs(j.updatedAt) || isFiniteTs(scan.completedAt) || isFiniteTs(scan.capturedAt) || null;
    const seed = (state, reason) => ({ state, completedAt: at ? iso(at) : null, expiresAt: null, source: 'businessResearchJobV3', reason });

    switch (facetId) {
      case 'identity':
        if (identity.identityLocked === true || identity.operatorApproved === true || has(identity.name)) return seed('COMPLETE', 'canonical identity exists in businessResearchJobV3');
        break;
      case 'legal_registry':
        if (Object.keys(registry).length && (has(registry.companyCode) || has(registry.legalName) || has(registry.registrationNumber) || has(registry.name))) return seed('COMPLETE', 'registry identity exists in businessResearchJobV3');
        break;
      case 'local_search':
        if (complete.has('google.research') || complete.has('maps.peers')) return seed('COMPLETE', 'canonical Google/Maps stage completed');
        break;
      case 'keywords':
        if (complete.has('intelligence.keywords')) return seed('COMPLETE', 'canonical keyword-intelligence stage completed');
        break;
      case 'competitors':
        if (complete.has('competitor.audit') || complete.has('competitors.classify')) return seed('COMPLETE', 'canonical competitor stage completed');
        break;
      case 'reviews':
        if (maps.rating !== null && maps.rating !== undefined || maps.reviewCount !== null && maps.reviewCount !== undefined || scan.rating !== null && scan.rating !== undefined || scan.reviewCount !== null && scan.reviewCount !== undefined) return seed('COMPLETE', 'Maps/review measurement exists in canonical job');
        break;
      case 'authority':
        if (complete.has('authority.research')) return seed('COMPLETE', 'canonical authority stage completed');
        break;
      case 'market_positioning':
        if (complete.has('benchmark')) return seed('COMPLETE', 'canonical benchmark stage completed');
        break;
      case 'commercial_opportunity':
        if (complete.has('growth.plan')) return seed('COMPLETE', 'canonical growth-plan stage completed');
        break;
      case 'website':
        if (j.siteAudit || scan.siteAudit || scan.websiteObservation || scan.firstAnalysis?.website) return seed('COMPLETE', 'canonical website observation/audit exists');
        break;
      default:
        break;
    }
    return null;
  }

  function expiryForFacet(facet, completedAtMs, policy = {}) {
    if (!completedAtMs) return null;
    const currentTtl = Number(policy.currentTtlMs || DEFAULT_CURRENT_TTL_MS);
    const recentTtl = Number(policy.recentTtlMs || DEFAULT_RECENT_TTL_MS);
    const ttl = facet?.freshnessNeed === 'RECENT' ? recentTtl : currentTtl;
    return completedAtMs + (Number.isFinite(ttl) && ttl > 0 ? ttl : DEFAULT_CURRENT_TTL_MS);
  }

  function classifyFacet(job, facet, nowMs, policy = {}) {
    const explicit = explicitFacetRecord(job, facet.id);
    const candidate = Object.keys(explicit).length ? explicit : deterministicFacetSeed(job, facet.id, nowMs);
    if (!candidate) return { facetId: facet.id, state: 'MISSING', fresh: false, reason: 'no canonical facet evidence/status in businessResearchJobV3' };

    const state = t(candidate.state || candidate.status || 'UNKNOWN').toUpperCase();
    if (state !== 'COMPLETE') return { facetId: facet.id, state: state || 'UNKNOWN', fresh: false, reason: candidate.reason || `canonical facet state is ${state || 'UNKNOWN'}` };

    const completedAt = isFiniteTs(candidate.completedAt || candidate.capturedAt || job?.updatedAt);
    const explicitExpiry = isFiniteTs(candidate.expiresAt);
    const expiresAt = explicitExpiry || expiryForFacet(facet, completedAt, policy);
    const fresh = expiresAt ? expiresAt > nowMs : policy.allowUndatedComplete === true;
    return {
      facetId: facet.id,
      state: 'COMPLETE',
      fresh,
      completedAt: completedAt ? iso(completedAt) : null,
      expiresAt: expiresAt ? iso(expiresAt) : null,
      source: candidate.source || 'businessResearchJobV3',
      reason: fresh ? (candidate.reason || 'canonical facet is complete and fresh') : 'canonical facet is complete but stale/undated'
    };
  }

  function createFacade(deps = {}) {
    const { research, ledger, now = () => Date.now(), getCanonicalJob, saveCanonicalJob, policy = {} } = deps || {};
    if (!research?.runCanonicalBusinessResearch) throw new Error('createResearchFacade: RC37 research orchestrator is required');
    const researchApi = globalThis.ScoutResearchV3700;
    if (!researchApi?.selectFacets) throw new Error('createResearchFacade: ScoutResearchV3700.selectFacets is required');

    function readJob(input = {}) {
      if (input.canonicalJob && typeof input.canonicalJob === 'object') return { job: input.canonicalJob, authority: 'CALLER_SUPPLIED_CANONICAL_JOB' };
      if (typeof getCanonicalJob === 'function') {
        const job = getCanonicalJob({ workspaceId: t(input.workspaceId), businessId: t(input.businessId) });
        if (job && typeof job.then === 'function') throw new Error('canonical research facade requires synchronous getCanonicalJob adapter in browser/kernel runtime');
        if (job) return { job, authority: 'BUSINESS_RESEARCH_JOB_V3' };
      }
      return { job: null, authority: 'ANALYTICAL_FALLBACK' };
    }

    function plan(input = {}) {
      const nowMs = Number(now());
      const { job, authority } = readJob(input);
      if (job && t(job.businessId) && t(job.businessId) !== t(input.businessId)) throw new Error('canonical research job belongs to a different business');
      const context = canonicalBusinessContext(input, job);
      const relevant = researchApi.selectFacets(context, input.facets);
      const force = new Set(arr(input.forceFacets).map(t));
      const states = relevant.map(facet => {
        const state = classifyFacet(job, facet, nowMs, policy);
        if (force.has(facet.id)) return { ...state, fresh: false, state: 'FORCED', reason: 'facet explicitly forced by caller' };
        return state;
      });
      const freshFacets = states.filter(x => x.fresh).map(x => x.facetId);
      const runFacets = states.filter(x => !x.fresh).map(x => x.facetId);
      return {
        version: VERSION,
        authority,
        businessId: t(input.businessId),
        workspaceId: t(input.workspaceId),
        businessContext: context,
        relevantFacets: relevant.map(x => x.id),
        freshFacets,
        runFacets,
        facetStates: Object.fromEntries(states.map(x => [x.facetId, x])),
        canSkipMission: runFacets.length === 0
      };
    }

    function updateJobFromRun(job, planResult, runResult) {
      if (!job) return null;
      const nowMs = Number(now());
      const priorFacade = obj(job.dossierState?.researchFacade);
      const priorFacets = obj(priorFacade.facets);
      const nextFacets = { ...priorFacets };
      const initial = obj(runResult?.initialFacetStates);
      const facetDefs = new Map(researchApi.FACETS.map(x => [x.id, x]));
      for (const facetId of planResult.runFacets) {
        const state = t(initial[facetId] || 'UNKNOWN').toUpperCase();
        const facet = facetDefs.get(facetId);
        const completedAt = nowMs;
        const expiresAt = state === 'COMPLETE' ? expiryForFacet(facet, completedAt, policy) : null;
        nextFacets[facetId] = {
          state,
          completedAt: iso(completedAt),
          expiresAt: expiresAt ? iso(expiresAt) : null,
          source: 'RC37_RESEARCH_MISSION',
          missionId: runResult?.missionId || null,
          reason: state === 'COMPLETE' ? 'bounded analytical facet completed through canonical facade' : `bounded analytical facet ended ${state}`
        };
      }
      return {
        ...job,
        dossierState: {
          ...(obj(job.dossierState)),
          researchFacade: {
            ...priorFacade,
            version: VERSION,
            lastMissionId: runResult?.missionId || priorFacade.lastMissionId || null,
            lastPlannedAt: iso(nowMs),
            facets: nextFacets
          }
        },
        updatedAt: nowMs
      };
    }

    function runCanonicalBusinessResearch(input = {}) {
      if (!t(input.workspaceId) || !t(input.businessId)) throw new Error('workspaceId and businessId are required');
      const p = plan(input);
      const { job } = readJob(input);

      if (p.canSkipMission) {
        ledger?.append?.({
          type: 'canonical_research_reused', entityType: 'business', entityId: t(input.businessId), businessId: t(input.businessId),
          reason: 'All relevant canonical research facets are complete and fresh; no RC37 mission created.',
          payload: { facadeVersion: VERSION, authority: p.authority, freshFacets: p.freshFacets }
        });
        return {
          status: 'FRESH_REUSE', authority: p.authority, missionId: null,
          businessId: t(input.businessId), plannedFacets: p.relevantFacets,
          skippedFreshFacets: p.freshFacets, delegatedFacets: [], facetStates: p.facetStates,
          reusedCanonicalResults: 0, repeatedNetworkRequests: 0, report: null,
          canonicalJob: job || null,
          boundary: 'No analytical mission was created because businessResearchJobV3 already held fresh canonical coverage.'
        };
      }

      const run = research.runCanonicalBusinessResearch({
        ...input,
        name: p.businessContext.name,
        locality: p.businessContext.locality,
        primaryUrl: p.businessContext.primaryUrl,
        businessContext: p.businessContext,
        facets: p.runFacets,
        reason: t(input.reason) || 'Canonical Research Facade delegated only missing/stale facets to RC37.'
      });
      const updatedJob = updateJobFromRun(job, p, run);
      if (updatedJob && typeof saveCanonicalJob === 'function') {
        const saved = saveCanonicalJob({ workspaceId: t(input.workspaceId), businessId: t(input.businessId), job: updatedJob, reason: 'canonical research facade facet update' });
        if (saved && typeof saved.then === 'function') throw new Error('canonical research facade requires synchronous saveCanonicalJob adapter in browser/kernel runtime');
      }
      ledger?.append?.({
        type: 'canonical_research_delegated', entityType: 'research_mission', entityId: run.missionId, businessId: t(input.businessId),
        reason: `Canonical Research Facade delegated ${p.runFacets.length} missing/stale facet(s); ${p.freshFacets.length} fresh facet(s) were reused.`,
        payload: { facadeVersion: VERSION, authority: p.authority, delegatedFacets: p.runFacets, reusedFreshFacets: p.freshFacets }
      });
      const combinedFacetStates = {
        ...Object.fromEntries(p.freshFacets.map((id) => [id, 'REUSED_FRESH'])),
        ...(obj(run.initialFacetStates))
      };
      return {
        ...run,
        status: run?.report?.mission?.status || run?.run?.status || 'OK',
        authority: p.authority,
        plannedFacets: p.relevantFacets,
        initialFacetStates: combinedFacetStates,
        initialFacetCoverage: p.relevantFacets.length
          ? p.relevantFacets.filter((id) => p.freshFacets.includes(id) || Object.prototype.hasOwnProperty.call(obj(run.initialFacetStates), id)).length / p.relevantFacets.length
          : 0,
        delegatedFacets: p.runFacets,
        skippedFreshFacets: p.freshFacets,
        facetStates: p.facetStates,
        canonicalJob: updatedJob || job || null,
        boundary: p.authority === 'ANALYTICAL_FALLBACK'
          ? 'RC37 ran through the canonical facade, but no durable businessResearchJobV3 adapter was available; no durable job update is claimed.'
          : 'businessResearchJobV3 remained durable authority; RC37 handled only missing/stale facets and returned its bounded analytical evidence.'
      };
    }

    function missionReport(missionId) { return research.missionReport(missionId); }

    return Object.freeze({
      kind: 'canonical-research-facade', version: VERSION,
      plan, runCanonicalBusinessResearch, missionReport,
      freshnessPolicy: Object.freeze({ currentTtlMs: Number(policy.currentTtlMs || DEFAULT_CURRENT_TTL_MS), recentTtlMs: Number(policy.recentTtlMs || DEFAULT_RECENT_TTL_MS) })
    });
  }

  globalThis.ScoutResearchFacadeV4130 = Object.freeze({
    version: VERSION,
    DEFAULT_CURRENT_TTL_MS, DEFAULT_RECENT_TTL_MS,
    canonicalBusinessContext, classifyFacet, createFacade
  });
})();
