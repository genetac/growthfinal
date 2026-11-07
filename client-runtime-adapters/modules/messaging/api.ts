import {safeFetch} from '../../kernel/node/transport.ts';
import {moduleStore} from '../../kernel/node/runtime.ts';
import {readRawBody,type ModuleApi} from '../../kernel/node/http.ts';
import {MessagingStore,verifyTwilio,verifyMeta,type Send,type Channel} from './store.ts';

export const store=()=>moduleStore('messaging',(db,tenant)=>new MessagingStore(db,tenant));
type B=Record<string,unknown>;
type Env={TWILIO_ACCOUNT_SID?:string;TWILIO_AUTH_TOKEN?:string;TWILIO_STATUS_CALLBACK?:string;WHATSAPP_TOKEN?:string;WHATSAPP_APP_SECRET?:string;WHATSAPP_VERIFY_TOKEN?:string;MESSAGING_PUBLIC_URL?:string};
type Fetch=(url:string,init:{method:string;headers:Record<string,string>;body:string})=>Promise<{ok:boolean;status:number;json():Promise<unknown>}>;
let transport:Fetch=safeFetch;
/** Tests replace the provider transport; production uses the kernel transport. */
export function setMessagingTransport(next:Fetch){transport=next;}
const env=():Env=>(globalThis as {process?:{env:Env}}).process?.env??{};
/** Real provider adapters. HTTP errors are definite (4xx) or retryable (5xx); a thrown network error becomes uncertain in dispatch. */
export function providerSend(e:Env,fetcher:Fetch=transport):Send{
 return async(msg)=>{
  if(msg.channel==='sms'){
   if(!e.TWILIO_ACCOUNT_SID||!e.TWILIO_AUTH_TOKEN)return {ok:false,definite:true,error:'Twilio credentials are not configured.'};
   const body=new URLSearchParams({To:msg.to,From:msg.sender,Body:msg.body??'',...(e.TWILIO_STATUS_CALLBACK?{StatusCallback:e.TWILIO_STATUS_CALLBACK}:{})}).toString();
   const r=await fetcher(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(e.TWILIO_ACCOUNT_SID)}/Messages.json`,{method:'POST',headers:{authorization:'Basic '+Buffer.from(e.TWILIO_ACCOUNT_SID+':'+e.TWILIO_AUTH_TOKEN).toString('base64'),'content-type':'application/x-www-form-urlencoded'},body});
   const v=await r.json().catch(()=>({})) as {sid?:string;message?:string};
   return r.ok&&v.sid?{ok:true,providerId:v.sid}:{ok:false,definite:r.status>=400&&r.status<500&&r.status!==429,status:r.status,error:v.message??('Twilio status '+r.status)};
  }
  if(!e.WHATSAPP_TOKEN)return {ok:false,definite:true,error:'WhatsApp credentials are not configured.'};
  const payload=msg.template?{messaging_product:'whatsapp',to:msg.to.replace('+',''),type:'template',template:{name:msg.template.name,language:{code:msg.template.language}}}:{messaging_product:'whatsapp',to:msg.to.replace('+',''),type:'text',text:{body:msg.body}};
  const r=await fetcher(`https://graph.facebook.com/v20.0/${encodeURIComponent(msg.sender)}/messages`,{method:'POST',headers:{authorization:'Bearer '+e.WHATSAPP_TOKEN,'content-type':'application/json'},body:JSON.stringify(payload)});
  const v=await r.json().catch(()=>({})) as {messages?:{id:string}[];error?:{message?:string}};
  return r.ok&&v.messages?.[0]?.id?{ok:true,providerId:v.messages[0].id}:{ok:false,definite:r.status>=400&&r.status<500&&r.status!==429,status:r.status,error:v.error?.message??('WhatsApp status '+r.status)};
 };
}
const headers={'Cache-Control':'no-store'};
/** Signed provider callbacks: Twilio (form, X-Twilio-Signature) or Meta (JSON, X-Hub-Signature-256). Nothing is applied unless verified. */
export async function webhook(req:Request,s:MessagingStore,e:Env,nowMs=Date.now()):Promise<Response>{
 const raw=await readRawBody(req,262_144);if(raw===null)return Response.json({error:'Too large.'},{status:413,headers});
 const provider=new URL(req.url).searchParams.get('provider'),now=new Date(nowMs).toISOString();
 try{
  if(provider==='twilio'){
   const params=Object.fromEntries(new URLSearchParams(raw));const url=(e.MESSAGING_PUBLIC_URL?e.MESSAGING_PUBLIC_URL.replace(/\/$/,'')+'/api/messaging/webhook?provider=twilio':req.url);
   if(!verifyTwilio(url,params,req.headers.get('x-twilio-signature'),e.TWILIO_AUTH_TOKEN??''))return Response.json({error:'Invalid signature.'},{status:403,headers});
   if(params.MessageStatus&&params.MessageSid)return Response.json(s.applyStatus('sms',params.MessageSid,params.MessageStatus,'twilio:'+params.MessageSid+':'+params.MessageStatus,now),{headers});
   if(params.From&&params.MessageSid)return Response.json(s.inbound('sms',params.From,params.Body??'','twilio:in:'+params.MessageSid,now),{headers});
   return Response.json({ignored:true},{headers});
  }
  if(provider==='meta'){
   if(!verifyMeta(raw,req.headers.get('x-hub-signature-256'),e.WHATSAPP_APP_SECRET??''))return Response.json({error:'Invalid signature.'},{status:403,headers});
   const body=JSON.parse(raw) as {entry?:{changes?:{value?:{messages?:{id:string;from:string;text?:{body?:string}}[];statuses?:{id:string;status:string}[]}}[]}[]};const results=[];
   for(const entry of body.entry??[])for(const change of entry.changes??[]){const v=change.value??{};
    for(const m of v.messages??[])results.push(s.inbound('whatsapp','+'+String(m.from).replace(/^\+/,''),m.text?.body??'','meta:in:'+m.id,now));
    for(const st of v.statuses??[])results.push(s.applyStatus('whatsapp',st.id,st.status,'meta:'+st.id+':'+st.status,now));}
   return Response.json({results},{headers});
  }
  return Response.json({error:'Unknown provider.'},{status:400,headers});
 }catch{return Response.json({error:'Not processed.'},{status:400,headers});}
}
/** Meta subscription handshake: echo the challenge only for the configured verify token. */
export async function webhookGet(req:Request,e:Env):Promise<Response>{
 const p=new URL(req.url).searchParams;if(p.get('hub.mode')==='subscribe'&&e.WHATSAPP_VERIFY_TOKEN&&p.get('hub.verify_token')===e.WHATSAPP_VERIFY_TOKEN)return new Response(p.get('hub.challenge')??'',{status:200,headers:{'content-type':'text/plain',...headers}});
 return Response.json({error:'Forbidden.'},{status:403,headers});
}
export const api:ModuleApi<MessagingStore>={
 module:'messaging',permission:'customers',
 queries:{
  status:{run:({store})=>({channels:store.status()})},
  outbox:{run:({store},p)=>({messages:store.outbox(p.get('state')||undefined)})},
  inbound:{run:({store})=>({messages:store.inboundLog()})},
  export:{owner:true,run:({store},p)=>store.exportFor(String(p.get('phone')||''))},
 },
 commands:{
  configure:{owner:true,fields:['channel','config','revision'],run:({store},b:B)=>store.configure(b.channel as Channel,b.config,b.revision as number)},
  'provider-test':{owner:true,fields:['channel','to'],run:({store,actor,now},b:B)=>store.providerTest(b.channel as Channel,String(b.to),providerSend(env()),'live',actor,now)},
  activate:{owner:true,fields:['channel','active'],run:({store},b:B)=>store.activate(b.channel as Channel,b.active as boolean)},
  permission:{fields:['phone','channel','purpose','state','source','wording'],run:({store,actor,now},b:B)=>{const {action:_a,...rest}=b;return store.recordPermission(rest as never,actor,now);}},
  enqueue:{fields:['channel','phone','purpose','body','template','requestKey'],run:({store,now},b:B)=>store.enqueue(b as never,now)},
  dispatch:{fields:[],run:({store,now})=>store.dispatch(providerSend(env()),now)},
  'resolve-uncertain':{fields:['id','outcome','note'],run:({store,actor,now},b:B)=>store.resolveUncertain(String(b.id),b.outcome as 'sent',String(b.note),actor,now)},
  erase:{owner:true,fields:['phone'],run:({store},b:B)=>store.erase(String(b.phone))},
 },
 ui:{title:'SMS and WhatsApp',intro:'Nothing is sent until the owner runs a real provider test with the current settings and activates the channel. Marketing needs recorded permission; opt-outs (STOP) are honoured on every send; each channel has a monthly spending cap. A message with an unknown outcome is marked uncertain and must be checked before anything is resent.',
  views:[{query:'status',title:'Channels',columns:[{key:'channel',label:'Channel'},{key:'configured',label:'Configured'},{key:'active',label:'Active'},{key:'provider',label:'Provider'},{key:'spentThisMonthMinor',label:'Spent',money:'currency'},{key:'monthlyCapMinor',label:'Cap',money:'currency'},{key:'lastTest.ok',label:'Last test ok'},{key:'lastTest.at',label:'Tested'}]},
   {query:'outbox',title:'Messages',params:[{name:'state',label:'State',kind:'select',options:['queued','sending','sent','delivered','failed','uncertain','suppressed']}],columns:[{key:'createdAt',label:'Created'},{key:'channel',label:'Channel'},{key:'phone',label:'To'},{key:'purpose',label:'Purpose'},{key:'state',label:'State'},{key:'segments',label:'Parts'},{key:'error',label:'Note'}],
    rowActions:[{command:'resolve-uncertain',label:'Resolve',fields:[{name:'outcome',label:'Provider log shows',kind:'select',options:['sent','failed'],required:true},{name:'note',label:'How you checked',kind:'text',required:true}],map:{id:'id'}}]},
   {query:'inbound',title:'Replies',columns:[{key:'at',label:'When'},{key:'channel',label:'Channel'},{key:'phone',label:'From'},{key:'body',label:'Message'}]}],
  forms:[{command:'enqueue',title:'Queue a message',fields:[{name:'channel',label:'Channel',kind:'select',options:['sms','whatsapp'],required:true},{name:'phone',label:'To',kind:'text',required:true,hint:'+37060000000'},{name:'purpose',label:'Purpose',kind:'select',options:['service','marketing'],required:true},{name:'body',label:'Text',kind:'textarea'},{name:'template',label:'WhatsApp template',kind:'text'},{name:'requestKey',label:'',kind:'key'}],submit:'Queue',done:'Queued'},
   {command:'dispatch',title:'Send queued messages',fields:[],submit:'Send now',done:'Dispatch finished'},
   {command:'permission',title:'Record permission',fields:[{name:'phone',label:'Phone',kind:'text',required:true},{name:'channel',label:'Channel',kind:'select',options:['sms','whatsapp'],required:true},{name:'purpose',label:'Purpose',kind:'select',options:['service','marketing'],required:true},{name:'state',label:'State',kind:'select',options:['granted','withdrawn'],required:true},{name:'source',label:'Where it was given',kind:'text',required:true},{name:'wording',label:'Exact wording agreed',kind:'textarea'}],submit:'Record'},
   {command:'configure',owner:true,title:'Channel settings (owner)',intro:'Credentials are environment variables, never stored here: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, WHATSAPP_TOKEN, WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN, MESSAGING_PUBLIC_URL.',fields:[{name:'channel',label:'Channel',kind:'select',options:['sms','whatsapp'],required:true},{name:'config.provider',label:'Provider',kind:'select',options:['twilio','meta'],required:true},{name:'config.sender',label:'Sender number / ID or WhatsApp phone number ID',kind:'text',required:true},{name:'config.currency',label:'Cost currency',kind:'text',required:true,hint:'EUR'},{name:'config.unitCostMinor',label:'Cost per message part',kind:'money',required:true},{name:'config.monthlyCapMinor',label:'Monthly cap',kind:'money',required:true},{name:'config.templates',label:'Approved WhatsApp templates (JSON)',kind:'json',hint:'[{"name":"booking_reminder","language":"lt","purpose":"service"}]'},{name:'revision',label:'Current revision (0 first time)',kind:'number',required:true}]},
   {command:'provider-test',owner:true,title:'Provider test (owner)',intro:'Sends one real message to a number you control.',fields:[{name:'channel',label:'Channel',kind:'select',options:['sms','whatsapp'],required:true},{name:'to',label:'Your test number',kind:'text',required:true}],submit:'Send test'},
   {command:'activate',owner:true,title:'Activate a channel (owner)',fields:[{name:'channel',label:'Channel',kind:'select',options:['sms','whatsapp'],required:true},{name:'active',label:'Active',kind:'checkbox'}],submit:'Save'}]},
};
