'use client';
import {useCallback,useEffect,useState} from 'react';

type Item={id:string;title:string;actionType:string;state:string;version:number;approvedVersion:number|null;score:number|null;confidence:string|null;risk:string|null;provisional:boolean;coverage:number|null;evidenceObservedAt:string|null;updatedAt:string};
type Comp={value:number|null;reason:string};
type Score={id:string;version:number;scoringVersion:string;weights:Record<string,number>;components:Record<string,Comp>;score:number|null;coverage:number;provisional:boolean;confidence:string;risk:string;riskReasons:string[];by:string;at:string;inputs:{keywords:{keyword:string;searchVolume:number|null;observedAt:string}[]}};
type Decision={id:string;state:string;version:number;revision:number;actionType:string;title:string;approvedVersion:number|null;content:{target:string;phrases:string[];proposal:string;assumptions:string[];channel:string}|null;latestScore:Score|null;moves:string[];events:{version:number;kind:string;from:string;to:string;actor:string;reason:string;at:string;detail:Record<string,unknown>}[];receipts:{key:string;status:string;externalRef:string;at:string}[]};
const LABEL:Record<string,string>={demand:'Demand',commercialFit:'Commercial fit',achievability:'Achievability',margin:'Margin potential',trend:'Trend',strategicFit:'Strategic fit'};
const v=(x:number|null|undefined)=>x===null||x===undefined?'unknown':String(x);

async function call(body:Record<string,unknown>){const r=await fetch('/api/growth-decisions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),j=await r.json() as {decision?:Decision;error?:string;whatIf?:{before:number|null;after:number|null;delta:number|null}};if(!r.ok)throw new Error(j.error||'Failed');return j;}

/** Opportunity Inbox (Growth Decisions phase D): proposals with score, confidence, risk and history; approval per version. */
export function DecisionInbox({businessId}:{businessId:string}){
 const [items,setItems]=useState<Item[]>([]),[open,setOpen]=useState<Decision|null>(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false);
 const [form,setForm]=useState({title:'',actionType:'page',target:'',phrases:'',proposal:''});
 const fetchInbox=useCallback(async()=>{const r=await fetch('/api/growth-decisions?'+new URLSearchParams({businessId})),j=await r.json() as {inbox?:Item[];error?:string};if(!r.ok)throw new Error(j.error||'Unavailable');return j.inbox||[];},[businessId]);
 useEffect(()=>{let live=true;fetchInbox().then(x=>{if(live)setItems(x);}).catch(e=>{if(live)setErr(e instanceof Error?e.message:'Unavailable');});return()=>{live=false;};},[fetchInbox]);
 const reload=async(d?:Decision)=>{setItems(await fetchInbox());if(d)setOpen(d);};
 const act=async(body:Record<string,unknown>)=>{setBusy(true);setErr('');try{const j=await call(body);await reload(j.decision);return j;}catch(e){setErr(e instanceof Error?e.message:'Failed');}finally{setBusy(false);}};
 const show=async(id:string)=>{const r=await fetch('/api/growth-decisions?'+new URLSearchParams({id})),j=await r.json() as {decision?:Decision;error?:string};if(r.ok)setOpen(j.decision||null);else setErr(j.error||'Failed');};
 return <section className="cui-view"><p className="cui-eyebrow">OPPORTUNITY INBOX</p><h3>Growth decisions</h3>
  <p className="am-note">Each proposal keeps its evidence, score (with the scoring version), confidence, risk and history. Approval covers one exact version; a later change goes back to review. Unknown inputs stay unknown and make the score provisional.</p>
  <table><thead><tr><th>Decision</th><th>Action</th><th>Score</th><th>Confidence</th><th>Risk</th><th>Evidence from</th><th>State</th></tr></thead><tbody>{items.map(i=><tr key={i.id}><td><button type="button" className="pa-more" onClick={()=>void show(i.id)}>{i.title}</button></td><td>{i.actionType}</td><td>{v(i.score)}{i.provisional?' (provisional)':''}</td><td>{i.confidence||'—'}</td><td>{i.risk||'—'}</td><td>{i.evidenceObservedAt?i.evidenceObservedAt.slice(0,10):'—'}</td><td>{i.state} · v{i.version}{i.approvedVersion?` (approved v${i.approvedVersion})`:''}</td></tr>)}</tbody></table>
  {!items.length&&<p className="am-note">No decisions yet.</p>}
  <details><summary>New decision</summary>
   <p><label>Title<input value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/></label> <label>Action<select value={form.actionType} onChange={e=>setForm({...form,actionType:e.target.value})}>{['page','listing','content','design','outreach','other'].map(a=><option key={a}>{a}</option>)}</select></label></p>
   <p><label>Opportunity (customer intent)<input size={60} value={form.target} onChange={e=>setForm({...form,target:e.target.value})}/></label></p>
   <p><label>Search phrases (one per line)<textarea rows={3} cols={50} value={form.phrases} onChange={e=>setForm({...form,phrases:e.target.value})}/></label></p>
   <p><label>What would be done<textarea rows={3} cols={60} value={form.proposal} onChange={e=>setForm({...form,proposal:e.target.value})}/></label></p>
   <button type="button" className="cui-secondary" disabled={busy} onClick={()=>void act({action:'create',businessId,actionType:form.actionType,title:form.title,content:{target:form.target,phrases:form.phrases.split('\n'),proposal:form.proposal,assumptions:[],channel:''}})}>Create draft</button>
  </details>
  {open&&<DecisionDetail d={open} busy={busy} act={act}/>}
  {err&&<p role="alert">{err}</p>}
 </section>;
}

function DecisionDetail({d,busy,act}:{d:Decision;busy:boolean;act:(b:Record<string,unknown>)=>Promise<unknown>}){
 const [op,setOp]=useState({offers:'unknown',margin:'',strategicFit:'',riskKind:'',riskLevel:'review',riskNote:''}),[reason,setReason]=useState(''),[permitted,setPermitted]=useState(''),[ref,setRef]=useState('');
 const s=d.latestScore,base={id:d.id,revision:d.revision};
 const execKey=d.receipts.find(r=>r.status==='started')?.key;
 return <article className="ev-draft"><h4>{d.title} · {d.state} · version {d.version}</h4>
  {d.content&&<p><small>{d.content.target} · phrases: {d.content.phrases.join(', ')||'none'}</small><br/>{d.content.proposal}</p>}
  {s?<><p><strong>Score {v(s.score)}</strong>{s.provisional?` (provisional: ${s.coverage}% of the weight known)`:''} · confidence {s.confidence} · risk {s.risk} · {s.scoringVersion}</p>
   <ul>{Object.entries(s.components).map(([k,c])=><li key={k}>{LABEL[k]||k} ({s.weights[k]}%): {v(c.value)} — {c.reason}</li>)}</ul>
   {s.riskReasons.length>0&&<ul className="am-note">{s.riskReasons.map(r=><li key={r}>{r}</li>)}</ul>}</>:<p className="am-note">Not scored yet.</p>}
  <details><summary>Score this version</summary>
   <p><label>Business offers this<select value={op.offers} onChange={e=>setOp({...op,offers:e.target.value})}><option value="unknown">unknown</option><option value="yes">yes</option><option value="no">no</option></select></label> <label>Margin 0-100 (assumption)<input size={4} value={op.margin} onChange={e=>setOp({...op,margin:e.target.value})}/></label> <label>Strategic fit 0-100<input size={4} value={op.strategicFit} onChange={e=>setOp({...op,strategicFit:e.target.value})}/></label></p>
   <p><label>Risk<select value={op.riskKind} onChange={e=>setOp({...op,riskKind:e.target.value})}><option value="">none</option>{['trademark','claims','privacy','policy','other'].map(k=><option key={k}>{k}</option>)}</select></label> <select value={op.riskLevel} onChange={e=>setOp({...op,riskLevel:e.target.value})}><option value="review">needs review</option><option value="block">blocks</option></select> <input placeholder="note" value={op.riskNote} onChange={e=>setOp({...op,riskNote:e.target.value})}/></p>
   <button type="button" className="cui-secondary" disabled={busy} onClick={()=>void act({action:'score',...base,operator:{offers:op.offers,margin:op.margin,strategicFit:op.strategicFit,marginIsAssumption:true,riskFlags:op.riskKind?[{kind:op.riskKind,level:op.riskLevel,note:op.riskNote}]:[]}})}>Score from the archive</button>
  </details>
  <p><label>Reason<input size={50} value={reason} onChange={e=>setReason(e.target.value)}/></label> {d.moves.map(m=><button key={m} type="button" className="cui-secondary" disabled={busy} onClick={()=>void act({action:'transition',...base,to:m,reason})}>→ {m.replace('_',' ')}</button>)}</p>
  {d.state==='in_review'&&<p><label>Approved action<input size={50} value={permitted} onChange={e=>setPermitted(e.target.value)}/></label> <button type="button" className="cui-primary" disabled={busy} onClick={()=>void act({action:'approve',...base,version:d.version,reason,permittedAction:permitted})}>Approve version {d.version}</button></p>}
  {d.state==='approved'&&<p><button type="button" className="cui-primary" disabled={busy} onClick={()=>void act({action:'execute',id:d.id,idempotencyKey:'exec:'+d.id.slice(0,8)+':v'+d.version})}>Start the approved action</button></p>}
  {d.state==='executing'&&execKey&&<p><label>Published URL or reference<input size={50} value={ref} onChange={e=>setRef(e.target.value)}/></label> <button type="button" className="cui-primary" disabled={busy} onClick={()=>void act({action:'complete',id:d.id,idempotencyKey:execKey,ok:true,externalRef:ref})}>Done</button> <button type="button" className="cui-secondary" disabled={busy} onClick={()=>void act({action:'complete',id:d.id,idempotencyKey:execKey,ok:false,error:reason||'Failed'})}>Failed</button></p>}
  <details><summary>History</summary><ul>{d.events.map((e,i)=><li key={i}>{e.at.slice(0,16).replace('T',' ')} · v{e.version} · {e.kind} {e.from&&e.from!==e.to?`${e.from} → ${e.to}`:e.to} · {e.actor}{e.reason?` — ${e.reason}`:''}{e.kind==='approval'?` · approved: ${String(e.detail.permittedAction)}${e.detail.selfApproved?' (approved by the version author)':''}`:''}</li>)}</ul></details>
 </article>;
}
