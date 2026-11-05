import test from 'node:test';
import assert from 'node:assert/strict';
import {CareStore} from '../../../src/care-store.mjs';
test('a once-passing observation becomes stale when no new evidence arrives',()=>{
 let now=Date.parse('2026-11-04T12:00:00Z');const s=new CareStore(':memory:',{clock:()=>now});try{
  s.createInstallation('t','new',{installationId:'site',name:'Site'});
  assert.equal(s.getCheckStatus('t','site','probe').status,'unknown');
  s.recordObservation('t','sample',{installationId:'site',checkId:'probe',sourceId:'monitor',result:'pass',observedAt:new Date(now).toISOString(),maxAgeSeconds:10,summary:'OK',actor:'probe'});
  assert.equal(s.getCheckStatus('t','site','probe').status,'pass');now+=10001;assert.equal(s.getCheckStatus('t','site','probe').status,'stale');
  assert.throws(()=>s.getCheckStatus('other','site','probe'),/unavailable/);
 }finally{s.close();}
});
