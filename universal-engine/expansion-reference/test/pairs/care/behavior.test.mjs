import test from 'node:test';
import assert from 'node:assert/strict';
import {CareStore} from '../../../src/care-store.mjs';

test('failure is assigned, worked, independently re-observed, verified, and reopened on recurrence',()=>{
 let now=Date.parse('2026-11-04T12:00:00Z');const store=new CareStore(':memory:',{clock:()=>now});
 try {
  const tenant='a',installationId='restaurant',checkId='scheduler';
  store.createInstallation(tenant,'create-installation',{installationId,name:'Demo'});
  const bad={installationId,checkId,sourceId:'heartbeat',result:'fail',observedAt:new Date(now).toISOString(),maxAgeSeconds:300,summary:'Heartbeat missing',actor:'collector'};
  const first=store.recordObservation(tenant,'first-observation',bad);assert.equal(first.finding.status,'new');
  assert.deepEqual(store.recordObservation(tenant,'first-observation',bad),first);
  store.assign(tenant,'assign',{installationId,checkId,assignee:'operator',actor:'manager'});
  store.startWork(tenant,'start',{installationId,checkId,actor:'operator'});
  store.requestVerification(tenant,'ready',{installationId,checkId,actor:'operator',remedy:'Restart test worker'});
  assert.throws(()=>store.verify(tenant,'early-verify',{installationId,checkId,observationId:first.observationId,actor:'reviewer'}),/fresh post-remedy/);
  now+=60000;const good=store.recordObservation(tenant,'second-observation',{...bad,result:'pass',observedAt:new Date(now).toISOString(),summary:'Heartbeat observed'});
  assert.equal(good.finding.status,'verification_pending');assert.equal(store.verify(tenant,'verify',{installationId,checkId,observationId:good.observationId,actor:'reviewer'}).status,'closed');
  now+=60000;const recurring=store.recordObservation(tenant,'third-observation',{...bad,observedAt:new Date(now).toISOString()});assert.equal(recurring.finding.status,'reopened');
  assert.equal(store.listObservations(tenant,installationId,checkId).length,3);assert.equal(store.listEvents(tenant,installationId).length,7);
 } finally {store.close();}
});
