import test from 'node:test';
import assert from 'node:assert/strict';
import {parity,firstDifference} from '../../helpers/php-parity.mjs';
import {setPaymentsTransport} from '../../../client-runtime-adapters/modules/payment-requests/api.ts';

const k=n=>'pay-bad-'+String(n).padStart(12,'0');
const nowMs=Date.parse('2026-11-03T12:00:00.000Z');
test('PHP payment requests refuse bad amounts, unconfigured Stripe, http return links, forged or stale webhooks and foreign events as Node does',async()=>{
 const steps=[
  {as:'staff',body:{action:'create',amountMinor:0,currency:'EUR',reference:'x',requestKey:k(1)}},
  {as:'staff',body:{action:'create',amountMinor:100,currency:'XXX',reference:'x',requestKey:k(2)}},
  {as:'staff',body:{action:'create',amountMinor:100,currency:'EUR',reference:'',requestKey:k(3)}},
  {as:'staff',body:{action:'create',amountMinor:100,currency:'EUR',reference:'x'}},
  {as:'staff',body:{action:'create',amountMinor:100,currency:'EUR',reference:'R1',requestKey:k(4)}},
  {as:'staff',body:{action:'start-stripe',id:'$4.id',successUrl:'https://a.example/ok',cancelUrl:'https://a.example/no'}},
  {webhook:'POST',nowMs,event:{id:'evt_1',type:'checkout.session.completed',data:{object:{}}}},
  {as:'staff',body:{action:'record-manual',id:'$4.id',method:'crypto',receivedOn:'2026-11-03',evidence:'x',requestKey:k(5)}},
  {as:'staff',body:{action:'record-manual',id:'$4.id',method:'cash',receivedOn:'today',evidence:'x',requestKey:k(6)}},
  {as:'staff',body:{action:'record-manual',id:'$4.id',method:'cash',receivedOn:'2026-11-03',evidence:'',requestKey:k(7)}},
  {as:'owner',body:{action:'record-refund',id:'$4.id',amountMinor:50,evidence:'x',requestKey:k(8)}},
  {as:'staff',body:{action:'record-manual',id:'$4.id',method:'cash',receivedOn:'2026-11-03',evidence:'Till',requestKey:k(9)}},
  {as:'staff',body:{action:'record-refund',id:'$4.id',amountMinor:50,evidence:'x',requestKey:k(10)}},
  {as:'owner',body:{action:'record-refund',id:'$4.id',amountMinor:500,evidence:'x',requestKey:k(11)}},
  {as:'staff',body:{action:'cancel',id:'$4.id',revision:2}},
  {as:'staff',body:{action:'reconcile',id:'$4.id'}},
  {as:'staff',body:{action:'cancel',id:'missing',revision:1}},
  {as:'staff',query:{query:'list',state:'lost'}},
  {as:'staff',query:{query:'settlement',from:'2026-11-30',to:'2026-11-01'}},
 ];
 const {node,php}=await parity('payment-requests',steps,[],{env:{STRIPE_WEBHOOK_SECRET:''}});
 assert.equal(firstDifference(node,php),null);
 assert.deepEqual(node.map(r=>r.status),[400,400,400,400,200,404,503,400,400,400,409,200,403,400,409,409,404,400,403]);
 const env={STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture'};
 const ev=(id,extra={})=>({id,type:'checkout.session.completed',data:{object:{payment_status:'paid',amount_total:100,currency:'eur',metadata:{growth_intent_id:'$0.id',growth_tenant:'local'}}},...extra});
 const signedSteps=[
  {as:'staff',body:{action:'create',amountMinor:100,currency:'EUR',reference:'R2',requestKey:k(20)}},
  {as:'staff',body:{action:'start-stripe',id:'$0.id',successUrl:'http://a.example/ok',cancelUrl:'https://a.example/no'}},
  {webhook:'POST',nowMs,event:ev('evt_a'),sign:{scheme:'stripe',secret:'whsec_wrong'}},
  {webhook:'POST',nowMs,event:ev('evt_b'),sign:{scheme:'stripe',secret:env.STRIPE_WEBHOOK_SECRET,ageMs:600_000}},
  {webhook:'POST',nowMs,raw:'not json',headers:{'stripe-signature':'t=1'}},
  {webhook:'POST',nowMs,event:{...ev('evt_c'),data:{object:{payment_status:'paid',amount_total:99,currency:'eur',metadata:{growth_intent_id:'$0.id'}}}},sign:{scheme:'stripe',secret:env.STRIPE_WEBHOOK_SECRET}},
  {webhook:'POST',nowMs,event:{...ev('evt_d'),data:{object:{payment_status:'paid',amount_total:100,currency:'eur',metadata:{growth_intent_id:'$0.id',growth_tenant:'other'}}}},sign:{scheme:'stripe',secret:env.STRIPE_WEBHOOK_SECRET}},
  {webhook:'POST',nowMs,event:{id:5,type:'x'},sign:{scheme:'stripe',secret:env.STRIPE_WEBHOOK_SECRET}},
  {webhook:'POST',nowMs,raw:'x'.repeat(262_145)},
  {as:'staff',query:{query:'detail',id:'$0.id'}},
 ];
 const s=await parity('payment-requests',signedSteps,[],{env,transport:[],setTransport:setPaymentsTransport});
 assert.equal(firstDifference(s.node,s.php),null);
 assert.deepEqual(s.node.slice(0,9).map(r=>r.status),[200,400,400,400,400,200,200,500,413]);
 assert.equal(s.node[5].body.outcome,'mismatch','a different amount is never treated as paid');assert.equal(s.node[6].body.outcome,'foreign');
 assert.equal(s.node[9].body.state,'open');assert.match(s.node[9].body.problem,/does not match/);
});
