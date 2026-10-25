'use client';
import { useEffect, useRef, useState } from 'react';
import type { UnifiedDossier as Dossier } from '@/lib/unified-dossier';
import { DossierView } from './dossier/dossier-view';

export function UnifiedDossier({ businessId }: { businessId: string }) {
  const [data, setData] = useState<Dossier | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [analysisBusy, setAnalysisBusy] = useState(''), [analysisMessage, setAnalysisMessage] = useState(''), [analysisError, setAnalysisError] = useState('');
  const advancing=useRef(new Set<string>());
  async function analyze(operation: string) {
    if (!data || analysisBusy || !data.permissions.canApprove) return;
    setAnalysisBusy(operation); setAnalysisMessage(''); setAnalysisError('');
    try {
      const response = await fetch('/api/unified-dossier', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ businessId, operation, evidenceHash: data.evidenceHash, compilerRunId: data.compilerRunId,projectionId:data.progress.projectionId }), signal: AbortSignal.timeout(210000) });
      const result = await response.json() as { status?: string; error?: string };
      if (!response.ok) throw Error(result.error || 'Analysis was not completed.');
      setAnalysisMessage(operation==='repair-projection'?'Saved dossier projection repaired. No new source collection was requested.':result.status === 'already-running-or-saved' ? 'This analysis is already running or saved. Refresh the dossier to read its result.' : 'Analysis saved to this dossier.'); setRevision(value => value + 1);
    } catch (cause) { setAnalysisError(cause instanceof Error ? cause.message : 'Analysis failed.'); }
    finally { setAnalysisBusy(''); }
  }
  async function retryResearch() {
    const current=data?.research[0];if(!current||analysisBusy)return;
    setAnalysisBusy('retry-research');setAnalysisError('');setAnalysisMessage('');
    try{const response=await fetch('/api/research-requests',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operation:'retry',requestId:current.id,revision:current.revision}),signal:AbortSignal.timeout(20000)});const value=await response.json() as {error?:string;request?:{id:string}};if(!response.ok||value.request?.id!==current.id)throw Error(value.error||'The saved research retry was not acknowledged.');setAnalysisMessage('Saved research queued for retry. Previous evidence remains available.');setRevision(value=>value+1);}catch(cause){setAnalysisError(cause instanceof Error?cause.message:'Retry failed.');}finally{setAnalysisBusy('');}
  }
  async function rescan(maps=false) {
    const current = data?.research[0]; if (!current || analysisBusy) return;
    setAnalysisBusy(maps?'rescan-maps':'rescan'); setAnalysisError(''); setAnalysisMessage('');
    try {
      const response = await fetch('/api/research-requests', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({operation:maps?'refresh-maps':'refresh-public',requestId:current.id,revision:current.revision}),signal:AbortSignal.timeout(maps?120000:20000) });
      const result = await response.json() as {error?:string};if(!response.ok)throw Error(result.error || 'Fresh research could not be queued.');setAnalysisMessage('Fresh public research queued. This dossier refreshes as the job runs.');setRevision(value=>value+1);
    }catch(cause){setAnalysisError(cause instanceof Error?cause.message:'Re-scan failed.');}finally{setAnalysisBusy('');}
  }
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/unified-dossier?businessId=' + encodeURIComponent(businessId), { cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]) })
      .then(async response => { const payload = await response.json() as Dossier & { error?: string }; if (!response.ok) throw Error(payload.error || 'Dossier could not be loaded.'); return payload as Dossier; })
      .then(payload => { if (!controller.signal.aborted) {setData(payload);setError('');} })
      .catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Dossier unavailable.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [businessId, revision]);
  // Continue only a previously accepted, confirmed public job. The server's
  // lease arbitrates concurrent tabs; merely reading a dossier starts no work.
  const acceptedRequest=data?.businessId===businessId&&data.progress.canContinue?data.progress.requestId:'';
  const acceptedProjection=data?.businessId===businessId&&data.progress.canAdvanceProjection?data.progress.projectionId:'';
  useEffect(()=>{
    const key=acceptedRequest?'request:'+acceptedRequest:acceptedProjection?'projection:'+acceptedProjection:'';
    if(!key)return;let disposed=false;
    const advance=async()=>{if(advancing.current.has(key))return;advancing.current.add(key);
      try{const response=await fetch(acceptedRequest?'/api/research-requests':'/api/unified-dossier',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(acceptedRequest?{operation:'run',requestId:acceptedRequest}:{operation:'continue-projection',businessId,projectionId:acceptedProjection}),signal:AbortSignal.timeout(330000)});const result=await response.json() as {error?:string};if(!response.ok)throw Error(result.error||'Saved research could not advance.');if(!disposed)setRevision(value=>value+1);}
      catch(cause){if(!disposed)setAnalysisError(cause instanceof Error?cause.message:'Research needs attention.');}
      finally{advancing.current.delete(key);}
    };
    void advance();const timer=setInterval(()=>void advance(),15000);return()=>{disposed=true;clearInterval(timer);};
  },[acceptedRequest,acceptedProjection,businessId]);
  useEffect(() => { if(!data || !data.progress.active)return;const timer=setInterval(()=>setRevision(value=>value+1),5000);return()=>clearInterval(timer); },[businessId,data?.progress.active]);
  if (!data||data.businessId!==businessId) return <section className="dossier-workbench dw-loading" aria-live="polite"><span className="dw-loading-mark"/><h2>Opening your business dossier</h2><p role={error ? 'alert' : undefined}>{error || 'Reading saved research, sources and plans…'}</p><button type="button" className="dw-button dw-secondary" disabled={loading} onClick={()=>setRevision(value=>value+1)}>{loading?'Loading…':'Try again'}</button></section>;
  return <DossierView key={businessId} data={data} loading={loading} busy={analysisBusy} error={error || analysisError} message={analysisMessage} onRefresh={()=>setRevision(value=>value+1)} onRescan={()=>void rescan()} onMapsRefresh={()=>void rescan(true)} onAnalyze={operation=>void analyze(operation)} onRetryResearch={()=>void retryResearch()}/>;
}
