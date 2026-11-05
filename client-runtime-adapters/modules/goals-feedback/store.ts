/** Goals: a goal with measurable milestones, progress recorded as dated observations (each once, in order), targets
 * revised only with someone else's approval and a reason (the original target and every revision are kept), a review once
 * every milestone has reached its target, and approval by someone else. Private feedback is not stored here.
 * Workflow contract: the expansion kit's capabilities/goals-feedback/workflow.contract.json (with revise-target). */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,whole,iso,stamp} from '../../kernel/node/kernel.ts';

export const goalsWorkflow:WorkflowContract={"id":"goals-feedback","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","active","reviewed"],"configFields":["milestones"],"actions":[{"action":"start","from":["draft"],"to":"active","inputFields":[],"requiredEvidenceKinds":["checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"record-progress","from":["active"],"to":"active","inputFields":["milestoneId","observationId","actual","observedAt"],"requiredEvidenceKinds":["measurement"],"independentActor":false,"startsEvidenceCycle":false},{"action":"request-review","from":["active"],"to":"reviewed","inputFields":[],"requiredEvidenceKinds":["checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"approve","from":["reviewed"],"to":"complete","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"revise-target","from":["active"],"to":"active","inputFields":["milestoneId","target","reason"],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const goalsRecords:RecordSchema={kind:'workflow-records',record:'Goal',
 fields:[{key:'ownerId',label:'Goal owner (staff name)',kind:'text',max:120,column:true},{key:'reviewDate',label:'Review by',kind:'date',column:true},{key:'description',label:'Why this goal matters',kind:'textarea',required:false}],
 config:[{key:'milestones',label:'Milestones (JSON: [{"milestoneId":"reviews","target":40,"unit":"reviews"}])',kind:'rows',max:100,columns:[{key:'milestoneId',label:'Milestone',kind:'text',max:120},{key:'target',label:'Target',kind:'whole',min:1,max:1_000_000_000},{key:'unit',label:'Unit',kind:'text',max:60}]}]};
type Milestone={milestoneId:string;target:number;unit:string};
type Facts={targets:Record<string,number>;progress:Record<string,{actual:number;observedAt:string}>;observations:Record<string,string>;targetRevisions?:unknown[]};

export class GoalsFeedbackStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,goalsWorkflow,goalsRecords);}
 protected initialFacts(_d:Record<string,unknown>,c:Record<string,unknown>){return {targets:Object.fromEntries((c.milestones as Milestone[]).map(m=>[m.milestoneId,m.target])),progress:{},observations:{}};}
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action==='record-progress')return {milestoneId:text(i.milestoneId,120,'invalid_input','The milestone'),observationId:text(i.observationId,120,'invalid_input','The observation reference'),actual:whole(i.actual,0,1_000_000_000,'invalid_input','The actual value'),observedAt:iso(i.observedAt)};
  if(action==='revise-target')return {milestoneId:text(i.milestoneId,120,'invalid_input','The milestone'),target:whole(i.target,1,1_000_000_000,'invalid_input','The new target'),reason:text(i.reason,500,'invalid_input','A reason')};
  return i;
 }
 protected onAction(c:ActionContext){
  const f=c.facts as Facts,id=String(c.input.milestoneId);
  if((c.action==='record-progress'||c.action==='revise-target')&&!Object.hasOwn(f.targets,id))bad('invalid_input','This milestone is not part of the goal.');
  if(c.action==='record-progress'){
   if(Object.hasOwn(f.observations,String(c.input.observationId)))bad('conflict','This observation is already recorded.');
   if(Object.keys(f.observations).length>=1000)bad('invalid_state','The goal holds at most 1000 observations.');
   const t=stamp(c.input.observedAt);if(t>stamp(c.now))bad('invalid_input','The observation cannot be in the future.');
   const old=f.progress[id];if(old&&t<=stamp(old.observedAt))bad('invalid_input','Record observations in time order.');
   f.progress[id]={actual:Number(c.input.actual),observedAt:String(c.input.observedAt)};f.observations[String(c.input.observationId)]=id;
  }
  if(c.action==='revise-target'){
   const revisions=f.targetRevisions??=[];if(revisions.length>=1000)bad('invalid_state','The goal holds at most 1000 target revisions.');
   revisions.push({milestoneId:id,oldTarget:f.targets[id],newTarget:c.input.target,reason:c.input.reason,reviewedBy:c.actor,at:c.now});f.targets[id]=Number(c.input.target);
  }
  if(c.action==='request-review'&&!Object.entries(f.targets).every(([m,t])=>(f.progress[m]?.actual??-1)>=t))bad('invalid_state','Not every milestone has reached its target.');
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const r=this.record(view.recordId);
  return [{rule:'review_due',result:view.state!=='complete'&&now.slice(0,10)>String(r.data.reviewDate)?'fail':'pass',reason:'explicit_review_deadline',detail:{reviewDate:r.data.reviewDate}}];
 }
}
