import test from 'node:test';import assert from 'node:assert/strict';import {load} from './load.mjs';
const {engagement:E,customers:C}=await load();
test('saved settings are clamped and cleaned instead of trusted',()=>{
 const cfg=E.normalizeEngagementConfig({schema:2,enabled:'yes',businessType:'casino',language:'de',stampGoal:-4,welcomeBonus:1e9,programName:'\u0000'.repeat(5),voucherPrefix:'a',rules:{purchase:{enabled:true,pointsPerUnit:999,pointsFlat:-5,stamps:50}},segments:{atRiskDays:60,lapsedDays:10}});
 assert.equal(cfg.enabled,false,'only a real boolean enables the programme');assert.equal(cfg.businessType,'restaurant');assert.equal(cfg.language,'lt');
 assert.equal(cfg.stampGoal,1);assert.equal(cfg.welcomeBonus,10000);assert.equal(cfg.programName,'Lojalumo programa');assert.equal(cfg.voucherPrefix,'REWARD');
 assert.deepEqual(cfg.rules.purchase,{enabled:true,pointsPerUnit:100,pointsFlat:0,stamps:10});
 assert.equal(cfg.segments.lapsedDays>cfg.segments.atRiskDays,true,'lapsed always comes after at risk');
});
test('nothing is earned when the programme or rule is off, and awards are bounded',()=>{
 const cfg={...E.presetConfig('general','en'),enabled:false};assert.deepEqual(E.computeAward(cfg,'purchase',100),{points:0,stamps:0});
 const on={...cfg,enabled:true};assert.deepEqual(E.computeAward(on,'booking',100),{points:0,stamps:0});
 assert.equal(E.computeAward(on,'purchase',1e12).points,100000);assert.equal(E.computeAward(on,'purchase',-50).points,0);assert.equal(E.computeAward(on,'purchase',NaN).points,0);
});
test('healthcare starts with incentives off and explains why',()=>{
 const cfg={...E.presetConfig('health','lt'),enabled:true};
 assert.equal(E.ACTIVITY_KINDS.every(k=>!cfg.rules[k].enabled),true);assert.match(E.presetNote('health','en'),/restricted/);
});
test('invalid references and contacts are rejected; non-Lithuanian numbers are not rewritten as Lithuanian',()=>{
 assert.throws(()=>E.activitySourceRef('visit','   '));
 assert.equal(E.isActivityKind('haircut'),false);assert.equal(E.voucherPrefix('Žalia studija!'),'ZALIASTU');
 assert.equal(C.customerKey({email:'not-an-email',phone:''}),'p:');
 assert.equal(C.normalizePhone('860000001'),'37060000001');assert.equal(C.normalizePhone('0612345678','33'),'33612345678');assert.equal(C.normalizePhone('860000001','49'),'860000001');
 assert.deepEqual(C.buildCustomers([],{},Date.now(),[{kind:'visit',name:'',email:'',phone:'',amount:0,occurredAt:new Date().toISOString(),consent:false,userId:null}]),[],'a record without contact never becomes a profile');
});
