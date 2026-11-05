// Expansion batch 1 on the kernel record-workflow service: tax obligations, foreign-currency exposures, the risk register
// and the policy register each run their kit workflow from start to finish, request by request the same on Node and PHP,
// with evidence verified by another person, the independent-actor rule, pack rules, care findings and export/erasure.
// The C05 port agrees with the expansion kit's own convertFx.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {convertFx} from '../../../client-runtime-adapters/modules/fx-exposure/store.ts';
import * as kit from '../../../universal-engine/expansion-reference/src/calculations.mjs';

const T=(d,h='10:00')=>`${d}T${h}:00.000Z`,UNTIL='2027-12-31T00:00:00.000Z';
const S=(actor,now,body)=>({as:'staff',actor,now,body});
const ev=(actor,now,kind,observedAt=now)=>S(actor,now,{action:'add-evidence',recordId:'$0.id',kind,description:kind+' by '+actor,content:kind+' checked by '+actor,observedAt,validUntil:UNTIL});
const ok=(actor,now,step)=>S(actor,now,{action:'verify-evidence',evidenceId:`$${step}.id`,revision:1});
const act=(actor,now,workflowAction,revision,steps=[],input)=>S(actor,now,{action:'act',recordId:'$0.id',workflowAction,revision,evidenceIds:steps.map(s=>`$${s}.id`),...(input?{input}:{})});
const same=async(id,steps)=>{const r=await parity(id,steps);assert.equal(firstDifference(r.node,r.php),null,JSON.stringify(firstDifference(r.node,r.php))?.slice(0,1500));return i=>r.node[i];};

test('C05 port gives the expansion kit result',()=>{
 const base={sourceCurrency:'USD',targetCurrency:'EUR',sourceExponent:2,targetExponent:2};
 for(const v of [{sourceMinor:-123456,rateNumerator:10825,rateDenominator:10000},{sourceMinor:5,rateNumerator:3,rateDenominator:2},{sourceMinor:-5,rateNumerator:2,rateDenominator:1},{sourceMinor:999_999_999_999,rateNumerator:1,rateDenominator:7},{sourceMinor:0,rateNumerator:9,rateDenominator:9}]){
  const ours=convertFx({...base,...v}),theirs=kit.convertFx({...base,sourceMinor:String(v.sourceMinor),sourcePerTargetNumerator:v.rateNumerator,sourcePerTargetDenominator:v.rateDenominator});
  assert.deepEqual({...ours,targetMinor:String(ours.targetMinor)},theirs,JSON.stringify(v));
 }
 const jpy=convertFx({sourceCurrency:'JPY',targetCurrency:'EUR',sourceExponent:0,targetExponent:2,sourceMinor:100000,rateNumerator:16250,rateDenominator:100});
 assert.equal(jpy.targetMinor,61538,'100000 JPY at 162.50 JPY per EUR is 615.38 EUR');
});

test('tax obligation: prepare, qualified review, filing and independent reconcile',async()=>{
 const n=T('2027-01-10'),b=await same('tax-workspace',[
  S('ann',n,{action:'create-record',requestKey:'tax-record-key-000001',record:{title:'Q4 VAT',data:{jurisdiction:'LT VAT',periodStart:'2026-10-01',periodEnd:'2026-12-31',dueDate:'2027-01-25',reviewerId:'rita'},config:{ruleVersionRef:'VAT Act 2026-01-01',qualifiedReviewerRef:'rita'}}}),
  ev('ann',n,'document'),ok('bob',n,1),ev('ann',n,'checklist'),ok('bob',n,3),
  act('ann',n,'prepare',1,[1,3]),
  ev('rita',n,'approval'),ok('bob',n,6),
  act('bob',n,'review',2,[6]),
  act('rita',n,'review',2,[6]),
  ev('ann',n,'receipt'),ok('rita',n,10),
  act('ann',n,'record-filing',3,[10],{filingReference:'VMI-2027-0042',filedAt:T('2027-01-11')}),
  act('ann',n,'record-filing',3,[10],{filingReference:'VMI-2027-0042',filedAt:n}),
  ev('bob',n,'checklist'),ok('cat',n,14),
  act('ann',n,'reconcile',4,[14]),
  act('bob',n,'reconcile',4,[14]),
  S('scheduler',T('2027-01-26'),{action:'care-check'}),
  {as:'owner',now:n,query:{query:'export',id:'$0.id'}},
  {as:'owner',now:n,body:{action:'erase',recordId:'$0.id'}},
  {as:'staff',now:n,query:{query:'records'}},
 ]).then(f=>i=>f(i).body);
 assert.equal(b(5).state,'prepared');assert.equal(b(8).code,'forbidden','only the assigned reviewer reviews');assert.equal(b(9).state,'reviewed');
 assert.equal(b(12).code,'invalid_input','a filing time in the future is refused');assert.deepEqual(b(13).facts.filing,{filingReference:'VMI-2027-0042',filedAt:n});
 assert.equal(b(16).code,'forbidden','the preparer cannot reconcile');assert.equal(b(17).state,'closed');
 assert.deepEqual(b(18),{checked:1,opened:0,closed:0,open:0},'a closed obligation is not overdue');
 assert.equal(b(19).format,'growth-tax-workspace-v1');assert.equal(b(19).workflow.history.map(h=>h.action).join(' '),'created prepare review record-filing reconcile');
 assert.deepEqual(b(20),{erased:true});assert.equal(Object.keys(b(21).records).length,0);
});

test('FX exposure: exact estimate at a fresh rate, independent approval and outcome variance',async()=>{
 const n=T('2027-01-10'),b=await same('fx-exposure',[
  S('ann',n,{action:'create-record',record:{title:'Supplier invoice 77',data:{sourceCurrency:'USD',sourceMinor:-123456,targetCurrency:'EUR',rateNumerator:10825,rateDenominator:10000,rateSource:'ECB reference rate'},config:{rateObservedAt:T('2027-01-10','09:30'),maxRateAgeMinutes:120,sourceExponent:2,targetExponent:2}}}),
  ev('ann',n,'measurement'),ok('bob',n,1),act('ann',n,'review',1,[1]),
  ev('bob',n,'approval'),ok('cat',n,4),act('ann',n,'approve-plan',2,[4]),act('bob',n,'approve-plan',2,[4]),
  ev('ann',T('2027-01-20'),'receipt'),ok('bob',T('2027-01-20'),8),act('ann',T('2027-01-20'),'record-outcome',3,[8],{actualTargetMinor:-114500}),
  S('scheduler',T('2027-01-21'),{action:'care-check'}),
  {as:'staff',now:n,query:{query:'records'}},
 ]).then(f=>i=>f(i).body);
 assert.equal(b(3).facts.estimate.targetMinor,-114047);assert.equal(b(6).code,'forbidden');assert.equal(b(7).state,'approved');
 assert.equal(b(10).state,'closed');assert.equal(b(10).facts.varianceMinor,-453);
 assert.deepEqual(b(11),{checked:1,opened:0,closed:0,open:0});assert.equal(b(12).records[0].sourceMinor,-123456);
});

test('risk: assess, plan, a control test after the plan, independent verification and acceptance within appetite',async()=>{
 const n=T('2027-01-10'),later=T('2027-01-10','11:00'),b=await same('risk-register',[
  S('ann',n,{action:'create-record',record:{title:'Booking system outage',data:{ownerId:'olga',likelihood:4,impact:5,reviewDate:'2027-06-30',description:'Bookings lost for a day'},config:{appetiteScore:6}}}),
  ev('ann',n,'measurement'),ok('bob',n,1),act('ann',n,'assess',1,[1]),
  ev('ann',later,'checklist'),ok('bob',later,4),act('ann',later,'plan-mitigation',2,[4]),
  ev('bob',T('2027-01-10','12:00'),'recovery-test',n),ok('cat',T('2027-01-10','12:00'),7),
  act('bob',T('2027-01-10','12:00'),'verify-controls',3,[7],{residualLikelihood:2,residualImpact:3}),
  ev('bob',T('2027-01-10','12:00'),'recovery-test'),ok('cat',T('2027-01-10','12:00'),10),
  act('bob',T('2027-01-10','12:00'),'verify-controls',3,[10],{residualLikelihood:2,residualImpact:3}),
  ev('bob',T('2027-01-10','13:00'),'approval'),ok('cat',T('2027-01-10','13:00'),13),
  act('bob',T('2027-01-10','13:00'),'accept',4,[13],{acceptedUntil:'2027-07-01T00:00:00.000Z'}),
  act('bob',T('2027-01-10','13:00'),'accept',4,[13],{acceptedUntil:'2027-06-30T12:00:00.000Z'}),
  S('scheduler',T('2027-07-01'),{action:'care-check'}),
  {as:'staff',now:T('2027-07-01'),query:{query:'findings',open:'1'}},
 ]).then(f=>i=>f(i).body);
 assert.equal(b(3).facts.initialScore,20);assert.equal(b(6).state,'planned');
 assert.equal(b(9).code,'invalid_evidence','a control test observed before the plan does not count');
 assert.equal(b(12).state,'verified');assert.equal(b(12).facts.residualScore,6);
 assert.equal(b(15).code,'invalid_input','acceptance cannot outlast the review date');assert.equal(b(16).state,'accepted');
 assert.deepEqual(b(17),{checked:1,opened:2,closed:0,open:2});assert.deepEqual(b(18).findings.map(f=>f.rule).sort(),['acceptance_expired','review_due']);
});

test('policy: independent review and publication, per-person acknowledgement and the overdue finding',async()=>{
 const n=T('2027-01-11'),e=T('2027-01-12'),b=await same('policy-register',[
  S('olga',n,{action:'create-record',record:{title:'Allergen policy',data:{policyRevision:3,effectiveDate:'2027-01-12',ownerId:'olga',acknowledgeBy:'2027-01-20',nextReview:'2028-01-01',summary:'Labels for the new menu'},config:{acknowledgementScope:['ann','bob']}}}),
  ev('bob',n,'document'),ok('cat',n,1),act('olga',n,'review',1,[1]),act('bob',n,'review',1,[1]),
  ev('cat',n,'approval'),ok('bob',n,5),act('cat',n,'publish',2,[5]),act('cat',e,'publish',2,[5]),
  ev('ann',e,'receipt'),ok('bob',e,9),act('bob',e,'acknowledge',3,[9],{subjectRef:'ann'}),act('ann',e,'acknowledge',3,[9],{subjectRef:'ann'}),
  S('scheduler',T('2027-01-21'),{action:'care-check'}),
  ev('bob',T('2027-01-21'),'receipt'),ok('ann',T('2027-01-21'),14),act('bob',T('2027-01-21'),'acknowledge',4,[14],{subjectRef:'bob'}),
  S('scheduler',T('2027-01-22'),{action:'care-check'}),
  act('ann',T('2027-01-22'),'acknowledge',5,[9],{subjectRef:'ann'}),
 ]).then(f=>i=>f(i).body);
 assert.equal(b(3).code,'forbidden','the author cannot review');assert.equal(b(4).state,'reviewed');
 assert.equal(b(7).code,'invalid_state','not effective yet');assert.equal(b(8).state,'published');
 assert.equal(b(11).code,'forbidden','nobody acknowledges for someone else');assert.equal(b(12).state,'published');assert.equal(b(12).facts.acknowledgements.ann.revision,3);
 assert.deepEqual(b(13),{checked:1,opened:1,closed:0,open:1},'bob is overdue');
 assert.equal(b(16).state,'acknowledged');assert.deepEqual(b(17),{checked:1,opened:0,closed:1,open:0});
 assert.equal(b(18).code,'invalid_state','a fully acknowledged revision takes no more acknowledgements');
});
