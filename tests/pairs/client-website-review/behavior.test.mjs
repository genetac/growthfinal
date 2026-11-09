import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {publicWebsiteReview} from '../../../lib/public-website-review.ts';
import {requestAuthPolicy} from '../../../lib/request-auth-policy.ts';
import {request,token,html,budget} from './fixtures.mjs';

test('a client invitation gets bounded observations without workspace login or access to workspace records',async()=>{
 const {db,reserve}=budget(),calls=[];
 try{
  const response=await publicWebsiteReview(request(),{catalog:async value=>{assert.equal(value,token);return {live:true,workspaceId:'w1',portalId:'p1'};},reserve:async(...args)=>reserve(...args),fetch:async(url,signal)=>{calls.push(url);assert.ok(signal instanceof AbortSignal);return new Response(html,{headers:{'content-type':'text/html'}});}});
  assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');
  const result=await response.json();assert.equal(result.pages.length,2);assert.equal(result.collection,'complete');assert.deepEqual(calls,['https://site.example/','https://site.example/contact']);
  assert.equal(requestAuthPolicy(request()),'capability');assert.equal(requestAuthPolicy(new Request('https://growth.example/api/website-assessment',{method:'POST'})),'workspace');
  const rows=db.prepare('SELECT * FROM activity_events').all();assert.equal(rows.length,1);assert.equal(rows[0].workspace_id,'w1');assert.equal(rows[0].detail,'p1');assert.equal(rows[0].business_id,null);
  for(const privateValue of [token,'site.example','Example business'])assert.ok(!JSON.stringify(rows).includes(privateValue));
 }finally{db.close();}
});

test('persistent atomic reservations enforce invitation and workspace budgets across connections and renew by time',()=>{
 const dir=mkdtempSync(join(tmpdir(),'growth-review-budget-')),one=budget(join(dir,'budget.sqlite')),two=budget(join(dir,'budget.sqlite'));
 const now=new Date('2026-11-09T12:00:00.000Z');
 try{
  for(let i=0;i<30;i++)assert.equal((i%2?one:two).reserve('w1','p'+Math.floor(i/6),now),true);
  assert.equal(two.reserve('w1','new-invitation',now),false,'new invitations cannot evade workspace limit');
  assert.equal(one.reserve('w2','p0',now),true,'another workspace keeps its own budget');
  assert.equal(one.reserve('w1','p0',new Date('2026-11-09T13:00:00.001Z')),true,'aged reservations do not consume the new window');
  assert.equal(one.db.prepare('SELECT COUNT(*) n FROM activity_events').get().n,32);
  const plan=one.db.prepare("EXPLAIN QUERY PLAN SELECT COUNT(*) FROM activity_events WHERE workspace_id=? AND action='website.public-assessment' AND detail=? AND created_at>?").all('w1','p0',now.toISOString());
  assert.ok(plan.some(row=>row.detail.includes('website_review_budget_idx')),'budget uses the migration index');
 }finally{one.db.close();two.db.close();rmSync(dir,{recursive:true,force:true});}
});
