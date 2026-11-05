/** Field service: jobs from request to completion with dispatch, on-site and follow-up states. No scheduling, quote, stock or invoice module is required. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,isDate,type Row} from '../../kernel/node/kernel.ts';

export const fieldConfig:QueueConfig={kind:'job',initial:'requested',states:['requested','scheduled','dispatched','on_site','completed','needs_follow_up','cancelled'],
 transitions:{requested:['scheduled','cancelled'],scheduled:['dispatched','requested','cancelled'],dispatched:['on_site','scheduled','cancelled'],on_site:['completed','needs_follow_up'],needs_follow_up:['scheduled','completed'],completed:[],cancelled:[]},
 closed:['completed','cancelled'],requireAssigneeFor:['dispatched','on_site'],
 fields:[
  {key:'customerName',label:'Customer',kind:'text',required:true,max:120,personal:true,column:true},
  {key:'phone',label:'Phone',kind:'phone',personal:true},
  {key:'email',label:'Email',kind:'email',personal:true},
  {key:'address',label:'Site address',kind:'text',required:true,max:300,personal:true,column:true},
  {key:'jobType',label:'Job type',kind:'text',required:true,max:120,column:true},
  {key:'description',label:'Problem description',kind:'textarea',max:4000},
  {key:'scheduledDate',label:'Scheduled date',kind:'date',column:true},
  {key:'window',label:'Arrival window',kind:'text',max:40,hint:'09:00–12:00'},
  {key:'workDone',label:'Work done',kind:'textarea',max:4000},
  {key:'customerConfirmedBy',label:'Completion confirmed by (name)',kind:'text',max:120},
 ]};
export class FieldServiceStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,fieldConfig);}
 /** Versioned read view for delivery quality: jobs with state, date and assignee. Field service stays the authority. */
 migrate(){super.migrate();this.db.exec(`DROP VIEW IF EXISTS growth_field_jobs_v1; CREATE VIEW growth_field_jobs_v1 AS SELECT tenant_id, id job_id, state, json_extract(data_json,'$.scheduledDate') scheduled_date, assignee, revision FROM work_items WHERE kind='job' AND erased=0;`);}
 protected beforeMove(_item:Row,to:string,data:Record<string,unknown>){
  if(to==='scheduled'&&!isDate(data.scheduledDate))bad('invalid_state','Set the scheduled date first.');
  if(to==='completed'&&(!data.workDone||!data.customerConfirmedBy))bad('invalid_state','Record the work done and who confirmed completion.');
 }
 /** Today's run sheet for one technician, ordered by date. */
 runSheet(assignee:string,date:string,now:string){
  if(!isDate(date))bad('invalid_request','Choose a date.');
  return this.list({assignee,open:true,limit:500},now).filter(i=>i.data.scheduledDate===date);
 }
}
