import test from 'node:test';
import assert from 'node:assert/strict';
import {observeWebsiteUrl} from '../../../lib/website-plan-observation.ts';
import {buildWebsiteImplementationPlan} from '../../../lib/website-implementation-plan.ts';
import {exportWebsiteImplementationPlan} from '../../../lib/website-plan-export.ts';
import {websiteResearchContext} from '../../../lib/website-research-context.ts';
import {confirmResearchSelection} from '../../../lib/research-batch-confirmation.ts';
import {createJourneyDemo,demoJourneyKinds,submitDemoRequest,decideDemoRequest,editDemoContent} from '../../../lib/proposal-journey-demo.ts';
import {html,input,area,dossier} from './fixtures.mjs';
import {renderComponent} from './render.mjs';

test('a website and supplied business facts produce local queries, page groups, briefs and selected journeys with attribution',async()=>{
  const observation=await observeWebsiteUrl('garden.example',async()=>new Response(html,{headers:{'content-type':'text/html'}}));
  const plan=await buildWebsiteImplementationPlan(observation,input);
  assert.equal(plan.research.pages[0].structure.title,'Sample Garden · Restaurant');
  assert.equal(plan.research.pages[0].structure.headings[1].text,'Private events');
  assert.ok(plan.research.keywords.some(row=>row.keyword.includes('kaunas')));assert.ok(plan.research.keywords.some(row=>row.source==='business-input'));
  assert.ok(plan.research.architecture.length>0);assert.ok(plan.research.articles.length>0);
  assert.ok(plan.research.keywords.every(row=>row.searchVolume===null&&row.currentPosition===null));
  assert.ok(demoJourneyKinds(plan.recipe.solutions).some(row=>row.kind==='booking'));
  assert.ok(demoJourneyKinds(plan.recipe.solutions).some(row=>row.kind==='order'));
  const doc=exportWebsiteImplementationPlan(plan);assert.match(doc,/Reduce missed bookings/);assert.match(doc,/Private events/);assert.match(doc,/Keyword opportunities/);assert.match(doc,/Internal links/);
  const preview=renderComponent('proposal-journey-preview.tsx','ProposalJourneyPreview',{plan,onInspect:()=>{}});
  assert.match(preview,/Lunch in our garden/);assert.match(preview,/Staff admin example/);assert.match(preview,/Booking request/);assert.match(preview,/Order request/);assert.match(preview,/no real booking/);
  const review=renderComponent('website-research-review.tsx','WebsiteResearchReview',{research:plan.research});assert.match(review,/Reduce missed bookings/);assert.match(review,/Keyword opportunities/);assert.match(review,/Volume and current position are not measured/);
  const edited=await buildWebsiteImplementationPlan(observation,{...input,brief:{...input.brief,constraints:'New host approved'}});assert.notEqual(edited.version,plan.version);
});
test('confirmed saved research keeps its business/evidence binding and reuses analyzer page results without a new request',()=>{
  const context=websiteResearchContext(dossier(),Date.parse('2026-11-09T12:00:00Z'));
  assert.equal(context.businessId,'business-a');assert.equal(context.evidenceHash,'evidence-a');assert.equal(context.confirmed,true);assert.equal(context.observation.pages.length,1);assert.equal(context.keywords.length,1);assert.equal(context.articles.length,1);assert.equal(context.withheld,0);assert.match(context.observation.scope,/No new crawl/);
});
test('an explicit subset of an area search confirms each business separately and leaves the others untouched',async()=>{
  const before=area(),calls=[],saved=[];let state=structuredClone(before);
  const result=await confirmResearchSelection(before,['business-a','business-c'],async body=>{calls.push(body);state={...state,candidates:state.candidates.map(row=>row.id===body.businessId?{...row,decision:'confirmed'}:row)};return state;},(_,id)=>saved.push(id));
  assert.deepEqual(saved,['business-a','business-c']);assert.equal(result.request.candidates[1].decision,'pending');assert.deepEqual(calls.map(row=>row.revision),[3,3]);assert.deepEqual(before.candidates.map(row=>row.decision),['pending','pending','pending']);
});
test('the isolated example handles customer request, staff acceptance/decline and owner editing without live effects',()=>{
  let state=createJourneyDemo('Original heading','Original description');
  state=submitDemoRequest(state,'booking','Friday · two guests','key-1',['booking']);assert.equal(state.requests[0].status,'pending');
  assert.equal(submitDemoRequest(state,'booking','Friday · two guests','key-1',['booking']),state);
  state=decideDemoRequest(state,'example-1','accepted','staff',1);assert.equal(state.requests[0].status,'accepted');assert.equal(state.requests[0].history.length,2);
  state=submitDemoRequest(state,'booking','Saturday · four guests','key-2',['booking']);state=decideDemoRequest(state,'example-2','declined','owner',1,'No availability');assert.equal(state.requests[1].reason,'No availability');
  state=editDemoContent(state,'New heading','New description','owner',true);assert.equal(state.title,'New heading');assert.equal(state.contentRevision,1);
});
