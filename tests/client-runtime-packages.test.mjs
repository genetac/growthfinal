import './helpers/alias-loader.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {clientRuntimePackages,clientSourceRelease,validatePreviewOrigin,validateDeliveryTarget} from '../lib/client-runtime-packages.ts';
import {validatePresentationSelection,buildClientPresentation} from '../lib/client-presentation.ts';
import {compileClientBackbone} from '../lib/client-backbone.ts';
const profile=JSON.parse(readFileSync(new URL('../examples/client-backbone/restaurant.json',import.meta.url)));
test('all delivery choices match their actual runtime and remain connected to the same module plan',()=>{
  const registry=JSON.parse(readFileSync(new URL('../public/client-kits/registry.json',import.meta.url),'utf8'));assert.equal(registry.release,clientSourceRelease);
  for(const kit of clientRuntimePackages){const selection=validatePresentationSelection({runtime:kit.runtime,deliveryTarget:kit.id,previewOrigin:'https://preview.example/',modules:['visual-editor','site-ai']});const plan=compileClientBackbone({...profile,...selection});assert.equal(plan.deliveryPackage.id,kit.id);assert.equal(plan.profile.previewOrigin,'https://preview.example');assert.deepEqual(buildClientPresentation(plan.profile).plan,plan);assert.ok(plan.connections.some(row=>row.id==='client.ai'&&row.state==='not-verified'));assert.ok(plan.contracts.documents.blockTypes.includes('rich'));assert.equal(plan.verification.deployed,false);}
  for(const kit of clientRuntimePackages){const entry=registry.packages.find(row=>row.target===kit.id);assert.ok(entry);assert.equal(kit.file,'/client-kits/'+entry.file);assert.equal(entry.sourceRelease,clientSourceRelease);assert.equal(compileClientBackbone({...profile,runtime:kit.runtime,deliveryTarget:kit.id}).sourceRelease,clientSourceRelease);}
  assert.throws(()=>validateDeliveryTarget('render-demo','node'),/match/);assert.throws(()=>validateDeliveryTarget('unknown','php'),/supported/);
});
test('saved preview links cannot contain credentials, tracking queries, paths or executable protocols',()=>{
  for(const url of ['https://u:p@preview.example','javascript:alert(1)','https://preview.example/?token=x','https://preview.example/admin','http://public.example','https://preview.example/#key'])assert.throws(()=>validatePreviewOrigin(url));
  assert.equal(validatePreviewOrigin('http://127.0.0.1:3000/'),'http://127.0.0.1:3000');assert.equal(validatePreviewOrigin(''),'');
  assert.deepEqual(validatePresentationSelection({runtime:'node',modules:['email']}),{runtime:'node',modules:['email']});
});
test('distributed runtime kits exclude private rows and credentials, initialize once and preserve original owner and key',()=>{
  const script=new URL('../scripts/verify-client-kits.py',import.meta.url),result=spawnSync('python',[script.pathname],{encoding:'utf8',timeout:30000});assert.equal(result.status,0,result.stderr||result.stdout);const report=JSON.parse(result.stdout);assert.equal(report.status,'PASS');assert.equal(report.packages.length,3);
});
test('read-only reference ships without executable scripts or working submissions',()=>{
  const html=readFileSync(new URL('../public/client-reference/rc15/index.html',import.meta.url),'utf8');assert.ok(!/<script\b/i.test(html));assert.ok(!/\son(?:click|load|error)=/i.test(html));assert.ok(/form-action 'none'/.test(html));const css=html.match(/href="(\/client-reference\/rc15\/_next\/static\/[^\"]+\.css)"/);assert.ok(css,'Reference must use exported CSS');assert.ok(readFileSync(new URL('../public'+css[1],import.meta.url)).length>0);assert.ok(readFileSync(new URL('../public/client-reference/rc15/seed/proto-0.webp',import.meta.url)).length>0);
});
