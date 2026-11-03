import test from 'node:test';
import assert from 'node:assert/strict';
import {PaymentsStore,verifyStripeSignature} from '../../../client-runtime-adapters/modules/payment-requests/store.ts';
import {api,webhook} from '../../../client-runtime-adapters/modules/payment-requests/api.ts';
import {packFixture,key,now} from '../../helpers/module-pack.mjs';
import {secret,sign,fakeStripe,event,webhookRequest} from './helpers.mjs';
const make=(db,t)=>new PaymentsStore(db,t),env={STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_WEBHOOK_SECRET:secret},ms=Date.parse(now),ts=Math.floor(ms/1000);

test('forged, tampered, stale and unconfigured webhooks are refused before anything is stored',async t=>{
 const f=packFixture(t,make,api),s=f.store,body=JSON.stringify(event('evt_x','checkout.session.completed',{payment_status:'paid'}));
 for(const [sig,label] of [[null,'missing'],[sign(body,ts,'wrong'),'wrong secret'],[sign(body+' ',ts),'tampered body'],[sign(body,ts-301),'too old'],[sign(body,ts+301),'from the future'],['t=abc,v1=00','malformed']]){
  const r=await webhook(webhookRequest(body,sig),s,env,ms);assert.equal(r.status,400,label);}
 assert.equal((await webhook(webhookRequest(body,sign(body,ts)),s,{STRIPE_SECRET_KEY:'x'},ms)).status,503);
 assert.equal((await webhook(webhookRequest('{not json',sign('{not json',ts)),s,env,ms)).status,400);
 assert.equal(f.db.prepare('SELECT count(*) n FROM payment_provider_events').get().n,0);
 assert.equal(verifyStripeSignature(body,sign(body,ts),'',ts),false);
});

test('wrong amounts, foreign businesses, definite provider errors, overpaid refunds and edits are refused',async t=>{
 const f=packFixture(t,make,api),s=f.store,staff=f.admin({owner:false}),owner=f.admin();
 const p=s.create({amountMinor:1000,currency:'EUR',reference:'X',requestKey:key()},now);
 const bad=fakeStripe([{status:400,body:{error:{message:'Invalid currency'}}}]);
 assert.equal((await s.startStripe(p.id,{successUrl:'https://c.test/a',cancelUrl:'https://c.test/b'},env,bad.fn,now)).state,'open','a definite refusal is not uncertain');
 await assert.rejects(s.startStripe(p.id,{successUrl:'http://c.test/a',cancelUrl:'https://c.test/b'},env,bad.fn,now),{code:'invalid_request'});
 await assert.rejects(s.startStripe(p.id,{successUrl:'https://c.test/a',cancelUrl:'https://c.test/b'},{},bad.fn,now),{code:'unavailable'});
 const ok=fakeStripe([{status:200,body:{id:'cs_2',url:'https://checkout.stripe.com/c/cs_2'}}]);await s.startStripe(p.id,{successUrl:'https://c.test/a',cancelUrl:'https://c.test/b'},env,ok.fn,now);
 const wrong=JSON.stringify(event('evt_w','checkout.session.completed',{payment_status:'paid',amount_total:1,currency:'eur',metadata:{growth_intent_id:p.id,growth_tenant:'local'}}));
 assert.equal((await (await webhook(webhookRequest(wrong,sign(wrong,ts)),s,env,ms)).json()).outcome,'mismatch');assert.equal(s.detail(p.id).state,'pending');assert.match(s.detail(p.id).problem,/does not match/);
 const foreign=JSON.stringify(event('evt_f','checkout.session.completed',{payment_status:'paid',amount_total:1000,currency:'eur',metadata:{growth_intent_id:p.id,growth_tenant:'other-business'}}));
 assert.equal((await (await webhook(webhookRequest(foreign,sign(foreign,ts)),s,env,ms)).json()).outcome,'foreign');assert.equal(s.detail(p.id).state,'pending');
 const m=await f.ok(staff,{action:'create',amountMinor:300,currency:'EUR',reference:'M',requestKey:key()});await f.ok(staff,{action:'record-manual',id:m.id,method:'cash',receivedOn:'2026-11-03',evidence:'Till 4',requestKey:key()});
 assert.equal((await f.call(owner,{action:'record-refund',id:m.id,amountMinor:301,evidence:'x',requestKey:key()})).status,400);
 assert.equal((await f.call(staff,{action:'record-refund',id:m.id,amountMinor:1,evidence:'x',requestKey:key()})).status,403);
 assert.equal((await f.call(staff,{action:'record-manual',id:m.id,method:'cash',receivedOn:'2026-11-03',evidence:'again',requestKey:key()})).body.code,'invalid_state','cannot be paid twice');
 for(const b of [{amountMinor:0,currency:'EUR',reference:'r'},{amountMinor:1.5,currency:'EUR',reference:'r'},{amountMinor:1,currency:'EURO',reference:'r'},{amountMinor:1,currency:'EUR',reference:''}])assert.equal((await f.call(staff,{action:'create',...b,requestKey:key()})).status,400,JSON.stringify(b));
 for(const sql of ['UPDATE payment_records SET amount_minor=1','DELETE FROM payment_provider_events'])assert.throws(()=>f.db.exec(sql),/append_only/);
 assert.throws(()=>f.db.exec('UPDATE payment_intents SET refunded_minor=999999'),/CHECK/);
 assert.deepEqual(f.other('b').list(),[]);
});
