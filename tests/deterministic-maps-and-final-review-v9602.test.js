const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const panel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const controls = fs.readFileSync(path.join(root, 'workflow-control-final-v9598.js'), 'utf8');

assert(background.includes("const MAPS_READ_FAILURE_MARKER_V9602 = '__mapsReadFailureV9602';"), 'Maps failure marker must be explicit.');
assert(background.includes('async function collectMapsEntriesWithRetryV9602'), 'Initial Maps result collection must retry deterministically.');
assert(background.includes("return { '__mapsReadFailureV9602': true };"), 'Injected Maps readers must return a serializable failure marker, not page text.');
assert(background.includes("throw new Error('Google Maps results are temporarily unavailable."), 'Initial scan failures must use a stable scanner message.');
assert(background.includes("lastFailure = new Error('The active Google Maps business profile could not be read. Reload it and retry.');"), 'Place reads must reject Maps error documents before normalization.');
assert(background.includes('if (lastFailure && !strongest?.name) throw lastFailure;'), 'A failed active-profile read must fail instead of manufacturing Maps facts.');
assert(background.includes('globalThis.__mapsSeoFinalizeFinalReviewVerificationV9602'), 'Completed verification scans must release the explicitly requested Review all queue.');
assert(background.includes('async function queueFinalReviewVerificationReadsV9602'), 'Review all must queue deterministic verification for incomplete evidence.');
assert(background.includes("status:'verification-queued'"), 'Incomplete Final AI Reviews must carry an explicit verification state.');

const continueStart = background.indexOf('async function startSelectedDirectFinalReviewV9601');
const continueEnd = background.indexOf('\n  chrome.storage.onChanged.addListener', continueStart);
const continueBody = background.slice(continueStart, continueEnd);
assert(continueBody.includes('const requestedJob = requested ? directJobForV9597(jobs, requested) : null;'), 'Continue must inspect the exact selected business in the existing serial queue.');
assert(continueBody.indexOf('const requestedJob = requested ? directJobForV9597(jobs, requested) : null;') < continueBody.indexOf('const result = await directUpsertPlansV9597'), 'Continue must release the selected existing review before creating a replacement job.');
assert(continueBody.includes('directRunSpecificV9650(existingNext'), 'Continue must run the selected ready job instead of the oldest unrelated job.');
assert(continueBody.includes('Continue released exactly one selected Final AI Review'), 'Continue must report the selected waiting job it released.');
assert(continueBody.includes('Continue released exactly one next Final AI Review'), 'Continue must report the exact selected new review it released.');

assert(panel.includes("'verification-queued':'Verification queued by operator'"), 'Side panel must not render a verification request as an unrequested manual review.');
assert(controls.includes('queueing deterministic verification reads for incomplete listings'), 'Workflow feedback must explain the Review all verification handoff.');

console.log('deterministic-maps-and-final-review-v9602: passed');
