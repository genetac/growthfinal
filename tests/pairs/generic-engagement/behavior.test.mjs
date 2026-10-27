import test from 'node:test';import assert from 'node:assert/strict';import {load} from './load.mjs';
const {engagement:E,customers:C}=await load();
test('an existing restaurant setting keeps earning exactly as before',()=>{
 const cfg=E.normalizeEngagementConfig({enabled:true,pointsPerEuro:2,stampGoal:10,welcomeBonus:5});
 assert.equal(cfg.businessType,'restaurant');assert.equal(cfg.stampGoal,10);assert.equal(cfg.welcomeBonus,5);
 assert.deepEqual(E.computeAward(cfg,'purchase',23.9),{points:47,stamps:1});
 assert.deepEqual(E.computeAward(cfg,'visit',100),{points:0,stamps:0},'other activity types stay off for a restaurant');
});
test('each business type earns from its own activities',()=>{
 const on=t=>({...E.presetConfig(t,'lt'),enabled:true});
 assert.deepEqual(E.computeAward(on('beauty'),'booking',45),{points:10,stamps:1});
 assert.deepEqual(E.computeAward(on('fitness'),'visit',0),{points:2,stamps:1});
 assert.deepEqual(E.computeAward(on('fitness'),'membership',39),{points:50,stamps:0});
 assert.deepEqual(E.computeAward(on('trades'),'job',1250),{points:1250,stamps:0});
 assert.equal(E.BUSINESS_TYPES.every(t=>E.normalizeEngagementConfig(E.presetConfig(t,'en')).businessType===t),true);
 assert.equal(E.kindLabel('job','en'),'Completed job');assert.equal(E.businessTypeLabel('fitness','lt'),'Sporto klubas / studija');
});
test('profiles merge orders and recorded activities, and segments follow the business thresholds',()=>{
 const now=Date.parse('2026-10-27T12:00:00Z'),d=n=>new Date(now-n*86400000).toISOString();
 const orders=[{customerName:'Rasa',phone:'860000001',email:'rasa@example.invalid',type:'pickup',status:'done',total:20,createdAt:d(40)}];
 const acts=[{kind:'booking',name:'Rasa',email:'',phone:'+370 600 00001',amount:45,occurredAt:d(2),consent:false,userId:null},{kind:'visit',name:'Jonas',email:'jonas@example.invalid',phone:'',amount:0,occurredAt:d(20),consent:true,userId:'u2'}];
 const list=C.buildCustomers(orders,{u2:12},now,acts,E.PRESETS.fitness.segments);
 const rasa=list.find(c=>c.email==='rasa@example.invalid');
 assert.equal(rasa.orders,2,'the phone-only booking joins the e-mail profile');assert.deepEqual(rasa.activity,{purchase:1,booking:1});assert.equal(rasa.lastKind,'booking');assert.equal(rasa.spent,65);assert.equal(rasa.segment,'returning');
 const jonas=list.find(c=>c.email==='jonas@example.invalid');assert.equal(jonas.segment,'at-risk','20 days is at risk for a gym (10+)');assert.equal(jonas.points,12);assert.equal(jonas.consent,true);
 assert.deepEqual(C.filterCustomers(list,'','dormant').map(c=>c.name),['Jonas']);
 assert.equal(C.buildCustomers(orders,{},now,acts,E.PRESETS.restaurant.segments).find(c=>c.name==='Jonas').segment,'new','the same customer is still new for a restaurant (30+)');
});
test('activity references give a stable idempotency key',()=>{
 assert.equal(E.activitySourceRef('booking','  APT-1001 '),'booking:APT-1001');
 assert.notEqual(E.activitySourceRef('visit','A'),E.activitySourceRef('booking','A'));
});
