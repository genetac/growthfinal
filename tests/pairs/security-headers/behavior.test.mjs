import '../../helpers/alias-loader.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const {contentSecurityPolicy,createCspNonce,requestWithCsp,withSecurityHeaders,BASE_SECURITY_HEADERS}=await import('../../../lib/security-headers.ts');
const {getScriptNonceFromHeaders}=await import('../../../node_modules/vinext/dist/server/csp.js');
const hosted={nonce:createCspNonce(),local:false,https:true};
const directives=policy=>Object.fromEntries(policy.split('; ').map(part=>{const [name,...values]=part.split(' ');return [name,values];}));

test('HTML pages get a nonce policy that scripts must match',()=>{
  const policy=directives(contentSecurityPolicy(hosted));
  assert.deepEqual(policy['script-src'],["'self'",`'nonce-${hosted.nonce}'`,"'strict-dynamic'"]);
  assert.ok(!policy['script-src'].includes("'unsafe-inline'")&&!policy['script-src'].includes("'unsafe-eval'"),'no inline or eval scripts');
  assert.deepEqual(policy['object-src'],["'none'"]);assert.deepEqual(policy['frame-ancestors'],["'self'"]);
  assert.deepEqual(policy['base-uri'],["'self'"]);assert.deepEqual(policy['form-action'],["'self'"]);
  assert.ok('upgrade-insecure-requests' in policy);
});

test('the renderer reads the same nonce the response enforces',()=>{
  const request=requestWithCsp(new Request('https://growth.example/app'),hosted);
  assert.equal(getScriptNonceFromHeaders(request.headers),hosted.nonce,'vinext stamps this nonce on its scripts');
  const response=withSecurityHeaders(new Response('<html></html>',{headers:{'content-type':'text/html; charset=utf-8'}}),hosted);
  assert.equal(getScriptNonceFromHeaders(response.headers),hosted.nonce);
});

test('every response gets the base headers, and HTTPS hosts get HSTS',async()=>{
  const response=withSecurityHeaders(Response.json({ok:true}),hosted);
  for(const [name,value] of Object.entries(BASE_SECURITY_HEADERS))assert.equal(response.headers.get(name),value,name);
  assert.equal(response.headers.get('strict-transport-security'),'max-age=31536000; includeSubDomains');
  assert.equal(response.headers.get('content-security-policy'),null,'JSON is not a document');
  assert.deepEqual(await response.json(),{ok:true},'the body is passed through');
  assert.match(response.headers.get('permissions-policy'),/camera=\(\).*microphone=\(\)/);
});

test('Turnstile is allowed only when it is configured',()=>{
  assert.ok(!contentSecurityPolicy(hosted).includes('challenges.cloudflare.com'));
  const policy=directives(contentSecurityPolicy({...hosted,turnstile:true}));
  assert.ok(policy['script-src'].includes('https://challenges.cloudflare.com'));
  assert.ok(policy['frame-src'].includes('https://challenges.cloudflare.com'));
});

test('static assets served without the worker get the same base headers',()=>{
  const file=readFileSync(new URL('../../../public/_headers',import.meta.url),'utf8');
  const all=file.split(/\n(?=\/)/).find(block=>block.startsWith('/*\n'));
  assert.ok(all,'a rule for every asset');
  for(const [name,value] of Object.entries(BASE_SECURITY_HEADERS))assert.ok(all.includes(`  ${name}: ${value}\n`),name);
});

test('the worker wraps every response and hands the policy to the renderer',()=>{
  const worker=readFileSync(new URL('../../../worker/index.ts',import.meta.url),'utf8');
  assert.match(worker,/return withSecurityHeaders\(await route\(request, env, ctx, security\), security\)/);
  assert.match(worker,/handler\.fetch\(requestWithCsp\(request, security\), env, ctx\)/);
  assert.match(worker,/staticAsset: requestAuthPolicy\(request\) === 'asset'/);
});
