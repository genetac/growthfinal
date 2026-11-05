/** Demand planning: a history of units per period for one item, three simple baselines (last period, moving average,
 * same period last season) backtested on held-out periods with the kit's C09 accuracy measures, a forecast chosen and
 * justified by someone else that must equal a tested baseline, approval by another person, and the outcome compared with
 * the actual units. Sales are not automatically demand: the history must be attested. When the inventory module is enabled
 * and the series names a SKU, the SKU must exist there. Workflow contract: the kit's capabilities/demand-planning/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,whole,oneOf} from '../../kernel/node/kernel.ts';

export const demandWorkflow:WorkflowContract={"id":"demand-planning","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","tested","reviewed"],"configFields":["holdoutPeriods","seasonLength","movingWindow"],"actions":[{"action":"backtest","from":["draft"],"to":"tested","inputFields":[],"requiredEvidenceKinds":["measurement"],"independentActor":false,"startsEvidenceCycle":false},{"action":"review-forecast","from":["tested"],"to":"reviewed","inputFields":["model","forecastUnits","justification"],"requiredEvidenceKinds":["checklist"],"independentActor":true,"startsEvidenceCycle":false},{"action":"approve","from":["reviewed"],"to":"approved","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"close","from":["approved"],"to":"closed","inputFields":["actualUnits"],"requiredEvidenceKinds":["measurement"],"independentActor":false,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const demandRecords:RecordSchema={kind:'workflow-records',record:'DemandSeries',
 fields:[{key:'itemRef',label:'Item or SKU',kind:'text',max:120,column:true},{key:'period',label:'Period length',kind:'choice',options:['day','week','month'],column:true},{key:'reviewBy',label:'Forecast needed by',kind:'date',column:true},
  {key:'history',label:'History (JSON: [{"periodRef":"2026-01","units":120}], oldest first)',kind:'rows',min:2,max:520,columns:[{key:'periodRef',label:'Period',kind:'text',max:40},{key:'units',label:'Units',kind:'whole',min:0,max:100_000_000}]}],
 config:[{key:'holdoutPeriods',label:'Periods held out for the backtest',kind:'whole',min:1,max:1000},{key:'seasonLength',label:'Periods per season',kind:'whole',min:1,max:52},{key:'movingWindow',label:'Moving-average window',kind:'whole',min:1,max:52}]};
type Settings={seasonLength:number;movingWindow:number};
const models=['naive','moving_average','seasonal'] as const;
export function predict(model:string,h:number[],c:Settings){
 if(model==='naive')return h[h.length-1];
 if(model==='seasonal')return h[h.length-c.seasonLength];
 const xs=h.slice(-c.movingWindow),sum=xs.reduce((a,b)=>a+b,0);return Math.floor((sum+Math.floor(xs.length/2))/xs.length);
}
const fixed=(n:number,d:number)=>{const r=Math.floor((n*100*2+d)/(2*d)),s=String(r).padStart(3,'0');return s.slice(0,-2)+'.'+s.slice(-2);};
/** C09 for nonnegative series: WAPE %, mean absolute error and bias, rounded half away from zero to two places. */
export function forecastAccuracy(actual:number[],forecast:number[]){
 let total=0,error=0,bias=0;for(let i=0;i<actual.length;i++){total+=actual[i];error+=Math.abs(forecast[i]-actual[i]);bias+=forecast[i]-actual[i];}
 return {wapePercent:total===0?null:fixed(error*100,total),wapeStatus:total===0?'undefined':'computed',mae:fixed(error,actual.length),bias:String(bias),sampleSize:actual.length};
}

export class DemandPlanningStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,demandWorkflow,demandRecords);}
 protected checkRecord(d:Record<string,unknown>,c:Record<string,unknown>){
  const n=(d.history as unknown[]).length,hold=Number(c.holdoutPeriods);
  if(n<=hold)bad('invalid_config','Keep more history than the held-out periods.');
  if(n-hold<Math.max(Number(c.seasonLength),Number(c.movingWindow)))bad('invalid_config','There is not enough history before the held-out periods for the season and window.');
  if(this.integration('inventory','growth_inventory_available_v1')&&!this.get('SELECT 1 FROM growth_inventory_available_v1 WHERE tenant_id=? AND sku=?',this.tenant,d.itemRef))bad('invalid_record','This SKU is not an active inventory item.');
 }
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action==='review-forecast')return {model:oneOf(i.model,models,'invalid_input','The model'),forecastUnits:whole(i.forecastUnits,0,100_000_000,'invalid_input','The forecast units'),justification:text(i.justification,1000,'invalid_input','A justification')};
  if(action==='close')return {actualUnits:whole(i.actualUnits,0,100_000_000,'invalid_input','The actual units')};
  return i;
 }
 protected onAction(c:ActionContext){
  const r=this.record(c.recordId),h=(r.data.history as {units:number}[]).map(x=>x.units),s={seasonLength:Number(c.config.seasonLength),movingWindow:Number(c.config.movingWindow)},n=h.length-Number(c.config.holdoutPeriods);
  if(c.action==='backtest'){
   const out:Record<string,unknown>={};
   for(const m of models){const f:number[]=[];for(let i=n;i<h.length;i++)f.push(predict(m,h.slice(0,i),s));out[m]={nextPeriodUnits:predict(m,h,s),backtest:forecastAccuracy(h.slice(n),f)};}
   c.facts.models=out;c.facts.assumptions='The history must be complete periods in one unit, with stockouts and promotions noted; sales are not automatically demand.';
  }
  if(c.action==='review-forecast'){const m=(c.facts.models as Record<string,{nextPeriodUnits:number}>)[String(c.input.model)];if(Number(c.input.forecastUnits)!==m.nextPeriodUnits)bad('invalid_input','The forecast must be the tested baseline of the chosen model.');c.facts.selected={...c.input};}
  if(c.action==='close')c.facts.outcome=forecastAccuracy([Number(c.input.actualUnits)],[Number((c.facts.selected as {forecastUnits:number}).forecastUnits)]);
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const r=this.record(view.recordId);
  return [{rule:'forecast_due',result:!['approved','closed'].includes(view.state)&&now.slice(0,10)>String(r.data.reviewBy)?'fail':'pass',reason:'forecast_deadline',detail:{reviewBy:r.data.reviewBy}}];
 }
}
