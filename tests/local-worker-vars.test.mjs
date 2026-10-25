import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { localWorkerVars } from '../build/local-worker-vars.ts';
import { validateLocalProject } from '../scripts/local-project.mjs';
test('standalone project validation requires app/collector files without any Scout files or API credentials', () => {
 const root=mkdtempSync(join(tmpdir(),'growth-standalone-'));
 try {
  for(const dir of ['app','worker','collector'])mkdirSync(join(root,dir));
  for(const file of ['product.config.json','.env.example','app/layout.tsx','worker/index.ts','collector/server.mjs'])writeFileSync(join(root,file),'');
  writeFileSync(join(root,'package.json'),JSON.stringify({name:'synthetic'}));writeFileSync(join(root,'package-lock.json'),JSON.stringify({name:'synthetic',lockfileVersion:3}));
  assert.deepEqual(validateLocalProject(root),{ok:true,scoutRequired:false,placesRequired:false});
 }finally{rmSync(root,{recursive:true,force:true});}
});
test('local worker variables bridge the vault and application settings, excluding unrelated host and client variables', () => {
 const values=localWorkerVars({GROWTH_OS_LOCAL:'true',GROWTH_OS_COLLECTOR_URL:'http://127.0.0.1:4319',GROWTH_OS_COLLECTOR_TOKEN:'synthetic',GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY:'synthetic',OPENAI_MODEL:'synthetic-model',UNRELATED_HOST_SECRET:'excluded',VITE_SECRET:'excluded'});
 assert.equal(values.GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY,'synthetic');assert.equal(values.OPENAI_MODEL,'synthetic-model');assert.equal(values.GROWTH_OS_COLLECTOR_TOKEN,'synthetic');assert.equal(values.UNRELATED_HOST_SECRET,undefined);assert.equal(values.VITE_SECRET,undefined);
 assert.deepEqual(localWorkerVars({GROWTH_OS_LOCAL:'false',OPENAI_MODEL:'excluded'}),{});
});
test('real workerd can save and decrypt credentials using the locally bridged vault key', async () => {
 const output=await build({stdin:{resolveDir:process.cwd(),loader:'ts',contents:`import {env} from 'cloudflare:workers';import {encryptCredential,decryptCredential} from './lib/credential-vault.ts';export default {async fetch(){const sealed=await encryptCredential('synthetic-credential');return Response.json({roundTrip:await decryptCredential(sealed)==='synthetic-credential',sealed:sealed.startsWith('v1.'),model:env.OPENAI_MODEL,leaked:!!env.UNRELATED_HOST_SECRET});}};`},bundle:true,write:false,platform:'browser',format:'esm',external:['cloudflare:workers']});
 const bindings=localWorkerVars({GROWTH_OS_LOCAL:'true',GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64url'),OPENAI_MODEL:'synthetic-model',UNRELATED_HOST_SECRET:'excluded'});
 const runtime=new Miniflare({modules:true,script:output.outputFiles[0].text,compatibilityDate:'2026-10-16',compatibilityFlags:['nodejs_compat'],bindings,cf:false});
 try{const response=await runtime.dispatchFetch('http://fixture/');assert.equal(response.status,200);assert.deepEqual(await response.json(),{roundTrip:true,sealed:true,model:'synthetic-model',leaked:false});}finally{await runtime.dispose();}
});
