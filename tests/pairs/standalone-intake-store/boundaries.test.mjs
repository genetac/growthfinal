import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Worker} from 'node:worker_threads';
import {DatabaseSync} from 'node:sqlite';
import {SqliteIntake} from '../../../client-runtime-adapters/standalone/intake-node.ts';
import {fixture,now,definition,answers} from './helpers.mjs';

test('invalid fields, stale changes, conflicting retries and other businesses cannot affect an item',t=>{
 const {db,store}=fixture(t);
 assert.throws(()=>store.saveForm('request',{...definition,notice:''},0,'staff',now),{code:'notice_required'});
 assert.throws(()=>store.saveForm('request',{...definition,fields:[...definition.fields,definition.fields[0]]},0,'staff',now),{code:'invalid_field'});
 store.saveForm('request',definition,0,'staff',now);
 for(const bad of [{...answers,email:'bad'},{...answers,extra:'unknown'},{...answers,service:'other'},{...answers,notice:false}])assert.throws(()=>store.submit('request','request-token-001',bad,now));
 const {id}=store.submit('request','request-token-001',answers,now);
 assert.throws(()=>store.submit('request','request-token-001',{...answers,name:'Different'},now),{code:'request_conflict'});
 assert.throws(()=>store.saveForm('request',definition,0,'staff',now),{code:'stale_revision'});
 assert.throws(()=>store.move(id,'closed',9,'staff',now),{code:'stale_revision'});
 const other=new SqliteIntake(db,'business-b');assert.equal(other.getForm('request'),null);assert.equal(other.getSubmission(id),null);assert.deepEqual(other.list(),[]);
 assert.throws(()=>other.erase(id,'owner',now),{code:'not_found'});assert.equal(store.getSubmission(id).answers.name,'Ada');
});
test('failed inserts roll back without accepting a submission token',t=>{
 const {db,store}=fixture(t);store.saveForm('request',definition,0,'staff',now);
 db.exec("CREATE TRIGGER test_fail BEFORE INSERT ON intake_submissions BEGIN SELECT RAISE(ABORT,'injected failure'); END");
 assert.throws(()=>store.submit('request','request-token-001',answers,now),/injected failure/);assert.deepEqual(store.list(),[]);
 db.exec('DROP TRIGGER test_fail');assert.equal(store.submit('request','request-token-001',answers,now).created,true);
});
test('two SQLite connections racing the same submission produce one item and receipt',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'intake-race-')),path=join(dir,'intake.sqlite'),db=new DatabaseSync(path);
 db.exec('PRAGMA journal_mode=WAL');const setup=new SqliteIntake(db,'business-a');setup.migrate();setup.saveForm('request',definition,0,'staff',now);db.close();
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const moduleUrl=new URL('../../../client-runtime-adapters/standalone/intake-node.ts',import.meta.url).href;
 const worker=`import {parentPort,workerData} from 'node:worker_threads';import {DatabaseSync} from 'node:sqlite';import {SqliteIntake} from ${JSON.stringify(moduleUrl)};const db=new DatabaseSync(workerData.path);db.exec('PRAGMA busy_timeout=5000');try{const out=new SqliteIntake(db,'business-a').submit('request','request-token-001',workerData.answers,workerData.now);parentPort.postMessage(out);}catch(e){parentPort.postMessage({error:String(e)});}finally{db.close();}`;
 const run=()=>new Promise((resolve,reject)=>{const w=new Worker(worker,{eval:true,workerData:{path,answers,now}});let result;w.once('message',m=>{result=m;});w.once('error',reject);w.once('exit',code=>code===0?resolve(result):reject(Error('Worker exited '+code)));});
 const results=await Promise.all([run(),run()]);assert.ok(results.every(r=>!r.error),JSON.stringify(results));assert.equal(results[0].id,results[1].id);assert.equal(results.filter(r=>r.created).length,1);
 const verify=new DatabaseSync(path);assert.equal(verify.prepare('SELECT count(*) n FROM intake_submissions').get().n,1);verify.close();
});
