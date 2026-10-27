import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,existsSync} from 'node:fs';
import {solutions} from '../../../lib/solution-catalog.ts';import {moduleContract} from '../../../lib/module-contract.ts';
const plan=JSON.parse(readFileSync(new URL('../../../docs/current/MODULE-BUILD-PLAN.json',import.meta.url),'utf8'));
test('all current-rollout modules have a bounded, actionable build plan',()=>{
 assert.deepEqual(plan.summary,{modules:61,inScope:55,referenceOnly:6});assert.deepEqual(plan.waves.map(w=>w.moduleIds.length),[23,20,12]);
 for(const m of plan.modules){const c=moduleContract(m.id);assert.equal(m.unit,c.unit);assert.deepEqual(m.workflow,c.flow);assert.equal(m.criticalCase,c.criticalCase);assert.ok(m.inputs.length>0&&m.checks.length>0&&m.adminTickets.length===6,m.id);assert.equal(m.testPair.status,'planned');assert.ok(m.source.repository.every(path=>existsSync(path)),m.id);}
 assert.deepEqual([...plan.modules.map(m=>m.id),...plan.referenceOnly.map(m=>m.id)].sort(),solutions.map(s=>s.id).sort());
});
test('module-specific specialist gates and source boundaries remain visible',()=>{
 for(const id of ['field-service','check-in','member-mobile']){const m=plan.modules.find(m=>m.id===id);assert.equal(m.presetRequired,true);assert.match(m.specialGate,/preset/i);}
 assert.match(plan.modules.find(m=>m.id==='crm').specialGate,/client.*pipeline/i);assert.match(plan.modules.find(m=>m.id==='door-access').specialGate,/physical safety/i);assert.match(plan.modules.find(m=>m.id==='payments').specialGate,/merchant/i);
});
