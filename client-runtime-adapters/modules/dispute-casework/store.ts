/** Dispute casework: a payment dispute or chargeback with its amount and response deadline, a case compiled with documents
 * and a checklist, reviewed by someone else, the submission recorded before the deadline with a receipt, and the provider's
 * decision recorded with a recovered amount that must match the outcome. Care checks flag a deadline within 48 hours.
 * Nothing is submitted to a provider from here. Workflow contract: the kit's capabilities/dispute-casework/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,iso,stamp,whole,oneOf} from '../../kernel/node/kernel.ts';

export const disputeWorkflow:WorkflowContract={"id":"dispute-casework","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","compiled","reviewed"],"configFields":["deadlineAt","schemeRef"],"actions":[{"action":"compile","from":["draft"],"to":"compiled","inputFields":[],"requiredEvidenceKinds":["document","checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"review","from":["compiled"],"to":"reviewed","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"record-submission","from":["reviewed"],"to":"submitted","inputFields":["submissionReference","submittedAt"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false},{"action":"record-decision","from":["submitted"],"to":"resolved","inputFields":["outcome","recoveredMinor"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const disputeRecords:RecordSchema={kind:'workflow-records',record:'DisputeCase',
 fields:[{key:'providerRef',label:'Provider and case reference',kind:'text',max:200,column:true,hint:'Stripe dp_123'},{key:'currency',label:'Currency',kind:'currency',column:true},{key:'amountMinor',label:'Disputed amount',kind:'signedMinor',money:'currency',column:true},
  {key:'deadline',label:'Response deadline (date)',kind:'date',column:true},{key:'ownerId',label:'Owner (staff name)',kind:'text',max:120,column:true}],
 config:[{key:'deadlineAt',label:'Response deadline (exact time, UTC)',kind:'instant'},{key:'schemeRef',label:'Scheme or reason code',kind:'text',max:120}]};

export class DisputeCaseworkStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,disputeWorkflow,disputeRecords);}
 protected checkRecord(d:Record<string,unknown>,c:Record<string,unknown>){
  if(Number(d.amountMinor)<=0)bad('invalid_record','The disputed amount must be above zero.');
  if(String(c.deadlineAt).slice(0,10)!==d.deadline)bad('invalid_config','The exact deadline must fall on the deadline date (UTC).');
 }
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action==='record-submission')return {submissionReference:text(i.submissionReference,120,'invalid_input','The submission reference'),submittedAt:iso(i.submittedAt)};
  if(action==='record-decision')return {outcome:oneOf(i.outcome,['accepted','rejected','partial'],'invalid_input','The outcome'),recoveredMinor:whole(i.recoveredMinor,0,10_000_000_000_000,'invalid_amount','The recovered amount')};
  return i;
 }
 protected onAction(c:ActionContext){
  const r=this.record(c.recordId);
  if(c.action==='record-submission'){
   if(stamp(c.input.submittedAt)>stamp(c.now))bad('invalid_input','The submission time cannot be in the future.');
   if(stamp(c.input.submittedAt)>stamp(c.config.deadlineAt))bad('invalid_input','The submission was after the deadline.');
   c.facts.submission={...c.input};
  }
  if(c.action==='record-decision'){
   const amount=Number(r.data.amountMinor),got=Number(c.input.recoveredMinor),o=c.input.outcome;
   if(got>amount)bad('invalid_input','The recovered amount is more than the disputed amount.');
   if(!(o==='accepted'?got===amount:o==='rejected'?got===0:got>0&&got<amount))bad('invalid_input','The recovered amount does not match the outcome.');
   c.facts.decision={...c.input,lostMinor:amount-got};
  }
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  if(!['draft','compiled','reviewed'].includes(view.state))return [{rule:'deadline_near',result:'pass',reason:'submitted_or_closed'}];
  const left=stamp(view.config.deadlineAt)-stamp(now);
  return [{rule:'deadline_near',result:left<48*3_600_000?'fail':'pass',reason:'response_deadline',detail:{deadlineAt:view.config.deadlineAt,hoursLeft:Math.floor(left/3_600_000)}}];
 }
}
