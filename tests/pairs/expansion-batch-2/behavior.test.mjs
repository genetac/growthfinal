// Expansion batch 2 on the kernel record-workflow service: security events, compliance obligations, contracts, payment
// disputes and continuity plans each run their kit workflow from start to finish, request by request the same on Node and
// PHP, including computed states (contract execution), evidence timing (recovery tests), a new evidence cycle (continuity
// retest), care findings and export/erasure. The C15 port agrees with the expansion kit's own recovery().
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {recovery} from '../../../client-runtime-adapters/modules/continuity/store.ts';
import * as kit from '../../../universal-engine/expansion-reference/src/calculations.mjs';

const T=(d,h='10:00')=>`${d}T${h}:00.000Z`,UNTIL='2028-12-31T00:00:00.000Z';
const S=(actor,now,body)=>({as:'staff',actor,now,body});
const ev=(actor,now,kind,observedAt=now,record='$0.id')=>S(actor,now,{action:'add-evidence',recordId:record,kind,description:kind+' by '+actor,content:kind+' checked by '+actor,observedAt,validUntil:UNTIL});
const ok=(actor,now,step)=>S(actor,now,{action:'verify-evidence',evidenceId:`$${step}.id`,revision:1});
const act=(actor,now,workflowAction,revision,steps=[],input,record='$0.id')=>S(actor,now,{action:'act',recordId:record,workflowAction,revision,evidenceIds:steps.map(s=>`$${s}.id`),...(input?{input}:{})});
const run=async(id,steps)=>{const r=await parity(id,steps);assert.equal(firstDifference(r.node,r.php),null,JSON.stringify(firstDifference(r.node,r.php))?.slice(0,1500));return i=>r.node[i].body;};

test('C15 port gives the expansion kit result',()=>{
 for(const v of [{outageAt:T('2027-02-01'),lastGoodAt:T('2027-02-01','09:15'),recoveredAt:T('2027-02-01','10:40')},{outageAt:T('2027-02-01'),lastGoodAt:T('2027-02-01'),recoveredAt:T('2027-02-01')}])
  assert.deepEqual(recovery(v),kit.recovery({incident:v.outageAt,checkpoint:v.lastGoodAt,verified:v.recoveredAt}));
 assert.throws(()=>recovery({outageAt:T('2027-02-01'),lastGoodAt:T('2027-02-02'),recoveredAt:T('2027-02-03')}),/last good/);
});

test('security event: triage, approved containment, recovery verified after the request',async()=>{
 const n=T('2027-02-01'),h=x=>T('2027-02-01',x),b=await run('security-events',[
  S('ann',n,{action:'create-record',record:{title:'Unknown admin login',data:{assetId:'Client admin',sourceId:'Login alert',severity:'high',ownerId:'olga'},config:{assetCriticality:'critical'}}}),
  ev('ann',n,'measurement'),ok('bob',n,1),act('ann',n,'triage',1,[1],{confirmedSeverity:'critical',confirmedIncident:true}),
  ev('ann',n,'checklist'),ok('bob',n,4),act('ann',n,'propose-containment',2,[4]),
  ev('bob',h('10:10'),'approval'),ok('cat',h('10:10'),7),act('ann',h('10:10'),'approve-containment',3,[7]),act('bob',h('10:10'),'approve-containment',3,[7]),
  ev('ann',h('10:20'),'execution'),ok('bob',h('10:20'),11),act('ann',h('10:20'),'record-containment',4,[11]),
  ev('ann',h('10:30'),'execution'),ok('bob',h('10:30'),14),act('ann',h('10:30'),'request-recovery',5,[14]),
  ev('bob',h('11:00'),'recovery-test',h('10:00')),ok('cat',h('11:00'),17),act('bob',h('11:00'),'verify-recovery',6,[17]),
  ev('bob',h('11:00'),'recovery-test'),ok('cat',h('11:00'),20),act('bob',h('11:00'),'verify-recovery',6,[20]),
  act('bob',h('11:00'),'dismiss',7,[],{reason:'x'}),
 ]);
 assert.equal(b(3).state,'triaged');assert.deepEqual(b(3).facts.triage,{confirmedSeverity:'critical',confirmedIncident:true});
 assert.equal(b(9).code,'forbidden','the creator cannot approve containment');assert.equal(b(10).state,'authorized');
 assert.equal(b(19).code,'invalid_evidence','a test observed before the recovery request does not count');assert.equal(b(22).state,'closed');
 assert.equal(b(23).code,'invalid_state');
});

test('compliance obligation: required evidence kinds, independent review and acceptance, expiry',async()=>{
 const n=T('2027-02-01'),b=await run('compliance-workspace',[
  S('ann',n,{action:'create-record',record:{title:'Fire safety certificate',data:{jurisdiction:'Fire service inspection',ownerId:'olga',reviewDate:'2027-12-01'},config:{requiredEvidenceKinds:['document','measurement'],expiresAt:T('2027-06-01'),ruleVersionRef:'Fire Code 2025'}}}),
  ev('ann',n,'document'),ok('bob',n,1),act('ann',n,'submit-evidence',1,[1]),
  ev('ann',n,'measurement'),ok('bob',n,4),act('ann',n,'submit-evidence',1,[1,4]),
  ev('bob',n,'checklist'),ok('cat',n,7),act('bob',n,'review',2,[7]),
  ev('cat',n,'approval'),ok('bob',n,10),act('cat',n,'accept',3,[10]),
  act('ann',n,'expire',4),
  S('scheduler',T('2027-06-02'),{action:'care-check'}),
  act('ann',T('2027-06-02'),'expire',4),
  S('scheduler',T('2027-06-03'),{action:'care-check'}),
 ]);
 assert.equal(b(3).code,'invalid_evidence','both required kinds are needed');assert.equal(b(6).state,'submitted');assert.equal(b(9).state,'reviewed');assert.equal(b(12).state,'active');
 assert.equal(b(13).code,'invalid_state','not expired yet');assert.deepEqual(b(14),{checked:1,opened:1,closed:0,open:1});
 assert.equal(b(15).state,'expired');assert.deepEqual(b(16),{checked:1,opened:0,closed:1,open:0},'expiring the obligation closes the finding');
});

test('contract: signatures until executed, review inside the dates, renewal by a new record, notice window',async()=>{
 const n=T('2027-02-01'),b=await run('contract-lifecycle',[
  S('ann',n,{action:'create-record',record:{title:'Cleaning services 2027',data:{partyRef:'Clean Co',effectiveDate:'2027-02-01',expiryDate:'2027-12-31',noticeDays:60,ownerId:'olga'},config:{requiredSignatories:['Clean Co','olga']}}}),
  ev('ann',n,'document'),ok('bob',n,1),act('ann',n,'prepare',1,[1]),
  ev('ann',n,'receipt'),ok('bob',n,4),act('ann',n,'record-signature',2,[4],{partyRef:'Clean Co',signedAt:n}),
  act('ann',n,'record-signature',3,[4],{partyRef:'Clean Co',signedAt:n}),act('ann',n,'record-signature',3,[4],{partyRef:'Someone',signedAt:n}),
  ev('olga',n,'receipt'),ok('bob',n,9),act('ann',n,'record-signature',3,[9],{partyRef:'olga',signedAt:n}),
  ev('bob',n,'approval'),ok('cat',n,12),act('bob',n,'review-execution',4,[12]),
  S('scheduler',T('2027-11-02'),{action:'care-check'}),
  S('ann',T('2027-11-02'),{action:'create-record',record:{title:'Cleaning services 2028',data:{partyRef:'Clean Co',effectiveDate:'2028-01-01',expiryDate:'2028-12-31',noticeDays:60,ownerId:'olga'},config:{requiredSignatories:['Clean Co','olga']}}}),
  ev('ann',T('2027-11-02'),'document'),ok('cat',T('2027-11-02'),17),
  act('bob',T('2027-11-02'),'record-renewal',5,[17],{newContractId:'$0.id'}),
  act('bob',T('2027-11-02'),'record-renewal',5,[17],{newContractId:'$16.id'}),
  S('scheduler',T('2027-11-03'),{action:'care-check'}),
 ]);
 assert.equal(b(3).state,'prepared');assert.equal(b(6).state,'signing');assert.equal(b(7).code,'conflict');assert.equal(b(8).code,'invalid_input');
 assert.equal(b(11).state,'executed','the last signature executes the contract');assert.deepEqual(Object.keys(b(11).facts.signatures).sort(),['Clean Co','olga']);
 assert.equal(b(14).state,'active');assert.deepEqual(b(15),{checked:1,opened:1,closed:0,open:1},'the 60-day notice window has started');
 assert.equal(b(19).code,'invalid_input','a renewal is never this record');assert.equal(b(20).state,'renewal_recorded');
 assert.deepEqual(b(21),{checked:2,opened:0,closed:1,open:0});
});

test('payment dispute: compile, review, submission before the deadline, decision matching the outcome',async()=>{
 const n=T('2027-02-01'),b=await run('dispute-casework',[
  S('ann',n,{action:'create-record',record:{title:'Chargeback on booking 4411',data:{providerRef:'Stripe dp_4411',currency:'EUR',amountMinor:12000,deadline:'2027-02-10',ownerId:'olga'},config:{deadlineAt:'2027-02-10T23:59:00.000Z',schemeRef:'Visa 13.1'}}}),
  S('scheduler',T('2027-02-09','10:00'),{action:'care-check'}),
  ev('ann',n,'document'),ok('bob',n,2),ev('ann',n,'checklist'),ok('bob',n,4),act('ann',n,'compile',1,[2,4]),
  ev('bob',n,'approval'),ok('cat',n,7),act('bob',n,'review',2,[7]),
  ev('ann',T('2027-02-09'),'receipt'),ok('bob',T('2027-02-09'),10),act('ann',T('2027-02-09'),'record-submission',3,[10],{submissionReference:'sub_771',submittedAt:T('2027-02-09')}),
  S('scheduler',T('2027-02-09','11:00'),{action:'care-check'}),
  ev('ann',T('2027-03-01'),'receipt'),ok('bob',T('2027-03-01'),14),
  act('ann',T('2027-03-01'),'record-decision',4,[14],{outcome:'partial',recoveredMinor:12000}),
  act('ann',T('2027-03-01'),'record-decision',4,[14],{outcome:'partial',recoveredMinor:8000}),
  {as:'staff',now:T('2027-03-01'),query:{query:'record',id:'$0.id'}},
 ]);
 assert.deepEqual(b(1),{checked:1,opened:1,closed:0,open:1},'under 48 hours left');assert.equal(b(6).state,'compiled');assert.equal(b(9).state,'reviewed');
 assert.equal(b(12).state,'submitted');assert.deepEqual(b(13),{checked:1,opened:0,closed:1,open:0});
 assert.equal(b(16).code,'invalid_input','a partial outcome cannot recover everything');assert.deepEqual(b(17).facts.decision,{outcome:'partial',recoveredMinor:8000,lostMinor:4000});
 assert.equal(b(18).workflow.history.at(-1).action,'record-decision');
});

test('continuity: drill misses its target, retest in a new evidence cycle, then approval',async()=>{
 const n=T('2027-02-01'),b=await run('continuity',[
  S('ann',n,{action:'create-record',record:{title:'Booking system',data:{ownerId:'olga',criticality:'critical',reviewDate:'2027-12-01'},config:{targetRtoMinutes:60,targetRpoMinutes:30,dependencyRefs:['Hosting']}}}),
  ev('ann',n,'document'),ok('bob',n,1),ev('ann',n,'checklist'),ok('bob',n,3),act('ann',n,'document',1,[1,3]),
  act('ann',n,'schedule-drill',2,[],{plannedAt:T('2027-02-05')}),
  ev('ann',T('2027-02-05','12:00'),'recovery-test'),ok('bob',T('2027-02-05','12:00'),7),
  act('ann',T('2027-02-05','12:00'),'record-drill',3,[7],{outageAt:T('2027-02-05'),lastGoodAt:T('2027-02-05','09:00'),recoveredAt:T('2027-02-05','11:30')}),
  ev('bob',T('2027-02-05','12:00'),'approval'),ok('cat',T('2027-02-05','12:00'),10),act('bob',T('2027-02-05','12:00'),'approve',4,[10]),
  ev('ann',T('2027-02-06'),'checklist'),ok('bob',T('2027-02-06'),13),act('ann',T('2027-02-06'),'plan-retest',4,[13],{plannedAt:T('2027-02-12'),reason:'Restore took 90 minutes'}),
  S('scheduler',T('2027-02-14'),{action:'care-check'}),
  ev('ann',T('2027-02-14','11:00'),'recovery-test'),ok('bob',T('2027-02-14','11:00'),17),
  act('ann',T('2027-02-14','11:00'),'record-drill',5,[17],{outageAt:T('2027-02-14'),lastGoodAt:T('2027-02-14','09:45'),recoveredAt:T('2027-02-14','10:40')}),
  act('bob',T('2027-02-14','11:00'),'approve',6,[10]),
  S('scheduler',T('2027-02-15'),{action:'care-check'}),
 ]);
 assert.equal(b(9).state,'tested');assert.equal(b(9).facts.targetsMet,false);assert.equal(b(9).facts.drill.recoveryMilliseconds,5_400_000);
 assert.equal(b(12).code,'invalid_state','a missed target cannot be approved');
 assert.equal(b(15).state,'scheduled');assert.deepEqual(b(15).appliedEvidence.length,1,'the retest starts a new evidence cycle');assert.equal(b(15).retiredEvidenceCycles.length,1);assert.equal(b(15).facts.priorDrills[0].retestReason,'Restore took 90 minutes');
 assert.deepEqual(b(16),{checked:1,opened:1,closed:0,open:1},'the retest is overdue');
 assert.equal(b(19).facts.targetsMet,true);assert.equal(b(20).state,'approved');assert.deepEqual(b(21),{checked:1,opened:0,closed:1,open:0});
});
