/** Logistics: a shipment booked with a carrier, dispatched, possibly held up by an exception and resumed, delivered with
 * the delivered units (on time and in full is measured against the promise), and closed by someone else. When the online
 * store module is enabled and the shipment names an order number, that order must exist there; the store stays the
 * authority for the order. Nothing is booked with a carrier from here.
 * Workflow contract: the expansion kit's capabilities/logistics/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,whole,iso,stamp} from '../../kernel/node/kernel.ts';

export const logisticsWorkflow:WorkflowContract={"id":"logistics","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft"],"configFields":["promisedAt","expectedUnits"],"actions":[{"action":"book","from":["draft"],"to":"booked","inputFields":["carrierReference"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false},{"action":"dispatch","from":["booked"],"to":"in_transit","inputFields":["dispatchedAt"],"requiredEvidenceKinds":["execution"],"independentActor":false,"startsEvidenceCycle":false},{"action":"exception","from":["in_transit"],"to":"exception","inputFields":["reason"],"requiredEvidenceKinds":["execution"],"independentActor":false,"startsEvidenceCycle":false},{"action":"resume","from":["exception"],"to":"in_transit","inputFields":[],"requiredEvidenceKinds":["execution"],"independentActor":false,"startsEvidenceCycle":false},{"action":"deliver","from":["in_transit"],"to":"delivered","inputFields":["deliveredAt","deliveredUnits"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false},{"action":"close","from":["delivered"],"to":"closed","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const logisticsRecords:RecordSchema={kind:'workflow-records',record:'Shipment',
 fields:[{key:'orderRef',label:'Store order number (if any)',kind:'text',max:120,required:false,column:true},{key:'ownerId',label:'Owner (staff name)',kind:'text',max:120,column:true},{key:'destination',label:'Destination',kind:'text',max:200,column:true,personal:true}],
 config:[{key:'promisedAt',label:'Promised delivery by',kind:'instant'},{key:'expectedUnits',label:'Units in the shipment',kind:'whole',min:1,max:1_000_000}]};

export class LogisticsStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,logisticsWorkflow,logisticsRecords);}
 protected checkRecord(d:Record<string,unknown>){
  if(d.orderRef!==undefined&&this.integration('online-store','growth_store_orders_v1')&&!this.get('SELECT 1 FROM growth_store_orders_v1 WHERE tenant_id=? AND number=?',this.tenant,d.orderRef))bad('invalid_record','There is no store order with this number.');
 }
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action==='book')return {carrierReference:text(i.carrierReference,120,'invalid_input','The carrier reference')};
  if(action==='dispatch')return {dispatchedAt:iso(i.dispatchedAt)};
  if(action==='exception')return {reason:text(i.reason,500,'invalid_input','A reason')};
  if(action==='deliver')return {deliveredAt:iso(i.deliveredAt),deliveredUnits:whole(i.deliveredUnits,0,1_000_000,'invalid_input','The delivered units')};
  return i;
 }
 protected onAction(c:ActionContext){
  const f=c.facts,i=c.input;
  if(c.action==='book')f.carrierReference=i.carrierReference;
  if(c.action==='dispatch'){if(stamp(i.dispatchedAt)>stamp(c.now))bad('invalid_input','The dispatch time cannot be in the future.');f.dispatchedAt=i.dispatchedAt;}
  if(c.action==='exception')f.exceptionReason=i.reason;
  if(c.action==='deliver'){
   const t=stamp(i.deliveredAt);if(t>stamp(c.now))bad('invalid_input','The delivery time cannot be in the future.');
   if(t<stamp(f.dispatchedAt))bad('invalid_input','The delivery cannot be before the dispatch.');
   if(Number(i.deliveredUnits)>Number(c.config.expectedUnits))bad('invalid_input','More units were delivered than shipped.');
   f.delivery={...i};f.onTimeInFull=t<=stamp(c.config.promisedAt)&&Number(i.deliveredUnits)===Number(c.config.expectedUnits);
  }
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const done=['delivered','closed'].includes(view.state);
  return [{rule:'late_shipment',result:!done&&stamp(now)>stamp(view.config.promisedAt)?'fail':'pass',reason:'delivery_promise',detail:{promisedAt:view.config.promisedAt,state:view.state}},
   {rule:'open_exception',result:view.state==='exception'?'fail':'pass',reason:'carrier_exception',detail:view.state==='exception'?{reason:view.facts.exceptionReason}:{}}];
 }
}
