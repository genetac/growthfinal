// Audit P1-7/8: the resolver adds only technical prerequisites, lists optional partners as suggestions, and keeps a
// partial module slice separate from the service it belongs to.
import test from 'node:test';
import assert from 'node:assert/strict';
import {compileSolutionScope,solutions} from '../../../lib/solution-catalog.ts';

const ids=sel=>compileSolutionScope(sel).map(r=>r.id);
test('standalone modules resolve alone; their optional partners are suggested, not added',()=>{
 for(const [id,partners] of [['inventory',['product-catalog']],['ecommerce',['product-catalog','payments']],['classes',['appointments']],['check-in',['memberships']],['memberships',['customer-portal','payments']],['invoicing',['accounting']]]){
  assert.deepEqual(ids([id]),[id],id+' alone');
  assert.deepEqual(compileSolutionScope([id])[0].recommended,partners,id+' suggestions');
 }
 const both=compileSolutionScope(['check-in','memberships']);
 assert.deepEqual(both.map(r=>[r.id,r.dependency]),[['check-in',false],['memberships',false]],'an explicit partner is selected, not a dependency');
 assert.deepEqual(both.find(r=>r.id==='check-in').recommended,[],'a selected partner is no longer suggested');
 assert.deepEqual(compileSolutionScope(['whatsapp']).map(r=>[r.id,r.dependency]),[['consent',true],['human-handoff',true],['whatsapp',false]],'safety prerequisites are still added');
});
test('a partial slice keeps the service delivery and says what the slice covers',()=>{
 for(const id of ['hosting','backups','monitoring','back-office-ai','campaign-ai','voice-receptionist','web-chat','data-sync','ecommerce']){
  const row=compileSolutionScope([id]).find(r=>r.id===id);
  assert.notEqual(row.delivery,'client-kit',id);assert.match(row.readiness,/^Partial source slice \(/,id);
  assert.ok(row.slices.some(s=>s.partial&&s.note.length>20),id+' has a coverage note');
 }
 assert.match(compileSolutionScope(['hosting'])[0].slices[0].note,/module database only/);
 assert.match(compileSolutionScope(['voice-receptionist']).find(r=>r.id==='voice-receptionist').slices[0].note,/no AI voice/);
 const full=compileSolutionScope(['classes'])[0];assert.equal(full.delivery,'client-kit');assert.match(full.readiness,/verify runtime, providers and host/);
 assert.equal(solutions.find(s=>s.id==='migration').delivery,'client-kit','data-import covers migration completely');
});
