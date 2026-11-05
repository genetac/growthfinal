/** Risk register: risks with an owner, likelihood and impact (an ordinal 1–25 score, not a money estimate), a mitigation
 * plan, a control test that must come after the plan and is checked by someone else, acceptance within the appetite and
 * the review date, or escalation. Care checks flag a missed review and an expired acceptance.
 * Workflow contract: the expansion kit's capabilities/risk-register/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,whole,text,iso,stamp} from '../../kernel/node/kernel.ts';

export const riskWorkflow:WorkflowContract={"id":"risk-register","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","assessed","planned","verified"],"configFields":["appetiteScore"],"actions":[{"action":"assess","from":["draft"],"to":"assessed","inputFields":[],"requiredEvidenceKinds":["measurement"],"independentActor":false,"startsEvidenceCycle":false},{"action":"plan-mitigation","from":["assessed"],"to":"planned","inputFields":[],"requiredEvidenceKinds":["checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"verify-controls","from":["planned"],"to":"verified","inputFields":["residualLikelihood","residualImpact"],"requiredEvidenceKinds":["recovery-test"],"independentActor":true,"startsEvidenceCycle":false},{"action":"accept","from":["verified"],"to":"accepted","inputFields":["acceptedUntil"],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"escalate","from":["assessed","verified"],"to":"escalated","inputFields":["reason"],"requiredEvidenceKinds":["checklist"],"independentActor":false,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const riskRecords:RecordSchema={kind:'workflow-records',record:'Risk',
 fields:[{key:'ownerId',label:'Risk owner (staff name)',kind:'text',max:120,column:true},{key:'likelihood',label:'Likelihood 1–5',kind:'whole',min:1,max:5,column:true},{key:'impact',label:'Impact 1–5',kind:'whole',min:1,max:5,column:true},
  {key:'reviewDate',label:'Review by',kind:'date',column:true},{key:'description',label:'What could happen and why',kind:'textarea',required:false}],
 config:[{key:'appetiteScore',label:'Highest acceptable score (1–25)',kind:'whole',min:1,max:25}]};
const score=(v:unknown,label:string)=>whole(v,1,5,'invalid_input',label);

export class RiskRegisterStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,riskWorkflow,riskRecords);}
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action==='verify-controls')return {residualLikelihood:score(i.residualLikelihood,'The residual likelihood'),residualImpact:score(i.residualImpact,'The residual impact')};
  if(action==='accept')return {acceptedUntil:iso(i.acceptedUntil)};
  if(action==='escalate')return {reason:text(i.reason,500,'invalid_input','A reason')};
  return i;
 }
 protected onAction(c:ActionContext){
  const r=this.record(c.recordId);
  if(c.action==='assess')c.facts.initialScore=Number(r.data.likelihood)*Number(r.data.impact);
  if(c.action==='verify-controls'){
   const since=stamp(c.transitionedAt);
   if(!c.evidence.some(e=>e.kind==='recovery-test'&&stamp(e.observedAt)>=since&&stamp(e.submittedAt)>=since))bad('invalid_evidence','The control test must be done and recorded after the mitigation plan.');
   c.facts.residualScore=Number(c.input.residualLikelihood)*Number(c.input.residualImpact);c.facts.residual={...c.input};
  }
  if(c.action==='accept'){
   if(Number(c.facts.residualScore)>Number(c.config.appetiteScore))bad('invalid_state','The residual risk is above the appetite; escalate it instead.');
   if(stamp(c.input.acceptedUntil)<=stamp(c.now))bad('invalid_input','The acceptance must end in the future.');
   if(stamp(c.input.acceptedUntil)>Date.parse(r.data.reviewDate+'T23:59:59.999Z'))bad('invalid_input','The acceptance cannot run past the review date.');
   c.facts.acceptedUntil=c.input.acceptedUntil;
  }
  if(c.action==='escalate')c.facts.escalationReason=c.input.reason;
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const r=this.record(view.recordId),out:CareResult[]=[];
  out.push({rule:'review_due',result:view.state!=='escalated'&&now.slice(0,10)>String(r.data.reviewDate)?'fail':'pass',reason:'explicit_review_deadline',detail:{reviewDate:r.data.reviewDate}});
  out.push(view.state!=='accepted'?{rule:'acceptance_expired',result:'unknown',reason:'not_accepted'}:{rule:'acceptance_expired',result:stamp(now)>stamp(view.facts.acceptedUntil)?'fail':'pass',reason:'acceptance_window',detail:{acceptedUntil:view.facts.acceptedUntil}});
  return out;
 }
}
