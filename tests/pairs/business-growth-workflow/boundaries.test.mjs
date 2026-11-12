import test from 'node:test';
import assert from 'node:assert/strict';
import {observeWebsiteUrl} from '../../../lib/website-plan-observation.ts';
import {buildWebsiteImplementationPlan} from '../../../lib/website-implementation-plan.ts';
import {exportWebsiteImplementationPlan} from '../../../lib/website-plan-export.ts';
import {websiteResearchContext} from '../../../lib/website-research-context.ts';
import {confirmResearchSelection} from '../../../lib/research-batch-confirmation.ts';
import {moduleDraftStorageKey} from '../../../lib/module-workspace.ts';
import {createJourneyDemo,submitDemoRequest,decideDemoRequest,editDemoContent,demoJourneyKinds} from '../../../lib/proposal-journey-demo.ts';
import {html,input,area,dossier} from './fixtures.mjs';
import {renderComponent} from './render.mjs';

test('restricted, stale and mismatched-host evidence cannot leak through the research handoff or derived briefs',()=>{
  const now=Date.parse('2026-11-09T12:00:00Z'),restricted=dossier();restricted.evidence.push({...restricted.evidence[0],id:'licensed-secret',provider:'semrush',value:'licensed private data'});
  const filtered=websiteResearchContext(restricted,now);assert.equal(filtered.withheld,1);assert.equal(filtered.keywords.length,0);assert.equal(filtered.articles.length,0);assert.ok(!JSON.stringify(filtered).includes('licensed private data'));assert.ok(!filtered.sources.some(row=>row.id==='licensed-secret'));
  const stale=dossier();stale.presentation.pages[0].observedAt='2020-01-01T00:00:00Z';stale.compilerBinding.status='requires-refresh';assert.equal(websiteResearchContext(stale,now).observation.pages.length,0);assert.equal(websiteResearchContext(stale,now).articles.length,0);
  const other=dossier();other.presentation.pages[0].finalUrl='https://other.example/';assert.equal(websiteResearchContext(other,now).observation.pages.length,0);
  assert.notEqual(moduleDraftStorageKey('business-a'),moduleDraftStorageKey('business-b'));assert.notEqual(moduleDraftStorageKey('','https://a.example'),moduleDraftStorageKey('','https://b.example'));
});
test('website scripts and unsafe links do not enter the example, and client exports escape input and hide archive paths',async()=>{
  let requests=0;const observation=await observeWebsiteUrl('garden.example',async()=>{requests++;return new Response(html.replace('</body>','<a href="javascript:alert(1)">Evil</a><h2>&lt;img src=x onerror=alert(1)&gt;</h2></body>'),{headers:{'content-type':'text/html'}});});
  assert.equal(requests,1);assert.ok(!JSON.stringify(observation.pages[0].structure).includes('tracker.example'));assert.ok(!observation.pages[0].structure.navigation.some(row=>row.label==='Evil'));
  const archive={...observation,kind:'zip',label:'site.zip',pages:observation.pages.map(page=>({...page,source:'private/source/index.html',checks:page.checks.map(check=>({...check,source:'private/source/index.html'}))}))};
  const plan=await buildWebsiteImplementationPlan(archive,{...input,businessName:'<script>alert(1)</script>'});const doc=exportWebsiteImplementationPlan(plan);
  assert.ok(!doc.includes('<script>alert'));assert.ok(!doc.includes('<img src=x'));assert.ok(!doc.includes('private/source/index.html'));assert.match(doc,/Archive page 1/);
  const rendered=renderComponent('proposal-journey-preview.tsx','ProposalJourneyPreview',{plan});assert.ok(!rendered.includes('<script>alert'));assert.ok(!rendered.includes('<img src=x'));assert.ok(!rendered.includes('javascript:alert'));assert.match(rendered,/&lt;script&gt;/);
});
test('batch confirmation rejects unknown/rejected/duplicate selections and stops after an uncertain acknowledgement',async()=>{
  let calls=0;const fail=async()=>{calls++;throw Error('should not run');};
  for(const ids of [[],['unknown'],['business-a','business-a']])await assert.rejects(()=>confirmResearchSelection(area(),ids,fail));assert.equal(calls,0);
  const seen=[];await assert.rejects(()=>confirmResearchSelection(area(),['business-a','business-b'],async body=>{seen.push(body.businessId);return {...area(),revision:4};}),/not acknowledged/);assert.deepEqual(seen,['business-a']);
  const partial=[];let state=area();await assert.rejects(()=>confirmResearchSelection(state,['business-a','business-b'],async body=>{if(body.businessId==='business-b')throw Error('temporary outage');state={...state,candidates:state.candidates.map(row=>row.id===body.businessId?{...row,decision:'confirmed'}:row)};return state;},(_,id)=>partial.push(id)),/outage/);assert.deepEqual(partial,['business-a']);
});
test('example decisions enforce role, state, revision, reason and selected capability boundaries',()=>{
  let state=createJourneyDemo('Heading','Description');state=submitDemoRequest(state,'booking','Friday','key-1',['booking']);
  assert.throws(()=>decideDemoRequest(state,'example-1','accepted','viewer',1),/viewer/);assert.throws(()=>decideDemoRequest(state,'example-1','accepted','staff',0),/changed/);assert.throws(()=>decideDemoRequest(state,'example-1','declined','staff',1),/reason/);
  assert.throws(()=>submitDemoRequest(state,'booking','Different','key-1',['booking']),/different/);assert.throws(()=>submitDemoRequest(state,'order','Order','key-2',['booking']),/supported/);
  assert.throws(()=>editDemoContent(state,'New','Text','staff',true),/owner/);assert.throws(()=>editDemoContent(state,'New','Text','owner',false),/Visual editor/);
  state=decideDemoRequest(state,'example-1','accepted','staff',1);assert.throws(()=>decideDemoRequest(state,'example-1','declined','owner',2,'No'),/already decided/);
  assert.deepEqual(demoJourneyKinds(['local-seo','content-program']),[]);
});
