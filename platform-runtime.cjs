/* Node-side loader for the unified RC35-RC40 platform kernel inside the full
   RC34 product root. The browser extension loads the same files through
   scout-platform-loader.js. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const runtimeFiles = require('./platform-runtime-files.json');
let loaded = false;
function loadModules({ includeRc34Audit = false, includeBridge = false } = {}) {
  if (loaded && globalThis.ScoutGrowthOsV4000) return;
  if (includeRc34Audit) {
    for (const file of ['scout-check-registry.js','scout-site-observation.js','scout-audit-engine.js']) {
      vm.runInThisContext(fs.readFileSync(path.join(__dirname, file), 'utf8'), { filename: file });
    }
  }
  for (const file of runtimeFiles) {
    vm.runInThisContext(fs.readFileSync(path.join(__dirname, file), 'utf8'), { filename: file });
  }
  if (includeBridge) vm.runInThisContext(fs.readFileSync(path.join(__dirname, 'scout-legacy-rc34-bridge.js'), 'utf8'), { filename: 'scout-legacy-rc34-bridge.js' });
  loaded = true;
}
function APIs() {
  loadModules();
  return Object.freeze({
    segments: globalThis.ScoutSegmentCompilerV3500,
    oil: globalThis.ScoutOilCoreV3600,
    sourceReach: globalThis.ScoutSourceReachV3700,
    research: globalThis.ScoutResearchV3700,
    researchFacade: globalThis.ScoutResearchFacadeV4130,
    evidence: globalThis.ScoutEvidenceGraphV3800,
    marketMemory: globalThis.ScoutMarketMemoryV3800,
    experiments: globalThis.ScoutExperimentV3900,
    learning: globalThis.ScoutLearningV3900,
    salesConvergence: globalThis.ScoutSalesConvergenceV4140,
    contentIntelligenceAgent: globalThis.ScoutContentIntelligenceV4120,
    growthOs: globalThis.ScoutGrowthOsV4000
  });
}
module.exports = Object.freeze({ runtimeFiles, loadModules, APIs, createRuntime: (opts={}) => { loadModules(); return globalThis.ScoutGrowthOsV4000.createRuntime(opts); } });
