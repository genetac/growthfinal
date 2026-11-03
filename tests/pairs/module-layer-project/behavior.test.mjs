import test from 'node:test';import assert from 'node:assert/strict';
import * as f from '../../helpers/project-map-fixture.mjs';import {sample} from '../module-layer-evidence/helpers.mjs';
const data=extra=>sample({observedAt:new Date(Date.now()-1000).toISOString(),...extra});

test('saved layer observations use project revisions and stable retries without recording acceptance',async()=>{
 const before=await f.detail(),input=data({layerId:'node',runtime:'node'}),command='layer-project:stable-0001';
 const first=await f.command('module-layer-check',input,command,before.revision),again=await f.command('module-layer-check',input,command,before.revision);
 assert.equal(first.duplicate,false);assert.equal(again.duplicate,true);assert.equal(again.eventId,first.eventId);
 const second=await f.command('module-layer-check',data({layerId:'php',runtime:'php',result:'blocked',exceptions:'Native PHP is unavailable.'}));
 const records=second.project.events.filter(e=>e.type==='module-layer-check');assert.equal(records.length,2);assert.deepEqual(records.map(e=>e.payload.layerId),['node','php']);assert.ok(records.every(e=>e.payload.businessId==='unconfirmed'));
 assert.equal(second.project.events.some(e=>e.type==='module-client-acceptance'),false);
});
