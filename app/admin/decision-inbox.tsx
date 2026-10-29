'use client';
import {useCallback,useEffect,useState} from 'react';
import {CalibrationPanel,DecisionOutcomes} from './decision-outcomes-panel';
import {LinkProspects,MarketplaceListings} from './link-prospects-panel';

type Item={id:string;title:string;actionType:string;state:string;version:number;approvedVersion:number|null;score:number|null;confidence:string|null;risk:string|null;provisional:boolean;coverage:number|null;evidenceObservedAt:string|null;updatedAt:string};
type Comp={value:number|null;reason:string};
type Score={id:string;version:number;scoringVersion:string;weights:Record<string,number>;components:Record<string,Comp>;score:number|null;coverage:number;provisional:boolean;confidence:string;risk:string;riskReasons:string[];by:string;at:string;inputs:{keywords:{keyword:string;searchVolume:number|null;observedAt:string}[]}};
type Decision={id:string;state:string;version:number;revision:number;actionType:string;title:string;approvedVersion:number|null;content:{target:string;phrases:string[];proposal:string;assumptions:string[];channel:string}|null;latestScore:Score|null;moves:string[];events:{version:number;kind:string;from:string;to:string;actor:string;reason:string;at:string;detail:Record<string,unknown>}[];receipts:{key:string;status:string;externalRef:string;at:string}[]};
type Qa={status:string;checks:{check:string;result:string;detail:string}[];boundary:string};
type BriefView={briefVersion:number;decisionVersion:number;brief:{primaryPhrase:string|null;secondaryPhrases:string[];structure:{part:string;guidance:string}[];claimsToVerify:string[];limitations:string[];competitorsObserved:{domain:string;position:number|null}[];sources:{kind:string;subject:string;capturedAt:string}[]};qa:Qa}|null;
type Cluster={key:string;label:string;intent:string|null;representative:string;phrases:{keyword:string;searchVolume:number|null}[];totalVolume:number|null;unknownVolume:number;flags:string[];why:string};
type ClusterSet={id:string;algorithm:string;clusters:Cluster[];reason:string;at:string};
const LABEL:Record<string,string>={demand:'Demand',commercialFit:'Commercial fit',achievability:'Achievability',margin:'Margin potential',trend:'Trend',strategicFit:'Strategic fit'};
const v=(x:number|null|undefined)=>x===null||x===undefined?'unknown':String(x);

async function call(body:Record<string,unknown>){const r=await fetch('/api/growth-decisions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),j=await r.json() as {decision?:Decision;error?:string;whatIf?:{before:number|null;after:number|null;delta:number|null}};if(!r.ok)throw new Error(j.error||'Failed');return j;}

/** Opportunity Inbox (Growth Decisions phase D): proposals with score, confidence, risk and history; approval per version. */
export function DecisionInbox({businessId}:{businessId:string}){
 const [items,setItems]=useState<Item[]>([]),[open,setOpen]=useState<Decision|null>(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false);
 const [form,setForm]=useState({title:'',actionType:'page',target:'',phrases:'',proposal:''});
 const fetchInbox=useCallback(async()=>{const r=await fetch('/api/growth-decisions?'+new URLSearchParams({businessId})),j=await r.json() as {inbox?:Item[];error?:string};if(!r.ok)throw new Error(j.error||'Unavailable');return j.inbox||[];},[businessId]);
 useEffect(()=>{let live=true;fetchInbox().then(x=>{if(live)setItems(x);}).catch(e=>{if(live)setErr(e instanceof Error?e.message:'Unavailable');});return()=>{live=false;};},[fetchInbox]);
 const reload=async(d?:Decision)=>{setItems(await fetchInbox());if(d)await show(d.id);};
 const act=async(body:Record<string,unknown>)=>{setBusy(true);setErr('');try{const j=await call(body);await reload(j.decision);return j;}catch(e){setErr(e instanceof Error?e.message:'Failed');}finally{setBusy(false);}};
 const [brief,setBrief]=useState<BriefView>(null);
 const show=async(id:string)=>{const r=await fetch('/api/growth-decisions?'+new URLSearchParams({id})),j=await r.json() as {decision?:Decision;brief?:BriefView;error?:string};if(r.ok){setOpen(j.decision||null);setBrief(j.brief??null);}else setErr(j.error||'Failed');};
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
  <Clusters businessId={businessId} onCreate={(c)=>void act({action:'create',businessId,actionType:'page',title:c.label,clusterId:c.key,content:{target:`People searching for “${c.label}”`,phrases:c.phrases.map(p=>p.keyword),proposal:'',assumptions:[],channel:'website'}})}/>
  {open&&<DecisionDetail d={open} brief={brief} busy={busy} act={act}/>}
  {open&&<DecisionOutcomes key={open.id+':'+open.revision} id={open.id} state={open.state} revision={open.revision} onChange={()=>void reload(open)}/>}
  <CalibrationPanel/>
  <LinkProspects businessId={businessId}/>
  <MarketplaceListings businessId={businessId}/>
  {err&&<p role="alert">{err}</p>}
 </section>;
}

function Clusters({businessId,onCreate}:{businessId:string;onCreate:(c:Cluster)=>void}){
 const [set,setSet]=useState<ClusterSet|null>(null),[msg,setMsg]=useState('');
 const build=async()=>{setMsg('');const r=await fetch('/api/keyword-clusters',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'build',businessId})}),j=await r.json() as {set?:ClusterSet&{createdAt?:string};error?:string};if(!r.ok){setMsg(j.error||'Failed');return;}setSet(j.set?{...j.set,algorithm:'clusters-v1',reason:'',at:j.set.createdAt||''}:null);};
 return <details><summary>Group phrases by intent (clusters)</summary><p className="am-note">Groups the phrases this market has metrics for in the archive. One page or listing per intent, not one per phrase. Flags mark groups to check.</p>
  <button type="button" className="cui-secondary" onClick={()=>void build()}>Build clusters from the archive</button> {msg&&<span role="alert">{msg}</span>}
  {set&&<table><thead><tr><th>Cluster</th><th>Phrases</th><th>Monthly searches</th><th>Why</th><th></th></tr></thead><tbody>{set.clusters.map(c=><tr key={c.key}><td>{c.label}{c.intent?` · ${c.intent}`:''}{c.flags.length?<small> · {c.flags.join('; ')}</small>:null}</td><td>{c.phrases.map(p=>p.keyword).join(', ')}</td><td>{c.totalVolume===null?'unknown':c.totalVolume}{c.unknownVolume?` (+${c.unknownVolume} unknown)`:''}</td><td><small>{c.why}</small></td><td><button type="button" className="cui-secondary" onClick={()=>onCreate(c)}>Create decision</button></td></tr>)}</tbody></table>}
 </details>;
}

function BriefPanel({d,brief,busy,act}:{d:Decision;brief:BriefView;busy:boolean;act:(b:Record<string,unknown>)=>Promise<unknown>}){
 const base={id:d.id,revision:d.revision};
 return <details open={Boolean(brief)}><summary>Brief{brief?` (version ${brief.briefVersion}, QA: ${brief.qa.status})`:''}</summary>
  <p className="am-note">Generating or editing a brief makes a new decision version; if review had started it goes back to review. QA does not approve.</p>
  <button type="button" className="cui-secondary" disabled={busy||['executing','completed','measuring','cancelled'].includes(d.state)} onClick={()=>void act({action:'brief-generate',...base})}>{brief?'Generate again':'Generate brief'}</button>
  {['approved','executing','completed','measuring'].includes(d.state)&&<a href={'/api/growth-decisions?'+new URLSearchParams({handoff:d.id})} target="_blank" rel="noreferrer"> Handoff for implementation ↗</a>}
  {brief&&<><p>Primary phrase: <strong>{brief.brief.primaryPhrase||'none'}</strong>{brief.brief.secondaryPhrases.length?` · also ${brief.brief.secondaryPhrases.join(', ')}`:''}</p>
   <ul>{brief.brief.structure.map(x=><li key={x.part}><strong>{x.part}</strong>: {x.guidance}</li>)}</ul>
   <p><small>Verify before publishing: {brief.brief.claimsToVerify.join('; ')}</small></p>
   <p><small>Evidence: {brief.brief.sources.map(x=>`${x.kind} ${x.subject} (${x.capturedAt.slice(0,10)})`).join(' · ')||'none'} · Competitors seen: {brief.brief.competitorsObserved.map(c=>c.domain).join(', ')||'none'}</small></p>
   <p><small>Limitations: {brief.brief.limitations.join(' ')}</small></p>
   <ul>{brief.qa.checks.map(c=><li key={c.check}>{c.result==='ok'?'✓':c.result==='warning'?'•':'✗'} {c.check}: {c.detail}</li>)}</ul><p className="am-note">{brief.qa.boundary}</p></>}
 </details>;
}

function WhatIf({d}:{d:Decision}){
 const [margin,setMargin]=useState(''),[out,setOut]=useState('');
 const run=async()=>{try{const j=await call({action:'what-if',id:d.id,change:{margin:margin===''?null:Number(margin)}});const w=j.whatIf!;setOut(`Score ${w.before??'unknown'} → ${w.after??'unknown'}${w.delta!==null?` (${w.delta>=0?'+':''}${w.delta})`:''}`);}catch(e){setOut(e instanceof Error?e.message:'Failed');}};
 return <p><small>What if margin potential were <input size={4} value={margin} onChange={e=>setMargin(e.target.value)}/>? <button type="button" className="pa-more" onClick={()=>void run()}>Show</button> {out}</small></p>;
}

function DecisionDetail({d,brief,busy,act}:{d:Decision;brief:BriefView;busy:boolean;act:(b:Record<string,unknown>)=>Promise<unknown>}){
 const [op,setOp]=useState({offers:'unknown',margin:'',strategicFit:'',riskKind:'',riskLevel:'review',riskNote:''}),[reason,setReason]=useState(''),[permitted,setPermitted]=useState(''),[ref,setRef]=useState('');
 const s=d.latestScore,base={id:d.id,revision:d.revision};
 const execKey=d.receipts.find(r=>r.status==='started')?.key;
 return <article className="ev-draft"><h4>{d.title} · {d.state} · version {d.version}</h4>
  {d.content&&<p><small>{d.content.target} · phrases: {d.content.phrases.join(', ')||'none'}</small><br/>{d.content.proposal}</p>}
  {s?<><p><strong>Score {v(s.score)}</strong>{s.provisional?` (provisional: ${s.coverage}% of the weight known)`:''} · confidence {s.confidence} · risk {s.risk} · {s.scoringVersion}</p>
   <ul>{Object.entries(s.components).map(([k,c])=><li key={k}>{LABEL[k]||k} ({s.weights[k]}%): {v(c.value)} — {c.reason}</li>)}</ul>
   {s.riskReasons.length>0&&<ul className="am-note">{s.riskReasons.map(r=><li key={r}>{r}</li>)}</ul>}<WhatIf d={d}/></>:<p className="am-note">Not scored yet.</p>}
  <BriefPanel d={d} brief={brief} busy={busy} act={act}/>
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
