import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {make} from '../work-queue-primitive/helpers.mjs';
import {now} from '../../helpers/module-pack.mjs';

test('an explicit empty assignee or due date clears it, and invalid values are still refused',()=>{
 const q=make(new DatabaseSync(':memory:')),a=q.create({title:'Task',data:{name:'Ada'},assignee:'sam',dueDate:'2026-11-20'},'staff',now);
 q.update(a.id,{title:'Task',data:{name:'Ada'},assignee:null,dueDate:null},1,'staff',now);
 assert.deepEqual([q.read(a.id).assignee,q.read(a.id).dueDate],[null,null]);
 assert.throws(()=>q.update(a.id,{title:'Task',data:{name:'Ada'},priority:9},2,'staff',now));
 assert.throws(()=>q.update(a.id,{title:'Task',data:{name:'Ada'},dueDate:'2026-02-30'},2,'staff',now));
});
