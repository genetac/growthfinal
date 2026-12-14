import {migratedD1,addEvents,now,dropGuards} from './fixtures.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const {sealActivityLog,verifyActivityLog}=await import('../../../lib/activity-seal.ts');

async function sealedLog(){
  const shim=migratedD1();
  const first=addEvents(shim,4);await sealActivityLog(shim,{now});
  const second=addEvents(shim,4,'2026-12-01T09:10:00.000Z');await sealActivityLog(shim,{now});
  return {shim,first,second};
}

test('the database refuses edits, sealed deletes and seal changes',async()=>{
  const {shim,first}=await sealedLog();
  assert.throws(()=>shim.sqlite.prepare("UPDATE activity_events SET detail='edited' WHERE id=?").run(first[0]),/append-only/);
  assert.throws(()=>shim.sqlite.prepare('DELETE FROM activity_events WHERE id=?').run(first[0]),/sealed activity events cannot be deleted/);
  assert.throws(()=>shim.sqlite.prepare("UPDATE activity_event_seals SET events_hash='x'").run(),/append-only/);
  assert.throws(()=>shim.sqlite.prepare('DELETE FROM activity_event_seals').run(),/append-only/);
  assert.throws(()=>shim.sqlite.prepare('DELETE FROM activity_event_chain').run(),/append-only/);
  assert.throws(()=>shim.sqlite.prepare('UPDATE activity_event_chain SET seal_seq=2').run(),/append-only/);
  const [unsealed]=addEvents(shim,1,'2026-12-01T09:59:59.000Z');
  assert.equal(shim.sqlite.prepare('DELETE FROM activity_events WHERE id=?').run(unsealed).changes,1,'unsealed events can still be cleaned up');
});

test('an edited event breaks verification at its seal',async()=>{
  const {shim,second}=await sealedLog();
  dropGuards(shim);
  shim.sqlite.prepare("UPDATE activity_events SET detail='rewritten' WHERE id=?").run(second[1]);
  assert.deepEqual((await verifyActivityLog(shim)).broken,{seq:2,reason:'events-hash'});
});

test('a removed event breaks verification',async()=>{
  const {shim,first}=await sealedLog();
  dropGuards(shim);
  shim.sqlite.prepare('DELETE FROM activity_events WHERE id=?').run(first[2]);
  const result=await verifyActivityLog(shim);
  assert.equal(result.ok,false);assert.deepEqual(result.broken,{seq:1,reason:'event-count'});
});

test('an event moved between seals breaks verification',async()=>{
  const {shim,first}=await sealedLog();
  dropGuards(shim);
  shim.sqlite.prepare('UPDATE activity_event_chain SET seal_seq=2 WHERE event_id=?').run(first[0]);
  assert.deepEqual((await verifyActivityLog(shim)).broken,{seq:1,reason:'event-count'});
});

test('an edited or relinked seal breaks verification',async()=>{
  const edited=await sealedLog();
  dropGuards(edited.shim);
  edited.shim.sqlite.prepare("UPDATE activity_event_seals SET sealed_at='2026-12-01T00:00:00.000Z' WHERE seq=2").run();
  assert.deepEqual((await verifyActivityLog(edited.shim)).broken,{seq:2,reason:'seal-hash'});
  const relinked=await sealedLog();
  dropGuards(relinked.shim);
  relinked.shim.sqlite.prepare("UPDATE activity_event_seals SET previous_hash=? WHERE seq=2").run('f'.repeat(64));
  assert.deepEqual((await verifyActivityLog(relinked.shim)).broken,{seq:2,reason:'seal-link'});
  const gap=await sealedLog();
  dropGuards(gap.shim);
  gap.shim.sqlite.prepare('DELETE FROM activity_event_seals WHERE seq=1').run();
  assert.deepEqual((await verifyActivityLog(gap.shim)).broken,{seq:2,reason:'sequence'});
});

test('a concurrent sealer cannot write a duplicate seal',async()=>{
  const shim=migratedD1();
  addEvents(shim,3);
  const sealedFirst=await sealActivityLog(shim,{now});
  // A second sealer that read the same previous seal tries to write the same sequence number.
  const stale={prepare:query=>query.startsWith('SELECT * FROM activity_event_seals ORDER BY seq DESC')?{bind:()=>({first:async()=>null})}:shim.prepare(query),batch:statements=>shim.batch(statements)};
  addEvents(shim,2,'2026-12-01T09:20:00.000Z');
  await assert.rejects(sealActivityLog(stale,{now}),/UNIQUE|PRIMARY KEY|constraint/i);
  assert.equal(shim.sqlite.prepare('SELECT COUNT(*) AS n FROM activity_event_chain').get().n,sealedFirst.event_count,'the failed batch wrote nothing');
  assert.equal((await verifyActivityLog(shim)).ok,true);
});
