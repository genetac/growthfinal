import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {dossierWorkspaceFixture} from './helpers/dossier-workspace-fixture.mjs';
import {evidenceReading} from '../lib/dossier-reading.ts';
import {dossierCompletion} from '../lib/dossier-completion.ts';
import {siteDeliveryPlan} from '../lib/site-delivery-plan.ts';
import {scopedLocalQuery,researchMarket} from '../lib/local-search-scope.ts';
import {inspectProjectZip} from '../lib/project-zip-audit.ts';

const fixture=await dossierWorkspaceFixture(),data=fixture.data;
test('internal empty memory and compiler records explain the real missing step without raw JSON',()=>{
  const memory=evidenceReading('market.memory',JSON.stringify({localHistory:{runCount:0},categoryMemory:{eligiblePatternCount:0},currentActionMemory:{status:'no-current-action'},boundary:'internal boundary',businessId:'private-id'}));
  assert.match(memory.summary,/no monitoring history/);assert.match(memory.next,/baseline/);assert.equal(memory.internal,true);assert.ok(!JSON.stringify(memory).includes('private-id'));
  const compiler=evidenceReading('strategy.compiler.run',JSON.stringify({opportunityCount:0,missingEvidence:['Business economics + constraint run','Owner-authorized Search Console evidence']}));assert.match(compiler.summary,/No action/);assert.match(compiler.details.join(' '),/goals.*Search Console/);
  assert.match(evidenceReading('strategy.nextBestAction','{"action":null}').summary,/No next action/);
  assert.equal(evidenceReading('local.rating','4.5','observed').summary,'4.5');
});
test('public readiness cannot turn optional settings, unavailable performance or a plan into measured research',()=>{
  const copy=structuredClone(data);copy.connections=[];copy.primaryAI=null;copy.presentation.pages=[];copy.presentation.identity.website='';copy.presentation.providerEvidence=null;copy.evidence.push({field:'performance.lab.status',value:'not-configured'});
  const result=dossierCompletion(copy);assert.equal(result.corePercent,80);assert.equal(result.steps.find(row=>row.id==='performance').state,'optional');assert.equal(result.steps.find(row=>row.id==='keywords').state,'optional');assert.equal(result.steps.find(row=>row.id==='owner').state,'optional');
  assert.equal(result.next.id,'website');assert.equal(copy.presentation.metadata.coveragePercent,data.presentation.metadata.coveragePercent);
});
test('90-day handoff binds to current evidence, includes launch checks and preserves PHP limitations',()=>{
  const before=fixture.counts(),plan=siteDeliveryPlan(data,'php');assert.equal(plan.runtime,'php');assert.equal(plan.evidenceHash,data.evidenceHash);assert.equal(plan.status,'reviewable-proposal');assert.deepEqual(plan.phases.map(row=>row.days),['1–14','15–30','31–60','61–90']);assert.ok(plan.technical.some(row=>row.label==='Robots'));assert.ok(plan.technical.some(row=>row.label==='Sitemap'));assert.ok(plan.homepage.title.includes('Fixture City'));assert.ok(plan.automation.pending.length);assert.deepEqual(fixture.counts(),before);
});
test('local research query links retain the target city even when AI proposes only a category',async()=>{
  const market={city:'Kėdainiai',country:'Lithuania'};assert.equal(scopedLocalQuery('Restaurants',market),'Restaurants Kėdainiai Lithuania');assert.equal(scopedLocalQuery('Restaurants Kėdainiai Lithuania',market),'Restaurants Kėdainiai Lithuania');
  const scope=researchMarket({city:'',country:''},market);assert.equal(scope.city,'Kėdainiai');assert.equal(scope.source,'confirmed-search-target');assert.equal(researchMarket({...market,city:'Vilnius'},market).city,'Vilnius');
  const {compileZeroBudgetGrowthPlan}=await import('../lib/zero-budget-growth.ts');const {getWorkspaceSnapshot}=await import('../lib/product-data.ts');const workspace=await getWorkspaceSnapshot('workspace-ui-fixture@growth-os.local');const business={...workspace.businesses[0],city:'Kėdainiai',country:'Lithuania',category:'Restaurant'};
  const plan=compileZeroBudgetGrowthPlan({business,blueprint:null,evidence:[{claimId:'internal',field:'strategy.category',value:'{"category":"restaurant","boundary":"long internal data"}',provider:'growth-os',sourceUrl:'',observedAt:''}],providerConnections:[],aiRouter:workspace.aiRouter});assert.ok(plan.keywords.some(row=>row.keyword==='kur pavalgyti kėdainiai'));assert.ok(plan.keywords.every(row=>!row.keyword.startsWith('{')));
});
test('a workspace Places key enables only the explicit bounded fallback and is not exposed by readiness',async()=>{
  const {saveIntegrationSettings,resolveWorkspaceIntegrationValues}=await import('../lib/integration-settings.ts'),{getWorkspaceSnapshot}=await import('../lib/product-data.ts');
  process.env.GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY=Buffer.alloc(32,7).toString('base64url');const workspace=await getWorkspaceSnapshot('workspace-ui-fixture@growth-os.local');await saveIntegrationSettings(workspace.workspace.id,'google-places',{GOOGLE_PLACES_API_KEY:'fixture-places-key'},'test');
  const values=await resolveWorkspaceIntegrationValues(workspace.workspace.id),{standaloneDiscoveryReadiness,discoverStandalone}=await import('../lib/standalone-discovery.ts');assert.equal(standaloneDiscoveryReadiness(values).provider,'google-places');assert.ok(!JSON.stringify(standaloneDiscoveryReadiness(values)).includes('fixture-places-key'));
  let calls=0;const original=globalThis.fetch;globalThis.fetch=async(url,init)=>{calls++;assert.equal(String(url),'https://places.googleapis.com/v1/places:searchText');assert.equal(init.headers['X-Goog-Api-Key'],'fixture-places-key');assert.match(JSON.parse(init.body).textQuery,/Kėdainiai/);return new Response(JSON.stringify({places:[]}));};try{const result=await discoverStandalone({mode:'business',business:'Alma Chaab',city:'Kėdainiai',country:'Lithuania'},'fixture','search',values);assert.equal(result.status,'no-matches');assert.equal(calls,1);}finally{globalThis.fetch=original;}
});
test('AI configuration saves and verifies the primary engine used by dossier analysis',async()=>{
  const route=await import('../app/api/ai-router/route.ts');const request=(method,body)=>new Request('http://localhost/api/ai-router',{method,headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const saved=await route.PUT(request('PUT',{target:'primary',providerId:'openai',model:'fixture-model',apiKey:'fixture-ai-key'}));assert.equal(saved.status,200);const summary=await saved.json();assert.equal(summary.primary.status,'saved');assert.ok(!JSON.stringify(summary).includes('fixture-ai-key'));
  const original=globalThis.fetch;globalThis.fetch=async(url,init)=>{assert.equal(String(url),'https://api.openai.com/v1/chat/completions');assert.equal(init.headers.Authorization,'Bearer fixture-ai-key');return new Response(JSON.stringify({choices:[{message:{content:'OK'}}]}));};try{const tested=await route.POST(request('POST',{target:'primary'}));assert.equal(tested.status,200);assert.equal((await tested.json()).primary.status,'connected');}finally{globalThis.fetch=original;}
});
test('saved workspace PageSpeed key reaches the native collector and actual measurements unlock readiness',async()=>{
  const {saveIntegrationSettings}=await import('../lib/integration-settings.ts'),{getWorkspaceSnapshot,syncPerformanceEvidence}=await import('../lib/product-data.ts'),{loadUnifiedDossier}=await import('../lib/unified-dossier.ts');const owner='workspace-ui-fixture@growth-os.local',workspace=await getWorkspaceSnapshot(owner),business=workspace.businesses[0];
  await saveIntegrationSettings(workspace.workspace.id,'pagespeed',{PAGESPEED_API_KEY:'fixture-pagespeed-key'},'test');const original=globalThis.fetch;globalThis.fetch=async raw=>{const url=new URL(String(raw));assert.equal(url.hostname,'pagespeedonline.googleapis.com');assert.equal(url.searchParams.get('key'),'fixture-pagespeed-key');return new Response(JSON.stringify({id:business.website,lighthouseResult:{lighthouseVersion:'fixture',categories:{performance:{score:0.82}},audits:{'largest-contentful-paint':{numericValue:2200},'total-blocking-time':{numericValue:40},'cumulative-layout-shift':{numericValue:0.02}}}}));};try{await syncPerformanceEvidence(owner,'test',business.id);}finally{globalThis.fetch=original;}
  const next=await loadUnifiedDossier(owner,await getWorkspaceSnapshot(owner),business);assert.equal(dossierCompletion(next).steps.find(row=>row.id==='performance').state,'ready');assert.ok(next.evidence.some(row=>row.field==='performance.lab.mobileScore'&&row.value==='82'));
});
test('ZIP metadata audit handles both runtimes and rejects traversal, encryption and oversized expansion',()=>{
  const dir=mkdtempSync(join(tmpdir(),'growth-zip-'));
  try{execFileSync('python',['-c',`from zipfile import ZipFile\nfrom pathlib import Path\np=Path(${JSON.stringify(dir)})\nfor name,paths in [('mixed',['site/package.json','site/api/index.php','site/.env','site/db.sqlite']),('unsafe',['../escape.php'])]:\n with ZipFile(p/(name+'.zip'),'w') as z:\n  for f in paths:z.writestr(f,'{}')`]);const array=file=>{const bytes=readFileSync(join(dir,file));return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);};const result=inspectProjectZip(array('mixed.zip'),'mixed.zip');assert.equal(result.detectedRuntime,'mixed');assert.equal(result.sensitiveFiles,2);assert.match(result.warnings.join(' '),/secrets/);assert.throws(()=>inspectProjectZip(array('unsafe.zip'),'unsafe.zip'),/unsafe/);
    const encrypted=array('mixed.zip'),view=new DataView(encrypted);for(let at=0;at<view.byteLength-4;at++)if(view.getUint32(at,true)===0x02014b50){view.setUint16(at+8,1,true);break;}assert.throws(()=>inspectProjectZip(encrypted,'encrypted.zip'),/Encrypted/);
    assert.throws(()=>inspectProjectZip(new ArrayBuffer(26*1024*1024),'large.zip'),/25 MB/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
test('workspace credentials encrypt, preserve blanks, isolate tenants, feed the adapter and disconnect without environment fallback',async()=>{
  process.env.GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY=Buffer.alloc(32,7).toString('base64url');
  const {saveIntegrationSettings,resolveWorkspaceIntegrationValues,disconnectIntegrationSettings,integrationSettingSummaries}=await import('../lib/integration-settings.ts');
  const {getWorkspaceSnapshot}=await import('../lib/product-data.ts');const workspace=await getWorkspaceSnapshot('workspace-ui-fixture@growth-os.local'),id=workspace.workspace.id;
  await saveIntegrationSettings(id,'dataforseo',{DATAFORSEO_LOGIN:'fixture-login',DATAFORSEO_PASSWORD:'fixture-secret'},'test');
  await saveIntegrationSettings('other-workspace','dataforseo',{DATAFORSEO_LOGIN:'other-login',DATAFORSEO_PASSWORD:'other-secret'},'test');
  await saveIntegrationSettings(id,'dataforseo',{DATAFORSEO_LOGIN:'',DATAFORSEO_PASSWORD:''},'test');
  const values=await resolveWorkspaceIntegrationValues(id);assert.equal(values.DATAFORSEO_PASSWORD,'fixture-secret');assert.equal((await resolveWorkspaceIntegrationValues('other-workspace')).DATAFORSEO_PASSWORD,'other-secret');
  const stored=fixture.shim.sqlite.prepare('SELECT secret_encrypted FROM workspace_integration_credentials WHERE workspace_id=?').get(id).secret_encrypted;assert.ok(stored.startsWith('v1.'));assert.ok(!stored.includes('fixture-secret'));
  assert.ok(!JSON.stringify(await integrationSettingSummaries(id)).includes('fixture-secret'));
  const settingsRoute=await import('../app/api/integration-settings/route.ts');const response=await settingsRoute.GET(new Request('http://localhost/api/integration-settings?workspaceId=other-workspace'));assert.equal(response.status,200);assert.ok(!(await response.text()).includes('other-secret'));
  const {testProviderConnection}=await import('../lib/providers.ts');const original=globalThis.fetch;let authorization='';globalThis.fetch=async(input,init)=>{assert.equal(String(input),'https://api.dataforseo.com/v3/appendix/user_data');authorization=init.headers.Authorization;return new Response('{}');};try{const result=await testProviderConnection('dataforseo',undefined,undefined,undefined,values);assert.equal(result.status,'connected');assert.equal(authorization,'Basic '+btoa('fixture-login:fixture-secret'));}finally{globalThis.fetch=original;}
  process.env.DATAFORSEO_LOGIN='deployment-login';process.env.DATAFORSEO_PASSWORD='deployment-secret';await disconnectIntegrationSettings(id,'dataforseo','test');const {resolveResearchProviderCredentials}=await import('../lib/research-provider-credentials.ts');const disconnected=resolveResearchProviderCredentials(await resolveWorkspaceIntegrationValues(id));assert.equal(disconnected.dataforseo.password,'');assert.equal(disconnected.dataforseo.source,'unavailable');delete process.env.DATAFORSEO_LOGIN;delete process.env.DATAFORSEO_PASSWORD;
  await assert.rejects(()=>saveIntegrationSettings(id,'not-a-provider',{},'test'),/supported/);
});
