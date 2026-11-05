/** Continuity: each critical process has a documented recovery plan with recovery-time and data-loss targets, a drill
 * scheduled ahead, the drill's outage, last good data and recovery times recorded with a recovery test (the kit's C15
 * calculation), and approval by someone else only when the targets were met; otherwise a retest is planned and the earlier
 * drill is kept. Care checks flag a missed review and a drill not recorded a day after its planned time.
 * Workflow contract: the expansion kit's capabilities/continuity/workflow.contract.json (with its plan-retest action). */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,iso,stamp} from '../../kernel/node/kernel.ts';

export const continuityWorkflow:WorkflowContract={"id":"continuity","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","documented","scheduled","tested"],"configFields":["targetRtoMinutes","targetRpoMinutes","dependencyRefs"],"actions":[{"action":"document","from":["draft"],"to":"documented","inputFields":[],"requiredEvidenceKinds":["document","checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"schedule-drill","from":["documented"],"to":"scheduled","inputFields":["plannedAt"],"requiredEvidenceKinds":[],"independentActor":false,"startsEvidenceCycle":false},{"action":"record-drill","from":["scheduled"],"to":"tested","inputFields":["outageAt","recoveredAt","lastGoodAt"],"requiredEvidenceKinds":["recovery-test"],"independentActor":false,"startsEvidenceCycle":false},{"action":"approve","from":["tested"],"to":"approved","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"plan-retest","from":["tested"],"to":"scheduled","inputFields":["plannedAt","reason"],"requiredEvidenceKinds":["checklist"],"independentActor":false,"startsEvidenceCycle":true}],"externalEffectsEnabled":false,"providerVerified":false};
export const continuityRecords:RecordSchema={kind:'workflow-records',record:'ContinuityPlan',
 fields:[{key:'ownerId',label:'Owner (staff name)',kind:'text',max:120,column:true},{key:'criticality',label:'Criticality',kind:'choice',options:['critical','high','medium','low'],column:true},{key:'reviewDate',label:'Review by',kind:'date',column:true},{key:'description',label:'How the process is recovered',kind:'textarea',required:false}],
 config:[{key:'targetRtoMinutes',label:'Recovery time target (minutes)',kind:'whole',min:1,max:525_600},{key:'targetRpoMinutes',label:'Data loss target (minutes)',kind:'whole',min:0,max:525_600},{key:'dependencyRefs',label:'Depends on (other processes, comma separated)',kind:'list',min:0,max:100,required:false}]};
/** C15: data gap = outage − last good; recovery time = recovered − outage. */
export function recovery(i:{outageAt:string;lastGoodAt:string;recoveredAt:string}){
 const a=stamp(i.outageAt),b=stamp(i.lastGoodAt),c=stamp(i.recoveredAt);
 if(b>a||c<a)bad('invalid_input','Use last good data ≤ outage ≤ recovered.');
 return {dataGapMilliseconds:a-b,recoveryMilliseconds:c-a};
}

export class ContinuityStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,continuityWorkflow,continuityRecords);}
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action==='schedule-drill')return {plannedAt:iso(i.plannedAt)};
  if(action==='plan-retest')return {plannedAt:iso(i.plannedAt),reason:text(i.reason,500,'invalid_input','A reason')};
  if(action==='record-drill')return {outageAt:iso(i.outageAt),recoveredAt:iso(i.recoveredAt),lastGoodAt:iso(i.lastGoodAt)};
  return i;
 }
 protected onAction(c:ActionContext){
  if(c.action==='schedule-drill'||c.action==='plan-retest'){
   if(stamp(c.input.plannedAt)<=stamp(c.now))bad('invalid_input','Plan the drill in the future.');
   if(c.action==='plan-retest'){const prior=(c.facts.priorDrills??[]) as unknown[];if(prior.length>=100)bad('invalid_state','The drill history is full.');prior.push({...(c.facts.drill as object),targetsMet:c.facts.targetsMet,retestReason:c.input.reason});c.facts.priorDrills=prior;delete c.facts.drill;delete c.facts.targetsMet;}
   c.facts.plannedAt=c.input.plannedAt;
  }
  if(c.action==='record-drill'){
   if(stamp(c.input.recoveredAt)>stamp(c.now))bad('invalid_input','The recovery time cannot be in the future.');
   if(stamp(c.input.outageAt)<stamp(c.facts.plannedAt))bad('invalid_input','The drill cannot start before its planned time.');
   if(!c.evidence.some(e=>e.kind==='recovery-test'&&stamp(e.observedAt)>=stamp(c.input.recoveredAt)))bad('invalid_evidence','The recovery test must be observed after the recovery.');
   const r=recovery(c.input as {outageAt:string;lastGoodAt:string;recoveredAt:string});
   c.facts.drill={...c.input,...r};c.facts.targetsMet=r.recoveryMilliseconds<=Number(c.config.targetRtoMinutes)*60_000&&r.dataGapMilliseconds<=Number(c.config.targetRpoMinutes)*60_000;
  }
  if(c.action==='approve'&&c.facts.targetsMet!==true)bad('invalid_state','The drill did not meet the recovery targets; plan a retest.');
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const r=this.record(view.recordId),out:CareResult[]=[{rule:'review_due',result:now.slice(0,10)>String(r.data.reviewDate)?'fail':'pass',reason:'explicit_review_deadline',detail:{reviewDate:r.data.reviewDate}}];
  out.push(view.state==='scheduled'?{rule:'drill_overdue',result:stamp(now)>stamp(view.facts.plannedAt)+86_400_000?'fail':'pass',reason:'drill_schedule',detail:{plannedAt:view.facts.plannedAt}}:{rule:'drill_overdue',result:'pass',reason:'no_drill_pending'});
  return out;
 }
}
