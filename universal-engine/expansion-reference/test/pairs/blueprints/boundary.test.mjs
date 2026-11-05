import test from 'node:test';
import assert from 'node:assert/strict';
import {validateBlueprintInput} from '../../../src/blueprints.mjs';
test('unknown fields, invalid money and inverted dates fail before a draft is considered valid',()=>{
 const x=validateBlueprintInput('cash-flow',{scenarioId:'s1',currency:'EUR',openingMinor:'12.00',asOf:'2026-11-03',horizon:'2026-11-01',unapprovedPayment:true});
 assert.equal(x.valid,false);assert.equal(x.businessRulesVerified,false);assert.equal(x.providerVerified,false);assert.equal(x.errors.length,3);
 assert.throws(()=>validateBlueprintInput('does-not-exist',{}),/unknown/);
});
