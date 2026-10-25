/* Growth OS unified platform loader.
   Loaded by the canonical Scout service worker after the RC34 browser/crawler
   modules.  This keeps the full RC34 product shell while adding the RC35-RC40
   evidence/OIL/research/learning kernel in one project root. */
(() => {
  'use strict';
  if (typeof importScripts !== 'function') throw new Error('scout-platform-loader.js requires importScripts()');
  importScripts(
    'scout-segment-packs.js',
    'scout-segment-compiler.js',
    'scout-oil-store.js',
    'scout-oil-ledger.js',
    'scout-oil-core.js',
    'scout-oil-crm.js',
    'scout-oil-analytics.js',
    'scout-oil-scheduler.js',
    'scout-oil-model-router.js',
    'scout-oil-outreach.js',
    'scout-oil-verifier.js',
    'scout-oil-agent-tools.js',
    'scout-growth-store.js',
    'scout-growth-ledger.js',
    'scout-source-reach.js',
    'scout-research-orchestrator.js',
    'scout-research-facade.js',
    'scout-evidence-graph.js',
    'scout-market-memory.js',
    'scout-experiment-engine.js',
    'scout-learning.js',
    'scout-fixture-world.js',
    'scout-lead-service-demand.js',
    'scout-sales-convergence.js',
    'scout-content-intelligence.js',
    'scout-growth-os.js',
    'scout-legacy-rc34-bridge.js'
  );
})();
