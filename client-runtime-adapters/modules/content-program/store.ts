/** Content program: topics through drafting, factual review, owner approval and human publication. Nothing is published automatically. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,type Row} from '../../kernel/node/kernel.ts';

export const contentConfig:QueueConfig={kind:'content',initial:'idea',states:['idea','drafting','review','approved','published','archived'],
 transitions:{idea:['drafting','archived'],drafting:['review','idea'],review:['approved','drafting'],approved:['published','drafting'],published:['archived','drafting'],archived:['idea']},closed:['archived'],approvalRoles:{approved:'owner'},
 fields:[
  {key:'destination',label:'Destination',kind:'select',options:['website-article','website-page','social','newsletter','listing','other'],required:true,column:true},
  {key:'targetQuery',label:'Search intent or audience question',kind:'text',max:200,column:true},
  {key:'language',label:'Language',kind:'text',max:10,hint:'lt, en'},
  {key:'evidence',label:'Approved facts and sources',kind:'textarea',max:4000},
  {key:'draftLink',label:'Draft link',kind:'url'},
  {key:'claimsChecked',label:'Every claim is supported by the approved facts',kind:'checkbox'},
  {key:'publishedLink',label:'Published link',kind:'url',column:true},
 ]};
export class ContentStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,contentConfig);}
 protected beforeMove(_item:Row,to:string,data:Record<string,unknown>){
  if(to==='review'&&!data.draftLink)bad('invalid_state','Add the draft link before review.');
  if(to==='approved'&&(data.claimsChecked!==true||!data.evidence))bad('invalid_state','Record the supporting facts and confirm every claim was checked before approval.');
  if(to==='published'&&!data.publishedLink)bad('invalid_state','Record where it was published.');
 }
}
