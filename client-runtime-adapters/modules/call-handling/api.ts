import {moduleStore} from '../../kernel/node/runtime.ts';
import {queueModule} from '../../kernel/node/queue.ts';
import {readRawBody,type ModuleApi} from '../../kernel/node/http.ts';
import {verifyTwilioSignature} from '../../kernel/node/signatures.ts';
import {CallHandlingStore,callbackConfig} from './store.ts';

export const store=()=>moduleStore('call-handling',(db,tenant)=>new CallHandlingStore(db,tenant));
type B=Record<string,unknown>;
type Env={TWILIO_AUTH_TOKEN?:string;CALLS_PUBLIC_URL?:string};
const xml=(body:string,status=200)=>new Response(body,{status,headers:{'content-type':'text/xml; charset=utf-8','Cache-Control':'no-store'}});
/** Twilio Voice webhook: verify the signature on the exact public URL, then return TwiML for the step. */
export async function webhook(req:Request,s:CallHandlingStore,e:Env,nowMs=Date.now()):Promise<Response>{
 const raw=await readRawBody(req,65536);if(raw===null)return xml('<Response/>',413);
 const u=new URL(req.url),step=u.searchParams.get('step')||'incoming',params=Object.fromEntries(new URLSearchParams(raw));
 const base=(e.CALLS_PUBLIC_URL?e.CALLS_PUBLIC_URL.replace(/\/$/,''):u.origin)+'/api/call-handling/webhook',signed=base+(u.search||'');
 if(!verifyTwilioSignature(signed,params,req.headers.get('x-twilio-signature'),e.TWILIO_AUTH_TOKEN??''))return xml('<Response><Reject/></Response>',403);
 try{return xml(s.handle(step,params,base,new Date(nowMs).toISOString()));}catch{return xml('<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>');}
}
const base=queueModule('call-handling','customers',callbackConfig,store,{title:'Callbacks',itemLabel:'Callback',intro:''});
export const api:ModuleApi<CallHandlingStore>={...base,
 queries:{...base.queries,calls:{run:({store,now},p)=>({calls:store.calls(p.get('day')||now.slice(0,10))})},settings:{owner:true,run:({store})=>({settings:store.settings()})}},
 commands:{...base.commands,configure:{owner:true,fields:['settings'],run:({store},b:B)=>store.configure(b.settings)},'erase-caller':{owner:true,fields:['caller'],run:({store,actor,now},b:B)=>store.eraseCaller(String(b.caller),actor,now)}},
 ui:{title:'Phone calls',intro:'A scripted menu answers calls: 1 for opening hours, 0 for a person during opening hours (up to a daily limit), otherwise voicemail. Callers are told before any recording. Voicemails become callbacks for staff. Recordings are stored by Twilio; delete them there when you erase a caller.',
  views:[base.ui!.views[0],{query:'calls',title:'Calls',params:[{name:'day',label:'Day',kind:'date'}],columns:[{key:'at',label:'When'},{key:'caller',label:'Caller'},{key:'path',label:'Path'},{key:'forwarded',label:'Forwarded'},{key:'callbackId',label:'Callback'}]}],
  forms:[{command:'configure',owner:true,title:'Call settings (owner)',intro:'Weekly hours as JSON: {"mon":[["09:00","17:00"]]}. Set TWILIO_AUTH_TOKEN and CALLS_PUBLIC_URL in the private environment and point the Twilio number to /api/call-handling/webhook.',fields:[{name:'settings.greeting',label:'Greeting (include the menu)',kind:'textarea',required:true,hint:'Thanks for calling. Press 1 for opening hours, 0 to speak to us, or stay on the line to leave a message.'},{name:'settings.hoursMessage',label:'Opening hours message',kind:'textarea',required:true},{name:'settings.language',label:'Voice language',kind:'text',required:true,hint:'en-GB'},{name:'settings.zone',label:'Time zone',kind:'text',required:true,hint:'Europe/Vilnius'},{name:'settings.weekly',label:'Weekly hours (JSON)',kind:'json',required:true},{name:'settings.forwardTo',label:'Forward to',kind:'text',hint:'+37060000000'},{name:'settings.maxForwardsPerDay',label:'Forwards per day',kind:'number',required:true},{name:'settings.recording',label:'Allow voicemail recordings',kind:'checkbox'},{name:'settings.recordingDisclosure',label:'Recording disclosure',kind:'text',hint:'This call will be recorded so we can call you back.'},{name:'settings.closingMessage',label:'Closing message',kind:'text',required:true},{name:'settings.enabled',label:'Answering on',kind:'checkbox'}]},
   {command:'erase-caller',owner:true,title:'Erase a caller (owner)',fields:[{name:'caller',label:'Caller number',kind:'text',required:true}],submit:'Erase'}]},
};
