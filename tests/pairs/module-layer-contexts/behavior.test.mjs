import test from 'node:test';import assert from 'node:assert/strict';
import {moduleLayerEvidenceState,normalizeModuleLayerCheck} from '../../../lib/module-layer-evidence.ts';
import {sample,event,now} from '../module-layer-evidence/helpers.mjs';
import {render} from '../module-layer-ui/helpers.mjs';

test('manual, controlled, intended-runtime and each provider keep independent results for the same layer',()=>{
 const records=[
  event(1,{checkId:'delivery',kind:'provider',integrationId:'stripe-prod',providerReference:'stripe-receipt-1',result:'failed',exceptions:'Provider rejected.'}),
  event(2,{checkId:'delivery',kind:'manual-review',actual:'Design reviewed.'}),
  event(3,{checkId:'delivery',kind:'provider',integrationId:'paypal-prod',providerReference:'paypal-receipt',actual:'PayPal accepted.'}),
  event(4,{checkId:'delivery',kind:'intended-runtime',actual:'Runtime passed.'}),
  event(5,{checkId:'delivery',kind:'controlled',actual:'Fixture passed.'})
 ];
 const state=moduleLayerEvidenceState(records,'crm','business-a',now),items=state.layers.find(l=>l.id==='data').observations;
 assert.equal(items.length,5);assert.equal(items.find(x=>x.integrationId==='stripe-prod').result,'failed');assert.equal(items.find(x=>x.integrationId==='paypal-prod').result,'passed');
 assert.deepEqual(new Set(items.map(x=>x.kind)),new Set(['provider','manual-review','intended-runtime','controlled']));assert.equal(state.recordCount,5);assert.equal('clientAccepted' in state,false);
});
test('a newer result supersedes only the exact check, integration, build, configuration and system, retaining its history',()=>{
 const records=[event(1,{checkId:'webhook',kind:'provider',integrationId:'stripe',providerReference:'receipt-1',result:'failed',exceptions:'Signature rejected.'}),event(2,{checkId:'webhook',kind:'provider',integrationId:'stripe',providerReference:'receipt-2'}),event(3,{checkId:'webhook',kind:'provider',integrationId:'stripe',providerReference:'receipt-3',build:'another-build'}),event(4,{checkId:'privacy',kind:'provider',integrationId:'stripe',providerReference:'receipt-4'}),event(5,{checkId:'webhook',kind:'provider',integrationId:'stripe',providerReference:'receipt-5',configuration:'another-config'})];
 const items=moduleLayerEvidenceState(records,'crm','business-a',now).layers.find(l=>l.id==='data').observations;
 assert.equal(items.length,4);const current=items.find(x=>x.checkId==='webhook'&&x.record.payload.build==='abc123'&&x.record.payload.configuration==='config-1');assert.equal(current.record.revision,2);assert.deepEqual(current.history.map(e=>e.revision),[1]);assert.equal(current.history[0].payload.result,'failed');
});
test('the project view exposes earlier failures and distinct provider contexts',()=>{
 const events=[event(1,{checkId:'webhook',kind:'provider',integrationId:'stripe',providerReference:'receipt-1',result:'failed',exceptions:'Denied by provider.'}),event(2,{checkId:'webhook',kind:'provider',integrationId:'stripe',providerReference:'receipt-2'}),event(3,{checkId:'webhook',kind:'manual-review',actual:'Visual review.'})];
 const html=render({id:'crm',project:{target:{businessId:'business-a'},events,permissions:{work:true},historyLimited:false,revision:3},mutate:async()=>true});
 assert.match(html,/Earlier results for this exact context/);assert.match(html,/Denied by provider/);assert.match(html,/stripe/);assert.match(html,/Visual review/);assert.match(html,/name="checkId"/);assert.match(html,/name="integrationId"/);
});
test('old unscoped commands preserve their original normalized shape for stable retries',()=>{
 const value=normalizeModuleLayerCheck(sample(),now);assert.equal(Object.hasOwn(value,'checkId'),false);assert.equal(Object.hasOwn(value,'integrationId'),false);
 const items=moduleLayerEvidenceState([event(1)],'crm','business-a',now).layers.find(l=>l.id==='data').observations;assert.equal(items[0].legacyScope,true);
});
test('a legacy command keeps the original stored fingerprint and can be retried after the change',async()=>{
 const f=await import('../../helpers/project-map-fixture.mjs'),key='legacy-layer:stable-0001',before=await f.detail();
 const first=await f.command('module-layer-check',sample(),key,before.revision);
 const raw=sample({layerPlanVersion:'2026-11-03.2',solutionCatalogVersion:'2026-11-03.1'}),saved=f.shim.sqlite.prepare('SELECT payload_json FROM delivery_project_events WHERE command_id=?').get(key),payload={...JSON.parse(saved.payload_json),layerPlanVersion:raw.layerPlanVersion,solutionCatalogVersion:raw.solutionCatalogVersion};
 const {stableEvidenceJson}=await import('../../../lib/canonical-evidence.ts'),{createHash}=await import('node:crypto');
 const hash=createHash('sha256').update(stableEvidenceJson({operation:'module-layer-check',data:payload})).digest('hex');
 // Calculated from the pre-change 9df0707 normalizer and canonical command format.
 assert.equal(hash,'5f4a4a576990ccbc85bf1aee41d98556d82301b1237824fca543762419492ea3');
 f.shim.sqlite.prepare('UPDATE delivery_project_events SET payload_json=?,command_hash=? WHERE command_id=?').run(JSON.stringify(payload),hash,key);
 const retry=await f.command('module-layer-check',raw,key,before.revision);assert.equal(retry.duplicate,true);assert.equal(retry.eventId,first.eventId);
 await assert.rejects(()=>f.command('module-layer-check',{...raw,actual:'different'},key,before.revision),/different content/);
 await assert.rejects(()=>f.command('module-layer-check',raw,'legacy-layer:new-0001',before.revision),/plan changed/i);
});
