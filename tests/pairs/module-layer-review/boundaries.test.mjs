import test from 'node:test';
import assert from 'node:assert/strict';
import {moduleLayerPlan} from '../../../lib/module-layer-review.ts';

test('an outline does not imply runtime parity or an existing design binding',()=>{
 const intake=moduleLayerPlan('online-intake');assert.equal(intake.layers.find(l=>l.id==='php').state,'adapter-missing');assert.deepEqual(intake.designBindings.map(binding=>binding.path),['/api/intake/form','/api/intake/submit','/api/admin/intake','/api/admin/intake']);assert.equal(intake.layers.find(l=>l.id==='design').state,'source-mapped');
 for(const id of ['appointments','product-catalog']){const p=moduleLayerPlan(id);assert.match(p.findings.join(' '),/not present.*not been recovered/);assert.deepEqual(p.designBindings,[]);assert.notEqual(p.layers.find(l=>l.id==='node').state,'controlled-slice');}
 assert.throws(()=>moduleLayerPlan('made-up-module'),/Unknown module/);
});
test('known standalone-mode contradictions remain explicit without granting provider acceptance',()=>{
 for(const id of ['ecommerce','invoicing','payments','memberships','inventory','classes','check-in','door-access','point-of-sale'])assert.ok(moduleLayerPlan(id).findings.length,id);
 assert.match(moduleLayerPlan('payments').findings.join(' '),/fail-closed/);assert.match(moduleLayerPlan('ecommerce').findings.join(' '),/manual payment/i);
});
