import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as boundary from '../lib/request-boundary.ts';
import * as session from '../lib/local-session.ts';
import * as policy from '../lib/request-auth-policy.ts';
import * as cloudflare from '../lib/cloudflare-access.ts';

function workerWorld() {
  const requests=[];
  const imports={
    'vinext/server/image-optimization':{},
    'vinext/server/app-router-entry':{fetch:async request=>{requests.push(request);return Response.json({email:request.headers.get('oai-authenticated-user-email'),subject:request.headers.get('oai-authenticated-user-id'),body:['GET','HEAD'].includes(request.method)?'':await request.text()});}},
    './orchestration':{},'../lib/webhook-delivery':{},'../lib/agency-command-center':{},'../lib/product-data':{},'../lib/research-requests':{},'../lib/welcome-intake':{},
    '../lib/cloudflare-access':cloudflare,'../lib/request-auth-policy':policy,'../lib/request-boundary':boundary,'../lib/local-session':session,'../lib/public-api-receipts':{},
  };
  const code=ts.transpileModule(readFileSync(new URL('../worker/index.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  const exports={};vm.runInNewContext(`(function(exports,require){${code}\n})`,{Request,Response,Headers,URL,TextEncoder,TextDecoder,Uint8Array,crypto,console})(exports,name=>{assert.ok(name in imports,name);return imports[name];});
  return {worker:exports.default,requests};
}
const post=(url,headers={},body='{}')=>new Request(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body});
test('real Worker entry denies unconfigured hosting and untrusted owner fallback',async()=>{
  const {worker,requests}=workerWorld();
  for(const env of [{},{GROWTH_OS_LOCAL:'true'},{GROWTH_OS_REQUIRE_AUTH:'false'}]){
    const response=await worker.fetch(new Request('https://hosted.example/api/workspace',{headers:{'oai-authenticated-user-email':'forged@owner.example'}}),env,{});assert.equal(response.status,403);
  }
  assert.equal(requests.length,0);
});
test('Sites mode requires both platform subject and email; signed API routes strip them',async()=>{
  const {worker,requests}=workerWorld(),env={GROWTH_OS_DEPLOYMENT_MODE:'sites',GROWTH_OS_REQUIRE_AUTH:'true'};
  const headers={'oai-authenticated-user-email':'verified@example.test','oai-authenticated-user-id':'site-subject-synthetic'};
  assert.equal((await worker.fetch(new Request('https://hosted.example/api/workspace',{headers:{'oai-authenticated-user-email':headers['oai-authenticated-user-email']}}),env,{})).status,401);
  assert.equal((await worker.fetch(new Request('https://hosted.example/api/workspace',{headers}),env,{})).status,200);
  const signed=await worker.fetch(post('https://hosted.example/api/v1/outcomes',headers),env,{});assert.equal(signed.status,200);const value=await signed.json();assert.equal(value.email,null);assert.equal(value.subject,null);assert.equal(requests.length,2);
});
test('local browser session capability, origin and streamed byte bounds precede routing',async()=>{
  const {worker,requests}=workerWorld(),env={GROWTH_OS_LOCAL:'true',GROWTH_OS_LOCAL_SESSION_KEY:'synthetic-worker-session-secret'};
  const url='http://127.0.0.1:4173';
  const page=await worker.fetch(new Request(url+'/app'),env,{});assert.equal(page.status,200);
  const cookie=page.headers.get('set-cookie').split(';')[0];
  assert.equal((await worker.fetch(post(url+'/api/research-requests'),env,{})).status,403);
  assert.equal((await worker.fetch(post(url+'/api/research-requests',{Cookie:cookie,Origin:'https://attacker.example'}),env,{})).status,403);
  assert.equal((await worker.fetch(post(url+'/api/research-requests',{Cookie:cookie,Origin:'null'}),env,{})).status,403);
  assert.equal((await worker.fetch(post(url+'/api/research-requests',{Cookie:cookie,'Content-Type':'text/plain'}),env,{})).status,415);
  assert.equal((await worker.fetch(post(url+'/api/research-requests',{Cookie:cookie,'Content-Length':'600000'}),env,{})).status,413);
  const accepted=await worker.fetch(post(url+'/api/research-requests',{Cookie:cookie,Origin:url,'oai-authenticated-user-email':'spoofed@example.test'}),env,{});assert.equal(accepted.status,200);const result=await accepted.json();assert.equal(result.email,null);assert.equal(result.body,'{}');assert.equal(requests.length,2);
});
