/** Policy register: each policy revision is reviewed and published by someone other than its author, then acknowledged by
 * every person in its scope, each for themselves and for this revision only, with a verified receipt. An acknowledgement
 * records that the person read the revision; it does not prove behaviour. Care checks flag overdue acknowledgements and a
 * missed review. Workflow contract: the expansion kit's capabilities/policy-register/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text} from '../../kernel/node/kernel.ts';

export const policyWorkflow:WorkflowContract={"id":"policy-register","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","reviewed"],"configFields":["acknowledgementScope"],"actions":[{"action":"review","from":["draft"],"to":"reviewed","inputFields":[],"requiredEvidenceKinds":["document"],"independentActor":true,"startsEvidenceCycle":false},{"action":"publish","from":["reviewed"],"to":"published","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"acknowledge","from":["published"],"to":"published","inputFields":["subjectRef"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false},{"action":"retire","from":["published","acknowledged"],"to":"retired","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const policyRecords:RecordSchema={kind:'workflow-records',record:'PolicyRevision',
 fields:[{key:'policyRevision',label:'Revision number',kind:'whole',min:1,max:10_000,column:true},{key:'effectiveDate',label:'Effective from',kind:'date',column:true},{key:'ownerId',label:'Policy owner (staff name)',kind:'text',max:120,column:true},
  {key:'acknowledgeBy',label:'Acknowledge by',kind:'date',column:true},{key:'nextReview',label:'Next review',kind:'date',column:true},{key:'summary',label:'What changed in this revision',kind:'textarea',required:false}],
 config:[{key:'acknowledgementScope',label:'Staff who must acknowledge (comma separated)',kind:'list',max:200}]};

export class PolicyRegisterStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,policyWorkflow,policyRecords);}
 protected checkRecord(d:Record<string,unknown>){
  if(String(d.acknowledgeBy)<String(d.effectiveDate))bad('invalid_record','Acknowledgements cannot be due before the policy takes effect.');
  if(String(d.nextReview)<=String(d.effectiveDate))bad('invalid_record','The next review must be after the effective date.');
 }
 protected validateInput(action:string,i:Record<string,unknown>){return action==='acknowledge'?{subjectRef:text(i.subjectRef,120,'invalid_input','The person acknowledging')}:i;}
 protected onAction(c:ActionContext):string|void{
  const r=this.record(c.recordId);
  if(c.action==='publish'&&c.now.slice(0,10)<String(r.data.effectiveDate))bad('invalid_state','The policy is not effective yet.');
  if(c.action==='acknowledge'){
   const who=String(c.input.subjectRef),scope=c.config.acknowledgementScope as string[],acks=(c.facts.acknowledgements??{}) as Record<string,unknown>;
   if(c.actor!==who)bad('forbidden','Each person acknowledges the policy for themselves.');
   if(!scope.includes(who))bad('invalid_input','This person is not in the policy’s scope.');
   if(Object.hasOwn(acks,who))bad('conflict','This person has already acknowledged this revision.');
   acks[who]={revision:r.data.policyRevision,at:c.now};c.facts.acknowledgements=acks;
   return scope.every(s=>Object.hasOwn(acks,s))?'acknowledged':'published';
  }
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const r=this.record(view.recordId),today=now.slice(0,10),scope=view.config.acknowledgementScope as string[],acks=(view.facts.acknowledgements??{}) as Record<string,unknown>,live=['published','acknowledged'].includes(view.state);
  const missing=scope.filter(s=>!Object.hasOwn(acks,s));
  return [view.state==='published'?{rule:'acknowledgement_overdue',result:today>String(r.data.acknowledgeBy)?'fail':'pass',reason:'acknowledgement_deadline',detail:{acknowledgeBy:r.data.acknowledgeBy,missing}}:{rule:'acknowledgement_overdue',result:view.state==='acknowledged'?'pass':'unknown',reason:view.state==='acknowledged'?'all_acknowledged':'not_published'},
   {rule:'review_due',result:live&&today>String(r.data.nextReview)?'fail':'pass',reason:'explicit_review_deadline',detail:{nextReview:r.data.nextReview}}];
 }
}
