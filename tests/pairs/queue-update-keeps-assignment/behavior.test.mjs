import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {make} from '../work-queue-primitive/helpers.mjs';
import {now} from '../../helpers/module-pack.mjs';

test('editing an item keeps its assignee, due date and priority unless they are sent',()=>{
 const q=make(new DatabaseSync(':memory:')),a=q.create({title:'Task',data:{name:'Ada'},assignee:'sam',dueDate:'2026-11-20',priority:3},'staff',now);
 q.update(a.id,{title:'Task renamed',data:{name:'Ada'}},1,'staff',now);
 const item=q.read(a.id);assert.deepEqual([item.title,item.assignee,item.dueDate,item.priority],['Task renamed','sam','2026-11-20',3]);
 q.update(a.id,{title:'Task renamed',data:{name:'Ada'},dueDate:'2026-11-25',priority:1},2,'staff',now);
 assert.deepEqual([q.read(a.id).dueDate,q.read(a.id).priority,q.read(a.id).assignee],['2026-11-25',1,'sam']);
});
