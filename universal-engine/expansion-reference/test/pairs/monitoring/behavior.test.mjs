import test from 'node:test';
import assert from 'node:assert/strict';
import {harness} from '../../../fixtures/workflow-harness.mjs';
import {MonitorService} from '../../../src/monitor-service.mjs';
const config=h=>({...h.command(),...h.scope,monitorId:'reserve',enabled:true,rule:{kind:'cash_reserve',floorMinor:'20000'},intervalMinutes:1,freshnessMinutes:10,dueAt:new Date(h.now()).toISOString(),expectedRevision:0});
test('durable monitoring raises a finding, requires independent re-verification and reopens a recurrence',()=>{
 const h=harness('cash-flow');try{const m=new MonitorService(h.w);m.configureMonitor(config(h));assert.equal(m.runDue().results[0].result,'fail');m.requestFindingVerification({...h.command(),monitorId:'reserve',expectedRevision:1});h.setNow(h.now()+60000);h.w.putRecord({...h.command(),moduleId:'cash-flow',record:{...h.w.getRecord(h.scope).record,openingMinor:'30000'},expectedRevision:1});assert.equal(m.runDue().results[0].result,'pass');assert.equal(m.getMonitor({...h.scope,monitorId:'reserve'}).finding.state,'verification_pending');assert.equal(m.verifyFinding({...h.command('reviewer'),monitorId:'reserve',expectedRevision:2}).finding.state,'closed');
  h.setNow(h.now()+60000);h.w.putRecord({...h.command(),moduleId:'cash-flow',record:{...h.w.getRecord(h.scope).record,openingMinor:'10000'},expectedRevision:2});assert.equal(m.runDue().results[0].findingState,'reopened');assert.equal(m.runDue().evaluated,0,'one evaluation per due instant');assert.ok(m.listMonitorEvents({...h.scope,monitorId:'reserve'}).items.length>=5);
 }finally{h.w.close();}
});
