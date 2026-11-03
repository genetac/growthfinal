import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Worker} from 'node:worker_threads';
import {DatabaseSync} from 'node:sqlite';
import {SqliteAppointments} from '../../../client-runtime-adapters/standalone/appointments-node.ts';
import {fixture,configure,now,settings,chair,cut,customer,token,monday} from './helpers.mjs';
const at='2026-11-09T07:00:00.000Z';
const req=(n=1,extra={})=>({serviceId:'cut',resourceId:'chair-1',start:at,requestKey:token(n),customer,...extra});

test('invalid configuration, unpublished booking and malformed requests are refused',t=>{
 const {store}=fixture(t);
 assert.throws(()=>store.saveSettings({...settings,notice:''},0,'owner',now),{code:'notice_required'});
 assert.throws(()=>store.saveSettings({...settings,timeZone:'Mars/Olympus'},0,'owner',now),{code:'invalid_settings'});
 assert.throws(()=>store.saveSettings({...settings,slotStepMin:7},0,'owner',now),{code:'invalid_settings'});
 assert.throws(()=>store.saveResource('chair-1',{...chair,weekly:{mon:[['09:00','12:00'],['11:00','13:00']]}},0,'owner',now),{code:'invalid_resource'});
 assert.throws(()=>store.saveResource('chair-1',{...chair,weekly:{mon:[['12:00','09:00']]}},0,'owner',now),{code:'invalid_resource'});
 assert.throws(()=>store.saveResource('chair-1',{...chair,weekly:{funday:[['09:00','12:00']]}},0,'owner',now),{code:'invalid_resource'});
 assert.throws(()=>store.saveService('cut',cut,0,'owner',now),{code:'invalid_service'},'resources must exist first');
 store.saveSettings({...settings,published:false},0,'owner',now);store.saveResource('chair-1',chair,0,'owner',now);store.saveService('cut',cut,0,'owner',now);
 assert.equal(store.publicCatalogue(),null);assert.deepEqual(store.slots('cut',monday,1,now),[]);
 assert.throws(()=>store.book(req(),now),{code:'booking_unavailable'});
 store.saveSettings(settings,1,'owner',now);
 assert.throws(()=>store.saveSettings(settings,1,'owner',now),{code:'stale_revision'});
 assert.throws(()=>store.book(req(1,{requestKey:'short'}),now),{code:'invalid_request'});
 for(const c of [{...customer,email:'nope'},{...customer,extra:'x'},{name:'',email:'a@b.cd'},{...customer,phone:'call me'}])assert.throws(()=>store.book(req(1,{customer:c}),now),{code:'invalid_customer'});
 assert.throws(()=>store.book(req(1,{start:'2026-11-09T07:05:00.000Z'}),now),{code:'not_a_slot'});
 assert.throws(()=>store.book(req(1,{start:'2026-11-10T07:00:00.000Z'}),now),{code:'not_a_slot'},'closed date');
 assert.throws(()=>store.book(req(1),'2026-11-09T06:30:00.000Z'),{code:'outside_window'},'inside the notice period');
 assert.throws(()=>store.book(req(1,{start:'2027-03-01T07:00:00.000Z'}),now),{code:'outside_window'},'beyond the horizon');
 store.saveResource('chair-1',{...chair,active:false},1,'owner',now);
 assert.throws(()=>store.book(req(),now),{code:'booking_unavailable'});
});

test('conflicting retries, stale changes and other businesses cannot affect a booking',t=>{
 const {db,store}=fixture(t);configure(store);
 const {id}=store.book(req(),now);
 assert.throws(()=>store.book(req(1,{start:'2026-11-09T08:00:00.000Z'}),now),{code:'request_conflict'});
 assert.throws(()=>store.book(req(2),now),{code:'slot_taken'});
 assert.throws(()=>store.cancel(id,9,'staff',now),{code:'stale_revision'});
 assert.throws(()=>store.reschedule(id,'chair-1','2026-11-09T07:10:00.000Z',1,'staff',now),{code:'not_a_slot'});
 const other=new SqliteAppointments(db,'business-b');
 assert.equal(other.getBooking(id),null);assert.equal(other.findByToken(token()),null);
 assert.deepEqual(other.list('2026-11-09T00:00:00.000Z','2026-11-10T00:00:00.000Z'),[]);
 assert.throws(()=>other.cancel(id,1,'staff',now),{code:'not_found'});assert.throws(()=>other.erase(id,'owner',now),{code:'not_found'});
 assert.throws(()=>other.book(req(3),now),{code:'booking_unavailable'},'business B has no configuration of its own');
 assert.equal(store.getBooking(id).state,'confirmed');
 store.cancel(id,1,'staff',now);
 assert.throws(()=>store.reschedule(id,'chair-1','2026-11-09T08:00:00.000Z',2,'staff',now),{code:'not_confirmed'});
 assert.throws(()=>store.list('2026-11-01T00:00:00.000Z','2027-01-15T00:00:00.000Z'),{code:'invalid_request'},'range is bounded');
});

test('buffers block adjacent time and the database refuses an overlap written around the store',t=>{
 const {db,store}=fixture(t);configure(store,{...cut,bufferAfterMin:15});
 store.book(req(),now);
 assert.equal(store.slots('cut',monday,1,now)[0].local.time,'09:45','30 minutes plus a 15 minute buffer');
 assert.throws(()=>db.prepare("INSERT INTO appointment_bookings(id,tenant_id,service_id,resource_id,start_ms,end_ms,block_start_ms,block_end_ms,state,request_key,request_hash,service_snapshot,customer_json,notice_snapshot,revision,created_at,updated_at,updated_by) VALUES('x','business-a','cut','chair-1',?,?,?,?,'confirmed','k','h','{}',NULL,'',1,'','','x')").run(Date.parse(at)+600000,Date.parse(at)+2400000,Date.parse(at)+600000,Date.parse(at)+2400000),/appointment_overlap/);
 db.prepare("INSERT INTO appointment_bookings(id,tenant_id,service_id,resource_id,start_ms,end_ms,block_start_ms,block_end_ms,state,request_key,request_hash,service_snapshot,customer_json,notice_snapshot,revision,created_at,updated_at,updated_by) VALUES('y','business-b','cut','chair-1',?,?,?,?,'confirmed','k','h','{}',NULL,'',1,'','','x')").run(Date.parse(at),Date.parse(at)+1800000,Date.parse(at),Date.parse(at)+1800000);
 assert.equal(db.prepare("SELECT count(*) n FROM appointment_bookings WHERE id='y'").get().n,1,'the same resource ID in another business is independent');
});

test('a failed insert rolls back without consuming the booking token',t=>{
 const {db,store}=fixture(t);configure(store);
 db.exec("CREATE TRIGGER test_fail BEFORE INSERT ON appointment_bookings BEGIN SELECT RAISE(ABORT,'injected failure'); END");
 assert.throws(()=>store.book(req(),now),/injected failure/);assert.equal(store.findByToken(token()),null);
 db.exec('DROP TRIGGER test_fail');assert.equal(store.book(req(),now).created,true);
});

test('the public request cap is durable per business and per minute',t=>{
 const {db,store}=fixture(t);
 for(let i=0;i<3;i++)assert.equal(store.consumePublicLimit(now,3).limited,false);
 const limited=store.consumePublicLimit(now,3);assert.equal(limited.limited,true);assert.ok(limited.retryAfterSec>=1&&limited.retryAfterSec<=60);
 assert.equal(new SqliteAppointments(db,'business-b').consumePublicLimit(now,3).limited,false);
 assert.equal(store.consumePublicLimit('2026-11-03T10:01:00.000Z',3).limited,false);
});

test('two SQLite connections racing for one slot confirm at most one booking',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'appointments-race-')),path=join(dir,'engagement.db'),db=new DatabaseSync(path);
 db.exec('PRAGMA journal_mode=WAL');const setup=new SqliteAppointments(db,'business-a');setup.migrate();configure(setup);db.close();
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const moduleUrl=new URL('../../../client-runtime-adapters/standalone/appointments-node.ts',import.meta.url).href;
 const worker=`import {parentPort,workerData} from 'node:worker_threads';import {DatabaseSync} from 'node:sqlite';import {SqliteAppointments} from ${JSON.stringify(moduleUrl)};const db=new DatabaseSync(workerData.path);db.exec('PRAGMA busy_timeout=5000');try{parentPort.postMessage(new SqliteAppointments(db,'business-a').book(workerData.request,workerData.now));}catch(e){parentPort.postMessage({error:e.code||String(e)});}finally{db.close();}`;
 const run=n=>new Promise((resolve,reject)=>{const w=new Worker(worker,{eval:true,workerData:{path,now,request:req(n)}});let result;w.once('message',m=>{result=m;});w.once('error',reject);w.once('exit',code=>code===0?resolve(result):reject(Error('Worker exited '+code)));});
 const results=await Promise.all([1,2,3,4].map(run));
 assert.equal(results.filter(r=>r.created).length,1,JSON.stringify(results));
 assert.deepEqual(results.filter(r=>!r.created).map(r=>r.error),['slot_taken','slot_taken','slot_taken']);
 const verify=new DatabaseSync(path);assert.equal(verify.prepare("SELECT count(*) n FROM appointment_bookings WHERE state='confirmed'").get().n,1);verify.close();
});
