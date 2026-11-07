import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildWebsiteImplementationPlan,websitePlanPhases} from '../../../lib/website-implementation-plan.ts';
import {observeWebsiteUrl,observeWebsiteZip} from '../../../lib/website-plan-observation.ts';
import {exportWebsiteImplementationPlan} from '../../../lib/website-plan-export.ts';
import {solutions} from '../../../lib/solution-catalog.ts';
import {clientModulePackMeta} from '../../../lib/client-module-packs-meta.generated.ts';
import {makeZip,pageMarkup} from './fixtures.mjs';

test('public page and ZIP evidence drive the same catalog decisions and preserve existing providers',async()=>{
  const requested=[];
  const url=await observeWebsiteUrl('shop.example',async address=>{
    requested.push(address);
    return requested.length===1?new Response(null,{status:301,headers:{location:'https://www.shop.example/'}}):
      new Response(pageMarkup,{headers:{'Content-Type':'text/html; charset=utf-8'}});
  });
  assert.deepEqual(requested,['https://shop.example/','https://www.shop.example/']);
  const bytes=makeZip([
    {path:'shop-export/index.html',content:pageMarkup,method:8},
    {path:'shop-export/wp-content/theme/functions.php'},
    {path:'shop-export/vendor/demo/package.json'},
    {path:'shop-export/vendor/demo/loyalty/index.html'},
    {path:'shop-export/.env',content:'SECRET_API_KEY=do-not-export'},
  ]);
  const zip=await observeWebsiteZip(bytes,'private-customer-export.zip');
  assert.equal(zip.runtime,'php');
  assert.match(zip.scope,/one static homepage/);
  assert.ok(zip.notices.some(note=>note.includes('Potential secrets')));
  assert.ok(!zip.evidence.some(row=>['loyalty','node','paypal'].includes(row.id)));
  const inputs={businessName:'Example store',runtime:'auto',goals:['sales']};
  const urlPlan=await buildWebsiteImplementationPlan(url,inputs);
  const zipPlan=await buildWebsiteImplementationPlan(zip,inputs);
  assert.equal(urlPlan.recipe.runtime,'php');
  assert.deepEqual(zipPlan.recipe.solutions,urlPlan.recipe.solutions);
  assert.equal(zipPlan.features.length,solutions.length);
  assert.deepEqual(new Set(zipPlan.features.map(row=>row.id)),new Set(solutions.map(row=>row.id)));
  assert.ok(clientModulePackMeta.every(pack=>solutions.some(row=>row.modules.includes(pack.id))));
  for(const row of zipPlan.features){
    assert.ok(row.why&&row.outcome&&row.how.length&&row.inputs.length&&row.checks.length,row.id);
  }
  const feature=id=>zipPlan.features.find(row=>row.id===id);
  assert.equal(feature('payments').decision,'Review existing');
  assert.deepEqual(feature('payments').providers.observed,['Stripe']);
  assert.match(feature('payments').adapterWork.join(' '),/PHP reference kit does not implement Stripe or PayPal checkout/);
  assert.equal(feature('whatsapp').decision,'Review existing');
  assert.ok(feature('consent').selected);
  assert.ok(feature('human-handoff').selected);
  assert.equal(feature('voice-receptionist').decision,'Optional review');
  assert.ok(zipPlan.recipe.blockers.some(row=>row.includes('PHP-compatible checkout')));
  assert.notEqual(zipPlan.version,urlPlan.version);
  const html=exportWebsiteImplementationPlan(zipPlan);
  assert.match(html,/What we reviewed/);
  assert.match(html,/Why it fits/);
  assert.match(html,/How we verify/);
  assert.match(html,/Other capabilities to review/);
  assert.doesNotMatch(html,/SECRET_API_KEY|private-customer-export|shop-export\/|<script|<iframe/);
});

test('a project selection and a restaurant booking goal give ordered work and a repeatable version',async()=>{
  const zip=await observeWebsiteZip(makeZip([{path:'site/package.json'},{path:'site/app/table-reservations/page.tsx'}]),'site.zip');
  const input={businessName:'Example restaurant',category:'Restaurant',runtime:'auto',goals:['bookings','repeat'],
    projectSelection:['restaurant-menu','visual-editor']};
  const plan=await buildWebsiteImplementationPlan(zip,input);
  const repeated=await buildWebsiteImplementationPlan(zip,{...input,goals:['repeat','bookings'],projectSelection:['visual-editor','restaurant-menu']});
  assert.equal(plan.recipe.runtime,'node');
  assert.equal(plan.version,repeated.version);
  assert.equal(plan.features.find(row=>row.id==='restaurant-menu').decision,'Project selection');
  assert.ok(plan.recipe.solutions.includes('table-reservations'));
  assert.ok(!plan.recipe.solutions.includes('appointments'));
  assert.ok(!plan.recipe.solutions.includes('email-marketing'));
  const rank=id=>websitePlanPhases.findIndex(phase=>phase.id===plan.features.find(row=>row.id===id).phase);
  for(const id of plan.recipe.solutions){
    for(const dep of solutions.find(row=>row.id===id).requires){
      assert.ok(plan.recipe.solutions.indexOf(dep)<plan.recipe.solutions.indexOf(id));
      assert.ok(rank(dep)<=rank(id));
    }
  }
  const different=await buildWebsiteImplementationPlan(zip,{...input,runtime:'php'});
  assert.notEqual(plan.version,different.version);
  const anotherZip=await observeWebsiteZip(makeZip([{path:'site/package.json',content:'{}'},{path:'site/app/table-reservations/page.tsx'}]),'site.zip');
  assert.notEqual(plan.version,(await buildWebsiteImplementationPlan(anotherZip,input)).version);
});
