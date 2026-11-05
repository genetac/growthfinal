// Audit P1-11: one stock authority and one payment record. With inventory as the stock authority, store orders hold stock
// in the shared hold ledger, cancellations release it, and inventory records completed orders exactly once. Paid payment
// requests are applied to orders only on an exact single match. Node packs share one database here; PHP parity is checked
// pack by pack in the boundary test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {OnlineStore} from '../../../client-runtime-adapters/modules/online-store/store.ts';
import {InventoryStore} from '../../../client-runtime-adapters/modules/inventory/store.ts';
import {PaymentsStore} from '../../../client-runtime-adapters/modules/payment-requests/store.ts';
import {setIntegrationCheck} from '../../../client-runtime-adapters/kernel/node/kernel.ts';

const now='2026-11-04T10:00:00.000Z';
const settings=extra=>({currency:'EUR',open:true,notice:'We use your details for this order.',pickup:true,delivery:false,deliveryFeeMinor:0,paymentModes:['pay-on-pickup','payment-link'],prefix:'WEB',...extra});
const k=n=>'commerce-key-'+String(n).padStart(8,'0');
function setup(){
 const db=new DatabaseSync(':memory:'),shop=new OnlineStore(db,'local'),inv=new InventoryStore(db,'local'),pay=new PaymentsStore(db,'local');
 shop.migrate();inv.migrate();pay.migrate();
 inv.saveItem('bread',{sku:'BREAD',name:'Bread',unit:'pcs',reorderLevel:0,active:true},0,'owner',now);inv.saveLocation('shop','Shop',0,now);inv.saveLocation('back','Back room',0,now);
 inv.record({itemId:'bread',locationId:'shop',kind:'receive',quantity:5,requestKey:k(1)},'staff',now);
 shop.saveProduct('bread',{sku:'BREAD',name:'Bread',priceMinor:250,taxBasisPoints:0,active:true,trackStock:true},0);
 return {db,shop,inv,pay};
}
const order=(shop,qty,n,mode='pay-on-pickup')=>shop.place({items:[{productId:'bread',quantity:qty}],fulfilment:'pickup',paymentMode:mode,customer:{name:'Ada',email:'ada@example.test'},key:k(100+n)},now);

test('inventory as stock authority: holds, oversell protection, release on cancel and one sale per completed order',()=>{
 setIntegrationCheck(m=>['online-store','inventory','payment-requests'].includes(m));
 try{
  const {shop,inv}=setup();
  shop.saveSettings(settings({stockAuthority:'inventory'}),0);
  assert.equal(shop.products(true)[0].available,5,'availability comes from inventory');
  assert.throws(()=>shop.setStock('bread',99),/inventory module/);
  const a=order(shop,3,1),b=order(shop,2,2);
  assert.throws(()=>order(shop,1,3),e=>e.code==='insufficient','the sixth loaf is not sold');
  assert.throws(()=>inv.record({itemId:'bread',locationId:'shop',kind:'sell',quantity:1,requestKey:k(2)},'staff',now),e=>e.code==='insufficient','inventory cannot sell stock held for online orders');
  assert.throws(()=>inv.reserve({itemId:'bread',locationId:'shop',quantity:1,minutes:10,requestKey:k(3)},now),e=>e.code==='insufficient');
  shop.move(b.id,'cancelled',1,now);
  assert.equal(shop.products(true)[0].available,2,'a cancellation releases its hold');
  shop.markPaid(a.id,'cash',1,'staff',now);for(const [state,rev] of [['confirmed',2],['ready',3],['completed',4]])shop.move(a.id,state,rev,now);
  assert.deepEqual(inv.holds().map(h=>[h.sku,h.quantity,h.state]),[['BREAD',3,'sold']]);
  const first=inv.applyHolds({locationId:'shop',requestKey:k(4)},'staff',now);
  assert.deepEqual(first,{applied:['online-store:'+a.id+':BREAD'],pending:[]});
  assert.deepEqual(inv.applyHolds({locationId:'shop',requestKey:k(5)},'staff',now),{applied:[],pending:[]},'a second run records nothing');
  assert.equal(inv.applyHolds({locationId:'shop',requestKey:k(4)},'staff',now).replayed,true,'a replayed request returns the first result');
  const stock=inv.stock().find(r=>r.locationId==='shop');assert.equal(stock.onHand,2);assert.deepEqual(inv.holds(),[]);
  assert.deepEqual(inv.reconcile().mismatches,[]);
  assert.equal(inv.movements('bread').filter(m=>m.kind==='sell').length,1,'exactly one sale movement');
 }finally{setIntegrationCheck(null);}
});

test('payment reconciliation applies one exact paid request and reports every difference',()=>{
 setIntegrationCheck(m=>['online-store','payment-requests'].includes(m));
 try{
  const {db,shop,pay}=setup();shop.saveSettings(settings(),0);shop.setStock('bread',10);
  const o=[1,2,3,4].map(n=>order(shop,1,n,'payment-link'));
  const paid=(ref,amount,cur='EUR',n)=>{const r=pay.create({amountMinor:amount,currency:cur,reference:ref,requestKey:k(200+n)},now);db.prepare("UPDATE payment_intents SET state='succeeded',paid_minor=? WHERE id=?").run(amount,r.id);return r.id;};
  const exact=paid(o[0].number,250,'EUR',1);paid(o[1].number,200,'EUR',2);paid(o[2].number,250,'EUR',3);paid(o[2].number,250,'EUR',4);
  const r=shop.reconcilePayments('staff',now);
  assert.deepEqual(r.applied,[o[0].number]);
  assert.deepEqual(r.issues.map(i=>i.number),[o[1].number,o[2].number]);
  assert.equal(shop.order(o[0].id).paymentEvidence,'payment-request:'+exact);assert.equal(shop.order(o[3].id).paymentState,'unpaid','no payment, nothing applied');
  assert.deepEqual(shop.reconcilePayments('staff',now).applied,[],'running again applies nothing twice');
  db.prepare('UPDATE payment_intents SET refunded_minor=250,state=? WHERE id=?').run('refunded',exact);
  assert.match(shop.reconcilePayments('staff',now).issues.find(i=>i.number===o[0].number).problem,/refunded after/);
 }finally{setIntegrationCheck(null);}
});
