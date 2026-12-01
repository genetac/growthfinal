import {migratedD1,addEvents,now} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const shim=migratedD1();
const {sealActivityLog,verifyActivityLog,GENESIS_HASH,SEAL_SETTLE_MS}=await import('../../../lib/activity-seal.ts');

test('a seal hashes the settled events and starts the chain',async()=>{
  addEvents(shim,5);
  const seal=await sealActivityLog(shim,{now});
  assert.equal(seal.seq,1);assert.equal(seal.event_count,5);assert.equal(seal.previous_hash,GENESIS_HASH);
  assert.match(seal.seal_hash,/^[0-9a-f]{64}$/);
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) AS n FROM activity_event_chain WHERE seal_seq=1').get().n,5);
  assert.equal(await sealActivityLog(shim,{now}),null,'nothing new to seal');
});

test('each later seal links to the one before',async()=>{
  const first=shim.sqlite.prepare('SELECT seal_hash FROM activity_event_seals WHERE seq=1').get().seal_hash;
  addEvents(shim,3,'2026-12-01T09:30:00.000Z');
  const second=await sealActivityLog(shim,{now});
  assert.equal(second.seq,2);assert.equal(second.previous_hash,first);assert.equal(second.event_count,3);
});

test('recent events wait one minute so slow writers are not skipped',async()=>{
  addEvents(shim,2,new Date(now.getTime()-SEAL_SETTLE_MS/2).toISOString());
  assert.equal(await sealActivityLog(shim,{now}),null);
  const later=await sealActivityLog(shim,{now:new Date(now.getTime()+SEAL_SETTLE_MS)});
  assert.equal(later.event_count,2);
});

test('an event that arrives late with an older time is still sealed',async()=>{
  addEvents(shim,1,'2026-12-01T08:00:00.000Z');
  const seal=await sealActivityLog(shim,{now});
  assert.equal(seal.event_count,1);
});

test('large backlogs are sealed in bounded batches',async()=>{
  addEvents(shim,7,'2026-12-01T09:40:00.000Z');
  assert.equal((await sealActivityLog(shim,{now,limit:4})).event_count,4);
  assert.equal((await sealActivityLog(shim,{now,limit:4})).event_count,3);
});

test('verification recomputes the whole chain',async()=>{
  const result=await verifyActivityLog(shim);
  assert.equal(result.ok,true);assert.equal(result.broken,null);
  assert.equal(result.seals,6);assert.equal(result.events,18);assert.equal(result.unsealed,0);
  assert.equal(result.latestSealHash,shim.sqlite.prepare('SELECT seal_hash FROM activity_event_seals ORDER BY seq DESC LIMIT 1').get().seal_hash);
});

test('the worker seals on its schedule and the owner can verify',()=>{
  const read=path=>readFileSync(new URL('../../../'+path,import.meta.url),'utf8');
  assert.match(read('worker/index.ts'),/\['activity-seal', \(\) => sealActivityLog\(env\.DB/);
  assert.match(read('app/api/security/route.ts'),/activityLog:await verifyActivityLog/);
  assert.match(read('lib/product-data.ts'),/NOT IN \(SELECT event_id FROM activity_event_chain\)/,'demo cleanup removes unsealed events only');
});
