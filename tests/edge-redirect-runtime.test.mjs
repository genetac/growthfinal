import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';

test('real workerd accepts guarded manual fetches and never forwards credentials across redirects', async () => {
  const output = await build({ stdin: { resolveDir: process.cwd(), contents: `
    import {fetchWithoutRedirect} from './lib/fetch-without-redirect.ts';
    export default {async fetch(request) {
      const path = new URL(request.url).pathname;
      try {
        if (path === '/legacy') await fetch('https://source.example/ok', {redirect:'error'});
        else { const response = await fetchWithoutRedirect('https://source.example'+path, {headers:{authorization:'Bearer synthetic-only'}}, 'Fixture'); return Response.json({status:response.status}); }
      } catch(error) {return Response.json({error:error.message}, {status:400});}
      return new Response('Unexpected success');
    }};`, loader:'ts' }, bundle:true, write:false, format:'esm', platform:'browser' });
  const seen=[];
  const runtime=new Miniflare({modules:true,script:output.outputFiles[0].text,compatibilityDate:'2026-10-16',cf:false,outboundService:request=>{
    seen.push({url:request.url,authorization:request.headers.get('authorization')});
    return new Response('', {status:new URL(request.url).pathname==='/redirect'?302:200,headers:{location:'https://foreign.example/never'}});
  }});
  try {
    const legacy=await runtime.dispatchFetch('http://fixture/legacy');assert.equal(legacy.status,400);assert.match((await legacy.json()).error,/Invalid redirect value/);assert.equal(seen.length,0);
    assert.equal((await runtime.dispatchFetch('http://fixture/ok')).status,200);
    const rejected=await runtime.dispatchFetch('http://fixture/redirect');assert.equal(rejected.status,400);assert.match((await rejected.json()).error,/redirect.*302/);
    assert.equal(seen.length,2);assert.ok(seen.every(request=>request.url.startsWith('https://source.example/')&&request.authorization==='Bearer synthetic-only'));
  } finally {await runtime.dispose();}
});
