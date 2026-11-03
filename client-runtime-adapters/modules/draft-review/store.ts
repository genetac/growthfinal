/** Draft review for AI-assisted or staff-written drafts (summaries, replies, campaign concepts): sources recorded, claims and audience
 * permission checked, owner approval, then handed to a person to use. Nothing is sent or published from here. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,type Row} from '../../kernel/node/kernel.ts';

export const draftConfig:QueueConfig={kind:'draft',initial:'drafting',states:['drafting','review','approved','handed_off','rejected'],
 transitions:{drafting:['review'],review:['approved','rejected','drafting'],approved:['handed_off','drafting'],handed_off:[],rejected:['drafting']},closed:['handed_off','rejected'],approvalRoles:{approved:'owner'},
 fields:[
  {key:'kind',label:'Kind',kind:'select',required:true,options:['summary','reply','campaign-concept','social-post','other'],column:true},
  {key:'origin',label:'Written by',kind:'select',required:true,options:['staff','ai-assisted'],column:true},
  {key:'sources',label:'Approved sources used',kind:'textarea',required:true,max:4000},
  {key:'draft',label:'Draft',kind:'textarea',required:true,max:10000},
  {key:'claimsChecked',label:'Every claim is supported by the sources',kind:'checkbox'},
  {key:'audience',label:'Intended audience',kind:'text',max:300},
  {key:'audiencePermission',label:'Audience permission checked for the channel',kind:'checkbox'},
  {key:'budgetMinor',label:'Spend this would commit (0 if none)',kind:'money'},
  {key:'handoff',label:'Who used it and where',kind:'text',max:300},
 ]};
export class DraftReviewStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,draftConfig);}
 protected beforeMove(_item:Row,to:string,data:Record<string,unknown>){
  if(to==='review'&&data.claimsChecked!==true)bad('invalid_state','Check every claim against the sources before review.');
  if(to==='approved'&&data.kind==='campaign-concept'&&data.audiencePermission!==true)bad('invalid_state','A campaign needs the audience permission checked for its channel.');
  if(to==='handed_off'&&!data.handoff)bad('invalid_state','Record who used the draft and where.');
 }
}
