/**
 * Fixtures for the engine host pair. Two workspaces on the full migration chain, API credentials hashed
 * the way /api/v1 hashes them, a vault-sealed AI provider secret, people with different roles and a host
 * clock the tests can move forward.
 *
 * `createFixture()` has the shape of the engine's conformance fixture (Survibe Connect 0.3.0,
 * `Connect/tests/survibe/host/fixture.ts`), so the ported cases in conformance.mjs run unchanged.
 */
import {migratedD1,testBindings} from '../../helpers/migrated-d1.mjs';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';

testBindings.GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY=randomBytes(32).toString('base64url');
testBindings.GROWTH_OS_CREDENTIAL_ENCRYPTION_PREVIOUS_KEYS='';

export const host=await import('../../../lib/engine-host.ts');
export const port=await import('../../../lib/engine-host-port.ts');
export const vault=await import('../../../lib/credential-vault.ts');
export const seal=await import('../../../lib/activity-seal.ts');
const {hashPublicApiSecret}=await import('../../../lib/public-api-contract.ts');

export const PEPPER='engine-host-pair-pepper-not-a-real-secret';
export const STAMP='2026-12-08T08:00:00.000Z';

export const commands={
  read:{id:'web.audit.read',version:'1.0.0',risk:'read-only',permissions:['read'],requiresApproval:false},
  write:{id:'web.page.update',version:'1.0.0',risk:'writes-data',permissions:['operate'],requiresApproval:true},
  privileged:{id:'workspace.purge',version:'1.0.0',risk:'destructive',permissions:['admin'],requiresApproval:true},
};

/** Stores an API credential the way the credential screen does and returns its one-time token. */
export async function addCredential(shim,{id,workspaceId,scopes=['actions:read','actions:execute'],businesses=['*'],mode='live',status='active',expiresAt=null}){
  const secret=randomBytes(32).toString('base64url');
  shim.sqlite.prepare('INSERT INTO public_api_credentials (id,workspace_id,name,mode,secret_hash,secret_fingerprint,token_prefix,token_last_four,scopes_json,business_scope_json,status,expires_at,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(id,workspaceId,'Engine test '+id,mode,await hashPublicApiSecret(secret,PEPPER),'fp_'+id,`gos_${mode}.${id}`,secret.slice(-4),JSON.stringify(scopes),JSON.stringify(businesses),status,expiresAt,'owner@'+workspaceId+'.test',STAMP,STAMP);
  const token=`gos_${mode}.${id}.${secret}`;
  return {id,token,actorId:'api:'+id,request:{headers:{authorization:'Bearer '+token}}};
}

export async function createFixture({production=false}={}){
  const shim=migratedD1();
  const sql=shim.sqlite;
  for(const [id,owner] of [['ws-alpha','owner@alpha.test'],['ws-beta','owner@beta.test']])
    sql.prepare('INSERT INTO workspaces (id,owner_email,name,created_at,updated_at) VALUES (?,?,?,?,?)').run(id,owner,'Workspace '+id,STAMP,STAMP);
  for(const [id,workspaceId,name] of [['biz_bakery','ws-alpha','Alpha Bakery'],['biz_dental','ws-alpha','Alpha Dental'],['biz_garage','ws-beta','Beta Garage']])
    sql.prepare("INSERT INTO businesses (id,workspace_id,name,category,city,country,primary_goal,created_at,updated_at) VALUES (?,?,?,'local','Vilnius','Lithuania','grow',?,?)").run(id,workspaceId,name,STAMP,STAMP);
  for(const [email,role,scope] of [['admin@alpha.test','admin',['*']],['dental-admin@alpha.test','admin',['biz_dental']],['member@alpha.test','member',['*']]])
    sql.prepare("INSERT INTO workspace_members (id,workspace_id,email,role,business_scope_json,status,created_at,updated_at) VALUES (?,'ws-alpha',?,?,?,'active',?,?)").run('wm_'+email.split('@')[0],email,role,JSON.stringify(scope),STAMP,STAMP);
  for(const [id,workspaceId,key] of [['proj-alpha-site','ws-alpha','alpha-site'],['proj-beta-site','ws-beta','beta-site']])
    sql.prepare('INSERT INTO delivery_projects (id,workspace_id,project_key,created_at,updated_at) VALUES (?,?,?,?,?)').run(id,workspaceId,key,STAMP,STAMP);
  sql.prepare("INSERT INTO ai_provider_connections (id,workspace_id,provider_id,model,secret_encrypted,status,created_at,updated_at) VALUES ('aic-alpha','ws-alpha','openai','test-model',?,'connected',?,?)")
    .run(await vault.encryptCredential('alpha-provider-secret'),STAMP,STAMP);
  const alpha=await addCredential(shim,{id:'pak_alpha-member',workspaceId:'ws-alpha'});
  const beta=await addCredential(shim,{id:'pak_beta-member',workspaceId:'ws-beta'});

  // The host clock follows real time plus whatever the test moved it forward, because the ported
  // conformance cases compute expiries from Date.now().
  let offset=0;
  const now=()=>new Date(Date.now()+offset);
  const engineHost=new host.GrowthfinalEngineHost({db:shim,credentialPepper:PEPPER,openSecret:vault.decryptCredential,production,now});
  const budget={perRunUsd:1,totalUsd:3};
  for(const workspaceId of ['ws-alpha','ws-beta'])
    await host.setEngineBudget(shim,{workspaceId,perRunUsd:budget.perRunUsd,monthlyTotalUsd:budget.totalUsd,updatedBy:'owner@'+workspaceId+'.test',now:now()});

  return {
    shim,
    host:engineHost,
    now,
    advanceClock:(ms)=>{offset+=ms;},
    alpha:{...alpha,ref:{workspaceId:'ws-alpha',businessId:'biz_bakery'},otherBusinessRef:{workspaceId:'ws-alpha',businessId:'biz_dental'}},
    beta:{...beta,ref:{workspaceId:'ws-beta',businessId:'biz_garage'}},
    readCommand:commands.read,
    writeCommand:commands.write,
    privilegedCommand:commands.privileged,
    budget,
    secretRef:'ai:openai',
    /** The conformance roles: "approver" is the alpha owner, "requester" the alpha credential. Anything else is a decider address. */
    decideApproval:(approvalId,decision,who)=>engineHost.decideApproval(approvalId,decision,who==='approver'?'owner@alpha.test':who==='requester'?alpha.actorId:who),
  };
}

export async function scopeFor(f,who='alpha',ref){
  return f.host.resolveScope(await f.host.resolvePrincipal(f[who].request),ref||f[who].ref);
}

export async function nodeFor(command,input,{nodeId='n1',dependsOn=[],approvalId}={}){
  return {
    nodeId,commandId:command.id,commandVersion:command.version,input,inputDigest:await port.digestOf(input),
    dependsOn,risk:command.risk,authorization:{decision:'allow',reason:'fixture',...(approvalId?{approvalId}:{})},
  };
}

export async function planOf(nodes){
  const planDigest=await port.digestOf({nodes});
  return {planId:'plan_'+planDigest.slice(0,12),planDigest,taskDigest:planDigest,nodes};
}

/** Requests an approval for a write command on this input and has the alpha owner (or `decider`) approve it. */
export async function approveWrite(f,scope,input,{command=commands.write,decider='owner@alpha.test',ttlMs=3_600_000}={}){
  const digest=await port.digestOf(input);
  const request=await f.host.requestApproval(scope,command,digest,new Date(f.now().getTime()+ttlMs).toISOString());
  await f.host.decideApproval(request.approvalId,'approved',decider);
  return {approvalId:request.approvalId,digest};
}

export const succeeds=async(_scope,node)=>({nodeId:node.nodeId,status:'succeeded',output:{done:node.nodeId},verification:[],latencyMs:0});

/** The workspace's activity events in append order, details parsed. */
export function activity(f,workspaceId='ws-alpha'){
  return f.shim.sqlite.prepare('SELECT rowid AS sequence,actor,action,detail FROM activity_events WHERE workspace_id=? ORDER BY rowid').all(workspaceId)
    .map(row=>({...row,detail:JSON.parse(row.detail)}));
}

export async function rejectsWith(promise,code){
  await assert.rejects(promise,(error)=>error instanceof port.HostAccessError&&error.code===code);
}
