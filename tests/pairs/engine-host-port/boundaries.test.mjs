import {createFixture,addCredential,scopeFor,nodeFor,planOf,approveWrite,succeeds,activity,rejectsWith,commands,host,port,vault,PEPPER,STAMP} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const later=(f,ms)=>new Date(f.now().getTime()+ms).toISOString();

test('credentials: a wrong secret, mode or pepper, revocation, expiry and ambiguous headers are refused',async()=>{
  const f=await createFixture();
  const otherSecret=f.alpha.token.replace(/\.[^.]+$/,'.'+'x'.repeat(43));
  await rejectsWith(f.host.resolvePrincipal({headers:{authorization:'Bearer '+otherSecret}}),'unauthenticated');
  await rejectsWith(f.host.resolvePrincipal({headers:{authorization:'Bearer '+f.alpha.token.replace('gos_live.','gos_test.')}}),'unauthenticated');
  await rejectsWith(f.host.resolvePrincipal({headers:{authorization:'Basic '+f.alpha.token}}),'unauthenticated');
  await rejectsWith(f.host.resolvePrincipal({headers:{authorization:'Bearer '+f.alpha.token,Authorization:'Bearer '+f.beta.token}}),'unauthenticated');
  await rejectsWith(f.host.resolvePrincipal(null),'unauthenticated');
  for(const credentialPepper of ['','another-pepper']){
    const other=new host.GrowthfinalEngineHost({db:f.shim,credentialPepper,openSecret:vault.decryptCredential,production:false});
    await rejectsWith(other.resolvePrincipal(f.alpha.request),'unauthenticated');
  }
  const revoked=await addCredential(f.shim,{id:'pak_alpha-revoked',workspaceId:'ws-alpha',status:'revoked'});
  await rejectsWith(f.host.resolvePrincipal(revoked.request),'unauthenticated');
  const expired=await addCredential(f.shim,{id:'pak_alpha-expired',workspaceId:'ws-alpha',expiresAt:new Date(Date.now()-1000).toISOString()});
  await rejectsWith(f.host.resolvePrincipal(expired.request),'unauthenticated');
  const rotating=await addCredential(f.shim,{id:'pak_alpha-rotating',workspaceId:'ws-alpha',status:'rotating'});
  assert.equal((await f.host.resolvePrincipal(rotating.request)).actorId,'api:pak_alpha-rotating','a rotating credential keeps working during its overlap');
  const constructorErrors=[()=>new host.GrowthfinalEngineHost({}),()=>new host.GrowthfinalEngineHost({db:f.shim,credentialPepper:PEPPER})];
  for(const make of constructorErrors) assert.throws(make);
});

test('a principal is only as good as its live credential: forged, foreign and revoked principals are refused',async()=>{
  const f=await createFixture();
  const principal=await f.host.resolvePrincipal(f.alpha.request);
  await rejectsWith(f.host.resolveScope({...principal,tenantId:'ws-beta'},f.beta.ref),'unauthenticated');
  await rejectsWith(f.host.resolveScope({...principal,actorId:'api:pak_nobody'},f.alpha.ref),'unauthenticated');
  await rejectsWith(f.host.resolveScope({...principal,actorId:'owner@alpha.test'},f.alpha.ref),'unauthenticated');
  const scope=await f.host.resolveScope(principal,f.alpha.ref);
  f.host.attachExecutor({executeNode:succeeds});
  const run=await f.host.enqueueWorkflow(scope,await planOf([await nodeFor(commands.read,{page:'/x'})]),'revoke-1');
  f.shim.sqlite.prepare("UPDATE public_api_credentials SET status='revoked' WHERE id='pak_alpha-member'").run();
  await rejectsWith(f.host.authorizeCommand(scope,commands.read,'d'.repeat(64)),'unauthenticated');
  await rejectsWith(f.host.executeRun(scope,run.runId),'unauthenticated');
  await rejectsWith(f.host.getSecret(scope,'ai:openai'),'unauthenticated');
  assert.equal(f.shim.sqlite.prepare('SELECT state FROM engine_runs WHERE id=?').get(run.runId).state,'queued','nothing ran for a revoked credential');
});

test('business-limited credentials, unknown businesses and foreign projects stay outside the scope',async()=>{
  const f=await createFixture();
  const dentalOnly=await addCredential(f.shim,{id:'pak_alpha-dental',workspaceId:'ws-alpha',businesses:['biz_dental']});
  const limited=await f.host.resolvePrincipal(dentalOnly.request);
  assert.equal((await f.host.resolveScope(limited,{workspaceId:'ws-alpha',businessId:'biz_dental'})).businessId,'biz_dental');
  await rejectsWith(f.host.resolveScope(limited,{workspaceId:'ws-alpha',businessId:'biz_bakery'}),'scope_denied');
  await rejectsWith(f.host.resolveScope(limited,{workspaceId:'ws-alpha'}),'scope_denied');
  const member=await f.host.resolvePrincipal(f.alpha.request);
  await rejectsWith(f.host.resolveScope(member,{workspaceId:'ws-alpha',businessId:'biz_garage'}),'scope_denied');
  await rejectsWith(f.host.resolveScope(member,{workspaceId:'ws-alpha',businessId:"biz_bakery' OR 1=1 --"}),'scope_denied');
  await rejectsWith(f.host.resolveScope(member,{...f.alpha.ref,projectId:'proj-beta-site'}),'scope_denied');
  await rejectsWith(f.host.resolveScope(member,{...f.alpha.ref,projectId:'no-such-project'}),'scope_denied');
  await rejectsWith(f.host.resolveScope(member,{workspaceId:''}),'scope_denied');
  const whole=await f.host.resolveScope(member,{workspaceId:'ws-alpha'});
  assert.equal(whole.businessId,undefined);assert.equal(whole.autonomyLevel,0);
});

test('autonomy is read from the business policy and clamped to the levels 0 to 5',async()=>{
  const f=await createFixture();
  f.shim.sqlite.prepare("INSERT INTO growth_policies (id,workspace_id,business_id,autonomy_level,created_at,updated_at) VALUES ('gp-bakery','ws-alpha','biz_bakery',9,?,?)").run(STAMP,STAMP);
  assert.equal((await scopeFor(f)).autonomyLevel,5);
  f.shim.sqlite.prepare("UPDATE growth_policies SET autonomy_level=-3 WHERE id='gp-bakery'").run();
  assert.equal((await scopeFor(f)).autonomyLevel,0);
  assert.equal((await scopeFor(f,'alpha',f.alpha.otherBusinessRef)).autonomyLevel,0,'no policy means no autonomy');
});

test('approval requests are bounded by expiry, digest, permissions and command shape',async()=>{
  const f=await createFixture();
  const scope=await scopeFor(f);
  const digest=await port.digestOf({t:1});
  await assert.rejects(f.host.requestApproval(scope,commands.write,digest,later(f,8*24*3_600_000)),/at most seven days/);
  await assert.rejects(f.host.requestApproval(scope,commands.write,digest,later(f,-1000)),/expire in the future/);
  await assert.rejects(f.host.requestApproval(scope,commands.write,digest,'not a date'),/expire in the future/);
  await assert.rejects(f.host.requestApproval(scope,commands.write,'abc',later(f,60_000)),/SHA-256/);
  await assert.rejects(f.host.requestApproval(scope,{...commands.write,risk:'world-ending'},digest,later(f,60_000)),/risk levels/);
  await rejectsWith(f.host.requestApproval(scope,commands.privileged,digest,later(f,60_000)),'scope_denied');
  const reader=await addCredential(f.shim,{id:'pak_alpha-reader',workspaceId:'ws-alpha',scopes:['actions:read']});
  const readerScope=await f.host.resolveScope(await f.host.resolvePrincipal(reader.request),f.alpha.ref);
  await rejectsWith(f.host.requestApproval(readerScope,commands.write,digest,later(f,60_000)),'scope_denied');
  assert.equal((await f.host.authorizeCommand(readerScope,commands.write,digest)).decision,'deny');
  assert.equal((await f.host.authorizeCommand(scope,commands.write,'not-a-digest')).decision,'deny');
  assert.equal((await f.host.authorizeCommand(scope,{...commands.read,version:''},digest)).decision,'deny');
  assert.equal((await f.host.authorizeCommand(scope,{...commands.read,requiresApproval:'no'},digest)).decision,'deny');
  assert.equal((await f.host.authorizeCommand(scope,{...commands.read,requiresApproval:true},digest)).decision,'approval-required','a read-only command can still demand approval');
  assert.equal(f.shim.sqlite.prepare('SELECT COUNT(*) AS n FROM engine_command_approvals').get().n,0);
});

test('an approval is decided once, before it expires, by someone other than the requester',async()=>{
  const f=await createFixture();
  const scope=await scopeFor(f);
  const request=await f.host.requestApproval(scope,commands.write,await port.digestOf({t:2}),later(f,60_000));
  await assert.rejects(f.host.decideApproval(request.approvalId,'maybe','owner@alpha.test'),/approved or rejected/);
  await rejectsWith(f.host.decideApproval('eap_missing','approved','owner@alpha.test'),'scope_denied');
  await rejectsWith(f.host.decideApproval(request.approvalId,'approved','API:PAK_ALPHA-MEMBER'),'scope_denied');
  await rejectsWith(f.host.decideApproval(request.approvalId,'approved',''),'scope_denied');
  await f.host.decideApproval(request.approvalId,'rejected','owner@alpha.test');
  await rejectsWith(f.host.decideApproval(request.approvalId,'approved','owner@alpha.test'),'conflict');

  const digest=await port.digestOf({t:3});
  const lapsing=await f.host.requestApproval(scope,commands.write,digest,later(f,60_000));
  f.advanceClock(61_000);
  await rejectsWith(f.host.decideApproval(lapsing.approvalId,'approved','owner@alpha.test'),'conflict');
  const renewed=await f.host.requestApproval(scope,commands.write,digest,later(f,60_000));
  assert.notEqual(renewed.approvalId,lapsing.approvalId);assert.equal(renewed.status,'pending');
  const other=await addCredential(f.shim,{id:'pak_alpha-second',workspaceId:'ws-alpha'});
  const otherScope=await f.host.resolveScope(await f.host.resolvePrincipal(other.request),f.alpha.ref);
  await f.host.decideApproval(renewed.approvalId,'approved','owner@alpha.test');
  assert.equal((await f.host.authorizeCommand(otherScope,commands.write,digest)).decision,'approval-required','an approval belongs to the credential that asked for it');
});

test('database guards keep decided approvals, run plans, finished runs and artifacts unchanged',async()=>{
  const f=await createFixture();
  const scope=await scopeFor(f);
  const sql=f.shim.sqlite;
  const {approvalId}=await approveWrite(f,scope,{t:4});
  assert.throws(()=>sql.prepare("UPDATE engine_command_approvals SET status='pending' WHERE id=?").run(approvalId),/decided once/);
  const pending=await f.host.requestApproval(scope,commands.write,await port.digestOf({t:5}),later(f,60_000));
  assert.throws(()=>sql.prepare('UPDATE engine_command_approvals SET input_digest=? WHERE id=?').run('e'.repeat(64),pending.approvalId),/never rebound/);
  assert.throws(()=>sql.prepare("UPDATE engine_command_approvals SET requested_by='api:pak_beta-member' WHERE id=?").run(pending.approvalId),/never rebound/);
  assert.throws(()=>sql.prepare('UPDATE engine_command_approvals SET expires_at=? WHERE id=?').run('2999-01-01T00:00:00.000Z',pending.approvalId),/never rebound/);
  f.host.attachExecutor({executeNode:succeeds});
  const run=await f.host.enqueueWorkflow(scope,await planOf([await nodeFor(commands.read,{page:'/t'})]),'guard-1');
  assert.throws(()=>sql.prepare("UPDATE engine_runs SET plan_json='{}' WHERE id=?").run(run.runId),/immutable/);
  await f.host.executeRun(scope,run.runId);
  assert.throws(()=>sql.prepare("UPDATE engine_runs SET state='queued' WHERE id=?").run(run.runId),/finished runs are final/);
  const artifact=await f.host.putArtifact(scope,{kind:'note',mediaType:'application/json',content:'{"a":1}'});
  assert.throws(()=>sql.prepare(`UPDATE engine_artifacts SET content='{"a":2}' WHERE id=?`).run(artifact.artifactId),/immutable/);
});

test('enqueue refuses unapproved writes, mismatched inputs, malformed plans and reused keys',async()=>{
  const f=await createFixture();
  const scope=await scopeFor(f);
  await rejectsWith(f.host.enqueueWorkflow(scope,await planOf([await nodeFor(commands.write,{page:'/w'})]),'w-1'),'scope_denied');
  const {approvalId}=await approveWrite(f,scope,{page:'/other'});
  await rejectsWith(f.host.enqueueWorkflow(scope,await planOf([await nodeFor(commands.write,{page:'/w'},{approvalId})]),'w-2'),'scope_denied');
  const tampered={...(await nodeFor(commands.read,{page:'/r'})),input:{page:'/elsewhere'}};
  await rejectsWith(f.host.enqueueWorkflow(scope,await planOf([tampered]),'w-3'),'scope_denied');
  const a=await nodeFor(commands.read,{n:1},{nodeId:'a',dependsOn:['b']});
  const b=await nodeFor(commands.read,{n:2},{nodeId:'b',dependsOn:['a']});
  await assert.rejects(f.host.enqueueWorkflow(scope,await planOf([a,b]),'w-4'),/cycle/);
  await assert.rejects(f.host.enqueueWorkflow(scope,await planOf([await nodeFor(commands.read,{n:6},{dependsOn:['ghost']})]),'w-4b'),/unknown node/);
  const many=await Promise.all(Array.from({length:51},(_,i)=>nodeFor(commands.read,{i},{nodeId:'n'+i})));
  await assert.rejects(f.host.enqueueWorkflow(scope,await planOf(many),'w-5'),/between 1 and 50/);
  await assert.rejects(f.host.enqueueWorkflow(scope,await planOf([]),'w-6'),/between 1 and 50/);
  const denied={...(await nodeFor(commands.read,{n:3})),authorization:{decision:'deny',reason:'no'}};
  await assert.rejects(f.host.enqueueWorkflow(scope,await planOf([denied]),'w-7'),/not authorised/);
  await assert.rejects(f.host.enqueueWorkflow(scope,await planOf([await nodeFor(commands.read,{n:4})]),'key with spaces'),/idempotency key/);
  await assert.rejects(f.host.enqueueWorkflow(scope,await planOf([await nodeFor(commands.read,{blob:'x'.repeat(300*1024)})]),'w-8'),/256 KB/);
  const shared=await planOf([await nodeFor(commands.read,{n:5})]);
  await f.host.enqueueWorkflow(scope,shared,'w-shared');
  await rejectsWith(f.host.enqueueWorkflow(await scopeFor(f,'alpha',f.alpha.otherBusinessRef),shared,'w-shared'),'conflict');
  assert.equal(f.shim.sqlite.prepare('SELECT COUNT(*) AS n FROM engine_runs').get().n,1);
});

test('execution checks the approval again, bounds node output and never runs a claimed run twice',async()=>{
  const f=await createFixture();
  const scope=await scopeFor(f);
  const {approvalId}=await approveWrite(f,scope,{page:'/late'},{ttlMs:60_000});
  const lapsing=await f.host.enqueueWorkflow(scope,await planOf([await nodeFor(commands.write,{page:'/late'},{approvalId})]),'late-1');
  await assert.rejects(f.host.executeRun(scope,lapsing.runId),/No workflow executor/);
  let calls=0;
  f.host.attachExecutor({executeNode:async(_scope,node)=>{calls+=1;return {nodeId:node.nodeId,status:'succeeded',output:{big:'y'.repeat(70*1024)},verification:[],latencyMs:0};}});
  f.advanceClock(61_000);
  const blocked=await f.host.executeRun(scope,lapsing.runId);
  assert.equal(blocked.state,'failed');assert.equal(calls,0);
  assert.equal(blocked.results[0].status,'blocked');assert.match(blocked.results[0].error,/expired or was withdrawn/);

  const big=await f.host.enqueueWorkflow(scope,await planOf([await nodeFor(commands.read,{page:'/big'})]),'big-1');
  const oversized=await f.host.executeRun(scope,big.runId);
  assert.equal(oversized.results[0].status,'failed');assert.match(oversized.results[0].error,/64 KB/);assert.equal(oversized.results[0].output,undefined);

  f.host.attachExecutor({executeNode:async(_scope,node)=>({nodeId:node.nodeId,status:'done!',verification:[],latencyMs:0})});
  const odd=await f.host.enqueueWorkflow(scope,await planOf([await nodeFor(commands.read,{page:'/odd'})]),'odd-1');
  assert.equal((await f.host.executeRun(scope,odd.runId)).results[0].status,'failed','an unknown status is a failure');

  const claimed=await f.host.enqueueWorkflow(scope,await planOf([await nodeFor(commands.read,{page:'/claimed'})]),'claimed-1');
  f.shim.sqlite.prepare("UPDATE engine_runs SET state='running',lease_token='lease_other' WHERE id=?").run(claimed.runId);
  let ran=false;
  f.host.attachExecutor({executeNode:async(scopeSeen,node)=>{ran=true;return succeeds(scopeSeen,node);}});
  assert.equal((await f.host.executeRun(scope,claimed.runId)).state,'running');
  assert.equal(ran,false,'another worker holds the lease');
  assert.throws(()=>f.host.attachExecutor({}),/executeNode/);
});

test('a run cancelled while it executes stops before the next node and stays cancelled',async()=>{
  const f=await createFixture();
  const scope=await scopeFor(f);
  const first=await nodeFor(commands.read,{step:1},{nodeId:'first'});
  const second=await nodeFor(commands.read,{step:2},{nodeId:'second',dependsOn:['first']});
  const run=await f.host.enqueueWorkflow(scope,await planOf([first,second]),'cancel-mid-1');
  const calls=[];
  f.host.attachExecutor({executeNode:async(scopeSeen,node)=>{calls.push(node.nodeId);await f.host.cancelWorkflow(scope,run.runId);return succeeds(scopeSeen,node);}});
  const result=await f.host.executeRun(scope,run.runId);
  assert.equal(result.state,'cancelled');
  assert.deepEqual(calls,['first']);
  const actions=activity(f).map(event=>event.action);
  assert.ok(actions.includes('engine.run.cancelled'));
  assert.ok(!actions.includes('engine.run.succeeded')&&!actions.includes('engine.run.failed'));
});

test('budget checks refuse bad estimates, a missing budget and reservation keys reused elsewhere',async()=>{
  const f=await createFixture();
  const scope=await scopeFor(f);
  for(const costUsd of [-1,Number.NaN,Number.POSITIVE_INFINITY,100_001])
    assert.match((await f.host.checkBudget(scope,{costUsd,commandId:commands.write.id})).reason,/non-negative amount/);
  assert.equal((await f.host.checkBudget(scope,{costUsd:0.1,commandId:''})).allowed,false);
  assert.equal((await f.host.checkBudget(scope,{costUsd:0.1,commandId:commands.write.id,reservationKey:'has space'})).allowed,false);
  assert.equal((await f.host.checkBudget(scope,{costUsd:0.1,commandId:commands.write.id,reservationKey:'shared-key'})).allowed,true);
  const elsewhere=await f.host.checkBudget(await scopeFor(f,'alpha',f.alpha.otherBusinessRef),{costUsd:0.1,commandId:commands.write.id,reservationKey:'shared-key'});
  assert.equal(elsewhere.allowed,false);assert.match(elsewhere.reason,/different command, amount or scope/);
  assert.equal((await f.host.checkBudget(await scopeFor(f,'beta'),{costUsd:0.1,commandId:commands.write.id,reservationKey:'shared-key'})).allowed,true,'reservation keys are per workspace');

  f.shim.sqlite.prepare("DELETE FROM engine_budgets WHERE workspace_id='ws-alpha'").run();
  assert.match((await f.host.checkBudget(scope,{costUsd:0.01,commandId:commands.write.id})).reason,/No engine budget/);
  assert.equal((await f.host.checkBudget(scope,{costUsd:0,commandId:commands.read.id})).allowed,true,'free commands need no budget');
  await assert.rejects(host.setEngineBudget(f.shim,{workspaceId:'ws-alpha',perRunUsd:5,monthlyTotalUsd:1,updatedBy:'owner@alpha.test'}),/cannot exceed/);
  await assert.rejects(host.setEngineBudget(f.shim,{workspaceId:'ws-alpha',perRunUsd:-1,monthlyTotalUsd:1,updatedBy:'owner@alpha.test'}),/between 0 and 100,000/);
  await assert.rejects(host.setEngineBudget(f.shim,{workspaceId:'',perRunUsd:1,monthlyTotalUsd:1,updatedBy:'owner@alpha.test'}),/workspace is required/);
});

test('artifacts must be bounded JSON, and an altered artifact fails its integrity check',async()=>{
  const f=await createFixture();
  const scope=await scopeFor(f);
  await assert.rejects(f.host.putArtifact(scope,{kind:'note',mediaType:'text/plain',content:'{}'}),/application\/json/);
  await assert.rejects(f.host.putArtifact(scope,{kind:'note',mediaType:'application/json',content:'not json'}),/valid JSON/);
  await assert.rejects(f.host.putArtifact(scope,{kind:'bad kind!',mediaType:'application/json',content:'{}'}),/artifact kind/);
  await assert.rejects(f.host.putArtifact(scope,{kind:'note',mediaType:'application/json',content:{a:1}}),/content is text/);
  await assert.rejects(f.host.putArtifact(scope,{kind:'note',mediaType:'application/json',content:JSON.stringify({x:'z'.repeat(256*1024)})}),/256 KB/);
  assert.equal(f.shim.sqlite.prepare('SELECT COUNT(*) AS n FROM engine_artifacts').get().n,0);
  const ref=await f.host.putArtifact(scope,{kind:'note',mediaType:'application/json',content:'{"a":1}'});
  // Someone with direct database access first removes the guard, then edits the content.
  f.shim.sqlite.exec('DROP TRIGGER engine_artifacts_no_update');
  f.shim.sqlite.prepare(`UPDATE engine_artifacts SET content='{"a":2}' WHERE id=?`).run(ref.artifactId);
  await assert.rejects(f.host.getArtifact(scope,ref.artifactId),/integrity check/);
  assert.equal(await f.host.getArtifact(scope,'../../etc/passwd'),null);
});

test('events are bounded objects tied only to runs in the same scope',async()=>{
  const f=await createFixture();
  const alpha=await scopeFor(f);
  const beta=await scopeFor(f,'beta');
  const betaRun=await f.host.enqueueWorkflow(beta,await planOf([await nodeFor(commands.read,{n:1})]),'beta-run');
  await rejectsWith(f.host.appendEvent(alpha,{type:'note',runId:betaRun.runId,data:{}}),'scope_denied');
  await assert.rejects(f.host.appendEvent(alpha,{type:'bad type!',data:{}}),/event type/);
  await assert.rejects(f.host.appendEvent(alpha,{type:'note',data:[1,2]}),/must be an object/);
  await assert.rejects(f.host.appendEvent(alpha,{type:'note',data:{text:'q'.repeat(7000)}}),/at most 6000/);
  assert.equal(activity(f).length,0,'nothing was written for alpha');
});

test('secrets: only a connected ai:<provider> of the own workspace opens; nothing else reaches the vault',async()=>{
  const f=await createFixture();
  let opened=0;
  const counting=new host.GrowthfinalEngineHost({db:f.shim,credentialPepper:PEPPER,openSecret:async(stored)=>{opened+=1;return vault.decryptCredential(stored);},production:false});
  const scope=await counting.resolveScope(await counting.resolvePrincipal(f.alpha.request),f.alpha.ref);
  for(const ref of ['OPENAI_API_KEY','ai:','ai:anthropic','ai:open ai','ai:openai; DROP TABLE x','vault:openai','',null])
    assert.equal(await counting.getSecret(scope,ref),null,String(ref));
  assert.equal(opened,0);
  f.shim.sqlite.prepare("UPDATE ai_provider_connections SET status='disconnected' WHERE id='aic-alpha'").run();
  assert.equal(await counting.getSecret(scope,'ai:openai'),null);
  assert.equal(opened,0);
  assert.equal(activity(f).filter(event=>event.action==='engine.secret.used').length,0);
});
