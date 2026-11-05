import test from 'node:test';
import assert from 'node:assert/strict';
import {getBlueprint,listBlueprints,validateBlueprintInput} from '../../../src/blueprints.mjs';
test('each proposed business capability has a separate data and review contract',()=>{
 const all=listBlueprints();assert.equal(all.length,22);assert.equal(new Set(all.map(x=>x.id)).size,22);
 for(const {id} of all){const b=getBlueprint(id);assert.ok(Object.keys(b.fields).length>=4);assert.ok(b.invariants.length>=2);assert.ok(b.proof.length>=3);assert.equal(b.runtimeImplementation,'node-manual-workflows');assert.equal(b.fullBusinessCapabilityImplemented,false);}
});
test('cash flow and supplier draft types are reviewable without executing a provider',()=>{
 assert.equal(validateBlueprintInput('cash-flow',{scenarioId:'s1',currency:'EUR',openingMinor:'500000',asOf:'2026-11-01',horizon:'2026-12-01'}).valid,true);
 assert.equal(validateBlueprintInput('supplier-management',{supplierId:'s1',offerId:'o1',unit:'box',currency:'EUR',unitPriceMinor:'1500',leadDays:5}).valid,true);
});
