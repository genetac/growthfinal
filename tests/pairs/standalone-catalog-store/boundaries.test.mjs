import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,rmSync} from 'node:fs';import {join} from 'node:path';import {tmpdir} from 'node:os';import {Worker} from 'node:worker_threads';import {DatabaseSync} from 'node:sqlite';import {SqliteCatalog} from '../../../client-runtime-adapters/standalone/catalog-node.ts';import {fixture,draft,now} from './helpers.mjs';

test('stale revisions, command collisions, invalid money and unknown fields fail without changes',t=>{
 const {store}=fixture(t);store.save('consult',draft(),0,'catalog-save-0001','owner',now);
 assert.throws(()=>store.save('consult',draft(1599),0,'catalog-save-0002','owner',now),{code:'stale_revision'});
 assert.throws(()=>store.save('consult',draft(1599),0,'catalog-save-0001','owner',now),{code:'command_conflict'});
 for(const price of [-1,0.1,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>store.save('bad',draft(price),0,'catalog-invalid-01','owner',now),{code:'invalid_product'});
 assert.throws(()=>store.save('bad',{...draft(),hidden:'x'},0,'catalog-invalid-02','owner',now),{code:'invalid_product'});assert.equal(store.getAdmin('consult').revision,1);assert.equal(store.getAdmin('bad'),null);
});
test('SKU conflicts roll back product, history and command while business scopes remain isolated',t=>{
 const {db,store}=fixture(t),other=new SqliteCatalog(db,'business-b');store.save('one',draft(1000,'sku'),0,'catalog-create-001','owner',now);
 assert.throws(()=>store.save('two',draft(1200,'SKU'),0,'catalog-create-002','owner',now),{code:'sku_conflict'});assert.equal(store.getAdmin('two'),null);assert.equal(store.history('two').length,0);
 other.save('two',draft(1200,'SKU'),0,'catalog-create-002','owner',now);assert.equal(other.getAdmin('one'),null);assert.equal(store.getAdmin('two'),null);
 store.save('two',draft(1200,'SKU-2'),0,'catalog-create-002','owner',now);assert.equal(store.getAdmin('two').revision,1);
});
test('history is append-only and restore rejects a SKU reused while archived',t=>{
 const {db,store}=fixture(t);store.save('one',draft(1000,'SKU'),0,'catalog-create-001','owner',now);store.change('one','archive',1,'catalog-archive-001','owner',now);store.save('two',draft(1000,'SKU'),0,'catalog-create-002','owner',now);
 assert.throws(()=>store.change('one','restore',2,'catalog-restore-001','owner',now),{code:'sku_conflict'});assert.equal(store.getAdmin('one').archived,true);assert.throws(()=>db.exec("UPDATE catalog_history SET actor='forged'"),/append-only/);assert.throws(()=>db.exec('DELETE FROM catalog_history'),/append-only/);
});
test('two SQLite connections racing the same creation key persist one product and history record',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'catalog-race-')),path=join(dir,'catalog.db'),db=new DatabaseSync(path);db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON');new SqliteCatalog(db,'business-a').migrate();db.close();t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const url=new URL('../../../client-runtime-adapters/standalone/catalog-node.ts',import.meta.url).href;
 const code=`import {parentPort,workerData} from 'node:worker_threads';import {DatabaseSync} from 'node:sqlite';import {SqliteCatalog} from ${JSON.stringify(url)};const db=new DatabaseSync(workerData.path);db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');try{parentPort.postMessage({result:new SqliteCatalog(db,'business-a').save('item',workerData.draft,0,'catalog-race-0001','owner',workerData.now)});}catch(e){parentPort.postMessage({error:e.code||String(e)});}finally{db.close();}`;
 const run=()=>new Promise((resolve,reject)=>{const worker=new Worker(code,{eval:true,workerData:{path,draft:draft(),now}});let value;worker.once('message',x=>value=x);worker.once('error',reject);worker.once('exit',c=>c===0?resolve(value):reject(Error('Worker exited '+c)));});
 const results=await Promise.all([run(),run()]);assert.ok(results.every(x=>x.result),JSON.stringify(results));assert.deepEqual(results.map(x=>x.result.replayed).sort(),[false,true]);const check=new DatabaseSync(path);assert.equal(check.prepare('SELECT COUNT(*) n FROM catalog_history').get().n,1);check.close();
});
test('two different writes against the same revision cannot both win',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'catalog-update-race-')),path=join(dir,'catalog.db'),db=new DatabaseSync(path);db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON');const store=new SqliteCatalog(db,'business-a');store.migrate();store.save('item',draft(),0,'catalog-create-0001','owner',now);db.close();t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const url=new URL('../../../client-runtime-adapters/standalone/catalog-node.ts',import.meta.url).href;
 const code=`import {parentPort,workerData} from 'node:worker_threads';import {DatabaseSync} from 'node:sqlite';import {SqliteCatalog} from ${JSON.stringify(url)};const db=new DatabaseSync(workerData.path);db.exec('PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON');try{parentPort.postMessage({result:new SqliteCatalog(db,'business-a').save('item',workerData.draft,1,workerData.token,'owner',workerData.now)});}catch(e){parentPort.postMessage({error:e.code||String(e)});}finally{db.close();}`;
 const run=(price,token)=>new Promise((resolve,reject)=>{const worker=new Worker(code,{eval:true,workerData:{path,draft:draft(price),token,now}});let value;worker.once('message',x=>value=x);worker.once('error',reject);worker.once('exit',c=>c===0?resolve(value):reject(Error('Worker exited '+c)));});
 const results=await Promise.all([run(1000,'catalog-update-0001'),run(2000,'catalog-update-0002')]);assert.equal(results.filter(x=>x.result).length,1,JSON.stringify(results));assert.equal(results.filter(x=>x.error==='stale_revision').length,1);const check=new DatabaseSync(path);assert.equal(check.prepare('SELECT COUNT(*) n FROM catalog_history').get().n,2);check.close();
});
test('published SKUs stay reserved across draft edits until that snapshot is replaced or unpublished',t=>{
 const {store}=fixture(t);store.save('one',draft(1000,'OLD-SKU'),0,'catalog-create-old1','owner',now);store.change('one','publish',1,'catalog-publish-01','owner',now);
 store.save('one',draft(1200,'NEW-SKU'),2,'catalog-edit-0001','owner',now);
 assert.throws(()=>store.save('two',draft(1300,'OLD-SKU'),0,'catalog-create-two1','owner',now),{code:'sku_conflict'});
 assert.equal(store.getPublic('one').variants[0].priceMinor,1000);assert.equal(store.getAdmin('two'),null);
 store.change('one','publish',3,'catalog-publish-02','owner',now);assert.equal(store.getPublic('one').variants[0].priceMinor,1200);
 assert.deepEqual(store.save('two',draft(1300,'OLD-SKU'),0,'catalog-create-two1','owner',now),{id:'two',revision:1,replayed:false});
 store.save('one',draft(1400,'THIRD-SKU'),4,'catalog-edit-0002','owner',now);store.change('one','unpublish',5,'catalog-unpub-001','owner',now);
 assert.deepEqual(store.save('three',draft(1500,'NEW-SKU'),0,'catalog-create-003','owner',now),{id:'three',revision:1,replayed:false});
});
