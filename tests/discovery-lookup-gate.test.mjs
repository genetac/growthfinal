import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { randomUUID } from 'node:crypto';

const source = readFileSync(new URL('../background.js', import.meta.url), 'utf8');
const start = source.indexOf('async function runBusinessLookupV9130(');
const end = source.indexOf('\nfunction canonicalBusinessLookupOverlayV2100', start);
assert.ok(start >= 0 && end > start);
const actualLookup = source.slice(start, end);

function fixtureLookup(candidates, { readFailure = false, emptyObserved = true } = {}) {
  const saved = []; let researchCalls = 0;
  const context = {
    URLSearchParams, Date, console,
    BUSINESS_LOOKUP_STATE_KEY_V9130: 'fixture-lookup',
    chrome: { storage: { local: { set: async state => saved.push(state) } } },
    businessLookupCleanCompanyNameV9162: value => String(value).trim(),
    businessLookupTextV9130: value => String(value).trim(),
    validBusinessLookupMapsInputV9130: value => String(value).startsWith('https://www.google.com/maps/') ? value : '',
    validBusinessLookupSourceInputV9163: () => '',
    businessLookupSearchUrlV9150: value => value.includes('/search/'),
    openNormalBrowserTabV9680: async url => ({ id: 42, url }),
    waitForGrowthOsMapsTabV9640: async () => ({ id: 42, url: 'https://www.google.com/maps/search/?query=synthetic' }),
    rememberMapsTabV74: async () => {},
    collectActiveBusinessLookupCandidateV9150: async () => null,
    directMapsPlaceUrlV9130: () => false,
    collectBusinessLookupCandidatesV9130: async () => { if (readFailure) throw new Error('Fixture source blocked'); return candidates; },
    observedEmptyMapsResultV1: async () => emptyObserved,
    businessLookupCountryIsLithuaniaV9160: () => false,
    businessLookupCompanyResearchV9160: state => state,
    persistBusinessLookupProgressV9150: async (base, observed, status) => { const state = { ...base, candidates: observed, status }; saved.push(state); return state; },
    researchSelectedBusinessV9160: async () => { researchCalls++; throw new Error('Discovery must not call research'); },
  };
  vm.runInNewContext(actualLookup + '\nglobalThis.runLookup = runBusinessLookupV9130;', context);
  return { run: context.runLookup, saved, researchCalls: () => researchCalls };
}
const candidate = { name: 'Synthetic Exact Business', address: 'Fixture Street 1', mapsUrl: 'https://www.google.com/maps/place/synthetic' };

test('a single exact-name result remains unconfirmed without registry/provider research', async () => {
  const fixture = fixtureLookup([candidate]);
  const result = await fixture.run({ companyName: candidate.name, city: 'Fixture City', country: 'Fixture Country' });
  assert.equal(result.mode, 'candidates'); assert.equal(result.scanStarted, false);
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].identityLocked, false);
  assert.equal(result.candidates[0].operatorApproved, false);
  assert.equal(result.candidates[0].researchStatus, 'not-run');
  assert.equal(fixture.researchCalls(), 0);
  assert.equal(fixture.saved.at(-1).status, 'maps-candidates');
});

test('a supplied Maps URL and ambiguous same-name branches still require selection', async () => {
  for (const observed of [[candidate], [candidate, { ...candidate, address: 'Fixture Street 2', mapsUrl: candidate.mapsUrl + '-other' }]]) {
    const fixture = fixtureLookup(observed);
    const result = await fixture.run({ companyName: candidate.name, mapsUrl: candidate.mapsUrl });
    assert.equal(result.scanStarted, false);
    assert.equal(result.candidates.length, observed.length);
    assert.ok(result.candidates.every(item => !item.operatorApproved && !item.identityLocked));
    assert.equal(fixture.researchCalls(), 0);
  }
});

test('a successful empty read is no-results; a blocked source remains a failure', async () => {
  const empty = await fixtureLookup([]).run({ companyName: 'Synthetic missing business' });
  assert.equal(empty.status, 'no-results'); assert.equal(empty.candidates.length, 0);
  const blocked = fixtureLookup([], { readFailure: true });
  await assert.rejects(blocked.run({ companyName: 'Synthetic blocked business' }), /source blocked/);
  assert.equal(blocked.researchCalls(), 0);
  await assert.rejects(fixtureLookup([], { emptyObserved: false }).run({ companyName: 'Synthetic still loading' }), /without an observed completed empty result/);
});

test('market acquisition uses the observed-card collector and never the full research queue', async () => {
  const begin = source.indexOf("const MAPS_CANDIDATE_DISCOVERY_KEY_V1 =");
  const finish = source.indexOf('\nasync function runBusinessLookupV9130', begin);
  const stored = {}; let researchCalls = 0; let blocked = false; let pauseRead = false;
  const context = {
    crypto: { randomUUID }, Date, encodeURIComponent,
    businessLookupTextV9130: value => String(value).trim(),
    chrome: { storage: { local: { get: async () => stored, set: async values => Object.assign(stored, values) } } },
    openNormalBrowserTabV9680: async () => ({ id: 73 }),
    waitForGrowthOsMapsTabV9640: async () => {},
    collectBusinessLookupCandidatesV9130: async () => {
      if (blocked) throw new Error('Fixture permission denied');
      if (pauseRead) stored.mapsCandidateDiscoveryV1.status = 'paused';
      return [candidate];
    },
    startNewScan: async () => { researchCalls++; },
    runQueue: async () => { researchCalls++; },
  };
  vm.runInNewContext(source.slice(begin, finish) + '\nglobalThis.discover = runMapsCandidateDiscoveryV1;', context);
  const result = await context.discover({ businessType: 'Synthetic restaurants', location: 'Fixture City' });
  assert.equal(result.status, 'complete'); assert.equal(result.results.length, 1);
  assert.equal(result.results[0].operatorApproved, false);
  assert.ok(result.results[0].observedAt);
  assert.equal(researchCalls, 0);
  pauseRead = true;
  assert.equal((await context.discover({ businessType: 'Synthetic', location: 'Fixture City' })).status, 'paused');
  pauseRead = false; // Resume/restart acquires a new run; the cancelled run cannot publish completion.
  assert.equal((await context.discover({ businessType: 'Synthetic', location: 'Fixture City' })).status, 'complete');
  blocked = true;
  const denied = await context.discover({ businessType: 'Synthetic', location: 'Fixture City' });
  assert.equal(denied.status, 'error'); assert.match(denied.error, /permission denied/);
  assert.equal(researchCalls, 0);
});
