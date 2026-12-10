import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildWebsiteImplementationPlan} from '../../../lib/website-implementation-plan.ts';
import {observeWebsiteUrl} from '../../../lib/website-plan-observation.ts';
import {exportWebsiteImplementationPlan} from '../../../lib/website-plan-export.ts';
import {pageMarkup} from '../website-implementation-plan/fixtures.mjs';

test('one public website observation supports two distinct client proposals',async()=>{
  const source=await observeWebsiteUrl('restaurant.example',async()=>new Response(pageMarkup,{
    headers:{'content-type':'text/html; charset=utf-8'},
  }));
  assert.equal(source.runtime,'php');
  const input={
    businessName:'Example Restaurant',location:'Jurbarkas, Lithuania',category:'Restaurant',
    mapsWebsiteReportedMissing:true,goals:['bookings','sales'],runtime:'auto',
    projectSelection:['website','visual-editor','local-seo'],
  };
  const [visibility,rebuild]=await Promise.all(['visibility','rebuild'].map(direction=>
    buildWebsiteImplementationPlan(source,{...input,direction})
  ));
  // Revision 2026-12-09: the furniture-workshop solution (workshop pack) makes 62 catalog areas.
  assert.equal(visibility.features.length,62);
  assert.equal(rebuild.features.length,62);
  assert.deepEqual(visibility.source,rebuild.source);
  assert.notEqual(visibility.version,rebuild.version);
  assert.equal(visibility.recipe.runtime,null);
  assert.deepEqual(visibility.recipe.modules,[]);
  assert.deepEqual(visibility.recipe.blockers,[]);
  assert.deepEqual(visibility.recipe.solutions,['local-seo','keyword-research','content-program','analytics','monitoring']);
  assert.equal(visibility.features.find(feature=>feature.id==='website').decision,'Recorded project scope');
  const seo=visibility.features.find(feature=>feature.id==='local-seo');
  assert.equal(seo.phase,'foundation');
  assert.match(seo.how.join(' '),/canonical address of the existing site/);
  assert.match(seo.how.join(' '),/public Website button on mobile and desktop/);
  assert.equal(visibility.maps.status,'reported-missing');
  assert.match(visibility.maps.finding,/operator reported/);
  assert.equal(new URL(visibility.maps.searchUrl).searchParams.get('query'),'Example Restaurant Jurbarkas, Lithuania');

  assert.equal(rebuild.recipe.runtime,'node','fresh build uses target support rather than the observed PHP CMS');
  for(const id of ['website','visual-editor','hosting','backups','access-security','local-seo','restaurant-menu','table-reservations']){
    assert.ok(rebuild.recipe.solutions.includes(id),id);
  }
  const site=rebuild.features.find(feature=>feature.id==='website');
  assert.equal(site.phase,'workflows');
  assert.match(site.how.join(' '),/new pages and navigation on the Growthfinal foundation in staging/);
  assert.match(site.how.join(' '),/Test redirects, indexability, forms, bookings and rollback/);
  assert.deepEqual(rebuild.maps,visibility.maps);

  const visibilityHtml=exportWebsiteImplementationPlan(visibility);
  assert.match(visibilityHtml,/Improve website visibility/);
  assert.match(visibilityHtml,/Recommended visibility work/);
  assert.match(visibilityHtml,/1\. Verify the Google Maps website link/);
  assert.doesNotMatch(visibilityHtml,/Recommended build configuration|Candidate backend modules/);
  const rebuildHtml=exportWebsiteImplementationPlan(rebuild);
  assert.match(rebuildHtml,/Rebuild the website with Growthfinal/);
  assert.match(rebuildHtml,/Recommended build configuration/);
  assert.match(rebuildHtml,/3\. Launch, verify links and monitor/);
});
