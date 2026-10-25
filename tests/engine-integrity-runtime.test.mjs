import './helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createD1Shim} from './helpers/d1-shim.mjs';import {configureTestDb,getDb} from './helpers/stub-db.mjs';import {testBindings} from './helpers/stub-workers-env.mjs';
let failUsage=false;const shim=createD1Shim({failOn:({sql})=>failUsage&&/insert into "usage_events"/i.test(sql)});
for(const name of readdirSync(new URL('../drizzle/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort())shim.exec(readFileSync(new URL('../drizzle/'+name,import.meta.url),'utf8'));
configureTestDb(shim);
const {ensureWorkspaceIdentity,getWorkspaceSnapshot}=await import('../lib/product-data.ts');
const {reserveOperation,releaseOperation}=await import('../lib/operation-reservations.ts');const {persistScanCompletion}=await import('../lib/scan-completion.ts');
const {applyStripeEvent,verifyWebhook}=await import('../lib/billing.ts');const preview=await import('../app/api/site/[revisionId]/route.ts');
process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='integrity@growth-os.local';process.env.GROWTH_OS_REQUIRE_AUTH='false';
const workspace=await ensureWorkspaceIdentity(process.env.GROWTH_OS_LOCAL_OWNER_EMAIL),at=new Date().toISOString();
function business(id,ws=workspace.id){shim.sqlite.prepare("INSERT INTO businesses(id,workspace_id,name,category,city,country,primary_goal,status,updated_at,created_at) VALUES(?,?,?,'restaurant','Synthetic','Lithuania','research','ready',?,?)").run(id,ws,id,at,at);}
business('integrity_business');
test('quota reservation serializes concurrent attempts and releases failures',async()=>{
 const results=await Promise.allSettled(Array.from({length:20},(_,i)=>reserveOperation({workspaceId:workspace.id,businessId:'integrity_business',meter:'scan',operationKey:'quota-'+i,limit:1})));
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);const lease=results.find(x=>x.status==='fulfilled').value;await releaseOperation(lease);
 const next=await reserveOperation({workspaceId:workspace.id,businessId:'integrity_business',meter:'scan',operationKey:'after-release',limit:1});await releaseOperation(next);
});
test('usage failure rolls back the scan, evidence, credits, reservation settlement and projection job together',async()=>{
 const lease=await reserveOperation({workspaceId:workspace.id,businessId:'integrity_business',meter:'scan',operationKey:'atomic-scan',limit:1});
 const input={scan:{id:'atomic-scan',businessId:'integrity_business',status:'complete',source:'controlled',summary:'fixture',evidenceState:'observed',visibilityScore:0,websiteScore:0,localScore:0,authorityScore:0},claimRows:[],findingRows:[],businessUpdate:{businessId:'integrity_business',status:'scanned',visibilityScore:0,websiteScore:0,localScore:0,authorityScore:0,updatedAt:at},settlement:{workspaceId:workspace.id,source:'controlled',cost:.01,reservationId:lease.id,leaseToken:lease.token,derivation:{fixture:true}}};
 const before=shim.sqlite.prepare('SELECT scan_credits FROM workspaces WHERE id=?').get(workspace.id).scan_credits;
 failUsage=true;await assert.rejects(persistScanCompletion(getDb(),input));failUsage=false;
 assert.equal(shim.sqlite.prepare("SELECT COUNT(*) n FROM scans WHERE id='atomic-scan'").get().n,0);assert.equal(shim.sqlite.prepare("SELECT COUNT(*) n FROM engine_outbox").get().n,0);
 await persistScanCompletion(getDb(),input);
 assert.equal(shim.sqlite.prepare("SELECT COUNT(*) n FROM usage_events WHERE reference_id='atomic-scan'").get().n,1);assert.equal(shim.sqlite.prepare('SELECT scan_credits FROM workspaces WHERE id=?').get(workspace.id).scan_credits,before-1);
});
test('a cancelled subscription cannot be resurrected by a duplicated or older active event',async()=>{
 const event={id:'evt_deleted_1',created:1000,type:'customer.subscription.deleted',data:{object:{id:'sub_integrity',status:'canceled',metadata:{workspace_id:workspace.id,plan:'agency'}}}};
 await applyStripeEvent(JSON.stringify(event));await applyStripeEvent(JSON.stringify(event));
 process.env.STRIPE_SECRET_KEY='controlled-key';const original=globalThis.fetch;globalThis.fetch=async()=>Response.json({id:'sub_integrity',status:'active',metadata:{workspace_id:workspace.id,plan:'agency'}});
 try{await applyStripeEvent(JSON.stringify({...event,id:'evt_old_1',created:999,type:'customer.subscription.updated'}));assert.equal(shim.sqlite.prepare('SELECT plan FROM workspaces WHERE id=?').get(workspace.id).plan,'trial');assert.equal(shim.sqlite.prepare("SELECT COUNT(*) n FROM stripe_event_inbox").get().n,2);}
 finally{globalThis.fetch=original;delete process.env.STRIPE_SECRET_KEY;}
 const unpaid={id:'evt_unpaid_1',created:1001,type:'checkout.session.completed',data:{object:{id:'cs_unpaid',payment_status:'unpaid',metadata:{product:'growth-os-scout',email:'synthetic@example.com'}}}};await applyStripeEvent(JSON.stringify(unpaid));assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM product_licenses').get().n,0);
 process.env.STRIPE_WEBHOOK_SECRET='controlled';await assert.rejects(verifyWebhook('{}','t=NaN,v1=1234'));delete process.env.STRIPE_WEBHOOK_SECRET;
});
test('draft previews authorize workspace and assigned business before reading storage',async()=>{
 shim.sqlite.prepare("INSERT INTO website_revisions(id,business_id,strategy_id,revision,status,artifact_key,page_count,checks_json,created_at) VALUES('draft-integrity','integrity_business','strategy',1,'draft','private-key',1,'[]',?)").run(at);
 let reads=0;testBindings.BUCKET={get:async()=>{reads++;return {text:async()=>'<h1>Private</h1>',httpMetadata:{contentType:'text/html'}};}};
 try{
  let response=await preview.GET(new Request('http://localhost/api/site/draft-integrity'),{params:Promise.resolve({revisionId:'draft-integrity'})});assert.equal(response.status,200);assert.equal(reads,1);
  process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='other@growth-os.local';response=await preview.GET(new Request('http://localhost/api/site/draft-integrity'),{params:Promise.resolve({revisionId:'draft-integrity'})});assert.equal(response.status,403);assert.equal(reads,1);
 }finally{process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='integrity@growth-os.local';delete testBindings.BUCKET;}
});
test('agency snapshot with 106 businesses uses D1-safe read statements',async()=>{
 for(let i=0;i<105;i++)business('agency-'+i);
 const before=shim.calls.bindCounts.length,snapshot=await getWorkspaceSnapshot('integrity@growth-os.local');assert.equal(snapshot.businesses.length,106);assert.ok(shim.calls.bindCounts.slice(before).every(n=>n<=100));
});
