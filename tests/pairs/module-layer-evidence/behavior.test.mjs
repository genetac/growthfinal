import test from 'node:test';import assert from 'node:assert/strict';
import {moduleLayerEvidenceState} from '../../../lib/module-layer-evidence.ts';
import {event,now} from './helpers.mjs';

test('latest observation is selected separately for each layer and runtime',()=>{
 const events=[event(1),event(2,{runtime:'php',actual:'PHP recorded'}),event(3,{actual:'latest Node result'}),event(4,{layerId:'behavior',runtime:'node',actual:'behavior result'})];
 const state=moduleLayerEvidenceState(events,'crm','business-a',now),data=state.layers.find(l=>l.id==='data').observations,behavior=state.layers.find(l=>l.id==='behavior').observations;
 assert.equal(state.recordCount,4);assert.equal(data.length,2);assert.equal(data.find(x=>x.runtime==='node').record.revision,3);assert.equal(data.find(x=>x.runtime==='php').record.revision,2);assert.equal(behavior[0].record.revision,4);
 assert.equal(data[0].record.payload.build,'abc123');assert.equal(data[0].record.payload.configuration,'config-1');assert.match(state.boundary,/does not certify/);assert.equal('clientAccepted' in state,false);
});
test('version and business changes or elapsed rechecks cannot appear current',()=>{
 const old=event(1),other=event(2,{runtime:'php'}),due=event(3,{layerId:'behavior',recheckAfter:'2026-11-03T11:00:00.000Z'});old.payload.scopeVersion='old';other.payload.businessId='business-b';
 const result=moduleLayerEvidenceState([old,other,due],'crm','business-a',now);
 assert.deepEqual(result.layers.find(l=>l.id==='data').observations.map(o=>o.state),['stale-plan','stale-plan']);assert.equal(result.layers.find(l=>l.id==='behavior').observations[0].state,'recheck-due');
});
