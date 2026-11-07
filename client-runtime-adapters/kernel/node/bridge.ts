/** UE bridge delivery (contracts/ue-bridge-v1.json). Sends queued outbox events to the Universal Engine as idempotent
 * bridge.event commands, using the installation token from the server environment. Leases fence concurrent senders; a
 * timeout or server error is retried with backoff, and the event ID makes a retry safe even if the first attempt arrived.
 * Nothing here is needed for local work: in LOCAL mode it does nothing, and a UE outage only delays delivery. */
import type {DatabaseSync} from 'node:sqlite';
import {DestinationDenied,safeFetch} from './transport.ts';
import {ueOutboxSchema,ueSettings,newId,iso,stamp} from './kernel.ts';

type Row=Record<string,unknown>;
export type UeDeliveryReport={mode:'LOCAL'|'CONNECTED';problem:string|null;attempted:number;acknowledged:number;retry:number;dead:number;outbox:Record<string,number>;oldestPendingAt:string|null};
export type UeFetch=(url:string,init:{method:string;headers:Record<string,string>;body:string;signal?:AbortSignal;redirect:'manual'})=>Promise<{status:number;json():Promise<unknown>}>;
const bridgeFetch:UeFetch=(url,init)=>safeFetch(url,{...init,allowLoopback:true});
const MAX_ATTEMPTS=20,LEASE_MS=120_000;
const backoff=(attempts:number)=>Math.min(2**Math.max(attempts-1,0),360)*60_000;
const at=(ms:number)=>new Date(ms).toISOString();

export function ueOutboxStatus(db:DatabaseSync,tenant='local'){
 db.exec(ueOutboxSchema);
 const outbox:Record<string,number>={pending:0,leased:0,acknowledged:0,retry:0,dead:0};
 for(const r of db.prepare('SELECT status,count(*) n FROM growth_ue_outbox WHERE tenant_id=? GROUP BY status').all(tenant) as Row[])outbox[String(r.status)]=Number(r.n);
 const oldest=db.prepare("SELECT min(created_at) t FROM growth_ue_outbox WHERE tenant_id=? AND status IN ('pending','leased','retry')").get(tenant) as Row;
 return {outbox,oldestPendingAt:oldest?.t?String(oldest.t):null};
}

/** Claims due events under a lease, sends them, and records each outcome only while the lease is still ours. */
export async function deliverUeOutbox(db:DatabaseSync,opts:{tenant?:string;env?:Record<string,string|undefined>;fetcher?:UeFetch;now?:()=>string;limit?:number;timeoutMs?:number}={}):Promise<UeDeliveryReport>{
 const tenant=opts.tenant??'local',s=ueSettings(opts.env??process.env),now=opts.now??(()=>new Date().toISOString()),fetcher=opts.fetcher??bridgeFetch;
 const report=(attempted=0,acknowledged=0,retry=0,dead=0):UeDeliveryReport=>({mode:s.mode,problem:s.problem??null,attempted,acknowledged,retry,dead,...ueOutboxStatus(db,tenant)});
 if(s.mode!=='CONNECTED'||s.problem)return report();
 const owner=newId(),start=stamp(iso(now()));
 db.exec('BEGIN IMMEDIATE');let claimed:Row[];
 try{
  claimed=db.prepare("SELECT event_id,envelope_json,business_id,attempts FROM growth_ue_outbox WHERE tenant_id=? AND ((status IN ('pending','retry') AND next_attempt_at<=?) OR (status='leased' AND lease_expires_at<?)) ORDER BY created_at,rowid LIMIT ?").all(tenant,at(start),at(start),opts.limit??50) as Row[];
  for(const r of claimed)db.prepare("UPDATE growth_ue_outbox SET status='leased',lease_owner=?,lease_expires_at=? WHERE tenant_id=? AND event_id=?").run(owner,at(start+LEASE_MS),tenant,String(r.event_id));
  db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e;}
 let acknowledged=0,retry=0,dead=0;
 const settle=(eventId:string,status:'acknowledged'|'retry'|'dead',attempts:number,error:string|null)=>{
  const t=stamp(iso(now()));
  db.prepare('UPDATE growth_ue_outbox SET status=?,attempts=?,next_attempt_at=?,last_error=?,delivered_at=?,lease_owner=NULL,lease_expires_at=NULL WHERE tenant_id=? AND event_id=? AND lease_owner=?')
   .run(status,attempts,at(t+(status==='retry'?backoff(attempts):0)),error,status==='acknowledged'?at(t):null,tenant,eventId,owner);
 };
 for(const r of claimed){
  const eventId=String(r.event_id),attempts=Number(r.attempts)+1;
  let status:number|null=null,code='',denied=false;
  try{
   const res=await fetcher(s.url.replace(/\/+$/,'')+'/v1/command',{method:'POST',redirect:'manual',headers:{'content-type':'application/json',authorization:'Bearer '+s.token},
    body:JSON.stringify({business:String(r.business_id),operation:'bridge.event',key:eventId,input:JSON.parse(String(r.envelope_json))}),signal:AbortSignal.timeout(opts.timeoutMs??15_000)});
   status=res.status;if(status<300||status>=400){try{const j=await res.json() as {error?:{code?:string}};code=String(j?.error?.code??'');}catch{}}
  }catch(error){denied=error instanceof DestinationDenied;status=null;}
  if(status!==null&&status>=200&&status<300){settle(eventId,'acknowledged',attempts,null);acknowledged++;continue;}
  const transient=!denied&&(status===null||status>=500||status===401||status===403||status===429);
  const error=denied?'destination_denied':status===null?'network_or_timeout':status===401||status===403?'credential_rejected':(code||'http_'+status);
  if(transient&&attempts<MAX_ATTEMPTS){settle(eventId,'retry',attempts,error);retry++;}else{settle(eventId,'dead',attempts,error);dead++;}
 }
 return report(claimed.length,acknowledged,retry,dead);
}

/** Operator action: puts a dead or waiting event back in the queue now. */
export function requeueUeEvent(db:DatabaseSync,eventId:string,by:string,now:string,tenant='local'){
 db.exec(ueOutboxSchema);
 const r=db.prepare("UPDATE growth_ue_outbox SET status='pending',next_attempt_at=?,last_error=? WHERE tenant_id=? AND event_id=? AND status IN ('dead','retry')").run(iso(now),'requeued by '+String(by).slice(0,120),tenant,eventId);
 return {requeued:Number(r.changes)===1};
}

/** Health snapshot of this installation for UE (installation.health_reported): counts and times only, never records,
 * amounts, names or error text. It is sent directly after each delivery run rather than queued, because only the latest
 * snapshot matters: during an outage the engine shows the last report as STALE instead of replaying old ones. */
export type UeHealthInput={scheduled:{results:{error?:string;skipped?:string}[]};delivery:{error?:string}|UeDeliveryReport|unknown};
export type UeHealthResult={sent:boolean;skipped?:string;status?:number|null;error?:string;eventId?:string};
const hasTable=(db:DatabaseSync,name:string)=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
export function ueHealthPayload(db:DatabaseSync,input:UeHealthInput,now:string,tenant='local'){
 const st=ueOutboxStatus(db,tenant),r=input.scheduled.results;
 const care=hasTable(db,'growth_care_checks')?db.prepare('SELECT max(at) t,count(DISTINCT module) m FROM growth_care_checks WHERE tenant_id=?').get(tenant) as Row:{t:null,m:0};
 const open=hasTable(db,'growth_care_findings')?Number((db.prepare("SELECT count(*) n FROM growth_care_findings WHERE tenant_id=? AND state='open'").get(tenant) as Row).n):0;
 const d=input.delivery as {error?:unknown}|null;
 return {reportedAt:iso(now),scheduled:{jobs:r.length,failed:r.filter(x=>x.error!==undefined).length,skipped:r.filter(x=>x.skipped!==undefined).length},
  outbox:{pending:st.outbox.pending??0,leased:st.outbox.leased??0,retry:st.outbox.retry??0,dead:st.outbox.dead??0},oldestPendingAt:st.oldestPendingAt?iso(st.oldestPendingAt):null,
  deliveryFailed:!d||d.error!==undefined,care:{lastCheckAt:care?.t?iso(String(care.t)):null,modules:Number(care?.m??0),openFindings:open}};
}
export async function reportUeHealth(db:DatabaseSync,input:UeHealthInput,opts:{tenant?:string;env?:Record<string,string|undefined>;fetcher?:UeFetch;now?:()=>string;timeoutMs?:number}={}):Promise<UeHealthResult>{
 const s=ueSettings(opts.env??process.env),fetcher=opts.fetcher??bridgeFetch;
 if(s.mode!=='CONNECTED')return {sent:false,skipped:'LOCAL mode'};
 if(s.problem)return {sent:false,skipped:'configuration problem'};
 const now=(opts.now??(()=>new Date().toISOString()))(),eventId=newId();
 const envelope={eventId,eventType:'installation.health_reported',schemaVersion:1,businessId:s.business,installationId:s.installation,source:{application:'growthfinal',moduleId:'kernel',runtime:'node'},
  entity:{type:'installation',id:s.installation},occurredAt:iso(now),correlationId:eventId,classification:'internal',payload:ueHealthPayload(db,input,now,opts.tenant)};
 try{
  const res=await fetcher(s.url.replace(/\/+$/,'')+'/v1/command',{method:'POST',redirect:'manual',headers:{'content-type':'application/json',authorization:'Bearer '+s.token},
   body:JSON.stringify({business:s.business,operation:'bridge.event',key:eventId,input:envelope}),signal:AbortSignal.timeout(opts.timeoutMs??15_000)});
  if(res.status>=200&&res.status<300)return {sent:true,status:res.status,eventId};
  let code='';if(res.status<300||res.status>=400){try{const j=await res.json() as {error?:{code?:string}};code=String(j?.error?.code??'');}catch{}}
  return {sent:false,status:res.status,error:res.status===401||res.status===403?'credential_rejected':(code||'http_'+res.status)};
 }catch(error){return {sent:false,status:null,error:error instanceof DestinationDenied?'destination_denied':'network_or_timeout'};}
}
