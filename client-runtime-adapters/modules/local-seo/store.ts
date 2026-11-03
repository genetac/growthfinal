/** Local SEO: owner-reviewed changes to business profiles, tracked as proposed → approved → applied → verified, with stale and failed states. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,isDate,type Row} from '../../kernel/node/kernel.ts';

export const localSeoConfig:QueueConfig={kind:'profile-change',initial:'proposed',states:['proposed','approved','applied','verified','failed','stale','dropped'],
 transitions:{proposed:['approved','dropped'],approved:['applied','dropped'],applied:['verified','failed'],failed:['approved','dropped'],verified:['stale'],stale:['proposed'],dropped:[]},closed:['dropped'],approvalRoles:{approved:'owner'},
 fields:[
  {key:'platform',label:'Platform',kind:'select',options:['google-business-profile','bing-places','apple-business-connect','facebook','website','other'],required:true,column:true},
  {key:'field',label:'Field',kind:'select',options:['name','address','phone','hours','special-hours','categories','description','website','photos','attributes','other'],required:true,column:true},
  {key:'currentValue',label:'Current value (as observed)',kind:'textarea',max:2000},
  {key:'proposedValue',label:'Proposed value',kind:'textarea',required:true,max:2000},
  {key:'observedOn',label:'Observed on',kind:'date'},
  {key:'evidence',label:'Evidence after applying',kind:'textarea',max:1000},
 ]};
export class LocalSeoStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,localSeoConfig);}
 protected beforeMove(_item:Row,to:string,data:Record<string,unknown>){
  if(to==='verified'&&!data.evidence)bad('invalid_state','Record evidence that the platform shows the new value.');
 }
 /** Verified values observed more than `days` ago are due for a recheck. */
 dueForRecheck(now:string,days=90){
  const cutoff=new Date(Date.parse(now)-days*86400000).toISOString();
  return this.list({state:'verified',limit:500},now).filter(i=>i.updatedAt<cutoff||(typeof i.data.observedOn==='string'&&isDate(i.data.observedOn)&&i.data.observedOn<cutoff.slice(0,10)));
 }
}
