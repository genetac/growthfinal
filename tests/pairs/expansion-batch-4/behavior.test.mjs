// Expansion batch 4, the capabilities linked to existing modules: budgets, order fulfilment, job quality checks, process
// timing, supplier offers, shipments and demand forecasts each run their kit workflow from start to finish, request by
// request the same on Node and PHP (partner views stood in by SQL where a link is used). The C09 port agrees with the kit.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {forecastAccuracy,predict} from '../../../client-runtime-adapters/modules/demand-planning/store.ts';
import * as kit from '../../../universal-engine/expansion-reference/src/calculations.mjs';

const T=(d,h='10:00')=>`${d}T${h}:00.000Z`,UNTIL='2028-12-31T00:00:00.000Z',n=T('2027-04-01');
const S=(actor,now,body)=>({as:'staff',actor,now,body});
const ev=(actor,kind,now=n,observedAt=now)=>S(actor,now,{action:'add-evidence',recordId:'$0.id',kind,description:kind+' by '+actor,content:kind+' checked by '+actor,observedAt,validUntil:UNTIL});
const ok=(actor,step,now=n)=>S(actor,now,{action:'verify-evidence',evidenceId:`$${step}.id`,revision:1});
const act=(actor,workflowAction,revision,steps=[],input,now=n)=>S(actor,now,{action:'act',recordId:'$0.id',workflowAction,revision,evidenceIds:steps.map(s=>`$${s}.id`),...(input?{input}:{})});
const run=async(id,steps,enabled)=>{const r=await parity(id,steps,[],enabled?{enabled}:{});assert.equal(firstDifference(r.node,r.php),null,JSON.stringify(firstDifference(r.node,r.php))?.slice(0,1500));return i=>r.node[i].body;};

test('C09 port and baselines give the expansion kit result',()=>{
 for(const [a,f] of [[[10,12,9,11],[11,11,11,11]],[[0,0],[3,1]],[[5],[7]],[[100,0,250],[90,10,260]]]){
  assert.deepEqual(forecastAccuracy(a,f),kit.forecastAccuracy({actual:a,forecast:f}));
 }
 assert.equal(predict('moving_average',[10,11,13],{seasonLength:1,movingWindow:2}),12);assert.equal(predict('seasonal',[1,2,3,4],{seasonLength:3,movingWindow:1}),2);
});

test('budget: commitments, linked expense claims, part invoices, credits, independent close and reopen',async()=>{
 const claims="CREATE TABLE fake_claims(tenant_id TEXT,claim_id TEXT,state TEXT,amount_minor INTEGER,currency TEXT,spent_on TEXT);INSERT INTO fake_claims VALUES('local','claim-1','approved',40000,'EUR','2027-04-01'),('local','claim-2','submitted',20000,'EUR','2027-04-01'),('local','claim-3','reimbursed',25000,'EUR','2027-04-01'),('local','claim-4','approved',30000,'EUR','2027-04-01');CREATE VIEW growth_expense_claims_v1 AS SELECT * FROM fake_claims;";
 const b=await run('spend-control',[
  S('ann',n,{action:'create-record',record:{title:'Marketing Q2',data:{currency:'EUR',budgetMinor:100000,actualMinor:0,commitmentsMinor:0,ownerId:'olga',periodEnd:'2027-06-30'}}}),
  {exec:claims},
  ev('ann','approval'),ok('bob',2),
  act('ann','reserve',1,[2],{commitmentId:'print',amountMinor:60000}),
  act('ann','reserve',2,[2],{commitmentId:'radio',amountMinor:50000}),
  ev('ann','receipt'),ok('bob',6),
  act('ann','record-expense',2,[6],{commitmentId:'print',expenseId:'claim-2',amountMinor:20000}),
  act('ann','record-expense',2,[6],{commitmentId:'print',expenseId:'claim-1',amountMinor:30000}),
  act('ann','invoice-part',2,[6],{commitmentId:'print',expenseId:'claim-3',amountMinor:25000}),
  act('ann','invoice-part',3,[6],{commitmentId:'print',expenseId:'claim-4',amountMinor:30000}),
  act('ann','invoice-part',4,[6],{commitmentId:'print',expenseId:'claim-1',amountMinor:40000}),
  ev('bob','approval'),ok('cat',13),act('bob','increase-reservation',4,[13],{commitmentId:'print',amountMinor:35000}),
  act('ann','invoice-part',5,[6],{commitmentId:'print',expenseId:'claim-1',amountMinor:40000}),
  act('ann','record-credit',6,[6],{creditId:'cn-1',expenseId:'claim-3',amountMinor:5000}),
  ev('ann','checklist'),ok('bob',18),act('ann','submit-close',7,[18]),
  ev('bob','approval'),ok('cat',21),act('bob','approve-close',8,[21]),
  S('scheduler',T('2027-07-02'),{action:'care-check'}),
  ev('bob','approval',T('2027-07-02')),ok('cat',25,T('2027-07-02')),act('bob','reopen',9,[25],{reason:'Late invoice found'},T('2027-07-02')),
 ],['expenses']);
 assert.equal(b(4).facts.commitments.print.state,'active');assert.equal(b(5).code,'invalid_state','the second reservation exceeds the budget');
 assert.equal(b(8).code,'invalid_input','a submitted claim is not approved');assert.equal(b(9).code,'invalid_input','the amount must match the claim');
 assert.equal(b(10).facts.commitments.print.remainingMinor,35000);assert.equal(b(10).facts.expenses['claim-3'].source,'expenses');
 assert.equal(b(11).facts.commitments.print.remainingMinor,5000);assert.equal(b(12).code,'invalid_input','claim-1 is 40000, more than what remains');
 assert.equal(b(15).facts.commitments.print.amountMinor,95000);assert.equal(b(16).facts.commitments.print.state,'invoiced');
 assert.deepEqual(b(17).facts.creditNotes,{'cn-1':{expenseId:'claim-3',amountMinor:5000}});
 assert.deepEqual(b(20).facts.position,{currency:'EUR',availableMinor:10000,actualMinor:90000,commitmentsMinor:0});
 assert.equal(b(23).state,'closed');assert.deepEqual(b(24),{checked:1,opened:0,closed:0,open:0});
 assert.equal(b(27).state,'open');assert.equal(b(27).facts.closedPeriods[0].position.availableMinor,10000);assert.equal(b(27).facts.position,undefined);
});

test('order fulfilment: store lines, partial fulfilment, independent completion, a denied and an approved return',async()=>{
 const store="CREATE TABLE fake_orders(tenant_id TEXT,order_id TEXT,number TEXT,state TEXT,currency TEXT);INSERT INTO fake_orders VALUES('local','o-1','WEB-7','confirmed','EUR');CREATE VIEW growth_store_orders_v1 AS SELECT * FROM fake_orders;CREATE TABLE fake_lines(tenant_id TEXT,order_id TEXT,number TEXT,line_no INTEGER,sku TEXT,quantity INTEGER);INSERT INTO fake_lines VALUES('local','o-1','WEB-7',1,'MUG',3),('local','o-1','WEB-7',2,NULL,1);CREATE VIEW growth_store_order_lines_v1 AS SELECT * FROM fake_lines;";
 const b=await run('order-operations',[
  {exec:store},
  S('ann',n,{action:'create-record',record:{title:'Order WEB-7',data:{sourceSystem:'online-store',sourceOrderId:'WEB-7'}}}),
  {as:'staff',now:n,query:{query:'record',id:'$1.id'}},
 ],['online-store']);
 assert.deepEqual(b(2).workflow.config.lines,[{lineId:'MUG',orderedUnits:3},{lineId:'line-2',orderedUnits:1}],'the lines come from the store order');
 const life=[
  S('ann',n,{action:'create-record',record:{title:'Phone order',data:{sourceSystem:'manual',sourceOrderId:'PHONE-1'},config:{lines:[{lineId:'mug',orderedUnits:3},{lineId:'pot',orderedUnits:1}]}}}),
  ev('ann','checklist'),ok('bob',1),act('ann','accept',1,[1]),
  ev('ann','receipt'),ok('bob',4),
  act('ann','fulfill',2,[4],{fulfillmentId:'f1',lineId:'mug',units:2}),act('ann','fulfill',3,[4],{fulfillmentId:'f2',lineId:'mug',units:2}),act('ann','fulfill',3,[4],{fulfillmentId:'f1',lineId:'pot',units:1}),
  act('ann','fulfill',3,[4],{fulfillmentId:'f2',lineId:'mug',units:1}),act('ann','fulfill',4,[4],{fulfillmentId:'f3',lineId:'pot',units:1}),
  ev('bob','approval'),ok('cat',11),act('ann','complete',5,[11]),act('bob','complete',5,[11]),
  ev('ann','checklist'),ok('bob',15),act('ann','request-return',6,[15],{returnId:'r1',fulfillmentId:'f1',units:1,reason:'Chipped'}),
  ev('bob','checklist'),ok('cat',18),act('bob','deny-return',7,[18],{reason:'Damage after delivery'}),
  act('ann','request-return',8,[15],{returnId:'r2',fulfillmentId:'f1',units:1,reason:'Chipped again'}),
  ev('bob','approval'),ok('cat',22),act('bob','approve-return',9,[22]),
  ev('ann','receipt'),ok('bob',25),act('ann','record-return',10,[25],{receiptId:'rr1',units:1,returnedAt:n}),
 ];
 const m=await run('order-operations',life);
 assert.equal(m(3).state,'accepted');assert.equal(m(6).state,'partial');assert.equal(m(7).code,'invalid_input','no more than ordered');assert.equal(m(8).code,'conflict');
 assert.equal(m(10).state,'fulfilled');assert.equal(m(13).code,'forbidden');assert.equal(m(14).state,'complete');
 assert.equal(m(17).state,'return_pending');assert.equal(m(17).appliedEvidence.length,1,'a return starts a new evidence cycle');
 assert.equal(m(20).state,'complete','a denied return goes back to the earlier state');assert.ok(m(20).appliedEvidence.length>=3,'and restores its evidence');
 assert.equal(m(24).state,'return_authorized');assert.equal(m(27).state,'partial','after the return one mug is no longer fulfilled');assert.equal(m(27).facts.fulfilled.mug,2);
});

test('job quality: verified checkpoints, independent acceptance and rework that keeps earlier checks',async()=>{
 const b=await run('delivery-quality',[
  S('ann',n,{action:'create-record',record:{title:'Boiler install',data:{sourceSystem:'manual',ownerId:'olga',targetDate:'2027-04-10'},config:{checkpoints:[{checkpointId:'leak',title:'Leak test'},{checkpointId:'walk',title:'Customer walkthrough'}]}}}),
  act('ann','assign',1,[],{assigneeId:'tom'}),act('ann','start',2),
  ev('tom','execution'),ok('bob',3),act('ann','verify-checkpoint',3,[3],{checkpointId:'leak'}),act('tom','verify-checkpoint',3,[3],{checkpointId:'leak'}),
  ev('ann','checklist'),ok('bob',7),act('ann','finish',4,[7]),
  ev('tom','execution'),ok('bob',10),act('tom','verify-checkpoint',4,[10],{checkpointId:'walk'}),act('ann','finish',5,[7]),
  ev('bob','approval'),ok('cat',14),act('bob','accept',6,[14]),
  ev('bob','execution'),ok('cat',17),act('bob','reopen',7,[14,17],{reworkId:'rw1',reason:'Pressure dropped next day'}),
 ]);
 assert.equal(b(2).state,'in_progress');assert.equal(b(5).code,'forbidden','the opener does not verify checkpoints');assert.equal(b(6).facts.verified.leak.actor,'tom');
 assert.equal(b(9).code,'invalid_state','every checkpoint first');assert.equal(b(13).state,'awaiting_review');assert.equal(b(16).state,'complete');
 assert.equal(b(19).state,'in_progress');assert.ok(b(19).facts.rework.rw1.previousCheckpoints.leak);assert.equal(Object.keys(b(19).facts.verified).length,0);
});

test('process timing: stages in order, once each, elapsed time and the overdue finding',async()=>{
 const b=await run('process-insights',[
  S('ann',n,{action:'create-record',record:{title:'Quote 88',data:{processId:'Quote to invoice',caseRef:'Q-88',stage:'requested',eventDate:'2027-04-01',targetHours:48},config:{stages:['requested','sent','accepted']}}}),
  ev('ann','execution'),ok('bob',1),
  S('ann',n,{action:'act',recordId:'$0.id',workflowAction:'record-stage',revision:1,evidenceIds:['$1.id'],input:{stage:'sent',occurredAt:T('2027-04-01','09:00'),eventId:'e1'}}),
  act('ann','record-stage',1,[1],{stage:'requested',occurredAt:T('2027-04-01','09:00'),eventId:'e1'}),
  act('ann','record-stage',2,[1],{stage:'sent',occurredAt:T('2027-04-01','08:00'),eventId:'e2'}),
  S('scheduler',T('2027-04-04'),{action:'care-check'}),
  act('ann','record-stage',2,[1],{stage:'sent',occurredAt:T('2027-04-02'),eventId:'e2'},T('2027-04-04')),
  act('ann','record-stage',3,[1],{stage:'accepted',occurredAt:T('2027-04-04','09:00'),eventId:'e3'},T('2027-04-04')),
  S('scheduler',T('2027-04-05'),{action:'care-check'}),
 ]);
 assert.equal(b(3).code,'invalid_input');assert.equal(b(5).code,'invalid_input','time order');assert.deepEqual(b(6),{checked:1,opened:1,closed:0,open:1});
 assert.equal(b(8).state,'complete');assert.equal(b(8).facts.elapsedMs,72*3_600_000);assert.deepEqual(b(9),{checked:1,opened:0,closed:1,open:0});
});

test('supplier offer: valid quote, independent approval, purchase, partial receipts and close',async()=>{
 const b=await run('supplier-management',[
  S('ann',n,{action:'create-record',record:{title:'Coffee beans',data:{supplierRef:'Roastery',unit:'kg',currency:'EUR',unitPriceMinor:1800,leadDays:3},config:{requestedUnits:20,quoteExpiresAt:T('2027-04-10'),comparableUnit:'kg'}}}),
  ev('ann','document'),ok('bob',1),ev('ann','checklist'),ok('bob',3),act('ann','review-offer',1,[1,3]),
  ev('bob','approval'),ok('cat',6),act('bob','approve-proposal',2,[6]),
  ev('ann','receipt'),ok('bob',9),act('ann','record-purchase',3,[9],{purchaseReference:'PO-55'}),
  S('scheduler',T('2027-04-05'),{action:'care-check'}),
  act('ann','record-receipt',4,[9],{receiptId:'d1',receivedUnits:12},T('2027-04-05')),act('ann','record-receipt',5,[9],{receiptId:'d2',receivedUnits:9},T('2027-04-05')),act('ann','record-receipt',5,[9],{receiptId:'d2',receivedUnits:8},T('2027-04-05')),
  S('scheduler',T('2027-04-06'),{action:'care-check'}),
  ev('bob','approval',T('2027-04-06')),ok('cat',17,T('2027-04-06')),act('bob','close',6,[17],undefined,T('2027-04-06')),
 ]);
 assert.equal(b(5).facts.quotedTotalMinor,36000);assert.equal(b(11).facts.purchaseReference,'PO-55');assert.deepEqual(b(12),{checked:1,opened:1,closed:0,open:1},'past the 3-day lead time');
 assert.equal(b(13).state,'partial');assert.equal(b(14).code,'invalid_input');assert.equal(b(15).state,'received');assert.deepEqual(b(16),{checked:1,opened:0,closed:1,open:0});assert.equal(b(19).state,'closed');
});

test('shipment: exception and resume, delivery measured on time and in full, independent close',async()=>{
 const b=await run('logistics',[
  S('ann',n,{action:'create-record',record:{title:'Pallet to Riga',data:{ownerId:'olga',destination:'Riga warehouse'},config:{promisedAt:T('2027-04-05'),expectedUnits:40}}}),
  ev('ann','receipt'),ok('bob',1),act('ann','book',1,[1],{carrierReference:'DHL-123'}),
  ev('ann','execution'),ok('bob',4),act('ann','dispatch',2,[4],{dispatchedAt:n}),act('ann','exception',3,[4],{reason:'Held at customs'}),
  S('scheduler',T('2027-04-02'),{action:'care-check'}),act('ann','resume',4,[4],undefined,T('2027-04-02')),
  ev('ann','receipt',T('2027-04-04')),ok('bob',10,T('2027-04-04')),act('ann','deliver',5,[10],{deliveredAt:T('2027-04-04'),deliveredUnits:38},T('2027-04-04')),
  ev('bob','approval',T('2027-04-04')),ok('cat',13,T('2027-04-04')),act('bob','close',6,[13],undefined,T('2027-04-04')),
  S('scheduler',T('2027-04-06'),{action:'care-check'}),
 ]);
 assert.equal(b(7).state,'exception');assert.deepEqual(b(8),{checked:1,opened:1,closed:0,open:1});assert.equal(b(9).state,'in_transit');
 assert.equal(b(12).facts.onTimeInFull,false,'38 of 40 is not in full');assert.equal(b(15).state,'closed');assert.deepEqual(b(16),{checked:1,opened:0,closed:1,open:0});
});

test('demand forecast: backtested baselines, independent choice and approval, outcome',async()=>{
 const history=[120,130,125,140,150,145,160,170,165,180].map((units,i)=>({periodRef:'2026-'+String(i+1).padStart(2,'0'),units}));
 const b=await run('demand-planning',[
  S('ann',n,{action:'create-record',record:{title:'Croissants',data:{itemRef:'CROISSANT',period:'week',reviewBy:'2027-04-15',history},config:{holdoutPeriods:3,seasonLength:4,movingWindow:3}}}),
  ev('ann','measurement'),ok('bob',1),act('ann','backtest',1,[1]),
  ev('bob','checklist'),ok('cat',4),act('bob','review-forecast',2,[4],{model:'moving_average',forecastUnits:999,justification:'x'}),act('bob','review-forecast',2,[4],{model:'moving_average',forecastUnits:172,justification:'Steady growth; no promotions'}),
  ev('cat','approval'),ok('bob',8),act('cat','approve',3,[8]),
  ev('ann','measurement'),ok('bob',11),act('ann','close',4,[11],{actualUnits:176}),
 ]);
 const models=b(3).facts.models;assert.deepEqual(Object.keys(models).sort(),['moving_average','naive','seasonal']);assert.equal(models.moving_average.nextPeriodUnits,172);assert.equal(models.naive.nextPeriodUnits,180);assert.equal(models.seasonal.nextPeriodUnits,160);
 assert.equal(models.naive.backtest.sampleSize,3);assert.equal(b(6).code,'invalid_input','the forecast must be a tested baseline');assert.equal(b(7).state,'reviewed');
 assert.equal(b(10).state,'approved');assert.deepEqual(b(13).facts.outcome,{wapePercent:'2.27',wapeStatus:'computed',mae:'4.00',bias:'-4',sampleSize:1});
});
