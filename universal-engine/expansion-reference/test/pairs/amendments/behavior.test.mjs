import test from 'node:test';
import assert from 'node:assert/strict';
import {harness} from '../../../fixtures/workflow-harness.mjs';
import {candidateIds} from '../../../fixtures/records.mjs';
import {stories} from '../../../fixtures/workflow-stories.mjs';
import {AmendmentStore} from '../../../src/amendment-store.mjs';
for(const id of candidateIds)test(`${id}: independent correction preserves the old source/workflow and starts a fresh generation`,()=>{
 const h=harness(id);try{h.start();const m=new AmendmentStore(h.w),record={...h.w.getRecord(h.scope).record};if(id==='order-operations')record.sourceRevision++;if(id==='policy-register')record.revision++;
 const a={...h.command(),...h.scope,amendmentId:'correction',expectedRevision:0,expectedSourceRevision:1,expectedWorkflowRevision:1,record,config:stories[id].config,reason:'Reviewed source/config correction'};m.proposeAmendment(a);
 const approved=m.approveAmendment({...h.command('reviewer'),...h.scope,amendmentId:'correction',expectedRevision:1,evidenceIds:[h.evidence('approval')]});assert.equal(approved.record.revision,2);assert.equal(approved.workflow.revision,2);assert.equal(approved.workflow.generationActionCount,0);assert.deepEqual(approved.workflow.appliedEvidence,[]);assert.equal(approved.amendment.state,'applied');const history=h.w.listRecordHistory(h.scope);assert.equal(history.items[0].record.revision,1);assert.equal(history.items[0].workflow.sourceRecordRevision,1);assert.equal(h.f.listWorkflowEvents(h.scope).items.at(-1).action,'source-amended');
 }finally{h.w.close();}
});
