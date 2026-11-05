/** Staff feedback: a survey whose results are entered only as aggregates per question (1–5 ratings: sum and number of
 * respondents), never as individual answers, and never for a group smaller than its minimum size. Results are reviewed and
 * closed by people other than the organiser. Any anonymity claim must be checked in the tool that collected the answers.
 * There is no individual scoring. Workflow contract: the kit's capabilities/staff-feedback/workflow.contract.json. */
import type {DatabaseSync} from 'node:sqlite';
import {RecordWorkflowStore,fieldValue,type WorkflowContract,type RecordSchema,type ActionContext,type RecordField} from '../../kernel/node/workflow.ts';
import {bad,whole} from '../../kernel/node/kernel.ts';

export const feedbackWorkflow:WorkflowContract={"id":"staff-feedback","version":1,"mode":"manual-evidence-workflow","initialState":"draft","evidenceReplacementStates":["draft","open","collected","reviewed"],"configFields":["questionRefs"],"actions":[{"action":"open","from":["draft"],"to":"open","inputFields":[],"requiredEvidenceKinds":["document"],"independentActor":false,"startsEvidenceCycle":false},{"action":"record-aggregate","from":["open"],"to":"collected","inputFields":["participants","totals"],"requiredEvidenceKinds":["measurement"],"independentActor":false,"startsEvidenceCycle":false},{"action":"review","from":["collected"],"to":"reviewed","inputFields":[],"requiredEvidenceKinds":["checklist"],"independentActor":true,"startsEvidenceCycle":false},{"action":"close","from":["reviewed"],"to":"closed","inputFields":[],"requiredEvidenceKinds":["approval"],"independentActor":true,"startsEvidenceCycle":false}],"externalEffectsEnabled":false,"providerVerified":false};
export const feedbackRecords:RecordSchema={kind:'workflow-records',record:'Survey',
 fields:[{key:'privacyMode',label:'Answers collected as',kind:'choice',options:['anonymous','identified'],column:true},{key:'minimumGroupSize',label:'Smallest group shown',kind:'whole',min:5,max:1_000_000,column:true},{key:'collectedWith',label:'Collected with (tool or method)',kind:'text',max:200,required:false}],
 config:[{key:'questionRefs',label:'Question codes (comma separated)',kind:'list',max:100,hint:'workload, tools, team'}]};
const totals:RecordField={key:'totals',label:'Totals',kind:'rows',max:100,columns:[{key:'questionId',label:'Question',kind:'text',max:120},{key:'sum',label:'Sum of ratings',kind:'whole',min:0,max:5_000_000},{key:'respondents',label:'Respondents',kind:'whole',min:1,max:1_000_000}]};

export class StaffFeedbackStore extends RecordWorkflowStore {
 constructor(db:DatabaseSync,tenant:string){super(db,tenant,feedbackWorkflow,feedbackRecords);}
 protected initialFacts(){return {collectionMode:'aggregate-only',anonymityClaim:'No individual responses are accepted; the collecting tool must be reviewed separately.'};}
 protected validateInput(action:string,i:Record<string,unknown>){
  if(action!=='record-aggregate')return i;
  return {participants:whole(i.participants,1,1_000_000,'invalid_input','The number of participants'),totals:fieldValue(totals,i.totals,'invalid_input')};
 }
 protected onAction(c:ActionContext){
  if(c.action!=='record-aggregate')return;
  const r=this.record(c.recordId),min=Number(r.data.minimumGroupSize),qs=c.config.questionRefs as string[],t=c.input.totals as {questionId:string;sum:number;respondents:number}[],n=Number(c.input.participants);
  if(n<min)bad('invalid_input','The group is smaller than the minimum size, so its results are not shown.');
  if(t.length!==qs.length||t.some(x=>!qs.includes(x.questionId)))bad('invalid_input','Give one total for every question of the survey.');
  for(const x of t){
   if(x.respondents<min||x.respondents>n)bad('invalid_input','A question has fewer respondents than the minimum group size, or more than took part.');
   if(x.sum<x.respondents||x.sum>5*x.respondents)bad('invalid_input','A total is outside the 1–5 rating range.');
  }
  c.facts.aggregate={participants:n,totals:t.map(x=>({...x,averageHundredths:Math.round(x.sum*100/x.respondents)}))};
 }
}
