/** Training: role-based tasks per installed module, completed by the person with a short demonstration note and signed off by the owner. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,text,actor,isDate,type Row} from '../../kernel/node/kernel.ts';

export const trainingConfig:QueueConfig={kind:'training-task',initial:'assigned',states:['assigned','practised','signed_off','needs_help'],
 transitions:{assigned:['practised','needs_help'],needs_help:['assigned','practised'],practised:['signed_off','needs_help'],signed_off:[]},closed:['signed_off'],approvalRoles:{signed_off:'owner'},requireAssigneeFor:['practised'],
 fields:[
  {key:'module',label:'Module',kind:'text',required:true,max:60,column:true},
  {key:'role',label:'Role',kind:'select',required:true,options:['owner','manager','front-desk','staff'],column:true},
  {key:'demonstration',label:'What the person did on the practice data',kind:'textarea',max:2000},
  {key:'question',label:'Open questions',kind:'textarea',max:2000},
 ]};
export class TrainingStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,trainingConfig);}
 protected beforeMove(_item:Row,to:string,data:Record<string,unknown>){if(to==='practised'&&!data.demonstration)bad('invalid_state','Record what the person did on the practice data.');}
 /** Assign one task per daily duty of a module to a person. */
 assignModule(person:string,module:string,role:string,tasks:string[],due:string,by:string,now:string){
  const who=actor(by),name=text(person,120,'invalid_item','Person');if(!isDate(due))bad('invalid_item','Choose a due date.');
  if(!Array.isArray(tasks)||!tasks.length||tasks.length>20)bad('invalid_item','List 1–20 tasks.');
  return this.tx(()=>tasks.map(task=>this.create({title:text(task,200,'invalid_item','Task'),assignee:name,dueDate:due,data:{module,role}},who,now)));
 }
}
