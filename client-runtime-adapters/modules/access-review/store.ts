/** Access review: periodic checks of who can reach each system, with removals and secret rotation recorded as evidence. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,actor,isDate,type Row} from '../../kernel/node/kernel.ts';

export const accessConfig:QueueConfig={kind:'access-check',initial:'due',states:['due','reviewing','changes_needed','confirmed'],
 transitions:{due:['reviewing'],reviewing:['changes_needed','confirmed'],changes_needed:['reviewing'],confirmed:['due']},closed:['confirmed'],approvalRoles:{confirmed:'owner'},
 fields:[
  {key:'system',label:'System',kind:'text',required:true,max:120,column:true,hint:'Client admin, hosting, domain, email'},
  {key:'area',label:'Area',kind:'select',required:true,column:true,options:['accounts-and-roles','shared-passwords','api-keys','backups','devices','vendor-access','two-factor']},
  {key:'findings',label:'Who has access and what was found',kind:'textarea',max:4000},
  {key:'changesMade',label:'Accounts removed, roles reduced or secrets rotated',kind:'textarea',max:4000},
  {key:'nextReview',label:'Next review',kind:'date',column:true},
 ]};
const standard:[string,string][]=[['Client admin','accounts-and-roles'],['Client admin','two-factor'],['Hosting account','accounts-and-roles'],['Domain registrar','accounts-and-roles'],['Provider API keys','api-keys'],['Shared passwords','shared-passwords'],['Backups','backups']];
export class AccessReviewStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,accessConfig);}
 protected beforeMove(_item:Row,to:string,data:Record<string,unknown>){
  if(to==='confirmed'&&(!data.findings||!isDate(data.nextReview)))bad('invalid_state','Record the findings and the next review date.');
  if(to==='reviewing'&&_item.state==='changes_needed'&&!data.changesMade)bad('invalid_state','Record the changes made before reviewing again.');
 }
 startCycle(due:string,by:string,now:string){const who=actor(by);if(!isDate(due))bad('invalid_item','Choose a due date.');return this.tx(()=>standard.map(([system,area])=>this.create({title:system+' — '+area.replace(/-/g,' '),dueDate:due,priority:2,data:{system,area}},who,now)));}
}
