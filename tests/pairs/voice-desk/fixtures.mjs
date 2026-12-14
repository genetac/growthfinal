/**
 * Fixtures for the voice desk pair. The call reader (lib/voice-desk-extract.ts) is pure, so the reading tests call
 * it with a fixed call time: Thursday 10 December 2026, 10:00 in Vilnius. The endpoint tests run the real route
 * modules (app/api/voice-desk/route.ts and app/api/voice-desk/audio/route.ts) against a fresh D1 with the full
 * migration chain, in local mode, as same-origin requests from http://localhost. Speech to text goes to a custom
 * AI Router route on a loopback address whose answers come from a fetch stub: nothing reaches a provider and no
 * test touches the network. Every call below is a written example, not a real caller; recordings are a container
 * signature followed by filler bytes, and the stub decides what was "heard".
 */
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {migratedD1,testBindings} from '../../helpers/migrated-d1.mjs';

export const extract=await import('../../../lib/voice-desk-extract.ts');
export const store=await import('../../../lib/voice-desk.ts');
export const router=await import('../../../lib/ai-task-router.ts');
export const boundary=await import('../../../lib/request-boundary.ts');
export const studio=await import('../../../lib/studio-intelligence.ts');
export const route=await import('../../../app/api/voice-desk/route.ts');
export const audioRoute=await import('../../../app/api/voice-desk/audio/route.ts');

export const ORIGIN='http://localhost';
export const OWNER='owner@voice.test',VIEWER='viewer@voice.test',LIMITED='limited@voice.test',STRANGER='stranger@voice.test';
export const STAMP='2026-12-10T09:00:00.000Z';
/** Thursday 10 December 2026, 10:00 in Vilnius. */
export const CALL_TIME=new Date('2026-12-10T08:00:00.000Z');
/** A loopback speech endpoint. Port 9 is never contacted: the fetch stub answers first. */
export const STT_BASE='http://127.0.0.1:9/v1';

export const PROFILE={
  name:'Example restaurant',vertical:'restaurant',timezone:'Europe/Vilnius',
  hours:{mon:'closed',tue:'11:00-22:00',wed:'11:00-22:00',thu:'11:00-22:00',fri:'11:00-23:00',sat:'12:00-23:00',sun:'12:00-21:00'},
  maxParty:8,vocabulary:'Humusas\nFalafelis\nŠavarma su vištiena\nŠavarma su jautiena\nBaklava',
};
export const CALLS={
  ltReservation:'Laba diena, čia Jonas Petraitis. Norėčiau rezervuoti staliuką keturiems žmonėms šeštadienį, pusę aštuonių vakaro. Mano telefonas 8 612 34567.',
  ltOrder:'Sveiki, norėčiau užsakyti išsinešimui du humusus ir vieną šavarmą su vištiena, atsiimsiu septintą valandą. Skambinkit 861234567.',
  enBooking:'Hi, this is Anna. Can I book a table for two tomorrow at 7 pm? My number is +370 699 11223.',
  ltCancel:'Labas, noriu atšaukti rytojaus rezervaciją, mano numeris aštuoni šeši vienas du trys keturi penki šeši septyni.',
  ltClosedDay:'Sveiki, ar galima pirmadienį dvylikai žmonių staliuką aštuntą vakaro? Telefonas +370 612 00000.',
  enPastDay:'Hello, I would like to book for 3 people on 1 December at 8 pm.',
  ltPrice:'Kiek kainuoja falafelis?',
};

export const profile=()=>store.normalizeVoiceProfile(PROFILE);
/** The reading of a call made at CALL_TIME (or another time) for the example restaurant. */
export const reading=(text,at=CALL_TIME)=>extract.readVoiceTranscript(text,profile(),at);
export const value=(result,key)=>result.fields.find(item=>item.key===key)?.value;
export const sha256=(bytes)=>createHash('sha256').update(bytes).digest('hex');

/** Recording-shaped bytes: a container signature, then filler. */
export const webm=(size=600)=>{const bytes=new Uint8Array(size).fill(7);bytes.set([0x1a,0x45,0xdf,0xa3]);return bytes;};
export const wav=(size=600)=>{const bytes=new Uint8Array(size);const ascii=new TextEncoder();bytes.set(ascii.encode('RIFF'),0);bytes.set(ascii.encode('WAVE'),8);return bytes;};

/** A fresh database in local mode, with the owner signed in. */
export function freshEnv(){
  const shim=migratedD1();
  testBindings.GROWTH_OS_LOCAL='true';
  testBindings.GROWTH_OS_REQUIRE_AUTH='false';
  as(OWNER);
  return shim;
}
/** Signs a person in, the way local mode does. */
export const as=(email)=>{testBindings.GROWTH_OS_LOCAL_OWNER_EMAIL=email;};
export const workspaceOf=(shim,email=OWNER)=>shim.sqlite.prepare('SELECT id FROM workspaces WHERE owner_email=?').get(email)?.id;

/** Adds a member to OWNER's workspace (which must exist): by default one who sees every business. */
export function addMember(shim,email,role,scope=['*']){
  shim.sqlite.prepare("INSERT INTO workspace_members (id,workspace_id,email,role,business_scope_json,status,created_at,updated_at) VALUES (?,?,?,?,?,'active',?,?)")
    .run('wm_'+email.split('@')[0],workspaceOf(shim),email,role,JSON.stringify(scope),STAMP,STAMP);
}

/** Row counts of every table, to show a request stored nothing. */
export function tableCounts(shim){
  const tables=shim.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(row=>row.name);
  return Object.fromEntries(tables.map(name=>[name,shim.sqlite.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n]));
}

const SAME_ORIGIN={origin:ORIGIN,'sec-fetch-site':'same-origin'};
export function jsonRequest(body,{raw,headers={}}={}){
  return new Request(ORIGIN+'/api/voice-desk',{method:'POST',headers:{'content-type':'application/json',...SAME_ORIGIN,...headers},body:raw??JSON.stringify(body)});
}
/** GET /api/voice-desk. */
export async function desk(){
  const response=await route.GET(new Request(ORIGIN+'/api/voice-desk',{headers:SAME_ORIGIN}));
  return {status:response.status,cache:response.headers.get('cache-control'),body:await response.json()};
}
/** POST /api/voice-desk with one action. */
export async function act(body,options){
  const response=await route.POST(jsonRequest(body,options));
  return {status:response.status,cache:response.headers.get('cache-control'),body:await response.json()};
}
/** A multipart form for /api/voice-desk/audio, as the worker hands it on (one buffered body):
 * {audio:{bytes,type,name}} becomes a file, anything else a text field. */
export async function uploadRequest(fields,headers={}){
  const form=new FormData();
  for(const [key,item] of Object.entries(fields)){
    if(item===undefined)continue;
    if(item&&typeof item==='object'&&item.bytes)form.append(key,new Blob([item.bytes],{type:item.type??''}),item.name??'call');
    else form.append(key,String(item));
  }
  const encoded=new Response(form);
  const body=new Uint8Array(await encoded.arrayBuffer());
  return new Request(ORIGIN+'/api/voice-desk/audio',{method:'POST',headers:{'content-type':encoded.headers.get('content-type'),...SAME_ORIGIN,...headers},body});
}
export async function upload(fields,headers){
  const response=await audioRoute.POST(await uploadRequest(fields,headers));
  return {status:response.status,cache:response.headers.get('cache-control'),body:await response.json()};
}

/** Replaces fetch for the loopback routes: /audio/transcriptions answers what was "heard", /chat/completions what
 * the text model "says". A request to any other address fails the test. */
export function stubSpeech(){
  const real=globalThis.fetch;
  const calls=[];
  let answer={status:200,text:''},reply='READY';
  globalThis.fetch=async(target,init={})=>{
    const url=String(target instanceof Request?target.url:target);
    if(!url.startsWith(STT_BASE))throw new Error('Unexpected network request: '+url);
    calls.push({url,method:init.method,headers:new Headers(init.headers),form:init.body});
    const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
    if(url.endsWith('/chat/completions'))return json({choices:[{message:{content:reply}}]});
    return json(answer.status===200?{text:answer.text}:{error:{message:'stub refused'}},answer.status);
  };
  return {
    calls,speechCalls:()=>calls.filter(call=>call.url.endsWith('/audio/transcriptions')),
    hear(text){answer={status:200,text};},fail(status=503){answer={status,text:''};},say(text){reply=text;},
    restore(){globalThis.fetch=real;},
  };
}

/** Connects a text route for extraction (the optional second reading); the stub answers its READY test. */
export async function connectReader(shim,speech){
  const workspaceId=workspaceOf(shim);
  speech.say('READY');
  const summary=await router.saveAIRouterRoute({workspaceId,actor:OWNER,providerId:'custom',mode:'custom',model:'reader-test',baseUrl:STT_BASE,authType:'none',taskClasses:['extraction']});
  const saved=summary.routes.find(item=>item.model==='reader-test');
  await router.testAIRouterRoute(workspaceId,saved.id);
  speech.calls.length=0;
  return saved.id;
}

/** Connects a speech-to-text route the way an owner does in AI Router: save it, then test it with silence. */
export async function connectSpeech(shim,speech){
  const workspaceId=workspaceOf(shim);
  speech.hear('');
  const summary=await router.saveAIRouterRoute({workspaceId,actor:OWNER,providerId:'custom',mode:'custom',model:'whisper-test',baseUrl:STT_BASE,authType:'none',taskClasses:['transcription']});
  const saved=summary.routes.find(item=>item.model==='whisper-test');
  await router.testAIRouterRoute(workspaceId,saved.id);
  speech.calls.length=0;
  return saved.id;
}

export const source=(path)=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
