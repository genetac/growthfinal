import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildWebsiteImplementationPlan} from '../../../lib/website-implementation-plan.ts';
import {observeWebsiteUrl,observeWebsiteZip} from '../../../lib/website-plan-observation.ts';
import {exportWebsiteImplementationPlan} from '../../../lib/website-plan-export.ts';
import {makeZip,pageMarkup} from '../website-implementation-plan/fixtures.mjs';

test('website HTML cannot assert a missing Maps link and the optional search link stays on Google Maps',async()=>{
  const source=await observeWebsiteUrl('fixture.example',async()=>new Response(pageMarkup,{
    headers:{'content-type':'text/html; charset=utf-8'},
  }));
  const input={businessName:'<script>alert(1)</script>',location:'" onfocus="alert(2)',
    direction:'visibility',goals:[],runtime:'php'};
  const unknown=await buildWebsiteImplementationPlan(source,input);
  assert.equal(unknown.maps.status,'unverified');
  assert.match(unknown.maps.finding,/awaits verification/);
  assert.equal(unknown.recipe.runtime,null);
  const link=new URL(unknown.maps.searchUrl);
  assert.equal(link.origin,'https://www.google.com');
  assert.equal(link.pathname,'/maps/search/');
  assert.equal(link.searchParams.get('query'),'<script>alert(1)</script> " onfocus="alert(2)');
  const html=exportWebsiteImplementationPlan(unknown);
  assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html,/<script| onfocus="/);
  const reported=await buildWebsiteImplementationPlan(source,{...input,mapsWebsiteReportedMissing:true});
  assert.notEqual(unknown.version,reported.version);
  assert.equal(unknown.version,(await buildWebsiteImplementationPlan(source,input)).version);
});

test('ZIPs retain the integration workflow and PHP remains an explicit rebuild target',async()=>{
  const input={businessName:'Example store',direction:'rebuild',goals:['sales'],runtime:'php',mapsWebsiteReportedMissing:true};
  const zip=await observeWebsiteZip(makeZip([{path:'site/index.html',content:pageMarkup}]),'site.zip');
  const archivePlan=await buildWebsiteImplementationPlan(zip,input);
  assert.equal(archivePlan.direction,undefined);
  assert.equal(archivePlan.maps,null);
  assert.equal(archivePlan.recipe.runtime,'php');
  assert.ok(archivePlan.recipe.solutions.includes('ecommerce'));
  const page=await observeWebsiteUrl('fixture.example',async()=>new Response(pageMarkup,{
    headers:{'content-type':'text/html; charset=utf-8'},
  }));
  const rebuild=await buildWebsiteImplementationPlan(page,input);
  assert.equal(rebuild.recipe.runtime,'php');
  assert.ok(rebuild.recipe.blockers.some(item=>item.includes('PHP-compatible checkout')));
});
