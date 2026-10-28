// Controlled state-machine tests; these are not browser or live-source evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyMapsSnapshot, ensureMapsReady } from '../scripts/lib/maps-readiness.mjs';
const originalUrl = 'https://www.google.com/maps/search/?api=1&query=Synthetic+Business';
const consent = { url: 'https://consent.google.com/m?continue=https://untrusted.synthetic/', text: 'Consent choice', main: true };
const ready = { url: originalUrl, main: true, search: true, scene: true };
function controlledPage({ network = false } = {}) {
  let chosen = false;
  const visits = [];
  const page = {
    visits, isClosed: () => false,
    url: () => chosen ? originalUrl : consent.url,
    goto: async url => { visits.push(url); if (network) throw Error('net::ERR_NETWORK_ACCESS_DENIED'); },
    evaluate: async () => network ? { url: 'chrome-error://chromewebdata/', text: 'Your Internet access is blocked' } : chosen ? ready : consent,
    waitForTimeout: async () => {},
    operatorChooses: () => { chosen = true; },
  };
  return page;
}
test('consent redirect is explicit even when navigation aborted after redirect', () => {
  assert.equal(classifyMapsSnapshot({ ...consent, navigationError: 'net::ERR_ABORTED' }), 'CONSENT_REQUIRED');
});
test('network denial and verification are distinct from consent', () => {
  assert.equal(classifyMapsSnapshot({ url: 'chrome-error://chromewebdata/' }), 'NETWORK_FAILED');
  assert.equal(classifyMapsSnapshot({ url: 'https://www.google.com/sorry/index', text: 'unusual traffic' }), 'VERIFICATION_REQUIRED');
});
test('HTTP 200, a Maps URL, or a generic main element cannot certify Maps', () => {
  assert.equal(classifyMapsSnapshot({ url: originalUrl, httpStatus: 200, main: true }), 'MAPS_NOT_READY');
  assert.equal(classifyMapsSnapshot(ready), 'MAPS_READY');
  assert.equal(classifyMapsSnapshot({ ...ready, url: 'https://www.google.com/maps', main: false }), 'MAPS_READY');
  assert.equal(classifyMapsSnapshot({ ...ready, consentForm: true }), 'CONSENT_REQUIRED');
});
test('without a human callback consent returns immediately and never resumes', async () => {
  const page = controlledPage();
  const result = await ensureMapsReady(page, { originalUrl });
  assert.equal(result.state, 'CONSENT_REQUIRED'); assert.deepEqual(page.visits, [originalUrl]);
});
test('after operator choice resume uses exactly the original URL and verifies controls', async () => {
  const page = controlledPage(); const states = []; let choices = 0;
  const result = await ensureMapsReady(page, { originalUrl, onState: state => states.push(state.state), chooseConsent: async () => { choices++; page.operatorChooses(); return true; } });
  assert.equal(result.state, 'MAPS_READY'); assert.equal(choices, 1);
  assert.deepEqual(states, ['CONSENT_REQUIRED', 'MAPS_READY']);
  assert.deepEqual(page.visits, [originalUrl, originalUrl]);
});
test('operator cancellation leaves consent pending and never starts another navigation', async () => {
  const page = controlledPage();
  const result = await ensureMapsReady(page, { originalUrl, chooseConsent: async () => false });
  assert.equal(result.state, 'CONSENT_REQUIRED'); assert.deepEqual(page.visits, [originalUrl]);
});
test('network failure never calls the human-consent callback', async () => {
  const page = controlledPage({ network: true });
  const result = await ensureMapsReady(page, { originalUrl, chooseConsent: () => { throw Error('Unexpected consent callback'); } });
  assert.equal(result.state, 'NETWORK_FAILED'); assert.deepEqual(page.visits, [originalUrl]);
});
