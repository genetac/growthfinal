import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {compileClientBackbone}=await import('../../lib/client-backbone.ts');
test('CSI11: source selection does not certify provider delivery or deployment',()=>{const plan=compileClientBackbone({schemaVersion:1,clientId:'synthetic',displayName:'Synthetic',runtime:'php',vertical:'restaurant',origin:'https://synthetic.example',designId:'calm-local',market:{city:'Vilnius',country:'Lithuania',locale:'lt-LT',timeZone:'Europe/Vilnius',currency:'EUR'},modules:['payments']});assert.equal(plan.verification.deployed,false);assert.equal(plan.verification.providersVerified,false);assert.ok(plan.blockers.some(row=>row.moduleId==='payments'));});
