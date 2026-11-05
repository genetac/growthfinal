// Expansion batch 3 on the kernel record-workflow service: recruiting, staff surveys, goals, sustainability records and
// trade watch each run their kit workflow from start to finish, request by request the same on Node and PHP, including
// starting facts, table-like inputs and settings, exact big-number conversion, retention care and erasure of personal data.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {convertQuantity} from '../../../client-runtime-adapters/modules/sustainability-records/store.ts';

const T=(d,h='10:00')=>`${d}T${h}:00.000Z`,UNTIL='2028-12-31T00:00:00.000Z';
const S=(actor,now,body)=>({as:'staff',actor,now,body});
const ev=(actor,now,kind,observedAt=now)=>S(actor,now,{action:'add-evidence',recordId:'$0.id',kind,description:kind+' by '+actor,content:kind+' checked by '+actor,observedAt,validUntil:UNTIL});
const ok=(actor,now,step)=>S(actor,now,{action:'verify-evidence',evidenceId:`$${step}.id`,revision:1});
const act=(actor,now,workflowAction,revision,steps=[],input)=>S(actor,now,{action:'act',recordId:'$0.id',workflowAction,revision,evidenceIds:steps.map(s=>`$${s}.id`),...(input?{input}:{})});
const run=async(id,steps)=>{const r=await parity(id,steps);assert.equal(firstDifference(r.node,r.php),null,JSON.stringify(firstDifference(r.node,r.php))?.slice(0,1500));return i=>r.node[i].body;};

test('exact conversion rounds half up beyond 64-bit products',()=>{
 assert.deepEqual(convertQuantity(4200,233,1000,'kg CO2e'),{numerator:'978600',denominator:'1000',roundedUnits:'979',unit:'kg CO2e',policy:'nonnegative; round half up; no certification implied'});
 assert.equal(convertQuantity(10_000_000_000_000,999_999_999,3,'g').roundedUnits,'3333333330000000000000');
 assert.equal(convertQuantity(5,1,2,'g').roundedUnits,'3');
});

test('recruiting: stages one at a time, independent offer and hire, capacity, close, retention and erasure',async()=>{
 const n=T('2027-03-01'),b=await run('recruiting',[
  S('ann',n,{action:'create-record',record:{title:'Kitchen porter',data:{ownerId:'olga',retentionDays:30},config:{candidateRefs:['Cand A','Cand B'],positions:1}}}),
  ev('ann',n,'checklist'),ok('bob',n,1),
  act('ann',n,'advance',1,[1],{candidateRef:'Cand A',stage:'interviewed'}),
  act('ann',n,'advance',1,[1],{candidateRef:'Cand A',stage:'screened'}),act('ann',n,'advance',2,[1],{candidateRef:'Cand A',stage:'interviewed'}),
  ev('bob',n,'approval'),ok('cat',n,6),act('ann',n,'offer',3,[6],{candidateRef:'Cand A'}),act('bob',n,'offer',3,[6],{candidateRef:'Cand A'}),
  ev('bob',n,'receipt'),ok('cat',n,10),act('bob',n,'hire',4,[10],{candidateRef:'Cand A'}),
  act('bob',n,'close',5,[6]),
  act('ann',n,'reject',5,[1],{candidateRef:'Cand B',reason:'Position filled'}),
  act('bob',n,'close',6,[6]),
  S('scheduler',T('2027-04-01'),{action:'care-check'}),
  {as:'owner',now:T('2027-04-01'),body:{action:'erase',recordId:'$0.id'}},
  {as:'staff',now:T('2027-04-01'),query:{query:'findings'}},
 ]);
 assert.equal(b(3).code,'invalid_state','no skipping stages');assert.equal(b(5).facts.candidates['Cand A'],'interviewed');
 assert.equal(b(8).code,'forbidden','the vacancy opener cannot make the offer');assert.equal(b(9).facts.candidates['Cand A'],'offered');
 assert.equal(b(12).facts.candidates['Cand A'],'hired');assert.equal(b(13).code,'invalid_state','Cand B is still active');
 assert.equal(b(15).state,'closed');assert.deepEqual(b(16),{checked:1,opened:1,closed:0,open:1},'candidate data is past its retention date');
 assert.deepEqual(b(17),{erased:true});assert.ok(b(18).findings.every(f=>f.detail===null));
});

test('staff survey: aggregates only, small groups suppressed, independent review and close',async()=>{
 const n=T('2027-03-01'),b=await run('staff-feedback',[
  S('ann',n,{action:'create-record',record:{title:'Spring pulse',data:{privacyMode:'anonymous',minimumGroupSize:5,collectedWith:'Paper forms'},config:{questionRefs:['workload','tools']}}}),
  ev('ann',n,'document'),ok('bob',n,1),act('ann',n,'open',1,[1]),
  ev('ann',n,'measurement'),ok('bob',n,4),
  act('ann',n,'record-aggregate',2,[4],{participants:4,totals:[{questionId:'workload',sum:12,respondents:4},{questionId:'tools',sum:16,respondents:4}]}),
  act('ann',n,'record-aggregate',2,[4],{participants:14,totals:[{questionId:'workload',sum:41,respondents:14}]}),
  act('ann',n,'record-aggregate',2,[4],{participants:14,totals:[{questionId:'workload',sum:41,respondents:14},{questionId:'tools',sum:80,respondents:14}]}),
  act('ann',n,'record-aggregate',2,[4],{participants:14,totals:[{questionId:'workload',sum:41,respondents:14},{questionId:'tools',sum:3,respondents:3}]}),
  act('ann',n,'record-aggregate',2,[4],{participants:14,totals:[{questionId:'workload',sum:41,respondents:14},{questionId:'tools',sum:52,respondents:13}]}),
  ev('bob',n,'checklist'),ok('cat',n,11),act('bob',n,'review',3,[11]),
  ev('cat',n,'approval'),ok('bob',n,14),act('cat',n,'close',4,[14]),
 ]);
 assert.equal(b(3).facts.collectionMode,'aggregate-only');
 assert.equal(b(6).code,'invalid_input','a group of four is suppressed');assert.equal(b(7).code,'invalid_input','every question is needed');
 assert.equal(b(8).code,'invalid_input','sums stay within 1–5 ratings');assert.equal(b(9).code,'invalid_input','small subgroups are suppressed');
 assert.equal(b(10).state,'collected');assert.deepEqual(b(10).facts.aggregate.totals.map(t=>t.averageHundredths),[293,400]);
 assert.equal(b(13).state,'reviewed');assert.equal(b(16).state,'closed');
});

test('goal: ordered progress, approved target change with history, review and approval',async()=>{
 const n=T('2027-03-01'),b=await run('goals-feedback',[
  S('ann',n,{action:'create-record',record:{title:'More reviews',data:{ownerId:'ann',reviewDate:'2027-06-30'},config:{milestones:[{milestoneId:'reviews',target:40,unit:'reviews'},{milestoneId:'replies',target:10,unit:'replies'}]}}}),
  ev('ann',n,'checklist'),ok('bob',n,1),act('ann',n,'start',1,[1]),
  ev('ann',T('2027-03-10'),'measurement'),ok('bob',T('2027-03-10'),4),
  act('ann',T('2027-03-10'),'record-progress',2,[4],{milestoneId:'reviews',observationId:'obs-1',actual:22,observedAt:T('2027-03-09')}),
  act('ann',T('2027-03-10'),'record-progress',3,[4],{milestoneId:'reviews',observationId:'obs-1',actual:25,observedAt:T('2027-03-10')}),
  act('ann',T('2027-03-10'),'record-progress',3,[4],{milestoneId:'reviews',observationId:'obs-2',actual:20,observedAt:T('2027-03-08')}),
  act('ann',T('2027-03-10'),'request-review',3,[1]),
  ev('bob',T('2027-03-11'),'approval'),ok('cat',T('2027-03-11'),10),
  act('ann',T('2027-03-11'),'revise-target',3,[10],{milestoneId:'reviews',target:30,reason:'Season closed early'}),
  act('bob',T('2027-03-11'),'revise-target',3,[10],{milestoneId:'reviews',target:30,reason:'Season closed early'}),
  ev('ann',T('2027-03-20'),'measurement'),ok('bob',T('2027-03-20'),14),
  act('ann',T('2027-03-20'),'record-progress',4,[14],{milestoneId:'reviews',observationId:'obs-3',actual:31,observedAt:T('2027-03-20')}),
  act('ann',T('2027-03-20'),'record-progress',5,[14],{milestoneId:'replies',observationId:'obs-4',actual:12,observedAt:T('2027-03-20')}),
  ev('ann',T('2027-03-20'),'checklist'),ok('bob',T('2027-03-20'),18),act('ann',T('2027-03-20'),'request-review',6,[18]),
  ev('bob',T('2027-03-21'),'approval'),ok('cat',T('2027-03-21'),21),act('bob',T('2027-03-21'),'approve',7,[21]),
 ]);
 assert.equal(b(6).facts.progress.reviews.actual,22);assert.equal(b(7).code,'conflict','one observation once');assert.equal(b(8).code,'invalid_input','in time order');
 assert.equal(b(9).code,'invalid_state','targets not met');assert.equal(b(12).code,'forbidden','the goal owner cannot approve a target change');
 assert.equal(b(13).facts.targets.reviews,30);assert.deepEqual(b(13).facts.targetRevisions[0],{milestoneId:'reviews',oldTarget:40,newTarget:30,reason:'Season closed early',reviewedBy:'bob',at:T('2027-03-11')});
 assert.equal(b(13).config.milestones[0].target,40,'the original target stays in the settings');
 assert.equal(b(20).state,'reviewed');assert.equal(b(23).state,'complete');
});

test('sustainability record: matching factor, exact calculation, independent review and approval while valid',async()=>{
 const n=T('2027-03-01'),b=await run('sustainability-records',[
  S('ann',n,{action:'create-record',record:{title:'Electricity October',data:{metric:'Electricity',unit:'kWh',quantity:4200,methodRef:'National grid factor',periodEnd:'2026-10-31'},config:{factorSource:'National grid factor',factorVersion:'2026.1',inputUnit:'kWh',outputUnit:'g CO2e',factorNumerator:233,factorDenominator:1,boundaryRef:'Scope 2, location based',factorValidUntil:T('2027-12-31')}}}),
  ev('ann',n,'measurement'),ok('bob',n,1),act('ann',n,'calculate',1,[1]),
  ev('bob',n,'checklist'),ok('cat',n,4),act('bob',n,'review',2,[4]),
  ev('cat',n,'approval'),ok('bob',n,7),act('cat',n,'approve',3,[7]),
  S('scheduler',T('2028-01-02'),{action:'care-check'}),
 ]);
 assert.deepEqual(b(3).facts.result,{numerator:'978600',denominator:'1',roundedUnits:'978600',unit:'g CO2e',policy:'nonnegative; round half up; no certification implied'});
 assert.equal(b(9).state,'approved');assert.deepEqual(b(10),{checked:1,opened:0,closed:0,open:0},'an approved record is not flagged when the factor later expires');
});

test('trade watch: fresh source, assigned reviewer, acceptance, expiry when stale',async()=>{
 const n=T('2027-03-01'),b=await run('trade-watch',[
  S('ann',n,{action:'create-record',record:{title:'Tariff change on espresso machines',data:{sourceId:'EU TARIC',jurisdiction:'EU',observedDate:'2027-03-01',reviewerId:'rita'},config:{observedAt:T('2027-03-01','09:00'),freshnessMinutes:1440,sourceUrl:'https://ec.europa.eu/taxation_customs/dds2/taric/',jurisdiction:'EU'}}}),
  ev('ann',n,'document'),ok('bob',n,1),act('ann',n,'verify-source',1,[1]),
  ev('rita',n,'checklist'),ok('bob',n,4),act('bob',n,'assess-applicability',2,[4],{applicable:true,reason:'We import from Italy'}),act('rita',n,'assess-applicability',2,[4],{applicable:true,reason:'We import from Italy'}),
  ev('bob',n,'approval'),ok('cat',n,8),act('bob',n,'accept-watch',3,[8]),
  act('ann',n,'expire',4),
  S('scheduler',T('2027-03-03'),{action:'care-check'}),
  act('ann',T('2027-03-03'),'expire',4),
  S('scheduler',T('2027-03-04'),{action:'care-check'}),
 ]);
 assert.equal(b(3).state,'verified');assert.equal(b(6).code,'forbidden','only the assigned reviewer assesses');assert.deepEqual(b(7).facts.applicability,{applicable:true,reason:'We import from Italy'});
 assert.equal(b(10).state,'watching');assert.equal(b(11).code,'invalid_state','still current');
 assert.deepEqual(b(12),{checked:1,opened:1,closed:0,open:1});assert.equal(b(13).state,'expired');assert.deepEqual(b(14),{checked:1,opened:0,closed:1,open:0});
});
