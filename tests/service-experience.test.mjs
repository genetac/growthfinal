import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {solutions} from '../lib/solution-catalog.ts';
import {createServiceIntent,readServiceIntent,mergeServiceIntent,serviceIntentLifetimeMs,serviceChapters} from '../lib/service-experience.ts';
import {buildSystemReadiness} from '../lib/system-readiness.ts';
const now=Date.parse('2026-10-26T09:00:00Z');
test('service selection validates the public-to-business draft and its expiry',()=>{
 const intent=createServiceIntent(['website','public-research','website'],now);
 assert.deepEqual(intent.solutionIds,['public-research','website']);
 assert.deepEqual(readServiceIntent(JSON.stringify(intent),now+1000),intent);
 for(const invalid of ['{}','null','not json',JSON.stringify({...intent,createdAt:now+1}),JSON.stringify({...intent,createdAt:now-serviceIntentLifetimeMs-1}),JSON.stringify({...intent,solutionIds:['unknown-service']})])assert.equal(readServiceIntent(invalid,now),null);
 assert.throws(()=>createServiceIntent([]));assert.throws(()=>createServiceIntent(['unknown']));
 assert.deepEqual(mergeServiceIntent(['local-seo'],intent),['local-seo','public-research','website']);
 assert.throws(()=>mergeServiceIntent(solutions.slice(0,24).map(s=>s.id),createServiceIntent([solutions[25].id],now)));
});
test('every current service belongs to exactly one presentation chapter',()=>{
 for(const s of solutions)assert.equal(serviceChapters.filter(c=>c.groups.includes(s.group)).length,1,s.id);
});
function input(){return {now:new Date(now).toISOString(),business:{id:'business-a',name:'Fixture A'},encryptionConfigured:true,publicFetchConfigured:true,aiConfigured:false,providers:[{id:'pagespeed',label:'PageSpeed',configured:true,source:'workspace-vault',updatedAt:'2026-10-26T08:00:00Z'}],connectionChecks:[]};}
test('readiness separates configuration from workflow certification and filters business checks',()=>{
 const v=input();v.connectionChecks=[{providerId:'pagespeed',businessId:'business-b',status:'connected',checkedAt:v.now,evidenceState:'measured'}];
 const r=buildSystemReadiness(v);assert.equal(r.providers[0].lastCheck,null);assert.equal(r.providers[0].checkCurrent,false);assert.equal(r.checks.find(c=>c.id==='collector').status,'configured');assert.equal(r.modules.find(m=>m.id==='voice-receptionist').status,'planned');assert.ok(!r.modules.some(m=>m.status==='available'));assert.match(r.boundary,/does not certify|do not certify/);
});
test('recorded provider checks become stale after credential changes, expiry or future timestamps',()=>{
 const v=input();v.connectionChecks=[{providerId:'pagespeed',businessId:'business-a',status:'connected',checkedAt:'2026-10-26T08:30:00Z',evidenceState:'measured'}];
 assert.equal(buildSystemReadiness(v).providers[0].checkCurrent,true);
 for(const time of ['2026-10-26T07:00:00Z','2026-10-27T08:00:00Z','invalid']){v.connectionChecks[0].checkedAt=time;assert.equal(buildSystemReadiness(v).providers[0].checkCurrent,false);}
 v.providers[0].updatedAt='';v.connectionChecks[0].checkedAt=v.now;assert.equal(buildSystemReadiness(v).providers[0].checkCurrent,false,'unversioned environment credentials do not inherit a verified label');
});

test('website readiness expands supporting backbone modules and retains both runtime states',()=>{const report=buildSystemReadiness(input()),site=report.modules.find(m=>m.id==='website');assert.ok(site.runtimes.some(m=>m.id==='business'&&m.dependency));const ids=new Set(site.runtimes.map(m=>m.id));assert.equal(ids.size,site.runtimes.length);for(const m of site.runtimes){for(const dep of m.requires)assert.ok(ids.has(dep),m.id+' -> '+dep);assert.ok(['source-present','limited','adapter-required'].includes(m.node));assert.ok(['source-present','limited','adapter-required'].includes(m.php));}});
