'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import {typeScope,type BusinessType} from '@/lib/module-business-pricing';
import {almaPresenceLabels,type AlmaPresence} from '@/lib/alma-kit-capabilities';
import type {KitConnectorManifest} from '@/lib/kit-connectors';

type TypePrice={amount:number|null;source:'override'|'module'|'custom-quote';fits:boolean;recommended:boolean};
type ModuleRow={id:string;title:string;group:string;groupTitle:string;outcome:string;bestFor:string[];delivery:string;base:number|null;currency:string;priceSource:'saved'|'proposal';prices:Record<BusinessType,TypePrice>;coverage:{presence:AlmaPresence;note:string}};
type RequestRow={id:string;reference:string;businessName:string;category:string;city:string;detected:{type:BusinessType;matched:string|null;source:string};businessType:BusinessType;confirmed:{by:string;at:string}|null};
type State={businessTypes:{id:BusinessType;label:string;labelLt:string;recommended:string[]}[];modules:ModuleRow[];requests:RequestRow[];pricingState:string};

const money=(n:number|null,c='EUR')=>n===null?'Custom quote':new Intl.NumberFormat('en-IE',{style:'currency',currency:c,maximumFractionDigits:0}).format(n);
async function call(body?:Record<string,unknown>):Promise<State>{const r=await fetch('/api/module-pricing',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});const j=await r.json().catch(()=>({})) as State&{error?:string};if(!r.ok)throw Error(j.error||'Module pricing failed.');return j;}

/** Every catalogue module as a selectable unit: price per business type, scope, coverage and the connectors that implement it. */
export function ModulePricingView({manifest,onOpenConnector}:{manifest:KitConnectorManifest;onOpenConnector:(id:string)=>void}){
 const [state,setState]=useState<State|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const [type,setType]=useState<BusinessType>('restaurant'),[requestId,setRequestId]=useState(''),[selected,setSelected]=useState('loyalty'),[filter,setFilter]=useState<'all'|'fits'|'recommended'>('all'),[q,setQ]=useState('');
 const load=useCallback(async()=>{try{setState(await call());setError('');}catch(e){setError(e instanceof Error?e.message:'Module pricing unavailable.');}},[]);
 useEffect(()=>{const t=setTimeout(()=>void load(),0);return()=>clearTimeout(t);},[load]);
 const run=async(body:Record<string,unknown>,done:string)=>{setBusy(true);setNotice('');try{setState(await call(body));setNotice(done);setError('');}catch(e){setError(e instanceof Error?e.message:'Saving failed.');}finally{setBusy(false);}};
 const connectorsFor=useMemo(()=>{const m=new Map<string,{id:string;title:string}[]>();for(const c of manifest.connectors)for(const id of c.catalog){if(!m.has(id))m.set(id,[]);m.get(id)!.push({id:c.id,title:c.title});}return m;},[manifest]);
 if(error&&!state)return <div className="cui-message error" role="alert">{error}</div>;
 if(!state)return <p className="kc-muted" role="status">Loading modules and prices…</p>;
 const typeInfo=state.businessTypes.find(t=>t.id===type)!,request=state.requests.find(r=>r.id===requestId)||null;
 const visible=state.modules.filter(m=>(filter==='all'||(filter==='fits'?m.prices[type].fits:m.prices[type].recommended))&&(!q||(m.title+' '+m.outcome).toLowerCase().includes(q.toLowerCase())));
 const groups=[...new Set(visible.map(m=>m.groupTitle))];
 const mod=state.modules.find(m=>m.id===selected)||state.modules[0];
 const pickRequest=(id:string)=>{setRequestId(id);const r=state.requests.find(x=>x.id===id);if(r)setType(r.businessType);};
 return <div className="kc-split mp-split">
  <div className="mp-main">
   <section className="kc-card mp-context" aria-label="Business type">
    <div className="mp-context-row">
     <label>Business type<select value={type} onChange={e=>{setType(e.target.value as BusinessType);setRequestId('');}}>{state.businessTypes.map(t=><option key={t.id} value={t.id}>{t.label} · {t.labelLt}</option>)}</select></label>
     <label>Or start from a registered request<select value={requestId} onChange={e=>pickRequest(e.target.value)}><option value="">{state.requests.length?'Choose a request…':'No registered requests yet'}</option>{state.requests.map(r=><option key={r.id} value={r.id}>{r.businessName||r.reference} — {r.category||'no category'}</option>)}</select></label>
    </div>
    {request&&<div className="mp-detected">
     <p>First page said <q>{request.category||'—'}</q>{request.city?` · ${request.city}`:''}. Detected: <b>{state.businessTypes.find(t=>t.id===request.detected.type)?.label}</b>{request.detected.matched?<> (matched “{request.detected.matched}”)</>:' (no keyword matched)'}.</p>
     <p>{request.confirmed?<>Confirmed as <b>{state.businessTypes.find(t=>t.id===request.businessType)?.label}</b> by {request.confirmed.by}, {new Date(request.confirmed.at).toLocaleString()}.</>:'Not confirmed yet.'}</p>
     <button className="cui-primary" disabled={busy||(request.confirmed?.by!==undefined&&request.businessType===type)} onClick={()=>void run({operation:'confirm-type',requestId:request.id,businessType:type},`Saved ${request.businessName||request.reference} as ${typeInfo.label}.`)}>{request.confirmed?'Change to':'Confirm as'} {typeInfo.label}</button>
    </div>}
    <div className="mp-filters">
     <div className="kc-tabs" role="group" aria-label="Filter modules">{([['all','All 61'],['fits','Fits this type'],['recommended','Recommended starters']] as const).map(([id,l])=><button key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{l}</button>)}</div>
     <input aria-label="Search modules" placeholder="Search modules…" value={q} onChange={e=>setQ(e.target.value)}/>
    </div>
    {state.pricingState==='proposal'&&<p className="kc-muted">Base prices are the proposed starting prices. Saved welcome-offer prices replace them once activated in Welcome offers.</p>}
   </section>
   {groups.map(g=><section key={g} className="mp-group"><h3>{g}</h3><div className="mp-grid">{visible.filter(m=>m.groupTitle===g).map(m=>{const p=m.prices[type];return <button key={m.id} className={`mp-card${selected===m.id?' on':''}${p.fits?'':' nofit'}`} onClick={()=>setSelected(m.id)} aria-pressed={selected===m.id}>
    <span className="mp-card-title">{m.title}</span>
    <span className="mp-price">{money(p.amount,m.currency)}{p.source==='override'&&<small> · set for type</small>}</span>
    <span className="mp-badges">{p.recommended&&<span className="kc-badge">recommended</span>}{!p.fits&&<span className="kc-badge limited">not standard</span>}<span className={`kc-badge ${m.coverage.presence==='in-kit'?'':m.coverage.presence==='partial'?'limited':'muted'}`}>{almaPresenceLabels[m.coverage.presence]}</span>{(connectorsFor.get(m.id)||[]).length>0&&<span className="kc-badge muted">{connectorsFor.get(m.id)!.length} connector{connectorsFor.get(m.id)!.length>1?'s':''}</span>}</span>
   </button>;})}</div></section>)}
   {!visible.length&&<p className="kc-muted">No modules match.</p>}
  </div>
  <ModuleDetail key={mod.id+type} mod={mod} type={type} types={state.businessTypes} connectors={connectorsFor.get(mod.id)||[]} busy={busy} notice={notice} error={error} onType={setType} onOpenConnector={onOpenConnector}
   onSave={(amount,label)=>void run({operation:'set-price',moduleId:mod.id,businessType:type,amount},label)}/>
 </div>;
}

function ModuleDetail({mod,type,types,connectors,busy,notice,error,onType,onSave,onOpenConnector}:{mod:ModuleRow;type:BusinessType;types:State['businessTypes'];connectors:{id:string;title:string}[];busy:boolean;notice:string;error:string;onType:(t:BusinessType)=>void;onSave:(amount:number|null|'reset',label:string)=>void;onOpenConnector:(id:string)=>void}){
 const p=mod.prices[type],typeLabel=types.find(t=>t.id===type)!.label;
 const [draft,setDraft]=useState(p.amount===null?'':String(p.amount));
 const scope=typeScope(mod.id,type,'en');
 const value=Number(draft.replace(',','.'));
 return <aside className="kc-detail" aria-live="polite">
  <p className="ml-eyebrow">{mod.groupTitle.toUpperCase()}</p><h2>{mod.title}</h2><code className="kc-id">{mod.id}</code>
  <p className="kc-muted">{mod.outcome}</p>
  <h3>Price for {typeLabel}</h3>
  <div className="mp-price-edit">
   <label><span className="sr-only">Price in euro</span><input inputMode="decimal" value={draft} placeholder="Custom quote" onChange={e=>setDraft(e.target.value.replace(/[^0-9.,]/g,''))}/> €</label>
   <button className="cui-primary" disabled={busy||!draft||!Number.isFinite(value)} onClick={()=>onSave(value,`Saved ${mod.title} for ${typeLabel}: ${money(value)}.`)}>Save</button>
   <button className="cui-secondary" disabled={busy} onClick={()=>{setDraft('');onSave(null,`${mod.title} is a custom quote for ${typeLabel}.`);}}>Custom quote</button>
   {p.source==='override'&&<button className="cui-secondary" disabled={busy} onClick={()=>onSave('reset',`${mod.title} for ${typeLabel} reset to the module price.`)}>Reset</button>}
  </div>
  <p className="kc-muted">{p.source==='override'?'Set for this business type.':p.source==='module'?`Module price (${mod.priceSource==='saved'?'saved welcome offer':'proposal'}): ${money(mod.base,mod.currency)}.`:'Not a standard fit for this type, so it starts as a custom quote.'}</p>
  {notice&&<p className="kc-ok" role="status">{notice}</p>}{error&&<div className="cui-message error" role="alert">{error}</div>}
  {scope.length>0&&<><h3>Included for {typeLabel}</h3><ul className="mp-scope">{scope.map(s=><li key={s}>{s}</li>)}</ul></>}
  <h3>All business types</h3>
  <table className="kc-table mp-types"><tbody>{types.map(t=>{const x=mod.prices[t.id];return <tr key={t.id} className={t.id===type?'on':''}><th scope="row"><button className="kc-link" onClick={()=>onType(t.id)}>{t.label}</button></th><td>{money(x.amount,mod.currency)}</td><td>{x.source==='override'?<span className="kc-badge">set</span>:x.fits?'':<span className="kc-badge limited">quote</span>}{x.recommended&&<span className="kc-badge muted">rec.</span>}</td></tr>;})}</tbody></table>
  <h3>Kit coverage</h3><p className="kc-muted"><span className="kc-badge">{almaPresenceLabels[mod.coverage.presence]}</span> {mod.coverage.note}</p>
  <h3>Built by connectors</h3>{connectors.length?<p className="kc-chips">{connectors.map(c=><button key={c.id} className="kc-link" onClick={()=>onOpenConnector(c.id)}>{c.title}</button>)}</p>:<p className="kc-muted">No kit connector implements this module yet — it is a delivery service or still to be built.</p>}
 </aside>;
}
