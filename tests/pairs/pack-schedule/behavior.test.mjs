// Scheduled pack commands: payment requests declares take-asks; the Node kernel scheduler runs it for enabled modules as
// "scheduler" with body fields from named environment variables, and a generated PHP client runs it from
// almachaab-app/growth-schedule.php on an order placed through the real kit.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {runScheduled} from '../../../client-runtime-adapters/kernel/node/schedule.ts';
import {OnlineStore} from '../../../client-runtime-adapters/modules/online-store/store.ts';
import {PaymentsStore} from '../../../client-runtime-adapters/modules/payment-requests/store.ts';
import {api} from '../../../client-runtime-adapters/modules/payment-requests/api.ts';
import {setIntegrationCheck} from '../../../client-runtime-adapters/kernel/node/kernel.ts';
import {clientModulePackMeta} from '../../../lib/client-module-packs-meta.generated.ts';
import {servePhpClient} from '../../helpers/php-client-kit.mjs';

const settings={currency:'EUR',open:true,notice:'We use your details for this order.',pickup:true,delivery:false,deliveryFeeMinor:0,paymentModes:['payment-link'],prefix:'WEB'};
const order={items:[{productId:'bread',quantity:1}],fulfilment:'pickup',paymentMode:'payment-link',customer:{name:'Ada',email:'ada@example.test'}};

test('the Node scheduler takes payment asks for an enabled module and skips a disabled one',async()=>{
 const job=clientModulePackMeta.find(p=>p.id==='payment-requests').scheduled[0];
 assert.deepEqual([job.command,job.env],['take-asks',{successUrl:'GROWTH_CHECKOUT_SUCCESS_URL',cancelUrl:'GROWTH_CHECKOUT_CANCEL_URL'}]);
 setIntegrationCheck(m=>['online-store','payment-requests'].includes(m));
 try{
  const db=new DatabaseSync(':memory:'),shop=new OnlineStore(db,'local'),pay=new PaymentsStore(db,'local');shop.migrate();pay.migrate();
  shop.saveSettings(settings,0);shop.saveProduct('bread',{sku:'BREAD',name:'Bread',priceMinor:250,taxBasisPoints:0,active:true,trackStock:false},0);
  const placed=shop.place({...order,key:'schedule-key-00000001'},'2026-11-04T10:00:00.000Z');
  const jobs=[{module:'payment-requests',command:job.command,env:job.env,load:async()=>({api,store:()=>pay})}];
  const off=await runScheduled(jobs,{enabled:()=>false,env:{}});
  assert.equal(off.results[0].skipped,'The module is not enabled for this client.');
  const run=await runScheduled(jobs,{enabled:()=>true,env:{},clock:()=>'2026-11-04T10:05:00.000Z'});
  assert.equal(run.ok,true);assert.deepEqual(run.results[0].result.created.map(c=>[c.reference,c.state]),[[placed.number,'open']],'no return addresses set, so no checkout is started');
  assert.deepEqual(db.prepare('SELECT by_actor FROM payment_records').all(),[],'nothing is paid by the scheduler');
  assert.deepEqual((await runScheduled(jobs,{enabled:()=>true,env:{}})).results[0].result.created,[],'a second run takes nothing');
 }finally{setIntegrationCheck(null);}
});

test('a generated PHP client runs the schedule from cron on an order placed through the kit',async t=>{
 const {call,dir}=await servePhpClient(t,['admin','online-store','payment-requests']);
 assert.equal((await call('/api/admin/online-store',{method:'POST',body:{action:'save-settings',settings,revision:0}})).status,200);
 assert.equal((await call('/api/admin/online-store',{method:'POST',body:{action:'save-product',id:'bread',product:{sku:'BREAD',name:'Bread',priceMinor:250,taxBasisPoints:0,active:true,trackStock:false},revision:0}})).status,200);
 const placed=await call('/api/online-store',{method:'POST',owner:false,body:{action:'place',...order,key:'schedule-key-00000002'}});
 assert.deepEqual([placed.status,placed.body.paymentRequested],[200,true],JSON.stringify(placed.body));
 const out=JSON.parse(execFileSync('php',[join(dir,'almachaab-app','growth-schedule.php')],{cwd:join(dir,'almachaab-app'),encoding:'utf8'}));
 assert.equal(out.ok,true);assert.deepEqual(out.results[0].result.created.map(c=>[c.reference,c.state]),[[placed.body.number,'open']]);
 const view=await call('/api/online-store',{method:'POST',owner:false,body:{action:'view',key:'schedule-key-00000002'}});
 assert.deepEqual(view.body.payment,{state:'open',checkoutUrl:null});
 const again=JSON.parse(execFileSync('php',[join(dir,'almachaab-app','growth-schedule.php')],{cwd:join(dir,'almachaab-app'),encoding:'utf8'}));
 assert.equal(Object.keys(again.results[0].result.created).length,0,'the second cron run takes nothing');
});
