import test from 'node:test';import assert from 'node:assert/strict';
import manifest from '../../../lib/kit-connectors.generated.json' with {type:'json'};
import {compareKitTree,detectKitRuntime,normalizeKitPath,kitRootPrefix,splitPhpMethods} from '../../../lib/kit-connectors.ts';
const all=runtime=>manifest.connectors.flatMap(c=>runtime==='node'?c.node.files:c.php.classFiles);
const nodeTree=(root='orig/')=>[...all('node').map(f=>({path:root+f.path,sha256:f.upstreamSha256||f.sha256})),{path:root+'src/app/layout.tsx',sha256:all('node').find(f=>f.path==='src/app/layout.tsx').sha256}];
test('a folder without a kit root is reported as such and produces no changes',()=>{
 assert.equal(detectKitRuntime(['notes/readme.md','photos/a.jpg']),null);
 const result=compareKitTree(manifest,'node',[{path:'random/lib/x.ts',sha256:'x'}]);assert.equal(result.rootFound,false);assert.deepEqual(result.changes,[]);
 assert.equal(kitRootPrefix(['a/b/src/app/layout.tsx','a/src/app/layout.tsx'],'node'),'a/','the shallowest root wins');
});
test('client data, dependencies and files outside the kit root are never compared',()=>{
 const extra=[{path:'orig/db/custom.db',sha256:'x'},{path:'orig/node_modules/pkg/src/lib/a.ts',sha256:'x'},{path:'orig/uploads/src/x.ts',sha256:'x'},{path:'orig/php/almachaab-app/src/Api/AdminApi.php',sha256:'x'},{path:'elsewhere/src/lib/hours.ts',sha256:'x'}];
 const result=compareKitTree(manifest,'node',[...nodeTree(),...extra]);
 assert.equal(result.changes.some(c=>/custom\.db|node_modules|uploads|AdminApi|elsewhere/.test(c.path)),false);
 assert.equal(normalizeKitPath('orig/db/seed.sql','node','orig/'),null);
 assert.equal(manifest.connectors.some(c=>[...c.node.files,...c.php.classFiles].some(f=>/(^|\/)(db|data|uploads|seed-uploads)\//.test(f.path))),false,'no client data in the manifest');
});
test('the original project (upstream versions) is clean; adapter-only kit files are not "removed"; a real deletion is',()=>{
 const upstream=manifest.generatedFrom.node.upstream;
 const original=nodeTree().filter(f=>{const m=all('node').find(x=>'orig/'+x.path===f.path);return !m||m.upstreamSha256||!upstream;});
 const clean=compareKitTree(manifest,'node',original);assert.deepEqual(clean.changes,[]);
 const removed=compareKitTree(manifest,'node',original.filter(f=>!f.path.endsWith('src/lib/hours.ts')));
 assert.deepEqual(removed.changes.map(c=>[c.connector,c.path,c.state]),[['business','src/lib/hours.ts','removed']]);
 const override=all('node').find(f=>f.override&&f.upstreamSha256);
 const conflict=compareKitTree(manifest,'node',original.map(f=>f.path==='orig/'+override.path?{...f,sha256:'edited-upstream'}:f));
 assert.equal(conflict.overrideConflicts,1);assert.match(conflict.changes[0].detail,/merge/);
});
test('PHP: unknown and missing methods are surfaced, not silently accepted',()=>{
 const tree=[{path:'g/almachaab-app/routes.php',sha256:'r'},...all('php').map(f=>({path:'g/'+f.path,sha256:f.upstreamSha256||f.sha256})),...Object.entries(manifest.phpApiUpstreamMethods).map(([p,m])=>({path:'g/'+p,sha256:'a',phpMethods:{...m}}))];
 const path='almachaab-app/src/Api/LoyaltyApi.php',edited=tree.map(f=>f.path==='g/'+path?{...f,phpMethods:Object.fromEntries(Object.entries({...f.phpMethods,reviewsList:'new'}).filter(([k])=>k!=='winbackPost'))}:f);
 const result=compareKitTree(manifest,'php',edited);
 assert.deepEqual(result.changes.map(c=>[c.connector,c.path,c.state]).sort(),[['crm',`${path} :: winbackPost()`,'removed'],['unassigned',`${path} :: reviewsList()`,'added']].sort());
 assert.deepEqual(Object.keys(splitPhpMethods('<?php\r\nclass A {\r\n  public static function one(): void {}\r\n  private static function two() {}\r\n}')),['one','two']);
});
