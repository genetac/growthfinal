import test from 'node:test';import assert from 'node:assert/strict';import {fixture,draft,request} from './helpers.mjs';
test('disabled modules, non-owner access and cross-origin writes are denied',async t=>{
 const {route,store}=fixture(t),adminPath='src/app/api/admin/catalog/route.ts',publicPath='src/app/api/catalog/products/route.ts';
 const disabled=route(adminPath,{enabled:false}),guest=route(adminPath,{owner:false}),reader=route(publicPath,{enabled:false}),owner=route(adminPath);
 const payload={action:'save',id:'service',revision:0,commandId:'catalog-save-0001',draft};
 assert.equal((await disabled.GET(request('/api/admin/catalog'))).status,404);assert.equal((await reader.GET(request('/api/catalog/products'))).status,404);
 assert.equal((await guest.GET(request('/api/admin/catalog'))).status,403);assert.equal((await guest.POST(request('/api/admin/catalog',payload))).status,403);
 assert.equal((await owner.POST(request('/api/admin/catalog',payload,'https://attacker.test'))).status,403);assert.equal((await owner.POST(request('/api/admin/catalog',payload,''))).status,403);assert.equal(store.getAdmin('service'),null);
});
test('body, field, query, SKU and revision boundaries fail without leaking details',async t=>{
 const {route,store}=fixture(t),admin=route('src/app/api/admin/catalog/route.ts'),reader=route('src/app/api/catalog/products/route.ts');
 const send=body=>admin.POST(request('/api/admin/catalog',body));const payload={action:'save',id:'service',revision:0,commandId:'catalog-save-0001',draft};
 assert.equal((await send({...payload,unknown:true})).status,400);assert.equal((await send({...payload,draft:{...draft,description:'a'.repeat(40000)}})).status,413);
 assert.equal((await admin.POST(new Request('https://client.test/api/admin/catalog',{method:'POST',headers:{origin:'https://client.test','content-type':'text/plain'},body:'{}'}))).status,415);
 assert.equal((await send(payload)).status,200);assert.equal((await send({...payload,commandId:'catalog-save-0002'})).status,409);assert.equal((await send({...payload,id:'other',commandId:'catalog-save-0003'})).status,409);
 assert.equal((await admin.GET(request('/api/admin/catalog?id=service&id=other'))).status,400);assert.equal((await reader.GET(request('/api/catalog/products?after=x&unknown=1'))).status,400);
 assert.equal(store.getAdmin('other'),null);assert.equal(store.getAdmin('service').revision,1);
});
test('the verified build stops before compilation when generated catalog source is stale',async t=>{
 const fs=await import('node:fs'),path=await import('node:path'),os=await import('node:os'),{spawnSync}=await import('node:child_process');const root=fs.mkdtempSync(path.join(os.tmpdir(),'catalog-gate-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const file of ['scripts/build-verified.sh','scripts/generate-client-catalog-source.mjs','lib/client-catalog-source.generated.ts']){fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});fs.copyFileSync(file,path.join(root,file));}
 fs.cpSync('client-runtime-adapters/standalone',path.join(root,'client-runtime-adapters/standalone'),{recursive:true});
 for(const file of ['generate-client-engagement-overlay.mjs','generate-client-intake-source.mjs','generate-module-runbook-plan.mjs'])fs.writeFileSync(path.join(root,'scripts',file),'process.exit(0);\n');
 const bin=path.join(root,'node_modules/.bin/vinext');fs.mkdirSync(path.dirname(bin),{recursive:true});fs.writeFileSync(bin,'#!/bin/sh\nprintf built > "$SITES_PROJECT_ROOT/build-ran"\n');fs.chmodSync(bin,0o755);fs.writeFileSync(path.join(root,'scripts/validate-artifact.sh'),'#!/bin/sh\nexit 0\n');
 const run=()=>spawnSync('bash',[path.join(root,'scripts/build-verified.sh')],{cwd:root,encoding:'utf8',env:{...process.env,SITES_ENV_READY:'1',SITES_PROJECT_ROOT:root}});
 assert.equal(run().status,0);assert.ok(fs.existsSync(path.join(root,'build-ran')));fs.unlinkSync(path.join(root,'build-ran'));
 fs.appendFileSync(path.join(root,'client-runtime-adapters/standalone/catalog-public.html'),'\n<!-- changed -->\n');const stale=run();assert.notEqual(stale.status,0);assert.match(stale.stderr,/catalog source is stale/i);assert.equal(fs.existsSync(path.join(root,'build-ran')),false);
});
