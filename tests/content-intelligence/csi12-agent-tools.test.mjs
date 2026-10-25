import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {commercialCapability}=await import('../../lib/engine-capabilities.ts');
test('CSI12: AI proposals cannot turn advertising into executable capability',()=>{assert.equal(commercialCapability('advertising').state,'draft-only');assert.throws(()=>commercialCapability('automatic-ranking-guarantee'));assert.ok(commercialCapability('launch').inputs.includes('exact approval'));});
