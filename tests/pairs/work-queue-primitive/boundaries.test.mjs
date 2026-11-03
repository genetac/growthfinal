import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {QueueStore} from '../../../client-runtime-adapters/kernel/node/queue.ts';
import {now,key} from '../../helpers/module-pack.mjs';
import {config,make} from './helpers.mjs';

test('undeclared moves, missing assignee or approval, stale writes, bad data and other businesses are refused',()=>{
 const db=new DatabaseSync(':memory:'),q=make(db),a=q.create({title:'X',data:{name:'Ada'}},'staff',now);
 assert.throws(()=>q.move(a.id,'done',1,'staff',now),{code:'invalid_state'});
 assert.throws(()=>q.move(a.id,'working',1,'staff',now),{code:'invalid_state'},'assign first');
 q.assign(a.id,'sam',1,'staff',now);q.move(a.id,'working',2,'sam',now);
 assert.throws(()=>q.move(a.id,'approved',3,'sam',now,false),{code:'forbidden'});
 assert.throws(()=>q.move(a.id,'approved',2,'owner',now,true),{code:'stale_revision'});
 for(const data of [{},{name:''},{name:'A',email:'x'},{name:'A',score:6},{name:'A',score:0},{name:'A',amount:-1},{name:'A',amount:1.5},{name:'A',unknown:1}])assert.throws(()=>q.create({title:'Y',data},'staff',now),undefined,JSON.stringify(data));
 assert.throws(()=>q.createPublic('t',{name:'A',internal:'smuggled'},key(),now),{code:'invalid_item'},'only public fields from the public');
 assert.throws(()=>q.create({title:'',data:{name:'A'}},'staff',now));assert.throws(()=>q.create({title:'Z',data:{name:'A'},dueDate:'2026-02-30'},'staff',now));
 assert.throws(()=>new QueueStore(db,'a',{...config,transitions:{open:['nowhere']}}),/Invalid queue/);
 const b=make(db,'b');assert.equal(b.read(a.id),null);assert.deepEqual(b.list(),[]);assert.throws(()=>b.move(a.id,'working',3,'x',now),{code:'not_found'});assert.throws(()=>b.erase(a.id,'x',now),{code:'not_found'});
 q.move(a.id,'approved',3,'owner',now,true);q.move(a.id,'done',4,'owner',now,true);
 assert.throws(()=>q.update(a.id,{title:'Edit',data:{name:'A'}},5,'staff',now),{code:'invalid_state'},'closed items are not editable');
 assert.throws(()=>db.exec("UPDATE work_history SET event='forged'"),/append_only/);assert.throws(()=>db.exec('DELETE FROM work_history'),/append_only/);
 const noPublic=new QueueStore(db,'a',{...config,kind:'other',publicCreate:false});noPublic.migrate();assert.throws(()=>noPublic.createPublic('t',{name:'A'},key(),now),{code:'unavailable'});
});
