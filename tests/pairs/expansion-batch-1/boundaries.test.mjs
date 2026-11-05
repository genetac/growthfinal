// Expansion batch 1 refusals and edges, request by request the same on Node and PHP: the shared record rules (unknown and
// missing fields, edits only before the workflow starts, stale revisions, lists), each pack's own refusals, sign-in,
// owner, origin, disabled-module and business-scope guards; generated kits carry the four packs, and a generated PHP
// client's cron script runs all four care checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {build} from '../../helpers/standalone-crm.mjs';

const T=(d,h='10:00')=>`${d}T${h}:00.000Z`,n=T('2027-01-10');
const S=(actor,now,body)=>({as:'staff',actor,now,body});
const create=(record,actor='ann',now=n)=>S(actor,now,{action:'create-record',record});
const same=async(id,steps)=>{const r=await parity(id,steps);assert.equal(firstDifference(r.node,r.php),null,JSON.stringify(firstDifference(r.node,r.php))?.slice(0,1500));return i=>r.node[i];};

test('shared record rules and the tax and FX refusals behave alike',async()=>{
 const tax={title:'Q1 VAT',data:{jurisdiction:'LT VAT',periodStart:'2027-01-01',periodEnd:'2027-03-31',dueDate:'2027-04-25',reviewerId:'rita'},config:{ruleVersionRef:'VAT Act',qualifiedReviewerRef:'rita'}};
 const t=await same('tax-workspace',[
  create(tax),
  create({...tax,data:{...tax.data,extra:1}}),
  create({...tax,data:{...tax.data,dueDate:undefined}}),
  create({...tax,data:{...tax.data,periodEnd:'2026-12-31'}}),
  create({...tax,data:{...tax.data,dueDate:'2027-03-01'}}),
  create({...tax,config:{...tax.config,qualifiedReviewerRef:'someone'}}),
  create({...tax,config:{ruleVersionRef:'VAT Act'}}),
  S('ann',n,{action:'update-record',recordId:'$0.id',revision:1,record:{title:'Q1 VAT (corrected)',data:{...tax.data,notes:'Bank fees still missing'}}}),
  S('ann',n,{action:'update-record',recordId:'$0.id',revision:1,record:{title:'again',data:tax.data}}),
  S('scheduler',T('2027-04-26'),{action:'care-check'}),
  {as:'staff',now:T('2027-04-26'),query:{query:'findings',open:'1'}},
  {as:'anon',query:{query:'records'}},{as:'disabled',query:{query:'records'}},{as:'staff',crossOrigin:true,body:{action:'care-check'}},
  {as:'staff',tenant:'other',query:{query:'records'}},{as:'staff',tenant:'other',query:{query:'record',id:'$0.id'}},
  {as:'staff',query:{query:'export',id:'$0.id'}},{as:'staff',body:{action:'erase',recordId:'$0.id'}},
 ]);
 const code=i=>t(i).body.code;
 assert.deepEqual([1,2,3,4,5,6].map(code),['invalid_record','invalid_record','invalid_record','invalid_record','invalid_config','invalid_config']);
 assert.equal(t(7).body.revision,2);assert.equal(code(8),'stale_revision');
 assert.deepEqual(t(9).body,{checked:1,opened:1,closed:0,open:1});assert.equal(t(10).body.findings[0].rule,'filing_due');
 assert.deepEqual([11,12,13].map(i=>t(i).status),[401,404,403]);assert.equal(Object.keys(t(14).body.records).length,0);assert.equal(code(15),'not_found');
 assert.deepEqual([16,17].map(i=>t(i).status),[403,403],'export and erasure are for the owner');
 const fx={title:'Yen order',data:{sourceCurrency:'JPY',sourceMinor:100000,targetCurrency:'EUR',rateNumerator:16250,rateDenominator:100,rateSource:'Bank quote'},config:{rateObservedAt:T('2027-01-10','09:00'),maxRateAgeMinutes:30,sourceExponent:0,targetExponent:2}};
 const f=await same('fx-exposure',[
  create(fx),
  create({...fx,config:{...fx.config,sourceExponent:2}}),
  create({...fx,data:{...fx.data,targetCurrency:'JPY'}}),
  create({...fx,data:{...fx.data,sourceCurrency:'XYZ'}}),
  S('ann',n,{action:'add-evidence',recordId:'$0.id',kind:'measurement',description:'Quote',content:'Bank quote 162.50',observedAt:T('2027-01-10','09:00'),validUntil:T('2027-02-01')}),
  S('bob',n,{action:'verify-evidence',evidenceId:'$4.id',revision:1}),
  S('ann',n,{action:'act',recordId:'$0.id',workflowAction:'review',revision:1,evidenceIds:['$4.id']}),
  create({...fx,title:'Huge',data:{...fx.data,sourceMinor:9_999_999_999_999,rateNumerator:1,rateDenominator:1_000_000_000},config:{...fx.config,rateObservedAt:T('2027-01-10','09:55')}}),
  S('ann',n,{action:'add-evidence',recordId:'$7.id',kind:'measurement',description:'Quote',content:'Odd quote',observedAt:n,validUntil:T('2027-02-01')}),
  S('bob',n,{action:'verify-evidence',evidenceId:'$8.id',revision:1}),
  S('ann',n,{action:'act',recordId:'$7.id',workflowAction:'review',revision:1,evidenceIds:['$8.id']}),
  S('scheduler',n,{action:'care-check'}),
 ]);
 assert.equal(f(1).body.code,'invalid_config','the decimals follow the currency');assert.equal(f(2).body.code,'invalid_record');assert.equal(f(3).body.code,'invalid_currency');
 assert.equal(f(6).body.code,'invalid_state','a rate older than 30 minutes stops the review');assert.equal(f(10).body.code,'invalid_amount','an estimate beyond safe integers is refused, not rounded');
 assert.deepEqual(f(11).body,{checked:2,opened:1,closed:0,open:1},'the stale rate opens a finding');
});

test('risk and policy refusals behave alike',async()=>{
 const risk={title:'Supplier failure',data:{ownerId:'olga',likelihood:5,impact:5,reviewDate:'2027-03-31'},config:{appetiteScore:4}};
 const r=await same('risk-register',[
  create(risk),
  create({...risk,data:{...risk.data,likelihood:6}}),
  create({...risk,config:{appetiteScore:30}}),
  S('ann',n,{action:'add-evidence',recordId:'$0.id',kind:'measurement',description:'Scores',content:'Supplier is single-source',observedAt:n,validUntil:T('2027-12-31')}),
  S('bob',n,{action:'verify-evidence',evidenceId:'$3.id',revision:1}),
  S('ann',n,{action:'act',recordId:'$0.id',workflowAction:'assess',revision:1,evidenceIds:['$3.id']}),
  S('ann',n,{action:'update-record',recordId:'$0.id',revision:1,record:{title:'changed',data:risk.data}}),
  S('ann',n,{action:'act',recordId:'$0.id',workflowAction:'accept',revision:2,evidenceIds:[]}),
  S('ann',n,{action:'add-evidence',recordId:'$0.id',kind:'checklist',description:'Escalation',content:'Owner informed',observedAt:n,validUntil:T('2027-12-31')}),
  S('bob',n,{action:'verify-evidence',evidenceId:'$8.id',revision:1}),
  S('ann',n,{action:'act',recordId:'$0.id',workflowAction:'escalate',revision:2,evidenceIds:['$8.id'],input:{}}),
  S('ann',n,{action:'act',recordId:'$0.id',workflowAction:'escalate',revision:2,evidenceIds:['$8.id'],input:{reason:'Above appetite; needs a second supplier'}}),
  S('scheduler',T('2027-04-01'),{action:'care-check'}),
 ]);
 assert.equal(r(1).body.code,'invalid_record');assert.equal(r(2).body.code,'invalid_config');assert.equal(r(5).body.facts.initialScore,25);
 assert.equal(r(6).body.code,'invalid_state','the record is fixed once the workflow started');assert.equal(r(7).body.code,'invalid_state','accept is not available after assess');
 assert.equal(r(10).body.code,'invalid_input');assert.equal(r(11).body.state,'escalated');
 assert.equal(r(12).body.opened,0,'an escalated risk is not flagged as overdue');
 const policy={title:'Cash handling',data:{policyRevision:1,effectiveDate:'2027-01-10',ownerId:'olga',acknowledgeBy:'2027-01-20',nextReview:'2027-06-01'},config:{acknowledgementScope:['ann','bob']}};
 const p=await same('policy-register',[
  create(policy,'olga'),
  create({...policy,config:{acknowledgementScope:['ann','ann']}},'olga'),
  create({...policy,config:{acknowledgementScope:[]}},'olga'),
  create({...policy,data:{...policy.data,acknowledgeBy:'2027-01-01'}},'olga'),
  create({...policy,data:{...policy.data,nextReview:'2027-01-10'}},'olga'),
  S('olga',n,{action:'act',recordId:'$0.id',workflowAction:'publish',revision:1,evidenceIds:[]}),
  S('olga',n,{action:'act',recordId:'$0.id',workflowAction:'review',revision:1,evidenceIds:[]}),
  {as:'staff',now:n,query:{query:'record',id:'$0.id'}},
 ]);
 assert.deepEqual([1,2,3,4].map(i=>p(i).body.code),['invalid_config','invalid_config','invalid_record','invalid_record']);
 assert.equal(p(5).body.code,'invalid_state');assert.equal(p(6).body.code,'forbidden','the author cannot review');
 assert.deepEqual(p(7).body.workflow.nextActions.map(a=>a.action),['review']);
});

test('generated kits carry the four packs, and a generated PHP client runs their care checks from cron',async t=>{
 const ids=['tax-workspace','fx-exposure','risk-register','policy-register'];
 const node=build('node',ids),php=build('php',ids);
 for(const id of ids){
  assert.ok(node.output.has(`src/lib/growth-${id}-store.ts`)&&node.output.has(`src/app/api/admin/${id}/route.ts`),id+' node');
  const c=JSON.parse(php.text(`almachaab-app/growth-modules/${id}/contract.json`));assert.equal(c.workflow.id,id);assert.equal(c.records.kind,'workflow-records');assert.equal(c.commands.erase.owner,true);
 }
 assert.match(node.text('scripts/growth-schedule.mts'),/policy-register[\s\S]*care-check/);
 const {servePhpClient}=await import('../../helpers/php-client-kit.mjs'),{execFileSync}=await import('node:child_process'),{join}=await import('node:path');
 const k=await servePhpClient(t,ids),day=d=>new Date(Date.now()+d*86_400_000).toISOString().slice(0,10);
 const made=await k.call('/api/admin/risk-register',{method:'POST',body:{action:'create-record',record:{title:'Late review',data:{ownerId:'olga',likelihood:2,impact:2,reviewDate:day(-1)},config:{appetiteScore:4}}}});
 assert.equal(made.status,200,JSON.stringify(made.body));
 for(const id of ids)assert.equal((await k.call(`/api/admin/${id}?query=ui`)).status,200,id);
 const cron=JSON.parse(execFileSync('php',[join(k.dir,'almachaab-app','growth-schedule.php')],{cwd:join(k.dir,'almachaab-app'),encoding:'utf8'}));
 assert.deepEqual(cron.results.filter(r=>ids.includes(r.module)).map(r=>r.module).sort(),[...ids].sort());
 assert.deepEqual(cron.results.find(r=>r.module==='risk-register').result,{checked:1,opened:1,closed:0,open:1},JSON.stringify(cron));
});
