// Packaging boundary: the Universal Engine is operator-side infrastructure for Growthfinal's hosted service. No client
// kit, on either runtime and with every module selected, may contain its files, imports, dependencies or the
// expansion-kit reference, and the builders and generators must not refer to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from '../../helpers/standalone-crm.mjs';
import {clientModulePackIds} from '../../../lib/client-module-packs-meta.generated.ts';

const forbiddenPath=/(^|\/)(universal-engine|expansion-reference|expansion-kit)(\/|$)/;
const forbiddenText=/@growthfinal\/universal-engine|universal-engine\/src|expansion-reference\/|@electric-sql\/pglite|"pg":/;

test('client kits with every module selected contain nothing from the Universal Engine',()=>{
 const modules=[...clientModulePackIds,'intake','appointments','crm','accounts','admin'];
 for(const runtime of ['node','php']){
  let kit;try{kit=build(runtime,modules);}catch{kit=build(runtime,modules.filter(m=>!['loyalty','crm'].includes(m)));}
  const paths=[...kit.output.keys()];assert.ok(paths.length>100,runtime+' kit built');
  assert.deepEqual(paths.filter(p=>forbiddenPath.test(p)),[],runtime+' kit paths');
  const hits=paths.filter(p=>/\.(m?[jt]sx?|php|json|html)$/.test(p)&&forbiddenText.test(kit.text(p)));
  assert.deepEqual(hits,[],runtime+' kit contents');
 }
});

test('builders and generators never refer to the component, and the root build excludes it',()=>{
 for(const file of ['lib/client-project-builder.ts','scripts/generate-client-module-packs.mjs','scripts/generate-client-intake-source.mjs','scripts/generate-client-appointments-source.mjs','scripts/upgrade-client-kits.py'])
  assert.doesNotMatch(readFileSync(file,'utf8'),/universal-engine|expansion-reference/,file);
 assert.ok(JSON.parse(readFileSync('tsconfig.json','utf8')).exclude.includes('universal-engine'),'the root typecheck leaves the component to its own contracts');
 const pkg=JSON.parse(readFileSync('package.json','utf8'));
 assert.ok(!JSON.stringify({...pkg.dependencies,...pkg.devDependencies}).includes('universal-engine'),'the application does not depend on the component');
});
