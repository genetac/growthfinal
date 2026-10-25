import './helpers/alias-loader.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import { configureTestDb, getTestDb } from './helpers/stub-db.mjs';
import { createD1Shim } from './helpers/d1-shim.mjs';

const { persistDiscoveryCandidates } = await import('../lib/discovery-persistence.ts');
const { normalizeDiscoveryObservation, discoveryObservationKey, sameBusinessLocation } = await import('../lib/discovery-identity.ts');
const { deliverDiscoverySnapshot, discoveryResultState } = await import('../lib/discovery-capture.ts');
let failNextCandidateInsert = false;
const shim = createD1Shim({ enforceD1Limits: true, failOn: ({ sql }) => {
  if (failNextCandidateInsert && /^insert into "businesses"/i.test(sql)) { failNextCandidateInsert = false; return true; }
  return false;
} });
for (const file of readdirSync(new URL('../drizzle/', import.meta.url)).filter(file => file.endsWith('.sql')).sort()) {
  shim.exec(readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8'));
}
configureTestDb(shim);
const db = getTestDb();
const market = { city: 'Fixture City', country: 'Fixture Country', category: 'Restaurant' };
const observedAt = '2026-10-18T10:00:00.000Z';
const candidate = (id, address = 'Fixture Street 1') => ({ name: 'Synthetic Restaurant', placeId: id, mapsUrl: 'https://www.google.com/maps/place/' + id, address, website: 'https://synthetic.example', observedAt });
const persist = (workspace, rows) => persistDiscoveryCandidates(db, workspace, market, rows);

test('same brand/city/domain at different addresses stays separate; similar names do not merge', async () => {
  const result = await persist('ws_branches', [candidate('branch-a'), candidate('branch-b', 'Fixture Street 2'), { ...candidate('branch-c'), name: 'Synthetic Restaurants' }]);
  assert.equal(result.queued, 3);
  assert.equal(new Set(result.acknowledgements.map(ack => ack.businessId)).size, 3);
  assert.equal(sameBusinessLocation(candidate('id-a'), candidate('id-b')), false);
  assert.equal(sameBusinessLocation({ name: 'Brand', city: 'A', website: 'https://same.example' }, { name: 'Brand', city: 'B', website: 'https://same.example' }), false);
  assert.equal(sameBusinessLocation({ name: 'Brand', city: 'A' }, { name: 'Brand', city: 'A' }), false, 'name/city without a location anchor remains ambiguous');
});

test('duplicate rows in one batch and repeated batches converge with per-item persistence receipts', async () => {
  const row = candidate('duplicate');
  const first = await persist('ws_duplicates', [row, row]);
  assert.equal(first.queued, 1);
  assert.equal(first.acknowledgements.length, 2);
  const repeat = await persist('ws_duplicates', [row]);
  assert.equal(repeat.acknowledgements[0].businessId, first.acknowledgements[0].businessId);
  assert.equal(shim.sqlite.prepare("SELECT COUNT(*) n FROM businesses WHERE workspace_id='ws_duplicates'").get().n, 1);
});

test('source identifiers, URL, timestamps and unavailable measurements survive storage/reopen', async () => {
  const row = { ...candidate('provenance'), website: '', rating: null, reviewCount: null };
  const result = await persist('ws_provenance', [row]);
  const saved = shim.sqlite.prepare('SELECT discovery_json, status FROM businesses WHERE id=?').get(result.acknowledgements[0].businessId);
  const observation = JSON.parse(saved.discovery_json);
  assert.equal(saved.status, 'pending-approval');
  assert.equal(observation.placeId, row.placeId);
  assert.equal(observation.mapsUrl, row.mapsUrl);
  assert.equal(observation.observedAt, observedAt);
  assert.equal(observation.websiteState, 'unknown');
  assert.equal(observation.rating, null);
  assert.equal(observation.reviewCount, null);
});

test('a stale repeated batch cannot overwrite more recent observations', async () => {
  const row = candidate('freshness');
  const result = await persist('ws_freshness', [{ ...row, phone: '+000000000', observedAt: '2026-10-18T12:00:00Z' }]);
  await persist('ws_freshness', [{ ...row, phone: '+111111111', observedAt: '2026-10-18T09:00:00Z' }]);
  assert.equal(shim.sqlite.prepare('SELECT phone FROM businesses WHERE id=?').get(result.acknowledgements[0].businessId).phone, '+000000000');
});

test('temporary persistence failure leaves delivery unacknowledged and retries the original candidate', async () => {
  const acknowledged = new Set(); const state = { status: 'complete', results: [candidate('retry')] };
  let attempts = 0;
  const post = async input => {
    attempts++;
    if (attempts === 1) throw new Error('Fixture persistence outage');
    return persistDiscoveryCandidates(db, 'ws_retry', input.market, input.candidates);
  };
  await assert.rejects(deliverDiscoverySnapshot(state, market, acknowledged, post), /outage/);
  assert.equal(acknowledged.size, 0);
  await deliverDiscoverySnapshot(state, market, acknowledged, post);
  assert.equal(acknowledged.size, 1);
  await deliverDiscoverySnapshot(state, market, acknowledged, post);
  assert.equal(attempts, 2, 'only a server persistence receipt suppresses a repeat delivery');
});

test('an actual failed D1 insert returns a failed item receipt and converges on retry', async () => {
  const row = candidate('d1-outage');
  failNextCandidateInsert = true;
  const failed = await persist('ws_d1_outage', [row]);
  assert.equal(failed.acknowledgements[0].status, 'failed');
  assert.equal(failed.queued, 0);
  const retry = await persist('ws_d1_outage', [row]);
  assert.equal(retry.acknowledgements[0].status, 'persisted');
  assert.equal(shim.sqlite.prepare("SELECT COUNT(*) n FROM businesses WHERE workspace_id='ws_d1_outage'").get().n, 1);
});

test('partial/missing acknowledgements never suppress failed items', async () => {
  const acknowledged = new Set();
  const rows = [candidate('partial-a'), candidate('partial-b')];
  await assert.rejects(deliverDiscoverySnapshot({ results: rows }, market, acknowledged, async input => ({ acknowledgements: [{ key: discoveryObservationKey(input.candidates[0]), businessId: 'fixture-id', status: 'persisted' }] })), /not yet saved/);
  assert.equal(acknowledged.size, 1);
  let retried;
  await deliverDiscoverySnapshot({ results: rows }, market, acknowledged, async input => { retried = input.candidates; return { acknowledgements: input.candidates.map(row => ({ key: discoveryObservationKey(row), businessId: 'fixture-id-b', status: 'persisted' })) }; });
  assert.equal(retried.length, 1);
  assert.equal(retried[0].placeId, 'partial-b');
});

test('searching, no-results, blocked, interrupted and confirmation states remain distinct', () => {
  assert.equal(discoveryResultState({ status: 'collecting' }, 0), 'searching');
  assert.equal(discoveryResultState({ status: 'complete', results: [] }, 0), 'no-results');
  assert.equal(discoveryResultState({ status: 'complete' }, 1), 'awaiting-confirmation');
  for (const status of ['failed', 'blocked', 'cancelled', 'stopped', 'interrupted', undefined]) assert.equal(discoveryResultState({ status }, 0), 'failed');
  assert.equal(discoveryResultState({ status: 'complete', error: 'permission denied' }, 0), 'failed');
  assert.equal(discoveryResultState({ status: 'paused' }, 1), 'paused');
  assert.equal(normalizeDiscoveryObservation({ name: 'Synthetic', suggestedWebsite: 'https://suggested.example' }).website, '', 'a suggested URL is not an observed website');
  assert.equal(discoveryResultState({ status: 'running' }, 1), 'searching');
});

test('the actual service gate rejects research of pending candidates; explicit approval is separate', async () => {
  const { upsertPendingBusinessCandidates, runProductAction, decidePendingBusinessCandidate, createBusiness } = await import('../lib/product-data.ts');
  const owner = 'discovery-fixture@growth-os.local';
  const result = await upsertPendingBusinessCandidates(owner, owner, market, [candidate('gate')]);
  const businessId = result.acknowledgements[0].businessId;
  assert.ok(businessId);
  await assert.rejects(runProductAction(owner, owner, 'run-scan', businessId), /Confirm the exact business identity/);
  assert.equal(await createBusiness(owner, owner, { ...candidate('gate'), ...market, name: 'Synthetic Restaurant' }), businessId, 'retry/update converges without confirming');
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM scans WHERE business_id=?').get(businessId).n, 0);
  await decidePendingBusinessCandidate(owner, owner, businessId, 'approve');
  assert.equal(shim.sqlite.prepare('SELECT status FROM businesses WHERE id=?').get(businessId).status, 'ready');
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM scans WHERE business_id=?').get(businessId).n, 0, 'approval does not silently start server research');
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM research_jobs WHERE business_id=?').get(businessId).n, 1, 'explicit confirmation durably queues exactly one job');
});

test('createBusiness preserves distinct locations sharing a domain and reuses a verified location anchor', async () => {
  const { createBusiness } = await import('../lib/product-data.ts');
  const owner = 'locations-fixture@growth-os.local';
  const input = { name: 'Synthetic Brand', category: 'Restaurant', city: 'Fixture City', country: 'Fixture Country', website: 'https://synthetic.example', address: 'Street A' };
  const a = await createBusiness(owner, owner, input);
  const b = await createBusiness(owner, owner, { ...input, address: 'Street B' });
  const c = await createBusiness(owner, owner, { ...input, city: 'Other City' });
  assert.equal(new Set([a, b, c]).size, 3);
  assert.equal(await createBusiness(owner, owner, input), a);
  const sourceId = await createBusiness(owner, owner, { ...input, name: 'Synthetic Source Record', placeId: 'source-preserved', mapsUrl: 'https://www.google.com/maps/place/source-preserved' });
  const sourceBefore = shim.sqlite.prepare('SELECT discovery_json FROM businesses WHERE id=?').get(sourceId).discovery_json;
  await createBusiness(owner, owner, { ...input, name: 'Synthetic Source Record', phone: '+000000000' });
  assert.equal(shim.sqlite.prepare('SELECT discovery_json FROM businesses WHERE id=?').get(sourceId).discovery_json, sourceBefore, 'owner profile updates preserve the original source timestamp and identifiers');
});

test('website-only intake requires explicit confirmation; controlled research and source outage never invent scores', async t => {
  const { runScanIntake } = await import('../lib/product-data.ts');
  let unavailable = false;
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (unavailable || url.hostname !== 'synthetic.example') throw new Error('Controlled source unavailable; no live request was made');
    if (url.pathname === '/robots.txt') return new Response('User-agent: *\nAllow: /', { headers: { 'content-type': 'text/plain' } });
    if (url.pathname !== '/') return new Response('Not found', { status: 404 });
    return new Response('<!doctype html><html lang="en"><head><title>Synthetic Restaurant</title><meta name="description" content="Synthetic restaurant fixture serving customers in Fixture City"></head><body><h1>Synthetic Restaurant</h1><p>Fixture Street 1. Restaurant opening hours and dining.</p><a href="tel:+000000000">Fixture phone</a></body></html>', { headers: { 'content-type': 'text/html' } });
  });
  const owner = 'website-fixture@growth-os.local';
  const workflow = await import('../lib/research-requests.ts');
  const { observeWebsiteCandidate } = await import('../lib/providers.ts');
  await assert.rejects(runScanIntake(owner, owner, { mode: 'website', name: 'Synthetic Website', website: 'https://synthetic.example/', ...market }), /Confirm the exact business identity/);
  await workflow.createResearchRequest(owner, owner, { id: 'website_controlled', mode: 'website', website: 'https://synthetic.example/' });
  const captured = await workflow.captureResearchCandidates(owner, owner, 'website_controlled', [await observeWebsiteCandidate('https://synthetic.example/')]);
  const businessId = captured.candidates[0].id;
  await workflow.selectResearchCandidate(owner, owner, 'website_controlled', businessId);
  await workflow.confirmResearchIdentity(owner, owner, 'website_controlled', businessId, 1);
  await workflow.processResearchJob(owner, 'website_controlled');
  const scan = shim.sqlite.prepare('SELECT status, evidence_hash FROM canonical_scan_snapshots WHERE business_id=?').get(businessId);
  assert.equal(scan.status, 'complete'); assert.ok(scan.evidence_hash);
  assert.ok(shim.sqlite.prepare('SELECT COUNT(*) n FROM evidence_claims WHERE business_id=?').get(businessId).n > 0);
  const before = shim.sqlite.prepare('SELECT COUNT(*) n FROM scans').get().n;
  unavailable = true;
  await assert.rejects(observeWebsiteCandidate('https://unavailable.synthetic.example/'), /unavailable/i);
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM scans').get().n, before);
  await assert.rejects(runScanIntake(owner, owner, { mode: 'maps', name: 'Synthetic', ...market }), /browser engine/);
  await assert.rejects(runScanIntake(owner, owner, { mode: 'business', name: 'Synthetic', ...market }), /browser engine/);
});
