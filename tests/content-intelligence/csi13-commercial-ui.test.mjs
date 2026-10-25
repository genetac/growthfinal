import '../helpers/alias-loader.mjs';
import test from 'node:test';import assert from 'node:assert/strict';
const {buildClientPresentation}=await import('../../lib/client-presentation.ts');
test('CSI13: visual selections reflect dependencies without executing transactions',()=>{const model=buildClientPresentation({schemaVersion:1,clientId:'synthetic',displayName:'Synthetic',runtime:'node',vertical:'restaurant',origin:'https://synthetic.example',designId:'calm-local',market:{city:'Vilnius',country:'Lithuania',locale:'lt-LT',timeZone:'Europe/Vilnius',currency:'EUR'},modules:['loyalty']});assert.equal(model.cards.find(row=>row.id==='accounts').included,true);assert.equal(model.plan.verification.deployed,false);assert.match(model.demoLabel,/no real order, payment or message/);});
