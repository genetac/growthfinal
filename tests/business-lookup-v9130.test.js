const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const background = readFileSync(path.join(root, 'background.js'), 'utf8');
const panel = readFileSync(path.join(root, 'sidepanel.js'), 'utf8');
const html = readFileSync(path.join(root, 'sidepanel.html'), 'utf8');

assert.match(background, /BUSINESS_LOOKUP_LIMIT_V9130 = 12/);
assert.match(background, /directMapsPlaceUrlV9130/);
assert.match(background, /collectBusinessLookupCandidatesV9130/);
assert.match(background, /startExactBusinessScanV9130/);
assert.match(background, /collectActiveBusinessLookupCandidateV9150/);
assert.match(background, /researchSelectedBusinessV9160/);
assert.match(background, /businessLookupResearchQueriesV9160/);
assert.match(background, /scoreBusinessIdentitySourceV9160/);
assert.match(background, /const suppliedMapsInput = Boolean\(targetUrl\)/);
assert.match(background, /operatorSelectedExactMapsInput/);
assert.match(background, /businessLookupSearchUrlV9150/);
assert.match(background, /if \(!operatorSelectedExactMapsInput\)/);
assert.doesNotMatch(background, /const automaticResearchCandidate/);
assert.match(background, /Discovery stops at identity confirmation/);
assert.match(background, /businessLookupGoogleResults: Array\.isArray/);
assert.match(background, /Search completed with no matching observed Maps results/);
assert.match(panel, /renderBusinessLookupCandidatesV9130/);
assert.match(panel, /Select candidate/);
assert.match(panel, /Save business/);
assert.match(panel, /Google Maps facts/);
assert.match(panel, /Rekvizitai owner & legal data/);
assert.match(html, /Company name <small>works alone<\/small>/);
assert.match(html, /Public business or Maps URL <small>works alone when the page exposes its name<\/small>/);
assert.match(html, /Country <small>optional name filter<\/small>/);
assert.doesNotMatch(background, /autoSelectBusiness|fakeCandidate|sampleCandidate/);

console.log('Business lookup identity-gateway and exact-selection checks passed.');
