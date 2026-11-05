import test from 'node:test';
import assert from 'node:assert/strict';
import {getCatalog,planSelection} from '../../../src/catalog.mjs';
test('complete source mapping and standalone planning remain separate from installation',()=>{
 const c=getCatalog();assert.equal(c.existingAreas.length,61);assert.equal(c.candidateCapabilities.length,22);assert.equal(c.engines.length,38);
 const p=planSelection({selected:[{id:'cash-flow',mode:'manual'}]});assert.deepEqual(p.autoSelectedBusinessModules,[]);assert.equal(p.selected.length,1);assert.equal(p.activationReady,false);
});
test('optional connection requires both explicit selections',()=>{
 const p=planSelection({selected:[{id:'cash-flow',mode:'connected'},{id:'invoicing',mode:'manual'}],connections:[{from:'cash-flow',to:'invoicing'}]});assert.equal(p.connections[0].status,'proposed-disabled');
});

test('two selected manual candidates can plan an optional internal reference without a provider dependency',()=>{const p=planSelection({selected:[{id:'cash-flow',mode:'manual'},{id:'spend-control',mode:'manual'}],connections:[{from:'cash-flow',to:'spend-control'}]});assert.equal(p.connections[0].status,'manual-reference-candidate');assert.deepEqual(p.autoSelectedBusinessModules,[]);assert.equal(p.activationReady,false);});
