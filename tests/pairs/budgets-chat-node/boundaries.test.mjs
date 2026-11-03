import test from 'node:test';
import assert from 'node:assert/strict';
import {WebChatStore} from '../../../client-runtime-adapters/modules/web-chat/store.ts';
import {api as chatApi} from '../../../client-runtime-adapters/modules/web-chat/api.ts';
import {packFixture,now,race} from '../../helpers/module-pack.mjs';

test('parallel reservations from several processes never exceed the monthly limit',async t=>{
 const url=new URL('../../../client-runtime-adapters/modules/ai-budgets/store.ts',import.meta.url).href;
 const {results,store}=await race(t,url,'AiBudgetsStore',s=>{s.setBudget('web-chat:ai',{currency:'EUR',monthlyLimitMinor:1000,alertBasisPoints:8000,paused:false},0);},
  [1,2,3,4,5].map(i=>({method:'reserve',args:['web-chat:ai',300,'r'+i,now]})));
 assert.equal(results.filter(r=>r.reservationId).length,3,JSON.stringify(results));assert.deepEqual(results.filter(r=>r.error).map(r=>r.error),['over_budget','over_budget']);
 assert.equal(store.status(now)[0].usedMinor,900);
});

test('no budget, paused budgets, ambiguous or disabled chat and staff configuration are refused; old questions are pruned',async t=>{
 const {AiBudgetsStore}=await import('../../../client-runtime-adapters/modules/ai-budgets/store.ts');const {DatabaseSync}=await import('node:sqlite');
 const b=new AiBudgetsStore(new DatabaseSync(':memory:'),'local');b.migrate();
 assert.throws(()=>b.reserve('web-chat:ai',1,'x',now),{code:'unavailable'},'no budget means the feature stays off');
 b.setBudget('web-chat:ai',{currency:'EUR',monthlyLimitMinor:100,alertBasisPoints:8000,paused:true},0);assert.throws(()=>b.reserve('web-chat:ai',1,'x',now),{code:'over_budget'});
 b.setBudget('web-chat:ai',{currency:'EUR',monthlyLimitMinor:100,alertBasisPoints:8000,paused:false},1);const r=b.reserve('web-chat:ai',50,'x',now);b.commit(r.reservationId,80,now);
 assert.equal(b.status(now)[0].usedMinor,80,'an overrun is counted, not hidden');assert.throws(()=>b.setBudget('web-chat:ai',{currency:'USD',monthlyLimitMinor:100,alertBasisPoints:0,paused:false},2),{code:'invalid_state'});
 assert.throws(()=>b.reserve('Bad Scope',1,'x',now),{code:'invalid_budget'});
 let clock=now;const f=packFixture(t,(db,x)=>new WebChatStore(db,x),chatApi,{clock:()=>clock}),owner=f.admin(),pub=f.pub();
 assert.equal((await f.call(pub,{action:'ask',question:'hi'})).status,404,'not configured');
 await f.ok(owner,{action:'save-settings',settings:{greeting:'Hi',disclosure:'Approved answers only.',noAnswer:'No approved answer.',enabled:true,retentionDays:1}});
 for(const [id,kw] of [['a',['delivery','order']],['b',['delivery','order']]])await f.ok(owner,{action:'save-entry',id,entry:{question:'Q '+id,answer:'A '+id,keywords:kw,language:'en',published:true},revision:0});
 assert.equal((await f.ok(pub,{action:'ask',question:'delivery order?'})).answered,false,'a tie between two answers is not answered');
 assert.equal((await f.call(f.admin({owner:false}),{action:'save-entry',id:'c',entry:{},revision:0})).status,403);
 assert.equal((await f.call(pub,{action:'save-entry',id:'c',entry:{},revision:0})).status,400,'owner commands are not public');
 clock=new Date(Date.parse(now)+2*86400000).toISOString();assert.deepEqual(await f.ok(owner,{action:'prune'}),{pruned:1});assert.deepEqual((await f.query(owner,'gaps')).body.questions,[]);
 await f.ok(owner,{action:'save-settings',settings:{greeting:'Hi',disclosure:'d',noAnswer:'n',enabled:false,retentionDays:1}});assert.equal((await f.call(pub,{action:'ask',question:'delivery'})).status,404);
});
