/** Privacy requests: access, erasure, correction, objection and consent withdrawal, with identity checks, a statutory deadline and
 * a per-module checklist so each store's own export or erase action is recorded. This pack does not reach into other modules' data itself. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig,type QueueItemInput} from '../../kernel/node/queue.ts';
import {bad,isDate,type Row} from '../../kernel/node/kernel.ts';
import {addDays} from '../../kernel/node/time.ts';

export const privacyConfig:QueueConfig={kind:'privacy-request',initial:'received',states:['received','verifying','in_progress','completed','refused'],
 transitions:{received:['verifying','refused'],verifying:['in_progress','refused'],in_progress:['completed','refused'],completed:[],refused:[]},closed:['completed','refused'],approvalRoles:{completed:'owner',refused:'owner'},publicCreate:true,
 fields:[
  {key:'type',label:'Request',kind:'select',required:true,options:['access','erasure','correction','objection','withdraw-consent','portability'],publicInput:true,column:true},
  {key:'name',label:'Name',kind:'text',required:true,max:120,personal:true,publicInput:true,column:true},
  {key:'email',label:'Email',kind:'email',required:true,personal:true,publicInput:true},
  {key:'phone',label:'Phone',kind:'phone',personal:true,publicInput:true},
  {key:'details',label:'Details',kind:'textarea',max:4000,personal:true,publicInput:true},
  {key:'receivedOn',label:'Received on',kind:'date',column:true},
  {key:'identityCheck',label:'How identity was confirmed',kind:'textarea',max:1000},
  {key:'modulesChecked',label:'Modules checked and actions taken',kind:'textarea',max:4000},
  {key:'outcome',label:'Response sent to the person',kind:'textarea',max:4000},
  {key:'refusalReason',label:'Legal reason for refusing or retaining',kind:'textarea',max:2000},
 ]};
export class PrivacyRequestsStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,privacyConfig);}
 /** The response deadline defaults to one month (30 days) from receipt; the business's adviser confirms any extension. */
 protected beforeSave(data:Record<string,unknown>,existing:Row|null,input:QueueItemInput,now?:string){
  if(!data.receivedOn)data.receivedOn=(now??new Date().toISOString()).slice(0,10);
  if(!isDate(data.receivedOn))bad('invalid_item','The received date is invalid.');
  if(!existing&&!input.dueDate)(input as {dueDate?:string}).dueDate=addDays(String(data.receivedOn),30);
 }
 protected beforeMove(_item:Row,to:string,data:Record<string,unknown>){
  if(to==='in_progress'&&!data.identityCheck)bad('invalid_state','Record how the person’s identity was confirmed first.');
  if(to==='completed'&&(!data.modulesChecked||!data.outcome))bad('invalid_state','Record which modules were checked, what was done and the response sent.');
  if(to==='refused'&&!data.refusalReason)bad('invalid_state','Record the legal reason for refusing.');
 }
}
