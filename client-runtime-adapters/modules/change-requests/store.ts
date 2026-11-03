/** Change and fault requests between the business and its engineering support, with scope agreement and verification. No response time is promised. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,type Row} from '../../kernel/node/kernel.ts';

export const changeConfig:QueueConfig={kind:'change-request',initial:'new',states:['new','triaged','agreed','in_progress','ready_for_check','done','declined'],
 transitions:{new:['triaged','declined'],triaged:['agreed','declined'],agreed:['in_progress'],in_progress:['ready_for_check'],ready_for_check:['done','in_progress'],done:[],declined:['new']},closed:['done','declined'],approvalRoles:{agreed:'owner',done:'owner'},
 fields:[
  {key:'kind',label:'Kind',kind:'select',required:true,options:['fault','change','question','security'],column:true},
  {key:'severity',label:'Impact',kind:'select',required:true,options:['site-down','feature-broken','degraded','cosmetic','not-applicable'],column:true},
  {key:'module',label:'Module or page',kind:'text',max:120,column:true},
  {key:'steps',label:'What happened / what is wanted',kind:'textarea',required:true,max:4000},
  {key:'environment',label:'Browser, device, build',kind:'text',max:300},
  {key:'scope',label:'Agreed scope and whether it is in the support agreement',kind:'textarea',max:4000},
  {key:'verification',label:'How the result was checked',kind:'textarea',max:2000},
 ]};
export class ChangeRequestsStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,changeConfig);}
 protected beforeMove(_item:Row,to:string,data:Record<string,unknown>){
  if(to==='agreed'&&!data.scope)bad('invalid_state','Record the agreed scope and whether it is covered before work starts.');
  if(to==='done'&&!data.verification)bad('invalid_state','Record how the result was checked.');
 }
}
