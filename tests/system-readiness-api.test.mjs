import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {configureTestDb} from './helpers/stub-db.mjs';
import {createD1Shim} from './helpers/d1-shim.mjs';
const shim=createD1Shim();for(const n of readdirSync(new URL('../drizzle/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())shim.exec(readFileSync(new URL('../drizzle/'+n,import.meta.url),'utf8'));configureTestDb(shim);
process.env.GROWTH_OS_LOCAL='true';process.env.GROWTH_OS_REQUIRE_AUTH='false';process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='setup-fixture@growth-os.local';
const {GET,POST}=await import('../app/api/system-readiness/route.ts');
const {ensureWorkspaceIdentity,createBusiness}=await import('../lib/product-data.ts');
const owner=process.env.GROWTH_OS_LOCAL_OWNER_EMAIL,workspace=await ensureWorkspaceIdentity(owner),businessId=await createBusiness(owner,'fixture',{name:'Setup fixture',category:'restaurant',city:'Kaunas',country:'Lithuania',website:'https://setup-fixture.example.com'});
// This authorization fixture starts with an already-confirmed business; identity discovery is tested separately.
shim.sqlite.prepare("UPDATE businesses SET status='active' WHERE id=?").run(businessId);
const read=(id='')=>GET(new Request('http://localhost/api/system-readiness?'+new URLSearchParams({businessId:id})));
const post=body=>POST(new Request('http://localhost/api/system-readiness',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));
const reviews=()=>shim.sqlite.prepare("SELECT * FROM activity_events WHERE action='system-setup-reviewed'").all();
test('actual admin route saves a scoped configuration receipt without external requests or secret output',async()=>{
 const original=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('Unexpected network dispatch');};process.env.DATAFORSEO_PASSWORD='secret-setup-sentinel';process.env.DATAFORSEO_LOGIN='private-setup-sentinel';
 try{const before=reviews().length,view=await read(businessId);assert.equal(view.status,200,await view.clone().text());assert.equal(reviews().length,before,'GET must not save review receipts');const response=await post({operation:'review-setup',businessId});assert.equal(response.status,200,await response.clone().text());const text=await response.text(),body=JSON.parse(text);assert.ok(body.receipt.id);assert.equal(body.report.business.id,businessId);assert.equal(reviews().length,before+1);assert.equal(reviews().at(-1).workspace_id,workspace.id);assert.equal(reviews().at(-1).business_id,businessId);assert.equal(JSON.parse(reviews().at(-1).detail).externalEffectsExecuted,0);assert.ok(!text.includes('setup-sentinel'));assert.equal(calls,0);assert.equal(response.headers.get('cache-control'),'no-store');}finally{globalThis.fetch=original;delete process.env.DATAFORSEO_PASSWORD;delete process.env.DATAFORSEO_LOGIN;}
});
test('actual admin route rejects foreign businesses, operation injection and unauthenticated callers',async()=>{
 const before=reviews().length;assert.equal((await read('foreign-business')).status,403);assert.equal((await post({operation:'execute-workflows'})).status,400);process.env.GROWTH_OS_REQUIRE_AUTH='true';try{assert.equal((await read()).status,403);}finally{process.env.GROWTH_OS_REQUIRE_AUTH='false';}assert.equal(reviews().length,before);
});
test('viewer and business-restricted administrator cannot access workspace configuration',async()=>{
 const at=new Date().toISOString();shim.sqlite.prepare("INSERT INTO workspace_members(id,workspace_id,email,role,business_scope_json,status,invited_by,created_at,updated_at) VALUES(?,?,?,'viewer','[\"*\"]','active','fixture',?,?)").run('setup_member',workspace.id,'setup-member@example.com',at,at);process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='setup-member@example.com';
 try{assert.equal((await read()).status,403);shim.sqlite.prepare("UPDATE workspace_members SET role='admin',business_scope_json=? WHERE id='setup_member'").run(JSON.stringify([businessId]));assert.equal((await read()).status,403);assert.equal((await post({operation:'review-setup',businessId})).status,403);}finally{process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=owner;}
});
