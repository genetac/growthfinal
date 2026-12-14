/**
 * Host Integration Port conformance cases, ported unchanged in substance from the engine's own suite:
 * Survibe Connect 0.3.0, `Connect/tests/survibe/host/conformance.ts`
 * (SHA-256 2f434cb139bcd8dd2ab8ea76f3281d2169525d8aaa57f82a58b73e546b5bdcec).
 *
 * The source is TypeScript importing `@survibe/core`; this copy imports the same helpers from
 * lib/engine-host-port.ts and drops the type annotations. Every assertion is kept. When the engine
 * changes its suite, update this file from the new revision and record the hash above.
 */
import assert from 'node:assert/strict';
import {HostAccessError,digestOf,sha256Hex} from '../../../lib/engine-host-port.ts';

async function scopeOf(fixture,who='alpha',ref){
  const principal=await fixture.host.resolvePrincipal(fixture[who].request);
  return fixture.host.resolveScope(principal,ref||fixture[who].ref);
}

async function rejectsWith(promise,code){
  await assert.rejects(promise,(error)=>error instanceof HostAccessError&&error.code===code);
}

async function plan(input,nodeId='n1'){
  const inputDigest=await digestOf(input);
  const node={nodeId,commandId:'conformance.echo',commandVersion:'1.0.0',input,inputDigest,dependsOn:[],risk:'read-only',authorization:{decision:'allow'}};
  const planDigest=await digestOf({nodes:[node]});
  return {planId:'plan_'+planDigest.slice(0,12),planDigest,taskDigest:planDigest,nodes:[node]};
}

const succeeded=(node)=>({nodeId:node.nodeId,status:'succeeded',output:{ok:true},verification:[],latencyMs:0});

export const CONFORMANCE_CASES=[
  {
    name:'refuses a request without a valid credential',
    async run(f){
      await rejectsWith(f.host.resolvePrincipal({headers:{}}),'unauthenticated');
      await rejectsWith(f.host.resolvePrincipal({headers:{authorization:'Bearer not-a-real-token'}}),'unauthenticated');
    },
  },
  {
    name:'takes identity from the credential, never from caller-supplied fields',
    async run(f){
      const request={headers:{...f.alpha.request.headers,'x-actor-id':'someone-else','x-tenant-id':'beta'}};
      const principal=await f.host.resolvePrincipal(request);
      assert.equal(principal.actorId,f.alpha.actorId);
    },
  },
  {
    name:"denies another tenant's workspace and an unknown business",
    async run(f){
      const principal=await f.host.resolvePrincipal(f.alpha.request);
      await rejectsWith(f.host.resolveScope(principal,f.beta.ref),'scope_denied');
      await rejectsWith(f.host.resolveScope(principal,{...f.alpha.ref,businessId:'no-such-business'}),'scope_denied');
    },
  },
  {
    name:"allows a read-only command and denies a command outside the member's permissions",
    async run(f){
      const scope=await scopeOf(f);
      assert.equal((await f.host.authorizeCommand(scope,f.readCommand,'d'.repeat(64))).decision,'allow');
      assert.equal((await f.host.authorizeCommand(scope,f.privilegedCommand,'d'.repeat(64))).decision,'deny');
    },
  },
  {
    name:'binds an approval to the exact input digest',
    async run(f){
      const scope=await scopeOf(f);
      const digestA=await digestOf({text:'A'});
      const digestB=await digestOf({text:'B'});
      assert.equal((await f.host.authorizeCommand(scope,f.writeCommand,digestA)).decision,'approval-required');
      const approval=await f.host.requestApproval(scope,f.writeCommand,digestA,new Date(Date.now()+3_600_000).toISOString());
      assert.equal(approval.status,'pending');
      await f.decideApproval(approval.approvalId,'approved','approver');
      const allowed=await f.host.authorizeCommand(scope,f.writeCommand,digestA);
      assert.equal(allowed.decision,'allow');
      assert.equal(allowed.decision==='allow'&&allowed.approvalId,approval.approvalId);
      assert.equal((await f.host.authorizeCommand(scope,f.writeCommand,digestB)).decision,'approval-required');
    },
  },
  {
    name:'binds an approval to the command version and the scope',
    async run(f){
      const scope=await scopeOf(f);
      const digest=await digestOf({text:'versioned'});
      const approval=await f.host.requestApproval(scope,f.writeCommand,digest,new Date(Date.now()+3_600_000).toISOString());
      await f.decideApproval(approval.approvalId,'approved','approver');
      assert.equal((await f.host.authorizeCommand(scope,{...f.writeCommand,version:'2.0.0'},digest)).decision,'approval-required');
      const otherScope=await scopeOf(f,'alpha',f.alpha.otherBusinessRef);
      assert.equal((await f.host.authorizeCommand(otherScope,f.writeCommand,digest)).decision,'approval-required');
    },
  },
  {
    name:'expires approvals and refuses self-approval',
    async run(f){
      const scope=await scopeOf(f);
      const digest=await digestOf({text:'expiring'});
      await assert.rejects(async()=>{
        const own=await f.host.requestApproval(scope,f.writeCommand,await digestOf({text:'self'}),new Date(Date.now()+3_600_000).toISOString());
        await f.decideApproval(own.approvalId,'approved','requester');
      });
      const approval=await f.host.requestApproval(scope,f.writeCommand,digest,new Date(Date.now()+60_000).toISOString());
      await f.decideApproval(approval.approvalId,'approved','approver');
      assert.equal((await f.host.authorizeCommand(scope,f.writeCommand,digest)).decision,'allow');
      f.advanceClock(61_000);
      assert.equal((await f.host.authorizeCommand(scope,f.writeCommand,digest)).decision,'approval-required');
    },
  },
  {
    name:'enforces the per-run limit and the tenant total',
    async run(f){
      const scope=await scopeOf(f);
      const over=await f.host.checkBudget(scope,{costUsd:f.budget.perRunUsd+0.01,commandId:f.writeCommand.id});
      assert.equal(over.allowed,false);
      let spent=0;
      while(spent+f.budget.perRunUsd<=f.budget.totalUsd+1e-9){
        assert.equal((await f.host.checkBudget(scope,{costUsd:f.budget.perRunUsd,commandId:f.writeCommand.id})).allowed,true);
        spent+=f.budget.perRunUsd;
      }
      assert.equal((await f.host.checkBudget(scope,{costUsd:f.budget.perRunUsd,commandId:f.writeCommand.id})).allowed,false);
    },
  },
  {
    name:'reserves a budget idempotently and rejects a conflicting reservation key',
    async run(f){
      const scope=await scopeOf(f);
      const estimate={costUsd:0.25,commandId:f.writeCommand.id,reservationKey:'provider-run-1'};
      const first=await f.host.checkBudget(scope,estimate);
      const retry=await f.host.checkBudget(scope,estimate);
      assert.equal(first.allowed,true);
      assert.equal(retry.allowed,true);
      assert.equal(first.allowed&&retry.allowed&&first.reservationId,retry.allowed&&retry.reservationId);
      const conflict=await f.host.checkBudget(scope,{...estimate,costUsd:0.5});
      assert.equal(conflict.allowed,false);
    },
  },
  {
    name:'makes enqueue idempotent and refuses a reused key for a different plan',
    async run(f){
      f.host.attachExecutor({executeNode:async(_scope,node)=>succeeded(node)});
      const scope=await scopeOf(f);
      const first=await f.host.enqueueWorkflow(scope,await plan({text:'one'}),'key-1');
      const again=await f.host.enqueueWorkflow(scope,await plan({text:'one'}),'key-1');
      assert.equal(again.runId,first.runId);
      await rejectsWith(f.host.enqueueWorkflow(scope,await plan({text:'two'}),'key-1'),'conflict');
    },
  },
  {
    name:'keeps runs, artifacts and secrets inside their tenant',
    async run(f){
      f.host.attachExecutor({executeNode:async(_scope,node)=>succeeded(node)});
      const alpha=await scopeOf(f);
      const beta=await scopeOf(f,'beta');
      const run=await f.host.enqueueWorkflow(alpha,await plan({text:'private'}),'key-private');
      assert.equal(await f.host.getWorkflow(beta,run.runId),null);
      assert.equal(await f.host.cancelWorkflow(beta,run.runId),null);
      assert.ok(await f.host.getWorkflow(alpha,run.runId));
      const artifact=await f.host.putArtifact(alpha,{kind:'test',mediaType:'application/json',content:'{"secret":1}'});
      assert.equal(artifact.sha256,await sha256Hex('{"secret":1}'));
      assert.equal(await f.host.getArtifact(beta,artifact.artifactId),null);
      assert.equal((await f.host.getArtifact(alpha,artifact.artifactId))?.content,'{"secret":1}');
      assert.ok(await f.host.getSecret(alpha,f.secretRef));
      assert.equal(await f.host.getSecret(beta,f.secretRef),null);
    },
  },
  {
    name:'never resolves secrets from the process environment',
    async run(f){
      const scope=await scopeOf(f);
      const name='SURVIBE_CONFORMANCE_ENV_SECRET';
      process.env[name]='leaked';
      try{
        assert.equal(await f.host.getSecret(scope,name),null);
      }finally{
        delete process.env[name];
      }
    },
  },
  {
    name:'appends events with increasing sequence and distinct hashes',
    async run(f){
      const scope=await scopeOf(f);
      const one=await f.host.appendEvent(scope,{type:'conformance.one',data:{n:1}});
      const two=await f.host.appendEvent(scope,{type:'conformance.two',data:{n:2}});
      assert.ok(two.sequence>one.sequence);
      assert.notEqual(two.hash,one.hash);
      assert.match(one.hash,/^[0-9a-f]{64}$/);
    },
  },
];
