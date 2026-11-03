import test from 'node:test';
import assert from 'node:assert/strict';
import {PaymentsStore,verifyStripeSignature} from '../../../client-runtime-adapters/modules/payment-requests/store.ts';
import {api,webhook} from '../../../client-runtime-adapters/modules/payment-requests/api.ts';
import {packFixture,key,now} from '../../helpers/module-pack.mjs';
import {secret,sign,fakeStripe,event,webhookRequest} from './helpers.mjs';
const make=(db,t)=>new PaymentsStore(db,t),env={STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:secret},ms=Date.parse(now),ts=Math.floor(ms/1000);

test('manual payments need evidence; a refund is recorded against what was paid',async t=>{
 const f=packFixture(t,make,api),owner=f.admin(),staff=f.admin({owner:false});
 const p=await f.ok(staff,{action:'create',amountMinor:5000,currency:'EUR',reference:'INV-1',requestKey:key()});
 assert.equal((await f.ok(staff,{action:'record-manual',id:p.id,method:'bank',receivedOn:'2026-11-03',evidence:'Bank ref 123',requestKey:key()})).state,'succeeded');
 assert.equal((await f.ok(owner,{action:'record-refund',id:p.id,amountMinor:1000,evidence:'Returned 10 by bank',requestKey:key()})).refundedMinor,1000);
 const d=(await f.query(staff,'detail',{id:p.id})).body;assert.equal(d.state,'partially_refunded');assert.deepEqual(d.records.map(r=>[r.kind,r.amountMinor]),[['payment',5000],['refund',1000]]);
 assert.deepEqual((await f.query(owner,'settlement',{from:'2026-11-01',to:'2026-11-30'})).body.totals,{EUR:{paidMinor:5000,refundedMinor:1000}});
});

test('a Stripe checkout is paid only by a verified event; duplicates, stale and refund events apply once and in order',async t=>{
 const f=packFixture(t,make,api),s=f.store,stripe=fakeStripe([{status:200,body:{id:'cs_1',url:'https://checkout.stripe.com/c/cs_1'}}]);
 const p=s.create({amountMinor:2500,currency:'EUR',reference:'Deposit',requestKey:key()},now);
 const started=await s.startStripe(p.id,{successUrl:'https://client.test/ok',cancelUrl:'https://client.test/no'},env,stripe.fn,now);
 assert.deepEqual(started,{state:'pending',checkoutUrl:'https://checkout.stripe.com/c/cs_1'});
 assert.equal(stripe.calls[0].headers['idempotency-key'],'growth-'+p.id+'-1');assert.match(stripe.calls[0].body,/unit_amount%5D=2500/);assert.match(stripe.calls[0].body,/currency%5D=eur/);
 const paidEvent=JSON.stringify(event('evt_1','checkout.session.completed',{id:'cs_1',payment_status:'paid',amount_total:2500,currency:'eur',metadata:{growth_intent_id:p.id,growth_tenant:'local'}}));
 const r1=await webhook(webhookRequest(paidEvent,sign(paidEvent,ts)),s,env,ms);assert.deepEqual(await r1.json(),{duplicate:false,outcome:'applied'});
 assert.deepEqual(await (await webhook(webhookRequest(paidEvent,sign(paidEvent,ts)),s,env,ms)).json(),{duplicate:true});
 const failed=JSON.stringify(event('evt_2','payment_intent.payment_failed',{metadata:{growth_intent_id:p.id}}));
 assert.equal((await (await webhook(webhookRequest(failed,sign(failed,ts)),s,env,ms)).json()).outcome,'stale','a late failure cannot undo a payment');
 for(const [id,amount,expected] of [['evt_3',1000,'applied'],['evt_4',500,'stale'],['evt_5',2500,'applied']]){const b=JSON.stringify(event(id,'charge.refunded',{amount_refunded:amount,metadata:{growth_intent_id:p.id}}));assert.equal((await (await webhook(webhookRequest(b,sign(b,ts)),s,env,ms)).json()).outcome,expected,id);}
 const d=s.detail(p.id);assert.equal(d.state,'refunded');assert.equal(d.refundedMinor,2500);assert.deepEqual(d.records.map(r=>[r.kind,r.amountMinor]),[['payment',2500],['refund',1000],['refund',1500]]);
 assert.ok(verifyStripeSignature('x',sign('x',ts,'old')+','+sign('x',ts).split(',')[1],secret,ts),'any valid v1 signature passes during secret rotation');
});

test('an unknown provider outcome becomes uncertain and is resolved by replaying the same idempotent request',async t=>{
 const f=packFixture(t,make,api),s=f.store,stripe=fakeStripe([new Error('socket hang up'),{status:200,body:{id:'cs_9',url:'https://checkout.stripe.com/c/cs_9'}},{status:200,body:{payment_status:'paid',amount_total:900,currency:'eur',status:'complete'}}]);
 const p=s.create({amountMinor:900,currency:'EUR',reference:'Order 9',requestKey:key()},now);
 assert.deepEqual(await s.startStripe(p.id,{successUrl:'https://client.test/ok',cancelUrl:'https://client.test/no'},env,stripe.fn,now),{state:'uncertain',checkoutUrl:null});
 assert.throws(()=>s.recordManual({id:p.id,method:'cash',receivedOn:'2026-11-03',evidence:'x',requestKey:key()},'staff',now),/Reconcile/);
 assert.equal((await s.reconcileStripe(p.id,env,stripe.fn,now)).state,'pending');
 assert.equal(stripe.calls[1].body,stripe.calls[0].body,'the replay is byte-identical');assert.equal(stripe.calls[1].headers['idempotency-key'],stripe.calls[0].headers['idempotency-key']);
 assert.equal((await s.reconcileStripe(p.id,env,stripe.fn,now)).state,'succeeded','reading the session confirms payment');
 assert.equal(stripe.calls[2].method,'GET');
});
