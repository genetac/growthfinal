import {moduleStore} from '../../kernel/node/runtime.ts';
import type {ModuleApi} from '../../kernel/node/http.ts';
import {workflowCommands} from '../../kernel/node/workflow.ts';
import {CashFlowStore} from './store.ts';

export const store=()=>moduleStore('cash-flow',(db,tenant)=>new CashFlowStore(db,tenant));
type B=Record<string,unknown>;
const id=(p:URLSearchParams)=>String(p.get('id')||'');
const kinds=['document','measurement','checklist','execution','receipt','approval','recovery-test'];
export const api:ModuleApi<CashFlowStore>={
 module:'cash-flow',permission:'settings',
 queries:{
  scenarios:{run:({store,now})=>({scenarios:store.list(now)})},
  scenario:{run:({store,now},p)=>store.detail(id(p),now)},
  flows:{run:({store,now},p)=>{const d=store.detail(id(p),now),pr=d.projection;return {state:d.scenario.state,currency:d.scenario.currency,projection:pr.status,endingMinor:pr.status==='scenario'?pr.endingMinor:null,flows:d.flows.map(f=>({...f,scenarioId:d.scenario.id,currency:d.scenario.currency}))};}},
  evidence:{run:({store,now},p)=>{const w=store.detail(id(p),now).workflow;return {state:w.state,revision:w.revision,evidenceCurrent:w.assurance.evidenceCurrent,evidence:w.evidence.map(e=>({...e,applied:w.appliedEvidence.includes(e.id)}))};}},
  history:{run:({store,now},p)=>({history:store.detail(id(p),now).workflow.history})},
  findings:{run:({store},p)=>({findings:store.findings({open:p.get('open')==='1'})})},
  export:{owner:true,run:({store,now},p)=>store.exportScenario(id(p),now)},
 },
 commands:{
  'create-scenario':{fields:['scenario','requestKey'],run:({store,actor,now},b:B)=>store.createScenario(b.scenario,actor,now,b.requestKey)},
  'save-flow':{fields:['scenarioId','flow','revision'],run:({store,actor,now},b:B)=>store.saveFlow(String(b.scenarioId),b.flow,b.revision,actor,now)},
  'void-flow':{fields:['scenarioId','flowId','revision','reason'],run:({store,actor,now},b:B)=>store.voidFlow(String(b.scenarioId),b.flowId,b.revision,b.reason,actor,now)},
  ...workflowCommands('scenarioId'),
  erase:{owner:true,fields:['scenarioId'],run:({store,actor,now},b:B)=>store.erase(String(b.scenarioId),actor,now)},
 } as ModuleApi<CashFlowStore>['commands'],
 ui:{title:'Cash flow',intro:'Plan money in and out for a period. Flows that are stale or unknown make the projection incomplete instead of guessing a balance. A scenario is reviewed with a measurement, approved by someone else, and closed with a receipt and the actual balance. Evidence must be verified by another person. Nothing here moves money or connects to a bank.',
  views:[
   {query:'scenarios',title:'Scenarios',columns:[{key:'name',label:'Scenario'},{key:'state',label:'State'},{key:'asOf',label:'From'},{key:'horizon',label:'To'},{key:'openingMinor',label:'Opening',money:'currency'},{key:'endingMinor',label:'Projected end',money:'currency'},{key:'minimumReserveMinor',label:'Reserve',money:'currency'},{key:'belowReserve',label:'Below reserve'},{key:'preview',label:'Projection'},{key:'evidenceCurrent',label:'Evidence current'},{key:'openFindings',label:'Open findings'},{key:'id',label:'ID'}],
    rowActions:[{command:'act',label:'Workflow step',fields:[{name:'workflowAction',label:'Step',kind:'select',options:['review','approve','close','replace-evidence'],required:true},{name:'evidenceIds',label:'Evidence IDs (comma separated)',kind:'list'},{name:'input',label:'Input (JSON, for close or replace-evidence)',kind:'json'}],map:{scenarioId:'id',revision:'revision'}},
     {command:'add-evidence',label:'Add evidence',fields:[{name:'kind',label:'Kind',kind:'select',options:kinds,required:true},{name:'description',label:'Description',kind:'text',required:true},{name:'content',label:'What was checked (no passwords or card numbers)',kind:'textarea',required:true},{name:'observedAt',label:'Observed at',kind:'datetime',required:true},{name:'validUntil',label:'Valid until',kind:'datetime',required:true},{name:'requestKey',label:'',kind:'key'}],map:{scenarioId:'id'}},
     {command:'erase',label:'Erase',owner:true,confirm:'Erase this scenario’s names, labels and evidence text? Amounts, dates, states and hashes stay for audit.',map:{scenarioId:'id'}}]},
   {query:'flows',title:'Flows of a scenario',params:[{name:'id',label:'Scenario ID',kind:'text',required:true}],columns:[{key:'date',label:'Date'},{key:'label',label:'Flow'},{key:'direction',label:'In/out'},{key:'kind',label:'Kind'},{key:'quality',label:'Quality'},{key:'amountMinor',label:'Amount',money:'currency'},{key:'economicEventId',label:'Economic event'},{key:'voided',label:'Voided'}],
    rowActions:[{command:'void-flow',label:'Void',fields:[{name:'reason',label:'Reason',kind:'text',required:true}],map:{scenarioId:'scenarioId',flowId:'id',revision:'revision'}}]},
   {query:'evidence',title:'Evidence of a scenario',params:[{name:'id',label:'Scenario ID',kind:'text',required:true}],columns:[{key:'kind',label:'Kind'},{key:'description',label:'Description'},{key:'submittedBy',label:'Submitted by'},{key:'verifiedBy',label:'Verified by'},{key:'validUntil',label:'Valid until'},{key:'current',label:'Current'},{key:'applied',label:'Used'},{key:'revoked',label:'Revoked'},{key:'id',label:'ID'}],
    rowActions:[{command:'verify-evidence',label:'Verify',confirm:'Confirm you checked this evidence yourself.',map:{evidenceId:'id',revision:'revision'}},{command:'revoke-evidence',label:'Revoke',fields:[{name:'reason',label:'Reason',kind:'text',required:true}],map:{evidenceId:'id',revision:'revision'}}]},
   {query:'history',title:'Workflow history',params:[{name:'id',label:'Scenario ID',kind:'text',required:true}],columns:[{key:'seq',label:'#'},{key:'at',label:'When'},{key:'actor',label:'Who'},{key:'action',label:'Step'},{key:'from',label:'From'},{key:'to',label:'To'},{key:'detail',label:'Detail'}]},
   {query:'findings',title:'Care findings',params:[{name:'open',label:'Open only',kind:'checkbox'}],columns:[{key:'recordId',label:'Scenario'},{key:'rule',label:'Rule'},{key:'state',label:'State'},{key:'openedAt',label:'Opened'},{key:'closedAt',label:'Closed'},{key:'lastResult',label:'Last check'},{key:'lastReason',label:'Reason'},{key:'detail',label:'Detail'}]}],
  forms:[{command:'create-scenario',title:'New scenario',fields:[{name:'scenario.name',label:'Name',kind:'text',required:true},{name:'scenario.currency',label:'Currency',kind:'text',required:true,hint:'EUR'},{name:'scenario.openingMinor',label:'Opening balance',kind:'money',required:true},{name:'scenario.asOf',label:'Opening date',kind:'date',required:true},{name:'scenario.horizon',label:'Horizon',kind:'date',required:true},{name:'scenario.minimumReserveMinor',label:'Minimum reserve',kind:'money',required:true},{name:'scenario.reviewBy',label:'Review by',kind:'date'},{name:'requestKey',label:'',kind:'key'}],submit:'Create',done:'Scenario created'},
   {command:'save-flow',title:'Add or change a flow',intro:'New flow: leave the flow ID empty and use revision 0. Changes are possible only while the scenario is a draft.',fields:[{name:'scenarioId',label:'Scenario ID',kind:'text',required:true},{name:'flow.id',label:'Flow ID (to change one)',kind:'text'},{name:'flow.label',label:'Label',kind:'text',required:true},{name:'flow.economicEventId',label:'Economic event reference',kind:'text',required:true,hint:'invoice 2026-014'},{name:'flow.date',label:'Date',kind:'date',required:true},{name:'flow.direction',label:'In or out',kind:'select',options:['in','out'],required:true},{name:'flow.kind',label:'Kind',kind:'select',options:['actual','committed','forecast'],required:true},{name:'flow.quality',label:'Quality',kind:'select',options:['fresh','stale','unknown'],required:true},{name:'flow.amountMinor',label:'Amount',kind:'money',required:true},{name:'revision',label:'Current revision',kind:'number',required:true}],submit:'Save flow',done:'Flow saved'},
   {command:'care-check',title:'Run care checks now',intro:'Also runs on the schedule. A failing check opens a finding; only a later passing check closes it.',fields:[],submit:'Check',done:'Checked'}]},
};
