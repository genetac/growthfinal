import test from 'node:test';
import assert from 'node:assert/strict';
import {harness} from '../../../fixtures/workflow-harness.mjs';
import {PrivacyService} from '../../../src/privacy-service.mjs';
test('registered records export by section and erasure removes evidence, workflows and replayable personal responses',()=>{
 const h=harness('goals-feedback');try{h.run();const p=new PrivacyService(h.w);p.registerSubject({...h.command(),...h.scope,subjectRef:'person1'});const index=p.exportSubject({...h.scope,subjectRef:'person1',limit:1});assert.equal(index.items.length,1);let total=0,cursor=0;for(;;){const page=p.exportRecord({...h.scope,section:'evidence',after:cursor,limit:1});total+=page.items.length;if(!page.next)break;cursor=page.next;}assert.ok(total>=4);assert.equal(p.exportRecord({...h.scope,section:'workflow'}).items[0].state,'complete');
  const result=p.eraseSubject({...h.command(),...h.scope,subjectRef:'person1',requestRef:'privacy-review-1',expectedRecords:index.items});assert.equal(result.erasedRecords,1);for(const table of ['mw_records','mw_workflows','mw_workflow_events','mw_evidence','mw_subjects'])assert.equal(h.w.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n,0,table);assert.equal(h.w.db.prepare('SELECT COUNT(*) AS n FROM mw_tombstones').get().n,1);assert.equal(p.exportSubject({...h.scope,subjectRef:'person1'}).items.length,0);
  assert.ok(h.w.db.prepare('SELECT COUNT(*) AS n FROM mw_commands WHERE replayable=0').get().n>4);assert.throws(()=>h.w.putRecord({...h.command(),...h.scope,record:{goalId:'sample',ownerId:'owner',title:'Recreated',reviewDate:'2026-11-20'},expectedRevision:0}),/erased/);
 }finally{h.w.close();}
});
test('privacy exports continue to work for disabled modules without enabling them',()=>{const h=harness('cash-flow');try{const p=new PrivacyService(h.w);p.registerSubject({...h.command(),...h.scope,subjectRef:'person1'});h.w.configureModule({...h.command(),moduleId:'cash-flow',enabled:false,expectedRevision:1});assert.equal(p.exportRecord({...h.scope,section:'source'}).items[0].record.currency,'EUR');assert.equal(p.exportSubject({...h.scope,subjectRef:'person1'}).items.length,1);}finally{h.w.close();}});
