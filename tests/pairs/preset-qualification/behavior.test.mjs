import test from 'node:test';import assert from 'node:assert/strict';
import {shim,api,request,publish,intake} from './fixture.mjs';
const ids=['field-service','check-in','member-mobile'];
test('unevidenced presets remain selectable as custom quotes and qualified work can be priced',async()=>{
 const first=await publish();for(const id of ids){const o=first.catalog.offers.find(x=>x.key===id);assert.equal(o.enabled,true,id);assert.equal(o.priceType,'custom',id);assert.equal(o.amount,null,id);}
 assert.equal(first.catalog.offers.find(x=>x.key==='plan-partner').amount,2499);const receipt=await api.registerWelcomeProject(intake(first.catalog,first.token,'preset:quote-fixture-001'));const order=shim.sqlite.prepare('SELECT intake_snapshot_json FROM agency_order_requests WHERE public_reference=?').get(receipt.reference),plan=JSON.parse(order.intake_snapshot_json).welcomePlan;assert.equal(plan.cart[0].amount,null);assert.equal(plan.estimate[0].quoted,1);
 const state=await api.welcomeAdminState(request()),marker='CONTROLLED_PRIVATE_PRESET_REFERENCE';const offers=state.offers.map(o=>o.key==='field-service'?{...o,amount:1490,enabled:true,qualification:{runtime:'node',system:'Fixture board v1',presetReference:marker,capacityReference:'Controlled capacity review'}}:o);
 const second=await publish(offers),o=second.catalog.offers.find(x=>x.key==='field-service');assert.equal(o.enabled,true);assert.equal(o.priceType,'from');assert.equal(o.amount,1490);assert.doesNotMatch(JSON.stringify(second.catalog),new RegExp(marker));assert.equal(second.state.offers.find(x=>x.key==='field-service').qualification.presetReference,marker);assert.equal(JSON.parse(order.intake_snapshot_json).welcomePlan.cart[0].amount,null);
});
