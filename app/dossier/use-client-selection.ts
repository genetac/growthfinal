'use client';
import {useCallback,useEffect,useState} from 'react';
import {validatePresentationSelection,type ClientPresentationSelection} from '@/lib/client-presentation';
type SelectionResponse={error?:string;proposal?:{selection:unknown;revision:number}|null};
export function useClientSelection(businessId:string,initial:ClientPresentationSelection){
  const [selection,setSelection]=useState(initial),[baseline,setBaseline]=useState(''),[revision,setRevision]=useState(0),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(''),[conflict,setConflict]=useState(false),[loaded,setLoaded]=useState(false);
  const serialized=JSON.stringify(validatePresentationSelection(selection)),dirty=loaded&&serialized!==baseline;
  const load=useCallback(async(signal?:AbortSignal)=>{await Promise.resolve();if(signal?.aborted)return;setLoading(true);setError('');try{
    const response=await fetch('/api/client-presentation?'+new URLSearchParams({businessId}),{signal,cache:'no-store'}),body=await response.json() as SelectionResponse;if(!response.ok)throw Error(body.error||'Saved selection could not be read.');if(signal?.aborted)return;
    const next=validatePresentationSelection(body.proposal?.selection||initial);setSelection(next);setBaseline(JSON.stringify(next));setRevision(body.proposal?.revision||0);setLoaded(true);setConflict(false);
  }catch(cause){if(!signal?.aborted)setError(cause instanceof Error?cause.message:'Selection unavailable.');}finally{if(!signal?.aborted)setLoading(false);}},[businessId]); // initial belongs to this business; refreshes must not reset it.
  useEffect(()=>{const controller=new AbortController(),timer=setTimeout(()=>void load(controller.signal),0);return()=>{clearTimeout(timer);controller.abort();};},[load]);
  async function save(){if(!loaded||conflict||saving||(!dirty&&revision>0))return;setSaving(true);setError('');const requested=validatePresentationSelection(selection);try{
    const response=await fetch('/api/client-presentation',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({businessId,selection:requested,revision})}),body=await response.json() as SelectionResponse;if(!response.ok){if(response.status===409)setConflict(true);throw Error(body.error||'Selection could not be saved.');}if(!body.proposal)throw Error('Saved selection was not returned.');
    setRevision(body.proposal.revision);setBaseline(JSON.stringify(validatePresentationSelection(body.proposal.selection)));
  }catch(cause){setError(cause instanceof Error?cause.message:'Selection could not be saved.');}finally{setSaving(false);}}
  return {selection,setSelection,revision,loading,saving,dirty,error,conflict,canSave:loaded&&!loading&&!saving&&!conflict&&(dirty||revision===0),save,reload:()=>void load()};
}
