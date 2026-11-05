/** Order operations: the fulfilment workflow of an online-store order (or a manually described order when the store module
 * is not used). The store stays the authority for the order itself: its lines come from the store's order snapshot and the
 * workflow never changes the order. Lines are fulfilled in parts with receipts, never beyond what was ordered; completion
 * and cancellation need someone else; returns are requested, approved or denied by someone else, and received in parts.
 * Workflow contract: the expansion kit's capabilities/order-operations/workflow.contract.json (with its return actions). */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,whole,iso,stamp} from '../../kernel/node/kernel.ts';

export const orderWorkflow:WorkflowContract={"id":"order-operations","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","accepted"],"configFields":["lines"],"actions":[{"action":"accept","from":["draft"],"to":"accepted","inputFields":[],"requiredEvidenceKinds":["checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"fulfill","from":["accepted","partial"],"to":"partial","inputFields":["fulfillmentId","lineId","units"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false},{"action":"complete","from":["fulfilled"],"to":"complete","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"cancel","from":["draft","accepted"],"to":"cancelled","inputFields":["reason"],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"request-return","from":["partial","fulfilled","complete"],"to":"return_pending","inputFields":["returnId","fulfillmentId","units","reason"],"requiredEvidenceKinds":["checklist"],"independentActor":false,"startsEvidenceCycle":true},{"action":"approve-return","from":["return_pending"],"to":"return_authorized","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"deny-return","from":["return_pending"],"to":"complete","inputFields":["reason"],"requiredEvidenceKinds":["checklist"],"independentActor":true,"startsEvidenceCycle":false},{"action":"record-return","from":["return_authorized"],"to":"return_authorized","inputFields":["receiptId","units","returnedAt"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const orderRecords:RecordSchema={kind:'workflow-records',record:'OrderWork',
 fields:[{key:'sourceSystem',label:'Order comes from',kind:'choice',options:['online-store','manual'],column:true},{key:'sourceOrderId',label:'Order number',kind:'text',max:120,column:true}],
 config:[{key:'lines',label:'Lines (manual orders only; JSON: [{"lineId":"mugs","orderedUnits":2}])',kind:'rows',max:100,required:false,columns:[{key:'lineId',label:'Line',kind:'text',max:120},{key:'orderedUnits',label:'Ordered units',kind:'whole',min:1,max:1_000_000}]}]};
type Line={lineId:string;orderedUnits:number};
type Ret={returnId:string;fulfillmentId:string;units:number;reason:string;originalState:string;originalEvidenceIds:string[];state:string;receivedUnits:number;denialReason?:string};
type Facts={fulfilled:Record<string,number>;fulfillments:Record<string,{lineId:string;units:number}>;returnRequests?:Record<string,Ret>;returnReceipts?:Record<string,{returnId:string;fulfillmentId:string;lineId:string;units:number;returnedAt:string}>;pendingReturnId?:string;cancellationReason?:string};
const units=(v:unknown,label='The units')=>whole(v,1,1_000_000,'invalid_input',label);
const ref=(v:unknown,label:string)=>text(v,120,'invalid_input',label);

export class OrderOperationsStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,orderWorkflow,orderRecords);}
 private storeOrder(number:string){
  if(!this.integration('online-store','growth_store_orders_v1'))bad('invalid_record','The online store module is not enabled; choose a manual order.');
  return this.get('SELECT order_id,state FROM growth_store_orders_v1 WHERE tenant_id=? AND number=?',this.tenant,number);
 }
 /** Store orders take their lines from the store's snapshot; a manual order lists them. */
 protected completeConfig(d:Record<string,unknown>,c:Record<string,unknown>){
  if(d.sourceSystem==='manual'){if(!c.lines)bad('invalid_config','List the lines of a manual order.');return c;}
  const o=this.storeOrder(String(d.sourceOrderId));if(!o)bad('invalid_record','There is no store order with this number.');
  if(!['placed','confirmed'].includes(String(o!.state)))bad('invalid_record','Only a placed or confirmed store order can start fulfilment.');
  const lines=this.all('SELECT line_no,sku,quantity FROM growth_store_order_lines_v1 WHERE tenant_id=? AND order_id=? ORDER BY line_no',this.tenant,o!.order_id).map(l=>({lineId:l.sku?String(l.sku):'line-'+Number(l.line_no),orderedUnits:Number(l.quantity)}));
  if(c.lines!==undefined&&JSON.stringify(c.lines)!==JSON.stringify(lines))bad('invalid_config','The lines must be the store order’s lines; leave them empty.');
  if(new Set(lines.map(l=>l.lineId)).size!==lines.length)bad('invalid_record','The store order lists the same item twice.');
  return {...c,lines};
 }
 protected initialFacts(_d:Record<string,unknown>,c:Record<string,unknown>){return {fulfilled:Object.fromEntries((c.lines as Line[]).map(l=>[l.lineId,0])),fulfillments:{}};}
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action==='fulfill')return {fulfillmentId:ref(i.fulfillmentId,'The fulfilment'),lineId:ref(i.lineId,'The line'),units:units(i.units)};
  if(action==='cancel'||action==='deny-return')return {reason:text(i.reason,500,'invalid_input','A reason')};
  if(action==='request-return')return {returnId:ref(i.returnId,'The return'),fulfillmentId:ref(i.fulfillmentId,'The fulfilment'),units:units(i.units),reason:text(i.reason,500,'invalid_input','A reason')};
  if(action==='record-return')return {receiptId:ref(i.receiptId,'The return receipt'),units:units(i.units),returnedAt:iso(i.returnedAt)};
  return i;
 }
 protected onAction(c:ActionContext):string|void{
  const r=this.record(c.recordId),f=c.facts as Facts,i=c.input,lines=c.config.lines as Line[];
  if((c.action==='accept'||c.action==='fulfill')&&r.data.sourceSystem==='online-store'){const o=this.storeOrder(String(r.data.sourceOrderId));if(!o||o.state==='cancelled')bad('invalid_state','The store order was cancelled.');}
  if(c.action==='fulfill'){
   const line=lines.find(l=>l.lineId===i.lineId);if(!line)bad('invalid_input','This line is not on the order.');
   if(Object.hasOwn(f.fulfillments,String(i.fulfillmentId)))bad('conflict','This fulfilment is already recorded.');
   if(Object.keys(f.fulfillments).length>=1000)bad('invalid_state','The order holds at most 1000 fulfilments.');
   const total=f.fulfilled[line!.lineId]+Number(i.units);if(total>line!.orderedUnits)bad('invalid_input','That is more than was ordered.');
   f.fulfilled[line!.lineId]=total;f.fulfillments[String(i.fulfillmentId)]={lineId:line!.lineId,units:Number(i.units)};
   return lines.every(l=>f.fulfilled[l.lineId]===l.orderedUnits)?'fulfilled':'partial';
  }
  if(c.action==='cancel')f.cancellationReason=String(i.reason);
  if(c.action==='request-return'){
   const ff=f.fulfillments[String(i.fulfillmentId)];if(!ff)bad('invalid_input','This fulfilment is not recorded.');
   const requests=f.returnRequests??={};if(Object.hasOwn(requests,String(i.returnId)))bad('conflict','This return is already requested.');
   if(Object.keys(requests).length>=1000)bad('invalid_state','The order holds at most 1000 returns.');
   const returned=Object.values(f.returnReceipts??{}).filter(x=>x.fulfillmentId===i.fulfillmentId).reduce((n,x)=>n+x.units,0);
   if(Number(i.units)>ff!.units-returned)bad('invalid_input','That is more than was fulfilled.');
   requests[String(i.returnId)]={returnId:String(i.returnId),fulfillmentId:String(i.fulfillmentId),units:Number(i.units),reason:String(i.reason),originalState:c.state,originalEvidenceIds:[...c.appliedEvidence],state:'pending',receivedUnits:0};
   f.pendingReturnId=String(i.returnId);
  }
  if(c.action==='approve-return')f.returnRequests![f.pendingReturnId!].state='authorized';
  if(c.action==='deny-return'){const ret=f.returnRequests![f.pendingReturnId!];ret.state='denied';ret.denialReason=String(i.reason);c.restoreEvidenceIds=ret.originalEvidenceIds;delete f.pendingReturnId;return ret.originalState;}
  if(c.action==='record-return'){
   if(stamp(i.returnedAt)>stamp(c.now))bad('invalid_input','The return time cannot be in the future.');
   const ret=f.returnRequests![f.pendingReturnId!],receipts=f.returnReceipts??={};
   if(Object.hasOwn(receipts,String(i.receiptId)))bad('conflict','This return receipt is already recorded.');
   if(Object.keys(receipts).length>=1000)bad('invalid_state','The order holds at most 1000 return receipts.');
   if(ret.receivedUnits+Number(i.units)>ret.units)bad('invalid_input','That is more than the approved return.');
   const line=f.fulfillments[ret.fulfillmentId].lineId;if(f.fulfilled[line]<Number(i.units))bad('invalid_input','That would make the fulfilled units negative.');
   ret.receivedUnits+=Number(i.units);f.fulfilled[line]-=Number(i.units);
   receipts[String(i.receiptId)]={returnId:ret.returnId,fulfillmentId:ret.fulfillmentId,lineId:line,units:Number(i.units),returnedAt:String(i.returnedAt)};
   if(ret.receivedUnits===ret.units){ret.state='received';delete f.pendingReturnId;return Object.values(f.fulfilled).some(x=>x>0)?'partial':'accepted';}
  }
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>):CareResult[]{
  const r=this.record(view.recordId);
  if(r.data.sourceSystem!=='online-store'||['complete','cancelled'].includes(view.state))return [{rule:'source_order',result:'unknown',reason:r.data.sourceSystem==='online-store'?'workflow_finished':'manual_order'}];
  if(!this.integration('online-store','growth_store_orders_v1'))return [{rule:'source_order',result:'unknown',reason:'store_not_enabled'}];
  const o=this.get('SELECT state FROM growth_store_orders_v1 WHERE tenant_id=? AND number=?',this.tenant,String(r.data.sourceOrderId));
  return [{rule:'source_order',result:!o||o.state==='cancelled'?'fail':'pass',reason:'store_order_state',detail:{state:o?String(o.state):null}}];
 }
}
