/** Accessibility review: findings per journey and WCAG 2.2 criterion, fixed and re-tested with evidence. No compliance claim is made. */
import type {DatabaseSync} from 'node:sqlite';
import {QueueStore,type QueueConfig} from '../../kernel/node/queue.ts';
import {bad,actor,isDate,type Row} from '../../kernel/node/kernel.ts';

export const accessibilityConfig:QueueConfig={kind:'a11y-finding',initial:'open',states:['open','fixing','retest','resolved','accepted_risk'],
 transitions:{open:['fixing','accepted_risk'],fixing:['retest','open'],retest:['resolved','fixing'],resolved:['open'],accepted_risk:['open']},closed:['resolved','accepted_risk'],approvalRoles:{accepted_risk:'owner'},
 fields:[
  {key:'journey',label:'User journey',kind:'text',required:true,max:120,column:true,hint:'Book an appointment'},
  {key:'criterion',label:'WCAG 2.2 criterion',kind:'select',required:true,column:true,options:['1.1.1 Non-text content','1.3.1 Info and relationships','1.4.3 Contrast (minimum)','1.4.10 Reflow','1.4.11 Non-text contrast','2.1.1 Keyboard','2.4.3 Focus order','2.4.7 Focus visible','2.4.11 Focus not obscured','2.5.8 Target size (minimum)','3.3.1 Error identification','3.3.2 Labels or instructions','3.3.8 Accessible authentication','4.1.2 Name, role, value','other']},
  {key:'severity',label:'Impact',kind:'select',options:['blocker','serious','moderate','minor'],required:true,column:true},
  {key:'page',label:'Page or screen',kind:'text',max:300},
  {key:'observation',label:'What happens',kind:'textarea',required:true,max:4000},
  {key:'method',label:'How it was tested',kind:'select',options:['keyboard','screen-reader','zoom-400','contrast-tool','automated-scan','user-feedback'],required:true},
  {key:'retestEvidence',label:'Retest evidence',kind:'textarea',max:2000},
  {key:'riskReason',label:'Reason to accept the risk',kind:'textarea',max:2000},
 ]};
export class AccessibilityStore extends QueueStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,accessibilityConfig);}
 protected beforeMove(_item:Row,to:string,data:Record<string,unknown>){
  if(to==='resolved'&&!data.retestEvidence)bad('invalid_state','Record how the fix was re-tested.');
  if(to==='accepted_risk'&&(!data.riskReason||data.severity==='blocker'))bad('invalid_state',data.severity==='blocker'?'A blocker cannot be accepted as a risk.':'Record why the risk is accepted.');
 }
 /** Summary by journey; resolved means re-tested, not certified. */
 summary(){const out:Record<string,Record<string,number>>={};for(const i of this.list({limit:500})){const j=String(i.data.journey);(out[j]??={})[i.state]=(out[j][i.state]??0)+1;}return {journeys:out,statement:'This is a record of reviewed journeys and fixes, not a certificate of WCAG conformance.'};}
 /** Start a review of one journey with the standard checks to perform. */
 startJourney(journey:string,by:string,now:string,due?:string){
  const who=actor(by);if(due&&!isDate(due))bad('invalid_item','The due date is invalid.');
  const checks:[string,string][]= [['2.1.1 Keyboard','keyboard'],['2.4.7 Focus visible','keyboard'],['1.4.3 Contrast (minimum)','contrast-tool'],['1.4.10 Reflow','zoom-400'],['4.1.2 Name, role, value','screen-reader'],['3.3.2 Labels or instructions','screen-reader']];
  return this.tx(()=>checks.map(([criterion,method])=>this.create({title:'Check '+criterion.split(' ').slice(1).join(' ')+' — '+journey,dueDate:due??null,data:{journey,criterion,severity:'moderate',method,observation:'To be checked'}},who,now)));
 }
}
