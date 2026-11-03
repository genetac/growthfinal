import test from 'node:test';
import assert from 'node:assert/strict';
import {AiBudgetsStore} from '../../../client-runtime-adapters/modules/ai-budgets/store.ts';
import {api as budgetApi} from '../../../client-runtime-adapters/modules/ai-budgets/api.ts';
import {WebChatStore} from '../../../client-runtime-adapters/modules/web-chat/store.ts';
import {api as chatApi} from '../../../client-runtime-adapters/modules/web-chat/api.ts';
import {packFixture,key,now} from '../../helpers/module-pack.mjs';

test('a budget reserves before spending, commits actual cost, releases unused holds and accepts an owner override',async t=>{
 let clock=now;const f=packFixture(t,(db,x)=>new AiBudgetsStore(db,x),budgetApi,{clock:()=>clock}),owner=f.admin(),s=f.store;
 await f.ok(owner,{action:'set-budget',scope:'web-chat:ai',budget:{currency:'EUR',monthlyLimitMinor:1000,alertBasisPoints:8000,paused:false},revision:0});
 const a=s.reserve('web-chat:ai',400,'answer 1',now);assert.equal(a.remainingMinor,600);
 assert.deepEqual(s.commit(a.reservationId,350,now),{state:'committed',changed:true,overReservation:false});
 const b=s.reserve('web-chat:ai',500,'answer 2',now);s.release(b.reservationId,now);
 const c=s.reserve('web-chat:ai',300,'answer 3',now,5);clock=new Date(Date.parse(now)+6*60000).toISOString();
 let st=(await f.query(owner,'status')).body.budgets[0];assert.deepEqual([st.usedMinor,st.remainingMinor,st.alert],[350,650,false],'an expired hold is released');
 s.reserve('web-chat:ai',500,'answer 4',clock);st=(await f.query(owner,'status')).body.budgets[0];assert.equal(st.alert,true,'alert at 80%');
 await f.ok(owner,{action:'override',scope:'web-chat:ai',extraMinor:500,reason:'Busy launch week'});
 assert.ok(s.reserve('web-chat:ai',400,'answer 5',clock).reservationId);
 const h=(await f.query(owner,'history',{scope:'web-chat:ai'})).body;assert.equal(h.overrides[0].reason,'Busy launch week');void c;
});

test('the chat answers only from approved entries with the source, logs gaps and hands unclear questions to a person',async t=>{
 const f=packFixture(t,(db,x)=>new WebChatStore(db,x),chatApi),owner=f.admin(),pub=f.pub();
 await f.ok(owner,{action:'save-settings',settings:{greeting:'Hi!',disclosure:'Answers come from information approved by the business.',noAnswer:'I do not have an approved answer for that.',enabled:true,retentionDays:30}});
 await f.ok(owner,{action:'save-entry',id:'parking',entry:{question:'Where can I park?',answer:'Free parking behind the building.',keywords:['parking','car','park'],language:'en',published:true},revision:0});
 await f.ok(owner,{action:'save-entry',id:'hours',entry:{question:'When are you open?',answer:'Mon–Fri 9–18.',keywords:['open','hours','opening'],language:'en',published:true},revision:0});
 await f.ok(owner,{action:'save-entry',id:'draft',entry:{question:'Do you sell gift cards?',answer:'Not yet decided',keywords:['gift','card'],language:'en',published:false},revision:0});
 const r=await f.ok(pub,{action:'ask',question:'Is there parking for my car?'});assert.deepEqual([r.answered,r.answer,r.source.id],[true,'Free parking behind the building.','parking']);assert.match(r.disclosure,/approved/);
 const g=await f.ok(pub,{action:'ask',question:'Do you sell gift cards?'});assert.equal(g.answered,false,'unpublished entries are never used');assert.equal(g.offerHuman,true);
 const e=await f.ok(pub,{action:'escalate',question:'Do you sell gift cards?',email:'ada@example.test',key:key()});
 assert.equal((await f.query(owner,'item',{id:e.id})).body.item.data.email,'ada@example.test');
 const gaps=(await f.query(owner,'gaps')).body;assert.deepEqual(gaps.questions.map(q=>q.question),['Do you sell gift cards?']);assert.deepEqual(gaps.stats,{questions:2,answered:1,unanswered:1});
 assert.equal((await f.ok(pub,{action:'ask',question:'When do you open on Monday?'})).source.id,'hours');
});
