// Expansion batch 4 links, refusals and edges. With the real partner stores in one database (Node), each link reads the
// partner module's versioned view and never writes to it: expense claims for budgets, store orders for fulfilment and
// shipments, field jobs for quality checks, inventory SKUs for supplier offers and forecasts. A disabled partner gives the
// manual mode; an enabled partner that is not set up fails safely. Refusals match on Node and PHP, and a generated PHP
// client's partner modules create the same views and its cron runs the seven care checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {build} from '../../helpers/standalone-crm.mjs';
import {setIntegrationCheck} from '../../../client-runtime-adapters/kernel/node/kernel.ts';
import {ExpensesStore} from '../../../client-runtime-adapters/modules/expenses/store.ts';
import {OnlineStore} from '../../../client-runtime-adapters/modules/online-store/store.ts';
import {FieldServiceStore} from '../../../client-runtime-adapters/modules/field-service/store.ts';
import {InventoryStore} from '../../../client-runtime-adapters/modules/inventory/store.ts';
import {SpendControlStore} from '../../../client-runtime-adapters/modules/spend-control/store.ts';
import {OrderOperationsStore} from '../../../client-runtime-adapters/modules/order-operations/store.ts';
import {DeliveryQualityStore} from '../../../client-runtime-adapters/modules/delivery-quality/store.ts';
import {SupplierManagementStore} from '../../../client-runtime-adapters/modules/supplier-management/store.ts';
import {LogisticsStore} from '../../../client-runtime-adapters/modules/logistics/store.ts';
import {DemandPlanningStore} from '../../../client-runtime-adapters/modules/demand-planning/store.ts';

const T=(d,h='10:00')=>`${d}T${h}:00.000Z`,now=T('2027-04-01'),later='2028-12-31T00:00:00.000Z';
const code=f=>{try{f();return 'ok';}catch(e){return e.code??e.message;}};
const evidence=(s,id,kind)=>{const e=s.addEvidence(id,{kind,description:kind,content:kind+' checked',observedAt:now,validUntil:later},'ann',now);s.verifyEvidence(e.id,1,'bob',now);return e.id;};

test('links read the partner modules, fall back to manual when a partner is off, and fail safely when it is not set up',t=>{
 t.after(()=>setIntegrationCheck(null));
 const db=new DatabaseSync(':memory:'),on=new Set(['expenses','online-store','field-service','inventory']);setIntegrationCheck(m=>on.has(m));
 const exp=new ExpensesStore(db,'local'),shop=new OnlineStore(db,'local'),jobs=new FieldServiceStore(db,'local'),inv=new InventoryStore(db,'local');
 for(const s of [exp,shop,jobs,inv])s.migrate();
 const spend=new SpendControlStore(db,'local'),orders=new OrderOperationsStore(db,'local'),quality=new DeliveryQualityStore(db,'local'),supplier=new SupplierManagementStore(db,'local'),ship=new LogisticsStore(db,'local'),demand=new DemandPlanningStore(db,'local');
 for(const s of [spend,orders,quality,supplier,ship,demand])s.migrate();
 // Expense claims: only an approved claim with the same amount and currency is accepted.
 const claim=exp.create({title:'Flyers',data:{amountMinor:30000,currency:'EUR',vendor:'Printer',spentOn:'2027-04-01',category:'marketing'}},'ann',now);
 const budget=spend.createRecord({title:'Marketing',data:{currency:'EUR',budgetMinor:100000,actualMinor:0,commitmentsMinor:0,ownerId:'olga',periodEnd:'2027-06-30'}},'ann',now);
 spend.act(budget.id,'reserve',1,[evidence(spend,budget.id,'approval')],{commitmentId:'print',amountMinor:30000},'ann',now);
 const receipt=evidence(spend,budget.id,'receipt');
 assert.equal(code(()=>spend.act(budget.id,'record-expense',2,[receipt],{commitmentId:'print',expenseId:claim.id,amountMinor:30000},'ann',now)),'invalid_input','a submitted claim is not approved yet');
 exp.move(claim.id,'approved',1,'owner',now,true);
 const w=spend.act(budget.id,'record-expense',2,[receipt],{commitmentId:'print',expenseId:claim.id,amountMinor:30000},'ann',now);
 assert.equal(w.facts.expenses[claim.id].source,'expenses');assert.equal(exp.read(claim.id).state,'approved','the claim is never changed by the budget');
 // Store orders: lines come from the real order snapshot; a cancelled order stops fulfilment and opens a finding.
 shop.saveSettings({currency:'EUR',open:true,notice:'We use your details for this order.',pickup:true,delivery:false,deliveryFeeMinor:0,paymentModes:['pay-on-pickup'],prefix:'WEB'},0);
 shop.saveProduct('mug',{sku:'MUG',name:'Mug',priceMinor:900,taxBasisPoints:0,active:true,trackStock:false},0);
 const o=shop.place({items:[{productId:'mug',quantity:2}],fulfilment:'pickup',paymentMode:'pay-on-pickup',customer:{name:'Ada',email:'ada@example.test'},key:'order-key-0000000001'},now);
 const work=orders.createRecord({title:'Order',data:{sourceSystem:'online-store',sourceOrderId:o.number}},'ann',now);
 assert.deepEqual(orders.detail(work.id,now).workflow.config.lines,[{lineId:'MUG',orderedUnits:2}]);
 assert.equal(code(()=>orders.createRecord({title:'x',data:{sourceSystem:'online-store',sourceOrderId:'WEB-9999'}},'ann',now)),'invalid_record');
 assert.equal(ship.createRecord({title:'Ship',data:{orderRef:o.number,ownerId:'olga',destination:'Kaunas'},config:{promisedAt:T('2027-04-05'),expectedUnits:2}},'ann',now).state,'draft');
 assert.equal(code(()=>ship.createRecord({title:'Ship',data:{orderRef:'NOPE',ownerId:'olga',destination:'Kaunas'},config:{promisedAt:T('2027-04-05'),expectedUnits:2}},'ann',now)),'invalid_record');
 shop.move(o.id,'cancelled',1,now);
 assert.equal(code(()=>orders.act(work.id,'accept',1,[evidence(orders,work.id,'checklist')],{},'ann',now)),'invalid_state','a cancelled store order is not fulfilled');
 assert.equal(orders.careCheck('scheduler',now).opened,1);assert.equal(orders.findings({open:true})[0].rule,'source_order');
 // Field jobs: only a job that has not started gets a check; a cancelled job opens a finding.
 const job=jobs.create({title:'Install',data:{customerName:'Ada',address:'Main st 1',jobType:'Install'}},'ann',now);
 const qc=quality.createRecord({title:'QC',data:{sourceSystem:'field-service',sourceJobId:job.id,ownerId:'olga',targetDate:'2027-04-10'},config:{checkpoints:[{checkpointId:'leak',title:'Leak test'}]}},'ann',now);
 jobs.move(job.id,'cancelled',1,'ann',now);
 assert.equal(quality.careCheck('scheduler',now).opened,1);assert.ok(quality.findings({recordId:qc.id,open:true}).some(f=>f.rule==='source_job'));
 assert.equal(code(()=>quality.createRecord({title:'QC',data:{sourceSystem:'field-service',sourceJobId:job.id,ownerId:'olga',targetDate:'2027-04-10'},config:{checkpoints:[{checkpointId:'leak',title:'Leak test'}]}},'ann',now)),'invalid_record','a cancelled job gets no new check');
 // Inventory SKUs.
 inv.saveItem('beans',{sku:'BEANS',name:'Beans',unit:'kg',reorderLevel:0,active:true},0,'owner',now);
 const offer={title:'Beans',data:{supplierRef:'Roastery',sku:'BEANS',unit:'kg',currency:'EUR',unitPriceMinor:1800,leadDays:3},config:{requestedUnits:10,quoteExpiresAt:T('2027-05-01'),comparableUnit:'kg'}};
 assert.equal(supplier.createRecord(offer,'ann',now).state,'draft');assert.equal(code(()=>supplier.createRecord({...offer,data:{...offer.data,sku:'TEA'}},'ann',now)),'invalid_record');
 const series={title:'Beans',data:{itemRef:'TEA',period:'week',reviewBy:'2027-05-01',history:[1,2,3,4].map(u=>({periodRef:'w'+u,units:u}))},config:{holdoutPeriods:1,seasonLength:2,movingWindow:2}};
 assert.equal(code(()=>demand.createRecord(series,'ann',now)),'invalid_record');assert.equal(demand.createRecord({...series,data:{...series.data,itemRef:'BEANS'}},'ann',now).state,'draft');
 // Partner off: manual mode. Partner on but never set up: a safe refusal, not a silent manual fallback.
 on.clear();
 assert.equal(code(()=>orders.createRecord({title:'x',data:{sourceSystem:'online-store',sourceOrderId:o.number}},'ann',now)),'invalid_record','the store is off: only manual orders');
 assert.equal(supplier.createRecord({...offer,data:{...offer.data,sku:'TEA'}},'ann',now).state,'draft','with inventory off the SKU is free text');
 const db2=new DatabaseSync(':memory:'),alone=new SpendControlStore(db2,'local');alone.migrate();setIntegrationCheck(()=>true);
 const b2=alone.createRecord({title:'B',data:{currency:'EUR',budgetMinor:100,actualMinor:0,commitmentsMinor:0,ownerId:'olga',periodEnd:'2027-06-30'}},'ann',now);
 alone.act(b2.id,'reserve',1,[evidence(alone,b2.id,'approval')],{commitmentId:'c',amountMinor:50},'ann',now);
 assert.equal(code(()=>alone.act(b2.id,'record-expense',2,[evidence(alone,b2.id,'receipt')],{commitmentId:'c',expenseId:'x',amountMinor:50},'ann',now)),'unavailable');
});

test('refusals of the linked packs behave alike on Node and PHP',async()=>{
 const S=body=>({as:'staff',actor:'ann',now:T('2027-04-01'),body});
 const run=async(id,steps)=>{const r=await parity(id,steps);assert.equal(firstDifference(r.node,r.php),null,JSON.stringify(firstDifference(r.node,r.php))?.slice(0,1500));return i=>r.node[i].body.code??r.node[i].body.state;};
 const o=await run('order-operations',[S({action:'create-record',record:{title:'x',data:{sourceSystem:'manual',sourceOrderId:'P1'}}}),S({action:'create-record',record:{title:'x',data:{sourceSystem:'manual',sourceOrderId:'P1'},config:{lines:[{lineId:'a',orderedUnits:1},{lineId:'a',orderedUnits:2}]}}}),S({action:'create-record',record:{title:'x',data:{sourceSystem:'online-store',sourceOrderId:'P1'}}})]);
 assert.deepEqual([0,1,2].map(o),['invalid_config','invalid_config','invalid_record']);
 const q=await run('delivery-quality',[S({action:'create-record',record:{title:'x',data:{sourceSystem:'manual',sourceJobId:'00000000-0000-4000-8000-000000000000',ownerId:'o',targetDate:'2027-04-10'},config:{checkpoints:[{checkpointId:'a',title:'A'}]}}}),S({action:'create-record',record:{title:'x',data:{sourceSystem:'field-service',ownerId:'o',targetDate:'2027-04-10'},config:{checkpoints:[{checkpointId:'a',title:'A'}]}}})]);
 assert.deepEqual([0,1].map(q),['invalid_record','invalid_request'],'a manual check has no job; a linked one needs a valid job ID');
 const p=await run('process-insights',[S({action:'create-record',record:{title:'x',data:{processId:'p',caseRef:'c',stage:'b',eventDate:'2027-04-01',targetHours:4},config:{stages:['a','b']}}}),S({action:'create-record',record:{title:'x',data:{processId:'p',caseRef:'c',stage:'a',eventDate:'2027-04-01',targetHours:4},config:{stages:['a']}}})]);
 assert.deepEqual([0,1].map(p),['invalid_config','invalid_config']);
 const d=await run('demand-planning',[S({action:'create-record',record:{title:'x',data:{itemRef:'X',period:'week',reviewBy:'2027-05-01',history:[{periodRef:'a',units:1},{periodRef:'b',units:2}]},config:{holdoutPeriods:2,seasonLength:1,movingWindow:1}}}),S({action:'create-record',record:{title:'x',data:{itemRef:'X',period:'week',reviewBy:'2027-05-01',history:[{periodRef:'a',units:1},{periodRef:'b',units:2},{periodRef:'c',units:3}]},config:{holdoutPeriods:1,seasonLength:4,movingWindow:1}}})]);
 assert.deepEqual([0,1].map(d),['invalid_config','invalid_config']);
 const sp=await run('supplier-management',[S({action:'create-record',record:{title:'x',data:{supplierRef:'s',unit:'kg',currency:'EUR',unitPriceMinor:1,leadDays:1},config:{requestedUnits:1,quoteExpiresAt:T('2027-05-01'),comparableUnit:'box'}}})]);
 assert.equal(sp(0),'invalid_config');
 const sc=await run('spend-control',[S({action:'create-record',record:{title:'x',data:{currency:'EUR',budgetMinor:-1,actualMinor:0,commitmentsMinor:0,ownerId:'o',periodEnd:'2027-06-30'}}}),S({action:'create-record',record:{title:'x',data:{currency:'EUR',budgetMinor:1,actualMinor:0,commitmentsMinor:0,ownerId:'o',periodEnd:'2027-06-30'},config:{x:1}}})]);
 assert.deepEqual([0,1].map(sc),['invalid_record','invalid_config']);
});

test('a generated PHP client: partner modules create the same views, links work, and cron runs the seven care checks',async t=>{
 const ids=['spend-control','order-operations','delivery-quality','process-insights','supplier-management','logistics','demand-planning'],partners=['expenses','field-service','online-store','inventory'];
 const php=build('php',ids);for(const id of ids)assert.equal(JSON.parse(php.text(`almachaab-app/growth-modules/${id}/contract.json`)).workflow.id,id);
 const {servePhpClient}=await import('../../helpers/php-client-kit.mjs'),{execFileSync}=await import('node:child_process');
 const k=await servePhpClient(t,[...ids,...partners]),post=(m,body)=>k.call('/api/admin/'+m,{method:'POST',body});
 const job=await post('field-service',{action:'create',title:'Install',data:{customerName:'Ada',address:'Main st 1',jobType:'Install'}});assert.equal(job.status,200,JSON.stringify(job.body));
 const qc=await post('delivery-quality',{action:'create-record',record:{title:'QC',data:{sourceSystem:'field-service',sourceJobId:job.body.id,ownerId:'olga',targetDate:'2027-04-10'},config:{checkpoints:[{checkpointId:'leak',title:'Leak test'}]}}});
 assert.equal(qc.status,200,JSON.stringify(qc.body));
 const claim=await post('expenses',{action:'create',title:'Flyers',data:{amountMinor:30000,currency:'EUR',vendor:'Printer',spentOn:'2027-04-01',category:'marketing'}});assert.equal(claim.status,200);
 for(const m of [...ids,...partners])assert.equal((await k.call(`/api/admin/${m}?query=ui`)).status,200,m);
 // A partner creates its tables and views on first use (or when a linked pack first needs them).
 assert.equal((await k.call('/api/admin/online-store?query=products')).status,200);assert.equal((await k.call('/api/admin/inventory?query=items')).status,200);
 const find=dir=>readdirSync(dir).flatMap(n=>{const p=join(dir,n);return statSync(p).isDirectory()?find(p):n==='engagement.db'?[p]:[];});
 const db=new DatabaseSync(find(k.dir)[0],{readOnly:true});
 try{
  const views=db.prepare("SELECT name FROM sqlite_master WHERE type='view' AND name IN ('growth_expense_claims_v1','growth_field_jobs_v1','growth_store_orders_v1','growth_store_order_lines_v1','growth_inventory_available_v1') ORDER BY name").all().map(r=>r.name);
  assert.deepEqual(views,['growth_expense_claims_v1','growth_field_jobs_v1','growth_inventory_available_v1','growth_store_order_lines_v1','growth_store_orders_v1']);
  assert.deepEqual({...db.prepare('SELECT state,amount_minor,currency FROM growth_expense_claims_v1 WHERE claim_id=?').get(claim.body.id)},{state:'submitted',amount_minor:30000,currency:'EUR'});
  assert.equal(db.prepare('SELECT count(*) n FROM growth_store_order_lines_v1').get().n,0);
 }finally{db.close();}
 const cron=JSON.parse(execFileSync('php',[join(k.dir,'almachaab-app','growth-schedule.php')],{cwd:join(k.dir,'almachaab-app'),encoding:'utf8'}));
 assert.deepEqual(cron.results.filter(r=>ids.includes(r.module)).map(r=>r.module).sort(),[...ids].sort());
 assert.deepEqual(cron.results.find(r=>r.module==='delivery-quality').result,{checked:1,opened:0,closed:0,open:0},JSON.stringify(cron));
});
