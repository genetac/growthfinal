import {createFixture,scopeFor,nodeFor,planOf,succeeds,activity,rejectsWith,commands,host,port,seal,STAMP} from './fixtures.mjs';
import {CONFORMANCE_CASES} from './conformance.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

// The engine's own Host Integration Port suite, each case on a fresh host.
for(const conformance of CONFORMANCE_CASES)
  test('conformance: '+conformance.name,async()=>conformance.run(await createFixture()));

test('the host offers every port method, and only the deployment decides production',async()=>{
  const f=await createFixture();
  for(const method of port.HOST_PORT_METHODS) assert.equal(typeof f.host[method],'function',method);
  assert.equal(f.host.production,false);
  assert.equal((await createFixture({production:true})).host.production,true);
  assert.deepEqual(host.enginePermissionsForScopes(['actions:read','actions:execute','actions:approve','webhooks:manage','businesses:write']),['read','operate','approve']);
  assert.deepEqual(host.enginePermissionsForScopes(['businesses:read']),['read']);
});

test('a write command runs end to end: owner approval, budget reservation, ordered execution and sealed receipts',async()=>{
  const f=await createFixture();
  const scope=await scopeFor(f);
  const input={page:'/menu',title:'Seasonal menu'};
  const digest=await port.digestOf(input);
  assert.equal((await f.host.authorizeCommand(scope,commands.write,digest)).decision,'approval-required');

  const expiresAt=new Date(f.now().getTime()+3_600_000).toISOString();
  const asked=await f.host.requestApproval(scope,commands.write,digest,expiresAt);
  assert.equal(asked.status,'pending');assert.equal(asked.requestedBy,'api:pak_alpha-member');
  assert.equal((await f.host.requestApproval(scope,commands.write,digest,expiresAt)).approvalId,asked.approvalId,'asking again returns the open request');
  const decided=await f.host.decideApproval(asked.approvalId,'approved','  Owner@Alpha.test ','menu copy checked');
  assert.equal(decided.status,'approved');assert.equal(decided.decidedBy,'owner@alpha.test');
  const allowed=await f.host.authorizeCommand(scope,commands.write,digest);
  assert.equal(allowed.decision,'allow');assert.equal(allowed.approvalId,asked.approvalId);

  const reservation=await f.host.checkBudget(scope,{costUsd:0.4,commandId:commands.write.id,reservationKey:'menu-update-1'});
  assert.equal(reservation.allowed,true);

  const write=await nodeFor(commands.write,input,{nodeId:'n1',approvalId:asked.approvalId});
  const check=await nodeFor(commands.read,{page:'/menu'},{nodeId:'n2',dependsOn:['n1']});
  const plan=await planOf([check,write]); // listed out of order on purpose
  const order=[];
  f.host.attachExecutor({executeNode:async(scopeSeen,node)=>{order.push(node.nodeId);assert.equal(scopeSeen.businessId,'biz_bakery');return succeeds(scopeSeen,node);}});
  const queued=await f.host.enqueueWorkflow(scope,plan,'menu-update-1');
  assert.equal(queued.state,'queued');assert.equal(queued.planDigest,plan.planDigest);assert.deepEqual(queued.results,[]);
  assert.equal((await f.host.enqueueWorkflow(scope,plan,'menu-update-1')).runId,queued.runId,'a retried enqueue returns the same run');

  const finished=await f.host.executeRun(scope,queued.runId);
  assert.deepEqual(order,['n1','n2'],'dependencies first');
  assert.equal(finished.state,'succeeded');
  assert.deepEqual(finished.results.map(result=>[result.nodeId,result.status]),[['n1','succeeded'],['n2','succeeded']]);
  assert.equal(finished.results[0].outputDigest,await port.digestOf({done:'n1'}),'the host computes the output digest');
  assert.equal((await f.host.executeRun(scope,queued.runId)).state,'succeeded');
  assert.deepEqual(order,['n1','n2'],'a finished run never runs again');
  assert.equal((await f.host.getWorkflow(scope,queued.runId)).state,'succeeded');

  const events=activity(f);
  assert.deepEqual(events.map(event=>event.action),['engine.approval.requested','engine.approval.approved','engine.run.queued','engine.run.started','engine.run.succeeded']);
  assert.deepEqual(events.map(event=>event.actor),['api:pak_alpha-member','owner@alpha.test','api:pak_alpha-member','api:pak_alpha-member','api:pak_alpha-member']);
  assert.ok(events.every(event=>event.detail.host===host.ENGINE_HOST_VERSION));
  assert.equal(events[0].detail.inputDigest,digest);
  assert.deepEqual(events[4].detail.results,[{nodeId:'n1',status:'succeeded'},{nodeId:'n2',status:'succeeded'}]);

  const sealed=await seal.sealActivityLog(f.shim,{now:new Date(f.now().getTime()+120_000)});
  assert.equal(sealed.event_count,5);
  const verified=await seal.verifyActivityLog(f.shim);
  assert.equal(verified.ok,true);assert.equal(verified.broken,null);
});

test('a failed node blocks the nodes that depend on it and fails the run',async()=>{
  const f=await createFixture();
  const scope=await scopeFor(f);
  const fetch=await nodeFor(commands.read,{page:'/a'},{nodeId:'fetch'});
  const summarise=await nodeFor(commands.read,{page:'/b'},{nodeId:'summarise',dependsOn:['fetch']});
  const run=await f.host.enqueueWorkflow(scope,await planOf([fetch,summarise]),'fail-1');
  const calls=[];
  f.host.attachExecutor({executeNode:async(_scope,node)=>{calls.push(node.nodeId);throw new Error('provider timed out');}});
  const done=await f.host.executeRun(scope,run.runId);
  assert.equal(done.state,'failed');
  assert.deepEqual(calls,['fetch']);
  assert.deepEqual(done.results.map(result=>[result.nodeId,result.status]),[['fetch','failed'],['summarise','blocked']]);
  assert.equal(done.results[0].error,'provider timed out');
  assert.match(done.results[1].error,/Dependency fetch did not succeed/);
  assert.equal(activity(f).at(-1).action,'engine.run.failed');
});

test('cancelling a queued run is final, recorded once, and the run never executes',async()=>{
  const f=await createFixture();
  const scope=await scopeFor(f);
  const run=await f.host.enqueueWorkflow(scope,await planOf([await nodeFor(commands.read,{page:'/c'})]),'cancel-1');
  assert.equal((await f.host.cancelWorkflow(scope,run.runId)).state,'cancelled');
  assert.equal((await f.host.cancelWorkflow(scope,run.runId)).state,'cancelled');
  let called=false;
  f.host.attachExecutor({executeNode:async(scopeSeen,node)=>{called=true;return succeeds(scopeSeen,node);}});
  assert.equal((await f.host.executeRun(scope,run.runId)).state,'cancelled');
  assert.equal(called,false);
  assert.equal(activity(f).filter(event=>event.action==='engine.run.cancelled').length,1);
});

test('the owner, or an admin covering the business, decides; members, other admins and other owners cannot',async()=>{
  const f=await createFixture();
  const bakery=await scopeFor(f);
  const dental=await scopeFor(f,'alpha',f.alpha.otherBusinessRef);
  const ask=async(scope,text)=>f.host.requestApproval(scope,commands.write,await port.digestOf({text}),new Date(f.now().getTime()+3_600_000).toISOString());

  const one=await ask(bakery,'one');
  await rejectsWith(f.host.decideApproval(one.approvalId,'approved','member@alpha.test'),'scope_denied');
  await rejectsWith(f.host.decideApproval(one.approvalId,'approved','dental-admin@alpha.test'),'scope_denied');
  await rejectsWith(f.host.decideApproval(one.approvalId,'approved','owner@beta.test'),'scope_denied');
  assert.equal((await f.host.decideApproval(one.approvalId,'approved','admin@alpha.test')).status,'approved');

  const two=await ask(dental,'two');
  assert.equal((await f.host.decideApproval(two.approvalId,'approved','dental-admin@alpha.test')).decidedBy,'dental-admin@alpha.test');

  const three=await ask(bakery,'three');
  assert.equal((await f.host.decideApproval(three.approvalId,'rejected','owner@alpha.test','not this week')).status,'rejected');
  assert.equal((await f.host.authorizeCommand(bakery,commands.write,await port.digestOf({text:'three'}))).decision,'approval-required');
  assert.equal((await ask(bakery,'three')).status,'rejected','asking again returns the rejection instead of a fresh request');
  assert.equal(f.shim.sqlite.prepare('SELECT decision_note FROM engine_command_approvals WHERE id=?').get(three.approvalId).decision_note,'not this week');
  assert.deepEqual(activity(f).filter(event=>event.action.startsWith('engine.approval.') && event.action!=='engine.approval.requested').map(event=>[event.action,event.actor]),
    [['engine.approval.approved','admin@alpha.test'],['engine.approval.approved','dental-admin@alpha.test'],['engine.approval.rejected','owner@alpha.test']]);
});

test('the scope is re-derived from the database: forged permissions, autonomy and tenants change nothing',async()=>{
  const f=await createFixture();
  f.shim.sqlite.prepare("INSERT INTO growth_policies (id,workspace_id,business_id,autonomy_level,created_at,updated_at) VALUES ('gp-bakery','ws-alpha','biz_bakery',2,?,?)").run(STAMP,STAMP);
  const scope=await scopeFor(f);
  assert.equal(scope.autonomyLevel,2);
  assert.deepEqual(scope.permissions,['read','operate']);
  assert.equal(scope.actorId,'api:pak_alpha-member');
  const forged={...scope,permissions:['read','operate','approve','admin'],autonomyLevel:5};
  assert.equal((await f.host.authorizeCommand(forged,commands.privileged,'d'.repeat(64))).decision,'deny');
  await rejectsWith(f.host.getWorkflow({...scope,tenantId:'ws-beta',workspaceId:'ws-beta',businessId:'biz_garage'},'ern_x'),'scope_denied');
  const withProject=await f.host.resolveScope(await f.host.resolvePrincipal(f.alpha.request),{...f.alpha.ref,projectId:'proj-alpha-site'});
  assert.equal(withProject.projectId,'proj-alpha-site');
  assert.notEqual(port.scopeKey(withProject),port.scopeKey(scope));
});

test('secrets come from the workspace vault by provider reference, and their use is recorded without the value',async()=>{
  const f=await createFixture();
  const scope=await scopeFor(f);
  assert.equal(await f.host.getSecret(scope,'ai:OpenAI'),'alpha-provider-secret');
  const used=activity(f).filter(event=>event.action==='engine.secret.used');
  assert.equal(used.length,1);
  assert.equal(used[0].detail.providerRef,'ai:openai');
  assert.ok(!JSON.stringify(activity(f)).includes('alpha-provider-secret'));
});

test('artifacts and events stay in their project scope with their digests',async()=>{
  const f=await createFixture();
  const scope=await f.host.resolveScope(await f.host.resolvePrincipal(f.alpha.request),{...f.alpha.ref,projectId:'proj-alpha-site'});
  const content=JSON.stringify({brief:'Seasonal menu page',sections:['hero','menu']});
  const ref=await f.host.putArtifact(scope,{kind:'site.brief',mediaType:'application/json',content});
  assert.equal(ref.size,Buffer.byteLength(content));
  assert.equal(ref.sha256,await port.sha256Hex(content));
  const read=await f.host.getArtifact(scope,ref.artifactId);
  assert.deepEqual(read.ref,ref);assert.equal(read.content,content);
  assert.equal(await f.host.getArtifact(await scopeFor(f),ref.artifactId),null,'the same business without the project is another scope');

  const run=await f.host.enqueueWorkflow(scope,await planOf([await nodeFor(commands.read,{page:'/menu'})]),'project-run-1');
  const receipt=await f.host.appendEvent(scope,{type:'site.preview_ready',runId:run.runId,data:{artifactId:ref.artifactId}});
  const last=activity(f).at(-1);
  assert.equal(last.action,'engine.site.preview_ready');
  assert.equal(receipt.sequence,last.sequence);
  assert.match(receipt.hash,/^[0-9a-f]{64}$/);
  assert.deepEqual(last.detail,{host:host.ENGINE_HOST_VERSION,projectId:'proj-alpha-site',runId:run.runId,data:{artifactId:ref.artifactId}});
});

test('budgets follow the owner setting per workspace; free commands are recorded but never limited',async()=>{
  const f=await createFixture();
  const scope=await scopeFor(f);
  for(let i=0;i<3;i++) assert.equal((await f.host.checkBudget(scope,{costUsd:1,commandId:commands.write.id})).allowed,true);
  const over=await f.host.checkBudget(scope,{costUsd:0.01,commandId:commands.write.id});
  assert.equal(over.allowed,false);assert.match(over.reason,/this month would be exceeded/);
  const free=await f.host.checkBudget(scope,{costUsd:0,commandId:commands.read.id,reservationKey:'free-1'});
  assert.equal(free.allowed,true);
  assert.equal((await f.host.checkBudget(scope,{costUsd:0,commandId:commands.read.id,reservationKey:'free-1'})).reservationId,free.reservationId);
  assert.equal((await f.host.checkBudget(await scopeFor(f,'beta'),{costUsd:1,commandId:commands.write.id})).allowed,true,'another workspace has its own total');

  await host.setEngineBudget(f.shim,{workspaceId:'ws-alpha',perRunUsd:2,monthlyTotalUsd:10,updatedBy:'owner@alpha.test'});
  assert.equal((await f.host.checkBudget(scope,{costUsd:2,commandId:commands.write.id})).allowed,true);
  const totals=f.shim.sqlite.prepare("SELECT SUM(cost_usd_micros) AS micros,COUNT(*) AS n FROM engine_budget_reservations WHERE workspace_id='ws-alpha'").get();
  assert.equal(totals.micros,5_000_000);assert.equal(totals.n,5);
});
