import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';

test('the actual local-session module starts in workerd and creates its fallback only during a request',async()=>{
  const result=await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:`
    import {localSessionCookie,hasLocalSession} from './lib/local-session.ts';
    export default {async fetch(request){
      const cookie=await localSessionCookie(request,'');
      const replay=new Request(request,{headers:{Cookie:cookie.split(';')[0]}});
      return Response.json({valid:await hasLocalSession(replay,''),httpOnly:cookie.includes('HttpOnly'),sameSite:cookie.includes('SameSite=Strict')});
    }};
  `},bundle:true,write:false,platform:'browser',format:'esm'});
  const runtime=new Miniflare({modules:true,script:result.outputFiles[0].text,compatibilityDate:'2026-08-17',compatibilityFlags:['nodejs_compat'],cf:false});
  try {
    await runtime.ready;
    const response=await runtime.dispatchFetch('http://localhost/app');assert.equal(response.status,200);assert.deepEqual(await response.json(),{valid:true,httpOnly:true,sameSite:true});
  }finally{await runtime.dispose();}
});
