/** Trade watch: an observation from a public authoritative source (a sanctions list update, a customs rule, a tariff
 * change) with its jurisdiction, a reviewer, and a freshness window. The source is verified while fresh, the assigned
 * reviewer decides whether it applies to the business, someone else accepts it onto the watch list, and it expires when
 * stale. A name match is not a sanctions determination. Nothing is fetched or screened automatically.
 * Workflow contract: the expansion kit's capabilities/trade-watch/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,stamp} from '../../kernel/node/kernel.ts';

export const tradeWorkflow:WorkflowContract={"id":"trade-watch","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","verified","reviewed"],"configFields":["observedAt","freshnessMinutes","sourceUrl","jurisdiction"],"actions":[{"action":"verify-source","from":["draft"],"to":"verified","inputFields":[],"requiredEvidenceKinds":["document"],"independentActor":false,"startsEvidenceCycle":false},{"action":"assess-applicability","from":["verified"],"to":"reviewed","inputFields":["applicable","reason"],"requiredEvidenceKinds":["checklist"],"independentActor":true,"startsEvidenceCycle":false},{"action":"accept-watch","from":["reviewed"],"to":"watching","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"expire","from":["verified","reviewed","watching"],"to":"expired","inputFields":[],"requiredEvidenceKinds":[],"independentActor":false,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const tradeRecords:RecordSchema={kind:'workflow-records',record:'TradeObservation',
 fields:[{key:'sourceId',label:'Source name',kind:'text',max:120,column:true,hint:'EU sanctions map'},{key:'jurisdiction',label:'Jurisdiction',kind:'text',max:80,column:true},{key:'observedDate',label:'Observed on',kind:'date',column:true},{key:'reviewerId',label:'Jurisdiction reviewer (staff name)',kind:'text',max:120,column:true},{key:'summary',label:'What changed',kind:'textarea',required:false}],
 config:[{key:'observedAt',label:'Observed at',kind:'instant'},{key:'freshnessMinutes',label:'Stays current for (minutes)',kind:'whole',min:1,max:525_600},{key:'sourceUrl',label:'Public source address (https)',kind:'text',max:500},{key:'jurisdiction',label:'Jurisdiction (repeat)',kind:'text',max:80}]};
export function publicHttps(u:string){if(!/^https:\/\/[^\s/?#@]+(?:[/?#][^\s]*)?$/i.test(u))return false;try{const x=new URL(u);return x.protocol==='https:'&&!x.username&&!x.password;}catch{return false;}}

export class TradeWatchStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,tradeWorkflow,tradeRecords);}
 protected checkRecord(d:Record<string,unknown>,c:Record<string,unknown>){
  if(c.jurisdiction!==d.jurisdiction)bad('invalid_config','The jurisdiction must match the observation.');
  if(String(c.observedAt).slice(0,10)!==d.observedDate)bad('invalid_config','The observation time must fall on the observed date (UTC).');
  if(!publicHttps(String(c.sourceUrl)))bad('invalid_config','Give the public https address of the source, without a sign-in.');
 }
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action!=='assess-applicability')return i;
  if(typeof i.applicable!=='boolean')bad('invalid_input','Say whether it applies to the business.');
  return {applicable:i.applicable,reason:text(i.reason,1000,'invalid_input','A reason')};
 }
 private fresh(c:ActionContext){const age=stamp(c.now)-stamp(c.config.observedAt);if(age<0)bad('invalid_state','The observation is in the future.');return age<=Number(c.config.freshnessMinutes)*60_000;}
 protected onAction(c:ActionContext){
  const r=this.record(c.recordId);
  if(c.action==='expire'){if(this.fresh(c))bad('invalid_state','The observation is still current.');return;}
  if(!this.fresh(c))bad('invalid_state','The observation is stale; record a new one from the source.');
  if(c.action==='assess-applicability'){if(c.actor!==r.data.reviewerId)bad('forbidden','Only the assigned jurisdiction reviewer can assess this.');c.facts.applicability={...c.input};}
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  if(view.state==='expired')return [{rule:'observation_freshness',result:'pass',reason:'expired'}];
  return [{rule:'observation_freshness',result:stamp(now)-stamp(view.config.observedAt)>Number(view.config.freshnessMinutes)*60_000?'fail':'pass',reason:'source_freshness',detail:{observedAt:view.config.observedAt,freshnessMinutes:view.config.freshnessMinutes}}];
 }
}
