/** Compliance workspace: an obligation (a licence, an inspection, a certificate) with the kinds of evidence it requires,
 * submitted, reviewed and accepted by people other than the author, active until its evidence expires, and revocable with
 * a reason. Care checks flag expired evidence and a missed review date. It records evidence; it is not legal advice.
 * Workflow contract: the expansion kit's capabilities/compliance-workspace/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,stamp} from '../../kernel/node/kernel.ts';

export const obligationKinds=['document','measurement','checklist','execution','recovery-test'];
export const complianceWorkflow:WorkflowContract={"id":"compliance-workspace","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","submitted","reviewed"],"configFields":["requiredEvidenceKinds","expiresAt","ruleVersionRef"],"actions":[{"action":"submit-evidence","from":["draft"],"to":"submitted","inputFields":[],"requiredEvidenceKinds":[],"independentActor":false,"startsEvidenceCycle":false},{"action":"review","from":["submitted"],"to":"reviewed","inputFields":[],"requiredEvidenceKinds":["checklist"],"independentActor":true,"startsEvidenceCycle":false},{"action":"accept","from":["reviewed"],"to":"active","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"expire","from":["active"],"to":"expired","inputFields":[],"requiredEvidenceKinds":[],"independentActor":false,"startsEvidenceCycle":false},{"action":"revoke","from":["active"],"to":"revoked","inputFields":["reason"],"requiredEvidenceKinds":["checklist"],"independentActor":true,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const complianceRecords:RecordSchema={kind:'workflow-records',record:'ComplianceObligation',
 fields:[{key:'jurisdiction',label:'Rule or authority',kind:'text',max:120,column:true,hint:'Food safety inspection'},{key:'ownerId',label:'Owner (staff name)',kind:'text',max:120,column:true},{key:'reviewDate',label:'Review by',kind:'date',column:true},{key:'description',label:'What the obligation requires',kind:'textarea',required:false}],
 config:[{key:'requiredEvidenceKinds',label:'Evidence kinds required (comma separated)',kind:'list',max:5,hint:'document, checklist'},{key:'expiresAt',label:'Evidence expires at',kind:'instant'},{key:'ruleVersionRef',label:'Rule version reference',kind:'text',max:120}]};

export class ComplianceWorkspaceStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,complianceWorkflow,complianceRecords);}
 protected checkRecord(_d:Record<string,unknown>,c:Record<string,unknown>,now:string){
  if((c.requiredEvidenceKinds as string[]).some(k=>!obligationKinds.includes(k)))bad('invalid_config','Use these evidence kinds: '+obligationKinds.join(', ')+'.');
  if(stamp(c.expiresAt)<=stamp(now))bad('invalid_config','The expiry must be in the future.');
 }
 protected validateInput(action:string,i:Record<string,unknown>){return action==='revoke'?{reason:text(i.reason,500,'invalid_input','A reason')}:i;}
 protected onAction(c:ActionContext){
  const need=c.config.requiredEvidenceKinds as string[];
  if(c.action==='submit-evidence'&&!need.every(k=>c.evidence.some(e=>e.kind===k)))bad('invalid_evidence','This obligation needs verified evidence of kind: '+need.join(', ')+'.');
  if(c.action==='accept'&&stamp(c.config.expiresAt)<=stamp(c.now))bad('invalid_state','The evidence has already expired.');
  if(c.action==='expire'&&stamp(c.now)<stamp(c.config.expiresAt))bad('invalid_state','The evidence has not expired yet.');
  if(c.action==='revoke')c.facts.revocation={reason:c.input.reason,by:c.actor,at:c.now};
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const r=this.record(view.recordId),closed=['expired','revoked'].includes(view.state);
  return [{rule:'evidence_expiry',result:view.state==='active'?(stamp(now)>stamp(view.config.expiresAt)?'fail':'pass'):closed?'pass':'unknown',reason:view.state==='active'?'evidence_validity':closed?'obligation_closed':'not_active',detail:{expiresAt:view.config.expiresAt}},
   {rule:'review_due',result:!closed&&now.slice(0,10)>String(r.data.reviewDate)?'fail':'pass',reason:'explicit_review_deadline',detail:{reviewDate:r.data.reviewDate}}];
 }
}
