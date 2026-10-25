const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { atLeast } = require('./helpers/version');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const panel = fs.readFileSync(path.join(root, 'sidepanel.js'), 'utf8');

assert.ok(atLeast(manifest.version, '9.21.0.0'), 'single-owner Company Workflow repair requires v9.21.0.0 or later');
assert(panel.includes('v9.5.9.3 — Company Workflow single-owner interaction controller'));
assert(panel.includes('WORKFLOW_CONTROL_IDS_V9593'));
for (const id of [
  'companyWorkflowBackToListV9550',
  'companyWorkflowEvidenceV9550',
  'companyWorkflowVerifyPlacesV9561',
  'companyWorkflowReviewAllV9552',
  'companyWorkflowContinueV9553'
]) assert(panel.includes(id), `single-owner controller must own ${id}`);
assert(panel.includes("replacement.dataset.workflowOwnerV9593 = 'true'"), 'physical buttons must be replaced to strip historical listeners');
assert(panel.includes('previous.replaceWith(replacement)'), 'single-owner controller must replace stale nodes');
assert(panel.includes("shelf.addEventListener('click', async (event)"), 'one delegated workflow click handler is required');
assert(panel.includes("type:'queue-all-final-ai-reviews-v9592'"), 'Review all must use the visible-preflight queue route');
assert(panel.includes("type:'continue-selected-final-ai-review-v9554'"), 'Continue must use the selected-review route');
assert(panel.includes("type:'google-places-verify-lead-v9559'"), 'Places verification must use the exact-match route');
assert(panel.includes("chrome.runtime.getURL(`dossier.html?leadId=${encodeURIComponent(leadId)}`)"), 'Open Dossier must target the live state-backed Dossier surface');
assert(panel.includes('chrome.tabs.create({ url, active: true }'), 'Open Dossier must use a Chrome tab instead of a transient blob popup');
assert(panel.includes('setWorkflowNoticeV9593'), 'each action must leave a visible outcome');
assert(panel.includes('The extension worker did not answer within 20 seconds.'), 'a non-responsive worker must produce a named visible timeout');
console.log('company-workflow-single-owner-v9593: passed');
