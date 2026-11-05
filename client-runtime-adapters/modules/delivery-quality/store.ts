/** Delivery quality: the quality checkpoints of a field-service job (or of a manually described job). Field service stays
 * the authority for the job itself; this module only reads its state. The work is assigned and started, every checkpoint is
 * verified by someone other than the person who opened the check, the work is finished with a checklist and accepted by
 * someone else; a reopen for rework keeps the earlier checkpoints and starts a new evidence cycle.
 * Workflow contract: the expansion kit's capabilities/delivery-quality/workflow.contract.json (with reopen). */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,refId,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text} from '../../kernel/node/kernel.ts';

export const qualityWorkflow:WorkflowContract={"id":"delivery-quality","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","assigned","in_progress","awaiting_review"],"configFields":["checkpoints"],"actions":[{"action":"assign","from":["draft"],"to":"assigned","inputFields":["assigneeId"],"requiredEvidenceKinds":[],"independentActor":false,"startsEvidenceCycle":false},{"action":"start","from":["assigned"],"to":"in_progress","inputFields":[],"requiredEvidenceKinds":[],"independentActor":false,"startsEvidenceCycle":false},{"action":"verify-checkpoint","from":["in_progress"],"to":"in_progress","inputFields":["checkpointId"],"requiredEvidenceKinds":["execution"],"independentActor":true,"startsEvidenceCycle":false},{"action":"finish","from":["in_progress"],"to":"awaiting_review","inputFields":[],"requiredEvidenceKinds":["checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"accept","from":["awaiting_review"],"to":"complete","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"reopen","from":["complete"],"to":"in_progress","inputFields":["reworkId","reason"],"requiredEvidenceKinds":["approval","execution"],"independentActor":true,"startsEvidenceCycle":true}],"externalEffectsEnabled":false,"providerVerified":false};
export const qualityRecords:RecordSchema={kind:'workflow-records',record:'QualityCheck',
 fields:[{key:'sourceSystem',label:'Job comes from',kind:'choice',options:['field-service','manual'],column:true},{key:'sourceJobId',label:'Field-service job ID (blank for manual)',kind:'text',max:120,required:false},
  {key:'ownerId',label:'Owner (staff name)',kind:'text',max:120,column:true},{key:'targetDate',label:'Target date',kind:'date',column:true}],
 config:[{key:'checkpoints',label:'Checkpoints (JSON: [{"checkpointId":"leak-test","title":"Leak test passed"}])',kind:'rows',max:100,columns:[{key:'checkpointId',label:'Checkpoint',kind:'text',max:120},{key:'title',label:'Title',kind:'text',max:200}]}]};
type Facts={verified:Record<string,unknown>;assigneeId?:string;rework?:Record<string,unknown>};

export class DeliveryQualityStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,qualityWorkflow,qualityRecords);}
 private job(id:string){
  if(!this.integration('field-service','growth_field_jobs_v1'))bad('invalid_record','The field service module is not enabled; choose a manual job.');
  return this.get('SELECT state FROM growth_field_jobs_v1 WHERE tenant_id=? AND job_id=?',this.tenant,id);
 }
 protected checkRecord(d:Record<string,unknown>){
  if(d.sourceSystem==='manual'){if(d.sourceJobId!==undefined)bad('invalid_record','A manual check has no field-service job.');return;}
  const j=this.job(refId(d.sourceJobId,'The field-service job'));if(!j)bad('invalid_record','There is no field-service job with this ID.');
  if(!['requested','scheduled'].includes(String(j!.state)))bad('invalid_record','Only a job that has not started can get a quality check.');
 }
 protected initialFacts(){return {verified:{}};}
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action==='assign')return {assigneeId:text(i.assigneeId,120,'invalid_input','The assignee')};
  if(action==='verify-checkpoint')return {checkpointId:text(i.checkpointId,120,'invalid_input','The checkpoint')};
  if(action==='reopen')return {reworkId:text(i.reworkId,120,'invalid_input','The rework reference'),reason:text(i.reason,500,'invalid_input','A reason')};
  return i;
 }
 protected onAction(c:ActionContext){
  const f=c.facts as Facts,cps=c.config.checkpoints as {checkpointId:string}[];
  if(c.action==='assign')f.assigneeId=String(c.input.assigneeId);
  if(c.action==='verify-checkpoint'){
   const id=String(c.input.checkpointId);if(!cps.some(x=>x.checkpointId===id))bad('invalid_input','This checkpoint is not part of the check.');
   if(Object.hasOwn(f.verified,id))bad('conflict','This checkpoint is already verified.');
   f.verified[id]={actor:c.actor,at:c.now,evidenceIds:c.evidence.map(e=>e.id)};
  }
  if(c.action==='finish'&&!cps.every(x=>Object.hasOwn(f.verified,x.checkpointId)))bad('invalid_state','Verify every checkpoint first.');
  if(c.action==='reopen'){
   const runs=f.rework??={};const id=String(c.input.reworkId);if(Object.hasOwn(runs,id))bad('conflict','This rework is already recorded.');
   if(Object.keys(runs).length>=100)bad('invalid_state','The check holds at most 100 reworks.');
   runs[id]={reason:c.input.reason,openedAt:c.now,previousCheckpoints:structuredClone(f.verified),openedBy:c.actor};f.verified={};
  }
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const r=this.record(view.recordId),out:CareResult[]=[{rule:'target_date',result:view.state!=='complete'&&now.slice(0,10)>String(r.data.targetDate)?'fail':'pass',reason:'quality_target_date',detail:{targetDate:r.data.targetDate}}];
  if(r.data.sourceSystem==='field-service'&&view.state!=='complete'&&this.integration('field-service','growth_field_jobs_v1')){
   const j=this.get('SELECT state FROM growth_field_jobs_v1 WHERE tenant_id=? AND job_id=?',this.tenant,String(r.data.sourceJobId));
   out.push({rule:'source_job',result:!j||j.state==='cancelled'?'fail':'pass',reason:'field_job_state',detail:{state:j?String(j.state):null}});
  }
  return out;
 }
}
