/** Retention follow-ups: inspectable segments and a reviewed contact queue. Marketing contact needs recorded permission at the moment of contact. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,type Row} from '../../kernel/node/kernel.ts';

export const retentionConfig:QueueConfig={kind:'follow-up',initial:'planned',states:['planned','contacted','no_response','converted','opted_out','closed'],
 transitions:{planned:['contacted','closed'],contacted:['no_response','converted','opted_out','closed'],no_response:['contacted','closed'],converted:['closed'],opted_out:['closed'],closed:[]},closed:['closed','opted_out'],
 fields:[
  {key:'customerName',label:'Customer',kind:'text',required:true,max:120,personal:true,column:true},
  {key:'email',label:'Email',kind:'email',personal:true},
  {key:'phone',label:'Phone',kind:'phone',personal:true},
  {key:'segment',label:'Segment (rule used)',kind:'text',required:true,max:200,column:true,hint:'No visit in 90 days'},
  {key:'purpose',label:'Purpose',kind:'select',options:['service','marketing'],required:true,column:true},
  {key:'channel',label:'Channel',kind:'select',options:['phone','email','sms','in-person','letter'],required:true,column:true},
  {key:'permissionRecorded',label:'Marketing permission is recorded for this channel',kind:'checkbox'},
  {key:'outcome',label:'Outcome',kind:'textarea',max:2000},
 ]};
export class RetentionStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,retentionConfig);}
 /** Re-checked at contact time, not only when the item was planned. */
 protected beforeMove(_item:Row,to:string,data:Record<string,unknown>){
  if(to==='contacted'&&data.purpose==='marketing'&&data.channel!=='in-person'&&data.permissionRecorded!==true)bad('invalid_state','Marketing contact needs recorded permission for this channel.');
  if(to==='contacted'&&this.optedOut(data))bad('invalid_state','This customer opted out; do not contact them for marketing.');
 }
 private optedOut(data:Record<string,unknown>){
  if(data.purpose!=='marketing')return false;const email=String(data.email??'').toLowerCase(),phone=String(data.phone??'').replace(/\D/g,'');
  return this.list({state:'opted_out',limit:500}).some(i=>(email&&String(i.data.email??'').toLowerCase()===email)||(phone&&String(i.data.phone??'').replace(/\D/g,'')===phone));
 }
 /** Segment counts for the owner to inspect before planning more follow-ups. */
 segments(){const out:Record<string,Record<string,number>>={};for(const i of this.list({limit:500})){const s=String(i.data.segment);(out[s]??={})[i.state]=(out[s][i.state]??0)+1;}return out;}
}
