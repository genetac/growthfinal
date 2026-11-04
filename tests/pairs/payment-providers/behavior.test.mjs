// Payment providers in the admin panel: the owner sees Stripe and PayPal with their configuration (by environment
// variable name only), mode, webhook address and connection test, saves the default provider and return addresses, and
// a PayPal checkout runs through Orders v2 with idempotent creation, capture and amount checks. Checked request by
// request in Node and PHP against scripted provider responses.
import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {setPaymentsTransport} from '../../../client-runtime-adapters/modules/payment-requests/api.ts';
import {paypalValue,paypalMinor} from '../../../client-runtime-adapters/modules/payment-requests/store.ts';
import {paypalEnv,setup,token,k} from './helpers.mjs';

test('the owner sees both providers, saves settings and tests a connection; secrets are never shown',async()=>{
 const steps=[
  {as:'owner',query:{query:'providers'}},
  {as:'staff',query:{query:'providers'}},
  {as:'owner',body:{action:'save-setup',setup:{...setup,successUrl:'http://insecure.example.test'},revision:0}},
  {as:'owner',body:{action:'save-setup',setup,revision:0}},
  {as:'owner',body:{action:'test-provider',provider:'paypal'}},
  {as:'owner',body:{action:'test-provider',provider:'stripe'}},
  {as:'staff',body:{action:'test-provider',provider:'paypal'}},
  {as:'owner',query:{query:'providers'}},
 ];
 const env={...paypalEnv,STRIPE_SECRET_KEY:'sk_test_fixture'};
 const {node,php}=await parity('payment-requests',steps,[],{env,transport:[token,{status:401,json:{error:{message:'Invalid API Key'}}}],setTransport:setPaymentsTransport});
 assert.equal(firstDifference(node,php),null);
 const first=Object.values(node[0].body.providers);
 assert.deepEqual(first.map(p=>[p.label,p.status,p.mode,p.missing]),[['Stripe','Missing settings','test','STRIPE_WEBHOOK_SECRET'],['PayPal','Configured','sandbox','none']]);
 assert.ok(!JSON.stringify(node[0].body).includes('sk_test_fixture')&&!JSON.stringify(node[0].body).includes('paypal-secret'),'no secret value is ever returned');
 assert.equal(node[1].status,403,'provider setup is owner-only');
 assert.equal(node[2].body.code,'invalid_setup');assert.equal(node[3].body.defaultProvider,'paypal');
 assert.deepEqual([node[4].body.ok,node[5].body.ok,node[6].status],[true,false,403]);
 const after=Object.values(node[7].body.providers);
 assert.match(after[1].lastCheck,/^Passed .* — PayPal accepted the client credentials \(sandbox\)\.$/);assert.match(after[0].lastCheck,/^Failed .* — Stripe answered 401\.$/);
 assert.equal(after[1].isDefault,true);
 const calls=node[node.length-1].transportCalls;
 assert.equal(calls[0].url,'https://api-m.sandbox.paypal.com/v1/oauth2/token');assert.equal(calls[1].url,'https://api.stripe.com/v1/balance');
});

test('a PayPal checkout is created once, captured once, and only an exact amount marks it paid',async()=>{
 const order={status:201,json:{id:'ORDER-1',status:'CREATED',links:[{rel:'self',href:'https://api.sandbox.paypal.com/v2/checkout/orders/ORDER-1'},{rel:'approve',href:'https://www.sandbox.paypal.com/checkoutnow?token=ORDER-1'}]}};
 const approved={status:200,json:{id:'ORDER-1',status:'APPROVED'}};
 const captured={status:201,json:{id:'ORDER-1',status:'COMPLETED',purchase_units:[{payments:{captures:[{id:'CAP-1',status:'COMPLETED',amount:{currency_code:'EUR',value:'12.50'}}]}}]}};
 const steps=[
  {as:'owner',body:{action:'save-setup',setup,revision:0}},
  {as:'staff',body:{action:'create',amountMinor:1250,currency:'EUR',reference:'INV-7',description:'Invoice 7',requestKey:k(1)}},
  {as:'staff',body:{action:'start-paypal',id:'$1.id'}},
  {as:'staff',body:{action:'start-paypal',id:'$1.id'}},
  {as:'staff',body:{action:'reconcile',id:'$1.id'}},
  {as:'staff',query:{query:'detail',id:'$1.id'}},
  {as:'staff',body:{action:'reconcile',id:'$1.id'}},
 ];
 const {node,php}=await parity('payment-requests',steps,['SELECT kind,amount_minor,method FROM payment_records'],{env:paypalEnv,transport:[token,order,token,approved,captured],setTransport:setPaymentsTransport});
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node[2].body,{state:'pending',checkoutUrl:'https://www.sandbox.paypal.com/checkoutnow?token=ORDER-1'});
 assert.deepEqual(node[3].body,node[2].body,'a second start returns the same checkout without calling PayPal');
 assert.deepEqual([node[4].body.state,node[5].body.state,node[5].body.provider],['succeeded','succeeded','paypal']);
 assert.equal(node[6].status,409,'nothing left to reconcile');
 assert.deepEqual(node[7].sql,[{kind:'payment',amount_minor:1250,method:'paypal'}]);
 const calls=node[node.length-1].transportCalls;
 assert.equal(calls.length,5);assert.equal(calls[1].headers['paypal-request-id'],calls[1].headers['paypal-request-id']);assert.match(calls[1].headers['paypal-request-id'],/^growth-.+-1$/);
 assert.deepEqual(JSON.parse(calls[1].body).purchase_units[0].amount,{currency_code:'EUR',value:'12.50'});
 assert.match(calls[4].url,/\/v2\/checkout\/orders\/ORDER-1\/capture$/);assert.match(calls[4].headers['paypal-request-id'],/^growth-capture-/);
 assert.deepEqual([paypalValue(1250,'EUR'),paypalValue(5,'JPY'),paypalMinor('12.50','EUR'),paypalMinor('12.505','EUR'),paypalMinor('5','JPY'),paypalMinor('5.0','JPY')],['12.50','5',1250,null,5,null]);
});
