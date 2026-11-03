/** Support inbox: customer requests from any channel, assignment, escalation and resolution. No messaging provider or CRM is required. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';

export const handoffConfig:QueueConfig={kind:'handoff',initial:'new',states:['new','assigned','waiting_customer','escalated','resolved','closed'],
 transitions:{new:['assigned','escalated','resolved'],assigned:['waiting_customer','escalated','resolved'],waiting_customer:['assigned','resolved'],escalated:['assigned','resolved'],resolved:['closed','assigned'],closed:[]},
 closed:['resolved','closed'],requireAssigneeFor:['assigned','escalated'],publicCreate:true,
 fields:[
  {key:'customerName',label:'Customer name',kind:'text',required:true,max:120,personal:true,publicInput:true,column:true},
  {key:'email',label:'Email',kind:'email',personal:true,publicInput:true,column:true},
  {key:'phone',label:'Phone',kind:'phone',personal:true,publicInput:true},
  {key:'channel',label:'Channel',kind:'select',options:['web','phone','email','walk-in','chat','social','other'],column:true},
  {key:'category',label:'Topic',kind:'select',options:['question','booking','order','complaint','billing','other'],publicInput:true},
  {key:'message',label:'Message',kind:'textarea',required:true,max:4000,personal:true,publicInput:true},
 ]};
export class HandoffStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,handoffConfig);}
 /** Public requests always enter as web requests; staff choose the channel for requests they log. */
 protected beforeSave(data:Record<string,unknown>,existing:unknown){if(!existing&&data.channel===undefined)data.channel='web';}
}
