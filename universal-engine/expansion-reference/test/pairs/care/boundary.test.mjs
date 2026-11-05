import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CareStore} from '../../../src/care-store.mjs';

test('tenant separation, idempotency conflict, stale pass and out-of-order data',()=>{
 let now=Date.parse('2026-11-04T12:00:00Z');const s=new CareStore(':memory:',{clock:()=>now});
 try {
  s.createInstallation('a','create',{installationId:'site',name:'Site A'});
  assert.throws(()=>s.getFinding('b','site','health'),/unavailable/);
  assert.throws(()=>s.createInstallation('a','create',{installationId:'site',name:'Different'}),/different payload/);
  const o={installationId:'site',checkId:'health',sourceId:'probe',result:'pass',observedAt:new Date(now-120000).toISOString(),maxAgeSeconds:30,summary:'Old sample',actor:'collector'};
  assert.equal(s.recordObservation('a','stale',o).effective,'stale');
  assert.throws(()=>s.recordObservation('a','old-again',{...o,observedAt:new Date(now-180000).toISOString()}),/newer/);
  assert.throws(()=>s.recordObservation('a','future',{...o,observedAt:new Date(now+1000).toISOString()}),/future/);
  assert.equal(s.listObservations('a','site','health').length,1);
 }finally{s.close();}
});
test('two database connections cannot claim the same event; expired send becomes uncertain',()=>{
 let now=Date.parse('2026-11-04T12:00:00Z');const dir=mkdtempSync(join(tmpdir(),'growth-care-'));const path=join(dir,'review.sqlite');const a=new CareStore(path,{clock:()=>now});const b=new CareStore(path,{clock:()=>now});
 try{
  a.createInstallation('tenant','new',{installationId:'site',name:'Demo'});
  a.recordObservation('tenant','obs',{installationId:'site',checkId:'job',sourceId:'probe',result:'fail',observedAt:new Date(now).toISOString(),maxAgeSeconds:10,summary:'Failed',actor:'collector'});
  const event=a.listEvents('tenant','site')[0];const claim=a.claimEvent('tenant',event.id,{leaseMs:100});assert.ok(claim);assert.equal(b.claimEvent('tenant',event.id),null);
  now+=101;assert.equal(b.expireLeases('tenant').uncertain,1);assert.equal(a.claimEvent('tenant',event.id),null);assert.throws(()=>a.markEventResult('tenant',event.id,claim.leaseToken,'confirmed'),/expired lease/);
  assert.equal(a.listEvents('tenant','site')[0].delivery_state,'uncertain');
 }finally{a.close();b.close();rmSync(dir,{recursive:true,force:true});}
});
