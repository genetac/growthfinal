'use client';
import {useCallback,useEffect,useState} from 'react';

type Period={clicks:number|null;impressions:number|null;position:number|null;periods:string[]};
type Outcome={id:string;verdict:string;note:string;at:string;scoringVersion:string;predictedScore:number|null;window:{baselineStart:string;baselineEnd:string;afterStart:string;afterEnd:string};
 metrics:{site:{baseline:Period;after:Period};phrases:{baseline:Period;after:Period;matched:string[];note:string};serp:{baselinePosition:number|null;afterPosition:number|null};limits:string[]}};
type Group={n:number;improved:number;noChange:number;worse:number;rate:number|null;enough:boolean};
type VersionReport={scoringVersion:string;overall:Group;bands:Record<'high'|'mid'|'low',Group>;byActionType:Record<string,Group>;byCategory:Record<string,Group>;byCity:Record<string,Group>;components:Record<string,{separation:number|null;improved:{mean:number|null;n:number};notImproved:{mean:number|null;n:number}}>};
type Report={conclusive:number;pendingOrInconclusive:number;minOutcomes:number;note:string;versions:VersionReport[]};
type WsVersion={id:string;status:string;weights:Record<string,number>;basedOn:string;note:string;proposedBy:string;reason:string|null};
type Versions={active:string;builtIn:{id:string;status:string;weights:Record<string,number>}[];workspace:WsVersion[]};
const n=(x:number|null|undefined)=>x===null||x===undefined?'—':String(x);
const day=(s:string)=>s.slice(0,10);
async function post(body:Record<string,unknown>){const r=await fetch('/api/decision-outcomes',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),j=await r.json() as Record<string,unknown>&{error?:string};if(!r.ok)throw new Error(j.error||'Failed');return j;}

/** Measurement of one decision (phase F): opens the window, records observed outcomes. Shown for completed and measuring decisions. */
export function DecisionOutcomes({id,state,revision,onChange}:{id:string;state:string;revision:number;onChange:()=>void}){
 const [items,setItems]=useState<Outcome[]>([]),[err,setErr]=useState(''),[days,setDays]=useState('56'),[lag,setLag]=useState('14');
 const load=useCallback(async()=>{const r=await fetch('/api/decision-outcomes?'+new URLSearchParams({id})),j=await r.json() as {outcomes?:Outcome[];error?:string};if(!r.ok)throw new Error(j.error||'Unavailable');return j.outcomes||[];},[id]);
 useEffect(()=>{let live=true;load().then(x=>{if(live)setItems(x);}).catch(e=>{if(live)setErr(e instanceof Error?e.message:'Unavailable');});return()=>{live=false;};},[load]);
 const run=async(body:Record<string,unknown>)=>{setErr('');try{await post(body);setItems(await load());onChange();}catch(e){setErr(e instanceof Error?e.message:'Failed');}};
 if(!['completed','measuring'].includes(state))return null;
 return <details open><summary>Outcome{items.length?` (${items.at(-1)!.verdict.replace('_',' ')})`:''}</summary>
  <p className="am-note">Compares a period before completion with an equally long period after it, from synced Search Console data and archived result pages. Nothing is fetched here. A change is observed, not attributed to this decision.</p>
  {state==='completed'&&<p><label>Days per period<input size={4} value={days} onChange={e=>setDays(e.target.value)}/></label> <label>Wait before measuring (days)<input size={4} value={lag} onChange={e=>setLag(e.target.value)}/></label> <button type="button" className="cui-secondary" onClick={()=>void run({action:'measure',id,revision,days:Number(days),lagDays:Number(lag)})}>Start measuring</button></p>}
  {state==='measuring'&&<p><button type="button" className="cui-secondary" onClick={()=>void run({action:'outcome',id})}>Record outcome now</button></p>}
  {items.slice().reverse().map(o=><div key={o.id}><p><strong>{o.verdict.replace('_',' ')}</strong> · {o.note} <small>({day(o.at)}; predicted {n(o.predictedScore)} with {o.scoringVersion})</small></p>
   <table><thead><tr><th></th><th>Before {day(o.window.baselineStart)}–{day(o.window.baselineEnd)}</th><th>After {day(o.window.afterStart)}–{day(o.window.afterEnd)}</th></tr></thead><tbody>
    <tr><td>Phrase clicks</td><td>{n(o.metrics.phrases.baseline.clicks)}</td><td>{n(o.metrics.phrases.after.clicks)}</td></tr>
    <tr><td>Phrase position</td><td>{n(o.metrics.phrases.baseline.position)}</td><td>{n(o.metrics.phrases.after.position)}</td></tr>
    <tr><td>Archived best position</td><td>{n(o.metrics.serp.baselinePosition)}</td><td>{n(o.metrics.serp.afterPosition)}</td></tr>
    <tr><td>Site clicks</td><td>{n(o.metrics.site.baseline.clicks)}</td><td>{n(o.metrics.site.after.clicks)}</td></tr>
   </tbody></table><ul className="am-note">{o.metrics.limits.map(l=><li key={l}>{l}</li>)}</ul></div>)}
  {err&&<p role="alert">{err}</p>}
 </details>;
}

/** Calibration report and scoring versions (phase F). A proposed version only becomes active when approved. */
export function CalibrationPanel(){
 const [data,setData]=useState<{report:Report;versions:Versions}|null>(null),[err,setErr]=useState(''),[note,setNote]=useState(''),[reason,setReason]=useState('');
 const load=useCallback(async()=>{const r=await fetch('/api/decision-outcomes?report=1'),j=await r.json() as {report?:Report;versions?:Versions;error?:string};if(!r.ok)throw new Error(j.error||'Unavailable');return {report:j.report!,versions:j.versions!};},[]);
 useEffect(()=>{let live=true;load().then(x=>{if(live)setData(x);}).catch(e=>{if(live)setErr(e instanceof Error?e.message:'Unavailable');});return()=>{live=false;};},[load]);
 const run=async(body:Record<string,unknown>)=>{setErr('');try{await post(body);setData(await load());}catch(e){setErr(e instanceof Error?e.message:'Failed');}};
 const g=(x:Group)=>x.n?`${x.improved}/${x.n} improved${x.enough?'':' (not enough outcomes)'}`:'none';
 return <details><summary>Calibration: did higher scores go with better outcomes?</summary>
  {data&&<><p className="am-note">{data.report.note} {data.report.conclusive} conclusive outcomes; {data.report.pendingOrInconclusive} decisions still too early or without data. Groups need at least {data.report.minOutcomes} outcomes.</p>
   {data.report.versions.map(v=><div key={v.scoringVersion}><h4>{v.scoringVersion}: {g(v.overall)}</h4>
    <p>Score 70+: {g(v.bands.high)} · 40–69: {g(v.bands.mid)} · below 40: {g(v.bands.low)}</p>
    <p>{[...Object.entries(v.byActionType),...Object.entries(v.byCategory),...Object.entries(v.byCity)].map(([k,x])=>`${k}: ${g(x)}`).join(' · ')}</p>
    <ul>{Object.entries(v.components).map(([k,c])=><li key={k}>{k}: improved {n(c.improved.mean)} vs not {n(c.notImproved.mean)}{c.separation===null?'':` (separation ${c.separation})`}</li>)}</ul></div>)}
   <p>Active scoring version: <strong>{data.versions.active}</strong></p>
   <ul>{data.versions.workspace.map(w=><li key={w.id}>{w.id} · {w.status} · based on {w.basedOn} · {Object.entries(w.weights).map(([k,x])=>`${k} ${x}`).join(', ')} — {w.note}{w.reason?` (${w.reason})`:''}
    {w.status==='proposed'&&<> <button type="button" className="cui-primary" onClick={()=>void run({action:'decide-version',id:w.id,approve:true,reason})}>Approve</button> <button type="button" className="cui-secondary" onClick={()=>void run({action:'decide-version',id:w.id,approve:false,reason})}>Reject</button></>}</li>)}</ul>
   <p><label>Reason / note<input size={50} value={note} onChange={e=>{setNote(e.target.value);setReason(e.target.value);}}/></label> <button type="button" className="cui-secondary" onClick={()=>void run({action:'propose-version',note})}>Propose weights from this report</button></p></>}
  {err&&<p role="alert">{err}</p>}
 </details>;
}
