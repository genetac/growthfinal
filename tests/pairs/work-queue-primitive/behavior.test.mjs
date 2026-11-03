import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {QueueStore} from '../../../client-runtime-adapters/kernel/node/queue.ts';
import {now,key} from '../../helpers/module-pack.mjs';
import {config,make} from './helpers.mjs';

test('items follow the declared state machine with assignment, approval, notes and history',()=>{
 const db=new DatabaseSync(':memory:'),q=make(db);
 const k=key(),a=q.create({title:'First',data:{name:'Ada',email:'ada@example.test',amount:1250,score:4},dueDate:'2026-11-01',priority:2},'staff',now,k);
 assert.deepEqual(q.create({title:'First',data:{name:'Ada',email:'ada@example.test',amount:1250,score:4},dueDate:'2026-11-01',priority:2},'staff',now,k),{...a,replayed:true});
 const listed=q.list({},now)[0];assert.equal(listed.overdue,true);assert.equal(listed.unassigned,true);
 q.assign(a.id,'sam',1,'staff',now);q.move(a.id,'working',2,'sam',now);q.note(a.id,'Called back','sam',now);
 q.move(a.id,'approved',3,'owner',now,true);q.move(a.id,'done',4,'owner',now,true);
 const item=q.read(a.id,now);assert.equal(item.state,'done');assert.equal(item.overdue,false,'closed items are not overdue');
 assert.deepEqual(item.history.map(h=>h.event),['created','assigned','moved','note','moved','moved']);assert.equal(item.history[3].detail,'Called back');
 assert.deepEqual(q.counts(),{open:0,working:0,approved:0,done:1});
 const pub=q.createPublic('From the web',{name:'Bo',email:'bo@example.test'},key(),now);assert.equal(q.read(pub.id).createdBy,'public');
 assert.equal(q.exportFor('ADA@example.test').length,1);assert.equal(q.exportFor('ADA@example.test')[0].history.length,6);
 assert.deepEqual(q.erase(a.id,'owner',now),{erased:true});assert.equal(q.read(a.id),null);
 const raw=db.prepare("SELECT title,data_json FROM work_items WHERE id=?").get(a.id);assert.deepEqual({...raw},{title:'[erased]',data_json:'{}'});
 assert.equal(db.prepare("SELECT count(*) n FROM work_history WHERE item_id=? AND event='note' AND detail IS NOT NULL").get(a.id).n,0,'note text is erased, the skeleton stays');
});
