// Online-store checkout through payment requests: a payment-link order asks for payment in the shared ledger, payment
// requests turns the ask into one payment with a Stripe Checkout link (scripted provider), the customer sees the link
// on their order, and a verified payment marks the order paid through reconciliation. Node packs share one database.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {OnlineStore} from '../../../client-runtime-adapters/modules/online-store/store.ts';
import {PaymentsStore} from '../../../client-runtime-adapters/modules/payment-requests/store.ts';
import {setIntegrationCheck} from '../../../client-runtime-adapters/kernel/node/kernel.ts';

const now='2026-11-04T10:00:00.000Z';
export const settings={currency:'EUR',open:true,notice:'We use your details for this order.',pickup:true,delivery:false,deliveryFeeMinor:0,paymentModes:['pay-on-pickup','payment-link'],prefix:'WEB'};
const k=n=>'checkout-key-'+String(n).padStart(8,'0');
export function setup(){
 const db=new DatabaseSync(':memory:'),shop=new OnlineStore(db,'local'),pay=new PaymentsStore(db,'local');shop.migrate();pay.migrate();
 shop.saveSettings(settings,0);shop.saveProduct('bread',{sku:'BREAD',name:'Bread',priceMinor:250,taxBasisPoints:0,active:true,trackStock:false},0);
 return {db,shop,pay};
}
export const order=(shop,n,mode='payment-link')=>shop.place({items:[{productId:'bread',quantity:2}],fulfilment:'pickup',paymentMode:mode,customer:{name:'Ada',email:'ada@example.test'},key:k(n)},now);
export function stripe(responses){const calls=[];return {calls,fetch:async(url,init)=>{calls.push({url,body:init.body??null});const r=responses.shift();return {ok:r.status<300,status:r.status,json:async()=>r.json};}};}
const urls={successUrl:'https://shop.example.test/paid',cancelUrl:'https://shop.example.test/cart'};
const env={STRIPE_SECRET_KEY:'sk_test_fixture'};

test('a payment-link order gets one payment with a checkout link, shown to the customer and applied once paid',async()=>{
 setIntegrationCheck(m=>['online-store','payment-requests'].includes(m));
 try{
  const {db,shop,pay}=setup();const a=order(shop,1),b=order(shop,2,'pay-on-pickup');
  assert.equal(a.paymentRequested,true);assert.equal(b.paymentRequested,undefined,'only payment-link orders ask for payment');
  assert.deepEqual(shop.view(k(1)).payment,{state:'requested',checkoutUrl:null});
  const s=stripe([{status:200,json:{id:'cs_1',url:'https://checkout.stripe.test/cs_1'}}]);
  const first=await pay.takeAsks(urls,'staff',env,s.fetch,now);
  assert.deepEqual(first.created.map(c=>[c.reference,c.state,c.checkoutUrl]),[[a.number,'pending','https://checkout.stripe.test/cs_1']]);
  assert.match(s.calls[0].body,/unit_amount%5D=500/);assert.match(s.calls[0].body,/Order\+WEB-00001/);
  assert.deepEqual((await pay.takeAsks(urls,'staff',env,s.fetch,now)).created,[],'an ask becomes one payment, once');
  assert.deepEqual(shop.view(k(1)).payment,{state:'pending',checkoutUrl:'https://checkout.stripe.test/cs_1'});
  assert.equal(pay.applyStripeEvent({id:'evt_1',type:'checkout.session.completed',data:{object:{client_reference_id:first.created[0].paymentId,payment_status:'paid',amount_total:500,currency:'eur',metadata:{growth_tenant:'local'}}}},now).outcome,'applied');
  assert.deepEqual(shop.reconcilePayments('staff',now).applied,[a.number]);
  assert.equal(shop.view(k(1)).paymentState,'paid');
  assert.deepEqual(db.prepare('SELECT state FROM growth_payment_asks').all().map(r=>r.state),['taken']);
 }finally{setIntegrationCheck(null);}
});

test('without Stripe the ask still becomes a payment request for a manual link; cancelled orders withdraw their ask',async()=>{
 setIntegrationCheck(m=>['online-store','payment-requests'].includes(m));
 try{
  const {db,shop,pay}=setup();const a=order(shop,1),b=order(shop,2),c=order(shop,3);
  shop.move(c.id,'cancelled',1,now);
  const r=await pay.takeAsks({},'staff',{},stripe([]).fetch,now);
  assert.deepEqual(r.created.map(x=>[x.reference,x.state,x.checkoutUrl]),[[a.number,'open',null],[b.number,'open',null]],'no checkout without return addresses; the cancelled order is skipped');
  shop.cancelByKey(k(2),now);
  const after=await pay.takeAsks({},'staff',{},stripe([]).fetch,now);
  assert.deepEqual([after.created,after.attention],[[],[]]);
  assert.deepEqual(pay.list().map(p=>[p.reference,p.state]).sort(),[[a.number,'open'],[b.number,'cancelled']],'the cancelled order cancelled its unpaid payment');
  assert.deepEqual(db.prepare('SELECT reference,state FROM growth_payment_asks ORDER BY reference').all().map(x=>[x.reference,x.state]),[[a.number,'taken'],[b.number,'closed'],[c.number,'closed']]);
 }finally{setIntegrationCheck(null);}
});
