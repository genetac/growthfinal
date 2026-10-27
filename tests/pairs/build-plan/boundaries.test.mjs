import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const plan=JSON.parse(readFileSync(new URL('../../../docs/current/MODULE-BUILD-PLAN.json',import.meta.url),'utf8'));
test('required dependencies are ordered and conditional relationships are not silently activated',()=>{
 const order=new Map(plan.modules.map((m,i)=>[m.id,i]));for(const m of plan.modules)for(const dep of m.dependencies){if(dep.kind==='required'&&order.has(dep.id))assert.ok(order.get(dep.id)<order.get(m.id),m.id+' needs '+dep.id);if(dep.rollout.startsWith('reference-only'))assert.match(dep.rollout,/compatible accepted system|review/);}
});
test('planned build work cannot masquerade as live provider, client or general AI OS acceptance',()=>{
 assert.match(plan.boundary,/not evidence/);for(const m of plan.modules){assert.match(m.status,/planned/);assert.ok(m.adminTickets.every(t=>t.status==='planned'));assert.equal(m.testPair.status,'planned');}
 assert.equal(plan.referenceOnly.length,6);for(const r of plan.referenceOnly)assert.match(r.reason,/outside the current rollout/);
});
