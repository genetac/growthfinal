const fs = require('fs');
const path = require('path');
function assert(value, message) { if (!value) throw new Error(message); }
const root = path.join(__dirname, '..');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const panel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
assert(background.includes("const FINAL_REVIEW_PAUSED_STATUS_V9560 = 'paused'"), 'Paused final review state missing');
assert(background.includes('pauseInterruptedFinalReviewsV9560'), 'Interrupted final review pause handler missing');
assert(background.includes('Only the operator\'s Continue or'), 'Manual-only recovery boundary missing');
assert(background.includes("['error', 'cancelled', FINAL_REVIEW_PAUSED_STATUS_V9560]"), 'Paused jobs are not resumable');
assert(background.includes("status: FINAL_REVIEW_PAUSED_STATUS_V9560"), 'Paused lead lifecycle state missing');
assert(panel.includes("paused:'Paused — continue manually'"), 'Paused UI state label missing');
assert(panel.includes("'paused'"), 'Paused workflow UI support missing');
console.log('Manual Final AI Review recovery static tests passed');
