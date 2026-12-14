import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,cpSync,writeFileSync,readFileSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {AtlasError} from '../../../lib/atlas.ts';
import {atlasMapModel,atlasSelection,atlasConnectModel,atlasPacksModel,atlasKitModel,atlasIntakeFit,atlasJourney,atlasKnownKeys,ATLAS_INTAKE_LIMIT} from '../../../lib/atlas-workspace.ts';
import {solutions} from '../../../lib/solution-catalog.ts';

const root=resolve(import.meta.dirname,'../../..');
const leaks=text=>/\b(lib|app|client-runtime-adapters|scripts)\/[\w./-]+\.(ts|tsx|mjs|php)\b/.test(text)||/\/api\/admin\//.test(text);

test('the customer view leaks no internal paths, endpoints, notes or drafting aids',()=>{
  for(const s of solutions){
    const connect=atlasConnectModel({focus:s.id,explicit:[s.id],audience:'user'});
    assert.ok(!leaks(JSON.stringify(connect)),s.id+' connect view');
    assert.ok(connect.aids.every(row=>row.kind==='design'),s.id+' shows no internal drafting aids');
  }
  const packs=atlasPacksModel({audience:'user'});
  assert.ok(packs.flatMap(group=>group.packs).every(pack=>pack.admin===undefined));
  assert.ok(!leaks(JSON.stringify(packs)),'customer packs view');
  assert.ok(!leaks(JSON.stringify(atlasKitModel({explicit:solutions.slice(0,12).map(s=>s.id),audience:'user'}))),'customer kit');
  assert.ok(atlasPacksModel({audience:'admin'}).flatMap(group=>group.packs).some(pack=>pack.admin.notes.length>0),'Admin keeps its internal notes');
  const views=readFileSync(resolve(root,'app/atlas/atlas-packs.tsx'),'utf8');
  assert.match(views,/pack\.admin&&/,'internal notes render only when the model provides them');
});

test('areas added automatically stay in the package while what needs them is chosen',()=>{
  const chosen=solutions.find(s=>s.requires.length>0);
  const base=atlasSelection([chosen.id]),required=chosen.requires[0];
  assert.ok(base.auto.includes(required));
  assert.ok(atlasSelection([chosen.id,required].filter(key=>key!==required)).all.includes(required),'dropping a prerequisite from the explicit list does not remove it');
  const workspace=readFileSync(resolve(root,'app/module-system-workspace.tsx'),'utf8');
  assert.match(workspace,/disabled=\{model\.required\.includes\(active\)\}/,'the inspector cannot untick a required area');
});

test('the twelve-line priced intake limit is explained, never silently truncated',()=>{
  const keys=solutions.map(s=>s.id);
  assert.equal(ATLAS_INTAKE_LIMIT,12);
  assert.equal(atlasIntakeFit(keys.slice(0,12)).within,true);
  const over=atlasIntakeFit(keys.slice(0,13));
  assert.equal(over.within,false);assert.equal(over.count,13);assert.match(over.message,/12/);assert.match(over.message,/saved and exportable/);
  const kit=atlasKitModel({explicit:keys.slice(0,13)});
  assert.equal(kit.explicit.length,13,'the kit keeps every chosen area');assert.equal(kit.intake.within,false);
  assert.equal(atlasIntakeFit(['crm','retired-area','<script>']).count,1,'unknown keys are not counted');
  assert.equal(atlasIntakeFit('crm').count,0,'a string is not a selection');
});

test('hostile or stale input is ignored or refused, never guessed',()=>{
  assert.deepEqual(atlasKnownKeys(['crm','crm','nope',42,null]),['crm']);
  assert.deepEqual(atlasKnownKeys(null),[]);
  assert.equal(atlasMapModel({explicit:[],query:'<script>alert(1)</script>'}).counts.visible,0);
  assert.deepEqual(atlasMapModel({explicit:[],active:'not-an-area'}).edges,[]);
  assert.equal(atlasMapModel({explicit:[],query:'x'.repeat(5000)}).counts.visible,0);
  assert.throws(()=>atlasJourney('not-a-journey'),AtlasError);
  assert.equal(atlasConnectModel({focus:'not-an-area',explicit:[]}).focus.key,'website','an unknown focus falls back to the website area');
  assert.deepEqual(atlasMapModel({explicit:['retired-area']}).selection.explicit,[]);
});

test('the roadmap ticks a milestone only from a passing receipt and fails when stale',()=>{
  const dir=mkdtempSync(join(tmpdir(),'atlas-roadmap-'));
  const run=(...args)=>spawnSync(process.execPath,['scripts/build-engine-roadmap.mjs',...args],{cwd:dir,encoding:'utf8'});
  try{
    for(const path of ['scripts','docs/current/ENGINE-ROADMAP.json'])cpSync(join(root,path),join(dir,path),{recursive:true});
    mkdirSync(join(dir,'lib'));mkdirSync(join(dir,'tests/completed'),{recursive:true});
    for(const name of readdirSync(join(root,'tests/completed')).filter(name=>name.startsWith('atlas-graph-')))cpSync(join(root,'tests/completed',name),join(dir,'tests/completed',name));
    assert.equal(run('--write').status,0);
    const generated=()=>readFileSync(join(dir,'lib/engine-roadmap.generated.ts'),'utf8');
    assert.match(generated(),/"id":"M1"[^}]*"state":"verified"|"id":"M1".*?"receipt":\{/s);
    writeFileSync(join(dir,'tests/completed/atlas-workspace-20261130000000000.json'),JSON.stringify({pairId:'atlas-workspace',status:'completed',result:{total:3,passed:2,failed:1}}));
    assert.equal(run().status,0,'a failing receipt changes nothing');
    assert.match(generated(),/"id":"M2"[^\]]*?"receipt":null,"state":"proposed"/,'a failing receipt earns no tick');
    writeFileSync(join(dir,'tests/completed/atlas-workspace-20261130000000002.json'),JSON.stringify({pairId:'atlas-workspace',status:'completed',completedAt:'2026-11-30T00:00:00.002Z',result:{total:3,passed:3,failed:0}}));
    const stale=run();assert.notEqual(stale.status,0,'a new passing receipt makes the committed roadmap stale');assert.match(stale.stderr,/stale/);
    assert.equal(run('--write').status,0);
    assert.match(generated(),/"id":"M2"[^\]]*?"state":"verified"/,'a passing receipt ticks the milestone after regeneration');
    writeFileSync(join(dir,'tests/completed/atlas-workspace-20261130000000001.json'),'{not json');
    assert.equal(run('--write').status,0,'an unreadable receipt is ignored');
    const doc=JSON.parse(readFileSync(join(dir,'docs/current/ENGINE-ROADMAP.json'),'utf8'));
    doc.milestones.push({...doc.milestones[1]});writeFileSync(join(dir,'docs/current/ENGINE-ROADMAP.json'),JSON.stringify(doc));
    const duplicate=run('--write');assert.notEqual(duplicate.status,0);assert.match(duplicate.stderr,/unique/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
