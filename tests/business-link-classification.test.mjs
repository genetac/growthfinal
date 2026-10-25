import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { classifyBusinessLink, classifiedBusinessLinks, researchWebsite } from '../lib/business-link-classification.ts';
import { configureTestDb } from './helpers/stub-db.mjs';
import { createD1Shim } from './helpers/d1-shim.mjs';

test('business platform destinations have distinct roles and never become official-site audit targets', () => {
  for (const [url, kind] of [
    ['https://wolt.com/lt/ltu/kedainiai/restaurant/synthetic', 'ordering-platform'],
    ['https://food.bolt.eu/lt-LT/restaurant/synthetic', 'ordering-platform'],
    ['https://rekvizitai.vz.lt/imone/synthetic/', 'directory-listing'],
    ['https://www.facebook.com/synthetic', 'social-profile'],
    ['https://www.booking.com/hotel/synthetic.html', 'reservation-platform'],
    ['https://www.google.com/maps/place/synthetic', 'maps-listing'],
  ]) {
    assert.equal(classifyBusinessLink(url).kind, kind);
    assert.equal(researchWebsite(url), '');
  }
});
test('unclassified sites remain unverified candidates; domain lookalikes do not inherit platform roles', () => {
  assert.equal(classifyBusinessLink('https://wolt.com.attacker.example/').kind, 'website-candidate');
  assert.equal(classifyBusinessLink('https://synthetic.example/').verification, 'observed-unverified');
  assert.equal(researchWebsite('https://synthetic.example/'), 'https://synthetic.example/');
  for (const invalid of ['javascript:alert(1)', 'data:text/html,hello', 'https://user:secret@synthetic.example', 'not a url']) assert.equal(classifyBusinessLink(invalid), null);
  const links = classifiedBusinessLinks({ website: 'https://wolt.com/synthetic', mapsWebsite: 'https://wolt.com/synthetic', suggestedWebsite: 'https://synthetic.example/' });
  assert.equal(links.length, 2);
  assert.equal(links[1].verification, 'suggested-unverified');
});
test('Wolt evidence survives capture and confirmation without auditing Wolt or invoking paid sources', async () => {
  const shim = createD1Shim({ enforceD1Limits: true });
  for (const name of readdirSync(new URL('../drizzle/', import.meta.url)).filter(f => f.endsWith('.sql')).sort()) shim.exec(readFileSync(new URL('../drizzle/' + name, import.meta.url), 'utf8'));
  configureTestDb(shim);
  const workflow = await import('../lib/research-requests.ts');
  const owner = 'link-classification@growth-os.local', id = 'request_ordering_platform';
  await workflow.createResearchRequest(owner, owner, { id, business: 'Synthetic Restaurant' });
  const captured = await workflow.captureResearchCandidates(owner, owner, id, [{ name: 'Synthetic Restaurant', category: 'Restaurant', city: 'Synthetic City', mapsUrl: 'https://www.google.com/maps/place/synthetic-ordering', website: 'https://wolt.com/synthetic' }]);
  const candidate = captured.candidates[0];
  assert.equal(candidate.observation.website, 'https://wolt.com/synthetic');
  assert.equal(candidate.observation.websiteLinks[0].kind, 'ordering-platform');
  assert.equal(shim.sqlite.prepare('SELECT website FROM businesses WHERE id=?').get(candidate.id).website, '');
  // Simulate a legacy record to verify the scan boundary also rejects platform URLs.
  shim.sqlite.prepare('UPDATE businesses SET website=? WHERE id=?').run('https://wolt.com/synthetic', candidate.id);
  await workflow.selectResearchCandidate(owner, owner, id, candidate.id);
  await workflow.confirmResearchIdentity(owner, owner, id, candidate.id, 1);
  const original = globalThis.fetch; const calls = [];
  globalThis.fetch = async value => { calls.push(String(value)); throw Error('No provider request expected'); };
  try {
    const result = await workflow.processResearchJob(owner, id);
    assert.equal(result.identity_state, 'confirmed');
    assert.equal(result.jobs.length, 1);
    assert.equal(result.jobs[0].status, 'completed');
    assert.equal(result.candidates[0].observation.websiteLinks[0].kind, 'ordering-platform');
    assert.equal(calls.length, 0);
  } finally { globalThis.fetch = original; shim.sqlite.close(); }
});
