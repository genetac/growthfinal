import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,form,request} from './helpers.mjs';
test('disabled modules, unauthenticated staff and cross-origin writes fail closed',async t=>{
 const {route}=fixture(t),path='src/app/api/admin/intake/route.ts',disabled=route(path,{enabled:false}),guest=route(path,{authorized:false}),staff=route(path,{owner:false});
 assert.equal((await disabled.GET(request('/api/admin/intake'))).status,404);assert.equal((await guest.GET(request('/api/admin/intake'))).status,401);
 assert.equal((await staff.POST(request('/api/admin/intake',{action:'save-form',id:'contact',form,revision:0},'https://attacker.test'))).status,403);
 assert.equal((await staff.POST(request('/api/admin/intake',{action:'save-form',id:'contact',form,revision:0}))).status,403);
 assert.equal((await staff.POST(request('/api/admin/intake',{action:'erase',id:'unknown'}))).status,403);
 assert.equal((await staff.GET(request('/api/admin/intake?submission=unknown'))).status,403);
});
test('public input is bounded, spam trap is refused, and rate limiting is visible',async t=>{
 const {route,store}=fixture(t),submit=route('src/app/api/intake/submit/route.ts');store.saveForm('contact',form,0,'owner','2026-11-03T00:00:00Z');
 const payload={formId:'contact',requestKey:'request-token-001',answers:{name:'Ada',email:'ada@example.test'}};
 assert.equal((await submit.POST(request('/api/intake/submit',{...payload,website:'spam'}))).status,400);
 assert.equal((await submit.POST(request('/api/intake/submit',{...payload,extra:'bad'}))).status,400);
 assert.equal((await submit.POST(request('/api/intake/submit',{...payload,answers:{...payload.answers,name:'x'.repeat(20000)}}))).status,413);
 let last;for(let i=0;i<65;i++)last=await submit.POST(request('/api/intake/submit',payload));assert.equal(last.status,429);assert.ok(Number(last.headers.get('retry-after'))>=1);
 assert.equal(store.list().length,1);
});
