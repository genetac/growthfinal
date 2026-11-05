/** Tax workspace: one record per tax obligation and period, prepared with documents and a checklist, reviewed only by the
 * assigned qualified reviewer (never the preparer), filing recorded with its reference and receipt, then reconciled by
 * someone else. The rules themselves are referenced by version, never guessed; missing inputs are never treated as zero.
 * Workflow contract: the expansion kit's capabilities/tax-workspace/workflow.contract.json. Nothing is filed from here. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,iso,stamp} from '../../kernel/node/kernel.ts';

export const taxWorkflow:WorkflowContract={"id":"tax-workspace","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","prepared"],"configFields":["ruleVersionRef","qualifiedReviewerRef"],"actions":[{"action":"prepare","from":["draft"],"to":"prepared","inputFields":[],"requiredEvidenceKinds":["document","checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"review","from":["prepared"],"to":"reviewed","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"record-filing","from":["reviewed"],"to":"filed","inputFields":["filingReference","filedAt"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false},{"action":"reconcile","from":["filed"],"to":"closed","inputFields":[],"requiredEvidenceKinds":["checklist"],"independentActor":true,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const taxRecords:RecordSchema={kind:'workflow-records',record:'TaxObligation',
 fields:[{key:'jurisdiction',label:'Jurisdiction and tax',kind:'text',max:80,column:true,hint:'LT VAT'},{key:'periodStart',label:'Period start',kind:'date',column:true},{key:'periodEnd',label:'Period end',kind:'date',column:true},
  {key:'dueDate',label:'Filing due',kind:'date',column:true},{key:'reviewerId',label:'Qualified reviewer (staff name)',kind:'text',max:120,column:true},{key:'notes',label:'Inputs still missing',kind:'textarea',required:false}],
 config:[{key:'ruleVersionRef',label:'Tax rule version reference',kind:'text',max:120,hint:'VAT Act as of 2026-01-01'},{key:'qualifiedReviewerRef',label:'Qualified reviewer (repeat the name)',kind:'text',max:120}]};

export class TaxWorkspaceStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,taxWorkflow,taxRecords);}
 protected checkRecord(d:Record<string,unknown>,c:Record<string,unknown>){
  if(String(d.periodEnd)<String(d.periodStart))bad('invalid_record','The period ends before it starts.');
  if(String(d.dueDate)<String(d.periodEnd))bad('invalid_record','The filing is due before the period ends.');
  if(c.qualifiedReviewerRef!==d.reviewerId)bad('invalid_config','The qualified reviewer must be the reviewer named on the obligation.');
 }
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action!=='record-filing')return i;
  return {filingReference:text(i.filingReference,120,'invalid_input','The filing reference'),filedAt:iso(i.filedAt)};
 }
 protected onAction(c:ActionContext){
  const r=this.record(c.recordId);
  if(c.action==='review'&&c.actor!==r.data.reviewerId)bad('forbidden','Only the assigned qualified reviewer can review this obligation.');
  if(c.action==='record-filing'){if(stamp(c.input.filedAt)>stamp(c.now))bad('invalid_input','The filing time cannot be in the future.');c.facts.filing={...c.input};}
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const r=this.record(view.recordId),open=['draft','prepared','reviewed'].includes(view.state);
  return [{rule:'filing_due',result:open&&now.slice(0,10)>String(r.data.dueDate)?'fail':'pass',reason:'filing_deadline',detail:{dueDate:r.data.dueDate,state:view.state}}];
 }
}
