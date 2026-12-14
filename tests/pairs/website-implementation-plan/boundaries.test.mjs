import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import * as boundary from '../../../lib/request-boundary.ts';
import {requestAuthPolicy} from '../../../lib/request-auth-policy.ts';
import * as observation from '../../../lib/website-plan-observation.ts';
import {buildWebsiteImplementationPlan} from '../../../lib/website-implementation-plan.ts';
import {exportWebsiteImplementationPlan} from '../../../lib/website-plan-export.ts';
import {makeZip} from './fixtures.mjs';
import * as publicWebError from '../../../lib/public-web-error.ts';

test('malformed archives and unsafe entries are refused; oversized static markup is skipped',async()=>{
  const inspect=bytes=>observation.observeWebsiteZip(bytes,'source.zip');
  await assert.rejects(inspect(new ArrayBuffer(22)),/standard ZIP/);
  await assert.rejects(inspect(makeZip([])),/website files/);
  for(const path of ['../index.html','/index.html','C:\\index.html']){
    await assert.rejects(inspect(makeZip([{path}])),/unsafe file path/);
  }
  await assert.rejects(inspect(makeZip([{path:'index.html',flags:1}])),/Encrypted/);
  await assert.rejects(inspect(makeZip([{path:'index.html',mode:0xa000}])),/Symbolic/);
  await assert.rejects(inspect(new ArrayBuffer(25*1024*1024+1)),/25 MB/);
  const inflated=await inspect(makeZip([{path:'index.html',content:'<form>'+('X'.repeat(32_000)),method:8,expanded:10}]));
  assert.ok(!inflated.evidence.some(row=>row.id==='forms'));
  assert.ok(inflated.notices.some(note=>note.includes('could not be read')));
});

test('URL assessment refuses private and credentialed inputs, unsafe redirects and oversized or non-HTML responses',async()=>{
  let calls=0;
  const unexpected=async()=>{calls++;return new Response('<form>');};
  for(const url of ['file:///tmp/secret','http://127.1/','http://0x7f000001/','http://[::1]/','http://host.local/',
    'http://name:secret@shop.example/','https://shop.example/?token=private','https://shop.example/#draft',
    'https://shop.example:8080/','https://shop.example\\@example.net/']){
    await assert.rejects(observation.observeWebsiteUrl(url,unexpected),/public HTTP or HTTPS/);
  }
  assert.equal(calls,0);
  for(const location of ['http://169.254.169.254/','https://other.example/','http://shop.example/','https://shop.example/?secret=token']){
    const fetched=[];
    await assert.rejects(observation.observeWebsiteUrl('https://shop.example/',async address=>{
      fetched.push(address);
      return new Response(null,{status:302,headers:{location}});
    }));
    assert.deepEqual(fetched,['https://shop.example/']);
  }
  await assert.rejects(observation.observeWebsiteUrl('shop.example',async()=>new Response('text',{headers:{'content-type':'application/json'}})),/readable website HTML/);
  await assert.rejects(observation.observeWebsiteUrl('shop.example',async()=>new Response('x'.repeat(512*1024+1),{headers:{'content-type':'text/html'}})),/exceeds the allowed size/);
});

test('assessment route runs the workspace boundary and project admission before egress',async()=>{
  const compiled=ts.transpileModule(readFileSync(new URL('../../../app/api/website-assessment/route.ts',import.meta.url),'utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
  }).outputText;
  let authorized=false,authorizeCalls=0,fetchCalls=0;
  class ProjectOperationError extends Error {status=403;}
  const dependencies={
    '@/lib/project-operations':{ProjectOperationError,authorizeWebsiteAssessment:async(_request,key)=>{
      authorizeCalls++;
      if(!authorized||key==='order:foreign')throw new ProjectOperationError();
    }},
    '@/lib/public-web-fetch':{fetchPublicWebsite:async()=>{
      fetchCalls++;
      return new Response('<title>Example</title>',{headers:{'content-type':'text/html'}});
    }},
    '@/lib/request-boundary':boundary,
    '@/lib/website-plan-observation':observation,
    '@/lib/public-web-error':publicWebError,
  };
  const target={exports:{}};
  new Function('require','module','exports',compiled)(name=>{
    assert.ok(dependencies[name],name);
    return dependencies[name];
  },target,target.exports);
  const request=(data,headers={})=>new Request('https://workspace.example/api/website-assessment',{
    method:'POST',headers:{origin:'https://workspace.example','content-type':'application/json',...headers},body:JSON.stringify(data),
  });
  const handler=target.exports.POST;
  assert.equal(requestAuthPolicy(request({url:'shop.example'})),'workspace');
  assert.equal((await handler(request({url:'shop.example'},{origin:'https://foreign.example'}))).status,403);
  assert.equal((await handler(request({url:'x'.repeat(4096)}))).status,413);
  assert.equal(authorizeCalls,0);
  assert.equal((await handler(request({url:'shop.example'}))).status,403);
  authorized=true;
  assert.equal((await handler(request({url:'shop.example',projectKey:'order:foreign'}))).status,403);
  assert.equal((await handler(request({url:'http://127.0.0.1/'}))).status,400);
  assert.equal(fetchCalls,0);
  const response=await handler(request({url:'shop.example',projectKey:'order:assigned'}));
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.equal(fetchCalls,1);
  assert.deepEqual((await response.json()).evidence,[{id:'seo',basis:'markup'}]);
});

test('the client export escapes business input and does not project internal source or credentials',async()=>{
  const source=await observation.observeWebsiteZip(makeZip([{path:'index.html',content:'<form></form>'}]),'private.zip');
  const plan=await buildWebsiteImplementationPlan(source,{
    businessName:'</title><script>alert("x")</script>',category:'<img src=x onerror=alert(1)>',goals:[],runtime:'php',
  });
  const html=exportWebsiteImplementationPlan(plan);
  assert.match(html,/&lt;\/title&gt;&lt;script&gt;/);
  assert.match(html,/&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(html,/<script|<img|private\.zip|lib\/agency-sales-pipeline|client-runtime-adapters\/modules\//);
  assert.match(html,/Content-Security-Policy/);
  assert.equal(plan.features.find(row=>row.id==='payments').decision,'Optional review');
  assert.match(plan.features.find(row=>row.id==='payments').adapterWork.join(' '),/PHP-compatible checkout/);
});
