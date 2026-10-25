import './helpers/alias-loader.mjs';import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';import {createD1Shim} from './helpers/d1-shim.mjs';import {configureTestDb} from './helpers/stub-db.mjs';
const {outcomeRequest}=await import('../client-runtime-adapters/overlays/node/src/lib/growth-outcomes.ts');
const {verifyPublicApiRequestSignature}=await import('../lib/public-api-contract.ts');
test('client bridge signs the existing API contract and excludes customer PII',async()=>{
 const secret='controlled-signing-secret-with-enough-characters',token='gos_test.synthetic.'+secret,order={id:'controlled-order',type:'pickup',createdAt:new Date(),paidAt:new Date(),total:25,customerName:'MUST_NOT_LEAVE_CLIENT',phone:'PRIVATE_PHONE',email:'PRIVATE_EMAIL',address:'PRIVATE_ADDRESS'};
 const request=outcomeRequest(order,'paid',{origin:'https://growth.example',token,businessId:'scoped-business',currency:'EUR'}),h=request.headers;
 assert.equal((await verifyPublicApiRequestSignature({secret,suppliedSignature:h['x-growthos-signature'],timestamp:h['x-growthos-timestamp'],nonce:h['x-growthos-nonce'],method:'POST',pathWithQuery:'/api/v1/outcomes',body:request.body})).valid,true);
 assert.doesNotMatch(request.body,/MUST_NOT|PRIVATE_/);assert.equal(JSON.parse(request.body).receipt.event_type,'sale.recorded');assert.equal(JSON.parse(request.body).receipt.association,'unattributed');
 assert.equal(outcomeRequest(order,'paid',{origin:'https://growth.example',token,businessId:'scoped-business',currency:'EUR'}).headers['Idempotency-Key'],h['Idempotency-Key']);
});
test('actual scoped API accepts one authorized outcome and rejects a foreign business',async()=>{
 const shim=createD1Shim();for(const name of readdirSync(new URL('../drizzle/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort())shim.exec(readFileSync(new URL('../drizzle/'+name,import.meta.url),'utf8'));configureTestDb(shim);
 process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='outcome-bridge@growth-os.local';process.env.GROWTH_OS_REQUIRE_AUTH='false';process.env.GROWTH_OS_PUBLIC_API_KEY_PEPPER='controlled-pepper-for-test-fixture-32';
 const {ensureWorkspaceIdentity}=await import('../lib/product-data.ts'),workspace=await ensureWorkspaceIdentity(process.env.GROWTH_OS_LOCAL_OWNER_EMAIL),at=new Date().toISOString();
 for(const id of ['biz_bridge-0001','biz_foreign-0001'])shim.sqlite.prepare("INSERT INTO businesses(id,workspace_id,name,category,city,country,primary_goal,status,created_at,updated_at) VALUES(?,?,?,'restaurant','Vilnius','Lithuania','sales','ready',?,?)").run(id,workspace.id,id,at,at);
 const {createPublicApiCredential}=await import('../lib/public-api-runtime.ts'),credential=await createPublicApiCredential({ownerEmail:workspace.ownerEmail,actor:workspace.ownerEmail,name:'Controlled bridge',mode:'live',scopes:['outcomes:write'],businessScope:['biz_bridge-0001']}),route=await import('../app/api/v1/outcomes/route.ts');
 const fixedOrder={id:'order-1',type:'pickup',createdAt:new Date(),paidAt:new Date(),total:25};
 const send=async businessId=>{const r=outcomeRequest(fixedOrder,'paid',{origin:'https://growth.example',token:credential.apiKey,businessId,currency:'EUR'});return route.POST(new Request(r.url,{method:'POST',body:r.body,headers:r.headers}));};
 let response=await send('biz_bridge-0001');assert.equal(response.status,201,await response.clone().text());response=await send('biz_bridge-0001');assert.ok([200,201].includes(response.status),await response.clone().text());assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM business_outcome_receipts').get().n,1);
 response=await send('biz_foreign-0001');assert.equal(response.status,403);assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM business_outcome_receipts').get().n,1);shim.sqlite.close();
});
