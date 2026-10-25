/*
 * tests/background-b0-mitigations.test.cjs — B0 fix §C.2.2 (comment),
 * §C.2.17 (scanErrors inversion), §C.3.6 (PAGESPEED_API_KEY removal).
 *
 * Static-source test on background.js. Run: node tests/background-b0-mitigations.test.cjs
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'background.js'), 'utf8');

let passed = 0;
function ok(name, cond) {
  if (!cond) throw new Error(`FAIL: ${name}`);
  passed++;
}

// --- §C.2.2: monkey-patch order warning comment ---
ok('C.2.2 comment header present', /B0 §C\.2\.2 — Monkey-patch order warning/.test(src));
ok('comment mentions enqueueAiJob', /enqueueAiJob/.test(src));
ok('comment mentions executeAiJob', /executeAiJob/.test(src));
ok('comment mentions DO NOT REORDER', /DO NOT REORDER/.test(src));
// Updated by ARCH-001 (ledger F-16, family 1 of 5): the enqueueAiJob collapse
// has landed, so the old "deferred to a future Phase" wording is replaced by
// the family-progress contract below. The warning itself must stay truthful.
ok('comment records enqueueAiJob chain collapse (F-16 family 1)', /ARCH-001 \(ledger F-16, family 1 of 5\): the `enqueueAiJob` chain is\s*\/\/\s*collapsed/.test(src));
// Updated by ARCH-001 (ledger F-16, family 2 of 5): the saveState collapse has
// landed; the warning list must stay truthful (saveState is no longer
// re-assigned anywhere) and the family-progress contract records it.
ok('comment records saveState chain collapse (F-16 family 2)', /ARCH-001 \(ledger F-16, family 2 of 5\): the `saveState` chain is\s*(\/\/\s*)?collapsed/.test(src));
ok('saveState no longer monkey-patched (zero top-level reassignments)', !/^saveState\s*=/m.test(src));
ok('saveState registered layers present', /registerSaveStateLayerV0\(\(next\)\s*=>\s*async function saveStateV66/.test(src));
// Updated by ARCH-001 (ledger F-16, family 3 of 5): the executeAiJob collapse
// has landed; the warning list must stay truthful (executeAiJob is no longer
// re-assigned anywhere) and the family-progress contract records it.
ok('comment records executeAiJob chain collapse (F-16 family 3)', /ARCH-001 \(ledger F-16, family 3 of 5\): the `executeAiJob` chain is\s*(\/\/\s*)?collapsed/.test(src));
ok('executeAiJob no longer monkey-patched (zero top-level reassignments)', !/^executeAiJob\s*=/m.test(src));
ok('executeAiJob registered layers present (six, newest V9591)', /registerExecuteAiJobLayerV0\(\(next\)\s*=>\s*async function executeAiJobV9591/.test(src) && (src.match(/registerExecuteAiJobLayerV0\(/g) || []).length === 7);
// Updated by ARCH-001 (ledger F-16, family 4 of 5): the dispatchAiQueue
// collapse has landed; the warning list must stay truthful and the
// family-progress contract records it.
ok('comment records dispatchAiQueue chain collapse (F-16 family 4)', /ARCH-001 \(ledger F-16, family 4 of 5\): the `dispatchAiQueue` chain is\s*(\/\/\s*)?collapsed/.test(src));
ok('dispatchAiQueue no longer monkey-patched (zero top-level reassignments)', !/^dispatchAiQueue\s*=/m.test(src));
ok('dispatchAiQueue registered layers present (four, newest V9563)', /registerDispatchAiQueueLayerV0\(\(next\)\s*=>\s*async function dispatchAiQueueV9563/.test(src) && (src.match(/registerDispatchAiQueueLayerV0\(/g) || []).length === 5);
// Updated by ARCH-001 (ledger F-16, family 5 of 5): all five families are
// collapsed, so the family-1-era deferral sentence is replaced by the
// all-collapsed contract (nothing remains to defer).
ok('comment records all five families collapsed (nothing left to defer)', /All five F-16 families are collapsed; no top-level function reassignments/.test(src));
// Updated by ARCH-001 (ledger F-16, family 5 of 5): the initialize collapse
// has landed; the warning list must stay truthful and the family-progress
// contract records it.
ok('comment records initialize chain collapse (F-16 family 5)', /ARCH-001 \(ledger F-16, family 5 of 5\): the `initialize` chain is\s*(\/\/\s*)?collapsed/.test(src));
ok('initialize no longer monkey-patched (zero top-level reassignments)', !/^initialize\s*=/m.test(src));
ok('initialize registered layers present (three, newest V9574)', /registerInitializeLayerV0\(\(next\)\s*=>\s*async function initializeV9574/.test(src) && (src.match(/registerInitializeLayerV0\(/g) || []).length === 4);

// --- §C.2.17: scanErrors allowlist inverted to NON_SCAN_MESSAGE_TYPES blocklist ---
ok('NON_SCAN_MESSAGE_TYPES blocklist defined', /const\s+NON_SCAN_MESSAGE_TYPES\s*=\s*new\s+Set\(\[/.test(src));
ok('blocklist includes queue-ai-job', /'queue-ai-job'/.test(src));
ok('blocklist includes save-ai-settings', /'save-ai-settings'/.test(src));
ok('blocklist includes provider-connections-verify-storage-envelope', /'provider-connections-verify-storage-envelope'/.test(src));
ok('uses NON_SCAN_MESSAGE_TYPES.has in error handler', /!NON_SCAN_MESSAGE_TYPES\.has\(message\.type\)/.test(src));
// Old allowlist pattern must be gone.
ok('scanErrors allowlist removed', !/const\s+scanErrors\s*=\s*\['start-or-resume'\]/.test(src));
ok('scanErrors.includes removed', !/scanErrors\.includes\(message\.type\)/.test(src));

// --- §C.3.6: PAGESPEED_API_KEY dead constant removed ---
ok('PAGESPEED_API_KEY constant removed', !/^const\s+PAGESPEED_API_KEY\s*=/m.test(src));
ok('C.3.6 removal comment present', /§C\.3\.6.*removed.*PAGESPEED_API_KEY/.test(src));

// --- §C.2.3: initialize() pauses orphaned running jobs ---
ok('pauseOrphanedRunningAiJobs function defined', /async\s+function\s+pauseOrphanedRunningAiJobs/.test(src));
ok('initialize() calls pauseOrphanedRunningAiJobs', /await\s+pauseOrphanedRunningAiJobs\(\)/.test(src));
ok('pauses jobs with status running', /status:\s*'paused'/.test(src));
ok('records paused-on-sw-restart outcome', /'paused-on-sw-restart'/.test(src));
ok('C.2.3 comment present', /B0 §C\.2\.3/.test(src));

// --- §C.3.4: Places live-rating cache persisted to chrome.storage.session ---
ok('GOOGLE_PLACES_LIVE_RATING_CACHE_SESSION_KEY_V9559 defined', /GOOGLE_PLACES_LIVE_RATING_CACHE_SESSION_KEY_V9559/.test(src));
ok('flushPlacesLiveRatingCacheV9559 function defined', /async\s+function\s+flushPlacesLiveRatingCacheV9559/.test(src));
ok('restorePlacesLiveRatingCacheV9559 function defined', /async\s+function\s+restorePlacesLiveRatingCacheV9559/.test(src));
ok('initialize() calls restorePlacesLiveRatingCacheV9559', /await\s+restorePlacesLiveRatingCacheV9559\(\)/.test(src));
ok('alarm handler calls flushPlacesLiveRatingCacheV9559', /flushPlacesLiveRatingCacheV9559\(\)\.catch/.test(src));
ok('Map set wrapped to mark dirty', /GOOGLE_PLACES_LIVE_RATING_CACHE_DIRTY_V9559\.dirty\s*=\s*true/.test(src));
ok('C.3.4 comment present', /B0 §C\.3\.4/.test(src));

console.log(`tests/background-b0-mitigations.test.cjs — ${passed} assertions passed.`);
