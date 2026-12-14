import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {solutions} from '../../../lib/solution-catalog.ts';
import {moduleConnections,connectionReview,internalModuleConnections} from '../../../lib/module-connections.ts';
import {nativeModuleBindings} from '../../../lib/module-native-bindings.generated.ts';
import {moduleWorkspaceModel} from '../../../lib/module-workspace.ts';
import {buildBusinessGrowthPlan} from '../../../lib/business-growth-plan.ts';

test('every capability exposes all declared requirements and recommendations, with source-backed read bindings',()=>{
 // Revision 2026-12-09: the furniture-workshop solution (workshop pack) makes 62 catalog areas.
 assert.equal(solutions.length,62);
 for(const s of solutions){
  for(const id of [...s.requires,...s.recommends])assert.ok(moduleConnections.some(c=>c.from===s.id&&c.to===id),s.id+' -> '+id);
  for(const id of moduleWorkspaceModel([s.id]).selected)assert.ok(solutions.some(row=>row.id===id));
 }
 for(const pair of [['esign','online-intake'],['voice-receptionist','ai-budgets'],['classes','appointments'],['memberships','customer-portal']])assert.ok(moduleConnections.some(c=>c.from===pair[0]&&c.to===pair[1]));
 for(const binding of nativeModuleBindings){assert.ok(solutions.some(s=>internalModuleConnections(s.id).includes(binding))||moduleConnections.some(c=>c.sourceBindings.includes(binding)),binding.consumer+' is navigable within or between capabilities');assert.ok(existsSync(new URL('../../../'+binding.node,import.meta.url)));assert.ok(existsSync(new URL('../../../'+binding.php,import.meta.url)));}
 for(const c of moduleConnections.filter(c=>c.implementation==='native-source')){assert.ok(c.sourceBindings.length);assert.match(c.dataFlow,/read model/);assert.match(c.dataFlow,/does not imply automatic writes/);}
 const report=JSON.parse(execFileSync(process.execPath,['scripts/audit-module-connections.mjs'],{cwd:new URL('../../../',import.meta.url),encoding:'utf8'}));
 assert.equal(report.capabilities,62);assert.deepEqual(report.missing,[]);assert.equal(report.liveVerified,0);
});

test('business goals, industry and existing systems produce different proposed workflows and separate support choices',()=>{
 const base={category:'Restaurant',goals:['bookings','marketing','admin'],signals:[],selected:['table-reservations','crm','consent','customer-retention','email-marketing'],existing:['crm'],delivery:'managed'};
 const restaurant=buildBusinessGrowthPlan(base),booking=restaurant.journeys.find(j=>j.id==='bookings');
 assert.ok(booking.modules.includes('table-reservations'));assert.ok(!booking.modules.includes('appointments'));assert.ok(!restaurant.journeys.some(j=>j.id==='operations'));
 assert.ok(restaurant.journeys.find(j=>j.id==='repeat'));assert.ok(booking.steps.find(s=>s.id==='crm').existingReported);assert.equal(restaurant.connections.delivery.id,'managed');
 const trades=buildBusinessGrowthPlan({...base,category:'Plumbing and repairs',goals:['admin'],delivery:'guide'});assert.ok(trades.journeys.some(j=>j.id==='operations'));assert.ok(!trades.journeys.some(j=>j.id==='repeat'));assert.equal(trades.connections.delivery.id,'guide');
 const recommendation=connectionReview(['esign']).recommendations.find(c=>c.to==='online-intake');assert.ok(recommendation);assert.match(recommendation.commercial,/separately agreed/);
});
