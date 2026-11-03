import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Worker} from 'node:worker_threads';
import {DatabaseSync} from 'node:sqlite';
import {SqliteIntake} from '../../../client-runtime-adapters/standalone/intake-node.ts';
import {fixture,now} from '../standalone-intake-store/helpers.mjs';
test('rate windows are scoped, bounded and reject invalid policy values',t=>{
 const {db,store}=fixture(t),other=new SqliteIntake(db,'business-b');
 assert.equal(store.consumePublicLimit(now,1).limited,false);assert.equal(store.consumePublicLimit(now,1).limited,true);
 assert.equal(other.consumePublicLimit(now,1).limited,false);
 assert.throws(()=>store.consumePublicLimit(now,0),{code:'invalid_limit'});
 store.consumePublicLimit('2026-11-03T10:04:00.000Z',1);
 assert.equal(db.prepare("SELECT count(*) AS n FROM intake_rate_windows WHERE tenant_id='business-a'").get().n,1);
 assert.equal(db.prepare("SELECT count(*) AS n FROM intake_rate_windows WHERE tenant_id='business-b'").get().n,1);
});
test('concurrent connections cannot exceed the shared minute limit',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'intake-limit-')),path=join(dir,'db.sqlite'),db=new DatabaseSync(path);
 db.exec('PRAGMA journal_mode=WAL');new SqliteIntake(db,'business-a').migrate();db.close();t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const url=new URL('../../../client-runtime-adapters/standalone/intake-node.ts',import.meta.url).href;
 const source=`import {parentPort,workerData} from 'node:worker_threads';import {DatabaseSync} from 'node:sqlite';import {SqliteIntake} from ${JSON.stringify(url)};const db=new DatabaseSync(workerData.path);db.exec('PRAGMA busy_timeout=5000');try{parentPort.postMessage(new SqliteIntake(db,'business-a').consumePublicLimit(workerData.now,2));}catch(e){parentPort.postMessage({error:String(e)});}finally{db.close();}`;
 const run=()=>new Promise((resolve,reject)=>{const w=new Worker(source,{eval:true,workerData:{path,now}});let result;w.once('message',m=>result=m);w.once('error',reject);w.once('exit',code=>code===0?resolve(result):reject(Error('Worker exited '+code)));});
 const results=await Promise.all([run(),run(),run(),run()]);assert.ok(results.every(r=>!r.error),JSON.stringify(results));assert.equal(results.filter(r=>!r.limited).length,2);
});
