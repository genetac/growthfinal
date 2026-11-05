/** Declarative module APIs. One handler applies module guards, sign-in, owner gating, origin, bounded JSON and field allow-lists for every pack. */
import {ModuleError} from './kernel.ts';

export type Ctx<S>={store:S;actor:string;now:string;owner:boolean};
export type Command<S>={owner?:boolean;fields:string[];run:(ctx:Ctx<S>,body:Record<string,unknown>)=>unknown};
export type Query<S>={owner?:boolean;run:(ctx:Ctx<S>,params:URLSearchParams)=>unknown};
export type UiField={name:string;label:string;kind:'text'|'textarea'|'number'|'date'|'datetime'|'email'|'select'|'checkbox'|'list'|'json'|'money'|'lines'|'key';options?:string[];required?:boolean;hint?:string;exponent?:number};
export type UiView={query:string;title:string;columns:{key:string;label:string;money?:string}[];params?:UiField[];rowActions?:{command:string;label:string;confirm?:string;fields?:UiField[];map:Record<string,string>;owner?:boolean}[]};
export type UiForm={command:string;title:string;fields:UiField[];owner?:boolean;intro?:string;submit?:string;done?:string};
export type ModuleUi={title:string;intro:string;views:UiView[];forms:UiForm[]};
export type ModuleApi<S>={module:string;permission:string;commands:Record<string,Command<S>>;queries:Record<string,Query<S>>;ui?:ModuleUi;
 publicQueries?:Record<string,Query<S>>;publicCommands?:Record<string,Command<S>>;publicLimit?:number;publicUi?:ModuleUi};
export type Deps<S>={store:()=>S;requireClientModule:(id:string)=>Response|null;can?:(permission:string)=>Promise<boolean>;isAdmin?:()=>Promise<boolean>;cmsActor?:()=>Promise<string>;clock?:()=>string;
 limit?:(store:S,scope:string,now:string,maximum:number)=>{limited:boolean;retryAfterSec:number}};

const headers={'Cache-Control':'no-store'};
const statuses:Record<string,number>={body_too_large:413,content_type:415,not_found:404,unavailable:404,stale_revision:409,request_conflict:409,erased_request:409,conflict:409,taken:409,append_only:409,invalid_state:409,insufficient:409,over_budget:409,forbidden:403};
export function moduleFailure(error:unknown):Response{
 if(!(error instanceof ModuleError))return Response.json({error:'The request could not be completed.'},{status:500,headers});
 return Response.json({error:error.message,code:error.code},{status:statuses[error.code]??400,headers});
}
const json=(value:unknown,status=200)=>Response.json(value??{ok:true},{status,headers});

/** JSON only, read with an actual streaming bound even without Content-Length. */
export async function readModuleJson(req:Request,maxBytes=32_768):Promise<Record<string,unknown>>{
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))throw new ModuleError('content_type','Use a JSON request.');
 const length=req.headers.get('content-length');
 if(length&&(!/^\d+$/.test(length)||Number(length)>maxBytes))throw new ModuleError('body_too_large','The request is too large.');
 if(!req.body)throw new ModuleError('invalid_body','The request body is missing.');
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>maxBytes){await reader.cancel();throw new ModuleError('body_too_large','The request is too large.');}chunks.push(item.value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}
 let value:unknown;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw new ModuleError('invalid_body','The request body is invalid.');}
 if(!value||typeof value!=='object'||Array.isArray(value))throw new ModuleError('invalid_body','The request body is invalid.');
 return value as Record<string,unknown>;
}
/** Raw provider callback body for signature checks, read with a streaming bound: a declared or actual size above maxBytes
 * returns null before the whole body is buffered. Invalid UTF-8 is replaced, so a forged body simply fails its signature. */
export async function readRawBody(req:Request,maxBytes:number):Promise<string|null>{
 const length=req.headers.get('content-length');if(length&&(!/^\d+$/.test(length)||Number(length)>maxBytes))return null;
 if(!req.body)return '';
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>maxBytes){await reader.cancel();return null;}chunks.push(item.value);}}
 finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const part of chunks){bytes.set(part,offset);offset+=part.byteLength;}
 return new TextDecoder('utf-8').decode(bytes);
}
export function sameModuleOrigin(req:Request):boolean{try{const origin=req.headers.get('origin');return !!origin&&origin===new URL(req.url).origin;}catch{return false;}}

/** Staff/owner API: GET ?query=name (or ?query=ui), POST {action,...}. */
export function adminHandlers<S>(api:ModuleApi<S>,deps:Deps<S>){
 const now=()=>deps.clock?deps.clock():new Date().toISOString();
 async function gate(owner?:boolean):Promise<Response|{owner:boolean}>{
  const disabled=deps.requireClientModule(api.module);if(disabled)return disabled;
  if(!deps.can||!(await deps.can(api.permission)))return json({error:'Unauthorized.'},401);
  const isOwner=!!deps.isAdmin&&await deps.isAdmin();if(owner&&!isOwner)return json({error:'Owner permission required.'},403);
  return {owner:isOwner};
 }
 return {
  async GET(req:Request){
   const params=new URL(req.url).searchParams,name=params.get('query')||'',query=api.queries[name];
   if(name==='ui'){const g=await gate();if(g instanceof Response)return g;return json({ui:api.ui??null,owner:g.owner});}
   if(!query)return json({error:'Unknown query.'},400);
   const g=await gate(query.owner);if(g instanceof Response)return g;
   try{return json(await query.run({store:deps.store(),actor:await deps.cmsActor!(),now:now(),owner:g.owner},params));}catch(e){return moduleFailure(e);}
  },
  async POST(req:Request){
   const disabled=deps.requireClientModule(api.module);if(disabled)return disabled;
   if(!sameModuleOrigin(req))return json({error:'Invalid request origin.'},403);
   try{
    const body=await readModuleJson(req),command=api.commands[String(body.action)];
    if(!command)return json({error:'Unknown action.'},400);
    if(Object.keys(body).some(k=>k!=='action'&&!command.fields.includes(k)))return json({error:'Unexpected fields were supplied.'},400);
    const g=await gate(command.owner);if(g instanceof Response)return g;
    return json(await command.run({store:deps.store(),actor:await deps.cmsActor!(),now:now(),owner:g.owner},body));
   }catch(e){return moduleFailure(e);}
  },
 };
}

/** Public API: no sign-in, durable per-business rate cap on every command, no cross-origin restriction (embeddable forms). */
export function publicHandlers<S>(api:ModuleApi<S>,deps:Deps<S>){
 const now=()=>deps.clock?deps.clock():new Date().toISOString();
 return {
  async GET(req:Request){
   const disabled=deps.requireClientModule(api.module);if(disabled)return disabled;
   const params=new URL(req.url).searchParams;if(params.get('query')==='ui')return json({ui:api.publicUi??null});
   const query=api.publicQueries?.[params.get('query')||''];
   if(!query)return json({error:'Unknown query.'},400);
   try{return json(await query.run({store:deps.store(),actor:'public',now:now(),owner:false},params));}catch(e){return moduleFailure(e);}
  },
  async POST(req:Request){
   const disabled=deps.requireClientModule(api.module);if(disabled)return disabled;
   try{
    const store=deps.store(),at=now();
    if(deps.limit){const l=deps.limit(store,api.module+':public',at,api.publicLimit??30);if(l.limited)return Response.json({error:'Too many requests. Please try again shortly.'},{status:429,headers:{...headers,'Retry-After':String(l.retryAfterSec)}});}
    const body=await readModuleJson(req,16_384),command=api.publicCommands?.[String(body.action)];
    if(!command)return json({error:'Unknown action.'},400);
    if(body.website!==undefined&&body.website!=='')return json({error:'Invalid request.'},400);
    if(Object.keys(body).some(k=>k!=='action'&&k!=='website'&&!command.fields.includes(k)))return json({error:'Unexpected fields were supplied.'},400);
    const {website:_trap,...rest}=body;
    return json(await command.run({store,actor:'public',now:at,owner:false},rest));
   }catch(e){return moduleFailure(e);}
  },
 };
}
