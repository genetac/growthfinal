import test from 'node:test';
import assert from 'node:assert/strict';
import {OnlineStore} from '../../../client-runtime-adapters/modules/online-store/store.ts';
import {api as storeApi} from '../../../client-runtime-adapters/modules/online-store/api.ts';
import {LocalTillStore} from '../../../client-runtime-adapters/modules/local-till/store.ts';
import {api as tillApi} from '../../../client-runtime-adapters/modules/local-till/api.ts';
import {packFixture,key} from '../../helpers/module-pack.mjs';
import {setupStore,customer} from './helpers.mjs';

test('an order is priced by the server, holds stock, is paid with evidence and completed; cancelling restocks',async t=>{
 const f=packFixture(t,(db,x)=>new OnlineStore(db,x),storeApi),owner=await setupStore(f),pub=f.pub(),staff=f.admin({owner:false});
 const front=(await f.query(pub,'storefront')).body;assert.deepEqual(front.products.map(p=>[p.id,p.priceMinor,p.available]),[['bread',450,3]]);
 const k=key(),order={action:'place',items:[{productId:'bread',quantity:2}],fulfilment:'pickup',paymentMode:'pay-on-pickup',customer,key:k};
 const placed=await f.ok(pub,order);assert.deepEqual([placed.number,placed.totalMinor],['WEB-00001',900],'the customer pays the shown price; tax is included');
 assert.equal((await f.ok(pub,order)).replayed,true);assert.equal((await f.query(pub,'storefront')).body.products[0].available,1);
 const o=(await f.query(staff,'orders')).body.orders[0];assert.equal(o.phone,'+37060000000');
 await f.ok(staff,{action:'move',id:o.id,state:'confirmed',revision:1});await f.ok(staff,{action:'move',id:o.id,state:'ready',revision:2});
 assert.equal((await f.call(staff,{action:'move',id:o.id,state:'completed',revision:3})).body.code,'invalid_state','unpaid orders cannot complete');
 await f.ok(staff,{action:'mark-paid',id:o.id,evidence:'Cash at pickup',revision:3});await f.ok(staff,{action:'move',id:o.id,state:'completed',revision:4});
 const d=await f.ok(pub,{action:'place',items:[{productId:'bread',quantity:1}],fulfilment:'delivery',paymentMode:'bank-transfer',customer:{...customer,address:'Gedimino pr. 1'},key:key()});
 assert.equal(d.totalMinor,750,'delivery fee is added by the server');assert.equal((await f.query(pub,'storefront')).body.products[0].available,0);
 const view=(await f.ok(pub,{action:'view',key:k})).order;assert.deepEqual([view.lines.length,view.totalMinor,view.taxMinor,view.netMinor],[1,900,74,826],'9% VAT included in 9.00');
 await f.ok(staff,{action:'move',id:d.id,state:'cancelled',revision:1});assert.equal((await f.query(pub,'storefront')).body.products[0].available,1);
 assert.equal((await f.query(owner,'export',{email:'ada@example.test'})).body.orders.length,2);
});

test('a till session sells with change, refunds part of a sale, voids the last receipt and cashes up',async t=>{
 const f=packFixture(t,(db,x)=>new LocalTillStore(db,x),tillApi),staff=f.admin({owner:false}),owner=f.admin();
 const {sessionId}=await f.ok(staff,{action:'open',register:'Counter 1',currency:'EUR',floatMinor:5000});
 const s1=await f.ok(staff,{action:'sale',sessionId,lines:[{description:'Coffee',quantity:2,unitMinor:250,taxBasisPoints:2100},{description:'Bun',quantity:1,unitMinor:180,taxBasisPoints:900}],method:'cash',tenderedMinor:1000,requestKey:key()});
 assert.deepEqual([s1.number,s1.totalMinor,s1.changeMinor],[1,680,320],'counter prices include tax');
 const s2=await f.ok(staff,{action:'sale',sessionId,lines:[{description:'Tea',quantity:1,unitMinor:200,taxBasisPoints:2100}],method:'card-terminal',requestKey:key()});
 await f.ok(owner,{action:'void',id:s2.receiptId,reason:'Rang up twice'});
 const r=await f.ok(staff,{action:'refund',sessionId,saleId:s1.receiptId,lines:[{description:'Coffee',quantity:1}],method:'cash',reason:'Spilled',requestKey:key()});assert.equal(r.totalMinor,-250);
 const close=await f.ok(staff,{action:'close',sessionId,countedMinor:5000+680-250});assert.equal(close.varianceMinor,0);
 const rep=(await f.query(staff,'report',{sessionId})).body;assert.deepEqual([rep.receipts,rep.firstNumber,rep.lastNumber,rep.netTakingsMinor],[4,1,4,680-250]);assert.match(rep.fiscalNotice,/Not a certified fiscal register/);
});
