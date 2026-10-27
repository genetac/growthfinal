import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {spawnSync} from 'node:child_process';
import manifest from '../../../lib/kit-connectors.generated.json' with {type:'json'};
import {compareKitTree,kitClosure,kitBacklog,assignNodeFile} from '../../../lib/kit-connectors.ts';
const registry=JSON.parse(readFileSync(new URL('../../../public/client-kits/registry.json',import.meta.url),'utf8'));
const latest=target=>registry.packages.filter(p=>p.target===target).sort((a,b)=>b.adapterVersion-a.adapterVersion)[0];
const connector=id=>manifest.connectors.find(c=>c.id===id);
/** A tree identical to the kit copy, built from the manifest's own hashes. */
function kitTree(runtime,root='client-copy/'){
 const files=manifest.connectors.flatMap(c=>runtime==='node'?c.node.files:c.php.classFiles).map(f=>({path:root+f.path,sha256:f.sha256}));
 if(runtime==='php')for(const [path,methods] of Object.entries(manifest.phpApiMethods))files.push({path:root+path,sha256:'api',phpMethods:{...methods}});
 files.push({path:root+(runtime==='node'?'src/app/layout.tsx':'almachaab-app/routes.php'),sha256:runtime==='node'?files.find(f=>f.path.endsWith('src/app/layout.tsx')).sha256:'routes'});
 return files;
}
test('the manifest is measured from the current growth3 kits and every kit source file belongs to one connector',()=>{
 assert.equal(manifest.generatedFrom.node.sha256,latest('node-app').sha256);assert.equal(manifest.generatedFrom.php.sha256,latest('getspace-php').sha256);
 const paths=manifest.connectors.flatMap(c=>c.node.files.map(f=>f.path));assert.equal(new Set(paths).size,paths.length,'a file is listed under two connectors');
 assert.deepEqual(manifest.unassigned,{node:[],php:[]});
 const list=spawnSync('unzip',['-Z1',new URL(`../../../public/client-kits/${latest('node-app').file}`,import.meta.url).pathname],{encoding:'utf8'});
 if(list.status===0){const src=list.stdout.split('\n').filter(p=>p.startsWith('src/')&&!p.endsWith('/'));assert.deepEqual([...src].sort(),[...paths].sort());for(const p of src)assert.equal(paths.includes(p),true,p);}
 assert.equal(assignNodeFile('src/lib/loyalty.ts'),'loyalty');assert.equal(assignNodeFile('src/components/admin/AdminApp.tsx'),'admin-shell');
});
test('an unchanged copy compares clean, and edits map to the connector that owns them',()=>{
 const clean=compareKitTree(manifest,'node',kitTree('node'));assert.equal(clean.rootFound,true);assert.deepEqual(clean.changes,[]);assert.equal(clean.unchanged,clean.scanned);
 const tree=kitTree('node').map(f=>f.path.endsWith('src/lib/hours.ts')?{...f,sha256:'edited'}:f.path.endsWith('src/lib/crm.ts')?{...f,sha256:'crlf',normalizedSha256:f.sha256}:f);
 const result=compareKitTree(manifest,'node',tree);
 assert.deepEqual(result.changes.map(c=>[c.connector,c.path,c.state]),[['business','src/lib/hours.ts','changed'],['crm','src/lib/crm.ts','line-endings-only']]);
 assert.deepEqual(result.touched,['business'],'line-ending-only differences do not require a re-sync');
});
test('PHP API classes are compared per method so one class can touch several connectors',()=>{
 const tree=kitTree('php').map(f=>/LoyaltyApi\.php$/.test(f.path)?{...f,phpMethods:{...f.phpMethods,winbackGet:'edited'}}:/PublicApi\.php$/.test(f.path)?{...f,phpMethods:{...f.phpMethods,createOrder:'edited'}}:f);
 const result=compareKitTree(manifest,'php',tree);
 assert.deepEqual(result.changes.map(c=>[c.connector,c.path]),[['crm','almachaab-app/src/Api/LoyaltyApi.php :: winbackGet()'],['pickup','almachaab-app/src/Api/PublicApi.php :: createOrder()']]);
 assert.deepEqual(result.touched,['pickup','crm']);
});
test('closure shows what a selection ships today, and the backlog names the coupling to cut',()=>{
 const shipped=kitClosure(manifest,['site','menu','pickup']);
 assert.equal(shipped[0],'core');for(const id of ['site','menu','pickup',...connector('pickup').dependsOn.map(d=>d.id)])assert.ok(shipped.includes(id),id);
 assert.ok(kitClosure(manifest,['site','menu','pickup'],{codeOnly:true}).length<=shipped.length);
 const items=kitBacklog(manifest),coreEmail=items.find(i=>i.from==='core'&&i.to==='email');
 assert.equal(coreEmail.reason,'wrong-way');assert.ok(coreEmail.evidence.some(e=>e.includes('src/lib/settings.ts')));assert.match(coreEmail.fix,/settings registry/);
 assert.ok(items.some(i=>i.reason==='host-static-import'&&i.from==='site'));
});
