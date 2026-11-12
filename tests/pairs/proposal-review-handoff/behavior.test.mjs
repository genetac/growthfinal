import test from 'node:test';
import assert from 'node:assert/strict';
import {observeWebsiteUrl} from '../../../lib/website-plan-observation.ts';
import {buildWebsiteImplementationPlan} from '../../../lib/website-implementation-plan.ts';
import {reviewWebsiteProposal,moduleReviewDraft} from '../../../lib/proposal-review-handoff.ts';
import {html,input} from '../business-growth-workflow/fixtures.mjs';

test('switching between the two generated proposals hands the matching version and scope to the map',async()=>{
  const observation=await observeWebsiteUrl('garden.example',async()=>new Response(html,{headers:{'content-type':'text/html'}}));
  const plans=await Promise.all(['visibility','rebuild'].map(direction=>buildWebsiteImplementationPlan(observation,{...input,direction})));
  const seen=[];
  for(const direction of ['rebuild','visibility','rebuild']){
    const displayed=reviewWebsiteProposal(plans,direction,plan=>seen.push(plan));
    assert.equal(seen.at(-1),displayed);
    assert.equal(displayed.direction.id,direction);
  }
  assert.notEqual(seen[0].version,seen[1].version);
  assert.equal(seen[0].implementationMode,'rebuild');
  assert.equal(seen[1].implementationMode,'visibility-only');
});

test('a changed PHP review target and selected scope survive the exported module draft',async()=>{
  const observation=await observeWebsiteUrl('garden.example',async()=>new Response(html,{headers:{'content-type':'text/html'}}));
  const plan=await buildWebsiteImplementationPlan(observation,{...input,direction:'visibility',featureEnrichment:true});
  const draft=JSON.parse(JSON.stringify(moduleReviewDraft(['crm','online-intake','crm'],'php','guide',plan)));
  assert.equal(draft.runtime,'php');
  assert.deepEqual(new Set(draft.requested),new Set(['crm','online-intake']));
  assert.ok(draft.connections.every(row=>draft.selected.includes(row.from)&&draft.selected.includes(row.to)));
  assert.equal(draft.scanVersion,plan.version);
  assert.equal(draft.proposalDirection,'visibility');
  assert.equal(draft.implementationMode,'enrich-existing');
  assert.deepEqual(draft.assessmentSuggested,plan.recipe.solutions);
  assert.match(draft.boundary,/original assessment/);
  assert.equal(plan.recipe.runtime,'node'); // Review preference does not rewrite source evidence.
});
