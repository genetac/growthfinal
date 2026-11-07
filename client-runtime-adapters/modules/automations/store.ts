import {DestinationDenied,outboundUrl} from '../../kernel/node/transport.ts';
/** Automations: typed rules — a schedule or a signed inbound webhook, conditions on the payload, then tasks for staff or signed outbound
 * webhooks to owner-approved hosts. Rules start disabled. Each event runs once, chains are cut after a few hops, rules have hourly caps,
 * and an outbound call whose outcome is unknown is marked uncertain instead of being retried. */
import type {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,text,whole,id as validId,iso,stamp,sha,plain,onlyKeys,oneOf,newId,type Row} from '../../kernel/node/kernel.ts';
import {signHmacSha256,verifyHmacSha256} from '../../kernel/node/signatures.ts';
import {validZone,localParts,clockMinutes} from '../../kernel/node/time.ts';

export type Condition={path:string;op:'equals'|'contains'|'exists'|'gt'|'lt';value?:string|number};
export type Action={type:'task';title:string}|{type:'webhook';url:string;body:Record<string,string>};
export type Trigger={type:'schedule';weekdays:string[];time:string;zone:string}|{type:'webhook'};
export type Fetch=(url:string,init:{method:string;headers:Record<string,string>;body:string;signal?:AbortSignal})=>Promise<{ok:boolean;status:number}>;
export const MAX_HOPS=3;
const days=['mon','tue','wed','thu','fri','sat','sun'];
export const taskConfig:QueueConfig={kind:'automation-task',initial:'open',states:['open','done','dismissed'],transitions:{open:['done','dismissed'],done:[],dismissed:['open']},closed:['done','dismissed'],
 fields:[{key:'rule',label:'Rule',kind:'text',required:true,max:64,column:true},{key:'event',label:'Event',kind:'textarea',max:4000}]};
const pick=(o:unknown,path:string):unknown=>path.split('.').reduce<unknown>((v,k)=>v&&typeof v==='object'&&Object.hasOwn(v as object,k)?(v as Record<string,unknown>)[k]:undefined,o);
/** Fill {{payload.path}} placeholders with text values only; anything else becomes empty. */
export const fill=(template:string,payload:unknown)=>template.replace(/\{\{\s*payload\.([a-zA-Z0-9_.]+)\s*\}\}/g,(_,p)=>{const v=pick(payload,p);return typeof v==='string'||typeof v==='number'||typeof v==='boolean'?String(v).slice(0,500):'';});

export class AutomationsStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,taskConfig);}
 migrate(){
  super.migrate();
  this.db.exec(`CREATE TABLE IF NOT EXISTS auto_settings (tenant_id TEXT PRIMARY KEY, hosts_json TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS auto_rules (tenant_id TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, trigger_json TEXT NOT NULL, conditions_json TEXT NOT NULL, actions_json TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0, max_per_hour INTEGER NOT NULL, secret TEXT, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS auto_runs (tenant_id TEXT NOT NULL, id TEXT NOT NULL, rule_id TEXT NOT NULL, event_key TEXT NOT NULL, hop INTEGER NOT NULL, outcome TEXT NOT NULL, detail TEXT, at TEXT NOT NULL, at_ms INTEGER NOT NULL,
    PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,rule_id,event_key));
   CREATE TABLE IF NOT EXISTS auto_deliveries (tenant_id TEXT NOT NULL, id TEXT NOT NULL, run_id TEXT NOT NULL, rule_id TEXT NOT NULL, url TEXT NOT NULL, body TEXT NOT NULL, hop INTEGER NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('queued','sent','failed','uncertain')), attempts INTEGER NOT NULL DEFAULT 0, last_status INTEGER, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));`);
 }
 /** Outbound webhooks may only go to hosts the owner lists here. */
 setHosts(hosts:unknown){if(!Array.isArray(hosts)||hosts.length>20)bad('invalid_settings','List up to 20 hosts.');const clean=(hosts as unknown[]).map(h=>{const s=text(h,253,'invalid_settings','Host').toLowerCase();if(!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(s)||/^(localhost|127\.|10\.|192\.168\.|169\.254\.)/.test(s))bad('invalid_settings','Use public host names only.');return s;});
  this.run('INSERT INTO auto_settings(tenant_id,hosts_json) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET hosts_json=excluded.hosts_json',this.tenant,JSON.stringify([...new Set(clean)]));return {hosts:[...new Set(clean)]};}
 private hosts():string[]{const r=this.get('SELECT hosts_json FROM auto_settings WHERE tenant_id=?',this.tenant);return r?JSON.parse(String(r.hosts_json)):[];}
 private validate(input:unknown){
  const r=onlyKeys(plain(input,'invalid_rule'),['name','trigger','conditions','actions','maxPerHour'],'invalid_rule'),t=plain(r.trigger,'invalid_rule');
  let trigger!:Trigger;
  if(t.type==='schedule'){if(!Array.isArray(t.weekdays)||!t.weekdays.length||t.weekdays.some(d=>!days.includes(d))||clockMinutes(t.time)<0)bad('invalid_rule','A schedule needs weekdays and a time.');trigger={type:'schedule',weekdays:t.weekdays as string[],time:String(t.time),zone:validZone(t.zone)};}
  else if(t.type==='webhook')trigger={type:'webhook'};else bad('invalid_rule','Choose a schedule or webhook trigger.');
  const conditions=(Array.isArray(r.conditions)?r.conditions:[]).slice(0,10).map(c=>{const x=plain(c,'invalid_rule');if(typeof x.path!=='string'||!/^[a-zA-Z0-9_.]{1,100}$/.test(x.path))bad('invalid_rule','A condition path is invalid.');return {path:x.path,op:oneOf(x.op,['equals','contains','exists','gt','lt'] as const,'invalid_rule','Operator'),...(x.value!==undefined?{value:typeof x.value==='number'?x.value:text(x.value,200,'invalid_rule','Value')}:{})} as Condition;});
  if(!Array.isArray(r.actions)||!r.actions.length||r.actions.length>5)bad('invalid_rule','Add 1–5 actions.');
  const hosts=this.hosts(),actions=(r.actions as unknown[]).map(a=>{const x=plain(a,'invalid_rule');
   if(x.type==='task')return {type:'task',title:text(x.title,200,'invalid_rule','Task title')} as Action;
   if(x.type==='webhook'){let u:URL;try{u=new URL(String(x.url));}catch{bad('invalid_rule','The webhook address is invalid.');}try{outboundUrl(String(x.url),{allowedHosts:hosts});}catch{bad('invalid_rule','Webhooks go only to https hosts the owner approved.');}
    const body=Object.fromEntries(Object.entries(plain(x.body??{},'invalid_rule')).slice(0,30).map(([k,v])=>[text(k,60,'invalid_rule','Field'),text(v,1000,'invalid_rule','Field template')]));return {type:'webhook',url:u!.toString(),body} as Action;}
   bad('invalid_rule','Unknown action.');return null as never;});
  return {name:text(r.name,120,'invalid_rule','Name'),trigger,conditions,actions,maxPerHour:whole(r.maxPerHour??20,1,1000,'invalid_rule','Hourly cap')};
 }
 /** Saving a rule changes nothing live: it is (re)disabled until the owner enables it again. */
 saveRule(ruleId:string,input:unknown,expectedRevision:number){
  validId(ruleId);const v=this.validate(input);
  return this.tx(()=>{const old=this.get('SELECT revision,secret FROM auto_rules WHERE tenant_id=? AND id=?',this.tenant,ruleId);if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','The rule changed; reload.');
   let secret=old?.secret?String(old.secret):null,shown:string|null=null;if((v.trigger.type==='webhook'||v.actions.some(a=>a.type==='webhook'))&&!secret){secret=randomBytes(24).toString('base64url');shown=secret;}
   if(old)this.run('UPDATE auto_rules SET name=?,trigger_json=?,conditions_json=?,actions_json=?,max_per_hour=?,secret=?,enabled=0,revision=revision+1 WHERE tenant_id=? AND id=?',v.name,JSON.stringify(v.trigger),JSON.stringify(v.conditions),JSON.stringify(v.actions),v.maxPerHour,secret,this.tenant,ruleId);
   else this.run('INSERT INTO auto_rules(tenant_id,id,name,trigger_json,conditions_json,actions_json,enabled,max_per_hour,secret,revision) VALUES(?,?,?,?,?,?,0,?,?,1)',this.tenant,ruleId,v.name,JSON.stringify(v.trigger),JSON.stringify(v.conditions),JSON.stringify(v.actions),v.maxPerHour,secret);
   return {id:ruleId,revision:expectedRevision+1,enabled:false,...(shown?{webhookSecret:shown,note:'Shown once. Inbound requests and outbound deliveries are signed as X-Growth-Signature: sha256=<hex HMAC of the raw body>.'}:{})};});
 }
 enable(ruleId:string,enabled:boolean){if(typeof enabled!=='boolean')bad('invalid_request','Enabled must be true or false.');return this.tx(()=>{const r=this.get('SELECT 1 FROM auto_rules WHERE tenant_id=? AND id=?',this.tenant,ruleId);if(!r)bad('not_found','Rule not found.');this.run('UPDATE auto_rules SET enabled=? WHERE tenant_id=? AND id=?',enabled?1:0,this.tenant,ruleId);return {id:ruleId,enabled};});}
 private rule(ruleId:string){const r=this.get('SELECT * FROM auto_rules WHERE tenant_id=? AND id=?',this.tenant,ruleId);if(!r)bad('not_found','Rule not found.');return r!;}
 private matches(conditions:Condition[],payload:unknown){return conditions.every(c=>{const v=pick(payload,c.path);
  if(c.op==='exists')return v!==undefined&&v!==null;if(c.op==='equals')return String(v)===String(c.value);if(c.op==='contains')return typeof v==='string'&&v.toLowerCase().includes(String(c.value).toLowerCase());
  const n=Number(v),m=Number(c.value);return Number.isFinite(n)&&Number.isFinite(m)&&(c.op==='gt'?n>m:n<m);});}
 /** Run one rule for one event, once per event key. */
 private fire(r:Row,eventKey:string,payload:unknown,hop:number,now:string){
  const at=iso(now),ms=stamp(now),ruleId=String(r.id);
  return this.tx(()=>{
   if(this.get('SELECT 1 FROM auto_runs WHERE tenant_id=? AND rule_id=? AND event_key=?',this.tenant,ruleId,eventKey))return {outcome:'duplicate'};
   const record=(outcome:string,detail?:string)=>{const id=newId();this.run('INSERT INTO auto_runs(tenant_id,id,rule_id,event_key,hop,outcome,detail,at,at_ms) VALUES(?,?,?,?,?,?,?,?,?)',this.tenant,id,ruleId,eventKey,hop,outcome,detail??null,at,ms);return id;};
   if(!Number(r.enabled)){record('skipped','disabled');return {outcome:'disabled'};}
   if(hop>=MAX_HOPS){record('blocked','loop limit');return {outcome:'loop_blocked'};}
   const recent=Number(this.get<{n:number}>("SELECT count(*) n FROM auto_runs WHERE tenant_id=? AND rule_id=? AND outcome='done' AND at_ms>?",this.tenant,ruleId,ms-3600000)!.n);
   if(recent>=Number(r.max_per_hour)){record('blocked','hourly cap');return {outcome:'rate_limited'};}
   if(!this.matches(JSON.parse(String(r.conditions_json)),payload)){record('skipped','conditions not met');return {outcome:'no_match'};}
   const runId=record('done'),actions=JSON.parse(String(r.actions_json)) as Action[];let tasks=0,deliveries=0;
   for(const a of actions){
    if(a.type==='task'){this.create({title:fill(a.title,payload)||'Automation task',data:{rule:ruleId,event:JSON.stringify(payload).slice(0,4000)}},'automation:'+ruleId,now);tasks++;}
    else{const body=JSON.stringify(Object.fromEntries(Object.entries(a.body).map(([k,v])=>[k,fill(v,payload)])));this.run("INSERT INTO auto_deliveries(tenant_id,id,run_id,rule_id,url,body,hop,state,updated_at) VALUES(?,?,?,?,?,?,?,'queued',?)",this.tenant,newId(),runId,ruleId,a.url,body,hop+1,at);deliveries++;}
   }
   return {outcome:'done',runId,tasks,deliveries};
  });
 }
 /** Signed inbound event. The caller supplies an event ID for deduplication and the hop count it received. */
 inbound(ruleId:string,raw:string,signature:string|null,hopHeader:string|null,now:string){
  const r=this.rule(validId(ruleId));if(JSON.parse(String(r.trigger_json)).type!=='webhook')bad('unavailable','This rule has no webhook trigger.');
  if(!verifyHmacSha256(raw,signature,String(r.secret??'')))bad('forbidden','Invalid signature.');
  let payload:unknown;try{payload=JSON.parse(raw);}catch{bad('invalid_body','The body must be JSON.');}
  const eventId=pick(payload,'eventId');if(typeof eventId!=='string'||!/^[A-Za-z0-9_.:-]{6,128}$/.test(eventId))bad('invalid_body','Send an eventId of 6–128 characters.');
  const hop=hopHeader?whole(Number(hopHeader),0,100,'invalid_body','Hop'):0;return this.fire(r,'event:'+sha(String(eventId)),payload,hop,now);
 }
 /** Fire schedule rules whose time has passed today in their zone; each runs once per local day. Call from the host's scheduler. */
 runDue(now:string){const out:Record<string,string>={};
  for(const r of this.all("SELECT * FROM auto_rules WHERE tenant_id=? AND enabled=1",this.tenant)){const t=JSON.parse(String(r.trigger_json)) as Trigger;if(t.type!=='schedule')continue;
   const p=localParts(t.zone,stamp(now));if(!t.weekdays.includes(p.weekday)||clockMinutes(p.time)<clockMinutes(t.time))continue;
   out[String(r.id)]=String(this.fire(r,'schedule:'+p.date,{date:p.date,time:t.time},0,now).outcome);}
  return {fired:out};}
 /** Deliver queued webhooks: signed, idempotent by delivery ID, three attempts for server errors; a timeout or network failure becomes uncertain. */
 async dispatch(fetcher:Fetch,now:string,timeoutMs=10000){
  const at=iso(now),rows=this.all("SELECT d.*,r.secret FROM auto_deliveries d JOIN auto_rules r ON r.tenant_id=d.tenant_id AND r.id=d.rule_id WHERE d.tenant_id=? AND d.state='queued' ORDER BY d.updated_at LIMIT 50",this.tenant),out:Record<string,number>={};
  for(const d of rows){
   const secret=String(d.secret??'');if(!secret){this.tx(()=>this.run("UPDATE auto_deliveries SET state='failed',updated_at=? WHERE tenant_id=? AND id=?",at,this.tenant,String(d.id)));out.failed=(out.failed??0)+1;continue;}let state:'sent'|'failed'|'uncertain'|'queued',status:number|null=null;
   try{const destination=outboundUrl(String(d.url),{allowedHosts:this.hosts()});const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),timeoutMs);
    const res=await fetcher(destination.href,{method:'POST',headers:{'content-type':'application/json','x-growth-signature':signHmacSha256(String(d.body),secret),'x-growth-hop':String(d.hop),'idempotency-key':String(d.id)},body:String(d.body),signal:ctl.signal}).finally(()=>clearTimeout(timer));
    status=res.status;state=res.ok?'sent':res.status>=500||res.status===429?(Number(d.attempts)+1>=3?'failed':'queued'):'failed';}
   catch(error){state=error instanceof DestinationDenied?'failed':'uncertain';}
   this.tx(()=>this.run('UPDATE auto_deliveries SET state=?,attempts=attempts+1,last_status=?,updated_at=? WHERE tenant_id=? AND id=?',state,status,at,this.tenant,String(d.id)));out[state]=(out[state]??0)+1;}
  return out;}
 /** Staff decide an uncertain delivery after checking the receiving system; resend creates a fresh attempt with the same idempotency key. */
 resolveDelivery(id:string,outcome:'sent'|'resend'|'failed'){oneOf(outcome,['sent','resend','failed'] as const);return this.tx(()=>{const d=this.get('SELECT state FROM auto_deliveries WHERE tenant_id=? AND id=?',this.tenant,id);if(!d)bad('not_found','Delivery not found.');if(d!.state!=='uncertain')bad('invalid_state','Only an uncertain delivery can be resolved.');
  this.run('UPDATE auto_deliveries SET state=? WHERE tenant_id=? AND id=?',outcome==='resend'?'queued':outcome,this.tenant,id);return {state:outcome==='resend'?'queued':outcome};});}
 rules(){return this.all('SELECT * FROM auto_rules WHERE tenant_id=? ORDER BY id',this.tenant).map(r=>({id:String(r.id),name:String(r.name),trigger:JSON.parse(String(r.trigger_json)),conditions:JSON.parse(String(r.conditions_json)),actions:JSON.parse(String(r.actions_json)),enabled:!!Number(r.enabled),maxPerHour:Number(r.max_per_hour),revision:Number(r.revision)}));}
 runs(ruleId?:string){return (ruleId?this.all('SELECT * FROM auto_runs WHERE tenant_id=? AND rule_id=? ORDER BY at_ms DESC,rowid DESC LIMIT 200',this.tenant,ruleId):this.all('SELECT * FROM auto_runs WHERE tenant_id=? ORDER BY at_ms DESC,rowid DESC LIMIT 200',this.tenant)).map(r=>({id:String(r.id),rule:String(r.rule_id),outcome:String(r.outcome),detail:r.detail?String(r.detail):null,hop:Number(r.hop),at:String(r.at)}));}
 deliveries(){return this.all('SELECT id,rule_id,url,state,attempts,last_status,updated_at FROM auto_deliveries WHERE tenant_id=? ORDER BY updated_at DESC,rowid DESC LIMIT 200',this.tenant).map(d=>({id:String(d.id),rule:String(d.rule_id),url:String(d.url),state:String(d.state),attempts:Number(d.attempts),lastStatus:d.last_status===null?null:Number(d.last_status),at:String(d.updated_at)}));}
}
