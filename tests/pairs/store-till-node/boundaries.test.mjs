import test from 'node:test';
import assert from 'node:assert/strict';
import {OnlineStore} from '../../../client-runtime-adapters/modules/online-store/store.ts';
import {api as storeApi} from '../../../client-runtime-adapters/modules/online-store/api.ts';
import {LocalTillStore} from '../../../client-runtime-adapters/modules/local-till/store.ts';
import {api as tillApi} from '../../../client-runtime-adapters/modules/local-till/api.ts';
import {packFixture,key,now,race} from '../../helpers/module-pack.mjs';
import {setupStore,customer,settings,bread} from './helpers.mjs';

test('the store refuses client prices, unknown products, mismatched modes, oversell and edits of placed orders',async t=>{
 const f=packFixture(t,(db,x)=>new OnlineStore(db,x),storeApi),owner=await setupStore(f),pub=f.pub();
 const base={action:'place',fulfilment:'pickup',paymentMode:'pay-on-pickup',customer};
 assert.equal((await f.call(pub,{...base,items:[{productId:'bread',quantity:1,priceMinor:1}],key:key()})).status,400,'a client price is refused, not used');
 assert.equal((await f.call(pub,{...base,items:[{productId:'cake',quantity:1}],key:key()})).status,404);
 assert.equal((await f.call(pub,{...base,items:[{productId:'bread',quantity:4}],key:key()})).body.code,'insufficient');
 assert.equal((await f.call(pub,{...base,paymentMode:'pay-on-delivery',items:[{productId:'bread',quantity:1}],key:key()})).status,400,'not offered');
 assert.equal((await f.call(pub,{...base,fulfilment:'delivery',paymentMode:'bank-transfer',items:[{productId:'bread',quantity:1}],key:key()})).status,400,'delivery needs an address');
 const k=key();await f.ok(pub,{...base,items:[{productId:'bread',quantity:1}],key:k});
 assert.equal((await f.call(pub,{...base,items:[{productId:'bread',quantity:2}],key:k})).status,409,'same key, different order');
 assert.throws(()=>f.db.exec('UPDATE store_orders SET total_minor=1'),/append_only/);assert.throws(()=>f.db.exec('UPDATE store_products SET stock=-1'),/CHECK/);
 assert.equal((await f.call(pub,{action:'save-product',id:'x',product:bread,revision:0})).status,400,'staff commands are not public');
 const o=(await f.query(f.admin(),'orders')).body.orders[0];await f.ok(f.admin(),{action:'move',id:o.id,state:'confirmed',revision:1});
 assert.equal((await f.call(pub,{action:'cancel',key:k})).body.code,'invalid_state','customers cannot cancel a confirmed order');
 assert.equal((await f.call(owner,{action:'erase-customer',email:'ada@example.test'})).body.code,'invalid_state','open orders first');
 await f.ok(owner,{action:'save-settings',settings:{...settings,open:false},revision:1});assert.equal((await f.query(pub,'storefront')).status,404);
});

test('several buyers racing for the last loaf: exactly one order succeeds',async t=>{
 const url=new URL('../../../client-runtime-adapters/modules/online-store/store.ts',import.meta.url).href;
 const {results,store}=await race(t,url,'OnlineStore',s=>{s.saveSettings(settings,0);s.saveProduct('bread',bread,0);s.setStock('bread',1);},
  [1,2,3,4].map(i=>({method:'place',args:[{items:[{productId:'bread',quantity:1}],fulfilment:'pickup',paymentMode:'pay-on-pickup',customer:{name:'P'+i,email:`p${i}@example.test`},key:'race-order-key-'+i+'-0000000'},now]})));
 assert.equal(results.filter(r=>r.number).length,1,JSON.stringify(results));assert.deepEqual(results.filter(r=>r.error).map(r=>r.error),['insufficient','insufficient','insufficient']);
 assert.equal(store.products()[0].available,0);
});

test('the till refuses short cash, over-refunds, older voids, second sessions, unexplained variance and edits',async t=>{
 const f=packFixture(t,(db,x)=>new LocalTillStore(db,x),tillApi),staff=f.admin({owner:false}),owner=f.admin();
 const {sessionId}=await f.ok(staff,{action:'open',register:'C1',currency:'EUR',floatMinor:1000});
 assert.equal((await f.call(staff,{action:'open',register:'C1',currency:'EUR',floatMinor:0})).body.code,'conflict');
 const line=[{description:'Coffee',quantity:1,unitMinor:250,taxBasisPoints:2100}];
 assert.equal((await f.call(staff,{action:'sale',sessionId,lines:line,method:'cash',tenderedMinor:100,requestKey:key()})).status,400);
 const a=await f.ok(staff,{action:'sale',sessionId,lines:line,method:'cash',tenderedMinor:500,requestKey:key()});await f.ok(staff,{action:'sale',sessionId,lines:line,method:'card-terminal',requestKey:key()});
 assert.equal((await f.call(owner,{action:'void',id:a.receiptId,reason:'x'})).body.code,'invalid_state','only the latest receipt can be voided');
 assert.equal((await f.call(staff,{action:'void',id:a.receiptId,reason:'x'})).status,403);
 assert.equal((await f.call(staff,{action:'refund',sessionId,saleId:a.receiptId,lines:[{description:'Coffee',quantity:2}],method:'cash',reason:'x',requestKey:key()})).status,400);
 await f.ok(staff,{action:'refund',sessionId,saleId:a.receiptId,lines:[{description:'Coffee',quantity:1}],method:'cash',reason:'x',requestKey:key()});
 assert.equal((await f.call(staff,{action:'refund',sessionId,saleId:a.receiptId,lines:[{description:'Coffee',quantity:1}],method:'cash',reason:'again',requestKey:key()})).status,400,'already fully refunded');
 assert.match((await f.call(staff,{action:'close',sessionId,countedMinor:900})).body.error,/Explain the cash difference/);
 assert.equal((await f.ok(staff,{action:'close',sessionId,countedMinor:900,note:'One euro short, counted twice'})).varianceMinor,-100);
 assert.equal((await f.call(staff,{action:'sale',sessionId,lines:line,method:'card-terminal',requestKey:key()})).body.code,'invalid_state','closed sessions take no sales');
 assert.throws(()=>f.db.exec('UPDATE till_receipts SET total_minor=0'),/append_only/);assert.throws(()=>f.db.exec('DELETE FROM till_receipts'),/append_only/);
});
