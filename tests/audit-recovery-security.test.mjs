import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {createD1Shim} from './helpers/d1-shim.mjs';
import {configureTestDb} from './helpers/stub-db.mjs';
import {readBoundedText, assertWorkspaceMutation, localRequestAllowed} from '../lib/request-boundary.ts';
import {localSessionCookie, hasLocalSession} from '../lib/local-session.ts';
import {testBindings} from './helpers/stub-workers-env.mjs';

let auditUnavailable = false, receiptUnavailable = false;
const shim = createD1Shim({failOn: ({sql}) => (auditUnavailable && /insert into ["]?public_api_audit_events/i.test(sql)) || (receiptUnavailable && /INSERT INTO public_api_receipt_outbox/i.test(sql))});
for (const file of readdirSync(new URL('../drizzle/', import.meta.url)).filter(x => x.endsWith('.sql')).sort()) shim.exec(readFileSync(new URL('../drizzle/' + file, import.meta.url), 'utf8'));
configureTestDb(shim);
process.env.GROWTH_OS_PUBLIC_API_KEY_PEPPER = 'synthetic-audit-pepper-at-least-32-chars';
const api = await import('../lib/public-api-runtime.ts');
const {processApiReceiptOutbox} = await import('../lib/public-api-receipts.ts');
const contract = await import('../lib/public-api-contract.ts');
const owner = 'audit-recovery@growth-os.local';
const key = await api.createPublicApiCredential({ownerEmail: owner, actor: owner, name: 'Synthetic recovery', mode: 'test', scopes: ['outcomes:write'], businessScope: ['*']});
const secret = contract.parsePublicApiCredentialToken(key.apiKey).secret;
const workspaceId = shim.sqlite.prepare('SELECT id FROM workspaces WHERE owner_email=?').get(owner).id;
async function request(operationKey, body = '{}') {
  const timestamp = String(Math.floor(Date.now()/1000)), nonce = crypto.randomUUID();
  const signature = await contract.signPublicApiRequest({secret, timestamp, nonce, method: 'POST', pathWithQuery: '/api/v1/outcomes', body});
  return new Request('https://api.example/api/v1/outcomes', {method: 'POST', headers: {'Content-Type':'application/json', Authorization: 'Bearer ' + key.apiKey, 'Idempotency-Key': operationKey, 'x-growthos-timestamp':timestamp, 'x-growthos-nonce':nonce, 'x-growthos-signature':signature}, body});
}
const mutate = async (operationKey, handler) => api.withPublicApiMutation({request: await request(operationKey), requiredScope: 'outcomes:write', handler});

test('audit failure preserves a committed success, replay and durable delivery debt', async () => {
  let effects = 0; auditUnavailable = true;
  try {
    const first = await mutate('audit-failure-0001', async () => ({data: {effect: ++effects}, status:201}));
    assert.equal(first.status,201); const body = await first.text();
    const replay = await mutate('audit-failure-0001', async () => {throw Error('Must not execute again');});
    assert.equal(replay.status,201); assert.equal(await replay.text(),body); assert.equal(replay.headers.get('Idempotent-Replayed'),'true'); assert.equal(effects,1);
    assert.equal(shim.sqlite.prepare("SELECT state FROM public_api_receipt_outbox LIMIT 1").get().state,'pending');
  } finally {auditUnavailable=false;}
  shim.sqlite.prepare("UPDATE public_api_receipt_outbox SET next_attempt_at='2020-01-01'").run();
  await processApiReceiptOutbox(25,workspaceId);
  assert.equal(shim.sqlite.prepare("SELECT state FROM public_api_receipt_outbox LIMIT 1").get().state,'complete');
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) n FROM public_api_audit_events WHERE outcome=?').get('succeeded').n,1);
});
test('response receipt and audit intent roll back together; ambiguous effect cannot be repeated',async()=>{
  let effects=0;receiptUnavailable=true;
  try{const result=await mutate('receipt-failure-0001',async()=>({data:{effect:++effects}}));assert.equal(result.status,503);assert.equal((await result.json()).error.code,'operation_review_required');}
  finally{receiptUnavailable=false;}
  const row=shim.sqlite.prepare('SELECT state,response_status FROM public_api_idempotency_records WHERE idempotency_key=?').get('receipt-failure-0001');assert.equal(row.state,'review-needed');assert.equal(row.response_status,null);
  const retry=await mutate('receipt-failure-0001',async()=>({data:++effects}));assert.equal(retry.status,409);assert.equal(effects,1);
});
test('stale processing is reviewable; an expired pre-execution acceptance can safely resume once',async()=>{
  let effects=0;
  const body='{}';
  const hash=await contract.publicApiRequestHash({credentialId:key.credential.id,method:'POST',pathWithQuery:'/api/v1/outcomes',body});
  const insert=shim.sqlite.prepare(`INSERT INTO public_api_idempotency_records(id,workspace_id,credential_id,idempotency_key,method,path,request_hash,state,expires_at,created_at,updated_at,lease_expires_at) VALUES(?,?,?,?,'POST','/api/v1/outcomes',?,?, '2020-01-01','2020-01-01','2020-01-01','2020-01-01')`);
  insert.run('stale-executing',workspaceId,key.credential.id,'stale-executing-0001',hash,'processing');
  const blocked=await mutate('stale-executing-0001',async()=>({data:++effects}));assert.equal(blocked.status,409);assert.equal((await blocked.json()).error.code,'operation_review_required');assert.equal(effects,0);
  insert.run('stale-accepted',workspaceId,key.credential.id,'stale-accepted-0001',hash,'accepted');
  const recovered=await mutate('stale-accepted-0001',async()=>({data:++effects}));assert.equal(recovered.status,200);
  const replay=await mutate('stale-accepted-0001',async()=>({data:++effects}));assert.equal(replay.status,200);assert.equal(effects,1);
  const state=await api.getPublicApiControlState(owner);assert.ok(state.recovery.some(row=>row.id==='stale-executing'&&row.state==='review-needed'));
});
test('two concurrent signed retries have one execution holder',async()=>{
  let effects=0;let release;const pending=new Promise(resolve=>release=resolve);let started;const entered=new Promise(resolve=>started=resolve);
  const first=mutate('concurrent-operation-0001',async()=>{effects++;started();await pending;return {data:effects};});await entered;
  const second=await mutate('concurrent-operation-0001',async()=>({data:++effects}));assert.equal(second.status,409);release();assert.equal((await first).status,200);assert.equal(effects,1);
});
test('explicit pre-effect validation remains a replayable 422 instead of an unknown outcome',async()=>{
  let calls=0;
  const first=await mutate('validation-error-0001',async()=>{calls++;throw new api.PublicApiError(422,'validation_error','A business name is required.');});assert.equal(first.status,422);
  const body=await first.text();const replay=await mutate('validation-error-0001',async()=>{calls++;return {data:'unreachable'};});assert.equal(replay.status,422);assert.equal(await replay.text(),body);assert.equal(calls,1);
});
test('a receipt worker killed at its last attempt becomes visible failed debt without retrying forever',async()=>{
  const at='2020-01-01';shim.sqlite.prepare(`INSERT INTO public_api_receipt_outbox(id,workspace_id,record_id,audit_json,state,attempts,next_attempt_at,lease_expires_at,created_at,updated_at) VALUES('exhausted-audit',?,'exhausted-record','{}','running',5,?,?,?,?)`).run(workspaceId,at,at,at,at);
  await processApiReceiptOutbox(25,workspaceId);const row=shim.sqlite.prepare("SELECT state,attempts FROM public_api_receipt_outbox WHERE id='exhausted-audit'").get();assert.equal(row.state,'failed');assert.equal(row.attempts,5);
  await processApiReceiptOutbox(25,workspaceId);assert.equal(shim.sqlite.prepare("SELECT attempts FROM public_api_receipt_outbox WHERE id='exhausted-audit'").get().attempts,5);
});
test('recovery counts remain accurate beyond one page and exclude healthy work and other tenants',async()=>{
  const before=await api.getApiRecoveryState(owner);
  const at=new Date().toISOString(),future=new Date(Date.now()+60000).toISOString();
  const insert=shim.sqlite.prepare(`INSERT INTO public_api_idempotency_records(id,workspace_id,credential_id,idempotency_key,method,path,request_hash,state,expires_at,created_at,updated_at,lease_expires_at) VALUES(?,?,?,?,'POST','/api/v1/outcomes','synthetic',?,?,?,?,?)`);
  for(let n=0;n<51;n++)insert.run('recovery-page-'+n,workspaceId,key.credential.id,'recovery-page-key-'+n,'review-needed',future,at,at,future);
  insert.run('recovery-healthy',workspaceId,key.credential.id,'recovery-healthy-key','processing',future,at,at,future);
  insert.run('recovery-foreign','other-workspace','other-credential','recovery-foreign-key','review-needed',future,at,at,future);
  const result=await api.getApiRecoveryState(owner);assert.equal(result.recoveryTotal,before.recoveryTotal+51);assert.equal(result.recovery.length,50);assert.ok(result.recovery.every(row=>!['recovery-healthy','recovery-foreign'].includes(row.id)));
});
test('stream size, timeout, encoding and disconnects return controlled errors before any handler',async()=>{
  const make=(stream,headers={})=>new Request('https://api.example/api/v1/outcomes',{method:'POST',body:stream,duplex:'half',headers});
  await assert.rejects(readBoundedText(make('abc',{'Content-Length':'9000'}),8),{code:'body_too_large'});
  await assert.rejects(readBoundedText(make(new ReadableStream({start(c){c.enqueue(new Uint8Array(5));c.enqueue(new Uint8Array(5));c.close();}})),8),{code:'body_too_large'});
  await assert.rejects(readBoundedText(make(new ReadableStream({start(){}})),8,10),{code:'body_timeout'});
  await assert.rejects(readBoundedText(make(new Uint8Array([255]))),{code:'invalid_encoding'});
  const broken=make(new ReadableStream({start(c){c.error(Error('private transport diagnostic'));}}));
  const headers=(await request('broken-body-0001')).headers;for(const [name,value]of headers)broken.headers.set(name,value);
  const result=await api.withPublicApiMutation({request:broken,requiredScope:'outcomes:write',handler:async()=>{throw Error('unreachable');}});assert.equal(result.status,400);assert.equal((await result.json()).error.code,'body_unreadable');
});
test('interactive workspace mutations reject hostile origins, hosts and simple content types',()=>{
  const make=headers=>new Request('http://127.0.0.1:4173/api/research-requests',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:'{}'});
  assert.doesNotThrow(()=>assertWorkspaceMutation(make({Origin:'http://127.0.0.1:4173'})));
  for(const headers of [{Origin:'https://attacker.example'},{Origin:'null'},{'Sec-Fetch-Site':'cross-site'},{Host:'evil.example'},{'Content-Type':'text/plain'}])assert.throws(()=>assertWorkspaceMutation(make(headers)));
  assert.equal(localRequestAllowed(make({}),name=>name==='GROWTH_OS_LOCAL'?'true':''),true);
  assert.equal(localRequestAllowed(new Request('https://public.example'),()=> 'true'),false);
});
test('local HttpOnly capability is origin bound, signed and absent from foreign requests',async()=>{
  const req=new Request('http://127.0.0.1:4173/app'),secret='synthetic-session-key-at-least-32';const cookie=await localSessionCookie(req,secret);
  assert.match(cookie,/HttpOnly; SameSite=Strict/);assert.equal(await hasLocalSession(new Request(req,{headers:{Cookie:cookie.split(';')[0]}}),secret),true);
  assert.equal(await hasLocalSession(new Request('http://127.0.0.1:4174/app',{headers:{Cookie:cookie.split(';')[0]}}),secret),false);
  assert.equal(await hasLocalSession(new Request(req,{headers:{Cookie:cookie.split(';')[0]}}),'wrong-key'),false);
});
test('AI endpoints reject hosted private targets and redirects without sending credentials',async()=>{
  const {assertAIEndpoint,runPrimaryAIText}=await import('../lib/ai-provider-connections.ts');
  const prior=process.env.GROWTH_OS_LOCAL;process.env.GROWTH_OS_LOCAL='false';
  try{for(const url of ['http://169.254.169.254/latest','http://127.0.0.1','http://[::1]','https://user:pass@provider.example/v1','https://private.example:8443/v1'])assert.throws(()=>assertAIEndpoint('custom',url));assert.throws(()=>assertAIEndpoint('openai','https://attacker.example/v1'));assert.throws(()=>assertAIEndpoint('ollama','http://127.0.0.1:11434'));}
  finally{process.env.GROWTH_OS_LOCAL=prior;}
  const original=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return new Response(null,{status:302,headers:{Location:'http://127.0.0.1'}});};
  try{await assert.rejects(runPrimaryAIText({providerId:'openai',providerLabel:'OpenAI',mode:'cloud',model:'synthetic',baseUrl:'https://api.openai.com/v1',authType:'bearer',apiKey:'synthetic'},'test','test',10),/redirects are blocked/);assert.equal(calls,1);}finally{globalThis.fetch=original;delete testBindings.AI_GATEWAY_FETCHER;}
});
test('same-second and reverse event delivery project the current Stripe state under one lease',async()=>{
  const {applyStripeEvent}=await import('../lib/billing.ts');const original=globalThis.fetch;
  process.env.STRIPE_SECRET_KEY='synthetic-no-live-provider';let plan='pro',calls=0;
  const event=(id,created=2000)=>JSON.stringify({id,created,type:'customer.subscription.updated',data:{object:{id:'sub_audit_recovery',metadata:{workspace_id:workspaceId}}}});
  globalThis.fetch=async()=>{calls++;return Response.json({id:'sub_audit_recovery',status:'active',metadata:{workspace_id:workspaceId,plan}});};
  try {
    await applyStripeEvent(event('evt_same_second_pro'));assert.equal(shim.sqlite.prepare('SELECT plan FROM workspaces WHERE id=?').get(workspaceId).plan,'pro');
    plan='agency';await applyStripeEvent(event('evt_same_second_agency'));assert.equal(shim.sqlite.prepare('SELECT plan FROM workspaces WHERE id=?').get(workspaceId).plan,'agency');
    await applyStripeEvent(event('evt_same_second_agency'));assert.equal(calls,2,'duplicate ID does not fetch or grant again');
    plan='starter';await applyStripeEvent(event('evt_delayed_old_snapshot',1000));assert.equal(shim.sqlite.prepare('SELECT plan FROM workspaces WHERE id=?').get(workspaceId).plan,'starter','a delayed notification retrieves current state');
    let release,entered;const gate=new Promise(r=>release=r),started=new Promise(r=>entered=r);
    globalThis.fetch=async()=>{entered();await gate;return Response.json({id:'sub_audit_recovery',status:'active',metadata:{workspace_id:workspaceId,plan:'agency'}});};
    const first=applyStripeEvent(event('evt_concurrent_first'));await started;await assert.rejects(applyStripeEvent(event('evt_concurrent_second')),/already running/);release();await first;
    globalThis.fetch=async()=>new Response(null,{status:503});await assert.rejects(applyStripeEvent(event('evt_provider_outage')),/reconciliation failed/);assert.equal(shim.sqlite.prepare("SELECT COUNT(*) n FROM stripe_event_inbox WHERE id='evt_provider_outage'").get().n,0);
    assert.equal(shim.sqlite.prepare('SELECT plan FROM workspaces WHERE id=?').get(workspaceId).plan,'agency');
  } finally{globalThis.fetch=original;delete process.env.STRIPE_SECRET_KEY;}
});
