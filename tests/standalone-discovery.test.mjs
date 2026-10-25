import './helpers/alias-loader.mjs';
process.env.GROWTH_OS_LOCAL='true';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { configureTestDb } from './helpers/stub-db.mjs';
import { createD1Shim } from './helpers/d1-shim.mjs';
const shim = createD1Shim();
for (const file of readdirSync(new URL('../drizzle/', import.meta.url)).filter(file => file.endsWith('.sql')).sort()) shim.exec(readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8'));
configureTestDb(shim);
registerHooks({ resolve(specifier, context, next) { return next(specifier === 'next/server' ? 'next/server.js' : specifier, context); } });
const flow = await import('../lib/research-requests.ts');
const { discoverStandalone, standaloneDiscoveryReadiness } = await import('../lib/standalone-discovery.ts');
const { loadUnifiedDossier } = await import('../lib/unified-dossier.ts');
const { getWorkspaceSnapshot } = await import('../lib/product-data.ts');
const owner = 'standalone-fixture@growth-os.local';
const original = globalThis.fetch;
const clear = () => { for (const key of ['GROWTH_OS_COLLECTOR_URL','GROWTH_OS_COLLECTOR_TOKEN','GOOGLE_PLACES_API_KEY','GROWTH_OS_PLACES_ENABLED','GROWTH_OS_LOCAL']) delete process.env[key]; globalThis.fetch = original; process.env.GROWTH_OS_LOCAL='true'; };
const mockPlace = (id, address='Fixture Road') => ({ id, displayName: { text: 'Synthetic Place' }, formattedAddress: address, nationalPhoneNumber: '+370 600 00000', websiteUri: 'https://wolt.com/restaurant/synthetic', rating: 4.5, userRatingCount: 45, googleMapsUri: 'https://www.google.com/maps/place/'+id, addressComponents: [{ longText:'Fixture City', types:['locality'] }] });
function placesFixture(handler) { process.env.GROWTH_OS_PLACES_ENABLED='true'; process.env.GOOGLE_PLACES_API_KEY='synthetic-fixture-key'; globalThis.fetch = handler; }
test('no configured collector is action-required, not an empty search or Scout failure', async () => {
  clear(); assert.equal(standaloneDiscoveryReadiness().extensionRequired, false);
  const result = await discoverStandalone({ business: 'Synthetic' });
  assert.equal(result.status, 'action-required'); assert.equal(result.candidates.length, 0);
});
test('Places is opt-in, one bounded request, observed location and unknown metrics stay distinct', async () => {
  clear(); process.env.GOOGLE_PLACES_API_KEY='synthetic-fixture-key'; assert.equal(standaloneDiscoveryReadiness().configured, false);
  let calls=0;
  placesFixture(async (url, options) => { calls++; assert.equal(url,'https://places.googleapis.com/v1/places:searchText'); const body=JSON.parse(options.body); assert.equal(body.pageSize,5); assert.match(body.textQuery,/Synthetic/); return Response.json({ places:[mockPlace('synthetic-A'),{...mockPlace('synthetic-B'),rating:null,userRatingCount:null,addressComponents:[]}] }); });
  try { const result=await discoverStandalone({ business:'Synthetic', city:'Query Hint' }); assert.equal(result.status,'candidates'); assert.equal(calls,1); assert.equal(result.candidates[0].city,'Fixture City'); assert.equal(result.candidates[1].city,''); assert.equal(result.candidates[1].rating,null); } finally { clear(); }
});
test('collector consent and ambiguous empty replies never certify no-matches', async () => {
  clear(); process.env.GROWTH_OS_COLLECTOR_URL='https://collector.example'; process.env.GROWTH_OS_COLLECTOR_TOKEN='synthetic-token';
  globalThis.fetch=async (_url,options)=>{ assert.equal(options.headers.authorization,'Bearer synthetic-token'); return Response.json({status:'action-required',detail:'Complete consent',candidates:[]}); };
  try { assert.equal((await discoverStandalone({business:'Synthetic'})).status,'action-required'); globalThis.fetch=async()=>Response.json({status:'complete',candidates:[]}); assert.equal((await discoverStandalone({business:'Synthetic'})).status,'failed'); globalThis.fetch=async()=>Response.json({status:'complete',candidates:[],emptyObserved:true}); assert.equal((await discoverStandalone({business:'Synthetic'})).status,'no-matches'); } finally { clear(); }
});
test('market search asks for ten category/area results without copying a business rating into the query', async () => {
 clear();placesFixture(async(_url,options)=>{const body=JSON.parse(options.body);assert.equal(body.pageSize,10);assert.equal(body.textQuery,'Restaurants, Fixture City, Lithuania');return Response.json({places:[{...mockPlace('market-a'),rating:4.5},{...mockPlace('market-b'),rating:4.9},{...mockPlace('market-c'),rating:3.8}]});});
 try{const result=await discoverStandalone({mode:'market',category:'Restaurants',business:'Previous tab value',city:'Fixture City',country:'Lithuania'});assert.deepEqual(result.candidates.map(row=>row.rating),[4.5,4.9,3.8]);}finally{clear();}
});
test('standalone discovery persists candidates once, waits for confirmation, then produces canonical Maps evidence and a dossier', async () => {
  clear(); let calls=0;
  placesFixture(async()=>{calls++;return Response.json({places:[mockPlace('standalone-e2e')]});});
  try {
    await flow.createResearchRequest(owner,owner,{id:'standalone-e2e-request',business:'Synthetic'});
    const [a,b]=await Promise.all([flow.discoverResearchRequest(owner,owner,'standalone-e2e-request',1),flow.discoverResearchRequest(owner,owner,'standalone-e2e-request',1)]);
    const captured=(await flow.researchSnapshot(owner,'standalone-e2e-request'))[0]; assert.equal(calls,1); assert.equal(captured.candidates.length,1); assert.equal(captured.jobs.length,0); assert.equal(captured.identity_state,'unconfirmed');
    await flow.discoverResearchRequest(owner,owner,captured.id,1,true); assert.equal(calls,1);
    const businessId=captured.candidates[0].id;
    await flow.selectResearchCandidate(owner,owner,captured.id,businessId); await flow.confirmResearchIdentity(owner,owner,captured.id,businessId,1);
    globalThis.fetch=async()=>{throw Error('No additional network expected for ordering-only business');};
    const done=await flow.processResearchJob(owner,captured.id); assert.equal(done.jobs[0].status,'completed');
    assert.ok(shim.sqlite.prepare("SELECT id FROM evidence_claims WHERE business_id=? AND field='local.rating' AND value_text='4.5'").get(businessId));
    assert.equal(shim.sqlite.prepare("SELECT count(*) n FROM evidence_claims WHERE business_id=? AND field='identity.domain' AND value_text LIKE '%wolt%'").get(businessId).n,0);
    const workspace=await getWorkspaceSnapshot(owner); const business=workspace.businesses.find(row=>row.id===businessId);
    const dossier=await loadUnifiedDossier(owner,workspace,business); assert.equal(dossier.presentation.identity.rating,4.5); assert.equal(dossier.presentation.identity.website,''); assert.ok(done.jobs[0].result.compilerRunId);
  } finally {clear();}
});
test('cancellation while source is loading discards late results and creates no jobs', async () => {
  clear(); let release, started;
  const gate=new Promise(resolve=>{release=resolve;}); const entered=new Promise(resolve=>{started=resolve;});
  placesFixture(async()=>{started();await gate;return Response.json({places:[mockPlace('late-standalone')]});});
  try { await flow.createResearchRequest(owner,owner,{id:'standalone-cancel-request',business:'Synthetic'}); const pending=flow.discoverResearchRequest(owner,owner,'standalone-cancel-request',1); await entered; await flow.cancelResearchDiscovery(owner,owner,'standalone-cancel-request'); release(); await pending; const current=(await flow.researchSnapshot(owner,'standalone-cancel-request'))[0]; assert.equal(current.candidates.length,0); assert.equal(current.jobs.length,0); assert.equal(current.revision,2); } finally { clear(); }
});

test('failed discovery is cached until explicit retry, then reuses the same request without auto-confirming', async () => {
 clear();let calls=0;
 placesFixture(async()=>{calls++;return new Response('Unavailable',{status:503});});
 try {
  await flow.createResearchRequest(owner,owner,{id:'standalone-retry-request',business:'Synthetic'});
  assert.equal((await flow.discoverResearchRequest(owner,owner,'standalone-retry-request',1)).discovery_state,'failed');
  await flow.discoverResearchRequest(owner,owner,'standalone-retry-request',1);assert.equal(calls,1);
  globalThis.fetch=async()=>{calls++;return Response.json({places:[mockPlace('recovered')]});};
  const recovered=await flow.discoverResearchRequest(owner,owner,'standalone-retry-request',1,true);assert.equal(calls,2);assert.equal(recovered.candidates.length,1);assert.equal(recovered.jobs.length,0);
 } finally {clear();}
});
test('standalone discovery migration and runtime schema are identical',async()=>{
 const {standaloneDiscoverySchema}=await import('../db/standalone-discovery-schema.ts');assert.equal(readFileSync(new URL('../drizzle/0069_standalone_discovery.sql',import.meta.url),'utf8'),standaloneDiscoverySchema);
});

test('actual API uses the authenticated local collector over HTTP without Scout or Places credentials',async()=>{
 clear();
 const {createCollectorServer}=await import('../collector/server.mjs');
 const route=await import('../app/api/research-requests/route.ts');
 const token='controlled-local-collector-token-only';let calls=0;
 const server=createCollectorServer({token,collect:async()=>{calls++;return {status:'complete',candidates:[{name:'Synthetic Local Branch',mapsUrl:'https://www.google.com/maps/place/local-fixture',address:'Local Fixture Road',rating:4.2,reviewCount:19}],emptyObserved:false};}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 process.env.GROWTH_OS_LOCAL='true';process.env.GROWTH_OS_COLLECTOR_URL='http://127.0.0.1:'+server.address().port;process.env.GROWTH_OS_COLLECTOR_TOKEN=token;process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=owner;process.env.GROWTH_OS_REQUIRE_AUTH='false';
 const post=body=>route.POST(new Request('http://localhost/api/research-requests',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));
 try {
  assert.equal((await post({operation:'create',id:'http-collector-request',business:'Synthetic Local'})).status,200);
  const response=await post({operation:'discover',requestId:'http-collector-request',revision:1});assert.equal(response.status,200);
  const result=(await response.json()).request;assert.equal(result.candidates.length,1);assert.equal(result.candidates[0].observation.acquisitionProvider,'growth-os-browser');assert.equal(result.jobs.length,0);assert.equal(calls,1);
 } finally {clear();delete process.env.GROWTH_OS_LOCAL_OWNER_EMAIL;server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
test('hosted HTTP collector endpoints are refused before any source request',async()=>{
 clear();process.env.GROWTH_OS_LOCAL='false';process.env.GROWTH_OS_COLLECTOR_URL='http://collector.example';process.env.GROWTH_OS_COLLECTOR_TOKEN='synthetic-token';let calls=0;globalThis.fetch=async()=>{calls++;throw Error('Unexpected network');};
 try {assert.equal((await discoverStandalone({business:'Synthetic'})).status,'action-required');assert.equal(calls,0);}finally{clear();}
});
test('a busy standalone browser is an explicit retry state rather than a failed or empty discovery',async()=>{
 clear();process.env.GROWTH_OS_COLLECTOR_URL='https://collector.example';process.env.GROWTH_OS_COLLECTOR_TOKEN='synthetic-token';globalThis.fetch=async()=>Response.json({error:'Busy'},{status:409});
 try{const result=await discoverStandalone({business:'Synthetic'});assert.equal(result.status,'action-required');assert.match(result.detail,/retry this saved search/);assert.equal(result.candidates.length,0);}finally{clear();}
});
