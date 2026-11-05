// UE installation health refusals: the engine accepts counts and times only and refuses extra fields, wrong entities,
// negative counts and bad times; one business cannot read or write another's health; LOCAL mode and broken settings send
// nothing; a failed send is reported without failing the run; operator thresholds are checked; kits call the report.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {ueOutboxSchema} from '../../../client-runtime-adapters/kernel/node/kernel.ts';
import {reportUeHealth} from '../../../client-runtime-adapters/kernel/node/bridge.ts';
import {healthThresholds} from '../../../universal-engine/src/runtime.mjs';
import {HEALTH_STATES} from '../../../universal-engine/src/bridge.mjs';
import {startUe,ueCall} from '../../helpers/ue-test-server.mjs';
import {build} from '../../helpers/standalone-crm.mjs';

const T='2027-05-01T10:00:00.000Z';
const payload=()=>({reportedAt:T,scheduled:{jobs:1,failed:0,skipped:0},outbox:{pending:0,leased:0,retry:0,dead:0},oldestPendingAt:null,deliveryFailed:false,care:{lastCheckAt:null,modules:0,openFindings:0}});
const report=(over={},business='alpha',installation='gf-alpha')=>{const id=randomUUID();return {eventId:id,eventType:'installation.health_reported',schemaVersion:1,businessId:business,installationId:installation,source:{application:'growthfinal',moduleId:'kernel',runtime:'node'},entity:{type:'installation',id:installation},occurredAt:T,correlationId:id,classification:'internal',payload:payload(),...over};};

test('the engine refuses malformed health reports and keeps businesses apart',async t=>{
 const ue=await startUe();t.after(()=>ue.close());const url=await ue.listen();
 const send=(e,token=ue.tokens.alphaInstall,business=e.businessId)=>ueCall(url,token,'/v1/command',{business,operation:'bridge.event',key:e.eventId,input:e});
 assert.equal((await send(report())).status,200);
 const p=payload();
 for(const [over,why] of [
  [{payload:{...p,amountMinor:5000}},'an extra field such as an amount'],
  [{payload:{...p,care:{...p.care,lastError:'disk full'}}},'error text'],
  [{payload:{...p,outbox:{...p.outbox,dead:-1}}},'a negative count'],
  [{payload:{...p,scheduled:{...p.scheduled,jobs:1.5}}},'a fraction'],
  [{payload:{...p,reportedAt:'yesterday'}},'a bad time'],
  [{payload:{...p,deliveryFailed:'no'}},'a non-boolean flag'],
  [{entity:{type:'installation',id:'gf-other'}},'another installation'],
  [{entity:{type:'care-finding',id:'gf-alpha'}},'a wrong entity type'],
  [{source:{application:'growthfinal',moduleId:'cash-flow',runtime:'node'}},'a module instead of the kernel'],
  [{schemaVersion:2},'an unknown schema version']])
  assert.equal((await send(report(over))).status,400,why);
 // Beta cannot write Alpha's health or read it; Alpha's view never lists Beta's installations.
 assert.equal((await send(report({},'alpha','gf-alpha'),ue.tokens.betaInstall,'alpha')).status,403);
 assert.equal((await send(report({},'beta','gf-beta'),ue.tokens.betaInstall)).status,200);
 assert.equal((await ueCall(url,ue.tokens.betaManager,'/v1/health?business=alpha')).status,403);
 const alpha=(await ueCall(url,ue.tokens.alphaManager,'/v1/health?business=alpha')).body;
 assert.deepEqual(alpha.dimensions.find(d=>d.id==='application').installations.map(i=>i.id),['gf-alpha']);
 assert.equal((await ueCall(url,ue.tokens.alphaInstall,'/v1/health?business=alpha')).status,403,'an installation token cannot read the health view');
 // Every state the view uses is in the shared vocabulary.
 for(const d of alpha.dimensions){assert.ok(HEALTH_STATES.includes(d.state),d.id);for(const c of d.components??[])assert.ok(HEALTH_STATES.includes(c.state));}
});

test('the client sends nothing in LOCAL mode or with broken settings, reports failures, and kits call the report',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(ueOutboxSchema);
 const input={scheduled:{results:[]},delivery:{}},never=()=>{throw Error('must not send');};
 const TOKEN='ue1.dGVzdA.0123456789abcdef0123456789abcdef.abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
 const ok={GROWTH_UE_MODE:'CONNECTED',GROWTH_UE_URL:'https://ue.example.test',GROWTH_UE_TOKEN:TOKEN,GROWTH_UE_BUSINESS:'alpha',GROWTH_UE_INSTALLATION:'gf-alpha'};
 assert.deepEqual(await reportUeHealth(db,input,{env:{},fetcher:never}),{sent:false,skipped:'LOCAL mode'});
 assert.deepEqual(await reportUeHealth(db,input,{env:{...ok,GROWTH_UE_MODE:'UE_MANAGED'},fetcher:never}),{sent:false,skipped:'LOCAL mode'});
 assert.deepEqual(await reportUeHealth(db,input,{env:{...ok,GROWTH_UE_URL:'http://ue.example.test'},fetcher:never}),{sent:false,skipped:'configuration problem'});
 assert.deepEqual(await reportUeHealth(db,input,{env:ok,fetcher:async()=>{throw Error('offline');}}),{sent:false,status:null,error:'network_or_timeout'});
 assert.deepEqual(await reportUeHealth(db,input,{env:ok,fetcher:async()=>({status:403,json:async()=>({})})}),{sent:false,status:403,error:'credential_rejected'});
 assert.deepEqual(await reportUeHealth(db,input,{env:ok,fetcher:async()=>({status:400,json:async()=>({error:{code:'invalid_input'}})})}),{sent:false,status:400,error:'invalid_input'});
 // Operator thresholds.
 assert.deepEqual(healthThresholds({reportStaleMinutes:30}),{reportStaleMinutes:30});
 for(const bad of [{reportStaleMinutes:1},{careCheckHours:1.5},{unknown:5},{jobOverdueMinutes:'15'}])
  assert.throws(()=>healthThresholds(bad),{code:'invalid_configuration'},JSON.stringify(bad));
 // Generated kits send the report after delivery; neither writes a token.
 const node=build('node',['cash-flow']),php=build('php',['cash-flow']);
 assert.match(node.text('scripts/growth-schedule.mts'),/reportUeHealth\(moduleDatabase\(\),\{scheduled:report,delivery:ue\}/);
 assert.match(php.text('almachaab-app/growth-schedule.php'),/UeBridge::reportHealth\(/);
 assert.match(node.text('src/lib/growth-kernel-bridge.ts'),/installation\.health_reported/);
 assert.match(php.text('almachaab-app/src/Growth/Bridge.php'),/function reportHealth/);
});
