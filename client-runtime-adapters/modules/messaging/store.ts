/** Messaging: SMS (Twilio) and WhatsApp (Meta Cloud API) with purpose-specific permission, suppression, spend caps and signed callbacks.
 * Nothing is sent live until a real provider test passes with the current settings and the owner activates the channel.
 * A message whose outcome is unknown is marked uncertain and never retried automatically. */
import type {DatabaseSync} from 'node:sqlite';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {ScopedStore,appendOnly,bad,text,optionalText,whole,iso,actor,stamp,currency,minor,plain,onlyKeys,oneOf,newId,sha,type Row} from '../../kernel/node/kernel.ts';

export type Channel='sms'|'whatsapp';
export type Purpose='service'|'marketing';
type ChannelConfig={provider:'twilio'|'meta';sender:string;monthlyCapMinor:number;unitCostMinor:number;currency:string;templates?:{name:string;language:string;purpose:Purpose}[]};
export type Send=(msg:{channel:Channel;to:string;sender:string;body?:string;template?:{name:string;language:string}},config:ChannelConfig)=>Promise<{ok:true;providerId:string}|{ok:false;definite:boolean;error:string;status?:number}>;
const stopWords=new Set(['stop','stopall','unsubscribe','cancel','end','quit','atsisakyti']),startWords=new Set(['start','unstop']);
const e164=(v:unknown)=>{const s=String(v??'').replace(/[\s()-]/g,'');if(!/^\+[1-9]\d{6,14}$/.test(s))bad('invalid_recipient','Use an international phone number like +37060000000.');return s;};
/** SMS segments as carriers bill them. GSM-7: basic characters cost one septet, extension characters (^{}\[~]|€ and form feed)
 * two; 160 septets fit one message, 153 per part otherwise. Anything else is UCS-2: UTF-16 code units, so an emoji costs two;
 * 70 units fit one message, 67 per part otherwise. Parts are packed greedily and never split an escape pair or surrogate pair. */
const gsmBasic=/^[A-Za-z0-9 \r\n@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà]$/u,gsmExtension=new Set(['^','{','}','\\','[','~',']','|','€','\f']);
export function smsSegments(body:string){
 const chars=[...body],gsm=chars.every(c=>gsmBasic.test(c)||gsmExtension.has(c));
 const cost=(c:string)=>gsm?(gsmExtension.has(c)?2:1):c.length,single=gsm?160:70,part=gsm?153:67;
 const total=chars.reduce((n,c)=>n+cost(c),0);if(total<=single)return 1;
 let parts=1,used=0;for(const c of chars){const k=cost(c);if(used+k>part){parts++;used=0;}used+=k;}return parts;
}

/** Twilio: base64 HMAC-SHA1 of the full URL followed by the POST params sorted by name, concatenated as name+value. */
export function verifyTwilio(url:string,params:Record<string,string>,signature:string|null,authToken:string){
 if(!signature||!authToken)return false;const data=url+Object.keys(params).sort().map(k=>k+params[k]).join('');
 const expected=Buffer.from(createHmac('sha1',authToken).update(data).digest('base64')),got=Buffer.from(signature);return got.length===expected.length&&timingSafeEqual(got,expected);
}
/** Meta: X-Hub-Signature-256 = "sha256=" + hex HMAC-SHA256 of the raw body with the app secret. */
export function verifyMeta(raw:string,header:string|null,appSecret:string){
 if(!header||!appSecret||!header.startsWith('sha256='))return false;const expected=Buffer.from('sha256='+createHmac('sha256',appSecret).update(raw).digest('hex')),got=Buffer.from(header);return got.length===expected.length&&timingSafeEqual(got,expected);
}

export class MessagingStore extends ScopedStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant);}
 migrate(){
  this.migrateKernel();
  this.db.exec(`CREATE TABLE IF NOT EXISTS msg_channels (tenant_id TEXT NOT NULL, channel TEXT NOT NULL, config_json TEXT NOT NULL, config_hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL, PRIMARY KEY(tenant_id,channel));
   CREATE TABLE IF NOT EXISTS msg_tests (tenant_id TEXT NOT NULL, id TEXT NOT NULL, channel TEXT NOT NULL, config_hash TEXT NOT NULL, transport TEXT NOT NULL, ok INTEGER NOT NULL, provider_id TEXT, detail TEXT, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE TABLE IF NOT EXISTS msg_recipients (tenant_id TEXT NOT NULL, phone TEXT NOT NULL, name TEXT, suppressed_sms INTEGER NOT NULL DEFAULT 0, suppressed_whatsapp INTEGER NOT NULL DEFAULT 0, last_inbound_whatsapp TEXT, PRIMARY KEY(tenant_id,phone));
   CREATE TABLE IF NOT EXISTS msg_permissions (tenant_id TEXT NOT NULL, id TEXT NOT NULL, phone TEXT NOT NULL, channel TEXT NOT NULL, purpose TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('granted','withdrawn')), source TEXT NOT NULL, wording TEXT, at TEXT NOT NULL, by_actor TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS msg_permissions_lookup ON msg_permissions(tenant_id,phone,channel,purpose,at);
   CREATE TABLE IF NOT EXISTS msg_outbox (tenant_id TEXT NOT NULL, id TEXT NOT NULL, channel TEXT NOT NULL, phone TEXT NOT NULL, purpose TEXT NOT NULL, body TEXT, template_json TEXT,
    state TEXT NOT NULL CHECK(state IN ('queued','sending','sent','delivered','failed','uncertain','suppressed','blocked')), segments INTEGER NOT NULL, cost_minor INTEGER NOT NULL, month TEXT NOT NULL,
    provider_id TEXT, attempts INTEGER NOT NULL DEFAULT 0, error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));
   CREATE INDEX IF NOT EXISTS msg_outbox_queue ON msg_outbox(tenant_id,state,created_at);
   CREATE UNIQUE INDEX IF NOT EXISTS msg_outbox_provider ON msg_outbox(channel,provider_id) WHERE provider_id IS NOT NULL;
   CREATE TABLE IF NOT EXISTS msg_events (tenant_id TEXT NOT NULL, event_key TEXT NOT NULL, kind TEXT NOT NULL, detail TEXT, at TEXT NOT NULL, PRIMARY KEY(tenant_id,event_key));
   CREATE TABLE IF NOT EXISTS msg_inbound (tenant_id TEXT NOT NULL, id TEXT NOT NULL, channel TEXT NOT NULL, phone TEXT NOT NULL, body TEXT, at TEXT NOT NULL, PRIMARY KEY(tenant_id,id));`);
  appendOnly(this.db,'msg_permissions');appendOnly(this.db,'msg_tests');appendOnly(this.db,'msg_events');
 }
 /** Saving changed settings deactivates the channel until a new real test passes. Secrets stay in the environment. */
 configure(channel:Channel,input:unknown,expectedRevision:number){
  oneOf(channel,['sms','whatsapp'] as const,'invalid_channel','Channel');
  const c=onlyKeys(plain(input,'invalid_channel'),['provider','sender','monthlyCapMinor','unitCostMinor','currency','templates'],'invalid_channel');
  const provider=oneOf(c.provider,channel==='sms'?['twilio'] as const:['meta'] as const,'invalid_channel','Provider');
  const sender=channel==='sms'?(String(c.sender).startsWith('+')?e164(c.sender):text(c.sender,11,'invalid_channel','Sender ID')):text(c.sender,40,'invalid_channel','Phone number ID');
  const templates=channel==='whatsapp'?(Array.isArray(c.templates)?c.templates:[]).map(x=>{const t=onlyKeys(plain(x,'invalid_channel'),['name','language','purpose'],'invalid_channel');return {name:text(t.name,100,'invalid_channel','Template'),language:text(t.language,10,'invalid_channel','Language'),purpose:oneOf(t.purpose,['service','marketing'] as const,'invalid_channel','Purpose')};}):undefined;
  const config:ChannelConfig={provider,sender,monthlyCapMinor:minor(c.monthlyCapMinor,'Monthly cap'),unitCostMinor:minor(c.unitCostMinor,'Unit cost'),currency:currency(c.currency),...(templates?{templates}:{})},hash=sha(JSON.stringify(config));
  return this.tx(()=>{const old=this.get('SELECT revision,config_hash FROM msg_channels WHERE tenant_id=? AND channel=?',this.tenant,channel);if((old?Number(old.revision):0)!==expectedRevision)bad('stale_revision','Settings changed; reload.');
   if(old)this.run('UPDATE msg_channels SET config_json=?,config_hash=?,active=CASE WHEN config_hash=? THEN active ELSE 0 END,revision=revision+1 WHERE tenant_id=? AND channel=?',JSON.stringify(config),hash,hash,this.tenant,channel);
   else this.run('INSERT INTO msg_channels(tenant_id,channel,config_json,config_hash,active,revision) VALUES(?,?,?,?,0,1)',this.tenant,channel,JSON.stringify(config),hash);
   return {channel,revision:expectedRevision+1,active:!!Number(this.get('SELECT active FROM msg_channels WHERE tenant_id=? AND channel=?',this.tenant,channel)!.active)};});
 }
 private channel(channel:Channel){const r=this.get('SELECT * FROM msg_channels WHERE tenant_id=? AND channel=?',this.tenant,channel);if(!r)bad('unavailable','This channel is not configured.');return {config:JSON.parse(String(r!.config_json)) as ChannelConfig,hash:String(r!.config_hash),active:!!Number(r!.active)};}
 /** Send one test message through the real provider to a number the owner controls; recorded against the exact settings. */
 async providerTest(channel:Channel,to:string,send:Send,transport:'live'|'recording',by:string,now:string){
  const who=actor(by),at=iso(now),phone=e164(to),ch=this.channel(channel);
  const template=channel==='whatsapp'?ch.config.templates?.find(t=>t.purpose==='service'):undefined;if(channel==='whatsapp'&&!template)bad('invalid_state','Add an approved service template to test WhatsApp.');
  const result=await send({channel,to:phone,sender:ch.config.sender,...(template?{template:{name:template.name,language:template.language}}:{body:'Test message from your booking system. No reply needed.'})},ch.config);
  this.run('INSERT INTO msg_tests(tenant_id,id,channel,config_hash,transport,ok,provider_id,detail,at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?)',this.tenant,newId(),channel,ch.hash,transport,result.ok?1:0,result.ok?result.providerId:null,result.ok?null:result.error.slice(0,300),at,who);
  return {ok:result.ok,transport};
 }
 /** The owner activates only after a successful live test with the current settings; a recording transport never qualifies. */
 activate(channel:Channel,active:boolean){
  return this.tx(()=>{const ch=this.channel(channel);
   if(active&&!this.get("SELECT 1 FROM msg_tests WHERE tenant_id=? AND channel=? AND config_hash=? AND transport='live' AND ok=1",this.tenant,channel,ch.hash))bad('invalid_state','Run a successful live provider test with the current settings first.');
   this.run('UPDATE msg_channels SET active=? WHERE tenant_id=? AND channel=?',active?1:0,this.tenant,channel);return {channel,active};});
 }
 private recipient(phone:string){this.run('INSERT INTO msg_recipients(tenant_id,phone) VALUES(?,?) ON CONFLICT DO NOTHING',this.tenant,phone);return this.get('SELECT * FROM msg_recipients WHERE tenant_id=? AND phone=?',this.tenant,phone)!;}
 /** Record permission evidence for a purpose and channel; the latest record decides. */
 recordPermission(input:{phone:string;channel:Channel;purpose:Purpose;state:'granted'|'withdrawn';source:string;wording?:string},by:string,now:string){
  const who=actor(by),at=iso(now),phone=e164(input?.phone),channel=oneOf(input.channel,['sms','whatsapp'] as const),purpose=oneOf(input.purpose,['service','marketing'] as const),state=oneOf(input.state,['granted','withdrawn'] as const);
  const source=text(input.source,200,'invalid_permission','Where it was given'),wording=state==='granted'&&purpose==='marketing'?text(input.wording,1000,'invalid_permission','The wording the customer agreed to'):optionalText(input.wording,1000);
  return this.tx(()=>{this.recipient(phone);this.run('INSERT INTO msg_permissions(tenant_id,id,phone,channel,purpose,state,source,wording,at,by_actor) VALUES(?,?,?,?,?,?,?,?,?,?)',this.tenant,newId(),phone,channel,purpose,state,source,wording??null,at,who);return {phone,channel,purpose,state};});
 }
 private permitted(phone:string,channel:Channel,purpose:Purpose):string|null{
  const r=this.recipient(phone);if(Number(r[channel==='sms'?'suppressed_sms':'suppressed_whatsapp']))return 'The recipient opted out on this channel.';
  if(purpose==='service')return null;
  const p=this.get('SELECT state FROM msg_permissions WHERE tenant_id=? AND phone=? AND channel=? AND purpose=? ORDER BY at DESC,rowid DESC LIMIT 1',this.tenant,phone,channel,purpose);
  return p?.state==='granted'?null:'No current marketing permission for this channel.';
 }
 private spent(channel:Channel,month:string){return Number(this.get<{n:number}>("SELECT coalesce(sum(cost_minor),0) n FROM msg_outbox WHERE tenant_id=? AND channel=? AND month=? AND state IN ('queued','sending','sent','delivered','uncertain')",this.tenant,channel,month)!.n);}
 /** Queue a message after checking activation, permission, the WhatsApp service window and the monthly cap. */
 enqueue(input:{channel:Channel;phone:string;purpose:Purpose;body?:string;template?:string;requestKey:string},now:string){
  const at=iso(now),channel=oneOf(input?.channel,['sms','whatsapp'] as const),phone=e164(input.phone),purpose=oneOf(input.purpose,['service','marketing'] as const);
  return this.command('messaging:enqueue',input.requestKey,{...input},now,()=>{
   const ch=this.channel(channel);if(!ch.active)bad('invalid_state','This channel is not active.');
   const reason=this.permitted(phone,channel,purpose);if(reason)bad('forbidden',reason);
   let body:string|undefined,template:{name:string;language:string}|undefined;
   if(input.template){const t=ch.config.templates?.find(x=>x.name===input.template);if(!t)bad('invalid_message','Unknown or unapproved template.');if(t!.purpose!==purpose)bad('invalid_message','That template is approved for '+t!.purpose+' messages.');template={name:t!.name,language:t!.language};}
   else{body=text(input.body,1600,'invalid_message','A message');
    if(channel==='whatsapp'){const last=this.recipient(phone).last_inbound_whatsapp;if(!last||stamp(now)-Date.parse(String(last))>24*3600000)bad('invalid_message','Outside 24 hours of the customer’s last message, WhatsApp needs an approved template.');}}
   const segments=channel==='sms'?smsSegments(body!):1,cost=segments*ch.config.unitCostMinor,month=at.slice(0,7);
   if(this.spent(channel,month)+cost>ch.config.monthlyCapMinor)bad('over_budget','The monthly spending cap for this channel would be exceeded.');
   const id=newId();this.run("INSERT INTO msg_outbox(tenant_id,id,channel,phone,purpose,body,template_json,state,segments,cost_minor,month,created_at,updated_at) VALUES(?,?,?,?,?,?,?,'queued',?,?,?,?,?)",this.tenant,id,channel,phone,purpose,body??null,template?JSON.stringify(template):null,segments,cost,month,at,at);
   return {id,state:'queued',segments,costMinor:cost};
  });
 }
 /** Send queued messages. Permission is re-checked at send time; a lost response becomes uncertain, not a retry. */
 async dispatch(send:Send,now:string,limit=20){
  const at=iso(now),n=whole(limit,1,200,'invalid_request','Batch size'),out:Record<string,number>={};
  // A message left in "sending" by a process that stopped mid-call may have reached the provider: it becomes uncertain, never queued again.
  const stuck=Number(this.tx(()=>this.run("UPDATE msg_outbox SET state='uncertain',error='Interrupted while sending; check the provider log before resending.',updated_at=? WHERE tenant_id=? AND state='sending' AND updated_at<?",at,this.tenant,new Date(stamp(now)-10*60000).toISOString())).changes);
  if(stuck)out.interrupted=stuck;
  const rows=this.all("SELECT * FROM msg_outbox WHERE tenant_id=? AND state='queued' ORDER BY created_at LIMIT ?",this.tenant,n);
  for(const r of rows){
   const claimed=this.tx(()=>Number(this.run("UPDATE msg_outbox SET state='sending',attempts=attempts+1,updated_at=? WHERE tenant_id=? AND id=? AND state='queued'",at,this.tenant,String(r.id)).changes));if(!claimed)continue;
   const channel=String(r.channel) as Channel,ch=this.channel(channel),reason=ch.active?this.permitted(String(r.phone),channel,String(r.purpose) as Purpose):'The channel was deactivated.';
   if(reason){this.tx(()=>this.run("UPDATE msg_outbox SET state='suppressed',cost_minor=0,error=?,updated_at=? WHERE tenant_id=? AND id=?",reason,at,this.tenant,String(r.id)));out.suppressed=(out.suppressed??0)+1;continue;}
   let res;try{res=await send({channel,to:String(r.phone),sender:ch.config.sender,...(r.template_json?{template:JSON.parse(String(r.template_json))}:{body:String(r.body)})},ch.config);}catch{res=null;}
   // Only a definite refusal fails and only a rate limit (429, not accepted) is retried; any other non-success may have been accepted,
   // so it is uncertain and waits for staff instead of risking a duplicate message and charge.
   const throttled=!!res&&!res.ok&&res.status===429;
   const state=res===null?'uncertain':res.ok?'sent':res.definite?'failed':throttled?(Number(r.attempts)+1>=3?'failed':'queued'):'uncertain';
   const error=res===null?'No response from the provider; check before resending.':res.ok?null:state==='uncertain'?('Ambiguous provider response: '+res.error).slice(0,300)+'; check the provider log before resending.':res.error.slice(0,300);
   this.tx(()=>this.run('UPDATE msg_outbox SET state=?,provider_id=?,error=?,cost_minor=CASE WHEN ?=\'failed\' THEN 0 ELSE cost_minor END,updated_at=? WHERE tenant_id=? AND id=?',state,res&&res.ok?res.providerId:null,error,state,at,this.tenant,String(r.id)));
   out[state]=(out[state]??0)+1;
  }
  return out;
 }
 /** Staff decide an uncertain message after checking the provider log; resending is a new, separately approved message. */
 resolveUncertain(id:string,outcome:'sent'|'failed',note:string,by:string,now:string){
  actor(by);const at=iso(now);oneOf(outcome,['sent','failed'] as const);text(note,300,'invalid_request','How it was checked');
  return this.tx(()=>{const r=this.get('SELECT state FROM msg_outbox WHERE tenant_id=? AND id=?',this.tenant,id);if(!r)bad('not_found','Message not found.');if(r!.state!=='uncertain')bad('invalid_state','Only an uncertain message can be resolved.');
   this.run("UPDATE msg_outbox SET state=?,error=?,cost_minor=CASE WHEN ?='failed' THEN 0 ELSE cost_minor END,updated_at=? WHERE tenant_id=? AND id=?",outcome,'Resolved by staff: '+note,outcome,at,this.tenant,id);return {state:outcome};});
 }
 /** Provider delivery status, applied once; delivered is never downgraded. */
 applyStatus(channel:Channel,providerId:string,status:string,eventKey:string,now:string){
  const at=iso(now);
  return this.tx(()=>{if(this.get('SELECT 1 FROM msg_events WHERE tenant_id=? AND event_key=?',this.tenant,eventKey))return {duplicate:true};
   this.run('INSERT INTO msg_events(tenant_id,event_key,kind,detail,at) VALUES(?,?,?,?,?)',this.tenant,eventKey,'status',channel+':'+status,at);
   const r=this.get('SELECT state FROM msg_outbox WHERE tenant_id=? AND channel=? AND provider_id=?',this.tenant,channel,providerId);if(!r)return {duplicate:false,applied:false};
   const next=['delivered','read'].includes(status)?'delivered':['failed','undelivered'].includes(status)?'failed':null;
   if(!next||r.state==='delivered'||(next==='failed'&&r.state==='failed'))return {duplicate:false,applied:false};
   this.run('UPDATE msg_outbox SET state=?,updated_at=? WHERE tenant_id=? AND channel=? AND provider_id=?',next,at,this.tenant,channel,providerId);return {duplicate:false,applied:true,state:next};});
 }
 /** Inbound message: STOP words suppress the channel; START lifts suppression only (marketing still needs new permission). */
 inbound(channel:Channel,from:string,body:string,eventKey:string,now:string){
  const at=iso(now),phone=e164(from),word=String(body??'').trim().toLowerCase(),col=channel==='sms'?'suppressed_sms':'suppressed_whatsapp';
  return this.tx(()=>{if(this.get('SELECT 1 FROM msg_events WHERE tenant_id=? AND event_key=?',this.tenant,eventKey))return {duplicate:true};
   this.run('INSERT INTO msg_events(tenant_id,event_key,kind,detail,at) VALUES(?,?,?,?,?)',this.tenant,eventKey,'inbound',channel,at);this.recipient(phone);
   this.run('INSERT INTO msg_inbound(tenant_id,id,channel,phone,body,at) VALUES(?,?,?,?,?,?)',this.tenant,newId(),channel,phone,String(body??'').slice(0,4000),at);
   if(channel==='whatsapp')this.run('UPDATE msg_recipients SET last_inbound_whatsapp=? WHERE tenant_id=? AND phone=?',at,this.tenant,phone);
   if(stopWords.has(word)){this.run(`UPDATE msg_recipients SET ${col}=1 WHERE tenant_id=? AND phone=?`,this.tenant,phone);this.run("UPDATE msg_outbox SET state='suppressed',cost_minor=0,error='Opted out',updated_at=? WHERE tenant_id=? AND phone=? AND channel=? AND state='queued'",at,this.tenant,phone,channel);
    this.run("INSERT INTO msg_permissions(tenant_id,id,phone,channel,purpose,state,source,at,by_actor) VALUES(?,?,?,?,'marketing','withdrawn','inbound STOP',?,'customer')",this.tenant,newId(),phone,channel,at);return {duplicate:false,suppressed:true};}
   if(startWords.has(word)){this.run(`UPDATE msg_recipients SET ${col}=0 WHERE tenant_id=? AND phone=?`,this.tenant,phone);return {duplicate:false,suppressed:false,resumed:true};}
   return {duplicate:false};});
 }
 outbox(state?:string){if(state)oneOf(state,['queued','sending','sent','delivered','failed','uncertain','suppressed','blocked'] as const);return (state?this.all('SELECT * FROM msg_outbox WHERE tenant_id=? AND state=? ORDER BY created_at DESC LIMIT 500',this.tenant,state):this.all('SELECT * FROM msg_outbox WHERE tenant_id=? ORDER BY created_at DESC LIMIT 500',this.tenant)).map((r:Row)=>({id:String(r.id),channel:String(r.channel),phone:String(r.phone),purpose:String(r.purpose),state:String(r.state),segments:Number(r.segments),costMinor:Number(r.cost_minor),attempts:Number(r.attempts),error:r.error?String(r.error):null,createdAt:String(r.created_at)}));}
 status(){return ['sms','whatsapp'].map(c=>{const r=this.get('SELECT * FROM msg_channels WHERE tenant_id=? AND channel=?',this.tenant,c);if(!r)return {channel:c,configured:false};const cfg=JSON.parse(String(r.config_json)) as ChannelConfig,month=new Date().toISOString().slice(0,7);
  const test=this.get("SELECT ok,transport,at FROM msg_tests WHERE tenant_id=? AND channel=? AND config_hash=? ORDER BY at DESC LIMIT 1",this.tenant,c,String(r.config_hash));
  return {channel:c,configured:true,active:!!Number(r.active),provider:cfg.provider,currency:cfg.currency,spentThisMonthMinor:this.spent(c as Channel,month),monthlyCapMinor:cfg.monthlyCapMinor,lastTest:test?{ok:!!Number(test.ok),transport:String(test.transport),at:String(test.at)}:null,revision:Number(r.revision)};});}
 inboundLog(){return this.all('SELECT channel,phone,body,at FROM msg_inbound WHERE tenant_id=? ORDER BY at DESC,rowid DESC LIMIT 200',this.tenant).map(r=>({channel:String(r.channel),phone:String(r.phone),body:r.body?String(r.body):'',at:String(r.at)}));}
 /** Every record for this person, selected by subject (not filtered from a capped list), so an access request is complete. */
 exportFor(phone:string){const p=e164(phone);return {permissions:this.all('SELECT channel,purpose,state,source,wording,at FROM msg_permissions WHERE tenant_id=? AND phone=? ORDER BY at,rowid',this.tenant,p),
  messages:this.all('SELECT * FROM msg_outbox WHERE tenant_id=? AND phone=? ORDER BY created_at DESC,rowid DESC',this.tenant,p).map((r:Row)=>({id:String(r.id),channel:String(r.channel),phone:String(r.phone),purpose:String(r.purpose),state:String(r.state),segments:Number(r.segments),costMinor:Number(r.cost_minor),attempts:Number(r.attempts),error:r.error?String(r.error):null,createdAt:String(r.created_at)})),
  inbound:this.all('SELECT channel,phone,body,at FROM msg_inbound WHERE tenant_id=? AND phone=? ORDER BY at DESC,rowid DESC',this.tenant,p).map(r=>({channel:String(r.channel),phone:String(r.phone),body:r.body?String(r.body):'',at:String(r.at)}))};}
 /** Erasure removes message content and inbound text; suppression and permission history stay so the person is not contacted again. */
 erase(phone:string){const p=e164(phone);return this.tx(()=>{this.run('UPDATE msg_outbox SET body=NULL,template_json=NULL WHERE tenant_id=? AND phone=?',this.tenant,p);this.run('UPDATE msg_inbound SET body=NULL WHERE tenant_id=? AND phone=?',this.tenant,p);this.run('UPDATE msg_recipients SET name=NULL WHERE tenant_id=? AND phone=?',this.tenant,p);return {erased:true,retained:'Opt-out and permission history are kept to prevent further contact.'};});}
}
