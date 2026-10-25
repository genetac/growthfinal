import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const require = createRequire(import.meta.url);
const platform = require(path.join(ROOT, 'platform-runtime.cjs'));
platform.loadModules();

const GrowthOs = globalThis.ScoutGrowthOsV4000;
const Reach = globalThis.ScoutSourceReachV3700;
const Research = globalThis.ScoutResearchV3700;
const Facade = globalThis.ScoutResearchFacadeV4130;
assert.ok(GrowthOs && Reach && Research && Facade, 'canonical facade modules must load');

const FIXED_MS = Date.parse('2026-09-15T09:00:00.000Z');
let seq = 0;
const now = () => FIXED_MS;
const idFactory = (p='id') => `${p}_${++seq}`;
const registry = Reach.createRegistry();
const calls = [];
function adapter(id, source, capabilities) {
  return {
    id, source, capabilities, tier: 0, reliability: 0.95, costClass: 'FREE', typicalLatencyMs: 10, freshnessClass: 'LIVE', auth: { state: 'NONE' },
    probe: () => ({ status: 'HEALTHY', authState: 'NONE', latencyMs: 5 }),
    read: (req) => { calls.push({ source, op: 'read', url: req.url || null, query: req.query || null }); return { sourceUrl: req.url, sourceQuery: req.query, raw: {}, subject: 'alma', predicate: `${source}_read_${calls.length}`, value: 'ok' }; },
    search: (req) => { calls.push({ source, op: 'search', query: req.query || null }); return { sourceQuery: req.query, raw: {}, subject: 'alma', predicate: `${source}_search_${calls.length}`, value: 'ok' }; },
    discover: (req) => { calls.push({ source, op: 'discover', query: req.query || null }); return { sourceQuery: req.query, raw: {}, subject: 'alma', predicate: `${source}_discover_${calls.length}`, value: 'ok' }; },
    normalize: (raw) => [{ subject: raw.subject, predicate: raw.predicate, value: raw.value, extractionConfidence: 0.95, readDepth: 'READ' }]
  };
}
registry.register(adapter('web.facade', 'web', ['READ','PROFILE','COMMENTS','REVIEWS','HISTORICAL']));
registry.register(adapter('search.facade', 'search', ['SEARCH','DISCOVER']));
registry.register(adapter('maps.facade', 'google-maps', ['BUSINESS_PROFILE','PROFILE','SEARCH','REVIEWS']));
registry.register(adapter('registry.facade', 'registry', ['BUSINESS_PROFILE','HISTORICAL','PEOPLE']));
registry.register(adapter('linkedin.facade', 'linkedin', ['PEOPLE']));
registry.register(adapter('reddit.facade', 'reddit', ['COMMENTS','REVIEWS']));
registry.register(adapter('gsc.facade', 'search-console', ['SEARCH']));

const freshAt = new Date(FIXED_MS - 60 * 60 * 1000).toISOString();
let durableJob = {
  schemaVersion: 3,
  businessId: 'biz_alma',
  target: {
    identity: { businessId: 'biz_alma', name: 'Alma Chaab', identityLocked: true, operatorApproved: true, address: 'Kėdainiai, Lithuania' },
    registry: { legalName: 'UAB Chaab', companyCode: 'fixture-code' },
    mapsProfile: { rating: 4.7, reviewCount: 123 },
    scanSnapshot: { website: 'https://almachaab.lt/' }
  },
  completedStages: ['google.research','maps.peers','competitors.classify','competitor.audit','intelligence.keywords','authority.research','benchmark','growth.plan'],
  dossierState: {
    researchFacade: {
      version: 'canonical-research-facade-v1',
      facets: {
        identity: { state: 'COMPLETE', completedAt: freshAt },
        legal_registry: { state: 'COMPLETE', completedAt: freshAt },
        local_search: { state: 'COMPLETE', completedAt: freshAt },
        keywords: { state: 'COMPLETE', completedAt: freshAt },
        competitors: { state: 'COMPLETE', completedAt: freshAt },
        reviews: { state: 'COMPLETE', completedAt: freshAt },
        authority: { state: 'COMPLETE', completedAt: freshAt },
        market_positioning: { state: 'COMPLETE', completedAt: freshAt },
        commercial_opportunity: { state: 'COMPLETE', completedAt: freshAt },
        website: { state: 'COMPLETE', completedAt: freshAt }
      }
    }
  },
  updatedAt: FIXED_MS - 60 * 60 * 1000
};
let saves = 0;
const hooks = {
  researchLifecycle: {
    getCanonicalJob({ businessId }) { return businessId === 'biz_alma' ? durableJob : null; },
    saveCanonicalJob({ job }) { durableJob = job; saves += 1; return { ok: true }; }
  }
};

const runtime = GrowthOs.createRuntime({ now, idFactory, registry, hooks });
runtime.workspaces.createWorkspace({ id: 'ws_1', name: 'Agency' });
const business = runtime.core.registerBusiness({ id: 'biz_alma', identity: { name: 'Alma Chaab', primaryUrl: 'https://almachaab.lt/', city: 'Kėdainiai', category: 'restaurant', segmentClass: 'restaurant' }, evidenceRefs: ['seed'] });
runtime.workspaces.attachBusiness('ws_1', business.id, { reason: 'facade fixture' });

const p = runtime.researchFacade.plan({ workspaceId: 'ws_1', businessId: business.id, primaryUrl: 'https://almachaab.lt/', locality: 'Kėdainiai, Lithuania' });
assert.equal(p.authority, 'BUSINESS_RESEARCH_JOB_V3');
assert.equal(p.relevantFacets.length, Research.FACETS.length);
assert.ok(p.freshFacets.length >= 10, 'durable job must contribute fresh facet coverage');
assert.ok(p.runFacets.length > 0 && p.runFacets.length < Research.FACETS.length, 'RC37 should receive only missing/stale facets');
assert.ok(!p.runFacets.includes('identity'));
assert.ok(p.runFacets.includes('technical_seo'));

const pending = runtime.agent.invoke('research.run_canonical', { workspaceId: 'ws_1', businessId: business.id, primaryUrl: 'https://almachaab.lt/', locality: 'Kėdainiai, Lithuania' });
assert.equal(pending.status, 'PENDING_APPROVAL');
const executed = runtime.agent.approveToolCall(pending.approvalId, { actor: { type: 'operator', id: 'op_1' }, note: 'Run only missing facets.' });
assert.equal(executed.status, 'EXECUTED');
const first = executed.result;
assert.equal(first.status, 'OK');
assert.equal(first.authority, 'BUSINESS_RESEARCH_JOB_V3');
assert.equal(first.plannedFacets.length, Research.FACETS.length);
assert.ok(first.skippedFreshFacets.length >= 10);
assert.ok(first.delegatedFacets.length > 0 && first.delegatedFacets.length < Research.FACETS.length);
assert.equal(first.repeatedNetworkRequests, 0);
assert.equal(saves, 1, 'bounded mission result should update durable businessResearchJobV3 facade state once');
assert.ok(first.missionId, 'first missing/stale pass should create one bounded RC37 mission');

const callsAfterFirst = calls.length;
const missionCountAfterFirst = runtime.store.list('researchMissions').length;
const secondPending = runtime.agent.invoke('research.run_canonical', { workspaceId: 'ws_1', businessId: business.id, primaryUrl: 'https://almachaab.lt/', locality: 'Kėdainiai, Lithuania' });
const secondExecuted = runtime.agent.approveToolCall(secondPending.approvalId, { actor: { type: 'operator', id: 'op_1' }, note: 'Immediate repeat must reuse fresh durable coverage.' });
const second = secondExecuted.result;
assert.equal(second.status, 'OK');
assert.equal(second.authority, 'BUSINESS_RESEARCH_JOB_V3');
assert.equal(second.missionId, null, 'fully fresh canonical job must not create a ritual ResearchMission');
assert.equal(second.delegatedFacets.length, 0);
assert.equal(second.skippedFreshFacets.length, Research.FACETS.length);
assert.equal(calls.length, callsAfterFirst, 'fully fresh repeat must make zero new source requests');
assert.equal(runtime.store.list('researchMissions').length, missionCountAfterFirst, 'fully fresh repeat must not create another mission');

/* Without a durable adapter, the same entrypoint is still safe but must admit it is analytical-only. */
const fallback = GrowthOs.createRuntime({ now, idFactory, registry });
fallback.workspaces.createWorkspace({ id: 'ws_fb', name: 'Fallback' });
const fbBiz = fallback.core.registerBusiness({ identity: { name: 'Fallback Business', primaryUrl: 'https://fallback.example/', city: 'Kaunas', category: 'service', segmentClass: 'service' }, evidenceRefs: ['seed'] });
fallback.workspaces.attachBusiness('ws_fb', fbBiz.id, { reason: 'fallback fixture' });
const fallbackPlan = fallback.researchFacade.plan({ workspaceId: 'ws_fb', businessId: fbBiz.id, primaryUrl: 'https://fallback.example/' });
assert.equal(fallbackPlan.authority, 'ANALYTICAL_FALLBACK');
assert.equal(fallbackPlan.freshFacets.length, 0);

console.log(`Canonical Research Facade: ${first.skippedFreshFacets.length} fresh reused · ${first.delegatedFacets.length} delegated · repeat 0 network calls`);
console.log('Canonical Research Facade convergence: PASS');
