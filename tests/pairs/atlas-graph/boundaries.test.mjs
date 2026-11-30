import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,cpSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {atlasGraph,atlasNode,atlasCapability,atlasClosure,atlasRecommend,atlasClientView,AtlasError} from '../../../lib/atlas.ts';

const root=resolve(import.meta.dirname,'../../..');

test('unknown nodes and capabilities are refused, never guessed',()=>{
  assert.throws(()=>atlasNode('cap:not-a-module'),AtlasError);
  assert.throws(()=>atlasNode('crm'),AtlasError,'bare keys are not node ids');
  assert.throws(()=>atlasCapability('<script>'),AtlasError);
  assert.throws(()=>atlasRecommend({selected:['crm','made-up']}),AtlasError);
  assert.throws(()=>atlasRecommend({selected:['crm'],existing:['made-up']}),AtlasError);
  assert.throws(()=>atlasClosure('crm'),AtlasError,'a string is not a selection');
  assert.throws(()=>atlasClosure(Array(500).fill('crm')),AtlasError,'oversized selections are refused');
});

test('the customer view carries no internal source paths, notes or endpoints',()=>{
  for(const node of atlasGraph.nodes){
    const view=atlasClientView(node);
    assert.ok(!('admin' in view),node.id);
    const text=JSON.stringify(view);
    assert.ok(!/\b(lib|app|client-runtime-adapters|scripts)\/[\w./-]+\.(ts|tsx|mjs|php)\b/.test(text),node.id+' leaks a source path');
    assert.ok(!/\/api\/admin\//.test(text),node.id+' leaks an admin endpoint');
  }
});

test('the graph is complete, acyclic for prerequisites and keeps unknown prices unknown',()=>{
  const ids=new Set(atlasGraph.nodes.map(node=>node.id));
  assert.equal(ids.size,atlasGraph.nodes.length);
  for(const edge of atlasGraph.edges){assert.ok(ids.has(edge.from),edge.from);assert.ok(ids.has(edge.to),edge.to);}
  for(const node of atlasGraph.nodes)if(node.kind==='capability'){
    assert.ok(node.price===null||(Number.isInteger(node.price)&&node.price>0),node.id);
    assert.ok(['kit','pack','partial','service','none'].includes(node.status));
    assert.equal(atlasClosure([node.key]).filter(key=>key===node.key).length,1);
  }
  for(const node of atlasGraph.nodes)if(node.kind==='connection')assert.notEqual(node.title,node.key,'every connection has a plain label');
});

test('a stale committed graph fails verification instead of being served',()=>{
  const dir=mkdtempSync(join(tmpdir(),'atlas-stale-'));
  try{
    for(const path of ['lib','scripts','client-runtime-adapters/modules'])cpSync(join(root,path),join(dir,path),{recursive:true});
    const target=join(dir,'lib/atlas.generated.ts');
    assert.equal(spawnSync(process.execPath,['scripts/build-atlas.mjs'],{cwd:dir,encoding:'utf8'}).status,0,'a fresh copy verifies');
    writeFileSync(target,readFileSync(target,'utf8').replace('"title":"Unified CRM','"title":"Edited CRM'));
    const edited=spawnSync(process.execPath,['scripts/build-atlas.mjs'],{cwd:dir,encoding:'utf8'});
    assert.notEqual(edited.status,0);assert.match(edited.stderr,/stale/);
    const labels=join(dir,'lib/atlas-labels.ts');
    writeFileSync(labels,readFileSync(labels,'utf8').replace("'email.smtp': 'Email sent through the client’s mail provider',",''));
    const unlabeled=spawnSync(process.execPath,['scripts/build-atlas.mjs','--write'],{cwd:dir,encoding:'utf8'});
    assert.notEqual(unlabeled.status,0,'a connection without a label is refused');
    assert.match(unlabeled.stderr,/email\.smtp/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
