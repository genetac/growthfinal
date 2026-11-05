/** Contract lifecycle: a contract is prepared, every required signatory's signature is recorded with a receipt, the
 * executed contract is reviewed by someone else inside its effective dates, and it is either renewed by a new contract
 * record (never by editing this one) or expires. Care checks open a finding when the renewal notice window starts.
 * Signatures recorded here are evidence of signing elsewhere (for example the esign module); nothing is signed here.
 * Workflow contract: the expansion kit's capabilities/contract-lifecycle/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,refId,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,iso,stamp} from '../../kernel/node/kernel.ts';

export const contractWorkflow:WorkflowContract={"id":"contract-lifecycle","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","prepared"],"configFields":["requiredSignatories"],"actions":[{"action":"prepare","from":["draft"],"to":"prepared","inputFields":[],"requiredEvidenceKinds":["document"],"independentActor":false,"startsEvidenceCycle":false},{"action":"record-signature","from":["prepared","signing"],"to":"signing","inputFields":["partyRef","signedAt"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false},{"action":"review-execution","from":["executed"],"to":"active","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"record-renewal","from":["active"],"to":"renewal_recorded","inputFields":["newContractId"],"requiredEvidenceKinds":["document"],"independentActor":true,"startsEvidenceCycle":false},{"action":"expire","from":["active"],"to":"expired","inputFields":[],"requiredEvidenceKinds":[],"independentActor":false,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const contractRecords:RecordSchema={kind:'workflow-records',record:'Contract',
 fields:[{key:'partyRef',label:'Counterparty',kind:'text',max:200,column:true},{key:'effectiveDate',label:'Effective from',kind:'date',column:true},{key:'expiryDate',label:'Expires on',kind:'date',column:true},
  {key:'noticeDays',label:'Renewal notice (days before expiry)',kind:'whole',min:0,max:365,column:true},{key:'ownerId',label:'Owner (staff name)',kind:'text',max:120,column:true},{key:'reference',label:'Document reference',kind:'text',max:200,required:false}],
 config:[{key:'requiredSignatories',label:'Required signatories (comma separated)',kind:'list',max:20}]};
const day=(date:string,days:number)=>new Date(Date.parse(date+'T00:00:00Z')+days*86_400_000).toISOString().slice(0,10);

export class ContractLifecycleStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,contractWorkflow,contractRecords);}
 protected checkRecord(d:Record<string,unknown>){if(String(d.expiryDate)<=String(d.effectiveDate))bad('invalid_record','The contract must expire after it takes effect.');}
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action==='record-signature')return {partyRef:text(i.partyRef,120,'invalid_input','The signatory'),signedAt:iso(i.signedAt)};
  if(action==='record-renewal')return {newContractId:refId(i.newContractId,'The new contract')};
  return i;
 }
 protected onAction(c:ActionContext):string|void{
  const r=this.record(c.recordId),today=c.now.slice(0,10);
  if(c.action==='record-signature'){
   const who=String(c.input.partyRef),need=c.config.requiredSignatories as string[],signed=(c.facts.signatures??{}) as Record<string,unknown>;
   if(!need.includes(who))bad('invalid_input','This party is not a required signatory.');
   if(Object.hasOwn(signed,who))bad('conflict','This signature is already recorded.');
   if(stamp(c.input.signedAt)>stamp(c.now))bad('invalid_input','The signing time cannot be in the future.');
   signed[who]={signedAt:c.input.signedAt,evidenceIds:c.evidence.map(e=>e.id)};c.facts.signatures=signed;
   return need.every(s=>Object.hasOwn(signed,s))?'executed':'signing';
  }
  if(c.action==='review-execution'&&(today<String(r.data.effectiveDate)||today>String(r.data.expiryDate)))bad('invalid_state','The contract is outside its effective dates.');
  if(c.action==='record-renewal'){
   if(c.input.newContractId===c.recordId||!this.recordLive(String(c.input.newContractId)))bad('invalid_input','Record the renewal as a new contract first and give its ID.');
   c.facts.renewalRef=c.input.newContractId;
  }
  if(c.action==='expire'&&today<=String(r.data.expiryDate))bad('invalid_state','The contract has not expired yet.');
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  if(view.state!=='active')return [{rule:'renewal_due',result:'pass',reason:'not_active'}];
  const r=this.record(view.recordId),from=day(String(r.data.expiryDate),-Number(r.data.noticeDays));
  return [{rule:'renewal_due',result:now.slice(0,10)>=from?'fail':'pass',reason:'renewal_notice_window',detail:{noticeFrom:from,expiryDate:r.data.expiryDate}}];
 }
}
