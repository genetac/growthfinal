/** Call handling: a scripted phone menu on Twilio Voice — greeting, opening hours, forwarding to staff during opening hours with a daily cap,
 * voicemail with a recording disclosure, and a callback queue. No AI voice is used; every reply is TwiML built from the owner's settings. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,text,whole,iso,plain,onlyKeys,sha,type Row} from '../../kernel/node/kernel.ts';
import {validZone,localParts,clockMinutes} from '../../kernel/node/time.ts';

type Weekly=Partial<Record<'mon'|'tue'|'wed'|'thu'|'fri'|'sat'|'sun',[string,string][]>>;
export type CallSettings={greeting:string;hoursMessage:string;language:string;zone:string;weekly:Weekly;forwardTo:string|null;maxForwardsPerDay:number;recording:boolean;recordingDisclosure:string;closingMessage:string;enabled:boolean};
const x=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]!));
const e164=(v:unknown)=>{const s=String(v??'').replace(/[\s()-]/g,'');if(!/^\+[1-9]\d{6,14}$/.test(s))bad('invalid_settings','Use an international number like +37060000000.');return s;};
export const callbackConfig:QueueConfig={kind:'callback',initial:'new',states:['new','called_back','no_answer','closed'],transitions:{new:['called_back','no_answer','closed'],no_answer:['called_back','closed'],called_back:['closed'],closed:[]},closed:['closed'],
 fields:[{key:'caller',label:'Caller',kind:'text',required:true,max:40,personal:true,column:true},{key:'recordingUrl',label:'Recording',kind:'url',personal:true},{key:'seconds',label:'Seconds',kind:'number',min:0,max:3600,column:true},{key:'reason',label:'Why',kind:'select',options:['voicemail','missed-forward','after-hours'],column:true},{key:'outcome',label:'Outcome',kind:'textarea',max:2000}]};

export class CallHandlingStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,callbackConfig);}
 migrate(){
  super.migrate();
  this.db.exec(`CREATE TABLE IF NOT EXISTS call_settings (tenant_id TEXT PRIMARY KEY, settings_json TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS call_log (tenant_id TEXT NOT NULL, call_sid TEXT NOT NULL, caller TEXT, day TEXT NOT NULL, path TEXT NOT NULL, forwarded INTEGER NOT NULL DEFAULT 0, callback_id TEXT, started_at TEXT NOT NULL, PRIMARY KEY(tenant_id,call_sid));`);
 }
 configure(input:unknown){
  const s=onlyKeys(plain(input,'invalid_settings'),['greeting','hoursMessage','language','zone','weekly','forwardTo','maxForwardsPerDay','recording','recordingDisclosure','closingMessage','enabled'],'invalid_settings');
  for(const k of ['recording','enabled'])if(typeof s[k]!=='boolean')bad('invalid_settings',k+' must be true or false.');
  const weekly=plain(s.weekly,'invalid_settings') as Weekly;for(const [d,ranges] of Object.entries(weekly)){if(!['mon','tue','wed','thu','fri','sat','sun'].includes(d)||!Array.isArray(ranges))bad('invalid_settings','Weekly hours are invalid.');for(const r of ranges as unknown[]){const [a,b]=r as string[];if(clockMinutes(a)<0||clockMinutes(b)<=clockMinutes(a))bad('invalid_settings','Each range needs a start before its end.');}}
  const v:CallSettings={greeting:text(s.greeting,500,'invalid_settings','Greeting'),hoursMessage:text(s.hoursMessage,500,'invalid_settings','Opening hours message'),language:text(s.language,10,'invalid_settings','Voice language'),zone:validZone(s.zone),weekly,
   forwardTo:s.forwardTo?e164(s.forwardTo):null,maxForwardsPerDay:whole(s.maxForwardsPerDay,0,500,'invalid_settings','Forwards per day'),recording:s.recording as boolean,recordingDisclosure:s.recording?text(s.recordingDisclosure,300,'invalid_settings','A recording disclosure'):'',closingMessage:text(s.closingMessage,300,'invalid_settings','Closing message'),enabled:s.enabled as boolean};
  this.run('INSERT INTO call_settings(tenant_id,settings_json) VALUES(?,?) ON CONFLICT(tenant_id) DO UPDATE SET settings_json=excluded.settings_json',this.tenant,JSON.stringify(v));return v;
 }
 settings():CallSettings{const r=this.get('SELECT settings_json FROM call_settings WHERE tenant_id=?',this.tenant);if(!r)bad('unavailable','Call handling is not configured.');return JSON.parse(String(r!.settings_json));}
 open(now:string){const s=this.settings(),p=localParts(s.zone,Date.parse(iso(now))),m=clockMinutes(p.time);return ((s.weekly as Record<string,[string,string][]>)[p.weekday]??[]).some(([a,b])=>m>=clockMinutes(a)&&m<clockMinutes(b));}
 private say(s:CallSettings,t:string){return `<Say language="${x(s.language)}">${x(t)}</Say>`;}
 private twiml(body:string){return `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`;}
 private voicemail(s:CallSettings,base:string){return s.recording?this.say(s,s.recordingDisclosure)+`<Record maxLength="120" playBeep="true" action="${x(base)}?step=recorded"/>`+this.say(s,s.closingMessage):this.say(s,s.closingMessage)+'<Hangup/>';}
 /** One TwiML reply per step. Steps and the caller come only from a verified Twilio request. */
 handle(step:string,params:Record<string,string>,base:string,now:string):string{
  const s=this.settings(),at=iso(now),sid=String(params.CallSid??'');if(!/^CA[0-9a-f]{32}$/i.test(sid))bad('invalid_call','Missing call.');
  if(!s.enabled)return this.twiml(this.say(s,s.closingMessage)+'<Hangup/>');
  const caller=String(params.From??'unknown').slice(0,40);
  if(step==='incoming'){
   this.run('INSERT INTO call_log(tenant_id,call_sid,caller,day,path,started_at) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING',this.tenant,sid,caller,localParts(s.zone,Date.parse(at)).date,'incoming',at);
   return this.twiml(`<Gather numDigits="1" timeout="6" action="${x(base)}?step=menu">${this.say(s,s.greeting)}</Gather>`+this.voicemail(s,base));
  }
  const mark=(p:string)=>this.run("UPDATE call_log SET path=path||'>'||? WHERE tenant_id=? AND call_sid=?",p,this.tenant,sid);
  if(step==='menu'){
   const d=String(params.Digits??'');mark('menu:'+d);
   if(d==='1')return this.twiml(this.say(s,s.hoursMessage)+'<Hangup/>');
   if(d==='0'&&s.forwardTo&&this.open(now)){
    const day=localParts(s.zone,Date.parse(at)).date,used=Number(this.get<{n:number}>('SELECT coalesce(sum(forwarded),0) n FROM call_log WHERE tenant_id=? AND day=?',this.tenant,day)!.n);
    if(used<s.maxForwardsPerDay){this.run('UPDATE call_log SET forwarded=1 WHERE tenant_id=? AND call_sid=?',this.tenant,sid);return this.twiml(`<Dial timeout="20" action="${x(base)}?step=dialed">${x(s.forwardTo)}</Dial>`);}
   }
   return this.twiml(this.voicemail(s,base));
  }
  if(step==='dialed'){mark('dialed:'+String(params.DialCallStatus??''));return String(params.DialCallStatus)==='completed'?this.twiml('<Hangup/>'):this.twiml(this.voicemail(s,base));}
  if(step==='recorded'){
   const url=String(params.RecordingUrl??''),secs=Math.max(0,Math.min(3600,Number(params.RecordingDuration??0)|0));mark('recorded');
   const prior=this.get('SELECT callback_id FROM call_log WHERE tenant_id=? AND call_sid=?',this.tenant,sid);
   if(!prior?.callback_id&&/^https:\/\/api\.twilio\.com\//.test(url)&&secs>0){const log=this.get('SELECT path,caller FROM call_log WHERE tenant_id=? AND call_sid=?',this.tenant,sid),who=log?.caller?String(log.caller):caller;
    const item=this.create({title:'Call back '+who,data:{caller:who,recordingUrl:url,seconds:secs,reason:/dialed:/.test(String(log?.path??''))?'missed-forward':this.open(now)?'voicemail':'after-hours'}},'system',now,'call-'+sha(sid).slice(0,40));
    this.run('UPDATE call_log SET callback_id=? WHERE tenant_id=? AND call_sid=?',(item as {id:string}).id,this.tenant,sid);}
   return this.twiml(this.say(s,s.closingMessage)+'<Hangup/>');
  }
  bad('invalid_call','Unknown step.');return '';
 }
 calls(day:string){return this.all('SELECT call_sid,caller,path,forwarded,callback_id,started_at FROM call_log WHERE tenant_id=? AND day=? ORDER BY started_at DESC,rowid DESC LIMIT 500',this.tenant,day).map((r:Row)=>({callSid:String(r.call_sid),caller:r.caller?String(r.caller):null,path:String(r.path),forwarded:!!Number(r.forwarded),callbackId:r.callback_id?String(r.callback_id):null,at:String(r.started_at)}));}
 /** Erasure selects every callback for the caller by subject (no page limit) and erases them with the call log in one transaction. */
 eraseCaller(caller:string,by:string,now:string){const c=text(caller,40);iso(now);return this.tx(()=>{
  const ids=this.all("SELECT id FROM work_items WHERE tenant_id=? AND kind=? AND erased=0 AND json_extract(data_json,'$.caller')=?",this.tenant,this.config.kind,c).map(r=>String(r.id));for(const id of ids)this.erase(id,by,now);
  return {calls:Number(this.run("UPDATE call_log SET caller=NULL WHERE tenant_id=? AND caller=?",this.tenant,c).changes),callbacks:ids.length,note:'Delete the Twilio-hosted recordings in the Twilio console as well.'};});}
}
