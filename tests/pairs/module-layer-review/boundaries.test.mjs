import test from 'node:test';
import assert from 'node:assert/strict';
import {moduleLayerPlan} from '../../../lib/module-layer-review.ts';

test('an outline does not imply runtime parity or an existing design binding',()=>{
 const intake=moduleLayerPlan('online-intake');assert.equal(intake.layers.find(l=>l.id==='php').state,'adapter-missing');assert.deepEqual(intake.designBindings.map(binding=>binding.path),['/api/intake/form','/api/intake/submit','/api/admin/intake','/api/admin/intake']);assert.equal(intake.layers.find(l=>l.id==='design').state,'source-mapped');
 const appointments=moduleLayerPlan('appointments');assert.match(appointments.findings.join(' '),/not present.*not been recovered/);assert.deepEqual(appointments.designBindings,[]);assert.notEqual(appointments.layers.find(l=>l.id==='node').state,'controlled-slice');
 const catalog=moduleLayerPlan('product-catalog');assert.match(catalog.findings.join(' '),/images.*import\/export/);assert.equal(catalog.layers.find(l=>l.id==='node').state,'controlled-slice');assert.equal(catalog.layers.find(l=>l.id==='php').state,'adapter-missing');assert.deepEqual(catalog.designBindings.map(b=>b.path),['/api/catalog/products','/api/admin/catalog','/api/admin/catalog']);
 assert.throws(()=>moduleLayerPlan('made-up-module'),/Unknown module/);
});
test('known standalone-mode contradictions remain explicit without granting provider acceptance',()=>{
 for(const id of ['ecommerce','invoicing','payments','memberships','inventory','classes','check-in','door-access','point-of-sale'])assert.ok(moduleLayerPlan(id).findings.length,id);
 assert.match(moduleLayerPlan('payments').findings.join(' '),/fail-closed/);assert.match(moduleLayerPlan('ecommerce').findings.join(' '),/manual payment/i);
});
