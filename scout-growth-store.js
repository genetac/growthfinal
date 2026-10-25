/* RC37 — Growth Store: the extended persistence contract for the RC37–RC40
   release line (Source Reach, Research Orchestrator, Evidence Graph, Market
   Memory, Experiments, Learning, Workspaces, Artifacts).

   This store is a strict superset of the RC36 OIL store: every RC36 collection
   keeps its exact shape and the adapter contract is unchanged, so RC36 services
   run unmodified on top of it. New collections are added per the Growth OS
   Final Implementation Blueprint; the SQL migrations 0057–0060 add the matching
   tables incrementally per release. */
(() => {
  'use strict';

  const BASE = globalThis.ScoutOilStoreV3600;
  if (!BASE) throw new Error('scout-growth-store.js requires scout-oil-store.js (RC36) to be loaded first');

  /* New collections, grouped by release for reviewability. */
  const RC37_COLLECTIONS = Object.freeze([
    'sourceObservations',   // normalized SourceObservation records (§14 blueprint)
    'sourceHealthSnapshots',// latest probe result per adapter
    'researchMissions',     // §15 ResearchMission
    'researchBranches',     // §18 ResearchBranch
    'researchFindings',     // §15 ResearchFinding
    'researchSyntheses'     // §25 ResearchSynthesis
  ]);
  const RC38_COLLECTIONS = Object.freeze([
    'evidence',             // §21 Evidence
    'claims',               // §22 Claim
    'claimRelations',       // §22 ClaimEvidenceRelation
    'digitalTwins',         // §24 evidence-backed twin fields per business
    'competitors',          // §6 Competitor
    'marketSnapshots',      // §6 MarketSnapshot
    'marketEvents',         // §6 MarketEvent (detected deltas)
    'marketMemoryRecords',  // §45 Market Memory
    'signals'               // §6 CustomerSignal / DemandSignal / TrendSignal
  ]);
  const RC39_COLLECTIONS = Object.freeze([
    'experiments',          // §38 GrowthExperiment
    'experimentNodes',      // §39 GrowthExperimentNode
    'measurementContracts', // §41 MeasurementContract
    'learningRecords',      // §44 LearningRecord
    'effectivenessPriors'   // §44 EffectivenessPrior
  ]);
  const RC40_COLLECTIONS = Object.freeze([
    'workspaces',           // §6 Workspace (tenant boundary)
    'artifacts'             // §47 Artifact
  ]);

  const COLLECTIONS = Object.freeze([
    ...BASE.COLLECTIONS, ...RC37_COLLECTIONS, ...RC38_COLLECTIONS, ...RC39_COLLECTIONS, ...RC40_COLLECTIONS
  ]);

  const clone = v => (v == null ? v : JSON.parse(JSON.stringify(v)));

  /* createStore(initialState?) — same semantics as the RC36 store: deep-cloned
     on the way in and out, string ids, JSON-serializable values only. */
  function createStore(initialState = {}) {
    const state = {};
    for (const c of COLLECTIONS) {
      const given = initialState[c];
      if (Array.isArray(given)) {
        state[c] = {};
        for (const item of given) if (item && item.id != null) state[c][String(item.id)] = clone(item);
      } else if (given && typeof given === 'object') {
        state[c] = clone(given);
      } else {
        state[c] = {};
      }
    }

    const assertCollection = (type) => {
      if (!COLLECTIONS.includes(type)) throw new Error(`Unknown Growth OS collection: ${type}`);
    };

    return Object.freeze({
      kind: 'scout-growth-store',
      version: 'rc37-growth-store-v1',
      collections: COLLECTIONS,

      get(type, id) {
        assertCollection(type);
        return state[type] && Object.prototype.hasOwnProperty.call(state[type], String(id))
          ? clone(state[type][String(id)]) : null;
      },

      put(type, entity) {
        assertCollection(type);
        if (!entity || typeof entity !== 'object') throw new Error(`put(${type}): entity must be an object`);
        if (entity.id == null || entity.id === '') throw new Error(`put(${type}): entity.id is required`);
        state[type][String(entity.id)] = clone(entity);
        return clone(entity);
      },

      list(type, filter) {
        assertCollection(type);
        const out = Object.keys(state[type]).map(k => clone(state[type][k]));
        return typeof filter === 'function' ? out.filter(filter) : out;
      },

      count(type) {
        assertCollection(type);
        return Object.keys(state[type]).length;
      },

      snapshot() { return clone(state); },
      restore(snapshot) {
        if (!snapshot || typeof snapshot !== 'object') throw new Error('restore(): snapshot object required');
        for (const c of COLLECTIONS) {
          const given = snapshot[c];
          state[c] = (given && typeof given === 'object' && !Array.isArray(given)) ? clone(given) : {};
        }
        return this;
      }
    });
  }

  /* The adapter contract is inherited unchanged from RC36 — the same six
     operations, the same rules, one additional rule: evidence and ledger
     collections of the new subsystems inherit the append-only expectations. */
  const ADAPTER_CONTRACT = Object.freeze({
    required: BASE.ADAPTER_CONTRACT.required,
    rules: Object.freeze([
      ...BASE.ADAPTER_CONTRACT.rules,
      'marketMemoryRecords and learningRecords are append-only observations; adapters must reject updates that rewrite history.'
    ])
  });

  globalThis.ScoutGrowthStoreV3700 = Object.freeze({
    version: 'rc37-growth-store-v1',
    COLLECTIONS,
    RC37_COLLECTIONS, RC38_COLLECTIONS, RC39_COLLECTIONS, RC40_COLLECTIONS,
    ADAPTER_CONTRACT,
    createStore
  });
})();
