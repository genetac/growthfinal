import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewWebsiteProposal,moduleReviewDraft} from '../../../lib/proposal-review-handoff.ts';

test('missing or unprepared directions never announce an unrelated saved proposal',()=>{
  let calls=0;
  const receive=()=>calls++;
  assert.equal(reviewWebsiteProposal([],'rebuild',receive),undefined);
  assert.equal(reviewWebsiteProposal([{direction:{id:'visibility'}}],'rebuild',receive),undefined);
  assert.equal(calls,0);
});

test('a standalone module draft has no implied scan and refuses unsupported review choices',()=>{
  const draft=moduleReviewDraft(['crm','invalid-capability'],'node','guide',null);
  assert.equal(draft.scanVersion,null);
  assert.equal(draft.growth,null);
  assert.equal(draft.proposalDirection,null);
  assert.deepEqual(draft.assessmentSuggested,[]);
  assert.ok(!draft.selected.includes('invalid-capability'));
  assert.throws(()=>moduleReviewDraft([],'unsupported','guide',null),/runtime/);
  assert.throws(()=>moduleReviewDraft([],'php','unsupported',null),/connection scope/);
});
