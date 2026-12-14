import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {allModuleLayerPlans,moduleLayerIds} from '../../../lib/module-layer-review.ts';
import {solutions} from '../../../lib/solution-catalog.ts';

test('all 62 catalogue areas retain the runbook and have ten separately inspectable layers',()=>{
 const plans=allModuleLayerPlans(),digest=createHash('sha256').update(readFileSync('docs/current/MODULE-IMPLEMENTATION-RUNBOOK.md')).digest('hex');
 // Revision 2026-12-09: the furniture-workshop solution (workshop pack) makes 62 catalog areas.
 assert.equal(plans.length,62);assert.deepEqual(plans.map(p=>p.id),solutions.map(s=>s.id));
 for(const plan of plans){assert.deepEqual(plan.layers.map(l=>l.id),[...moduleLayerIds]);assert.equal(plan.buildSteps.length,3);assert.ok(plan.standaloneResult);assert.ok(plan.criticalProof);assert.equal(plan.runbookSourceSha256,digest);assert.match(plan.boundary,/do not certify/);}
 execFileSync(process.execPath,['scripts/generate-module-runbook-plan.mjs','--check']);
});
test('the source-mapped CRM and intake slices point to existing source and controlled pairs',()=>{
 for(const plan of allModuleLayerPlans().filter(p=>['crm','online-intake'].includes(p.id))){
  for(const reference of plan.layers.flatMap(layer=>layer.references).filter(r=>!r.startsWith('docs/')))assert.ok(existsSync(reference),reference);
  assert.equal(plan.layers.find(l=>l.id==='node').state,'controlled-slice');
 }
});
