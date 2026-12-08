import {createHttpFixture,call,refOf,samplePath,api,policy,port,contract,addCredential,ROUTE_FILES} from './http.mjs';
import {nodeFor,planOf,activity,commands,host} from '../engine-host-port/fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const count=(f,table)=>f.shim.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
const engineRows=(f)=>['engine_command_approvals','engine_runs','engine_artifacts','engine_budget_reservations'].map(table=>count(f,table));

test('a request without exactly one live Bearer credential is refused before the host is reached',async()=>{
  const f=await createHttpFixture();
  const none=await call(null,'GET','/api/v1/engine');
  assert.equal(none.status,401);
  assert.equal(none.error.code,'missing_api_key');
  const malformed=await call(null,'GET','/api/v1/engine/scope',{headers:{authorization:'Bearer not-a-real-token'}});
  assert.equal(malformed.status,401);
  assert.equal(malformed.error.code,'invalid_api_key');
  const wrongSecret=await call(null,'GET','/api/v1/engine',{headers:{authorization:'Bearer '+f.alpha.token.replace(/[^.]+$/,'x'.repeat(43))}});
  assert.equal(wrongSecret.status,401);
  const two=await call(null,'GET','/api/v1/engine',{headers:[['authorization','Bearer '+f.alpha.token],['authorization','Bearer '+f.beta.token]]});
  assert.equal(two.status,401,'two credentials are not one');
  const revoked=await addCredential(f.shim,{id:'pak_alpha-revoked',workspaceId:'ws-alpha',status:'revoked'});
  const expired=await addCredential(f.shim,{id:'pak_alpha-expired',workspaceId:'ws-alpha',expiresAt:'2020-01-01T00:00:00.000Z'});
  for(const credential of [revoked,expired]){
    assert.equal((await call(credential,'GET','/api/v1/engine')).status,401,credential.id);
    assert.equal((await call(credential,'POST','/api/v1/engine/events',{body:{...refOf(f.alpha.ref),type:'probe.dead',data:{}}})).status,401,credential.id);
  }
  const unsignedSyntax=await call(null,'POST','/api/v1/engine/events',{body:{type:'probe.none',data:{}},headers:{authorization:'Bearer nope'}});
  assert.equal(unsignedSyntax.status,401);
  assert.equal(activity(f).length,0,'nothing reached the activity log');
});

test('the host confirms the credential again and refuses a principal the wrapper did not resolve from the same header',async()=>{
  const f=await createHttpFixture();
  const request=new Request('https://growth.test/api/v1/engine',{headers:{authorization:'Bearer '+f.alpha.token}});
  await assert.rejects(api.engineManifest(request,{credentialId:'pak_beta-member',workspaceId:'ws-beta'}),(error)=>error.status===401&&error.code==='engine_unauthenticated');
  await assert.rejects(api.engineScope(request,{credentialId:'pak_alpha-member',workspaceId:'ws-beta'}),(error)=>error.status===401&&error.code==='engine_unauthenticated');
});

test('writes must be signed once over the exact body, carry an operation key and be JSON within the size bound',async()=>{
  const f=await createHttpFixture();
  const body={...refOf(f.alpha.ref),type:'probe.signed',data:{n:1}};
  const unsigned=await call(f.alpha,'POST','/api/v1/engine/events',{body,sign:false});
  assert.equal(unsigned.status,401);
  assert.equal(unsigned.error.code,'invalid_request_signature');
  const nonce=randomUUID();
  assert.equal((await call(f.alpha,'POST','/api/v1/engine/events',{body,nonce})).status,201);
  const replayed=await call(f.alpha,'POST','/api/v1/engine/events',{body,nonce});
  assert.equal(replayed.status,409);
  assert.equal(replayed.error.code,'replayed_request');

  // A signature made for one body does not cover another.
  const timestamp=String(Math.floor(Date.now()/1000)),other=randomUUID();
  const {secret}=contract.parsePublicApiCredentialToken(f.alpha.token);
  const signature=await contract.signPublicApiRequest({secret,timestamp,nonce:other,method:'POST',pathWithQuery:'/api/v1/engine/events',body:JSON.stringify(body)});
  const tampered=await call(f.alpha,'POST','/api/v1/engine/events',{body:{...body,data:{n:2}},sign:false,
    headers:{'x-growthos-timestamp':timestamp,'x-growthos-nonce':other,'x-growthos-signature':signature}});
  assert.equal(tampered.status,401);
  assert.equal(tampered.error.code,'invalid_request_signature');
  const stale=await call(f.alpha,'POST','/api/v1/engine/events',{body,timestamp:String(Math.floor(Date.now()/1000)-3_600)});
  assert.equal(stale.status,401);

  const noKey=await call(f.alpha,'POST','/api/v1/engine/events',{body,idempotencyKey:null});
  assert.equal(noKey.status,400);
  assert.equal(noKey.error.code,'missing_idempotency_key');
  assert.equal((await call(f.alpha,'POST','/api/v1/engine/events',{body,headers:{'content-type':'text/plain'}})).status,415);
  assert.equal((await call(f.alpha,'POST','/api/v1/engine/events',{body:'[1,2]'})).status,400);
  const oversize=await call(f.alpha,'POST','/api/v1/engine/events',{body:{...body,data:{pad:'x'.repeat(270_000)}}});
  assert.equal(oversize.status,413);
  assert.equal(activity(f).filter(entry=>entry.action==='engine.probe.signed').length,1,'only the one valid request was recorded');
});

test('a read-only credential reads but cannot write, and fields naming an actor, tenant or permissions change nothing',async()=>{
  const f=await createHttpFixture();
  const ref=refOf(f.alpha.ref);
  const reader=await addCredential(f.shim,{id:'pak_alpha-reader',workspaceId:'ws-alpha',scopes:['actions:read']});
  const scope=await call(reader,'GET','/api/v1/engine/scope',{query:{...ref,actorId:'owner@alpha.test',tenantId:'ws-beta',permissions:'admin,approve',autonomyLevel:'5'}});
  assert.equal(scope.status,200);
  assert.equal(scope.data.actorId,'api:pak_alpha-reader');
  assert.equal(scope.data.tenantId,'ws-alpha');
  assert.deepEqual(scope.data.permissions,['read']);
  const write=await call(reader,'POST','/api/v1/engine/events',{body:{...ref,type:'probe.reader',data:{}}});
  assert.equal(write.status,403);
  assert.equal(write.error.code,'insufficient_scope');
  const operate=await call(reader,'GET','/api/v1/engine/authorize',{query:{...ref,commandId:commands.write.id,commandVersion:'1.0.0',risk:'writes-data',
    permissions:'operate',requiresApproval:'true',inputDigest:'d'.repeat(64)}});
  assert.equal(operate.data.decision,'deny');

  // The writing credential's forged fields are ignored too: the record carries the credential's own actor.
  const forged=await call(f.alpha,'POST','/api/v1/engine/events',{body:{...ref,type:'probe.forged',data:{n:1},actorId:'owner@alpha.test',tenantId:'ws-beta',permissions:['admin']}});
  assert.equal(forged.status,201);
  const last=activity(f).at(-1);
  assert.equal(last.action,'engine.probe.forged');
  assert.equal(last.actor,'api:pak_alpha-member');
  assert.equal(activity(f,'ws-beta').length,0);

  // Permissions come from the credential's scopes: an admin command can be neither approved nor run.
  const privileged=await call(f.alpha,'POST','/api/v1/engine/approvals',{body:{...ref,command:commands.privileged,inputDigest:'d'.repeat(64),expiresAt:new Date(Date.now()+3_600_000).toISOString()}});
  assert.equal(privileged.status,403);
  assert.equal(privileged.error.code,'engine_scope_denied');
  const unapproved=await call(f.alpha,'POST','/api/v1/engine/runs',{body:{...ref,plan:await planOf([await nodeFor(commands.write,{page:'/x'})]),idempotencyKey:'unapproved-1'}});
  assert.equal(unapproved.status,403);
  assert.equal(unapproved.error.code,'engine_scope_denied');
  assert.deepEqual(engineRows(f),[0,0,0,0]);
});

test("another workspace, an unknown business and a business outside the credential are refused",async()=>{
  const f=await createHttpFixture();
  const other=await call(f.alpha,'GET','/api/v1/engine/scope',{query:refOf(f.beta.ref)});
  assert.equal(other.status,403);
  assert.equal(other.error.code,'engine_scope_denied');
  const unknown=await call(f.alpha,'GET','/api/v1/engine/scope',{query:{workspaceId:'ws-alpha',businessId:'biz_nowhere'}});
  assert.equal(unknown.status,403);
  assert.equal(unknown.error.code,'engine_scope_denied');
  const crossWrite=await call(f.alpha,'POST','/api/v1/engine/events',{body:{...refOf(f.beta.ref),type:'probe.cross',data:{}}});
  assert.equal(crossWrite.status,403);
  assert.equal(crossWrite.error.code,'engine_scope_denied');

  const dental=await addCredential(f.shim,{id:'pak_alpha-dental',workspaceId:'ws-alpha',businesses:['biz_dental']});
  assert.equal((await call(dental,'GET','/api/v1/engine/scope',{query:refOf(f.alpha.otherBusinessRef)})).status,200);
  const bakery=await call(dental,'GET','/api/v1/engine/scope',{query:refOf(f.alpha.ref)});
  assert.equal(bakery.status,403);
  assert.equal(bakery.error.code,'business_scope_denied');
  const wideRead=await call(dental,'GET','/api/v1/engine/scope',{query:{workspaceId:'ws-alpha'}});
  assert.equal(wideRead.status,403,'a business-limited credential must name its business');
  assert.equal(wideRead.error.code,'engine_scope_denied');
  const wideWrite=await call(dental,'POST','/api/v1/engine/events',{body:{workspaceId:'ws-alpha',type:'probe.wide',data:{}}});
  assert.equal(wideWrite.status,403);
  assert.equal(wideWrite.error.code,'workspace_scope_denied');
  assert.equal(activity(f).length,0);
});

test('runs, artifacts and approvals are found only in their own scope, and approvals only by the credential that asked',async()=>{
  const f=await createHttpFixture();
  const alphaRef=refOf(f.alpha.ref),betaRef=refOf(f.beta.ref);
  const run=(await call(f.alpha,'POST','/api/v1/engine/runs',{body:{...alphaRef,plan:await planOf([await nodeFor(commands.read,{page:'/private'})]),idempotencyKey:'private-run-1'}})).data;
  const artifact=(await call(f.alpha,'POST','/api/v1/engine/artifacts',{body:{...alphaRef,kind:'test',mediaType:'application/json',content:'{"secret":1}'}})).data;
  const approval=(await call(f.alpha,'POST','/api/v1/engine/approvals',{body:{...alphaRef,command:commands.write,inputDigest:await port.digestOf({text:'private'}),
    expiresAt:new Date(Date.now()+3_600_000).toISOString()}})).data;
  assert.ok(run.runId&&artifact.artifactId&&approval.approvalId);

  for(const path of ['/api/v1/engine/runs/'+run.runId,'/api/v1/engine/artifacts/'+artifact.artifactId,'/api/v1/engine/approvals/'+approval.approvalId]){
    const inOwnScope=await call(f.beta,'GET',path,{query:betaRef});
    assert.equal(inOwnScope.status,404,path);
    assert.equal(inOwnScope.error.code,'engine_not_found');
    const naming=await call(f.beta,'GET',path,{query:alphaRef});
    assert.equal(naming.status,403,path);
    assert.equal(naming.error.code,'engine_scope_denied');
  }
  assert.equal((await call(f.beta,'POST',`/api/v1/engine/runs/${run.runId}/cancel`,{body:betaRef})).status,404);
  const foreignRun=await call(f.beta,'POST','/api/v1/engine/events',{body:{...betaRef,type:'probe.cross',runId:run.runId,data:{}}});
  assert.equal(foreignRun.status,403);
  assert.equal(foreignRun.error.code,'engine_scope_denied');

  // The same business inside a delivery project is another scope.
  assert.equal((await call(f.alpha,'GET','/api/v1/engine/artifacts/'+artifact.artifactId,{query:{...alphaRef,projectId:'proj-alpha-site'}})).status,404);
  // Another credential of the workspace shares the scope's runs and artifacts, not this credential's approval requests.
  const colleague=await addCredential(f.shim,{id:'pak_alpha-colleague',workspaceId:'ws-alpha'});
  assert.equal((await call(colleague,'GET','/api/v1/engine/runs/'+run.runId,{query:alphaRef})).status,200);
  assert.equal((await call(colleague,'GET','/api/v1/engine/artifacts/'+artifact.artifactId,{query:alphaRef})).data.content,'{"secret":1}');
  assert.equal((await call(colleague,'GET','/api/v1/engine/approvals/'+approval.approvalId,{query:alphaRef})).status,404);
  assert.equal((await call(f.alpha,'GET','/api/v1/engine/runs/'+run.runId,{query:alphaRef})).data.state,'queued','nothing was cancelled');
  assert.equal(activity(f,'ws-beta').length,0);
});

test('invalid input is refused with 400 before any effect, and the refusal is the stored result of its operation key',async()=>{
  const f=await createHttpFixture();
  const ref=refOf(f.alpha.ref);
  const tooLong={...ref,command:commands.write,inputDigest:'d'.repeat(64),expiresAt:new Date(Date.now()+host.MAX_APPROVAL_TTL_MS+60_000).toISOString()};
  const refused=await call(f.alpha,'POST','/api/v1/engine/approvals',{body:tooLong,idempotencyKey:'eng-too-long-1'});
  assert.equal(refused.status,400);
  assert.equal(refused.error.code,'engine_invalid_input');
  const retried=await call(f.alpha,'POST','/api/v1/engine/approvals',{body:tooLong,idempotencyKey:'eng-too-long-1'});
  assert.equal(retried.status,400);
  assert.equal(retried.headers.get('idempotent-replayed'),'true');

  const cases=[
    ['/api/v1/engine/approvals',{...ref,inputDigest:'d'.repeat(64),expiresAt:new Date(Date.now()+60_000).toISOString()}],
    ['/api/v1/engine/runs',{...ref,plan:await planOf([await nodeFor(commands.read,{a:1},{nodeId:'a',dependsOn:['b']}),await nodeFor(commands.read,{b:1},{nodeId:'b',dependsOn:['a']})]),idempotencyKey:'cycle-1'}],
    ['/api/v1/engine/runs',{...ref,idempotencyKey:'no-plan-1'}],
    ['/api/v1/engine/runs',{...ref,plan:await planOf([await nodeFor(commands.read,{c:1})]),idempotencyKey:'bad key with spaces'}],
    ['/api/v1/engine/artifacts',{...ref,kind:'site.brief',mediaType:'application/json',content:'not json'}],
    ['/api/v1/engine/artifacts',{...ref,kind:'site.brief',mediaType:'text/html',content:'{}'}],
    ['/api/v1/engine/events',{...ref,type:'bad type!',data:{}}],
    ['/api/v1/engine/events',{...ref,type:'probe.list',data:[1,2]}],
    ['/api/v1/engine/events',{...ref,type:'probe.run',runId:42,data:{}}],
    ['/api/v1/engine/events',{workspaceId:'ws-alpha',businessId:42,type:'probe.number',data:{}}],
  ];
  for(const [path,body] of cases){
    const result=await call(f.alpha,'POST',path,{body});
    assert.equal(result.status,400,`${path} ${JSON.stringify(body).slice(0,120)}`);
    assert.equal(result.error.code,'engine_invalid_input');
  }
  // A malformed estimate is a refusal the port defines, never a reservation; a JSON null is not zero.
  for(const estimate of [{costUsd:'0.4',commandId:'web.page.update'},{costUsd:null,commandId:'web.page.update'},{costUsd:0.1,commandId:'web.page.update',reservationKey:null}]){
    const decision=(await call(f.alpha,'POST','/api/v1/engine/reservations',{body:{...ref,...estimate}})).data;
    assert.equal(decision.allowed,false,JSON.stringify(estimate));
  }
  assert.deepEqual(engineRows(f),[0,0,0,0]);
  assert.equal(activity(f).length,0);

  // A run key reused for a different plan is a conflict, not a second run.
  const first=await call(f.alpha,'POST','/api/v1/engine/runs',{body:{...ref,plan:await planOf([await nodeFor(commands.read,{n:1})]),idempotencyKey:'reused-1'}});
  assert.equal(first.status,200);
  const conflict=await call(f.alpha,'POST','/api/v1/engine/runs',{body:{...ref,plan:await planOf([await nodeFor(commands.read,{n:2})]),idempotencyKey:'reused-1'}});
  assert.equal(conflict.status,409);
  assert.equal(conflict.error.code,'engine_conflict');
  assert.equal(count(f,'engine_runs'),1);
});

test('an unexpected failure after a write starts keeps its outcome unknown instead of inventing a result',async()=>{
  const f=await createHttpFixture();
  const body={...refOf(f.alpha.ref),type:'probe.unknown',data:{n:1}};
  const original=host.GrowthfinalEngineHost.prototype.appendEvent;
  host.GrowthfinalEngineHost.prototype.appendEvent=async function(){throw new Error('storage became unavailable mid-write');};
  try{
    const failed=await call(f.alpha,'POST','/api/v1/engine/events',{body,idempotencyKey:'eng-unknown-1'});
    assert.equal(failed.status,503);
    assert.equal(failed.error.code,'operation_review_required');
    assert.ok(!failed.text.includes('storage became unavailable'),'the internal message is not returned');
  }finally{
    host.GrowthfinalEngineHost.prototype.appendEvent=original;
  }
  const retried=await call(f.alpha,'POST','/api/v1/engine/events',{body,idempotencyKey:'eng-unknown-1'});
  assert.equal(retried.status,409,'the same key is not run a second time');
  assert.equal(retried.error.code,'operation_review_required');

  const plain=new Error('disk full');
  assert.equal(api.engineApiError(plain),plain);
  for(const [code,status] of [['unauthenticated',401],['scope_denied',403],['conflict',409]]){
    const typed=api.engineApiError(new port.HostAccessError(code,'refused'));
    assert.equal(typed.status,status);
    assert.equal(typed.code,'engine_'+code);
  }
  const input=api.engineApiError(new host.EngineHostInputError('bad input'));
  assert.equal(input.status,400);
  assert.equal(input.code,'engine_invalid_input');
});

test('no route decides approvals, opens secrets or runs plans; anything outside the twelve routes needs a person',async()=>{
  const at=(method,path)=>policy.requestAuthPolicy(new Request('https://growth.test'+path,{method}));
  for(const [method,path] of [
    ['POST','/api/v1/engine/approvals/eap_1/decide'],['POST','/api/v1/engine/approvals/eap_1/approve'],['PUT','/api/v1/engine/approvals/eap_1'],
    ['GET','/api/v1/engine/secrets/ai:openai'],['GET','/api/v1/engine/secrets/ai%3aopenai'],['POST','/api/v1/engine/runs/ern_1/execute'],
    ['POST','/api/v1/engine/runs/ern_1/lease'],['GET','/api/v1/engine/runs'],['GET','/api/v1/engine/events'],['POST','/api/v1/engine/scope'],
    ['POST','/api/v1/engine'],['DELETE','/api/v1/engine/artifacts/eart_1'],['PATCH','/api/v1/engine/runs/ern_1'],
    ['POST','/api/v1/engine/runs/ern_1/cancel/'],['GET','/api/v1/engine//scope'],['POST','/api/v1/engine/runs/%2e%2e/cancel'],
    ['GET','/api/v1/engine/runs/ern_1/cancel'],['GET','/api/v1/engine/budget'],['POST','/api/v1/engine/budgets'],
  ]) assert.equal(at(method,path),'workspace',`${method} ${path}`);

  // The route files on disk are exactly the twelve, and each serves only its declared method.
  const root=fileURLToPath(new URL('../../../app/api/v1/engine/',import.meta.url));
  const onDisk=readdirSync(root,{recursive:true}).map(name=>String(name).replaceAll('\\','/')).filter(name=>name.endsWith('route.ts')).sort();
  assert.deepEqual(onDisk,ROUTE_FILES.map(route=>route.file).sort());
  for(const route of api.ENGINE_ROUTES){
    const served=ROUTE_FILES.find(candidate=>candidate.pattern.test(samplePath(route.path)));
    const methods=['GET','HEAD','POST','PUT','PATCH','DELETE','OPTIONS'].filter(method=>typeof served.module[method]==='function');
    assert.deepEqual(methods,[route.method],route.path);
  }
  assert.equal(api.ENGINE_ROUTES.length,12);
  assert.ok(!api.ENGINE_ROUTES.some(route=>/decide|secret|execute|lease/.test(route.path)));
});
