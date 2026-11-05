// Edges of the move onto the kernel: a failure rolls back the whole kernel transaction, the overlap trigger still
// becomes slot_taken, and a kit with neither slice nor packs still ships no kernel.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {SqliteIntake} from '../../../client-runtime-adapters/standalone/intake-node.ts';
import {SqliteAppointments} from '../../../client-runtime-adapters/standalone/appointments-node.ts';
import {build} from '../../helpers/standalone-crm.mjs';

const now='2026-11-04T10:00:00.000Z';
test('a failed submission leaves nothing behind, and an overlapping insert is slot_taken through the kernel transaction',()=>{
 const db=new DatabaseSync(':memory:'),intake=new SqliteIntake(db,'local');intake.migrate();
 intake.saveForm('c',{title:'C',notice:'N',published:true,fields:[{key:'name',label:'Name',kind:'text',required:true}]},0,'owner',now);
 assert.throws(()=>intake.submit('c','token-0001',{name:''},now),e=>e.code==='required_field');
 assert.equal(db.prepare('SELECT count(*) n FROM intake_submissions').get().n,0);
 const a=new SqliteAppointments(db,'local');a.migrate();
 const row=(id,key)=>`INSERT INTO appointment_bookings(id,tenant_id,service_id,resource_id,start_ms,end_ms,block_start_ms,block_end_ms,state,request_key,request_hash,service_snapshot,customer_json,notice_snapshot,revision,created_at,updated_at,updated_by) VALUES('${id}','local','s','r',1000,2000,1000,2000,'confirmed','${key}','h','{}','{}','n',1,'t','t','x')`;
 db.exec(row('b1','k1'));
 // The store's own transaction helper is the kernel's; run an overlapping insert through it.
 assert.throws(()=>a['tx'](()=>db.exec(row('b2','k2'))),e=>e.code==='slot_taken'&&e.name==='AppointmentError');
 assert.equal(db.prepare('SELECT count(*) n FROM appointment_bookings').get().n,1,'rolled back');
 assert.equal(db.isTransaction,false,'no transaction is left open');
});

test('a kit with neither slice nor any pack still ships no kernel',()=>{
 const none=build('node',[]);assert.ok(!none.output.has('src/lib/growth-kernel.ts'));
 const crm=build('node',['crm']);assert.ok(!crm.output.has('src/lib/growth-kernel.ts'));
});
