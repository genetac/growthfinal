import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {opsFixture} from './helpers.mjs';

test('stale or missing backups fail health; tampered or deleted copies fail the drill; staff cannot back up or drill',async t=>{
 let clock='2026-11-03T02:00:00.000Z';const o=opsFixture(t,()=>clock);
 assert.equal((await o.status()).status,'fail','no backup yet');
 assert.equal((await o.call({action:'backup'},false)).status,403);
 const b=(await o.call({action:'backup'})).body;
 writeFileSync(join(o.dir,'backups',b.file),'not a database');
 const bad=(await o.call({action:'drill',id:b.id})).body;assert.equal(bad.ok,false);assert.match(bad.problem,/does not match its recorded hash/);
 const c=(await o.call({action:'backup'})).body;unlinkSync(join(o.dir,'backups',c.file));assert.match((await o.call({action:'drill',id:c.id})).body.problem,/missing/);
 clock='2026-11-05T02:00:00.000Z';const h=await o.query('health');assert.equal(h.checks.find(x=>x.name==='backup').status,'fail','older than the allowed age');
 assert.equal(h.checks.find(x=>x.name==='restore-drill').status,'warn','the last drill failed');
 o.db.exec("CREATE TABLE msg_outbox(tenant_id,state); INSERT INTO msg_outbox VALUES('local','uncertain')");
 assert.ok((await o.query('health')).checks.some(x=>x.name==='msg_outbox'&&/unknown outcome/.test(x.detail)),'installed modules surface items needing a person');
 assert.equal((await o.call({action:'configure',keep:0,maxAgeHours:1})).status,400);
 assert.equal((await o.call({action:'drill',id:'nope'})).status,404);
});
