import '../../helpers/alias-loader.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const {contentSecurityPolicy,createCspNonce,withSecurityHeaders}=await import('../../../lib/security-headers.ts');
const html=(headers={})=>new Response('<p>x</p>',{headers:{'content-type':'text/html',...headers}});
const hosted={nonce:createCspNonce(),local:false,https:true};

test('a response with its own policy keeps it (sandboxed site previews)',()=>{
  const own="sandbox allow-scripts; default-src 'self' data: https:; base-uri 'self'; form-action 'none'";
  const response=withSecurityHeaders(html({'Content-Security-Policy':own,'X-Frame-Options':'DENY'}),hosted);
  assert.equal(response.headers.get('content-security-policy'),own);
  assert.equal(response.headers.get('x-frame-options'),'DENY','an existing stricter header is not replaced');
});

test('static asset HTML gets base headers but no nonce policy',()=>{
  const response=withSecurityHeaders(html(),{...hosted,staticAsset:true});
  assert.equal(response.headers.get('content-security-policy'),null);
  assert.equal(response.headers.get('x-content-type-options'),'nosniff');
});

test('local and plain-HTTP requests never get HSTS or forced upgrades',()=>{
  const local=withSecurityHeaders(html(),{...hosted,local:true});
  assert.equal(local.headers.get('strict-transport-security'),null);
  assert.ok(!local.headers.get('content-security-policy').includes('upgrade-insecure-requests'));
  assert.match(local.headers.get('content-security-policy'),/connect-src 'self' ws: wss:/,'the dev server keeps its update socket');
  const http=withSecurityHeaders(html(),{...hosted,https:false});
  assert.equal(http.headers.get('strict-transport-security'),null);
  assert.match(withSecurityHeaders(html(),hosted).headers.get('content-security-policy'),/connect-src 'self';/,'hosted pages connect to their own origin only');
});

test('nonces are fresh 128-bit values and a malformed one is refused',()=>{
  const seen=new Set(Array.from({length:50},()=>createCspNonce()));
  assert.equal(seen.size,50);
  for(const nonce of seen)assert.match(nonce,/^[0-9a-f]{32}$/);
  for(const bad of ["abc","x' 'unsafe-inline","<script>aaaaaaaaaaaaaaaaaaaa</script>",""])
    assert.throws(()=>contentSecurityPolicy({...hosted,nonce:bad}),/base64/);
});

test('protocol switches pass through untouched',()=>{
  const switching={status:101,type:'default',headers:new Headers()};
  assert.equal(withSecurityHeaders(switching,hosted),switching);
});
