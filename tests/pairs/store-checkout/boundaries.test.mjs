// Edges of the checkout adapter in both runtimes, pack by pack: the store asks only for payment-link orders and only
// with payment requests enabled, withdraws on cancel and shows the payment; payment requests takes each ask once,
// reports a missing gateway per ask, cancels unpaid payments of cancelled orders and flags paid ones for a refund.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {setPaymentsTransport} from '../../../client-runtime-adapters/modules/payment-requests/api.ts';

const settings={currency:'EUR',open:true,notice:'We use your details for this order.',pickup:true,delivery:false,deliveryFeeMinor:0,paymentModes:['pay-on-pickup','payment-link'],prefix:'WEB'};
const k=n=>'checkout-edge-'+String(n).padStart(8,'0');
const place=(n,mode='payment-link')=>({public:true,body:{action:'place',items:[{productId:'bread',quantity:1}],fulfilment:'pickup',paymentMode:mode,customer:{name:'Ada',email:'ada@example.test'},key:k(n)}});
const fakePayments=`CREATE TABLE fake_pay(tenant_id TEXT,payment_id TEXT,reference TEXT,currency TEXT,amount_minor INTEGER,paid_minor INTEGER,refunded_minor INTEGER,state TEXT,checkout_url TEXT);
 CREATE VIEW growth_payment_status_v1 AS SELECT * FROM fake_pay;`;

test('the store asks, withdraws and shows the payment identically in Node and PHP',async()=>{
 const steps=[
  {as:'owner',body:{action:'save-settings',settings,revision:0}},
  {as:'owner',body:{action:'save-product',id:'bread',product:{sku:'BREAD',name:'Bread',priceMinor:250,taxBasisPoints:900,active:true,trackStock:false},revision:0}},
  {exec:fakePayments},
  place(1),place(2,'pay-on-pickup'),place(3),
  {public:true,body:{action:'view',key:k(1)}},
  {exec:"INSERT INTO fake_pay VALUES('local','p-1','WEB-00001','EUR',250,0,0,'pending','https://checkout.stripe.test/cs_1')"},
  {public:true,body:{action:'view',key:k(1)}},{public:true,body:{action:'view',key:k(2)}},
  {public:true,body:{action:'cancel',key:k(3)}},
 ];
 const sql=['SELECT reference,amount_minor,currency,description,state FROM growth_payment_asks ORDER BY reference'];
 const on=await parity('online-store',steps,sql,{enabled:['online-store','payment-requests']});
 assert.equal(firstDifference(on.node,on.php),null);
 assert.deepEqual([on.node[3].body.paymentRequested,on.node[4].body.paymentRequested,on.node[5].body.paymentRequested],[true,undefined,true]);
 assert.deepEqual(on.node[6].body.payment,{state:'requested',checkoutUrl:null});
 assert.deepEqual(on.node[8].body.payment,{state:'pending',checkoutUrl:'https://checkout.stripe.test/cs_1'});
 assert.equal(on.node[9].body.payment,undefined,'a pay-on-pickup order has no checkout');
 assert.deepEqual(on.node[11].sql,[{reference:'WEB-00001',amount_minor:250,currency:'EUR',description:'Order WEB-00001',state:'asked'},{reference:'WEB-00003',amount_minor:250,currency:'EUR',description:'Order WEB-00003',state:'withdrawn'}]);
 const off=await parity('online-store',[steps[0],steps[1],place(1)],sql,{enabled:['online-store']});
 assert.equal(firstDifference(off.node,off.php),null);assert.equal(off.node[2].body.paymentRequested,undefined);assert.equal(Object.keys(off.node[3].sql).length,0,'without payment requests nothing is asked');
});

test('payment requests takes asks once, reports a missing gateway, and settles withdrawn asks, in Node and PHP',async()=>{
 const asks=`INSERT INTO growth_payment_asks VALUES('local','online-store','WEB-00001',500,'EUR','Order WEB-00001','asked',NULL,'2026-11-04T09:00:00.000Z','2026-11-04T09:00:00.000Z'),
  ('local','online-store','WEB-00002',250,'EUR','Order WEB-00002','asked',NULL,'2026-11-04T09:01:00.000Z','2026-11-04T09:01:00.000Z'),
  ('local','online-store','WEB-00003',250,'EUR','Order WEB-00003','withdrawn',NULL,'2026-11-04T09:02:00.000Z','2026-11-04T09:02:00.000Z');`;
 const urls={successUrl:'https://shop.example.test/paid',cancelUrl:'https://shop.example.test/cart'};
 const steps=[{as:'staff',query:{query:'list'}},{exec:asks},
  {as:'staff',body:{action:'take-asks',...urls}},
  {as:'staff',body:{action:'take-asks',...urls}},
  {exec:"UPDATE growth_payment_asks SET state='withdrawn' WHERE reference IN ('WEB-00001','WEB-00002')"},
  {exec:"UPDATE payment_intents SET state='succeeded',paid_minor=500 WHERE reference='WEB-00001'"},
  {as:'staff',body:{action:'take-asks'}},
  {as:'staff',body:{action:'take-asks'}},
  {as:'staff',query:{query:'list'}}];
 const sql=['SELECT reference,state,payment_id IS NOT NULL linked FROM growth_payment_asks ORDER BY reference','SELECT reference,state FROM payment_intents ORDER BY reference','SELECT payment_id,state,checkout_url FROM growth_payment_status_v1 ORDER BY reference'];
 const {node,php}=await parity('payment-requests',steps,sql,{env:{STRIPE_SECRET_KEY:'sk_test_fixture'},transport:[{status:200,json:{id:'cs_1',url:'https://checkout.stripe.test/cs_1'}},{status:402,json:{error:{message:'Card declined at setup'}}}],setTransport:setPaymentsTransport,mask:['payment_id','paymentId']});
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node[2].body.created.map(c=>[c.reference,c.state,c.checkoutUrl]),[['WEB-00001','pending','https://checkout.stripe.test/cs_1'],['WEB-00002','open',null]],'the second checkout was refused by the provider and the payment stays open');
 assert.equal(Object.keys(node[3].body.created).length,0,'taken once');
 assert.deepEqual(node[6].body.attention.map(a=>[a.reference,a.problem]),[['WEB-00001','The order was cancelled after payment; refund the customer.']]);
 assert.equal(Object.keys(node[7].body.attention).length,1,'a paid, cancelled order stays listed until refunded');
 assert.deepEqual(node[9].sql.map(r=>[r.reference,r.state]),[['WEB-00001','withdrawn'],['WEB-00002','closed'],['WEB-00003','closed']]);
 assert.deepEqual(node[10].sql,[{reference:'WEB-00001',state:'succeeded'},{reference:'WEB-00002',state:'cancelled'}]);
 assert.equal(node[node.length-1].transportCalls.length,2,'one checkout create per ask, never repeated');
});
