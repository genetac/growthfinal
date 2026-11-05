// Cash flow, the representative expansion capability: the C04 projection port agrees with the expansion kit's own
// calculation, and one scenario runs its whole life on the kernel evidence-workflow service, request by request the same
// on Node and PHP: inputs, an incomplete projection, review with verified evidence, independent approval, a scheduled
// care check that opens and later closes a finding, close with a receipt, export, erasure and append-only history.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {cashScenario} from '../../../client-runtime-adapters/modules/cash-flow/store.ts';
import * as kit from '../../../universal-engine/expansion-reference/src/calculations.mjs';

test('the C04 port gives the expansion kit result for every vector',()=>{
 const base={currency:'EUR',asOf:'2026-11-01',horizon:'2026-12-01'},f=(id,date,direction,amount,quality='fresh',kind='forecast')=>({id,economicEventId:'e-'+id,date,currency:'EUR',direction,kind,quality,amountMinor:amount});
 const vectors=[
  {...base,openingMinor:500000,flows:[f('f1','2026-11-05','in',250000),f('f2','2026-11-08','out',400000,'fresh','committed')]},
  {...base,openingMinor:-1200,flows:[f('a','2026-11-01','in',99),f('b','2026-12-01','out',1),f('c','2026-12-02','in',5)]},
  {...base,openingMinor:0,flows:[f('a','2026-11-10','in',7,'stale'),f('b','2026-11-11','in',3,'unknown'),f('c','2026-11-12','out',2)]},
  {...base,openingMinor:10,flows:[]},
  {...base,openingMinor:9_000_000_000_000,flows:[f('a','2026-11-02','in',900_000_000_000),f('b','2026-11-03','out',10_000_000_000_000,'fresh','actual')]},
 ];
 for(const v of vectors){
  const ours=cashScenario(v),theirs=kit.cashScenario({...v,openingMinor:String(v.openingMinor),flows:v.flows.map(x=>({...x,amountMinor:String(x.amountMinor)}))});
  assert.deepEqual({...ours,...(ours.status==='scenario'?{endingMinor:String(ours.endingMinor)}:{})},theirs,JSON.stringify(v));
 }
 assert.equal(cashScenario(vectors[0]).endingMinor,350000,'the kit behaviour vector');
});

const T=d=>d+'T10:00:00.000Z';
const ev=(actor,now,kind,description,content,until='2027-01-31T00:00:00.000Z')=>({as:'staff',actor,now:T(now),body:{action:'add-evidence',scenarioId:'$0.id',kind,description,content,observedAt:T(now),validUntil:until}});
const verify=(actor,now,step)=>({as:'staff',actor,now:T(now),body:{action:'verify-evidence',evidenceId:`$${step}.id`,revision:1}});
const flow=(now,flow,revision=0)=>({as:'staff',actor:'ann',now:T(now),body:{action:'save-flow',scenarioId:'$0.id',flow,revision}});

test('a scenario runs from draft to closed with evidence, care findings, export and erasure on Node and PHP alike',async()=>{
 const scenario={name:'Q4 plan',currency:'EUR',openingMinor:500000,asOf:'2026-11-01',horizon:'2026-12-01',minimumReserveMinor:300000,reviewBy:'2026-11-03'};
 const steps=[
  {as:'staff',actor:'ann',now:T('2026-11-01'),body:{action:'create-scenario',scenario,requestKey:'cash-scenario-key-0001'}},
  {as:'staff',actor:'ann',now:T('2026-11-01'),body:{action:'create-scenario',scenario,requestKey:'cash-scenario-key-0001'}},
  flow('2026-11-01',{label:'Card sales',economicEventId:'sales-nov',date:'2026-11-05',direction:'in',kind:'forecast',quality:'fresh',amountMinor:250000}),
  flow('2026-11-01',{label:'Rent',economicEventId:'rent-nov',date:'2026-11-08',direction:'out',kind:'committed',quality:'fresh',amountMinor:400000}),
  flow('2026-11-01',{label:'Refund from supplier',economicEventId:'refund-77',date:'2026-11-20',direction:'in',kind:'forecast',quality:'stale',amountMinor:1000}),
  {as:'staff',actor:'ann',now:T('2026-11-01'),query:{query:'flows',id:'$0.id'}},
  flow('2026-11-01',{label:'Sales again',economicEventId:'sales-nov',date:'2026-11-06',direction:'in',kind:'actual',quality:'fresh',amountMinor:5}),
  flow('2026-11-01',{id:'$4.id',label:'Refund from supplier',economicEventId:'refund-77',date:'2026-11-20',direction:'in',kind:'committed',quality:'fresh',amountMinor:1000},1),
  {as:'staff',actor:'ann',now:T('2026-11-01'),query:{query:'flows',id:'$0.id'}},
  ev('ann','2026-11-01','measurement','Bank statement 31 October','Statement balance 5000.00 EUR, checked against the opening balance'),
  verify('ann','2026-11-01',9),
  verify('bob','2026-11-01',9),
  {as:'staff',actor:'ann',now:T('2026-11-02'),body:{action:'act',scenarioId:'$0.id',workflowAction:'review',revision:1,evidenceIds:['$9.id']}},
  flow('2026-11-02',{label:'Late flow',economicEventId:'late',date:'2026-11-09',direction:'in',kind:'actual',quality:'fresh',amountMinor:1}),
  ev('bob','2026-11-02','approval','Owner sign-off','Approved in the November planning meeting'),
  verify('cat','2026-11-02',14),
  {as:'staff',actor:'ann',now:T('2026-11-02'),body:{action:'act',scenarioId:'$0.id',workflowAction:'approve',revision:2,evidenceIds:['$14.id']}},
  {as:'staff',actor:'bob',now:T('2026-11-02'),body:{action:'act',scenarioId:'$0.id',workflowAction:'approve',revision:2,evidenceIds:['$14.id']}},
  {as:'staff',actor:'scheduler',now:T('2026-11-04'),body:{action:'care-check'}},
  {as:'staff',actor:'scheduler',now:T('2026-12-02'),body:{action:'care-check'}},
  {as:'staff',actor:'ann',now:T('2026-12-02'),query:{query:'findings',open:'1'}},
  {as:'staff',actor:'ann',now:T('2026-12-02'),body:{action:'act',scenarioId:'$0.id',workflowAction:'close',revision:3,evidenceIds:[],input:{actualClosingMinor:340000,closingDate:'2026-11-30'}}},
  ev('ann','2026-12-02','receipt','Bank statement 1 December','Statement balance 3400.00 EUR'),
  verify('bob','2026-12-02',22),
  {as:'staff',actor:'ann',now:T('2026-12-02'),body:{action:'act',scenarioId:'$0.id',workflowAction:'close',revision:3,evidenceIds:['$22.id'],input:{actualClosingMinor:340000,closingDate:'2026-12-01'}}},
  {as:'staff',actor:'scheduler',now:T('2026-12-03'),body:{action:'care-check'}},
  {as:'staff',actor:'ann',now:T('2026-12-03'),query:{query:'scenario',id:'$0.id'}},
  {as:'staff',actor:'ann',now:T('2026-12-03'),query:{query:'export',id:'$0.id'}},
  {as:'owner',now:T('2026-12-03'),query:{query:'export',id:'$0.id'}},
  {as:'staff',actor:'ann',now:T('2026-12-03'),body:{action:'erase',scenarioId:'$0.id'}},
  {as:'owner',now:T('2026-12-03'),body:{action:'erase',scenarioId:'$0.id'}},
  {as:'staff',actor:'ann',now:T('2026-12-03'),query:{query:'scenarios'}},
  {as:'staff',actor:'ann',now:T('2026-12-03'),query:{query:'findings'}},
 ];
 const {node,php}=await parity('cash-flow',steps,["UPDATE growth_workflow_events SET actor='someone'","DELETE FROM growth_workflow_events","UPDATE growth_workflow_events SET detail_json='{}'"]);
 assert.equal(firstDifference(node,php),null,JSON.stringify(firstDifference(node,php))?.slice(0,1500));
 const b=i=>node[i].body;
 assert.equal(b(0).state,'draft');assert.equal(b(1).replayed,true);
 assert.equal(b(5).projection,'incomplete','a stale flow in the period gives no balance');assert.equal(b(5).endingMinor,null);
 assert.equal(b(6).code,'conflict','one economic event is recorded once');
 assert.equal(b(8).projection,'scenario');assert.equal(b(8).endingMinor,351000);
 assert.equal(b(10).code,'forbidden','evidence is verified by someone else');assert.equal(b(11).verifiedBy,'bob');
 assert.equal(b(12).state,'reviewed');assert.equal(b(12).facts.projection.endingMinor,351000);assert.equal(b(12).facts.reserveBreached,false);
 assert.equal(b(13).code,'invalid_state','inputs are fixed after the review');
 assert.equal(b(16).code,'forbidden','the creator cannot approve');assert.equal(b(17).state,'approved');
 assert.deepEqual(b(18),{checked:1,opened:0,closed:0,open:0});
 assert.deepEqual(b(19),{checked:1,opened:1,closed:0,open:1});assert.deepEqual(b(20).findings.map(f=>f.rule),['close_due']);
 assert.equal(b(21).code,'invalid_evidence','close needs a receipt');
 assert.equal(b(24).state,'closed');assert.equal(b(24).facts.varianceMinor,-11000);assert.equal(b(24).facts.actualClosingMinor,340000);
 assert.deepEqual(b(25),{checked:1,opened:0,closed:1,open:0},'only a passing check closes the finding');
 const d=b(26);assert.equal(d.workflow.history.map(h=>h.action).join(' '),'created review approve finding-opened close finding-closed');
 assert.equal(d.workflow.evidence.length,3);assert.ok(d.workflow.evidence.every(e=>e.current&&e.sha256.length===64));assert.equal(d.workflow.assurance.providerVerified,false);
 assert.equal(node[27].status,403,'export is for the owner');assert.equal(b(28).format,'growth-cash-flow-v1');assert.equal(b(28).flows.length,3);
 assert.equal(node[29].status,403);assert.deepEqual(b(30),{erased:true});assert.equal(Object.keys(b(31).scenarios).length,0,"normalized empty list");
 assert.ok(b(32).findings.every(f=>f.detail===null),'erasure clears finding detail');
 for(const i of [0,1,2])assert.match(String(php[steps.length+i]?.sqlError),/append_only/,'history is append-only');
});

test('an operations backup carries scenarios, workflows and evidence, passes its restore drill and restores the same scenario',async()=>{
 const {DatabaseSync}=await import('node:sqlite'),{mkdtempSync,rmSync}=await import('node:fs'),{tmpdir}=await import('node:os'),path=await import('node:path');
 const {CashFlowStore}=await import('../../../client-runtime-adapters/modules/cash-flow/store.ts'),{OperationsStore}=await import('../../../client-runtime-adapters/modules/operations/store.ts');
 const dir=mkdtempSync(path.join(tmpdir(),'cash-flow-recovery-')),file=path.join(dir,'engagement.db'),db=new DatabaseSync(file);
 try{
  const cash=new CashFlowStore(db,'local');cash.migrate();const ops=new OperationsStore(db,'local',{dbFile:file,backupDir:path.join(dir,'backups')});ops.migrate();
  const s=cash.createScenario({name:'Spring',currency:'EUR',openingMinor:1000,asOf:'2026-11-01',horizon:'2026-11-30',minimumReserveMinor:0},'ann',T('2026-11-01'));
  cash.saveFlow(s.id,{label:'Sale',economicEventId:'s1',date:'2026-11-02',direction:'in',kind:'actual',quality:'fresh',amountMinor:500},0,'ann',T('2026-11-01'));
  const e=cash.addEvidence(s.id,{kind:'measurement',description:'Statement',content:'Balance 10.00',observedAt:T('2026-11-01'),validUntil:T('2026-12-31')},'ann',T('2026-11-01'));
  cash.verifyEvidence(e.id,1,'bob',T('2026-11-01'));cash.act(s.id,'review',1,[e.id],{},'ann',T('2026-11-02'));
  const backup=ops.backup('owner',T('2026-11-02')),drill=await ops.drill(backup.id,'owner',T('2026-11-02'));
  assert.equal(drill.ok,true,JSON.stringify(drill));
  const restored=new DatabaseSync(path.join(dir,'backups',backup.file)),again=new CashFlowStore(restored,'local');again.migrate();
  try{const a=cash.detail(s.id,T('2026-11-03')),b=again.detail(s.id,T('2026-11-03'));assert.deepEqual(b,a);assert.equal(b.workflow.state,'reviewed');assert.equal(b.workflow.evidence[0].current,true);}
  finally{restored.close();}
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test('a generated PHP client serves the pack through its router and the kit cron script runs the care check',async t=>{
 const {servePhpClient}=await import('../../helpers/php-client-kit.mjs'),{execFileSync}=await import('node:child_process'),{join}=await import('node:path');
 const k=await servePhpClient(t,['cash-flow']),post=body=>k.call('/api/admin/cash-flow',{method:'POST',body}),today=new Date().toISOString().slice(0,10),day=n=>new Date(Date.now()+n*86_400_000).toISOString().slice(0,10);
 const ui=await k.call('/api/admin/cash-flow?query=ui');assert.equal(ui.status,200);assert.equal(ui.body.ui.title,'Cash flow');
 const s=await post({action:'create-scenario',scenario:{name:'Kit check',currency:'EUR',openingMinor:1000,asOf:day(-1),horizon:day(30),minimumReserveMinor:5000},requestKey:'kit-cash-scenario-0001'});
 assert.equal(s.status,200,JSON.stringify(s.body));assert.equal(s.body.state,'draft');
 assert.equal((await post({action:'save-flow',scenarioId:s.body.id,flow:{label:'Deposit',economicEventId:'d1',date:day(2),direction:'in',kind:'committed',quality:'fresh',amountMinor:2000},revision:0})).status,200);
 const e=await post({action:'add-evidence',scenarioId:s.body.id,kind:'measurement',description:'Statement',content:'Balance 10.00',observedAt:new Date(Date.now()-60_000).toISOString(),validUntil:day(10)+'T00:00:00.000Z'});
 assert.equal(e.status,200,JSON.stringify(e.body));
 const self=await post({action:'verify-evidence',evidenceId:e.body.id,revision:1});assert.equal(self.status,403,'the signed-in owner cannot verify their own evidence');
 const cron=JSON.parse(execFileSync('php',[join(k.dir,'almachaab-app','growth-schedule.php')],{cwd:join(k.dir,'almachaab-app'),encoding:'utf8'}));
 const job=cron.results.find(r=>r.module==='cash-flow');assert.equal(job.command,'care-check');assert.deepEqual(job.result,{checked:1,opened:1,closed:0,open:1},JSON.stringify(cron));
 const f=await k.call('/api/admin/cash-flow?query=findings&open=1');assert.equal(f.body.findings[0].rule,'cash_reserve');assert.equal(f.body.findings[0].detail.endingMinor,3000);
 assert.equal(today.length,10);
});
