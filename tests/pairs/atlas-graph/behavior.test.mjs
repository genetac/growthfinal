import {test} from 'node:test';
import assert from 'node:assert/strict';
import {atlasGraph,atlasNode,atlasCapability,atlasClosure,atlasRecommend,atlasBuildPreview,atlasNeighbourhood,atlasSearch} from '../../../lib/atlas.ts';
import {solutions,compileSolutionScope} from '../../../lib/solution-catalog.ts';
import {clientModulePackMeta} from '../../../lib/client-module-packs-meta.generated.ts';
import {backboneModules} from '../../../lib/client-backbone.ts';
import {moduleConnections} from '../../../lib/module-connections.ts';
import {businessJourneys} from '../../../lib/business-growth-plan.ts';

const count=kind=>atlasGraph.nodes.filter(node=>node.kind===kind).length;
const capabilityKinds=['requires','needs-unless-existing','included','recommends','conditional'];

test('the graph holds every catalog capability, pack, kit module and journey from the sources',()=>{
  assert.equal(count('capability'),solutions.length);
  assert.equal(count('pack'),clientModulePackMeta.length);
  assert.equal(count('pack')+count('core-module'),backboneModules.length);
  assert.equal(count('journey'),businessJourneys.length);
  const relations=atlasGraph.edges.filter(edge=>capabilityKinds.includes(edge.kind));
  assert.equal(relations.length,moduleConnections.length,'one Atlas edge per merged capability relationship');
  for(const link of moduleConnections)assert.ok(relations.some(edge=>edge.from==='cap:'+link.from&&edge.to==='cap:'+link.to),link.id);
  for(const [kind,total] of Object.entries(atlasGraph.counts.edges))assert.equal(atlasGraph.edges.filter(edge=>edge.kind===kind).length,total);
});

test('catalog prerequisites are the only automatically added edges and closure matches the scope compiler',()=>{
  for(const s of solutions){
    const auto=atlasGraph.edges.filter(edge=>edge.from==='cap:'+s.id&&edge.kind==='requires').map(edge=>atlasNode(edge.to).key).sort();
    assert.deepEqual(auto,[...s.requires].sort(),s.id);
    assert.deepEqual(atlasClosure([s.id]),compileSolutionScope([s.id]).map(row=>row.id).sort(),s.id);
  }
});

test('a recommendation explains the full kit without adding optional partners',()=>{
  const result=atlasRecommend({selected:['ecommerce','web-chat'],runtime:'node'});
  assert.deepEqual(result.explicit.map(row=>row.key),['ecommerce','web-chat']);
  assert.ok(result.auto.some(row=>row.key==='human-handoff'&&row.because.length),'prerequisite is added with its reason');
  assert.ok(result.included.some(row=>row.key==='payments'),'bundled scope is shown as included');
  for(const row of result.suggested)assert.ok(!atlasClosure(['ecommerce','web-chat']).includes(row.key),'suggestions stay outside the package');
  assert.equal(result.price.total,result.price.explicit+result.price.automatic);
  assert.equal(result.price.currency,'EUR');
  assert.ok(result.connections.length>0&&result.connections.every(row=>row.state==='not-verified'));
  assert.deepEqual(atlasRecommend({selected:['web-chat','ecommerce'],runtime:'node'}),result,'order of selection does not change the result');
});

test('existing systems cover needs without being priced again',()=>{
  const needs=atlasGraph.edges.filter(edge=>edge.kind==='needs-unless-existing'&&!atlasClosure([atlasNode(edge.from).key]).includes(atlasNode(edge.to).key));
  assert.ok(needs.length>0,'at least one need is outside the automatic closure');
  const from=atlasNode(needs[0].from).key,to=atlasNode(needs[0].to).key;
  const without=atlasRecommend({selected:[from]}),covered=atlasRecommend({selected:[from],existing:[to]});
  assert.ok(without.neededUnlessExisting.some(row=>row.key===to));
  assert.ok(covered.coveredByExisting.some(row=>row.key===to));
  assert.ok(!covered.neededUnlessExisting.some(row=>row.key===to));
  assert.equal(covered.price.total,without.price.total);
});

test('the build preview reuses the backbone compiler and reports runtime and vertical blockers',()=>{
  const php=atlasBuildPreview(['website','crm'],{runtime:'php'}),node=atlasBuildPreview(['website','crm'],{runtime:'node'});
  assert.equal(php.runtime,'php');assert.equal(node.runtime,'node');
  assert.ok(php.modules.some(row=>row.key==='crm'));
  const restaurantOnly=backboneModules.find(row=>row.restaurantOnly);
  const capability=solutions.find(s=>s.modules.includes(restaurantOnly.id));
  const general=atlasBuildPreview([capability.id],{vertical:'general'});
  assert.ok(general.blockers.some(row=>row.code==='vertical-adapter-required'));
  assert.equal(atlasBuildPreview([capability.id],{vertical:'restaurant'}).blockers.filter(row=>row.code==='vertical-adapter-required').length,0);
});

test('neighbourhood and search give navigable, labelled relationships',()=>{
  const crm=atlasNeighbourhood('cap:crm');
  assert.ok(crm.out.length>0&&crm.in.length>0);
  for(const row of [...crm.out,...crm.in])assert.ok(row.label&&row.node.title);
  assert.equal(atlasCapability('crm').id,'cap:crm');
  assert.ok(atlasSearch('booking',{kinds:['capability']}).some(row=>row.key==='appointments'));
  assert.equal(atlasSearch('',{kinds:['pack'],limit:200}).length,count('pack'));
});
