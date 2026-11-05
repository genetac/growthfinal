/** Process insights: one case of a defined process (for example quote request → quote sent → accepted → invoiced) whose
 * stages are recorded in order with the time each happened, once each, with execution evidence; the case completes at the
 * last stage with its elapsed time (the kit's C12 duration). Care checks flag a case open longer than its target.
 * Workflow contract: the expansion kit's capabilities/process-insights/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,iso,stamp} from '../../kernel/node/kernel.ts';

export const processWorkflow:WorkflowContract={"id":"process-insights","version":1,"mode":"manual-evidence-workflow","initialState":"open","evidenceReplacementStates":["open"],"configFields":["stages"],"actions":[{"action":"record-stage","from":["open"],"to":"open","inputFields":["stage","occurredAt","eventId"],"requiredEvidenceKinds":["execution"],"independentActor":false,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const processRecords:RecordSchema={kind:'workflow-records',record:'ProcessCase',
 fields:[{key:'processId',label:'Process',kind:'text',max:120,column:true,hint:'Quote to invoice'},{key:'caseRef',label:'Case reference',kind:'text',max:120,column:true},{key:'stage',label:'First stage',kind:'text',max:120,column:true},
  {key:'eventDate',label:'Started on',kind:'date',column:true},{key:'targetHours',label:'Target time to complete (hours)',kind:'whole',min:1,max:8760,column:true}],
 config:[{key:'stages',label:'Stages in order (comma separated)',kind:'list',min:2,max:50}]};
type Event={stage:string;occurredAt:string;eventId:string};

export class ProcessInsightsStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,processWorkflow,processRecords);}
 /** The kit's record-stage action ends a case in 'complete', which its contract does not list as a target. */
 protected extraStates(){return ['complete'];}
 protected checkRecord(d:Record<string,unknown>,c:Record<string,unknown>){if((c.stages as string[])[0]!==d.stage)bad('invalid_config','The first stage must be the case’s first stage.');}
 protected initialFacts(){return {events:[]};}
 protected validateInput(action:string,i:Record<string,unknown>){return action==='record-stage'?{stage:text(i.stage,120,'invalid_input','The stage'),occurredAt:iso(i.occurredAt),eventId:text(i.eventId,120,'invalid_input','The event reference')}:i;}
 protected onAction(c:ActionContext):string|void{
  const es=(c.facts.events??[]) as Event[],stages=c.config.stages as string[],t=stamp(c.input.occurredAt);
  if(t>stamp(c.now))bad('invalid_input','The stage cannot have happened in the future.');
  if(c.input.stage!==stages[es.length])bad('invalid_input','The next stage must be '+stages[es.length]+'.');
  if(es.some(x=>x.eventId===c.input.eventId))bad('conflict','This event is already recorded.');
  if(es.length&&t<stamp(es[es.length-1].occurredAt))bad('invalid_input','Stages must be recorded in time order.');
  es.push({...(c.input as Event)});c.facts.events=es;
  if(es.length===stages.length){c.facts.elapsedMs=t-stamp(es[0].occurredAt);return 'complete';}
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const r=this.record(view.recordId),es=(view.facts.events??[]) as Event[];
  if(view.state==='complete')return [{rule:'case_overdue',result:'pass',reason:'complete'}];
  if(!es.length)return [{rule:'case_overdue',result:'unknown',reason:'no_stage_recorded'}];
  return [{rule:'case_overdue',result:stamp(now)-stamp(es[0].occurredAt)>Number(r.data.targetHours)*3_600_000?'fail':'pass',reason:'process_target_time',detail:{startedAt:es[0].occurredAt,targetHours:r.data.targetHours,stagesDone:es.length}}];
 }
}
