import {test} from 'node:test';
import assert from 'node:assert/strict';
import {observeWebsiteUrl,observeWebsiteZip} from '../../../lib/website-plan-observation.ts';
import {buildWebsiteImplementationPlan} from '../../../lib/website-implementation-plan.ts';
import {makeZip} from '../website-implementation-plan/fixtures.mjs';

const complete=`<!doctype html><html lang="en"><head><title>Example</title><meta name="description" content="Example description"><meta name="viewport" content="width=device-width"><link rel="canonical" href="https://site.example/"><script type="application/ld+json">{}</script></head><body><h1>Example</h1><a href="/contact">Contact</a><a href="https://external.example">External</a><a href="/staff?token=private">Private</a></body></html>`;
test('the URL assessment collects bounded same-site pages and turns failures into concrete work',async()=>{
  const calls=[];
  const observation=await observeWebsiteUrl('site.example',async url=>{calls.push(url);return new Response(calls.length===1?complete:'<html><title>Contact</title><h1>Contact</h1><img src="photo.jpg"><form action="/send"></form></html>',{headers:{'content-type':'text/html'}});},undefined,{maxPages:4});
  assert.deepEqual(calls,['https://site.example/','https://site.example/contact']);
  const plan=await buildWebsiteImplementationPlan(observation,{businessName:'Example',goals:[],runtime:'auto'});
  assert.equal(plan.review.pages,2);assert.ok(plan.review.score>0&&plan.review.score<100);
  const access=plan.features.find(row=>row.id==='accessibility');
  assert.equal(access.assessment.state,'needs-improvement');
  assert.ok(access.how.some(row=>row.includes('Image text alternatives')&&row.includes('https://site.example/contact')));
  assert.equal(plan.features.find(row=>row.id==='accounting').assessment.state,'not-checked');
  assert.equal(plan.features.find(row=>row.id==='accounting').selected,false);
});

test('ZIP assessment recognizes declared and source modules plus multiple static page gaps',async()=>{
  const observation=await observeWebsiteZip(makeZip([
    {path:'site/index.html',content:complete,method:8},
    {path:'site/contact.html',content:'<html><h1>Contact</h1></html>',method:8},
    {path:'site/growth-client.manifest.json',content:JSON.stringify({enabledModules:['content','media','seo','classes','inventory']})},
    {path:'site/src/lib/growth-reputation-store.ts'},
    {path:'site/app/api/reservations/route.ts'},
    {path:'site/app/api/menu/items/route.ts'},
  ]),'example.zip');
  assert.equal(observation.pages.length,2);
  const plan=await buildWebsiteImplementationPlan(observation,{businessName:'Example',goals:[],runtime:'auto'});
  assert.equal(plan.features.find(row=>row.id==='classes').assessment.state,'declared');
  assert.equal(plan.features.find(row=>row.id==='classes').decision,'Review existing');
  assert.equal(plan.features.find(row=>row.id==='multilingual').selected,false);
  assert.equal(plan.features.find(row=>row.id==='inventory').assessment.state,'declared');
  assert.equal(plan.features.find(row=>row.id==='reputation').assessment.state,'detected');
  assert.equal(plan.features.find(row=>row.id==='table-reservations').assessment.state,'detected');
  assert.equal(plan.features.find(row=>row.id==='restaurant-menu').assessment.state,'detected');
  assert.equal(plan.features.find(row=>row.id==='website').assessment.state,'needs-improvement');
  assert.ok(plan.features.find(row=>row.id==='classes').why.includes('Retain'));
});
