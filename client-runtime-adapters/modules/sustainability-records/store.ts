/** Sustainability records: a measured quantity (for example kWh of electricity for a period) converted with a named,
 * versioned factor whose units and source must match the measurement, calculated exactly (nonnegative, round half up),
 * reviewed and approved by others while the factor is still valid. No certification is implied.
 * Workflow contract: the expansion kit's capabilities/sustainability-records/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,stamp} from '../../kernel/node/kernel.ts';

export const sustainabilityWorkflow:WorkflowContract={"id":"sustainability-records","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","calculated","reviewed"],"configFields":["factorSource","factorVersion","inputUnit","outputUnit","factorNumerator","factorDenominator","boundaryRef","factorValidUntil"],"actions":[{"action":"calculate","from":["draft"],"to":"calculated","inputFields":[],"requiredEvidenceKinds":["measurement"],"independentActor":false,"startsEvidenceCycle":false},{"action":"review","from":["calculated"],"to":"reviewed","inputFields":[],"requiredEvidenceKinds":["checklist"],"independentActor":true,"startsEvidenceCycle":false},{"action":"approve","from":["reviewed"],"to":"approved","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const sustainabilityRecords:RecordSchema={kind:'workflow-records',record:'Measurement',
 fields:[{key:'metric',label:'Metric',kind:'text',max:120,column:true,hint:'Electricity'},{key:'unit',label:'Unit',kind:'text',max:40,column:true,hint:'kWh'},{key:'quantity',label:'Quantity (whole units)',kind:'whole',min:0,max:10_000_000_000_000,column:true},
  {key:'methodRef',label:'Measurement method (factor source)',kind:'text',max:120},{key:'periodEnd',label:'Period end',kind:'date',column:true}],
 config:[{key:'factorSource',label:'Factor source',kind:'text',max:120},{key:'factorVersion',label:'Factor version',kind:'text',max:60},{key:'inputUnit',label:'Factor input unit',kind:'text',max:40},{key:'outputUnit',label:'Factor output unit',kind:'text',max:40,hint:'g CO2e'},
  {key:'factorNumerator',label:'Factor numerator',kind:'whole',min:0,max:1_000_000_000},{key:'factorDenominator',label:'Factor denominator',kind:'whole',min:1,max:1_000_000_000},{key:'boundaryRef',label:'Boundary (what is included)',kind:'text',max:200},{key:'factorValidUntil',label:'Factor valid until',kind:'instant'}]};
/** quantity × numerator ÷ denominator, exact, rounded half up; nonnegative only. */
export function convertQuantity(quantity:number,numerator:number,denominator:number,unit:string){
 const n=BigInt(quantity)*BigInt(numerator),d=BigInt(denominator);
 return {numerator:String(n),denominator:String(d),roundedUnits:String((n+d/2n)/d),unit,policy:'nonnegative; round half up; no certification implied'};
}

export class SustainabilityRecordsStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,sustainabilityWorkflow,sustainabilityRecords);}
 protected checkRecord(d:Record<string,unknown>,c:Record<string,unknown>,now:string){
  if(d.unit!==c.inputUnit)bad('invalid_config','The factor’s input unit must be the measurement unit.');
  if(d.methodRef!==c.factorSource)bad('invalid_config','The factor source must be the measurement method.');
  if(stamp(c.factorValidUntil)<=stamp(now))bad('invalid_config','The factor is no longer valid.');
 }
 protected onAction(c:ActionContext){
  if(stamp(c.config.factorValidUntil)<=stamp(c.now))bad('invalid_state','The factor is no longer valid; record the measurement again with a current factor.');
  if(c.action==='calculate'){const r=this.record(c.recordId);c.facts.result=convertQuantity(Number(r.data.quantity),Number(c.config.factorNumerator),Number(c.config.factorDenominator),String(c.config.outputUnit));}
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  if(view.state==='approved')return [{rule:'factor_validity',result:'pass',reason:'approved'}];
  return [{rule:'factor_validity',result:stamp(now)>stamp(view.config.factorValidUntil)?'fail':'pass',reason:'factor_valid_until',detail:{factorValidUntil:view.config.factorValidUntil}}];
 }
}
