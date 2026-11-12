import test from 'node:test';
import assert from 'node:assert/strict';
import {observeWebsiteUrl} from '../../../lib/website-plan-observation.ts';
import {buildWebsiteImplementationPlan} from '../../../lib/website-implementation-plan.ts';
import {exportWebsiteImplementationPlan} from '../../../lib/website-plan-export.ts';
import {demoJourneyKinds} from '../../../lib/proposal-journey-demo.ts';
import {html,input} from '../business-growth-workflow/fixtures.mjs';
test('an explicit enrichment choice retains the website while planning selected booking and ordering additions',async()=>{
  const observation=await observeWebsiteUrl('garden.example',async()=>new Response(html,{headers:{'content-type':'text/html'}}));
  const plan=await buildWebsiteImplementationPlan(observation,{...input,direction:'visibility',featureEnrichment:true});
  assert.equal(plan.implementationMode,'enrich-existing');assert.ok(plan.recipe.solutions.includes('table-reservations'));assert.ok(plan.recipe.solutions.includes('ecommerce'));assert.ok(plan.recipe.solutions.includes('local-seo'));assert.equal(plan.recipe.runtime,'node');
  assert.ok(demoJourneyKinds(plan.recipe.solutions).some(row=>row.kind==='order'));assert.match(exportWebsiteImplementationPlan(plan),/Retain the existing website/);
  assert.ok(plan.features.find(row=>row.id==='website').how.some(row=>row.includes('keep')));
});
