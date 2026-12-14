import {test} from 'node:test';
import assert from 'node:assert/strict';
import {observeWebsiteUrl,observeWebsiteZip,uncollectedWebsite} from '../../../lib/website-plan-observation.ts';
import {buildWebsiteImplementationPlan} from '../../../lib/website-implementation-plan.ts';
import {inspectWebsiteMarkup} from '../../../lib/website-page-checks.ts';
import {createHash} from 'node:crypto';
import {portableWebsiteFingerprint} from '../../../lib/website-fingerprint.ts';
import {makeZip} from '../website-implementation-plan/fixtures.mjs';

test('unavailable collection and source-only applications retain unknown scores and still produce a review plan',async()=>{
  for(const source of [await uncollectedWebsite('site.example','Collector unavailable'),await observeWebsiteZip(makeZip([{path:'src/app/page.tsx'},{path:'src/app/api/loyalty/route.ts'}]),'source.zip')]){
    const plan=await buildWebsiteImplementationPlan(source,{businessName:'Example',goals:['bookings'],runtime:'auto',direction:'rebuild'});
    assert.equal(plan.review.score,null);assert.equal(plan.review.checked,0);
    assert.equal(plan.features.filter(row=>row.assessment.state==='needs-improvement').length,0);
    assert.ok(plan.recipe.solutions.length>0);
    assert.equal(plan.features.find(row=>row.id==='accounting').assessment.state,'not-checked');
  }
});

test('ZIP samples and secrets do not become module evidence; page count and markup reads stay bounded',async()=>{
  const observation=await observeWebsiteZip(makeZip([
    {path:'site/.env',content:'PRIVATE=DO_NOT_REPORT'},
    {path:'site/examples/growth-client.manifest.json',content:'{"enabledModules":["accounting"]}'},
    {path:'site/tests/src/lib/growth-payroll-api.ts'},
    ...Array.from({length:20},(_,i)=>({path:`site/page-${i}.html`,content:'<h1>Page</h1>'})),
  ]),'source.zip');
  assert.equal(observation.pages.length,12);
  assert.equal(observation.moduleEvidence.length,0);
  assert.doesNotMatch(JSON.stringify(observation),/DO_NOT_REPORT/);
  const review=inspectWebsiteMarkup('<!--<h1>False</h1>--><script>"<h1>False</h1>"</script><template><h1>False</h1></template>','page','https://site.example/');
  assert.equal(review.counts.headings,0);
});

test('a failed linked page keeps the useful homepage assessment and does not follow its redirect',async()=>{
  const calls=[];
  const observation=await observeWebsiteUrl('site.example',async url=>{calls.push(url);return calls.length===1?new Response('<h1>Example</h1><a href="/contact">Contact</a>',{headers:{'content-type':'text/html'}}):new Response(null,{status:302,headers:{location:'http://127.0.0.1/'}});},undefined,{maxPages:4});
  assert.equal(calls.length,2);assert.equal(observation.collection,'partial');assert.equal(observation.pages.length,1);
});

// Exercise block boundaries and typed-array offsets against Node's independent hash.
test('HTTP previews preserve SHA-256 version identities without SubtleCrypto',async()=>{
  for(const length of [0,1,55,56,63,64,65,119,120,127,128,4096,262144]){
    const backing=Uint8Array.from({length:length+17},(_,i)=>(i*73)%256);
    const bytes=backing.subarray(17);
    assert.equal(portableWebsiteFingerprint(bytes),createHash('sha256').update(bytes).digest('hex'));
  }
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'crypto');
  try{
    Object.defineProperty(globalThis,'crypto',{value:undefined,configurable:true});
    const observation=await observeWebsiteZip(makeZip([{path:'index.html',content:'<h1>Preview</h1>'}]),'preview.zip');
    const plan=await buildWebsiteImplementationPlan(observation,{businessName:'Preview',goals:[],runtime:'auto'});
    assert.equal(observation.fingerprint.length,64);assert.ok(plan.version);
  }finally{Object.defineProperty(globalThis,'crypto',descriptor);}
});
