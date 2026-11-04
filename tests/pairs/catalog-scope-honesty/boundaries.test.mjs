// Edges of P1-7/8 across the whole catalog: every area alone, none, unknown and runtime-specific resolution.
import test from 'node:test';
import assert from 'node:assert/strict';
import {compileSolutionScope,solutions,solutionSlices} from '../../../lib/solution-catalog.ts';
import {clientModulePackMeta} from '../../../lib/client-module-packs-meta.generated.ts';

test('every area resolves alone to itself plus its technical prerequisites; suggestions are never added',()=>{
 const known=new Set(solutions.map(s=>s.id));
 for(const s of solutions){
  for(const dep of [...s.requires,...s.recommends])assert.ok(known.has(dep),s.id+' names '+dep);
  assert.equal(s.requires.filter(d=>s.recommends.includes(d)).length,0,s.id+' lists a partner twice');
  for(const runtime of ['node','php']){const rows=compileSolutionScope([s.id],runtime);
   assert.equal(rows.filter(r=>!r.dependency).map(r=>r.id).join(),s.id);
   for(const r of rows.filter(r=>r.dependency))assert.ok(!s.recommends.includes(r.id),s.id+' added suggestion '+r.id);}
 }
 assert.deepEqual(compileSolutionScope([]),[]);
 assert.throws(()=>compileSolutionScope(['not-a-solution']),/known solution areas/);
});
test('slices match the packs: partial notes name listed solutions, and only complete coverage makes a row client-kit',()=>{
 for(const pack of clientModulePackMeta)for(const [id,note] of Object.entries(pack.partialSolutions)){assert.ok(pack.solutions.includes(id),pack.id+' '+id);assert.ok(note.trim().length>0);}
 for(const [id,slices] of Object.entries(solutionSlices)){const row=solutions.find(s=>s.id===id);
  if(slices.some(s=>!s.partial))assert.equal(row.delivery,'client-kit',id);
  else assert.notEqual(row.delivery,'client-kit',id+' is only partly covered');}
});
