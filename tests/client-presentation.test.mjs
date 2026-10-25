import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {buildClientPresentation,integrationStories,presentationPresets,validatePresentationSelection} from '../lib/client-presentation.ts';
import {compileClientBackbone,backboneModuleIds} from '../lib/client-backbone.ts';
import {dossierWorkspaceFixture} from './helpers/dossier-workspace-fixture.mjs';

const profile=JSON.parse(readFileSync(new URL('../examples/client-backbone/restaurant.json',import.meta.url)));
test('each visual module maps to the real compiler catalog, with examples clearly distinguished from execution',()=>{
  assert.deepEqual(Object.keys(integrationStories).sort(),[...backboneModuleIds].sort());
  for(const id of backboneModuleIds){const model=buildClientPresentation({...profile,modules:[id]});assert.deepEqual(model.plan,compileClientBackbone({...profile,modules:[id]}));assert.equal(model.cards.find(row=>row.id===id).included,true);assert.equal(model.cards.find(row=>row.id===id).story.steps.length,3);assert.match(model.demoLabel,/no real order, payment or message/);assert.equal(model.plan.verification.deployed,false);}
});
test('diagram lines and group counts come only from selected dependencies and update when the selection changes',()=>{
  const foundation=buildClientPresentation({...profile,modules:presentationPresets('restaurant')[0].modules}),orders=buildClientPresentation({...profile,modules:['pickup','accounts','email']});
  assert.equal(foundation.groups.find(row=>row.id==='experience').selected,0);assert.equal(foundation.groups.find(row=>row.id==='operations').selected,0);
  assert.ok(orders.groups.find(row=>row.id==='experience').selected>0);assert.ok(orders.edges.length>foundation.edges.length);
  for(const edge of orders.edges){assert.notEqual(edge.from,edge.to);assert.ok(edge.modules.every(id=>orders.plan.modules.some(row=>row.id===id)));for(const id of edge.modules)assert.ok(orders.plan.modules.find(row=>row.id===id).dependencies.some(dep=>integrationStories[dep].group===edge.from&&integrationStories[id].group===edge.to));}
  assert.equal(orders.groups.reduce((total,row)=>total+row.selected,0),orders.plan.modules.length);
});
test('presets preserve vertical and runtime limits while required dependencies cannot appear as removed',()=>{
  const general=JSON.parse(readFileSync(new URL('../examples/client-backbone/general.json',import.meta.url)));
  for(const preset of presentationPresets('general'))assert.equal(buildClientPresentation({...general,modules:preset.modules}).plan.blockers.length,0);
  const selected=buildClientPresentation({...profile,runtime:'php',modules:['payments']});assert.equal(selected.cards.find(row=>row.id==='payments').support.status,'adapter-required');assert.ok(selected.plan.blockers.some(row=>row.moduleId==='payments'));
  const menu=selected.cards.find(row=>row.id==='menu');assert.equal(menu.included,true);assert.equal(menu.explicit,false);assert.ok(menu.requiredBy.includes('Pickup orders and kitchen'));
  assert.throws(()=>validatePresentationSelection({runtime:'php',modules:['menu'],apiKey:'DO_NOT_COPY'}),/only/);
});

const fixture=await dossierWorkspaceFixture(),businessId=fixture.data.businessId,workspaceId=fixture.shim.sqlite.prepare('SELECT workspace_id FROM businesses WHERE id=?').get(businessId).workspace_id;
const route=await import('../app/api/client-presentation/route.ts'),owner='workspace-ui-fixture@growth-os.local';
const put=(selection,revision,id=businessId)=>route.PUT(new Request('http://localhost/api/client-presentation',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({businessId:id,selection,revision})}));
const get=(id=businessId)=>route.GET(new Request('http://localhost/api/client-presentation?businessId='+encodeURIComponent(id)));
const selection={runtime:'php',modules:['pickup','reservations','email'],deliveryTarget:'render-demo',previewOrigin:'https://preview.example'};
test('saving and reopening actual selections uses business-scoped versioned plans and does not create research or execution',async()=>{
  const before=fixture.counts();assert.equal((await (await get()).json()).proposal,null);
  const saved=await put(selection,0);assert.equal(saved.status,200,await saved.clone().text());const first=(await saved.json()).proposal;assert.equal(first.revision,1);assert.deepEqual(first.selection,validatePresentationSelection(selection));
  const reopened=(await (await get()).json()).proposal;assert.deepEqual(reopened,first);assert.deepEqual(fixture.counts(),before);
  const dossierRoute=await import('../app/api/unified-dossier/route.ts'),dossier=await (await dossierRoute.GET(new Request('http://localhost/api/unified-dossier?businessId='+businessId))).json();assert.deepEqual(dossier.clientIntegrationSelection,first);
  const {siteDeliveryPlan}=await import('../lib/site-delivery-plan.ts');const handoff=siteDeliveryPlan(dossier);assert.equal(handoff.runtime,'php');assert.deepEqual(handoff.backend.profile.modules,first.selection.modules);assert.equal(handoff.backend.profile.deliveryTarget,'render-demo');assert.equal(handoff.backend.profile.previewOrigin,'https://preview.example');assert.equal(handoff.backend.deliveryPackage.id,'render-demo');
  const row=fixture.shim.sqlite.prepare('SELECT category,content_json FROM growth_artifact_versions WHERE business_id=?').get(businessId);assert.equal(row.category,'plans');assert.deepEqual(JSON.parse(row.content_json),first.selection);
});
test('stale and concurrent saves cannot silently overwrite a later client selection',async()=>{
  assert.equal((await put({runtime:'node',modules:['seo']},0)).status,409);
  const attempts=await Promise.all([put({runtime:'node',modules:['menu']},1),put({runtime:'php',modules:['accounts']},1)]);
  assert.deepEqual(attempts.map(row=>row.status).sort(),[200,409]);assert.equal((await (await get()).json()).proposal.revision,2);
  assert.equal(fixture.shim.sqlite.prepare('SELECT COUNT(*) n FROM growth_artifact_versions WHERE business_id=?').get(businessId).n,2);
});
test('selection endpoints reject foreign business scope, unauthenticated access, invalid fields and private inputs',async()=>{
  const before=fixture.shim.sqlite.prepare('SELECT COUNT(*) n FROM growth_artifact_versions').get().n;
  assert.ok((await put(selection,0,'unknown-foreign-business')).status>=400);
  assert.ok((await put({...selection,secret:'DO_NOT_COPY'},2)).status>=400);
  process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='other-selection@growth-os.local';try{assert.ok((await get()).status>=400);assert.ok((await put(selection,0)).status>=400);}finally{process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=owner;}
  process.env.GROWTH_OS_REQUIRE_AUTH='true';try{assert.ok((await get()).status>=400);assert.ok((await put(selection,0)).status>=400);}finally{process.env.GROWTH_OS_REQUIRE_AUTH='false';}
  assert.equal(fixture.shim.sqlite.prepare('SELECT COUNT(*) n FROM growth_artifact_versions').get().n,before);
});
test('read-only members can view proposals while assigned business scope still blocks unrelated reads and saves',async()=>{
  const now=new Date().toISOString();fixture.shim.sqlite.prepare("INSERT INTO workspace_members(id,workspace_id,email,role,business_scope_json,status,invited_by,created_at,updated_at) VALUES(?,?,?,'viewer','[\"*\"]','active','test',?,?)").run('presentation-viewer',workspaceId,'presentation-viewer@example.com',now,now);
  process.env.GROWTH_OS_LOCAL_OWNER_EMAIL='presentation-viewer@example.com';
  try{assert.equal((await get()).status,200);const denied=await put(selection,2);assert.ok(denied.status>=400);assert.match((await denied.json()).error,/read-only/);
    fixture.shim.sqlite.prepare("UPDATE workspace_members SET role='admin',business_scope_json='[\"unrelated-business\"]' WHERE id='presentation-viewer'").run();
    const forbidden=await get();assert.ok(forbidden.status>=400);assert.match((await forbidden.json()).error,/scope/);assert.ok((await put(selection,2)).status>=400);
  }finally{process.env.GROWTH_OS_LOCAL_OWNER_EMAIL=owner;}
});
test('client presentation renders escaped business text, private-free narrative and the same proposed module count',async()=>{
  mkdirSync('node_modules/.cache',{recursive:true});const directory=mkdtempSync(join(process.cwd(),'node_modules/.cache/client-presentation-')),entry=join(directory,'presentation.mjs');
  try{
    await build({entryPoints:['app/dossier/client-integration-presentation.tsx'],bundle:true,platform:'node',format:'esm',outfile:entry,external:['react','react/jsx-runtime']});const {ClientIntegrationPresentation}=await import(pathToFileURL(entry).href),value={...profile,displayName:'<img src=x onerror=alert(1)>'};
    const html=renderToStaticMarkup(createElement(ClientIntegrationPresentation,{profile:value,onChange:()=>{},onClose:()=>{},onSave:()=>{},onExport:()=>{},onReload:()=>{},dirty:false,saving:false,canSave:true,revision:0,error:''}));
    assert.match(html,/<dialog/);assert.match(html,/Client walkthrough/i);assert.match(html,/Explore your system/);assert.ok(html.includes('&lt;img'));assert.ok(!html.includes('<img src=x'));assert.ok(html.includes(compileClientBackbone(profile).modules.length+' modules in your proposal'));assert.ok(!html.includes('secret_encrypted'));assert.match(html,/Draft proposal/);
  }finally{rmSync(directory,{recursive:true,force:true});}
});
