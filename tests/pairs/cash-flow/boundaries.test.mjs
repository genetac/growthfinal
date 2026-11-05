// Cash flow refusals and edges, request by request the same on Node and PHP: bad scenarios and flows, a reserve breach that
// a care check opens and only a passing check closes, revoked and expired evidence, evidence replacement rules, revision
// checks, sign-in, owner, origin, disabled-module and business-scope guards; and the generated kits carry the pack.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {build} from '../../helpers/standalone-crm.mjs';

const T=d=>d+'T10:00:00.000Z',S=(actor,now,body)=>({as:'staff',actor,now:T(now),body});
const base={name:'Winter',currency:'EUR',openingMinor:100000,asOf:'2026-11-01',horizon:'2026-11-30',minimumReserveMinor:50000};

test('bad inputs, reserve care, evidence revocation and replacement, and guards behave alike on Node and PHP',async()=>{
 const create=(scenario,key)=>S('ann','2026-11-01',{action:'create-scenario',scenario,...(key?{requestKey:key}:{})});
 const flow=(f,revision=0,now='2026-11-01')=>S('ann',now,{action:'save-flow',scenarioId:'$0.id',flow:f,revision});
 const ev=(actor,now,kind,validUntil='2026-12-31T00:00:00.000Z',observedAt=T(now))=>S(actor,now,{action:'add-evidence',scenarioId:'$0.id',kind,description:kind+' check',content:kind+' recorded by '+actor,observedAt,validUntil});
 const steps=[
  create(base),
  create({...base,horizon:'2026-10-01'}),
  create({...base,horizon:'2028-01-01'}),
  create({...base,currency:'XXX'}),
  create({...base,openingMinor:1.5}),
  create({...base,extra:true}),
  create({...base,name:'Other',minimumReserveMinor:'50000'}),
  create(base,'short'),
  flow({label:'Equipment',economicEventId:'oven',date:'2026-11-10',direction:'out',kind:'committed',quality:'fresh',amountMinor:80000}),
  flow({label:'Wrong currency',economicEventId:'usd',date:'2026-11-10',direction:'in',kind:'actual',quality:'fresh',amountMinor:1,currency:'USD'}),
  flow({label:'Negative',economicEventId:'neg',date:'2026-11-10',direction:'in',kind:'actual',quality:'fresh',amountMinor:-5}),
  flow({label:'Bad kind',economicEventId:'k',date:'2026-11-10',direction:'sideways',kind:'actual',quality:'fresh',amountMinor:5}),
  flow({id:'$8.id',label:'Equipment',economicEventId:'oven',date:'2026-11-10',direction:'out',kind:'committed',quality:'fresh',amountMinor:80000},0),
  S('scheduler','2026-11-02',{action:'care-check'}),
  {as:'staff',actor:'ann',now:T('2026-11-02'),query:{query:'findings',open:'1'}},
  S('ann','2026-11-02',{action:'void-flow',scenarioId:'$0.id',flowId:'$8.id',revision:1,reason:'Oven purchase postponed'}),
  S('ann','2026-11-02',{action:'void-flow',scenarioId:'$0.id',flowId:'$8.id',revision:2,reason:'Again'}),
  S('scheduler','2026-11-03',{action:'care-check'}),
  ev('ann','2026-11-03','measurement'),
  S('bob','2026-11-03',{action:'verify-evidence',evidenceId:'$18.id',revision:2}),
  S('bob','2026-11-03',{action:'verify-evidence',evidenceId:'$18.id',revision:1}),
  S('cat','2026-11-03',{action:'verify-evidence',evidenceId:'$18.id',revision:2}),
  S('ann','2026-11-03',{action:'act',scenarioId:'$0.id',workflowAction:'approve',revision:1,evidenceIds:['$18.id']}),
  S('ann','2026-11-03',{action:'act',scenarioId:'$0.id',workflowAction:'review',revision:1,evidenceIds:['$18.id'],input:{note:'x'}}),
  S('ann','2026-11-03',{action:'act',scenarioId:'$0.id',workflowAction:'review',revision:1,evidenceIds:['$18.id']}),
  ev('dan','2026-11-03','measurement'),
  S('bob','2026-11-03',{action:'verify-evidence',evidenceId:'$25.id',revision:1}),
  S('ann','2026-11-03',{action:'act',scenarioId:'$0.id',workflowAction:'replace-evidence',revision:2,evidenceIds:['$25.id'],input:{replacedEvidenceId:'$18.id',replacementEvidenceId:'$25.id'}}),
  S('bob','2026-11-03',{action:'act',scenarioId:'$0.id',workflowAction:'replace-evidence',revision:2,evidenceIds:['$25.id'],input:{replacedEvidenceId:'$18.id',replacementEvidenceId:'$25.id'}}),
  S('bob','2026-11-04',{action:'revoke-evidence',evidenceId:'$25.id',revision:2,reason:'Statement belonged to another account'}),
  ev('bob','2026-11-04','approval'),
  S('cat','2026-11-04',{action:'verify-evidence',evidenceId:'$30.id',revision:1}),
  S('bob','2026-11-04',{action:'act',scenarioId:'$0.id',workflowAction:'approve',revision:3,evidenceIds:['$30.id']}),
  S('scheduler','2026-11-04',{action:'care-check'}),
  ev('ann','2026-11-04','receipt','2026-11-03T00:00:00.000Z'),
  ev('ann','2026-11-04','receipt','2026-12-31T00:00:00.000Z','2026-11-05T00:00:00.000Z'),
  S('ann','2026-11-04',{action:'add-evidence',scenarioId:'$0.id',kind:'opinion',description:'x',content:'y',observedAt:T('2026-11-04'),validUntil:T('2026-12-01')}),
  {as:'anon',query:{query:'scenarios'}},
  {as:'disabled',query:{query:'scenarios'}},
  {as:'staff',crossOrigin:true,body:{action:'care-check'}},
  {as:'staff',tenant:'other',query:{query:'scenarios'}},
  {as:'staff',tenant:'other',query:{query:'scenario',id:'$0.id'}},
  {as:'staff',query:{query:'scenario',id:'not-a-uuid'}},
  S('ann','2026-11-04',{action:'act',scenarioId:'$0.id',workflowAction:'launch',revision:3}),
  S('ann','2026-11-04',{action:'act',scenarioId:'$0.id',workflowAction:'review',revision:3}),
  {as:'staff',actor:'ann',now:T('2026-11-04'),query:{query:'history',id:'$0.id'}},
 ];
 const {node,php}=await parity('cash-flow',steps);
 assert.equal(firstDifference(node,php),null,JSON.stringify(firstDifference(node,php))?.slice(0,1500));
 const code=i=>node[i].body.code;
 assert.deepEqual([1,2,3,4,5,6,7].map(code),['invalid_scenario','invalid_scenario','invalid_currency','invalid_amount','invalid_scenario','invalid_amount','invalid_request']);
 assert.deepEqual([9,10,11,12].map(code),['invalid_currency','invalid_amount','invalid_flow','stale_revision']);
 assert.deepEqual(node[13].body,{checked:1,opened:1,closed:0,open:1},'a projected end of 200.00 is below the 500.00 reserve');
 assert.deepEqual(node[14].body.findings.map(f=>f.rule),['cash_reserve']);
 assert.ok(node[14].body.findings.some(f=>f.rule==='cash_reserve'&&f.detail.endingMinor===20000));
 assert.equal(code(16),'invalid_state','a voided flow is voided once');
 assert.equal(node[17].body.closed>=1,true,'the reserve finding closes only after a passing check');
 assert.equal(code(19),'stale_revision');assert.equal(node[20].body.verifiedBy,'bob');assert.equal(code(21),'invalid_state','verified once');
 assert.equal(code(22),'invalid_state','approve is not available in draft');assert.equal(code(23),'invalid_input','review takes no input');assert.equal(node[24].body.state,'reviewed');
 assert.equal(code(27),'forbidden','the workflow creator cannot replace its evidence');assert.deepEqual(node[28].body.appliedEvidence.length,1);
 assert.equal(node[29].body.revoked,true);
 assert.equal(code(32),'invalid_evidence','approval needs the earlier evidence to be current');
 assert.ok(node[33].body.opened>=1,'revoked evidence opens a workflow evidence finding');
 assert.deepEqual([34,35,36].map(code),['invalid_evidence','invalid_evidence','invalid_evidence']);
 assert.equal(node[37].status,401);assert.equal(node[38].status,404);assert.equal(node[39].status,403);
 assert.equal(Object.keys(node[40].body.scenarios).length,0,'another business scope sees nothing');assert.equal(code(41),'not_found');assert.equal(code(42),'invalid_request');
 assert.equal(code(43),'invalid_request');assert.equal(code(44),'invalid_state');
 assert.ok(node[45].body.history.some(h=>h.action==='evidence-revoked'&&h.detail.reason.includes('another account')));
});

test('generated Node and PHP kits carry the pack, its workflow contract, the kernel service and the scheduled check',()=>{
 for(const runtime of ['node','php']){
  const kit=build(runtime,['cash-flow']),paths=[...kit.output.keys()];
  if(runtime==='node'){
   for(const p of ['src/lib/growth-cash-flow-store.ts','src/lib/growth-cash-flow-api.ts','src/app/api/admin/cash-flow/route.ts','src/lib/growth-kernel-workflow.ts'])assert.ok(paths.includes(p),p);
   assert.match(kit.text('src/lib/growth-cash-flow-store.ts'),/from '\.\/growth-kernel-workflow'/);
  }else{
   for(const p of ['almachaab-app/growth-modules/cash-flow/Pack.php','almachaab-app/growth-modules/cash-flow/contract.json','almachaab-app/src/Growth/Workflow.php'])assert.ok(paths.includes(p),p);
   const contract=JSON.parse(kit.text('almachaab-app/growth-modules/cash-flow/contract.json'));
   assert.equal(contract.workflow.id,'cash-flow');assert.deepEqual(contract.workflow.actions.map(a=>a.action),['review','approve','close']);assert.equal(contract.commands.erase.owner,true);assert.equal(contract.commands['care-check'].owner,false);
  }
 }
});
