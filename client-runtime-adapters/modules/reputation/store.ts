/** Reputation: customer feedback and public review responses in one queue. Requests are never gated by rating and no review is invented or sent. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,type Row} from '../../kernel/node/kernel.ts';

export const reputationConfig:QueueConfig={kind:'feedback',initial:'received',states:['received','responding','responded','closed'],
 transitions:{received:['responding','closed'],responding:['responded','received'],responded:['closed'],closed:[]},closed:['closed'],publicCreate:true,
 fields:[
  {key:'rating',label:'Rating 1–5',kind:'number',min:1,max:5,publicInput:true,column:true},
  {key:'source',label:'Source',kind:'select',options:['direct','google','facebook','tripadvisor','other'],column:true},
  {key:'reviewUrl',label:'Public review link',kind:'url'},
  {key:'comment',label:'Comment',kind:'textarea',max:4000,personal:true,publicInput:true,required:true},
  {key:'email',label:'Email (optional, for a reply)',kind:'email',personal:true,publicInput:true},
  {key:'consentToContact',label:'You may contact me about this feedback',kind:'checkbox',publicInput:true},
  {key:'response',label:'Our response',kind:'textarea',max:4000},
 ]};
export class ReputationStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,reputationConfig);}
 protected beforeSave(data:Record<string,unknown>,existing:Row|null){if(!existing&&data.source===undefined)data.source='direct';}
 /** A response must be written before an item is marked responded; replying by email needs the customer's permission. */
 protected beforeMove(_item:Row,to:string,data:Record<string,unknown>){
  if(to==='responded'&&!data.response)bad('invalid_state','Write the response before marking it responded.');
  if(to==='responding'&&data.source==='direct'&&data.email&&data.consentToContact!==true)bad('invalid_state','The customer did not agree to be contacted; respond only where they left the feedback.');
 }
}
