import test from 'node:test';
import assert from 'node:assert/strict';
import {harness} from '../../../fixtures/workflow-harness.mjs';
import {PrivacyService} from '../../../src/privacy-service.mjs';
test('a retention hold or changed review set blocks the entire erasure transaction',()=>{const h=harness('cash-flow');try{const p=new PrivacyService(h.w);p.registerSubject({...h.command(),...h.scope,subjectRef:'person1'});p.setRetentionHold({...h.command(),...h.scope,until:'2026-12-01T00:00:00Z',reasonRef:'statutory-review-ref',expectedRevision:0});const expected=p.exportSubject({...h.scope,subjectRef:'person1'}).items;
 assert.throws(()=>p.eraseSubject({...h.command(),...h.scope,subjectRef:'person1',requestRef:'r1',expectedRecords:[{moduleId:'cash-flow',recordId:'sample',revision:2}]}),/review set changed/);
 assert.throws(()=>p.eraseSubject({...h.command(),...h.scope,subjectRef:'person1',requestRef:'r2',expectedRecords:expected}),/retention hold/);assert.equal(h.w.getRecord(h.scope).id,'sample');assert.equal(h.w.db.prepare('SELECT COUNT(*) AS n FROM mw_tombstones').get().n,0);
 }finally{h.w.close();}});
test('a journal from another installation instance or a modified journal cannot be applied',()=>{const h=harness('cash-flow'),other=harness('cash-flow');try{const p=new PrivacyService(h.w),journal=p.exportErasureJournal();assert.throws(()=>new PrivacyService(other.w).applyErasureJournal(journal,{minimumSequence:0}),/instance/);journal.body.sequence=99;assert.throws(()=>p.applyErasureJournal(journal,{minimumSequence:0}),/signature/);}finally{h.w.close();other.w.close();}});
