/** Shared persisted-state projection. A completed collection is not a launch. */
export type ResearchJobProgress = {status:string;result?:Record<string,unknown>};
export function researchJobState(job?:ResearchJobProgress):string {
  if (!job) return 'not-started';
  if (['partial','completed'].includes(job.status) && job.result?.planStatus==='action-required') return 'planning-blocked';
  return job.status;
}
type Input = {
  confirmed:boolean; requestId?:string; job?:ResearchJobProgress;
  scanId:string; projections:Array<{id:string;state:string;attempts:number;last_error:string}>;
};
export function researchProgress(input:Input) {
  const jobState=researchJobState(input.job);
  const projection=input.projections.find(row=>row.id==='scan-derived:'+input.scanId);
  let state:string=!input.confirmed?'needs-confirmation':jobState;
  if(input.confirmed && !['queued','running','cancelled','superseded'].includes(jobState) && projection) state=projection.state==='failed'?'projection-blocked':'finalizing';
  const descriptions:Record<string,[string,string]>={
    'needs-confirmation':['Confirm the business','Accept the correct listing before collecting business research.'],
    'not-started':['Research has not started','No accepted research job is saved for the current identity.'],
    queued:['Research queued','The saved job is waiting to collect public evidence.'],
    running:['Collecting public evidence','The accepted job is running. Previously saved results remain available.'],
    finalizing:['Evidence saved · finishing the dossier','Derived findings still need to finish. This repair does not require another crawl.'],
    'projection-blocked':['Evidence saved · dossier repair needed','Automatic repair attempts stopped. Review and retry the saved projection without another scan charge.'],
    'planning-blocked':['Evidence saved · planning needs attention','Collection results are retained, but the plan did not finish. Retry the saved research or review its error.'],
    failed:['Research needs attention','The job did not finish. Review the saved error before retrying.'],
    partial:['Partial research saved','Some requested evidence is unavailable. Review the gaps before implementation.'],
    completed:['Public research saved','The requested public research and planning finished. Optional measurements and launch checks remain separate.'],
    cancelled:['Research cancelled','This job will not continue. Review the saved identity before requesting more research.'],
    superseded:['Research identity changed','This job belongs to an earlier identity or revision.'],
  };
  const [title,detail]=descriptions[state]||['Research state needs review','Refresh the saved search before taking another action.'];
  const active=['queued','running','finalizing'].includes(state);
  return {state,title,detail,active,needsAttention:['failed','planning-blocked','projection-blocked'].includes(state),
    requestId:input.requestId||'',canContinue:input.confirmed&&Boolean(input.requestId)&&['queued','running'].includes(jobState),
    canRetry:input.confirmed&&Boolean(input.requestId)&&['failed','planning-blocked'].includes(state),
    canRepair:state==='projection-blocked',canAdvanceProjection:state==='finalizing',projectionId:projection?.id||'',
    canRescan:input.confirmed&&Boolean(input.requestId)&&!active&&!['failed','planning-blocked','projection-blocked'].includes(state)};
}
