import test from 'node:test';
import assert from 'node:assert/strict';
import {ModuleWorkspace} from '../../../src/module-workspace.mjs';
import {fixture} from '../../../fixtures/records.mjs';
const b={tenant:'a',installationId:'site',actor:'owner'};
test('tenant isolation, disabled modules, replay conflicts and stale revisions fail',()=>{
 const w=new ModuleWorkspace();try{
  w.createInstallation({...b,commandKey:'install',name:'Site'});w.configureModule({...b,commandKey:'enable',moduleId:'risk-register',enabled:true,expectedRevision:0});
  const input={...b,commandKey:'record',moduleId:'risk-register',record:fixture('risk-register'),expectedRevision:0};w.putRecord(input);
  assert.throws(()=>w.getRecord({...b,tenant:'other',moduleId:'risk-register',recordId:'sample'}),/unavailable/);
  assert.throws(()=>w.putRecord({...input,record:{...input.record,impact:5}}),/different payload/);
  assert.throws(()=>w.putRecord({...input,commandKey:'stale'}),/stale record revision/);
  w.configureModule({...b,commandKey:'disable',moduleId:'risk-register',enabled:false,expectedRevision:1});
  assert.throws(()=>w.putRecord(input),/disabled/);assert.throws(()=>w.getRecord({...b,moduleId:'risk-register',recordId:'sample'}),/disabled/);
 }finally{w.close();}
});
test('connections and unsupported completion cannot be faked through a record',()=>{
 const w=new ModuleWorkspace();try{
  w.createInstallation({...b,commandKey:'install',name:'Site'});w.configureModule({...b,commandKey:'enable-job',moduleId:'delivery-quality',enabled:true,expectedRevision:0});
  assert.throws(()=>w.putRecord({...b,commandKey:'bad-job',moduleId:'delivery-quality',expectedRevision:0,record:{...fixture('delivery-quality'),status:'complete'}}),/verified checkpoint/);
  assert.throws(()=>w.configureConnection({...b,commandKey:'bad-connect',moduleA:'delivery-quality',moduleB:'risk-register',enabled:true,expectedRevision:0}),/not declared/);
  w.configureModule({...b,commandKey:'enable-demand',moduleId:'demand-planning',enabled:true,expectedRevision:0});
  assert.throws(()=>w.putRecord({...b,commandKey:'bad-history',moduleId:'demand-planning',expectedRevision:0,record:{...fixture('demand-planning'),history:[1,'bad']}}),/history/);
 }finally{w.close();}
});
test('cash input rejects duplicate economic events, mixed currency and stale amounts',()=>{
 const w=new ModuleWorkspace();try{
  w.createInstallation({...b,commandKey:'install',name:'Site'});w.configureModule({...b,commandKey:'enable',moduleId:'cash-flow',enabled:true,expectedRevision:0});
  w.putRecord({...b,commandKey:'scenario',moduleId:'cash-flow',record:{scenarioId:'s',currency:'EUR',openingMinor:'100',asOf:'2026-11-01',horizon:'2026-12-01'},expectedRevision:0});
  const flow={id:'f',economicEventId:'economic',date:'2026-11-05',currency:'EUR',direction:'in',kind:'forecast',quality:'fresh',amountMinor:'50'};
  w.saveCashFlow({...b,commandKey:'flow',scenarioId:'s',flow,expectedRevision:0});
  assert.throws(()=>w.saveCashFlow({...b,commandKey:'dupe',scenarioId:'s',flow:{...flow,id:'second'},expectedRevision:0}),/UNIQUE/);
  assert.throws(()=>w.saveCashFlow({...b,commandKey:'usd',scenarioId:'s',flow:{...flow,id:'dollar',economicEventId:'another',currency:'USD'},expectedRevision:0}),/mixed currency/);
  w.saveCashFlow({...b,commandKey:'stale',scenarioId:'s',flow:{...flow,quality:'stale'},expectedRevision:1});assert.equal(w.preview({...b,moduleId:'cash-flow',recordId:'s'}).status,'incomplete');
  assert.throws(()=>w.putRecord({...b,commandKey:'currency-change',moduleId:'cash-flow',record:{scenarioId:'s',currency:'USD',openingMinor:'100',asOf:'2026-11-01',horizon:'2026-12-01'},expectedRevision:1}),/cannot change/);
 }finally{w.close();}
});
test('external order and policy revisions must move forward',()=>{
 const w=new ModuleWorkspace();try{
  w.createInstallation({...b,commandKey:'install',name:'Site'});for(const moduleId of ['order-operations','policy-register'])w.configureModule({...b,commandKey:`enable-${moduleId}`,moduleId,enabled:true,expectedRevision:0});
  for(const moduleId of ['order-operations','policy-register']){const record=fixture(moduleId);w.putRecord({...b,commandKey:`put-${moduleId}`,moduleId,record,expectedRevision:0});assert.throws(()=>w.putRecord({...b,commandKey:`update-${moduleId}`,moduleId,record,expectedRevision:1}),/revision must advance/);}
  assert.throws(()=>w.putRecord({...b,commandKey:'change-source',moduleId:'order-operations',record:{...fixture('order-operations'),sourceSystem:'different',sourceRevision:2},expectedRevision:1}),/source system cannot change/);
 }finally{w.close();}
});
