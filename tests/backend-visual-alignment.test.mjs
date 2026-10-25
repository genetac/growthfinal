import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {dossierWorkspaceFixture} from './helpers/dossier-workspace-fixture.mjs';
import {researchJobState,researchProgress} from '../lib/research-progress.ts';
import {researchInbox} from '../lib/research-workspace-model.ts';
const {reserveOperation,releaseOperation}=await import('../lib/operation-reservations.ts');
const {persistScanCompletion}=await import('../lib/scan-completion.ts');
import {getDb} from './helpers/stub-db.mjs';
const fixture=await dossierWorkspaceFixture(),{shim,data}=fixture;
const owner='workspace-ui-fixture@growth-os.local',workspaceId=shim.sqlite.prepare('SELECT workspace_id FROM businesses WHERE id=?').get(data.businessId).workspace_id;
test('the API exposes one honest lifecycle contract, separate from evidence and launch readiness',()=>{
 assert.ok(data.progress.title);assert.equal(data.progress.requestId,data.research[0].id);
 const input={confirmed:true,requestId:'accepted',scanId:'saved',projections:[]};
 for(const status of ['queued','running']){const p=researchProgress({...input,job:{status}});assert.equal(p.canContinue,true);assert.equal(p.canRescan,false);assert.equal(p.active,true);}
 const blocked=researchProgress({...input,job:{status:'completed',result:{planStatus:'action-required'}}});assert.equal(blocked.state,'planning-blocked');assert.equal(blocked.canRetry,true);assert.equal(blocked.canRescan,false);
 assert.equal(researchJobState({status:'completed',result:{planStatus:'action-required'}}),'planning-blocked');
 const pending=researchProgress({...input,job:{status:'completed'},projections:[{id:'scan-derived:saved',state:'pending',attempts:1,last_error:'controlled'}]});assert.equal(pending.state,'finalizing');assert.equal(pending.canAdvanceProjection,true);
 const stopped=researchProgress({...input,job:{status:'failed'},projections:[{id:'scan-derived:saved',state:'failed',attempts:5,last_error:'controlled'}]});assert.equal(stopped.canRepair,true);assert.equal(stopped.active,false);
 const historical=researchProgress({...input,job:{status:'completed'},projections:[{id:'scan-derived:older',state:'failed',attempts:5,last_error:'controlled'}]});assert.equal(historical.state,'completed');
 assert.equal(researchProgress({...input,confirmed:false,job:{status:'running'}}).canContinue,false);
});
test('legacy completed jobs with failed planning remain visible in the attention inbox',()=>{
 const request={id:'r',revision:1,identity_state:'confirmed',query:{},candidates:[],jobs:[{revision:1,status:'completed',result:{planStatus:'action-required'}}]};
 assert.equal(researchInbox([request]).attention.length,1);
});
test('a read-only member can inspect progress but cannot advance or repair work',async()=>{
 const at=new Date().toISOString();shim.sqlite.prepare("INSERT INTO workspace_members(id,workspace_id,email,role,business_scope_json,status,invited_by,created_at,updated_at) VALUES('alignment-viewer',?,'alignment-viewer@example.test','viewer','[\"*\"]','active','test',?,?)").run(workspaceId,at,at);
 const original=process.env.GROWTH_OS_LOCAL_OWNER_EMAIL;process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='alignment-viewer@example.test';
 try{const route=await import('../app/api/unified-dossier/route.ts');const response=await route.GET(new Request('http://localhost/api/unified-dossier?businessId='+encodeURIComponent(data.businessId)));assert.equal(response.status,200);const result=await response.json();assert.equal(result.permissions.canOperate,false);assert.equal(result.permissions.canApprove,false);for(const key of ['canContinue','canRetry','canRepair','canAdvanceProjection','canRescan'])assert.equal(result.progress[key],false);}
 finally{process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=original;}
});
test('invalid quota input never reserves and reacquisition replaces stale fields without changing business',async()=>{
 for(const quantity of [-1,0,NaN,Infinity,0.5])await assert.rejects(reserveOperation({workspaceId,businessId:data.businessId,meter:'alignment',operationKey:'invalid-'+String(quantity),limit:2,quantity}));
 const first=await reserveOperation({workspaceId,businessId:data.businessId,meter:'alignment',operationKey:'reacquire',limit:5,quantity:3,reservedCost:2});await releaseOperation(first);
 const next=await reserveOperation({workspaceId,businessId:data.businessId,meter:'alignment',operationKey:'reacquire',limit:5,quantity:1,reservedCost:.1});
 const row=shim.sqlite.prepare('SELECT quantity,reserved_cost FROM operation_reservations WHERE id=?').get(next.id);assert.equal(row.quantity,1);assert.equal(row.reserved_cost,.1);await releaseOperation(next);
 await assert.rejects(reserveOperation({workspaceId,businessId:'foreign-business',meter:'alignment',operationKey:'reacquire',limit:5}));
});
test('a foreign lease cannot commit a scan, usage or projection',async()=>{
 const lease=await reserveOperation({workspaceId:'foreign-workspace',businessId:'foreign-business',meter:'scan',operationKey:'alignment-scan',limit:1});
 await assert.rejects(persistScanCompletion(getDb(),{scan:{id:'alignment-scan',businessId:data.businessId,status:'complete',source:'fixture',summary:'fixture',evidenceState:'observed',visibilityScore:0,websiteScore:0,localScore:0,authorityScore:0},claimRows:[],findingRows:[],businessUpdate:{businessId:data.businessId,status:'scanned',visibilityScore:0,websiteScore:0,localScore:0,authorityScore:0,updatedAt:new Date().toISOString()},settlement:{workspaceId,source:'fixture',cost:0,reservationId:lease.id,leaseToken:lease.token,derivation:{}}}));
 assert.equal(shim.sqlite.prepare("SELECT COUNT(*) n FROM scans WHERE id='alignment-scan'").get().n,0);await releaseOperation(lease);
});
test('poison projection does not abort healthy work and exhausts into explicit review',async()=>{
 const {processDueScanProjections,retryScanProjection}=await import('../lib/product-data.ts');
 const healthy=shim.sqlite.prepare('SELECT id FROM engine_outbox WHERE business_id=? LIMIT 1').get(data.businessId);assert.ok(healthy);
 shim.sqlite.prepare("UPDATE engine_outbox SET state='pending',next_attempt_at='2021-01-01' WHERE id=?").run(healthy.id);
 const at=new Date().toISOString();shim.sqlite.prepare("INSERT INTO engine_outbox(id,workspace_id,business_id,kind,payload_json,state,attempts,next_attempt_at,created_at,updated_at) VALUES('scan-derived:poison-alignment',?,?,'scan-derived','{}','pending',0,'2020-01-01',?,?)").run(workspaceId,data.businessId,at,at);
 await processDueScanProjections(5);assert.equal(shim.sqlite.prepare('SELECT state FROM engine_outbox WHERE id=?').get(healthy.id).state,'complete');
 for(let i=0;i<4;i++){shim.sqlite.prepare("UPDATE engine_outbox SET next_attempt_at='2020-01-01' WHERE id='scan-derived:poison-alignment'").run();await processDueScanProjections(5);}
 let poison=shim.sqlite.prepare("SELECT state,attempts FROM engine_outbox WHERE id='scan-derived:poison-alignment'").get();assert.equal(poison.state,'failed');assert.equal(poison.attempts,5);
 await processDueScanProjections(5);assert.equal(shim.sqlite.prepare("SELECT attempts FROM engine_outbox WHERE id='scan-derived:poison-alignment'").get().attempts,5);
 await assert.rejects(retryScanProjection('another-tenant@example.test','operator',data.businessId,'poison-alignment'),/Business not found/);
 await assert.rejects(retryScanProjection(owner,'operator',data.businessId,'poison-alignment'),/payload is unavailable/);
 poison=shim.sqlite.prepare("SELECT state,attempts FROM engine_outbox WHERE id='scan-derived:poison-alignment'").get();assert.equal(poison.state,'pending');assert.equal(poison.attempts,1);
});
test('assigned collector cancellation sends scope and requires actual acknowledgment',async()=>{
 const {createCollectorServer}=await import('../collector/server.mjs'),{cancelStandaloneDiscovery}=await import('../lib/standalone-discovery.ts');const token='synthetic-alignment-collector-token-long-enough';let start;const started=new Promise(r=>start=r);
 const server=createCollectorServer({token,workspaceId,collect:({signal})=>new Promise((_resolve,reject)=>{start();signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true});})});server.listen(0,'127.0.0.1');await once(server,'listening');
 const url='http://127.0.0.1:'+server.address().port;process.env.GROWTH_OS_LOCAL='true';process.env.GROWTH_OS_COLLECTOR_URL=url;process.env.GROWTH_OS_COLLECTOR_TOKEN=token;
 try{const pending=fetch(url+'/v1/discover',{method:'POST',headers:{authorization:'Bearer '+token,'x-growth-workspace':workspaceId},body:JSON.stringify({textQuery:'Synthetic only',runId:'alignment-run'})});await started;assert.equal(await cancelStandaloneDiscovery('alignment-run','wrong-workspace'),false);assert.equal(await cancelStandaloneDiscovery('alignment-run',workspaceId),true);await pending;assert.equal(await cancelStandaloneDiscovery('no-active-run',workspaceId),false);}
 finally{server.closeAllConnections();await new Promise(r=>server.close(r));delete process.env.GROWTH_OS_COLLECTOR_URL;delete process.env.GROWTH_OS_COLLECTOR_TOKEN;delete process.env.GROWTH_OS_LOCAL;}
});
test('webhook history remains tenant scoped and D1-safe beyond 100 subscriptions',async()=>{
 const at=new Date().toISOString(),insert=shim.sqlite.prepare("INSERT INTO webhook_subscriptions(id,workspace_id,name,endpoint_url,secret_encrypted,secret_fingerprint,created_by,created_at,updated_at) VALUES(?,?,?,'https://hooks.example','fixture','fixture','test',?,?)");for(let i=0;i<101;i++)insert.run('alignment-hook-'+i,workspaceId,'Synthetic '+i,at,at);
 const {listWebhookControlState}=await import('../lib/webhook-delivery.ts');const before=shim.calls.bindCounts.length,result=await listWebhookControlState(workspaceId);assert.equal(result.subscriptions.length,101);assert.ok(shim.calls.bindCounts.slice(before).every(n=>n<=100));
});
test('current projection state cannot disappear behind a page of historical failures',async()=>{
 const {engineOperationalState}=await import('../lib/engine-operational-state.ts');const at=new Date().toISOString(),currentId='scan-derived:'+data.presentation.metadata.scanId;
 shim.sqlite.prepare("UPDATE engine_outbox SET state='pending' WHERE id=?").run(currentId);
 const insert=shim.sqlite.prepare("INSERT INTO engine_outbox(id,workspace_id,business_id,kind,payload_json,state,attempts,next_attempt_at,created_at,updated_at) VALUES(?,?,?,'scan-derived','{}','failed',5,?,?,?)");for(let i=0;i<12;i++)insert.run('scan-derived:history-'+i,workspaceId,data.businessId,at,at,at);
 const state=await engineOperationalState(workspaceId,data.businessId,data.presentation.metadata.scanId);assert.equal(state.pendingProjections.length,10);assert.equal(state.pendingProjections[0].id,currentId);
});
