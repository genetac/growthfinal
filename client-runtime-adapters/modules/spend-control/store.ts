/** Spend control: a budget with commitments (reservations approved before money is spent), expenses recorded against
 * them in full or in part, credit notes, an independent close and a reopen that keeps the closed period. When the expenses
 * module is enabled, an expense recorded here must be an approved or reimbursed claim there with the same amount and
 * currency: expenses stay the authority for claims, and this module never creates or changes one.
 * Workflow contract: the expansion kit's capabilities/spend-control/workflow.contract.json (with its exception actions). */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,whole} from '../../kernel/node/kernel.ts';

export const spendWorkflow:WorkflowContract={"id":"spend-control","version":1,"mode":"manual-evidence-workflow","initialState":"open","evidenceReplacementStates":["open","reviewed"],"configFields":[],"actions":[{"action":"reserve","from":["open"],"to":"open","inputFields":["commitmentId","amountMinor"],"requiredEvidenceKinds":["approval"],"independentActor":false,"startsEvidenceCycle":false},{"action":"release","from":["open"],"to":"open","inputFields":["commitmentId"],"requiredEvidenceKinds":["checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"record-expense","from":["open"],"to":"open","inputFields":["commitmentId","expenseId","amountMinor"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false},{"action":"submit-close","from":["open"],"to":"reviewed","inputFields":[],"requiredEvidenceKinds":["checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"approve-close","from":["reviewed"],"to":"closed","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"invoice-part","from":["open"],"to":"open","inputFields":["commitmentId","expenseId","amountMinor"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false},{"action":"increase-reservation","from":["open"],"to":"open","inputFields":["commitmentId","amountMinor"],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"record-credit","from":["open"],"to":"open","inputFields":["creditId","expenseId","amountMinor"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false},{"action":"reopen","from":["closed"],"to":"open","inputFields":["reason"],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":true}],"externalEffectsEnabled":false,"providerVerified":false};
export const spendRecords:RecordSchema={kind:'workflow-records',record:'Budget',
 fields:[{key:'currency',label:'Currency',kind:'currency',column:true},{key:'budgetMinor',label:'Budget',kind:'whole',min:0,max:1_000_000_000_000,money:'currency',column:true},
  {key:'actualMinor',label:'Already spent at the start',kind:'whole',min:0,max:1_000_000_000_000,money:'currency'},{key:'commitmentsMinor',label:'Already committed at the start',kind:'whole',min:0,max:1_000_000_000_000,money:'currency'},
  {key:'ownerId',label:'Budget owner (staff name)',kind:'text',max:120,column:true},{key:'periodEnd',label:'Period ends',kind:'date',column:true}],
 config:[]};
type Commitment={amountMinor:number;remainingMinor?:number;state:'active'|'released'|'invoiced'};
type Facts={commitments:Record<string,Commitment>;expenses:Record<string,{amountMinor:number;commitmentId:string}>;creditNotes?:Record<string,{expenseId:string;amountMinor:number}>;position?:Position;closedPeriods?:unknown[]};
type Position={currency:string;availableMinor:number;actualMinor:number;commitmentsMinor:number};
const amount=(v:unknown,label='The amount')=>whole(v,1,1_000_000_000_000,'invalid_amount',label);
const ref=(v:unknown,label:string)=>text(v,120,'invalid_input',label);
/** C06: available = budget − (expenses − credits) − active commitments. */
export function spendPosition(d:Record<string,unknown>,f:Facts):Position{
 const commitments=Object.values(f.commitments).filter(x=>x.state==='active').reduce((n,x)=>n+(x.remainingMinor??x.amountMinor),Number(d.commitmentsMinor));
 const expenses=Object.values(f.expenses).reduce((n,x)=>n+x.amountMinor,Number(d.actualMinor));
 const credits=Object.values(f.creditNotes??{}).reduce((n,x)=>n+x.amountMinor,0);
 if(credits>expenses)bad('invalid_state','Credits exceed the recorded expenses.');
 return {currency:String(d.currency),availableMinor:Number(d.budgetMinor)-(expenses-credits)-commitments,actualMinor:expenses-credits,commitmentsMinor:commitments};
}

export class SpendControlStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,spendWorkflow,spendRecords);}
 protected initialFacts(){return {commitments:{},expenses:{}};}
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action==='reserve'||action==='increase-reservation')return {commitmentId:ref(i.commitmentId,'The commitment'),amountMinor:amount(i.amountMinor)};
  if(action==='release')return {commitmentId:ref(i.commitmentId,'The commitment')};
  if(action==='record-expense'||action==='invoice-part')return {commitmentId:ref(i.commitmentId,'The commitment'),expenseId:ref(i.expenseId,'The expense'),amountMinor:amount(i.amountMinor)};
  if(action==='record-credit')return {creditId:ref(i.creditId,'The credit note'),expenseId:ref(i.expenseId,'The expense'),amountMinor:amount(i.amountMinor)};
  if(action==='reopen')return {reason:text(i.reason,500,'invalid_input','A reason')};
  return i;
 }
 /** With the expenses module enabled, the expense must be an approved or reimbursed claim with the same amount and currency. */
 private checkClaim(expenseId:string,amountMinor:number,currency:string){
  if(!this.integration('expenses','growth_expense_claims_v1'))return 'manual';
  const c=this.get("SELECT state,amount_minor,currency FROM growth_expense_claims_v1 WHERE tenant_id=? AND claim_id=?",this.tenant,expenseId);
  if(!c||!['approved','reimbursed'].includes(String(c.state))||Number(c.amount_minor)!==amountMinor||c.currency!==currency)bad('invalid_input','The expense must be an approved claim in the expenses module with the same amount and currency.');
  return 'expenses';
 }
 protected onAction(c:ActionContext){
  const r=this.record(c.recordId),f=c.facts as Facts,i=c.input,pos=()=>spendPosition(r.data,f);
  const active=()=>{const p=f.commitments[String(i.commitmentId)];if(p?.state!=='active')bad('invalid_state','This commitment is not active.');return p!;};
  if(c.action==='reserve'){
   if(Object.hasOwn(f.commitments,String(i.commitmentId)))bad('conflict','This commitment is already recorded.');
   if(Object.keys(f.commitments).length>=1000)bad('invalid_state','The budget holds at most 1000 commitments.');
   if(pos().availableMinor<Number(i.amountMinor))bad('invalid_state','The budget does not have enough left for this commitment.');
   f.commitments[String(i.commitmentId)]={amountMinor:Number(i.amountMinor),state:'active'};
  }
  if(c.action==='release')active().state='released';
  if(c.action==='increase-reservation'){const p=active();if(Number(i.amountMinor)>pos().availableMinor)bad('invalid_state','The budget does not have enough left for this increase.');p.remainingMinor=(p.remainingMinor??p.amountMinor)+Number(i.amountMinor);p.amountMinor+=Number(i.amountMinor);}
  if(c.action==='record-expense'||c.action==='invoice-part'){
   const p=active(),remaining=p.remainingMinor??p.amountMinor,a=Number(i.amountMinor);
   if(Object.hasOwn(f.expenses,String(i.expenseId)))bad('conflict','This expense is already recorded.');
   if(Object.keys(f.expenses).length>=1000)bad('invalid_state','The budget holds at most 1000 expenses.');
   if(a>remaining)bad('invalid_input','The expense is more than what remains of the commitment.');
   if(c.action==='record-expense'&&a>pos().availableMinor+remaining)bad('invalid_state','The budget does not have enough left for this expense.');
   const source=this.checkClaim(String(i.expenseId),a,String(r.data.currency));
   if(c.action==='record-expense')p.state='invoiced';else{p.remainingMinor=remaining-a;if(remaining===a)p.state='invoiced';}
   f.expenses[String(i.expenseId)]={amountMinor:a,commitmentId:String(i.commitmentId),...(source==='expenses'?{source}:{})} as Facts['expenses'][string];
  }
  if(c.action==='record-credit'){
   const e=f.expenses[String(i.expenseId)];if(!e)bad('invalid_input','This expense is not recorded on the budget.');
   const credits=f.creditNotes??={};
   if(Object.hasOwn(credits,String(i.creditId)))bad('conflict','This credit note is already recorded.');
   if(Object.keys(credits).length>=1000)bad('invalid_state','The budget holds at most 1000 credit notes.');
   const before=Object.values(credits).filter(x=>x.expenseId===i.expenseId).reduce((n,x)=>n+x.amountMinor,0);
   if(before+Number(i.amountMinor)>e.amountMinor)bad('invalid_input','Credits cannot exceed the expense.');
   credits[String(i.creditId)]={expenseId:String(i.expenseId),amountMinor:Number(i.amountMinor)};
  }
  if(c.action==='submit-close'){
   if(Object.values(f.commitments).some(x=>x.state==='active'))bad('invalid_state','Release or invoice every active commitment first.');
   if(Number(r.data.commitmentsMinor)!==0)bad('invalid_state','Opening commitments must be settled in a new budget.');
   f.position=pos();
  }
  if(c.action==='approve-close'&&f.position!.availableMinor<0)bad('invalid_state','An overspent budget needs a reviewed new budget before closing.');
  if(c.action==='reopen'){(f.closedPeriods??=[]).push({at:c.now,position:f.position,reason:i.reason});delete f.position;}
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const r=this.record(view.recordId),p=spendPosition(r.data,view.facts as Facts);
  return [{rule:'over_budget',result:p.availableMinor<0?'fail':'pass',reason:'budget_position',detail:{...p}},
   {rule:'period_end',result:view.state==='open'&&now.slice(0,10)>String(r.data.periodEnd)?'fail':'pass',reason:'close_after_period',detail:{periodEnd:r.data.periodEnd}}];
 }
}
