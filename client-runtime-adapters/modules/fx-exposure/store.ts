/** FX exposure: an amount owed or due in another currency, an estimate at an observed rate (the expansion kit's C05
 * convertFx, exact and half away from zero), a plan approved by someone else while the rate is fresh, and the actual
 * outcome with its variance. The original currency stays authoritative; nothing here trades or converts money.
 * Workflow contract: the expansion kit's capabilities/fx-exposure/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,whole,stamp,exponentOf} from '../../kernel/node/kernel.ts';

export const fxWorkflow:WorkflowContract={"id":"fx-exposure","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","reviewed"],"configFields":["rateObservedAt","maxRateAgeMinutes","sourceExponent","targetExponent"],"actions":[{"action":"review","from":["draft"],"to":"reviewed","inputFields":[],"requiredEvidenceKinds":["measurement"],"independentActor":false,"startsEvidenceCycle":false},{"action":"approve-plan","from":["reviewed"],"to":"approved","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"record-outcome","from":["approved"],"to":"closed","inputFields":["actualTargetMinor"],"requiredEvidenceKinds":["receipt"],"independentActor":false,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const fxRecords:RecordSchema={kind:'workflow-records',record:'FxExposure',
 fields:[{key:'sourceCurrency',label:'Currency of the amount',kind:'currency',column:true,hint:'USD'},{key:'sourceMinor',label:'Amount (minor units, signed)',kind:'signedMinor',money:'sourceCurrency',column:true},
  {key:'targetCurrency',label:'Home currency',kind:'currency',column:true,hint:'EUR'},{key:'rateNumerator',label:'Rate: source units per home unit (numerator)',kind:'whole',min:1,max:1_000_000_000,hint:'1.0825 = 10825'},
  {key:'rateDenominator',label:'Rate denominator',kind:'whole',min:1,max:1_000_000_000,hint:'1.0825 = 10000'},{key:'rateSource',label:'Where the rate came from',kind:'text',max:200}],
 config:[{key:'rateObservedAt',label:'Rate observed at',kind:'instant'},{key:'maxRateAgeMinutes',label:'Rate stays fresh for (minutes)',kind:'whole',min:1,max:525_600},
  {key:'sourceExponent',label:'Decimals of the amount currency',kind:'whole',min:0,max:3,hint:'2 for USD'},{key:'targetExponent',label:'Decimals of the home currency',kind:'whole',min:0,max:3,hint:'2 for EUR'}]};

const MAX=BigInt(Number.MAX_SAFE_INTEGER);
/** C05: target = source × denominator × 10^targetExponent ÷ (numerator × 10^sourceExponent), half away from zero. */
export function convertFx(i:{sourceMinor:number;sourceExponent:number;targetExponent:number;rateNumerator:number;rateDenominator:number;sourceCurrency:string;targetCurrency:string}){
 const n=BigInt(i.sourceMinor)*BigInt(i.rateDenominator)*10n**BigInt(i.targetExponent),d=BigInt(i.rateNumerator)*10n**BigInt(i.sourceExponent);
 const a=n<0n?-n:n,q=a/d,r=a%d,m=q+(r*2n>=d?1n:0n);if(m>MAX)bad('invalid_amount','The converted amount is too large.');
 return {sourceCurrency:i.sourceCurrency,targetCurrency:i.targetCurrency,targetMinor:Number(n<0n?-m:m),rateDirection:'source major units per target major unit',quality:'scenario'};
}

export class FxExposureStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,fxWorkflow,fxRecords);}
 protected checkRecord(d:Record<string,unknown>,c:Record<string,unknown>){
  if(d.sourceCurrency===d.targetCurrency)bad('invalid_record','The two currencies must differ.');
  if(c.sourceExponent!==exponentOf(String(d.sourceCurrency))||c.targetExponent!==exponentOf(String(d.targetCurrency)))bad('invalid_config','The decimals must match the currencies.');
 }
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action!=='record-outcome')return i;
  return {actualTargetMinor:whole(i.actualTargetMinor,-10_000_000_000_000,10_000_000_000_000,'invalid_amount','The actual home amount')};
 }
 private fresh(config:Record<string,unknown>,now:string){
  const age=stamp(now)-stamp(config.rateObservedAt);
  if(age<0)bad('invalid_state','The rate observation is in the future.');
  return age<=Number(config.maxRateAgeMinutes)*60_000;
 }
 protected onAction(c:ActionContext){
  const r=this.record(c.recordId);
  if((c.action==='review'||c.action==='approve-plan')&&!this.fresh(c.config,c.now))bad('invalid_state','The exchange rate is stale; start a new exposure with a fresh rate.');
  if(c.action==='review')c.facts.estimate=convertFx({...(r.data as {sourceMinor:number;rateNumerator:number;rateDenominator:number;sourceCurrency:string;targetCurrency:string}),sourceExponent:Number(c.config.sourceExponent),targetExponent:Number(c.config.targetExponent)});
  if(c.action==='record-outcome'){const e=c.facts.estimate as {targetMinor:number};c.facts.actualTargetMinor=c.input.actualTargetMinor;c.facts.varianceMinor=Number(c.input.actualTargetMinor)-e.targetMinor;}
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  if(!['draft','reviewed'].includes(view.state))return [{rule:'rate_age',result:'pass',reason:'rate_used'}];
  const age=stamp(now)-stamp(view.config.rateObservedAt);
  return [{rule:'rate_age',result:age>Number(view.config.maxRateAgeMinutes)*60_000?'fail':'pass',reason:'rate_freshness',detail:{rateObservedAt:view.config.rateObservedAt,maxRateAgeMinutes:view.config.maxRateAgeMinutes}}];
 }
}
