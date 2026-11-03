/** Staff onboarding and offboarding checklists with minimal staff data. Access revocation tasks cannot be skipped. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,text,isDate,actor,type Row} from '../../kernel/node/kernel.ts';

export const onboardingConfig:QueueConfig={kind:'onboarding',initial:'todo',states:['todo','in_progress','done','skipped'],
 transitions:{todo:['in_progress','done','skipped'],in_progress:['done','todo'],done:[],skipped:['todo']},closed:['done','skipped'],
 fields:[
  {key:'person',label:'Staff member',kind:'text',required:true,max:120,personal:true,column:true},
  {key:'flow',label:'Flow',kind:'select',options:['onboarding','offboarding'],required:true,column:true},
  {key:'system',label:'System or area',kind:'text',max:120,column:true,hint:'Admin account, keys, payroll form'},
  {key:'revokesAccess',label:'This task removes access',kind:'checkbox'},
  {key:'evidence',label:'Evidence (who confirmed and how)',kind:'textarea',max:1000},
 ]};
const standard={onboarding:[['Create admin account with the right role','Admin account',false],['Share house rules and privacy notice','Policies',false],['Record emergency contact where the business keeps it','HR file',false],['Walk through daily tasks','Training',false]],
 offboarding:[['Remove admin account or role','Admin account',true],['Collect keys, cards and devices','Physical access',true],['Revoke shared passwords and rotate them','Shared credentials',true],['Close remaining payroll and time records','Payroll',false]]} as const;
export class OnboardingStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,onboardingConfig);}
 /** Access removal must be confirmed done with evidence; it cannot be skipped. */
 protected beforeMove(_item:Row,to:string,data:Record<string,unknown>){
  if(data.revokesAccess===true&&to==='skipped')bad('invalid_state','An access-removal task cannot be skipped.');
  if(data.revokesAccess===true&&to==='done'&&!data.evidence)bad('invalid_state','Record who confirmed the access was removed before closing.');
 }
 /** Create the standard checklist for one person in one transaction. */
 startFlow(person:string,flow:'onboarding'|'offboarding',startDate:string,by:string,now:string){
  const who=actor(by),name=text(person,120,'invalid_item','Staff member');if(!['onboarding','offboarding'].includes(flow))bad('invalid_item','Choose onboarding or offboarding.');if(!isDate(startDate))bad('invalid_item','The date is invalid.');
  return this.tx(()=>standard[flow].map(([task,system,revokes])=>this.create({title:task,dueDate:startDate,priority:revokes?3:1,data:{person:name,flow,system,revokesAccess:revokes}},who,now)));
 }
}
