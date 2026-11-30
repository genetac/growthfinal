'use client';
import {useCallback,useEffect,useState} from 'react';
import type {BusinessCaseView} from '@/lib/business-case';
import {caseStageTargets,type CaseStage,type CaseStageState} from '@/lib/business-case-model';
import {CASE_CHANGED_EVENT,businessCaseCommand,fetchBusinessCase} from './business-case-client';

export type CaseStepView=typeof caseStageTargets[CaseStage]['view'];
const stateLabel:Record<CaseStageState,string>={done:'Done','needs-you':'Needs you',running:'Running',stale:'Stale · redo','not-started':'Not started'};

/**
 * The Business Case bar: the persisted state of one business across
 * Discover → Confirm → Research → Assess → Propose → Build, one Next step and
 * the reason for it. Every state comes from saved records (/api/business-cases).
 */
export function CaseBar({businessId,onStep}:{businessId:string;onStep:(view:CaseStepView)=>void}){
  const [view,setView]=useState<BusinessCaseView|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const load=useCallback(async(signal?:AbortSignal)=>{
    try{setView(await fetchBusinessCase(businessId,signal));setError('');}
    catch(err){if((err as Error).name!=='AbortError')setError((err as Error).message);}
  },[businessId]);
  useEffect(()=>{
    const controller=new AbortController();
    queueMicrotask(()=>{if(!controller.signal.aborted)void load(controller.signal);});
    const changed=(event:Event)=>{const detail=(event as CustomEvent<{businessId:string}>).detail;if(detail?.businessId===businessId)void load();};
    window.addEventListener(CASE_CHANGED_EVENT,changed);
    return()=>{controller.abort();window.removeEventListener(CASE_CHANGED_EVENT,changed);};
  },[businessId,load]);
  async function run(body:Record<string,unknown>){
    setBusy(true);
    try{setView(await businessCaseCommand(body));setError('');}catch(err){setError((err as Error).message);void load();}finally{setBusy(false);}
  }
  if(error&&!view)return <section className="cb-bar is-error" role="status"><small>BUSINESS CASE</small><p>{error}</p></section>;
  if(!view)return <section className="cb-bar is-loading" aria-busy="true"><small>BUSINESS CASE</small><p>Loading the case…</p></section>;
  const assess=view.stages.find(row=>row.id==='assess');
  return <section className="cb-bar" aria-label={'Business case for '+view.business.name}>
    <header><div><small>BUSINESS CASE</small><strong>{view.business.name}</strong><span>{[view.business.category,view.business.city].filter(Boolean).join(' · ')}</span></div>
      <span className="cb-revision">{view.case?`Saved · revision ${view.case.revision}`:'Not opened yet'}</span></header>
    <ol className="cb-steps">{view.stages.map((stage,index)=><li key={stage.id} className={'is-'+stage.state} aria-current={view.current===stage.id?'step':undefined}>
      <button type="button" onClick={()=>onStep(caseStageTargets[stage.id].view)} title={stage.why}><b>{stage.state==='done'?'✓':index+1}</b><span>{stage.title}<small>{stateLabel[stage.state]}</small></span></button>
    </li>)}</ol>
    <div className="cb-next">
      {view.next?<p><strong>Next · {view.next.label}.</strong> {view.next.why}</p>:<p><strong>Every step has a current record.</strong> Builds are recorded in a later milestone.</p>}
      <div>
        {!view.case&&view.canOperate&&<button type="button" className="cui-secondary" disabled={busy} onClick={()=>void run({command:'open',businessId})}>Open case</button>}
        {view.case&&view.canOperate&&assess&&assess.state==='needs-you'&&view.identityConfirmed&&<button type="button" className="cui-secondary" disabled={busy} onClick={()=>void run({command:'save-selection',businessId,revision:view.case!.revision,selection:view.case!.selection,runtime:view.case!.runtime,direction:'details-only'})}>No website · details only</button>}
        {view.next&&<button type="button" className="cui-primary" onClick={()=>onStep(view.next!.view)}>{view.next.label} ↗</button>}
      </div>
    </div>
    {error&&<p className="cb-error" role="alert">{error}</p>}
  </section>;
}
