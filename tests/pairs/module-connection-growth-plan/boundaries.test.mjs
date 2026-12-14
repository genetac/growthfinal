import {test} from 'node:test';
import assert from 'node:assert/strict';
import {moduleWorkspaceModel} from '../../../lib/module-workspace.ts';
import {buildBusinessGrowthPlan} from '../../../lib/business-growth-plan.ts';
import {buildWebsiteImplementationPlan} from '../../../lib/website-implementation-plan.ts';
import {uncollectedWebsite} from '../../../lib/website-plan-observation.ts';
import {exportWebsiteImplementationPlan} from '../../../lib/website-plan-export.ts';
import {connectionReview} from '../../../lib/module-connections.ts';

test('optional partners are not installed or selected; proposals do not claim measured outcomes or live automation',()=>{
 const model=moduleWorkspaceModel(['esign']);assert.ok(!model.selected.includes('online-intake'));
 const growth=buildBusinessGrowthPlan({category:'Business',goals:['marketing'],signals:[],selected:['crm','customer-retention','email-marketing'],existing:['crm'],delivery:'guide'});
 for(const journey of growth.journeys){assert.equal(journey.status,'proposed');assert.equal(journey.measurement.baseline,null);assert.equal(journey.measurement.target,null);assert.ok(journey.activation.some(s=>/missing adapters/.test(s)));}
 assert.match(growth.boundary,/cannot verify private CRM/);
 const crm=connectionReview(['crm','customer-retention']);assert.ok(crm.links.length);assert.ok(crm.links.every(c=>c.implementation==='review-required'));assert.match(crm.boundary,/No integration, message, campaign or live automation is activated/);
});

test('client reports stay separate from scan evidence and exports explain unknown metrics, scope and connection work safely',async()=>{
 const observation=await uncollectedWebsite('site.example','Collector unavailable');
 const input={businessName:'<script>alert(1)</script>',category:'Restaurant',goals:['bookings','marketing'],runtime:'node',direction:'rebuild',existingModuleIds:['crm','crm','unknown'],connectionDelivery:'assisted'};
 const plan=await buildWebsiteImplementationPlan(observation,input);
 assert.deepEqual(plan.growth.existingReported,['crm']);assert.equal(plan.review.score,null);
 const crm=plan.features.find(f=>f.id==='crm');assert.equal(crm.assessment.state,'not-checked');
 assert.equal(plan.growth.connections.delivery.id,'assisted');assert.ok(plan.growth.journeys.some(j=>j.id==='repeat'));
 const output=exportWebsiteImplementationPlan(plan);assert.ok(!output.includes('<script>alert'));assert.match(output,/Individual growth plan/);assert.match(output,/reported by the client, not verified/);assert.match(output,/Connection guidance and implementation/);assert.match(output,/Baseline and target need agreement/);assert.match(output,/Guided configuration/);
 const other=await buildWebsiteImplementationPlan(observation,{...input,connectionDelivery:'guide'});assert.notEqual(plan.version,other.version);
 const visibility=await buildWebsiteImplementationPlan(observation,{...input,direction:'visibility'});assert.ok(!visibility.recipe.solutions.includes('customer-retention'));assert.ok(visibility.growth.journeys.find(j=>j.id==='repeat').steps.some(s=>!s.inScope));
});
