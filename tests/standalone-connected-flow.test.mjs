import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { createD1Shim } from './helpers/d1-shim.mjs';
import { configureTestDb } from './helpers/stub-db.mjs';
import { createCollectorServer } from '../collector/server.mjs';
registerHooks({resolve(specifier,context,next){return next(specifier==='next/server'?'next/server.js':specifier,context);}});
const shim=createD1Shim({enforceD1Limits:true});
for(const file of readdirSync(new URL('../drizzle/',import.meta.url)).filter(file=>file.endsWith('.sql')).sort())shim.exec(readFileSync(new URL('../drizzle/'+file,import.meta.url),'utf8'));
configureTestDb(shim);
const requests=await import('../app/api/research-requests/route.ts');
const dossier=await import('../app/api/unified-dossier/route.ts');
const flow=await import('../lib/research-requests.ts');
const {savePrimaryAIConnection}=await import('../lib/ai-provider-connections.ts');
const {compileNextBestAction}=await import('../lib/product-data.ts');
const originalFetch=globalThis.fetch;
const owner='connected-flow@growth-os.local';
process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=owner;process.env.GROWTH_OS_REQUIRE_AUTH='false';process.env.GROWTH_OS_LOCAL='true';process.env.GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY=Buffer.alloc(32,5).toString('base64url');
const post=async(route,body)=>{const response=await route.POST(new Request('http://localhost/api/test',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));const value=await response.json();return {response,value};};
const get=async(id,download=false)=>{const response=await dossier.GET(new Request('http://localhost/api/unified-dossier?businessId='+encodeURIComponent(id)+(download?'&download=1':'')));return {response,value:await response.json()};};
const count=table=>shim.sqlite.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n;
const html='<!doctype html><html><head><title>Synthetic Restaurant</title><meta name="description" content="Observed synthetic restaurant page"><meta name="viewport" content="width=device-width"><link rel="canonical" href="https://synthetic.example/"></head><body><h1>Synthetic Restaurant</h1><h2>Restaurant menu and bookings</h2><p>Public fixture business information.</p><a href="mailto:hello@synthetic.example">Business email</a><a href="tel:+37060000000">Business phone</a><a href="/contact">Contact</a></body></html>';
let businessId, savedDossier;
test('no-Places API chain joins collector → approval → public crawl → evidence → compiler → free plans → unified export',{timeout:15000},async()=>{
 let collectorCalls=0,websiteCalls=0;
 const token='synthetic-collector-token-for-connected-flow';
 const observed=(name,key,rating)=>({name,category:'Restaurant',city:'Fixture City',country:'Lithuania',address:'Fixture Road '+key,phone:'+37060000000',mapsUrl:'https://www.google.com/maps/place/'+key,rating,reviewCount:40,observedAt:new Date().toISOString()});
 const server=createCollectorServer({token,collect:async({mode,onProgress})=>{collectorCalls++;onProgress({stage:'collecting',detail:'Reading controlled fixture'});return {status:'complete',candidates:mode==='market'?[observed('Synthetic Peer A','peer-a',4.9),observed('Synthetic Peer B','peer-b',3.8)]:[{...observed('Synthetic Restaurant','subject',4.5),website:'https://synthetic.example/'}]};}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 process.env.GROWTH_OS_COLLECTOR_URL=origin;process.env.GROWTH_OS_COLLECTOR_TOKEN=token;delete process.env.GOOGLE_PLACES_API_KEY;delete process.env.GROWTH_OS_PLACES_ENABLED;
 globalThis.fetch=async(url,options)=>{const address=String(url);if(address.startsWith(origin))return originalFetch(url,options);assert.equal(new URL(address).origin,'https://synthetic.example','Unexpected paid/provider network call: '+address);websiteCalls++;return new Response(address.endsWith('/robots.txt')?'User-agent: *\nAllow: /':address.endsWith('/sitemap.xml')?'<urlset><url><loc>https://synthetic.example/</loc></url></urlset>':html,{headers:{'content-type':address.endsWith('.xml')?'application/xml':address.endsWith('.txt')?'text/plain':'text/html'}});};
 try{
  let result=await post(requests,{operation:'create',id:'connected-public-flow',mode:'business',business:'Synthetic Restaurant',city:'Fixture City',country:'Lithuania'});assert.equal(result.response.status,200,result.value.error);
  result=await post(requests,{operation:'discover',requestId:result.value.request.id,revision:1});assert.equal(result.response.status,200,result.value.error);assert.equal(result.value.request.jobs.length,0);assert.equal(count('scans'),0);
  businessId=result.value.request.candidates[0].id;
  result=await post(requests,{operation:'confirm-candidate',requestId:'connected-public-flow',businessId,revision:1});assert.equal(result.response.status,200,result.value.error);assert.equal(result.value.request.jobs.length,1);
  result=await post(requests,{operation:'run',requestId:'connected-public-flow'});assert.equal(result.response.status,200,result.value.error);assert.equal(result.value.request.jobs[0].result.planStatus,'public-research-plans-compiled',JSON.stringify(result.value.request.jobs[0]));
  assert.equal(collectorCalls,2);assert.ok(websiteCalls>0);assert.equal(count('scans'),1);assert.equal(count('research_jobs'),1,'Area candidates were not automatically confirmed or researched');
  const read=await get(businessId,true);assert.equal(read.response.status,200,read.value.error);assert.match(read.response.headers.get('content-disposition'),/attachment/);savedDossier=read.value;
  assert.equal(savedDossier.presentation.identity.rating,4.5);assert.ok(savedDossier.presentation.pages.length>0);assert.ok(savedDossier.analysisEvidence.some(row=>row.field==='local.rating'&&row.value==='4.5'));
  assert.ok(savedDossier.zeroBudgetPlan.keywords.length>1);assert.ok(savedDossier.zeroBudgetPlan.keywords.every(row=>row.searchVolume==null));assert.ok(savedDossier.zeroBudgetPlan.authorityResearch.length>0);assert.ok(savedDossier.masterPlan.websiteArchitecture.length>0);assert.ok(savedDossier.masterPlan.measurementPlan.length>0);
  assert.equal(savedDossier.pipeline.find(row=>row.id==='keyword-metrics').status,'optional-data-missing');assert.equal(savedDossier.pipeline.find(row=>row.id==='strategy').status,'compiled');
  assert.deepEqual(savedDossier.areaObservations[0].listings.map(row=>row.observation.rating).sort(),[3.8,4.9]);assert.ok(savedDossier.artifacts.some(row=>row.artifactType==='seo-geo-master-plan'&&row.freshness==='current'));assert.ok(savedDossier.artifacts.some(row=>row.artifactType==='keyword-intent'&&row.freshness==='current'));
  const before=[count('scans'),count('research_jobs'),count('analysis_artifacts'),collectorCalls,websiteCalls];await get(businessId);await post(requests,{operation:'run',requestId:'connected-public-flow'});assert.deepEqual([count('scans'),count('research_jobs'),count('analysis_artifacts'),collectorCalls,websiteCalls],before);
 }finally{globalThis.fetch=originalFetch;delete process.env.GROWTH_OS_COLLECTOR_URL;delete process.env.GROWTH_OS_COLLECTOR_TOKEN;server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});
test('optional AI actions require a verified model and never require Places or change canonical measurements',{timeout:15000},async()=>{
 const denied=await post(dossier,{businessId,operation:'ai-ideas',evidenceHash:savedDossier.evidenceHash,compilerRunId:savedDossier.compilerRunId});assert.equal(denied.response.status,400);assert.match(denied.value.error,/Connect and verify/);
 const workspaceId=shim.sqlite.prepare('SELECT workspace_id FROM businesses WHERE id=?').get(businessId).workspace_id;
 await savePrimaryAIConnection({workspaceId,actor:owner,providerId:'openai',model:'synthetic-model',apiKey:'synthetic-api-key'});shim.sqlite.prepare("UPDATE ai_provider_connections SET status='connected'").run();
 let calls=0,entered,release;const started=new Promise(resolve=>entered=resolve),gate=new Promise(resolve=>release=resolve);
 const before=[count('evidence_claims'),count('scans'),count('metrics')];
 globalThis.fetch=async(url,options)=>{calls++;assert.equal(String(url),'https://api.openai.com/v1/chat/completions');const body=JSON.parse(options.body);assert.match(JSON.stringify(body),/Synthetic Restaurant/);entered();await gate;return Response.json({choices:[{message:{content:JSON.stringify({keywordSuggestions:[{keyword:'synthetic booking idea',intent:'booking',destination:'/contact',why:'Proposal from supplied facts',evidenceBasis:[],searchVolume:999999}],authorityAngles:[],strategicPriorities:[],missingEvidence:['No measured demand']})}}]});};
 const input={businessId,operation:'ai-ideas',evidenceHash:savedDossier.evidenceHash,compilerRunId:savedDossier.compilerRunId};
 try{
  const pending=post(dossier,input);await started;const duplicate=await post(dossier,input);assert.equal(duplicate.response.status,200,duplicate.value.error);assert.equal(duplicate.value.status,'already-running-or-saved');release();const completed=await pending;assert.equal(completed.response.status,200,completed.value.error);assert.equal(calls,1);
  const current=await get(businessId);assert.equal(current.value.zeroBudgetPlan.aiEnrichment.keywordSuggestions[0].keyword,'synthetic booking idea');assert.equal(current.value.zeroBudgetPlan.aiEnrichment.keywordSuggestions[0].searchVolume,undefined);assert.ok(current.value.artifacts.some(row=>row.artifactType==='zero-budget-ai'&&row.freshness==='current'));
  assert.equal((await post(dossier,input)).value.status,'cached');assert.equal(calls,1);assert.deepEqual([count('evidence_claims'),count('scans'),count('metrics')],before);
  const stale=await post(dossier,{...input,evidenceHash:'stale'});assert.equal(stale.response.status,400);assert.match(stale.value.error,/dossier changed/i);assert.equal(calls,1);
 }finally{globalThis.fetch=originalFetch;}
});
test('the full-plan AI review is connected to the same dossier and remains analysis only',async()=>{
 let calls=0;const before=[count('evidence_claims'),count('scans'),count('metrics')];
 globalThis.fetch=async url=>{calls++;assert.equal(String(url),'https://api.openai.com/v1/chat/completions');return Response.json({choices:[{message:{content:JSON.stringify({executiveDiagnosis:'Synthetic evidence-bound review',seoPriorities:['Review the supplied public page'],geoPriorities:[],architectureChallenges:[],contentPriorities:[],technicalRisks:[],authorityPriorities:[],measurementPriorities:[],missingEvidence:['Measured demand remains unavailable']})}}]});};
 try{const result=await post(dossier,{businessId,operation:'ai-review',evidenceHash:savedDossier.evidenceHash,compilerRunId:savedDossier.compilerRunId});assert.equal(result.response.status,200,result.value.error);assert.equal(calls,1);const current=await get(businessId);assert.equal(current.value.artifacts.find(row=>row.artifactType==='final-ai-review'&&row.freshness==='current').output.review.executiveDiagnosis,'Synthetic evidence-bound review');assert.deepEqual([count('evidence_claims'),count('scans'),count('metrics')],before);}finally{globalThis.fetch=originalFetch;}
});
test('public re-scan creates a new scan and plans for the unchanged identity; repeat clicks reuse the same job',async()=>{
 const initialRevision=1;let calls=0;
 globalThis.fetch=async url=>{calls++;const address=String(url);assert.equal(new URL(address).origin,'https://synthetic.example');return new Response(address.endsWith('/robots.txt')?'User-agent: *\nAllow: /':address.endsWith('/sitemap.xml')?'<urlset></urlset>':html.replace('Synthetic Restaurant</title>','Synthetic Updated Page</title>'),{headers:{'content-type':address.endsWith('.xml')?'application/xml':address.endsWith('.txt')?'text/plain':'text/html'}});};
 try{
  const input={operation:'refresh-public',requestId:'connected-public-flow',revision:initialRevision};const [one,two]=await Promise.all([post(requests,input),post(requests,input)]);assert.equal(one.response.status,200,one.value.error);assert.equal(two.response.status,200,two.value.error);assert.equal(one.value.request.revision,2);assert.equal(count('research_jobs'),2);
  const run=await post(requests,{operation:'run',requestId:input.requestId});assert.equal(run.response.status,200,run.value.error);assert.equal(run.value.request.jobs[0].result.planStatus,'public-research-plans-compiled');assert.equal(count('scans'),2);assert.ok(calls>0);
  const current=await get(businessId);assert.equal(current.value.research[0].revision,2);assert.equal(current.value.presentation.identity.name,'Synthetic Restaurant');assert.ok(JSON.stringify(current.value.presentation.pages).includes('Synthetic Updated Page'));assert.ok(current.value.artifacts.some(row=>row.artifactType==='zero-budget-ai'&&row.freshness!=='current'));
  const callsBefore=calls;assert.equal((await post(requests,input)).response.status,200);assert.equal(count('research_jobs'),2);assert.equal(calls,callsBefore);
  assert.ok(current.value.guidedSetup.layers.flatMap(layer=>layer.steps).every(step=>!step.routeHint.includes('/mobile')));
 }finally{globalThis.fetch=originalFetch;}
});
test('a planning failure can retry the existing scan without collecting or charging another scan',async()=>{
 shim.sqlite.prepare("UPDATE research_jobs SET status='partial',result_json=? WHERE request_id=? AND revision=2").run(JSON.stringify({planStatus:'action-required',planError:'Synthetic interrupted plan save'}),'connected-public-flow');
 const beforeScans=count('scans');let calls=0;globalThis.fetch=async()=>{calls++;throw Error('No collection expected for an existing scan');};
 try{const retry=await post(requests,{operation:'retry',requestId:'connected-public-flow'});assert.equal(retry.value.request.jobs[0].status,'queued');const run=await post(requests,{operation:'run',requestId:'connected-public-flow'});assert.equal(run.value.request.jobs[0].result.planStatus,'public-research-plans-compiled');assert.equal(count('scans'),beforeScans);assert.equal(calls,0);}finally{globalThis.fetch=originalFetch;}
});
test('changing identity closes compilation and AI access until confirmation is restored',async()=>{
 await flow.rejectResearchIdentity(owner,owner,'connected-public-flow');assert.equal(shim.sqlite.prepare('SELECT status FROM businesses WHERE id=?').get(businessId).status,'pending-approval');
 await assert.rejects(compileNextBestAction(owner,owner,businessId),/Confirm the exact business identity/);
 const result=await post(dossier,{businessId,operation:'ai-ideas',evidenceHash:savedDossier.evidenceHash,compilerRunId:savedDossier.compilerRunId});assert.ok(result.response.status>=400);
});
test('analysis lease migration equals the additive runtime schema',async()=>{const {researchAnalysisSchema}=await import('../db/research-analysis-schema.ts');assert.equal(readFileSync(new URL('../drizzle/0071_research_analysis_runs.sql',import.meta.url),'utf8'),researchAnalysisSchema);});
