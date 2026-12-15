/**
 * Fixtures for the intelligence-result pair: the shared result format (lib/intelligence-result.ts) and its first three
 * producers, the voice desk's call reader, the studio planner and the Technical QA AI job. The format and the producers
 * are pure, so most tests call them directly with written examples: no real caller, owner, business or site. The
 * endpoint tests run the real route modules (app/api/studio/route.ts, app/api/voice-desk/route.ts and
 * app/api/internal-ai-jobs/route.ts) against a fresh D1 with the full migration chain, in local mode, as same-origin
 * requests from http://localhost. No AI route is configured, nothing reaches a provider, and no test touches the network.
 * The Technical QA receipts are controlled fixtures in the runner's receipt shape, not the output of real AI calls.
 */
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {migratedD1,testBindings} from '../../helpers/migrated-d1.mjs';

export const format=await import('../../../lib/intelligence-result.ts');
export const host=await import('../../../lib/engine-host-port.ts');
export const voice=await import('../../../lib/voice-desk-result.ts');
export const studio=await import('../../../lib/studio-result.ts');
export const job=await import('../../../lib/internal-ai-job-result.ts');
export const extract=await import('../../../lib/voice-desk-extract.ts');
export const store=await import('../../../lib/voice-desk.ts');
export const planner=await import('../../../lib/studio-intelligence.ts');
export const studioRoute=await import('../../../app/api/studio/route.ts');
export const voiceRoute=await import('../../../app/api/voice-desk/route.ts');
export const aiJobRoute=await import('../../../app/api/internal-ai-jobs/route.ts');

export const ORIGIN='http://localhost';
export const SAME_ORIGIN={origin:ORIGIN,'sec-fetch-site':'same-origin'};
export const OWNER='owner@result.test';
export const STAMP='2026-12-10T09:00:00.000Z';
/** Thursday 10 December 2026, 10:00 in Vilnius. */
export const CALL_TIME=new Date('2026-12-10T08:00:00.000Z');

export const PROFILE={
  name:'Example restaurant',vertical:'restaurant',timezone:'Europe/Vilnius',
  hours:{mon:'closed',tue:'11:00-22:00',wed:'11:00-22:00',thu:'11:00-22:00',fri:'11:00-23:00',sat:'12:00-23:00',sun:'12:00-21:00'},
  maxParty:8,vocabulary:'Humusas\nFalafelis\nŠavarma su vištiena\nŠavarma su jautiena\nBaklava',
};
/** Written examples, not real callers. */
export const CALLS={
  ltReservation:'Laba diena, čia Jonas Petraitis. Norėčiau rezervuoti staliuką keturiems žmonėms šeštadienį, pusę aštuonių vakaro. Mano telefonas 8 612 34567.',
  enNextYear:'Hello, I would like to book for 3 people on 1 December at 8 pm.',
};

export const sha256=(text)=>createHash('sha256').update(text).digest('hex');
export const profile=()=>store.normalizeVoiceProfile(PROFILE);
export const reading=(text,at=CALL_TIME)=>extract.readVoiceTranscript(text,profile(),at);
export const claim=(result,id)=>result.claims.find(item=>item.id===id);
export const quotes=(item)=>item.evidence.filter(ref=>ref.kind==='quote');

/** The voice desk's result for a call staff typed, read at CALL_TIME. */
export const voiceResult=(text,extra={})=>voice.voiceReadingResult({reading:reading(text),transcript:text,heardBy:'staff',createdAt:STAMP,...extra});

/** The studio's result for one message, planned the way the page plans it. */
export function studioResult(message,{selection=[],industry=null,hint,ai='not-requested',aiNote='',route=null}={}){
  const plan=planner.planStudioMessage(message,{selection,industry},hint);
  return studio.studioPlanResult({message,context:{selection,industry},outcome:{plan,ai,aiNote},route,createdAt:STAMP});
}

/** A minimal valid draft, for the format's own rules. */
export function draft(overrides={}){
  return {
    skill:{id:'example.skill',version:'example/1'},
    scope:{workspaceId:null,businessId:null,subject:'example'},
    inputSha256:sha256('example input'),
    summary:'An example result.',
    createdAt:STAMP,
    claims:[{id:'quote',label:'Quoted words',value:'words',certainty:'observed',by:'rules',evidence:[{kind:'quote',source:'message',text:'words',start:4,end:9}]}],
    ...overrides,
  };
}
/** Changes a built result and seals it again, so the check judges the change itself and not a broken seal. */
export async function resealed(result,change){
  const copy=structuredClone(result);
  change(copy);
  const body=Object.fromEntries(Object.entries(copy).filter(([key])=>key!=='sha256'));
  return {...body,sha256:await host.digestOf(body)};
}

export const REQUEST_HASH=sha256('technical qa request (example)');
export const QA_OUTPUT={
  confirmedIssues:[
    {issue:'Three linked pages answer 404',evidenceRefs:['claim:crawl-404']},
    {issue:'The largest image loads late on phones',evidenceRefs:['claim:lcp','claim:not-given']},
    'The sitemap lists a page that redirects',
  ],
  nonIssues:[{issue:'No hreflang tags on a one-language site',evidenceRefs:['source:crawl-example']}],
  severity:{overall:'medium',score:7},
  evidenceRefs:['claim:crawl-404','claim:lcp'],
  recommendedChecks:['Recrawl the three pages after the links are fixed','Measure the largest image on a real phone'],
  missingEvidence:['Field data from visitors on phones'],
};
/** A Technical QA draft receipt in the runner's shape (lib/types.ts InternalAIJobDraftReceipt). */
export function qaReceipt(overrides={}){
  return {
    schemaVersion:1,id:'internal_ai_draft_example',receiptKind:'internal-ai-draft',status:'succeeded',
    workspaceId:'ws-example',businessId:'biz-example',programId:'prog-example',commitmentId:null,
    recipeId:'technical_qa',recipeVersion:2,taskClass:'verification',riskClass:'high',
    requestHash:REQUEST_HASH,responseHash:sha256(JSON.stringify(QA_OUTPUT)),createdAt:STAMP,completedAt:'2026-12-10T09:00:05.000Z',
    provider:{routeId:'route-qa',providerId:'custom',providerLabel:'Custom',model:'qa-model',costTier:2,qualityTier:3,actualCost:null,actualCostEvidence:'unavailable'},
    timing:{latencyMs:1200},
    attempts:[{routeId:'route-qa',providerId:'custom',model:'qa-model',status:'succeeded',reason:''}],
    validation:{state:'passed',requiredFields:['confirmedIssues','nonIssues','severity','evidenceRefs','recommendedChecks','missingEvidence'],factReferenceState:'not-applicable',evidenceReferenceState:'passed',syntheticMetricGuard:'passed'},
    independentVerification:{required:true,routeId:'',state:'not-configured'},
    provenance:{approvedFactRefs:['fact:hours'],evidenceClaimIds:['claim:crawl-404','claim:lcp'],sourceRefs:['source:crawl-example']},
    output:QA_OUTPUT,error:'',
    safety:{draftOnly:true,executionReceipt:false,canonicalEvidence:false,decisionAuthority:'none',externalMutation:'forbidden',directGrowthActionCompilation:'forbidden',humanApprovalRequiredBeforeExternalUse:true},
    ...overrides,
  };
}

/** A fresh database in local mode, with the owner signed in. */
export function freshEnv(){
  const shim=migratedD1();
  testBindings.GROWTH_OS_LOCAL='true';
  testBindings.GROWTH_OS_REQUIRE_AUTH='false';
  testBindings.GROWTH_OS_LOCAL_OWNER_EMAIL=OWNER;
  return shim;
}
/** POST /api/studio. */
export async function askStudio(body){
  const response=await studioRoute.POST(new Request(ORIGIN+'/api/studio',{method:'POST',headers:{'content-type':'application/json',...SAME_ORIGIN},body:JSON.stringify(body)}));
  return {status:response.status,body:await response.json()};
}
/** POST /api/voice-desk with one action. */
export async function voiceAct(body){
  const response=await voiceRoute.POST(new Request(ORIGIN+'/api/voice-desk',{method:'POST',headers:{'content-type':'application/json',...SAME_ORIGIN},body:JSON.stringify(body)}));
  return {status:response.status,body:await response.json()};
}
/** GET /api/voice-desk. */
export async function voiceDesk(){
  const response=await voiceRoute.GET(new Request(ORIGIN+'/api/voice-desk',{headers:SAME_ORIGIN}));
  return {status:response.status,body:await response.json()};
}
const AI_JOB_COLUMNS=['id','workspace_id','business_id','program_id','recipe_id','recipe_version','task_class','risk_class','status','request_hash','response_hash','route_id','provider_id','provider_label','model','cost_tier','quality_tier','latency_ms','validator_state','independent_verification_state','attempts_json','approved_fact_refs_json','evidence_claim_ids_json','source_refs_json','output_json','error','created_at','completed_at'];
/**
 * Stores a workspace and a business for the owner, and three AI job receipts the way the runner stores them: a Technical QA
 * draft, a failed Technical QA run and a content-gap draft. Controlled fixtures, not the output of real AI calls.
 */
export function seedAiJobs(shim){
  const sql=shim.sqlite;
  sql.prepare("INSERT INTO workspaces (id,owner_email,name,plan,scan_credits,created_at,updated_at) VALUES ('ws-result',?,'Result test','trial',20,?,?)").run(OWNER,STAMP,STAMP);
  sql.prepare("INSERT INTO businesses (id,workspace_id,name,category,city,country,primary_goal,created_at,updated_at) VALUES ('biz-result','ws-result','Example restaurant','restaurant','Vilnius','Lithuania','grow',?,?)").run(STAMP,STAMP);
  const insert=sql.prepare(`INSERT INTO internal_ai_job_runs (${AI_JOB_COLUMNS.join(',')}) VALUES (${AI_JOB_COLUMNS.map(()=>'?').join(',')})`);
  const base={workspace_id:'ws-result',business_id:'biz-result',program_id:'prog-result',recipe_id:'technical_qa',recipe_version:2,task_class:'verification',risk_class:'high',
    request_hash:REQUEST_HASH,route_id:'route-qa',provider_id:'custom',provider_label:'Custom',model:'qa-model',cost_tier:2,quality_tier:3,latency_ms:1200,
    independent_verification_state:'not-configured',approved_fact_refs_json:'["fact:hours"]',evidence_claim_ids_json:'["claim:crawl-404","claim:lcp"]',source_refs_json:'["source:crawl-example"]',error:''};
  const rows=[
    {...base,id:'internal_ai_draft_result',status:'succeeded',validator_state:'passed',response_hash:sha256(JSON.stringify(QA_OUTPUT)),output_json:JSON.stringify(QA_OUTPUT),
      attempts_json:JSON.stringify([{routeId:'route-qa',providerId:'custom',model:'qa-model',status:'succeeded',reason:''}]),created_at:STAMP,completed_at:'2026-12-10T09:00:05.000Z'},
    {...base,id:'internal_ai_draft_failed',status:'failed',validator_state:'failed',response_hash:'',output_json:'{}',error:'The AI route returned no JSON.',
      attempts_json:JSON.stringify([{routeId:'route-qa',providerId:'custom',model:'qa-model',status:'failed',reason:'The answer was not JSON.'}]),created_at:'2026-12-10T08:30:00.000Z',completed_at:'2026-12-10T08:30:04.000Z'},
    {...base,id:'internal_ai_draft_gap',recipe_id:'content_gap',task_class:'reasoning',risk_class:'normal',status:'succeeded',validator_state:'passed',response_hash:sha256('content gap (example)'),
      output_json:JSON.stringify({gaps:[],priorityQuestions:[],proofNeeded:[],recommendedDestinations:[],missingEvidence:['Search data for the area']}),
      attempts_json:JSON.stringify([{routeId:'route-qa',providerId:'custom',model:'qa-model',status:'succeeded',reason:''}]),created_at:'2026-12-10T08:00:00.000Z',completed_at:'2026-12-10T08:00:03.000Z'},
  ];
  for(const row of rows)insert.run(...AI_JOB_COLUMNS.map(column=>row[column]));
}
/** GET /api/internal-ai-jobs. */
export async function aiJobs(){
  const response=await aiJobRoute.GET(new Request(ORIGIN+'/api/internal-ai-jobs',{headers:SAME_ORIGIN}));
  return {status:response.status,body:await response.json()};
}

/** Row counts of every table, to show a request stored nothing beyond what the endpoint already stored. */
export function tableCounts(shim){
  const tables=shim.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(row=>row.name);
  return Object.fromEntries(tables.map(name=>[name,shim.sqlite.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get().n]));
}

export const source=(path)=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
