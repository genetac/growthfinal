import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {setPaymentsTransport} from '../../../client-runtime-adapters/modules/payment-requests/api.ts';

const env={STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture'};
const k=n=>'pay-key-'+String(n).padStart(12,'0');
const nowMs=Date.parse('2026-11-03T12:00:00.000Z');
const signed=event=>({webhook:'POST',nowMs,event,sign:{scheme:'stripe',secret:env.STRIPE_WEBHOOK_SECRET}});
test('PHP payment requests send the same Stripe requests, keep unknown outcomes uncertain, reconcile, and apply signed events once like Node',async()=>{
 const urls={successUrl:'https://alma.example/paid?x=1&y=a b',cancelUrl:'https://alma.example/cancel'};
 const steps=[
  {as:'staff',body:{action:'create',amountMinor:4500,currency:'EUR',reference:'Order 7',description:'Brunch for 2 (café)',requestKey:k(1)}},
  {as:'staff',body:{action:'create',amountMinor:4500,currency:'EUR',reference:'Order 7',description:'Brunch for 2 (café)',requestKey:k(1)}},
  {as:'staff',body:{action:'start-stripe',id:'$0.id',...urls}},
  {as:'staff',body:{action:'record-manual',id:'$0.id',method:'cash',receivedOn:'2026-11-03',evidence:'Till',requestKey:k(2)}},
  {as:'staff',body:{action:'reconcile',id:'$0.id'}},
  {as:'staff',body:{action:'reconcile',id:'$0.id'}},
  {...signed({id:'evt_1',type:'checkout.session.completed',data:{object:{payment_status:'paid',amount_total:4500,currency:'eur',metadata:{growth_intent_id:'$0.id',growth_tenant:'local'}}}})},
  {...signed({id:'evt_1',type:'checkout.session.completed',data:{object:{}}})},
  {as:'staff',body:{action:'create',amountMinor:1000,currency:'EUR',reference:'Order 8',requestKey:k(3)}},
  {as:'staff',body:{action:'start-stripe',id:'$8.id',...urls}},
  {as:'staff',body:{action:'create',amountMinor:2000,currency:'EUR',reference:'Order 9',requestKey:k(4)}},
  {as:'staff',body:{action:'start-stripe',id:'$10.id',...urls}},
  {as:'staff',body:{action:'record-manual',id:'$10.id',method:'bank',receivedOn:'2026-11-03',evidence:'Transfer 123',requestKey:k(5)}},
  {as:'owner',body:{action:'record-refund',id:'$10.id',amountMinor:500,evidence:'Returned by bank',requestKey:k(6)}},
  {webhook:'POST',nowMs,raw:'{"id":"evt_x"}',headers:{'stripe-signature':'t=1,v1=bad'}},
  {...signed({id:'evt_2',type:'charge.refunded',data:{object:{amount_refunded:1500,metadata:{growth_intent_id:'$0.id'}}}})},
  {...signed({id:'evt_3',type:'payment_intent.payment_failed',data:{object:{metadata:{growth_intent_id:'$0.id'}}}})},
  {as:'staff',query:{query:'detail',id:'$0.id'}},
  {as:'owner',query:{query:'settlement',from:'2026-11-01',to:'2026-11-30'}},
  {as:'staff',query:{query:'list'}},
 ];
 const transport=[{timeout:true},{status:200,json:{id:'cs_1',url:'https://checkout.stripe.test/cs_1'}},{status:200,json:{id:'cs_1',payment_status:'unpaid',status:'open'}},{status:400,json:{error:{message:'Invalid currency for this account'}}},{status:500,json:{}}];
 const {node,php}=await parity('payment-requests',steps,["SELECT kind,amount_minor,method,provider_event,evidence FROM payment_records ORDER BY at,rowid","SELECT event_id,type,outcome FROM payment_provider_events ORDER BY received_at,event_id","UPDATE payment_records SET amount_minor=0"],{env,transport,setTransport:setPaymentsTransport});
 assert.equal(firstDifference(node,php),null);
 assert.equal(node[1].body.replayed,true);assert.deepEqual(node[2].body,{state:'uncertain',checkoutUrl:null},'a timeout is uncertain, never failed or paid');
 assert.equal(node[3].body.code,'invalid_state','no manual payment while a provider attempt is unresolved');
 assert.equal(node[4].body.state,'pending');assert.equal(node[5].body.state,'pending');
 assert.deepEqual(node[6].body,{duplicate:false,outcome:'applied'});assert.deepEqual(node[7].body,{duplicate:true});
 assert.deepEqual(node[9].body,{state:'open',checkoutUrl:null},'a definite 4xx leaves the request open');assert.equal(node[11].body.state,'uncertain','a 5xx is uncertain');
 assert.equal(node[12].body.code,'invalid_state');assert.equal(node[14].status,400);assert.equal(node[16].body.outcome,'stale','a failure event never moves a paid payment back');
 assert.equal(node[17].body.state,'partially_refunded');
 const calls=node[node.length-1].transportCalls;assert.equal(calls.length,5);assert.equal(calls[0].headers['idempotency-key'],calls[1].headers['idempotency-key'],'the replay reuses the idempotency key');
 assert.equal(JSON.stringify(node[node.length-1]),JSON.stringify(php[php.length-1]),'both runtimes send byte-identical provider requests');
 assert.match(String(php[steps.length+2].sqlError),/append_only/);
});
