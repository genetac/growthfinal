/** Supplier management: a supplier's offer for a quantity of one item in a comparable unit, reviewed while the quote is
 * valid, approved by someone else, purchased, received in parts (never beyond the approved quantity) and closed by someone
 * else. When the inventory module is enabled and the offer names a SKU, the SKU must exist there; inventory stays the
 * authority for stock (receipts are not posted to it from here). Care checks flag an expiring quote and a late delivery.
 * Workflow contract: the expansion kit's capabilities/supplier-management/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,whole,stamp} from '../../kernel/node/kernel.ts';

export const supplierWorkflow:WorkflowContract={"id":"supplier-management","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","reviewed"],"configFields":["requestedUnits","quoteExpiresAt","comparableUnit"],"actions":[{"action":"review-offer","from":["draft"],"to":"reviewed","inputFields":[],"requiredEvidenceKinds":["document","checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"approve-proposal","from":["reviewed"],"to":"approved","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"record-purchase","from":["approved"],"to":"ordered","inputFields":["purchaseReference"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false},{"action":"record-receipt","from":["ordered","partial"],"to":"partial","inputFields":["receiptId","receivedUnits"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false},{"action":"close","from":["received"],"to":"closed","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const supplierRecords:RecordSchema={kind:'workflow-records',record:'SupplierOffer',
 fields:[{key:'supplierRef',label:'Supplier',kind:'text',max:200,column:true},{key:'sku',label:'Inventory SKU (if stocked)',kind:'text',max:120,required:false,column:true},{key:'unit',label:'Unit',kind:'text',max:40,column:true,hint:'box of 12'},
  {key:'currency',label:'Currency',kind:'currency',column:true},{key:'unitPriceMinor',label:'Price per unit',kind:'whole',min:0,max:1_000_000_000,money:'currency',column:true},{key:'leadDays',label:'Lead time (days)',kind:'whole',min:0,max:365,column:true}],
 config:[{key:'requestedUnits',label:'Units requested',kind:'whole',min:1,max:1_000_000},{key:'quoteExpiresAt',label:'Quote valid until',kind:'instant'},{key:'comparableUnit',label:'Unit (repeat, for comparison)',kind:'text',max:40}]};
type Facts={receivedUnits:number;receipts:Record<string,number>;quotedTotalMinor?:number;purchaseReference?:string;purchasedAt?:string};

export class SupplierManagementStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,supplierWorkflow,supplierRecords);}
 protected checkRecord(d:Record<string,unknown>,c:Record<string,unknown>){
  if(c.comparableUnit!==d.unit)bad('invalid_config','Offers are compared in the same unit.');
  if(d.sku!==undefined&&this.integration('inventory','growth_inventory_available_v1')&&!this.get('SELECT 1 FROM growth_inventory_available_v1 WHERE tenant_id=? AND sku=?',this.tenant,d.sku))bad('invalid_record','This SKU is not an active inventory item.');
 }
 protected initialFacts(){return {receivedUnits:0,receipts:{}};}
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action==='record-purchase')return {purchaseReference:text(i.purchaseReference,120,'invalid_input','The purchase reference')};
  if(action==='record-receipt')return {receiptId:text(i.receiptId,120,'invalid_input','The receipt reference'),receivedUnits:whole(i.receivedUnits,1,1_000_000,'invalid_input','The received units')};
  return i;
 }
 protected onAction(c:ActionContext):string|void{
  const r=this.record(c.recordId),f=c.facts as Facts,need=Number(c.config.requestedUnits);
  if(['review-offer','approve-proposal','record-purchase'].includes(c.action)&&stamp(c.config.quoteExpiresAt)<=stamp(c.now))bad('invalid_state','The quote has expired; ask the supplier for a new offer.');
  if(c.action==='review-offer'){const total=Number(r.data.unitPriceMinor)*need;if(!Number.isSafeInteger(total))bad('invalid_amount','The total is too large.');f.quotedTotalMinor=total;}
  if(c.action==='record-purchase'){f.purchaseReference=String(c.input.purchaseReference);f.purchasedAt=c.now;}
  if(c.action==='record-receipt'){
   const id=String(c.input.receiptId);if(Object.hasOwn(f.receipts,id))bad('conflict','This receipt is already recorded.');
   if(Object.keys(f.receipts).length>=1000)bad('invalid_state','The offer holds at most 1000 receipts.');
   if(f.receivedUnits+Number(c.input.receivedUnits)>need)bad('invalid_input','That is more than the approved quantity.');
   f.receivedUnits+=Number(c.input.receivedUnits);f.receipts[id]=Number(c.input.receivedUnits);
   return f.receivedUnits===need?'received':'partial';
  }
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const r=this.record(view.recordId),f=view.facts as Facts;
  if(['draft','reviewed','approved'].includes(view.state))return [{rule:'quote_expiry',result:stamp(now)>stamp(view.config.quoteExpiresAt)?'fail':'pass',reason:'quote_valid_until',detail:{quoteExpiresAt:view.config.quoteExpiresAt}}];
  if(['ordered','partial'].includes(view.state)){const due=stamp(f.purchasedAt)+Number(r.data.leadDays)*86_400_000;return [{rule:'late_delivery',result:stamp(now)>due?'fail':'pass',reason:'supplier_lead_time',detail:{dueAt:new Date(due).toISOString(),receivedUnits:f.receivedUnits}}];}
  return [{rule:'late_delivery',result:'pass',reason:'received'}];
 }
}
