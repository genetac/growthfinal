// Edges of the PayPal adapter and provider setup in Node and PHP: webhooks are applied only after PayPal verifies them,
// once each; a refund is applied once; a wrong amount never marks a payment paid; take-asks uses PayPal when it is the
// default; and a missing configuration is reported, never called.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {setPaymentsTransport} from '../../../client-runtime-adapters/modules/payment-requests/api.ts';
import {paypalEnv,setup,token,k} from './helpers.mjs';

const headers={'paypal-auth-algo':'SHA256withRSA','paypal-cert-url':'https://api.sandbox.paypal.com/v1/notifications/certs/CERT-1','paypal-transmission-id':'T-1','paypal-transmission-sig':'sig','paypal-transmission-time':'2026-11-05T10:00:00Z','content-type':'application/json'};
const verified={status:200,json:{verification_status:'SUCCESS'}},refused={status:200,json:{verification_status:'FAILURE'}};
const event=(id,type,resource)=>({webhook:'POST',headers,event:{id,event_type:type,resource}});

test('PayPal webhooks are applied once and only after PayPal verifies them',async()=>{
 const steps=[
  {as:'owner',body:{action:'save-setup',setup,revision:0}},
  {as:'staff',body:{action:'create',amountMinor:2000,currency:'EUR',reference:'INV-8',requestKey:k(1)}},
  event('WH-0','PAYMENT.CAPTURE.COMPLETED',{custom_id:'$1.id',amount:{currency_code:'EUR',value:'20.00'}}),
  event('WH-1','PAYMENT.CAPTURE.COMPLETED',{custom_id:'$1.id',amount:{currency_code:'EUR',value:'19.99'}}),
  event('WH-2','PAYMENT.CAPTURE.COMPLETED',{custom_id:'$1.id',amount:{currency_code:'EUR',value:'20.00'}}),
  event('WH-2','PAYMENT.CAPTURE.COMPLETED',{custom_id:'$1.id',amount:{currency_code:'EUR',value:'20.00'}}),
  event('WH-3','PAYMENT.CAPTURE.REFUNDED',{custom_id:'$1.id',amount:{currency_code:'EUR',value:'5.00'}}),
  {webhook:'POST',headers:{...headers,'paypal-transmission-sig':''},event:{id:'WH-4',event_type:'PAYMENT.CAPTURE.REFUNDED',resource:{custom_id:'$1.id',amount:{value:'15.00'}}}},
  {as:'staff',query:{query:'detail',id:'$1.id'}},
 ];
 const transport=[token,refused,token,verified,token,verified,token,verified,token,verified];
 const {node,php}=await parity('payment-requests',steps,['SELECT kind,amount_minor FROM payment_records ORDER BY rowid'],{env:paypalEnv,transport,setTransport:setPaymentsTransport});
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[2].status,400,'PayPal refused the signature, so nothing is applied');
 assert.equal(node[3].body.outcome,'mismatch','19.99 is not the 20.00 asked');
 assert.deepEqual([node[4].body.outcome,node[5].body.duplicate,node[6].body.outcome],['applied',true,'applied']);
 assert.equal(node[7].status,400,'a missing signature header is refused without asking PayPal');
 assert.deepEqual([node[8].body.state,node[8].body.refundedMinor],['partially_refunded',500]);
 assert.deepEqual(node[9].sql,[{kind:'payment',amount_minor:2000},{kind:'refund',amount_minor:500}]);
});

test('take-asks starts PayPal checkouts when PayPal is the default, and missing keys are reported, not called',async()=>{
 const asks=`INSERT INTO growth_payment_asks VALUES('local','online-store','WEB-00001',750,'EUR','Order WEB-00001','asked',NULL,'2026-11-05T09:00:00.000Z','2026-11-05T09:00:00.000Z');`;
 const order={status:201,json:{id:'ORDER-9',status:'CREATED',links:[{rel:'payer-action',href:'https://www.sandbox.paypal.com/checkoutnow?token=ORDER-9'}]}};
 const steps=[{as:'owner',body:{action:'save-setup',setup,revision:0}},{exec:asks},{as:'staff',body:{action:'take-asks'}},{as:'staff',query:{query:'list'}}];
 const a=await parity('payment-requests',steps,[],{env:paypalEnv,transport:[token,order],setTransport:setPaymentsTransport});
 assert.equal(firstDifference(a.node,a.php),null);
 assert.deepEqual(a.node[2].body.created.map(c=>[c.reference,c.state,c.checkoutUrl]),[['WEB-00001','pending','https://www.sandbox.paypal.com/checkoutnow?token=ORDER-9']]);
 assert.equal(JSON.parse(a.node[4].transportCalls[1].body).purchase_units[0].amount.value,'7.50');
 const none=await parity('payment-requests',[{as:'owner',body:{action:'test-provider',provider:'paypal'}},{as:'owner',body:{action:'test-provider',provider:'square'}},
  {as:'staff',body:{action:'create',amountMinor:100,currency:'EUR',reference:'X',requestKey:k(2)}},{as:'staff',body:{action:'start-paypal',id:'$2.id'}},
  {as:'owner',body:{action:'save-setup',setup:{...setup,defaultProvider:'square'},revision:0}},{as:'owner',body:{action:'save-setup',setup,revision:5}}],[],{env:{},transport:[],setTransport:setPaymentsTransport});
 assert.equal(firstDifference(none.node,none.php),null);
 assert.deepEqual(none.node[0].body,{provider:'paypal',ok:false,detail:'Set PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET in the server environment.'});
 assert.deepEqual([none.node[1].body.code,none.node[3].body.code,none.node[4].body.code,none.node[5].body.code],['invalid_setup','unavailable','invalid_setup','stale_revision']);
 assert.equal(Object.keys(none.node[none.node.length-1].transportCalls).length,0,'nothing was sent to a provider');
});
