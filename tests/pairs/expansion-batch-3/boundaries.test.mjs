// Expansion batch 3 refusals and edges, request by request the same on Node and PHP: table-like settings and inputs, unit
// and source matching, public https sources, candidate rules; generated kits carry the five packs, and a generated PHP
// client's cron script runs their care checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {build} from '../../helpers/standalone-crm.mjs';

const T=(d,h='10:00')=>`${d}T${h}:00.000Z`,n=T('2027-03-01');
const S=(actor,now,body)=>({as:'staff',actor,now,body});
const create=record=>S('ann',n,{action:'create-record',record});
const run=async(id,steps)=>{const r=await parity(id,steps);assert.equal(firstDifference(r.node,r.php),null,JSON.stringify(firstDifference(r.node,r.php))?.slice(0,1500));return i=>r.node[i];};
const code=f=>i=>f(i).body.code;

test('settings, rows and pack refusals behave alike',async()=>{
 const goal={title:'Goal',data:{ownerId:'ann',reviewDate:'2027-06-30'},config:{milestones:[{milestoneId:'a',target:5,unit:'x'}]}};
 const g=code(await run('goals-feedback',[create({...goal,config:{milestones:[]}}),create({...goal,config:{milestones:[{milestoneId:'a',target:5,unit:'x'},{milestoneId:'a',target:6,unit:'y'}]}}),
  create({...goal,config:{milestones:[{milestoneId:'a',target:0,unit:'x'}]}}),create({...goal,config:{milestones:[{milestoneId:'a',target:5,unit:'x',extra:1}]}}),create({...goal,config:{milestones:'a'}}),
  create({...goal,config:{milestones:[{milestoneId:'1',target:5,unit:'x'},{milestoneId:'0',target:2,unit:'x'}]}}),{as:'staff',now:n,query:{query:'record',id:'$5.id'}}]));
 assert.deepEqual([0,1,2,3,4].map(g),['invalid_config','invalid_config','invalid_config','invalid_config','invalid_config']);
 const rec={title:'Barista',data:{ownerId:'olga',retentionDays:180},config:{candidateRefs:['A'],positions:1}};
 const r=code(await run('recruiting',[create({...rec,data:{...rec.data,retentionDays:0}}),create({...rec,config:{candidateRefs:['A','A'],positions:1}}),create({...rec,config:{candidateRefs:['A'],positions:0}}),create(rec),
  S('ann',n,{action:'act',recordId:'$3.id',workflowAction:'reject',revision:1,input:{candidateRef:'Z',reason:'x'}})]));
 assert.deepEqual([0,1,2].map(r),['invalid_record','invalid_config','invalid_config']);assert.equal(r(4),'invalid_evidence','checklist evidence comes first');
 const sus={title:'Gas',data:{metric:'Gas',unit:'m3',quantity:10,methodRef:'Supplier factor',periodEnd:'2027-02-28'},config:{factorSource:'Supplier factor',factorVersion:'1',inputUnit:'m3',outputUnit:'kg CO2e',factorNumerator:2,factorDenominator:1,boundaryRef:'Scope 1',factorValidUntil:T('2027-12-31')}};
 const s=code(await run('sustainability-records',[create({...sus,config:{...sus.config,inputUnit:'kWh'}}),create({...sus,config:{...sus.config,factorSource:'Other'}}),create({...sus,config:{...sus.config,factorValidUntil:T('2027-01-01')}}),create({...sus,data:{...sus.data,quantity:-1}}),create({...sus,config:{...sus.config,factorDenominator:0}})]));
 assert.deepEqual([0,1,2,3,4].map(s),['invalid_config','invalid_config','invalid_config','invalid_record','invalid_config']);
 const tw={title:'List update',data:{sourceId:'UN list',jurisdiction:'UN',observedDate:'2027-03-01',reviewerId:'rita'},config:{observedAt:T('2027-03-01','08:00'),freshnessMinutes:60,sourceUrl:'https://main.un.org/securitycouncil/',jurisdiction:'UN'}};
 const t=code(await run('trade-watch',[create({...tw,config:{...tw.config,sourceUrl:'http://example.org/'}}),create({...tw,config:{...tw.config,sourceUrl:'https://user:pw@example.org/'}}),create({...tw,config:{...tw.config,jurisdiction:'EU'}}),create({...tw,config:{...tw.config,observedAt:T('2027-02-28')}}),create(tw),
  S('ann',n,{action:'add-evidence',recordId:'$4.id',kind:'document',description:'Page',content:'List page saved',observedAt:n,validUntil:T('2027-12-31')}),S('bob',n,{action:'verify-evidence',evidenceId:'$5.id',revision:1}),
  S('ann',n,{action:'act',recordId:'$4.id',workflowAction:'verify-source',revision:1,evidenceIds:['$5.id']})]));
 assert.deepEqual([0,1,2,3].map(t),['invalid_config','invalid_config','invalid_config','invalid_config']);assert.equal(t(7),'invalid_state','two hours after a one-hour window is stale');
 const fb={title:'Pulse',data:{privacyMode:'identified',minimumGroupSize:4},config:{questionRefs:['q']}};
 const f=code(await run('staff-feedback',[create(fb),create({...fb,data:{...fb.data,privacyMode:'secret',minimumGroupSize:5}})]));
 assert.deepEqual([0,1].map(f),['invalid_record','invalid_record'],'groups under five and unknown privacy modes are refused');
});

test('generated kits carry the five packs, and a generated PHP client runs their care checks from cron',async t=>{
 const ids=['recruiting','staff-feedback','goals-feedback','sustainability-records','trade-watch'];
 const node=build('node',ids),php=build('php',ids);
 for(const id of ids){
  assert.ok(node.output.has(`src/lib/growth-${id}-store.ts`)&&node.output.has(`src/app/api/admin/${id}/route.ts`),id+' node');
  const c=JSON.parse(php.text(`almachaab-app/growth-modules/${id}/contract.json`));assert.equal(c.workflow.id,id);assert.equal(c.records.kind,'workflow-records');
 }
 assert.equal(JSON.parse(php.text('almachaab-app/growth-modules/goals-feedback/contract.json')).ui.forms[0].fields.find(f=>f.name==='record.config.milestones').kind,'json','table settings are entered as JSON');
 const {servePhpClient}=await import('../../helpers/php-client-kit.mjs'),{execFileSync}=await import('node:child_process'),{join}=await import('node:path');
 const k=await servePhpClient(t,ids),obs=new Date(Date.now()-3*3_600_000).toISOString();
 const made=await k.call('/api/admin/trade-watch',{method:'POST',body:{action:'create-record',record:{title:'Old notice',data:{sourceId:'Customs',jurisdiction:'LT',observedDate:obs.slice(0,10),reviewerId:'rita'},config:{observedAt:obs,freshnessMinutes:60,sourceUrl:'https://www.lrmuitine.lt/',jurisdiction:'LT'}}}});
 assert.equal(made.status,200,JSON.stringify(made.body));
 for(const id of ids)assert.equal((await k.call(`/api/admin/${id}?query=ui`)).status,200,id);
 const cron=JSON.parse(execFileSync('php',[join(k.dir,'almachaab-app','growth-schedule.php')],{cwd:join(k.dir,'almachaab-app'),encoding:'utf8'}));
 assert.deepEqual(cron.results.filter(r=>ids.includes(r.module)).map(r=>r.module).sort(),[...ids].sort());
 assert.deepEqual(cron.results.find(r=>r.module==='trade-watch').result,{checked:1,opened:1,closed:0,open:1},JSON.stringify(cron));
});
