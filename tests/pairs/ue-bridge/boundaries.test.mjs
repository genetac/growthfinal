// UE Bridge v0.1 refusals and edges: the shared contract file matches the engine; the engine refuses malformed, mis-scoped
// and mismatched events; the operating mode refuses unsafe settings on both runtimes; delivery classifies responses the
// same way on Node and PHP (acknowledged, retry with backoff, credential repair, dead letters, requeue); an event never
// outlives a rolled-back change; and generated kits carry the bridge.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomUUID} from 'node:crypto';
import {ScopedStore,ueSettings,ueOutboxSchema} from '../../../client-runtime-adapters/kernel/node/kernel.ts';
import {deliverUeOutbox,requeueUeEvent} from '../../../client-runtime-adapters/kernel/node/bridge.ts';
import {build} from '../../helpers/standalone-crm.mjs';
import {codec} from '../../../universal-engine/src/core.mjs';
import {SQLiteDriver,Store} from '../../../universal-engine/src/store.mjs';
import {Engine} from '../../../universal-engine/src/engine.mjs';
import {Bridge,BRIDGE_EVENTS} from '../../../universal-engine/src/bridge.mjs';

const contract=JSON.parse(readFileSync('contracts/ue-bridge-v1.json','utf8'));
const TOKEN='ue1.dGVzdA.0123456789abcdef0123456789abcdef.abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
const ok={GROWTH_UE_MODE:'CONNECTED',GROWTH_UE_URL:'https://ue.example.test',GROWTH_UE_TOKEN:TOKEN,GROWTH_UE_BUSINESS:'alpha',GROWTH_UE_INSTALLATION:'gf-alpha'};
const envelope=(over={})=>{const id=randomUUID(),rec=randomUUID();return {eventId:id,eventType:'care.finding.opened',schemaVersion:1,businessId:'alpha',installationId:'gf-alpha',source:{application:'growthfinal',moduleId:'cash-flow',runtime:'node'},entity:{type:'care-finding',id:rec+':cash_reserve'},occurredAt:'2027-05-01T10:00:00.000Z',correlationId:id,classification:'internal',payload:{recordId:rec,rule:'cash_reserve',reason:'manual_amount_threshold',openedAt:'2027-05-01T10:00:00.000Z'},...over};};

test('the contract file and the engine agree, and the engine refuses malformed or mis-scoped events',async t=>{
 assert.deepEqual(Object.keys(contract.events).sort(),Object.keys(BRIDGE_EVENTS).sort());
 for(const [k,v] of Object.entries(contract.events))assert.deepEqual({schemaVersion:v.schemaVersion,entity:v.entity,payload:v.payload},{schemaVersion:BRIDGE_EVENTS[k].schemaVersion,entity:BRIDGE_EVENTS[k].entity,payload:BRIDGE_EVENTS[k].payload},k);
 const store=new Store(new SQLiteDriver(),codec(randomBytes(32)));await store.initialize();await store.bootstrap('growthfinal','G');t.after(()=>store.close());
 const engine=new Engine(store),bridge=new Bridge(engine),tok=(await engine.security.issue({tenant:'growthfinal',actor:'install',grant:{actions:['bridge.event'],businesses:['alpha']},expiresAt:Date.now()+86400000})).token;
 const code=async(e,business='alpha',key=e.eventId)=>{try{await bridge.ingest(tok,business,key,e);return 'ok';}catch(x){return x.code;}};
 const base=envelope();
 assert.equal(await code(base),'ok');
 assert.equal(await code(envelope({eventType:'care.finding.renamed'})),'unsupported_event');
 assert.equal(await code(envelope({schemaVersion:2})),'unsupported_event');
 assert.equal(await code(envelope({businessId:'beta'})),'forbidden');
 assert.equal(await code(envelope(),'beta'),'forbidden','the token grants alpha only');
 assert.equal(await code(envelope({classification:'restricted'})),'invalid_input');
 assert.equal(await code({...envelope(),extra:1}),'invalid_input');
 assert.equal(await code(envelope(),'alpha','other-key-000000000001'),'invalid_input','the key must be the event ID');
 const e=envelope();e.payload={...e.payload,recordId:'not-a-uuid'};assert.equal(await code(e),'invalid_input');
 const m=envelope();m.entity={type:'care-finding',id:randomUUID()+':other'};assert.equal(await code(m),'invalid_input','the entity must be the finding');
 const changed={...base,payload:{...base.payload,reason:'changed'}};assert.equal(await code(changed),'idempotency_conflict','a reused event ID with other content is refused');
 const closedFirst=envelope({eventType:'care.finding.closed'});closedFirst.payload.closedAt='2027-05-02T10:00:00.000Z';
 assert.deepEqual(await bridge.ingest(tok,'alpha',closedFirst.eventId,closedFirst),{alert:null,created:false,ignored:'no open alert for this finding'});
});

test('operating mode settings refuse unsafe values alike on Node and PHP',()=>{
 const cases=[{},{GROWTH_UE_MODE:'local'},{...ok},{...ok,GROWTH_UE_URL:'http://ue.example.test'},{...ok,GROWTH_UE_URL:'http://127.0.0.1:4188'},{...ok,GROWTH_UE_TOKEN:'short'},{...ok,GROWTH_UE_BUSINESS:'../alpha'},{...ok,GROWTH_UE_INSTALLATION:''},{...ok,GROWTH_UE_MODE:'UE_MANAGED'},{...ok,GROWTH_UE_MODE:'turbo'}];
 for(const env of cases){
  const node=ueSettings(env);
  const r=spawnSync('php',['tests/helpers/php-kernel-eval.php'],{input:JSON.stringify({calls:[['Ue::settings',[]]]}),encoding:'utf8',env:{...process.env,GROWTH_UE_MODE:'',GROWTH_UE_URL:'',GROWTH_UE_TOKEN:'',GROWTH_UE_BUSINESS:'',GROWTH_UE_INSTALLATION:'',...env}});
  const php=JSON.parse(r.stdout)[0].value;
  assert.deepEqual({mode:php.mode,problem:php.problem??null},{mode:node.mode,problem:node.problem??null},JSON.stringify(env));
 }
 assert.equal(ueSettings({}).mode,'LOCAL');assert.equal(ueSettings(ok).problem,undefined);assert.match(ueSettings({...ok,GROWTH_UE_URL:'http://ue.example.test'}).problem,/https/);
 assert.equal(ueSettings({...ok,GROWTH_UE_MODE:'UE_MANAGED'}).mode,'LOCAL','UE_MANAGED never switches the authoritative store');
});

test('delivery classifies outcomes alike on Node and PHP, with backoff, dead letters and requeue',async()=>{
 const rows=[0,1,2,3,4,5].map(i=>({id:randomUUID(),envelope:{n:i},attempts:i===5?19:0}));
 const responses=[{status:200},{status:400,code:'invalid_input'},{status:401},{fail:true},{status:503},{fail:true}];
 const runs=[{now:'2027-01-02T00:00:00.000Z'},{now:'2027-01-02T00:00:30.000Z'}];
 const db=new DatabaseSync(':memory:');db.exec(ueOutboxSchema);
 const ins=db.prepare("INSERT INTO growth_ue_outbox(tenant_id,event_id,event_type,schema_version,business_id,installation_id,envelope_json,status,attempts,next_attempt_at,created_at) VALUES('local',?,?,1,'alpha','gf',?,?,?,?,?)");
 rows.forEach((r,i)=>ins.run(r.id,'care.finding.opened',JSON.stringify(r.envelope),'pending',r.attempts,'2027-01-01T00:00:00.000Z',`2027-01-01T00:00:0${i}.000Z`));
 const script=[...responses],calls=[];
 const fetcher=async(url,init)=>{calls.push({url,auth:init.headers.authorization,body:JSON.parse(init.body)});const r=script.shift();if(r.fail)throw Error('network');return {status:r.status,json:async()=>r.code?{error:{code:r.code}}:{ok:true}};};
 const nodeReports=[];for(const run of runs)nodeReports.push(await deliverUeOutbox(db,{env:ok,fetcher,now:()=>run.now}));
 const nodeRows=db.prepare('SELECT event_id,status,attempts,next_attempt_at,last_error FROM growth_ue_outbox ORDER BY created_at').all().map(r=>({...r}));
 const p=spawnSync('php',['tests/helpers/php-ue-deliver.php'],{input:JSON.stringify({env:ok,rows,responses,runs}),encoding:'utf8'});
 const php=JSON.parse(p.stdout);
 assert.deepEqual(php.rows,nodeRows);assert.deepEqual(php.reports,nodeReports);assert.deepEqual(php.calls,calls);
 assert.deepEqual(nodeRows.map(r=>[r.status,r.last_error]),[['acknowledged',null],['dead','invalid_input'],['retry','credential_rejected'],['retry','network_or_timeout'],['retry','http_503'],['dead','network_or_timeout']]);
 assert.equal(nodeRows[2].next_attempt_at,'2027-01-02T00:01:00.000Z','first retry after one minute');
 assert.equal(nodeReports[1].attempted,0,'nothing is due 30 seconds later');
 assert.equal(calls[0].url,'https://ue.example.test/v1/command');assert.equal(calls[0].auth,'Bearer '+TOKEN);assert.deepEqual(Object.keys(calls[0].body),['business','operation','key','input']);
 assert.equal(calls[0].body.key,rows[0].id);
 assert.deepEqual(requeueUeEvent(db,rows[1].id,'operator','2027-01-03T00:00:00.000Z'),{requeued:true});assert.deepEqual(requeueUeEvent(db,rows[0].id,'operator','2027-01-03T00:00:00.000Z'),{requeued:false},'an acknowledged event is never resent');
 const local=await deliverUeOutbox(db,{env:{},fetcher:()=>{throw Error('must not send');}});assert.equal(local.mode,'LOCAL');assert.equal(local.attempted,0);
 const broken=await deliverUeOutbox(db,{env:{...ok,GROWTH_UE_TOKEN:'x'},fetcher:()=>{throw Error('must not send');}});assert.match(broken.problem,/TOKEN/);assert.equal(broken.attempted,0);
});

test('an event never outlives a rolled-back change, and generated kits carry the bridge',()=>{
 class Probe extends ScopedStore{migrate(){this.migrateKernel();}fail(now){return this.tx(()=>{this.ueEmit('care.finding.opened','probe',{type:'care-finding',id:'x:y'},{},now);throw Error('business rule failed');});}}
 const db=new DatabaseSync(':memory:'),p=new Probe(db,'local');p.migrate();
 const keys=Object.keys(ok),old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));Object.assign(process.env,ok);
 try{assert.throws(()=>p.fail('2027-01-01T00:00:00.000Z'),/business rule failed/);}finally{for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}}
 assert.equal(db.prepare('SELECT count(*) n FROM growth_ue_outbox').get().n,0);
 const node=build('node',['cash-flow']),php=build('php',['cash-flow']);
 assert.ok(node.output.has('src/lib/growth-kernel-bridge.ts'));assert.match(node.text('scripts/growth-schedule.mts'),/deliverUeOutbox\(moduleDatabase\(\)/);
 assert.ok(php.output.has('almachaab-app/src/Growth/Bridge.php'));assert.match(php.text('almachaab-app/growth-schedule.php'),/UeBridge::deliver/);
 for(const f of [...php.output.keys()].filter(f=>/\.(php|json|ts|mts)$/.test(f)))assert.doesNotMatch(php.text(f),/ue1\.[A-Za-z0-9_-]+\.[a-f0-9]{32}\./,'no token is written into a kit');
});
