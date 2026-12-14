/**
 * HTTP fixture for the engine interface pair (R1, `/api/v1/engine`).
 *
 * It reuses the engine host pair's fixture (two workspaces on the full migration chain, API credentials,
 * people with roles, a vault-sealed provider secret) and calls the real route modules with real Requests:
 * signed, with a fresh nonce and an Idempotency-Key, as an engine client sends them. `RemoteHost` is the
 * Host Integration Port served over this interface, the way an engine-side adapter would use it.
 */
import {createFixture as createHostFixture,addCredential,PEPPER,port} from '../engine-host-port/fixtures.mjs';
import {testBindings} from '../../helpers/stub-workers-env.mjs';
import {mock} from 'node:test';
import {randomUUID} from 'node:crypto';

// The public API and the engine host must hash credentials with the pepper the fixture used.
testBindings.GROWTH_OS_PUBLIC_API_KEY_PEPPER=PEPPER;
export const contract=await import('../../../lib/public-api-contract.ts');
export const api=await import('../../../lib/engine-host-api.ts');
export const policy=await import('../../../lib/request-auth-policy.ts');
export {addCredential,port};

const load=(file)=>import('../../../app/api/v1/engine/'+file);
export const ROUTE_FILES=[
  {pattern:/^\/api\/v1\/engine$/,file:'route.ts'},
  {pattern:/^\/api\/v1\/engine\/scope$/,file:'scope/route.ts'},
  {pattern:/^\/api\/v1\/engine\/authorize$/,file:'authorize/route.ts'},
  {pattern:/^\/api\/v1\/engine\/approvals$/,file:'approvals/route.ts'},
  {pattern:/^\/api\/v1\/engine\/approvals\/([^/]+)$/,param:'approvalId',file:'approvals/[approvalId]/route.ts'},
  {pattern:/^\/api\/v1\/engine\/reservations$/,file:'reservations/route.ts'},
  {pattern:/^\/api\/v1\/engine\/runs$/,file:'runs/route.ts'},
  {pattern:/^\/api\/v1\/engine\/runs\/([^/]+)$/,param:'runId',file:'runs/[runId]/route.ts'},
  {pattern:/^\/api\/v1\/engine\/runs\/([^/]+)\/cancel$/,param:'runId',file:'runs/[runId]/cancel/route.ts'},
  {pattern:/^\/api\/v1\/engine\/events$/,file:'events/route.ts'},
  {pattern:/^\/api\/v1\/engine\/artifacts$/,file:'artifacts/route.ts'},
  {pattern:/^\/api\/v1\/engine\/artifacts\/([^/]+)$/,param:'artifactId',file:'artifacts/[artifactId]/route.ts'},
];
for(const route of ROUTE_FILES)route.module=await load(route.file);

/** The query or body fields that name a scope. Actor, tenant and permissions are never sent. */
export function refOf(scopeOrRef){
  const out={};
  for(const name of ['workspaceId','businessId','projectId'])if(scopeOrRef?.[name])out[name]=scopeOrRef[name];
  return out;
}

/**
 * Sends one request to the engine route that serves `path`. POST bodies are signed with the credential's
 * secret unless `sign` is false; `nonce`, `timestamp` and `idempotencyKey` can be fixed to test replays.
 */
export async function call(credential,method,path,{query,body,idempotencyKey,sign=true,headers={},nonce,timestamp}={}){
  const search=query&&Object.keys(query).length?'?'+new URLSearchParams(Object.entries(query).filter(([,v])=>v!==undefined&&v!==null)).toString():'';
  const pathWithQuery=path+search;
  const h=new Headers();
  // An array of [name, value] pairs can repeat a header.
  for(const [name,value] of Array.isArray(headers)?headers:Object.entries(headers))if(value!==undefined)h.append(name,value);
  if(credential&&!h.has('authorization'))h.set('authorization','Bearer '+credential.token);
  let raw;
  if(method==='POST'){
    raw=typeof body==='string'?body:JSON.stringify(body??{});
    if(!h.has('content-type'))h.set('content-type','application/json');
    if(idempotencyKey!==null&&!h.has('idempotency-key'))h.set('idempotency-key',idempotencyKey||'eng-'+randomUUID());
    if(sign&&credential){
      const ts=timestamp||String(Math.floor(Date.now()/1000)),n=nonce||randomUUID();
      const {secret}=contract.parsePublicApiCredentialToken(credential.token);
      h.set('x-growthos-timestamp',ts);h.set('x-growthos-nonce',n);
      h.set('x-growthos-signature',await contract.signPublicApiRequest({secret,timestamp:ts,nonce:n,method,pathWithQuery,body:raw}));
    }
  }
  const route=ROUTE_FILES.find(candidate=>candidate.pattern.test(path));
  if(!route)throw Error('No engine route serves '+path);
  const handler=route.module[method];
  if(typeof handler!=='function')throw Error(`${method} is not served at ${path}`);
  const params=route.param?{[route.param]:decodeURIComponent(path.match(route.pattern)[1])}:{};
  const request=new Request('https://growth.test'+pathWithQuery,{method,headers:h,...(raw!==undefined?{body:raw}:{})});
  const response=await handler(request,{params:Promise.resolve(params)});
  const text=await response.text();
  const json=text?JSON.parse(text):null;
  return {status:response.status,headers:response.headers,text,json,data:json?.data,error:json?.error};
}

const HOST_CODES={401:'unauthenticated',403:'scope_denied',409:'conflict'};

function hostError(result){
  const message=result.error?.message||'HTTP '+result.status;
  const code=HOST_CODES[result.status];
  return code?new port.HostAccessError(code,message):new Error(message);
}

function ok(result){
  if(result.status===200||result.status===201)return result.data;
  throw hostError(result);
}

const orNull=(result)=>result.status===404?null:ok(result);

/** The Host Integration Port over this interface. Decisions, execution and secrets are not served. */
export class RemoteHost{
  constructor(){
    this.hostId='growthfinal-http';
    this.production=false;
    this.credentials=new Map();
    this.executor=null;
  }
  credentialFor(actorId){
    const credential=this.credentials.get(actorId);
    if(!credential)throw new port.HostAccessError('unauthenticated','No credential is held for this principal.');
    return credential;
  }
  get(actorId,path,query){return call(this.credentialFor(actorId),'GET',path,{query});}
  post(actorId,path,body){return call(this.credentialFor(actorId),'POST',path,{body});}
  async resolvePrincipal(request){
    const headers=Object.fromEntries(Object.entries(request?.headers||{}).filter(([,value])=>typeof value==='string'));
    const principal=ok(await call(null,'GET','/api/v1/engine',{headers})).principal;
    const authorization=Object.entries(headers).find(([name])=>name.toLowerCase()==='authorization')?.[1]||'';
    this.credentials.set(principal.actorId,{token:authorization.replace(/^Bearer\s+/i,'')});
    return principal;
  }
  async resolveScope(principal,ref){return ok(await this.get(principal.actorId,'/api/v1/engine/scope',refOf(ref)));}
  async authorizeCommand(scope,command,inputDigest){
    return ok(await this.get(scope.actorId,'/api/v1/engine/authorize',{...refOf(scope),commandId:command.id,commandVersion:command.version,
      risk:command.risk,permissions:command.permissions.join(','),requiresApproval:String(command.requiresApproval),inputDigest}));
  }
  async requestApproval(scope,command,inputDigest,expiresAt){return ok(await this.post(scope.actorId,'/api/v1/engine/approvals',{...refOf(scope),command,inputDigest,expiresAt}));}
  async checkBudget(scope,estimate){return ok(await this.post(scope.actorId,'/api/v1/engine/reservations',{...refOf(scope),...estimate}));}
  attachExecutor(executor){this.executor=executor;}
  async executeRun(){throw Error('Running a queued plan is not served over HTTP.');}
  async enqueueWorkflow(scope,plan,idempotencyKey){return ok(await this.post(scope.actorId,'/api/v1/engine/runs',{...refOf(scope),plan,idempotencyKey}));}
  async getWorkflow(scope,runId){return orNull(await this.get(scope.actorId,'/api/v1/engine/runs/'+encodeURIComponent(runId),refOf(scope)));}
  async cancelWorkflow(scope,runId){return orNull(await this.post(scope.actorId,'/api/v1/engine/runs/'+encodeURIComponent(runId)+'/cancel',refOf(scope)));}
  async appendEvent(scope,event){return ok(await this.post(scope.actorId,'/api/v1/engine/events',{...refOf(scope),...event}));}
  async putArtifact(scope,artifact){return ok(await this.post(scope.actorId,'/api/v1/engine/artifacts',{...refOf(scope),...artifact}));}
  async getArtifact(scope,artifactId){return orNull(await this.get(scope.actorId,'/api/v1/engine/artifacts/'+encodeURIComponent(artifactId),refOf(scope)));}
  /** Secrets are not served over HTTP. */
  async getSecret(){return null;}
}

/**
 * The engine host pair's fixture with the port served over HTTP. Approval decisions still go through the
 * host, as the Growth OS approval screen would make them. `advanceClock` moves a mocked Date: the database
 * keeps a decided approval's expiry unchangeable, so time has to move instead.
 */
export async function createHttpFixture(){
  const f=await createHostFixture();
  let mocked=false;
  return {
    ...f,
    host:new RemoteHost(),
    local:f.host,
    advanceClock(ms){
      if(!mocked){mock.timers.enable({apis:['Date'],now:Date.now()});mocked=true;}
      mock.timers.tick(ms);
    },
    restoreClock(){if(mocked){mock.timers.reset();mocked=false;}},
  };
}

/** Engine paths with sample ids, for the Worker's request policy. */
export function samplePath(path){
  return path.replace('{approvalId}','eap_00000000-0000-4000-8000-000000000000').replace('{runId}','ern_00000000-0000-4000-8000-000000000000')
    .replace('{artifactId}','eart_00000000-0000-4000-8000-000000000000');
}
