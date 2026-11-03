import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {opsFixture} from './helpers.mjs';

test('a live backup is consistent, hashed and kept by count; a restore drill through the API proves it restores',async t=>{
 let clock='2026-11-03T02:00:00.000Z';const o=opsFixture(t,()=>clock);
 o.db.exec("CREATE TABLE sample(x); INSERT INTO sample VALUES(1),(2),(3)");
 assert.equal((await o.call({action:'configure',keep:2,maxAgeHours:26})).status,200);
 const b1=(await o.call({action:'backup'})).body;assert.match(b1.sha256,/^[0-9a-f]{64}$/);assert.ok(existsSync(join(o.dir,'backups',b1.file)));
 const drill=(await o.call({action:'drill',id:b1.id})).body;assert.deepEqual([drill.ok,drill.integrity,drill.differences],[true,'ok',[]],'async drill results come back through the handler');
 clock='2026-11-04T02:00:00.000Z';await o.call({action:'backup'});clock='2026-11-05T02:00:00.000Z';const b3=(await o.call({action:'backup'})).body;
 assert.equal(b3.removed,1);assert.equal(readdirSync(join(o.dir,'backups')).length,2,'only the newest two copies are kept');
 const health=await o.query('health');assert.equal(health.status,'ok');assert.deepEqual(health.checks.map(c=>c.name),['database','backup','restore-drill']);
 assert.deepEqual(await o.status(),{status:'ok'},'the public status has no details');
});
