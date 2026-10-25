const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'sidepanel.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'sidepanel.css'), 'utf8');
const panel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const background = fs.readFileSync(path.join(root, 'background.js'), 'utf8');

assert.match(
  html,
  /<option value="no-website" selected>[^<]*No website first<\/option>/,
  'Scout must default the visible scan log to no-website-first ordering.',
);
assert(
  panel.includes("const mode = String(sortSelect?.value || 'no-website')") &&
    panel.includes("mode === 'no-website' && aHasWebsite !== bHasWebsite"),
  'Scout must implement a stable no-website-first comparator rather than relying on an incomplete score.',
);
assert(
  background.includes('function directNoWebsiteFirstV9650(items = [])'),
  'The review runner must independently preserve no-website-first batch order.',
);
assert.match(
  html,
  /<details id="guidedGrowthRunV9650" class="guided-scan-v9610"[^>]*>/,
  'Growth Run must use a native disclosure surface.',
);
assert.doesNotMatch(
  html,
  /<details id="guidedGrowthRunV9650"[^>]*\sopen(?:\s|=|>)/,
  'Growth Run must start minimized.',
);
assert(
  css.includes('.guided-scan-summary-v9650') &&
    css.includes('.guided-scan-v9610[open] .guided-scan-toggle-v9650'),
  'The minimized Growth Run disclosure must have an accessible visible control state.',
);
assert(
  html.includes('Each scan stays evidence-first.') &&
    html.includes('run AI review and planning only when you choose') &&
    panel.includes("terminalIssue ? 'Retry review' : 'Continue'"),
  'The Reviews surface must explain manual-only AI and expose Continue per business.',
);
assert(
  background.includes("String(control?.source || '') === 'review-all'") &&
    background.includes('One Final AI Review completed. Press Continue for the next business'),
  'Only an explicit Review all action may schedule serial background continuation.',
);
assert(
  !background.includes("directReleaseWaitingV9597('AI settings changed')") &&
    !background.includes("directReleaseWaitingV9597('extension startup')") &&
    !background.includes("activateAwaitingAiReviewsV9596('verified AI route update')") &&
    !background.includes("activateAwaitingAiReviewsV9596('extension startup')"),
  'Saving AI settings or restarting Scout must not start a waiting AI review.',
);
assert(
  background.includes('async function directRunSpecificV9650(job') &&
    background.includes("released by Continue for this business only") &&
    background.includes("const ordered = requested ? [requested] : recovered"),
  'Continue must run the exact selected business and must not substitute another queued lead.',
);
for (const command of [
  'growth-os-get-review-state-v9650',
  'growth-os-review-all-v9650',
  'growth-os-continue-review-v9650',
  'growth-os-stop-reviews-v9650',
]) {
  assert(background.includes(command), `Growth OS bridge is missing ${command}.`);
}

console.log('manual-review-and-no-website-order-v9650: passed');
