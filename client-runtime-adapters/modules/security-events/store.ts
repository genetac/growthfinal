/** Security events: a reported finding on a system is triaged with a measurement, containment is proposed, approved by
 * someone else and recorded, recovery is requested and then verified by another person with a recovery test done after
 * the request. A triaged finding that is not an incident can be dismissed only with an independent review. Care checks flag
 * findings not triaged in time for their severity. Nothing here scans systems or changes them.
 * Workflow contract: the expansion kit's capabilities/security-events/workflow.contract.json (with its dismiss action). */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,oneOf,stamp} from '../../kernel/node/kernel.ts';

const levels=['critical','high','medium','low'];
export const securityWorkflow:WorkflowContract={"id":"security-events","version":1,"mode":"manual-evidence-workflow","initialState":"new","evidenceReplacementStates":["new","triaged","containment_proposed"],"configFields":["assetCriticality"],"actions":[{"action":"triage","from":["new"],"to":"triaged","inputFields":["confirmedSeverity","confirmedIncident"],"requiredEvidenceKinds":["measurement"],"independentActor":false,"startsEvidenceCycle":false},{"action":"propose-containment","from":["triaged"],"to":"containment_proposed","inputFields":[],"requiredEvidenceKinds":["checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"approve-containment","from":["containment_proposed"],"to":"authorized","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"record-containment","from":["authorized"],"to":"contained","inputFields":[],"requiredEvidenceKinds":["execution"],"independentActor":false,"startsEvidenceCycle":false},{"action":"request-recovery","from":["contained"],"to":"recovery_pending","inputFields":[],"requiredEvidenceKinds":["execution"],"independentActor":false,"startsEvidenceCycle":false},{"action":"verify-recovery","from":["recovery_pending"],"to":"closed","inputFields":[],"requiredEvidenceKinds":["recovery-test"],"independentActor":true,"startsEvidenceCycle":false},{"action":"dismiss","from":["triaged"],"to":"dismissed","inputFields":["reason"],"requiredEvidenceKinds":["checklist","approval"],"independentActor":true,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const securityRecords:RecordSchema={kind:'workflow-records',record:'SecurityFinding',
 fields:[{key:'assetId',label:'Affected system',kind:'text',max:120,column:true,hint:'Client admin'},{key:'sourceId',label:'Reported by or source',kind:'text',max:120,column:true},{key:'severity',label:'Reported severity',kind:'choice',options:levels,column:true},
  {key:'ownerId',label:'Owner (staff name)',kind:'text',max:120,column:true},{key:'description',label:'What was observed (no passwords or keys)',kind:'textarea',required:false}],
 config:[{key:'assetCriticality',label:'How critical the system is',kind:'choice',options:levels}]};
/** Hours allowed before a new finding must be triaged, by reported severity. */
export const triageHours:Record<string,number>={critical:1,high:4,medium:24,low:72};

export class SecurityEventsStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,securityWorkflow,securityRecords);}
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action==='triage'){if(typeof i.confirmedIncident!=='boolean')bad('invalid_input','Say whether this is a confirmed incident.');return {confirmedSeverity:oneOf(i.confirmedSeverity,levels,'invalid_input','The confirmed severity'),confirmedIncident:i.confirmedIncident};}
  if(action==='dismiss')return {reason:text(i.reason,500,'invalid_input','A reason')};
  return i;
 }
 protected onAction(c:ActionContext){
  if(c.action==='triage')c.facts.triage={...c.input};
  if(c.action==='verify-recovery'){const since=stamp(c.transitionedAt);if(!c.evidence.some(e=>e.kind==='recovery-test'&&stamp(e.observedAt)>=since&&stamp(e.submittedAt)>=since))bad('invalid_evidence','The recovery test must be done and recorded after recovery was requested.');}
  if(c.action==='dismiss'){
   if((c.facts.triage as {confirmedIncident?:boolean}|undefined)?.confirmedIncident!==false)bad('invalid_state','A confirmed incident cannot be dismissed as a false positive.');
   c.facts.disposition={reason:c.input.reason,reviewedBy:c.actor,at:c.now,classification:'manual-false-positive-review'};
  }
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  if(view.state!=='new')return [{rule:'triage_due',result:'pass',reason:'triaged'}];
  const r=this.record(view.recordId),hours=triageHours[String(r.data.severity)];
  return [{rule:'triage_due',result:stamp(now)-stamp(r.createdAt)>hours*3_600_000?'fail':'pass',reason:'triage_deadline',detail:{severity:r.data.severity,hours}}];
 }
}
