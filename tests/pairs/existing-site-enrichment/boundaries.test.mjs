import test from 'node:test';
import assert from 'node:assert/strict';
import {uncollectedWebsite} from '../../../lib/website-plan-observation.ts';
import {buildWebsiteImplementationPlan} from '../../../lib/website-implementation-plan.ts';
import {input} from '../business-growth-workflow/fixtures.mjs';
test('feature enrichment is explicit, versioned and never fabricates successful installation or missing private features',async()=>{
  const observation=await uncollectedWebsite('garden.example','Collector unavailable');
  const plain=await buildWebsiteImplementationPlan(observation,{...input,direction:'visibility'}),enriched=await buildWebsiteImplementationPlan(observation,{...input,direction:'visibility',featureEnrichment:true});
  assert.equal(plain.implementationMode,'visibility-only');assert.equal(plain.recipe.runtime,null);assert.ok(!plain.recipe.solutions.includes('ecommerce'));assert.notEqual(plain.version,enriched.version);
  assert.equal(enriched.review.score,null);assert.equal(enriched.features.find(row=>row.id==='ecommerce').assessment.state,'not-checked');assert.ok(enriched.growth.journeys.every(row=>row.status==='proposed'));
  const rebuilt=await buildWebsiteImplementationPlan(observation,{...input,featureEnrichment:true});assert.equal(rebuilt.implementationMode,'rebuild');
});
