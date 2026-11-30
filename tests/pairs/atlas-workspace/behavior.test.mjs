import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {atlasGraph,atlasEdges,atlasNode} from '../../../lib/atlas.ts';
import {atlasMapModel,atlasMapLayout,atlasSelection,atlasConnectModel,atlasPacksModel,atlasKitModel,atlasViews,atlasPresets,atlasJourney} from '../../../lib/atlas-workspace.ts';
import {moduleWorkspaceModel} from '../../../lib/module-workspace.ts';
import {moduleConnections} from '../../../lib/module-connections.ts';
import {solutions} from '../../../lib/solution-catalog.ts';
import {clientModulePackMeta} from '../../../lib/client-module-packs-meta.generated.ts';
import {engineRoadmap} from '../../../lib/engine-roadmap.generated.ts';

const root=resolve(import.meta.dirname,'../../..');
const source=path=>readFileSync(resolve(root,path),'utf8');

test('every catalog area is reachable on the map and in each group, with its selection state',()=>{
  const model=atlasMapModel({explicit:['ecommerce','web-chat']});
  const keys=model.groups.flatMap(group=>group.nodes.map(node=>node.key));
  assert.equal(keys.length,solutions.length);assert.deepEqual(new Set(keys),new Set(solutions.map(s=>s.id)));
  const workspace=moduleWorkspaceModel(['ecommerce','web-chat']),selection=atlasSelection(['ecommerce','web-chat']);
  assert.deepEqual(new Set(selection.all),new Set(workspace.selected),'the Atlas and the workspace agree on the package');
  assert.deepEqual(new Set(selection.auto),new Set(workspace.required));
  for(const node of model.groups.flatMap(group=>group.nodes))
    assert.equal(node.selection,selection.explicit.includes(node.key)?'explicit':selection.auto.includes(node.key)?'auto':'none',node.key);
  const selectedOnly=atlasMapModel({explicit:['ecommerce','web-chat'],group:'selected'});
  assert.deepEqual(selectedOnly.groups.flatMap(group=>group.nodes.map(node=>node.key)).sort(),[...selection.all].sort());
  const layout=atlasMapLayout(model.groups);
  for(const key of keys)assert.ok(layout.anchors.has(key),key+' has a place on the canvas');
});

test('selecting an area shows exactly its labelled catalog relationships',()=>{
  for(const key of ['crm','website','ecommerce']){
    const model=atlasMapModel({explicit:[],active:key});
    const expected=moduleConnections.filter(link=>link.from===key||link.to===key).map(link=>link.from+'>'+link.to).sort();
    assert.deepEqual(model.edges.map(edge=>edge.from+'>'+edge.to).sort(),expected,key);
    assert.ok(model.edges.every(edge=>edge.label&&['requires','needs-unless-existing','included','recommends','conditional'].includes(edge.kind)));
  }
});

test('connect shows what an area needs, bundles, suggests, is used by and is built from',()=>{
  const model=atlasConnectModel({focus:'ecommerce',explicit:['ecommerce']});
  const out=atlasEdges('cap:ecommerce','out',['requires','needs-unless-existing']).length,partners=atlasEdges('cap:ecommerce','out',['included','recommends','conditional']).length;
  assert.equal(model.needs.length,out);assert.equal(model.partners.length,partners);
  assert.equal(model.usedBy.length,atlasEdges('cap:ecommerce','in',['requires','needs-unless-existing','included','recommends','conditional']).length);
  assert.deepEqual(model.builtOn.map(row=>row.id).sort(),atlasEdges('cap:ecommerce','out',['built-from']).map(edge=>edge.to).sort());
  assert.ok(model.needs.filter(row=>row.kind==='requires').every(row=>row.inPackage),'prerequisites are already in the package');
  assert.equal(model.focus.selection,'explicit');
  for(const journey of model.journeys)assert.ok(journey.steps.some(step=>step.key==='ecommerce'));
  const crm=atlasConnectModel({focus:'crm',explicit:[],audience:'admin'});
  assert.ok(crm.connections.every(row=>row.for.length>0));
});

test('packs list every module pack once, linked back to the areas they serve',()=>{
  const withPack=solutions.find(s=>atlasEdges('cap:'+s.id,'out',['built-from']).some(edge=>atlasNode(edge.to).kind==='pack'));
  const groups=atlasPacksModel({audience:'admin',explicit:[withPack.id]});
  const packs=groups.flatMap(group=>group.packs);
  assert.equal(packs.length,clientModulePackMeta.length);
  assert.equal(new Set(packs.map(pack=>pack.key)).size,packs.length);
  for(const pack of packs){
    assert.ok(pack.serves.length>0,pack.key+' serves at least one area');
    for(const row of pack.serves)assert.ok(atlasEdges('cap:'+row.key,'out',['built-from']).some(edge=>atlasNode(edge.to).key===pack.key));
  }
  assert.ok(packs.some(pack=>pack.inPackage),'packs behind the selection are marked');
});

test('the full kit, the build review and the inspector share one model and keep existing systems unpriced',()=>{
  const kit=atlasKitModel({explicit:['ecommerce','web-chat'],runtime:'php'});
  assert.equal(kit.build.runtime,'php');assert.ok(kit.intake.within);
  assert.equal(atlasKitModel({explicit:[]}),null);
  const need=atlasGraph.edges.find(edge=>edge.kind==='needs-unless-existing'&&!atlasSelection([atlasNode(edge.from).key]).all.includes(atlasNode(edge.to).key));
  const from=atlasNode(need.from).key,to=atlasNode(need.to).key;
  const covered=atlasKitModel({explicit:[from],existing:[to]});
  assert.ok(covered.coveredByExisting.some(row=>row.key===to));
  assert.equal(covered.price.total,atlasKitModel({explicit:[from]}).price.total);
  const workspace=source('app/module-system-workspace.tsx');
  assert.match(workspace,/<AtlasExplorer /);assert.match(workspace,/<AtlasKit /);
  assert.match(source('app/ui/architecture-map.tsx'),/<AtlasMap /,'project and customer maps use the same Atlas map');
});

test('views, presets, journeys and the roadmap come from generated sources',()=>{
  assert.deepEqual(atlasViews('admin').map(row=>row.id),['map','connect','packs','plan']);
  assert.deepEqual(atlasViews('user').map(row=>row.id),['map','connect','packs']);
  assert.ok(atlasPresets().length>0&&atlasPresets().every(row=>row.capabilities.length>0));
  const journey=atlasJourney('bookings',atlasSelection(['appointments']));
  assert.ok(journey.steps.length>1);
  const doc=JSON.parse(source('docs/current/ENGINE-ROADMAP.json'));
  assert.deepEqual(engineRoadmap.milestones.map(row=>row.id),doc.milestones.map(row=>row.id));
  for(const row of engineRoadmap.milestones){
    if(row.state==='verified')assert.ok(row.receipt&&row.pair&&row.receipt.file.startsWith('tests/completed/'+row.pair+'-'));
    else assert.equal(row.receipt,null);
  }
  assert.equal(engineRoadmap.milestones.find(row=>row.id==='M1').state,'verified');
  assert.equal(engineRoadmap.milestones.find(row=>row.id==='M0').state,'open-gate');
});
