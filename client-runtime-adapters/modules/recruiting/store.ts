/** Recruiting: a vacancy with its candidates moved by people, one stage at a time (applied → screened → interviewed →
 * offered → hired, or rejected with a reason). Offers and hires need someone other than the person who opened the vacancy;
 * hires never exceed the open positions; the vacancy closes only when no candidate is still active. There is no automated
 * ranking or decision. Candidate data has a retention date, after which a care check asks for erasure.
 * Workflow contract: the expansion kit's capabilities/recruiting/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,type WorkflowContract,type RecordSchema,type ActionContext,type CareResult,type WorkflowStore} from '../../kernel/node/workflow.ts';
import {bad,text,oneOf,stamp} from '../../kernel/node/kernel.ts';

export const recruitingWorkflow:WorkflowContract={"id":"recruiting","version":1,"mode":"manual-evidence-workflow","initialState":"open","evidenceReplacementStates":["open"],"configFields":["candidateRefs","positions"],"actions":[{"action":"advance","from":["open"],"to":"open","inputFields":["candidateRef","stage"],"requiredEvidenceKinds":["checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"offer","from":["open"],"to":"open","inputFields":["candidateRef"],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false},{"action":"hire","from":["open"],"to":"open","inputFields":["candidateRef"],"requiredEvidenceKinds":["receipt"],"independentActor":true,"startsEvidenceCycle":false},{"action":"reject","from":["open"],"to":"open","inputFields":["candidateRef","reason"],"requiredEvidenceKinds":["checklist"],"independentActor":false,"startsEvidenceCycle":false},{"action":"close","from":["open"],"to":"closed","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const recruitingRecords:RecordSchema={kind:'workflow-records',record:'Vacancy',
 fields:[{key:'ownerId',label:'Hiring owner (staff name)',kind:'text',max:120,column:true},{key:'retentionDays',label:'Keep candidate data for (days)',kind:'whole',min:1,max:3650,column:true},{key:'description',label:'Role summary',kind:'textarea',required:false}],
 config:[{key:'candidateRefs',label:'Candidates (comma separated names or references)',kind:'list',max:200},{key:'positions',label:'Open positions',kind:'whole',min:1,max:100}]};
type Facts={candidates:Record<string,string>;retentionReviewAt:string};

export class RecruitingStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,recruitingWorkflow,recruitingRecords);}
 protected initialFacts(d:Record<string,unknown>,c:Record<string,unknown>,now:string){
  return {candidates:Object.fromEntries((c.candidateRefs as string[]).map(x=>[x,'applied'])),retentionReviewAt:new Date(stamp(now)+Number(d.retentionDays)*86_400_000).toISOString()};
 }
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action==='close')return i;
  const candidateRef=text(i.candidateRef,120,'invalid_input','The candidate');
  if(action==='advance')return {candidateRef,stage:oneOf(i.stage,['screened','interviewed'],'invalid_input','The stage')};
  if(action==='reject')return {candidateRef,reason:text(i.reason,500,'invalid_input','A reason')};
  return {candidateRef};
 }
 protected onAction(c:ActionContext){
  const f=c.facts as Facts,who=String(c.input.candidateRef),old=f.candidates?.[who];
  if(c.action!=='close'&&old===undefined)bad('invalid_input','This candidate is not on the vacancy.');
  if(c.action==='advance'){if(!(old==='applied'&&c.input.stage==='screened'||old==='screened'&&c.input.stage==='interviewed'))bad('invalid_state','Move a candidate one stage at a time.');f.candidates[who]=String(c.input.stage);}
  if(c.action==='offer'){if(old!=='interviewed')bad('invalid_state','Only an interviewed candidate can get an offer.');f.candidates[who]='offered';}
  if(c.action==='hire'){
   if(old!=='offered')bad('invalid_state','Only a candidate with an offer can be hired.');
   if(Object.values(f.candidates).filter(x=>x==='hired').length>=Number(c.config.positions))bad('invalid_state','All open positions are already filled.');
   f.candidates[who]='hired';
  }
  if(c.action==='reject'){if(old==='hired'||old==='rejected')bad('invalid_state','This candidate is no longer active.');f.candidates[who]='rejected';}
  if(c.action==='close'&&!Object.values(f.candidates).every(x=>x==='hired'||x==='rejected'))bad('invalid_state','Some candidates are still active.');
 }
 protected careRules(view:ReturnType<WorkflowStore['workflowView']>,now:string):CareResult[]{
  const f=view.facts as Facts;
  return [{rule:'retention_review',result:stamp(now)>stamp(f.retentionReviewAt)?'fail':'pass',reason:'candidate_data_retention',detail:{retentionReviewAt:f.retentionReviewAt}}];
 }
}
