import test from 'node:test';
import assert from 'node:assert/strict';
import {planSelection} from '../../../src/catalog.mjs';
test('invalid, duplicate and implicit connections cannot be represented as ready',()=>{
 assert.throws(()=>planSelection({selected:[{id:'missing',mode:'manual'}]}),/unknown/);
 assert.throws(()=>planSelection({selected:[{id:'cash-flow',mode:'manual'},{id:'cash-flow',mode:'manual'}]}),/duplicate/);
 assert.throws(()=>planSelection({selected:[{id:'cash-flow',mode:'manual'}],connections:[{from:'cash-flow',to:'invoicing'}]}),/explicitly selected/);
 assert.throws(()=>planSelection({selected:[{id:'cash-flow',mode:'manual'},{id:'invoicing',mode:'manual'}],connections:[{from:'cash-flow',to:'invoicing'}]}),/connected mode/);
 assert.equal(planSelection({runtime:'php',selected:[{id:'cash-flow',mode:'manual'}]}).activationReady,false);
});
