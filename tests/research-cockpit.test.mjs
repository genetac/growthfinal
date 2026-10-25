import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { configureTestDb } from './helpers/stub-db.mjs';
import { createD1Shim } from './helpers/d1-shim.mjs';
registerHooks({ resolve(specifier, context, next) { return next(specifier === 'next/server' ? 'next/server.js' : specifier, context); } });
const shim = createD1Shim({ enforceD1Limits: true });
for (const file of readdirSync(new URL('../drizzle/', import.meta.url)).filter(file => file.endsWith('.sql')).sort()) shim.exec(readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8'));
configureTestDb(shim);
const flow = await import('../lib/research-requests.ts');
const route = await import('../app/api/research-requests/route.ts');
const { discoverStandalone } = await import('../lib/standalone-discovery.ts');
const { researchInbox, currentResearchJob, researchTitle } = await import('../lib/research-workspace-model.ts');
const originalFetch = globalThis.fetch;
process.env.GROWTH_OS_LOCAL='true';
const owner = 'cockpit-fixture@growth-os.local';
const observed = key => ({ name: 'Synthetic ' + key, mapsUrl: 'https://www.google.com/maps/place/' + key, address: key + ' Fixture Road', rating: key === 'B' ? 4.9 : key === 'C' ? 3.8 : 4.5, reviewCount: 40, observedAt: '2026-10-21T00:00:00.000Z' });
process.env.GROWTH_OS_LOCAL_OWNER_EMAIL = owner; process.env.GROWTH_OS_REQUIRE_AUTH = 'false';
const post = async body => {
  const response = await route.POST(new Request('http://localhost/api/research-requests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  const payload = await response.json();
  assert.equal(response.status, 200, payload.error); return payload.request;
};
test('the single confirmation API action queues exactly once without exposing a separate selection step', async () => {
  await flow.createResearchRequest(owner, owner, { id: 'cockpit-single', business: 'Synthetic Single' });
  const captured = await flow.captureResearchCandidates(owner, owner, 'cockpit-single', [observed('Single')]);
  assert.equal(captured.jobs.length, 0);
  const input = { operation: 'confirm-candidate', requestId: captured.id, businessId: captured.candidates[0].id, revision: 1 };
  const accepted = await post(input); const retry = await post(input);
  assert.equal(accepted.identity_state, 'confirmed'); assert.equal(retry.jobs.length, 1); assert.equal(retry.jobs[0].id, accepted.jobs[0].id);
});
test('area confirmations have independent durable jobs, survive another result rejection, and converge on retry', async () => {
  await flow.createResearchRequest(owner, owner, { id: 'cockpit-market', mode: 'market', category: 'Restaurants', city: 'Fixture City' });
  let parent = await flow.captureResearchCandidates(owner, owner, 'cockpit-market', ['A','B','C'].map(observed));
  const [a,b,c] = parent.candidates;
  const input = candidate => ({ operation: 'confirm-candidate', requestId: parent.id, businessId: candidate.id, revision: 1 });
  await Promise.all([post(input(a)), post(input(a))]);
  parent = await post(input(b));
  assert.equal(parent.identity_state, 'unconfirmed'); assert.equal(parent.jobs.length, 0);
  assert.equal(parent.candidates.filter(candidate => candidate.researchRequestId).length, 2);
  const links = parent.candidates.filter(candidate => candidate.researchRequestId).map(candidate => candidate.researchRequestId);
  assert.notEqual(links[0], links[1]);
  const area = await flow.researchAreaObservations(owner,a.id);
  assert.deepEqual(parent.candidates.map(row=>row.observation.rating).sort(),[3.8,4.5,4.9]);
  assert.deepEqual(area[0].listings.map(row=>row.observation.rating).sort(),parent.candidates.filter(row=>row.id!==a.id).map(row=>row.observation.rating).sort());
  assert.deepEqual(await flow.researchAreaObservations('foreign@growth-os.local',a.id),[]);
  for (const id of links) { const child = (await flow.researchSnapshot(owner, id))[0]; assert.equal(child.jobs.length, 1); assert.equal(child.identity_state, 'confirmed'); assert.equal(child.marketParentId, parent.id); }
  parent = await post({ operation: 'reject', requestId: parent.id, businessId: c.id, revision: 1 });
  assert.equal(parent.revision, 1); assert.equal(parent.candidates.find(candidate => candidate.id === c.id).decision, 'rejected');
  assert.deepEqual(parent.candidates.filter(candidate => candidate.researchRequestId).map(candidate => candidate.researchRequestId), links);
  const retried = await post(input(a)); assert.equal(retried.candidates.find(candidate => candidate.id === a.id).researchRequestId, links[0]);
  assert.equal(researchInbox([parent]).pendingCount, 0);
  await assert.rejects(flow.confirmResearchCandidate(owner, owner, parent.id, a.id, 2), /Identity changed/);
  await assert.rejects(flow.confirmResearchCandidate('foreign@growth-os.local', owner, parent.id, a.id, 1), /not found/);
});
test('changing a confirmed identity restores explicit confirmation and cancels the old job', async () => {
  let request = (await flow.researchSnapshot(owner, 'cockpit-single'))[0];
  request = await post({ operation: 'change-identity', requestId: request.id });
  assert.equal(request.identity_state, 'unconfirmed'); assert.equal(request.candidates[0].decision, 'pending'); assert.equal(request.jobs[0].status, 'cancelled');
  request = await post({ operation: 'confirm-candidate', requestId: request.id, businessId: request.candidates[0].id, revision: request.revision });
  assert.equal(request.identity_state, 'confirmed'); assert.equal(currentResearchJob(request).status, 'queued');
});
test('website mode uses the same persisted search/retry gate and retains the final public redirect URL', async () => {
  await flow.createResearchRequest(owner, owner, { id: 'cockpit-website', mode: 'website', website: 'https://synthetic.example/' });
  let calls = 0;
  globalThis.fetch = async (_url, options) => { calls++; assert.equal(options.redirect, 'manual'); return new Response('Unavailable', { status: 503 }); };
  try {
    let request = await post({ operation: 'discover', requestId: 'cockpit-website', revision: 1 });
    assert.equal(request.discovery_state, 'failed'); assert.match(request.last_error, /503/); assert.equal(request.jobs.length, 0);
    globalThis.fetch = async url => { calls++; return String(url) === 'https://synthetic.example/' ? new Response('', { status: 302, headers: { location: 'https://public-fixture.example/branch' } }) : new Response('<title>Synthetic &amp; Branch</title>', { headers: { 'content-type': 'text/html' } }); };
    request = await post({ operation: 'discover-website', requestId: request.id, retry: true });
    assert.equal(request.discovery_state, 'candidates'); assert.equal(request.candidates[0].observation.name, 'Synthetic & Branch'); assert.equal(request.candidates[0].observation.sourceUrl, 'https://public-fixture.example/branch'); assert.equal(request.jobs.length, 0);
    assert.equal(calls, 3);
  } finally { globalThis.fetch = originalFetch; }
});
test('credential-bearing collector and Places redirects are rejected before any redirect target or JSON parsing', async () => {
  for (const provider of ['collector','places']) {
    let calls = 0;
    if (provider === 'collector') { process.env.GROWTH_OS_COLLECTOR_URL = 'https://collector.example'; process.env.GROWTH_OS_COLLECTOR_TOKEN = 'fixture-token'; }
    else { process.env.GROWTH_OS_PLACES_ENABLED = 'true'; process.env.GOOGLE_PLACES_API_KEY = 'fixture-key'; }
    globalThis.fetch = async (_url, options) => { calls++; assert.equal(options.redirect, 'manual'); return new Response('not JSON', { status: 307, headers: { location: 'https://foreign.example/' } }); };
    try { const result = await discoverStandalone({ business: 'Synthetic' }); assert.equal(result.status, 'failed'); assert.match(result.detail, /redirect.*307.*not followed/i); assert.equal(calls, 1); }
    finally { globalThis.fetch = originalFetch; for (const key of ['GROWTH_OS_COLLECTOR_URL','GROWTH_OS_COLLECTOR_TOKEN','GROWTH_OS_PLACES_ENABLED','GOOGLE_PLACES_API_KEY']) delete process.env[key]; }
  }
});
test('an explicitly retried completed empty search can discover new results', async () => {
  process.env.GROWTH_OS_COLLECTOR_URL='https://collector.example';process.env.GROWTH_OS_COLLECTOR_TOKEN='fixture-token';
  let calls=0;globalThis.fetch=async()=>{calls++;return Response.json({status:'complete',candidates:[],emptyObserved:true});};
  try {
    await flow.createResearchRequest(owner,owner,{id:'cockpit-empty-retry',business:'Synthetic'});
    assert.equal((await flow.discoverResearchRequest(owner,owner,'cockpit-empty-retry',1)).discovery_state,'no-matches');
    await flow.discoverResearchRequest(owner,owner,'cockpit-empty-retry',1);assert.equal(calls,1);
    globalThis.fetch=async()=>{calls++;return Response.json({status:'complete',candidates:[observed('Recovered')]});};
    const result=await flow.discoverResearchRequest(owner,owner,'cockpit-empty-retry',1,true);assert.equal(result.candidates.length,1);assert.equal(calls,2);assert.equal(result.jobs.length,0);
  }finally{globalThis.fetch=originalFetch;delete process.env.GROWTH_OS_COLLECTOR_URL;delete process.env.GROWTH_OS_COLLECTOR_TOKEN;}
});
test('the inbox counts observed pending results, not accepted area records or outdated jobs', () => {
  const request = { id:'area', revision:2, query:{mode:'market'}, identity_state:'unconfirmed', discovery_state:'candidates', candidates:[{decision:'pending'},{decision:'confirmed'},{decision:'rejected'}],jobs:[],events:[] };
  const hiddenChild = { ...request,id:'incomplete-child',marketParentId:'area',candidates:[{decision:'pending'}] };
  const activeChild = { ...request,id:'accepted',marketParentId:'area',identity_state:'confirmed',candidates:[],jobs:[{revision:1,status:'cancelled'},{revision:2,status:'queued'}] };
  const inbox=researchInbox([request,hiddenChild,activeChild]); assert.equal(inbox.pendingCount,1);assert.equal(inbox.running.length,1);assert.equal(inbox.visible.length,2);
  assert.equal(researchTitle({...request,query:{mode:'market',business:'Previous business tab',category:'Restaurants'}}),'Restaurants');
});
test('market link runtime setup is identical to the additive D1 migration', async () => {
  const { marketResearchSchema } = await import('../db/market-research-schema.ts');
  assert.equal(readFileSync(new URL('../drizzle/0070_market_research_links.sql',import.meta.url),'utf8'),marketResearchSchema);
});
