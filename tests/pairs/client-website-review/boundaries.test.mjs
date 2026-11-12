import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicWebsiteReview} from '../../../lib/public-website-review.ts';
import {requestAuthPolicy} from '../../../lib/request-auth-policy.ts';
import {PublicWebError} from '../../../lib/public-web-error.ts';
import {request,token,html,budget} from './fixtures.mjs';

test('origin, input limits, URL and invitation checks deny egress and forged workspace scope',async()=>{
 let fetched=0,reserved=0;
 const deps={catalog:async()=>({live:true,workspaceId:'w1',portalId:'p1'}),reserve:async()=>{reserved++;return true;},fetch:async()=>{fetched++;return new Response(html);}};
 for(const [req,status] of [
  [request({url:'site.example'}),400],[request({token,url:'site.example',workspaceId:'victim'}),400],
  [request({token,url:'http://127.0.0.1/'}),400],[request({token,url:'https://site.example/?secret=x'}),400],
  [request({token,url:'site.example'}, {origin:'https://attacker.example'}),403],
  [request({token,url:'site.example'}, {'content-type':'text/plain'}),415],
  [request({token,url:'a'.repeat(2500)}),413],
 ])assert.equal((await publicWebsiteReview(req,deps)).status,status);
 for(const catalog of [async()=>({live:false}),async()=>({live:true}),async()=>{throw Error('expired secret');}])assert.equal((await publicWebsiteReview(request(),{...deps,catalog})).status,403);
 assert.equal(fetched,0);assert.equal(reserved,0);
 for(const path of ['/api/website-assessment/public/','/api/website-assessment%2fpublic','/api/website-assessment/public/other'])assert.equal(requestAuthPolicy(new Request('https://growth.example'+path,{method:'POST'})),'workspace');
 assert.equal(requestAuthPolicy(new Request('https://growth.example/api/website-assessment/public')),'workspace');
});

test('rate cap and unavailable reservation storage fail closed, and collector failures have safe diagnostics',async()=>{
 const {db,reserve}=budget();let fetched=0;
 const deps={catalog:async()=>({live:true,workspaceId:'w1',portalId:'p1'}),reserve:async(...args)=>reserve(...args),fetch:async()=>{fetched++;throw new PublicWebError('COLLECTOR_UNREACHABLE');}};
 try{
  for(let i=0;i<6;i++){const result=await publicWebsiteReview(request(),deps);assert.equal(result.status,502);assert.equal((await result.json()).code,'COLLECTOR_UNREACHABLE');}
  const limited=await publicWebsiteReview(request(),deps);assert.equal(limited.status,429);assert.equal(limited.headers.get('retry-after'),'3600');assert.equal(fetched,6);
  const unavailable=await publicWebsiteReview(request(),{...deps,reserve:async()=>{throw Error('database secret');}});assert.equal(unavailable.status,503);assert.ok(!(await unavailable.text()).includes('secret'));assert.equal(fetched,6);
  const unexpected=await publicWebsiteReview(request(),{...deps,reserve:async()=>true,fetch:async()=>{throw Error('credential-secret');}});assert.equal(unexpected.status,502);assert.ok(!(await unexpected.text()).includes('credential-secret'));
 }finally{db.close();}
});
