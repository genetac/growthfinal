import test from 'node:test';import assert from 'node:assert/strict';
import {normalizePresetQualification,presetOfferPolicy} from '../../../lib/preset-qualification.ts';
import {shim,api,request,publish,intake} from './fixture.mjs';
test('qualification needs a specific runtime, working-preset reference and capacity reference',()=>{
 assert.equal(normalizePresetQualification(undefined),null);assert.equal(normalizePresetQualification({}),null);
 assert.throws(()=>normalizePresetQualification({runtime:'other',system:'Fixture board',presetReference:'documented test',capacityReference:'capacity reviewed'}),/runtime/);
 assert.throws(()=>normalizePresetQualification({runtime:'node',system:'ok',presetReference:'documented test',capacityReference:'capacity reviewed'}),/system/);
 assert.throws(()=>normalizePresetQualification({runtime:'node',system:'Fixture board',presetReference:'documented test'}),/capacity/);
 assert.equal(presetOfferPolicy('field-service','from',1490,null).blockedLegacy,true);assert.equal(presetOfferPolicy('field-service','custom',null,null).blockedLegacy,false);assert.equal(presetOfferPolicy('website','from',1490,null).blockedLegacy,false);
});
test('legacy unverified prices cannot create new requests, while the original quote receipt stays retryable',async()=>{
 const first=await publish(),input=intake(first.catalog,first.token,'preset:legacy-fixture-001'),old=await api.registerWelcomeProject(input);
 shim.sqlite.prepare("UPDATE agency_service_catalog_items SET price_type='from',amount=1490 WHERE code='service.welcome-field-service'").run();
 const current=await api.publicWelcomeCatalog(first.token);assert.equal(current.offers.find(o=>o.key==='field-service').enabled,false);assert.equal(current.offers.find(o=>o.key==='field-service').amount,null);assert.equal(current.offers.find(o=>o.key==='field-service').priceType,'custom');assert.equal((await api.registerWelcomeProject(input)).reference,old.reference);
 await assert.rejects(()=>api.registerWelcomeProject({...input,catalogHash:current.catalogHash,idempotencyKey:'preset:legacy-fixture-002'}),/no longer offered/);
 const state=await api.welcomeAdminState(request());assert.equal(state.offers.find(o=>o.key==='field-service').amount,1490);const bad=state.offers.map(o=>o.key==='field-service'?{...o,enabled:true,qualification:{runtime:'node',system:'Fixture board',presetReference:'evidence only',capacityReference:''}}:o);
 await assert.rejects(()=>api.publishWelcomeOffers(request(),{offers:bad,catalogHash:state.catalogHash,confirmPricing:true}),/capacity/);assert.equal(shim.sqlite.prepare("SELECT amount FROM agency_service_catalog_items WHERE code='service.welcome-field-service'").get().amount,1490);
});
