import './helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {dossierWorkspaceFixture} from './helpers/dossier-workspace-fixture.mjs';import {testBindings} from './helpers/stub-workers-env.mjs';
const fixture=await dossierWorkspaceFixture(),businessId=fixture.data.businessId,workspaceId=fixture.shim.sqlite.prepare('SELECT workspace_id FROM businesses WHERE id=?').get(businessId).workspace_id;
const route=await import('../app/api/client-project/route.ts'),{saveClientPresentationSelection}=await import('../lib/client-presentation-storage.ts');
const post=input=>route.POST(new Request('http://localhost/api/client-project',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({businessId,...input})}));
test('confirmed dossier and saved modules generate pinned source, a scoped receipt and exact staging verification',{timeout:60000},async()=>{
 await saveClientPresentationSelection(workspaceId,businessId,{runtime:'node',modules:['content','media','seo']},0,'controlled-owner');let reads=0,stored,manifestHash;
 testBindings.ASSETS={fetch:async request=>{reads++;return new Response(readFileSync(new URL('../public'+new URL(request.url).pathname,import.meta.url)));}};
 testBindings.BUCKET={put:async(key,bytes)=>{stored={key,bytes};}};
 try{
  const response=await post({revision:1,evidenceHash:fixture.data.evidenceHash,origin:'https://synthetic.example',designId:'calm-local',locale:'lt-LT',timeZone:'Europe/Vilnius',currency:'EUR'});
  assert.equal(response.status,200,response.ok?'':await response.clone().text());assert.equal(response.headers.get('content-type'),'application/zip');manifestHash=response.headers.get('X-Manifest-Hash');assert.ok(manifestHash);assert.ok(stored.key.includes(workspaceId+'/'+businessId));assert.ok(stored.bytes.length>100000);assert.equal(reads,1);
  const receipt=fixture.shim.sqlite.prepare("SELECT * FROM client_delivery_receipts WHERE business_id=? AND stage='source'").get(businessId);assert.equal(receipt.manifest_hash,manifestHash);assert.equal(receipt.state,'generated');
  testBindings.PUBLIC_WEB_FETCHER={fetch:async()=>Response.json({status:200,headers:{'Content-Type':'application/json'},bodyBase64:Buffer.from(JSON.stringify({ok:true,manifestHash:'wrong'})).toString('base64')})};
  const wrong=await post({operation:'verify-staging',receiptId:receipt.id});assert.equal(wrong.status,400);assert.match((await wrong.json()).error,/exact client manifest/);
  testBindings.PUBLIC_WEB_FETCHER={fetch:async()=>Response.json({status:200,headers:{'Content-Type':'application/json'},bodyBase64:Buffer.from(JSON.stringify({ok:true,manifestHash})).toString('base64')})};
  const verified=await post({operation:'verify-staging',receiptId:receipt.id});assert.equal(verified.status,200);assert.equal(fixture.shim.sqlite.prepare("SELECT COUNT(*) n FROM client_delivery_receipts WHERE business_id=? AND stage='staging-health'").get(businessId).n,1);
  process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='another-client@example.test';const denied=await post({revision:1,evidenceHash:fixture.data.evidenceHash});assert.equal(denied.status,400);assert.equal(reads,1,'foreign workspace must not read the source template');
 }finally{process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='workspace-ui-fixture@growth-os.local';delete testBindings.ASSETS;delete testBindings.BUCKET;delete testBindings.PUBLIC_WEB_FETCHER;}
});
