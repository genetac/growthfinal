'use client';
import {useCallback,useEffect,useState} from 'react';

type Prospect={id:string;domain:string;reason:string;flags:string[];status:string;statusReason:string;revision:number;authorityTargetId:string|null;evidence:{observedAt:string}};
type Brief={id:string;name:string;opportunityType:string};
type Listing={url:string;platform:string;role:string;name:string|null;captures:number;latest:{capturedAt:string;listing:{rating:number|null;ratingCount:number|null;menuItemCount:number;medianPrice:number|null;cuisine:string|null}};change:{since:string;rating:number|null;ratingCount:number|null;menuItemCount:number|null;medianPrice:number|null}|null};
const n=(x:number|null|undefined)=>x===null||x===undefined?'—':String(x);
const signed=(x:number|null)=>x===null?'':` (${x>=0?'+':''}${x})`;
async function post(url:string,body:Record<string,unknown>){const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),j=await r.json() as Record<string,unknown>&{error?:string};if(!r.ok)throw new Error(j.error||'Failed');return j;}

/** Link-gap prospects (phase G): leads from the archived backlink intersection, each with its reason. Nothing is sent from here. */
export function LinkProspects({businessId}:{businessId:string}){
 const [items,setItems]=useState<Prospect[]>([]),[briefs,setBriefs]=useState<Brief[]>([]),[msg,setMsg]=useState(''),[reason,setReason]=useState('');
 const [hand,setHand]=useState({brief:'',channel:'email',contact:''});
 const load=useCallback(async()=>{const r=await fetch('/api/link-prospects?'+new URLSearchParams({businessId})),j=await r.json() as {prospects?:Prospect[];briefs?:Brief[];error?:string};if(!r.ok)throw new Error(j.error||'Unavailable');return j;},[businessId]);
 useEffect(()=>{let live=true;load().then(j=>{if(live){setItems(j.prospects||[]);setBriefs(j.briefs||[]);}}).catch(e=>{if(live)setMsg(e instanceof Error?e.message:'Unavailable');});return()=>{live=false;};},[load]);
 const run=async(body:Record<string,unknown>)=>{setMsg('');try{const j=await post('/api/link-prospects',body) as {result?:{created:number;refreshed:number;kept:number;skipped:unknown[];note:string}};if(j.result)setMsg(`${j.result.created} new, ${j.result.refreshed} refreshed, ${j.result.kept} kept, ${j.result.skipped.length} skipped. ${j.result.note}`);const x=await load();setItems(x.prospects||[]);setBriefs(x.briefs||[]);}catch(e){setMsg(e instanceof Error?e.message:'Failed');}};
 return <details><summary>Link prospects from the link-gap scan ({items.filter(i=>i.status!=='rejected').length})</summary>
  <p className="am-note">Domains that link to compared competitors but not to this business, from the archived scan. Each is a lead, not a target: check relevance and the contact route by hand. A shortlisted prospect is handed to Authority, where any message needs approval and is sent by a person.</p>
  <button type="button" className="cui-secondary" onClick={()=>void run({action:'refresh',businessId})}>Update from the archive</button> {msg&&<span role="status">{msg}</span>}
  <p><label>Reason (for rejecting)<input size={40} value={reason} onChange={e=>setReason(e.target.value)}/></label></p>
  <p><label>Authority brief<select value={hand.brief} onChange={e=>setHand({...hand,brief:e.target.value})}><option value="">choose…</option>{briefs.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label> <label>Contact channel<input size={10} value={hand.channel} onChange={e=>setHand({...hand,channel:e.target.value})}/></label> <label>Contact<input size={24} value={hand.contact} onChange={e=>setHand({...hand,contact:e.target.value})}/></label></p>
  <table><thead><tr><th>Domain</th><th>Why</th><th>Flags</th><th>Status</th><th></th></tr></thead><tbody>{items.map(p=><tr key={p.id}><td>{p.domain}</td><td>{p.reason}</td><td><small>{p.flags.join(' ')}</small></td><td>{p.status.replace('_',' ')}{p.statusReason?` · ${p.statusReason}`:''}</td>
   <td>{p.status!=='shortlisted'&&p.status!=='handed_over'&&<button type="button" className="cui-secondary" onClick={()=>void run({action:'review',review:'shortlist',id:p.id,revision:p.revision})}>Shortlist</button>}
    {(p.status==='new'||p.status==='shortlisted')&&<button type="button" className="cui-secondary" onClick={()=>void run({action:'review',review:'reject',id:p.id,revision:p.revision,reason})}>Reject</button>}
    {p.status==='shortlisted'&&<button type="button" className="cui-primary" disabled={!hand.brief||!hand.contact} onClick={()=>void run({action:'hand-over',id:p.id,revision:p.revision,authorityProspectId:hand.brief,contactChannel:hand.channel,contactValue:hand.contact})}>Hand to Authority</button>}</td></tr>)}</tbody></table>
 </details>;
}

/** Marketplace listings (phase G): captures from the local Scrapling service, archived; shows change since the last capture. */
export function MarketplaceListings({businessId}:{businessId:string}){
 const [items,setItems]=useState<Listing[]>([]),[msg,setMsg]=useState(''),[answer,setAnswer]=useState(''),[role,setRole]=useState('competitor');
 const load=useCallback(async()=>{const r=await fetch('/api/marketplace-observations?'+new URLSearchParams({businessId})),j=await r.json() as {listings?:Listing[];error?:string};if(!r.ok)throw new Error(j.error||'Unavailable');return j.listings||[];},[businessId]);
 useEffect(()=>{let live=true;load().then(x=>{if(live)setItems(x);}).catch(e=>{if(live)setMsg(e instanceof Error?e.message:'Unavailable');});return()=>{live=false;};},[load]);
 const save=async()=>{setMsg('');try{await post('/api/marketplace-observations',{businessId,role,answer:JSON.parse(answer)});setAnswer('');setItems(await load());setMsg('Stored.');}catch(e){setMsg(e instanceof Error?e.message:'Failed');}};
 return <details><summary>Marketplace listings ({items.length})</summary>
  <p className="am-note">Paste the answer of the local Scrapling service (<code>POST /v1/marketplace/listing</code>). A host is read only after the owner allow-lists it, having checked the platform&apos;s terms. Stored once per listing per day.</p>
  <p><label>Listing is<select value={role} onChange={e=>setRole(e.target.value)}><option value="own">this business</option><option value="competitor">a competitor</option><option value="market">other</option></select></label></p>
  <p><textarea rows={4} cols={70} value={answer} onChange={e=>setAnswer(e.target.value)} aria-label="Service answer (JSON)"/></p>
  <button type="button" className="cui-secondary" disabled={!answer.trim()} onClick={()=>void save()}>Store listing</button> {msg&&<span role="status">{msg}</span>}
  <table><thead><tr><th>Listing</th><th>Rating</th><th>Ratings</th><th>Menu items</th><th>Median price</th><th>Captures</th></tr></thead><tbody>{items.map(l=><tr key={l.url}><td><a href={l.url} target="_blank" rel="noreferrer">{l.name||l.url}</a> · {l.platform} · {l.role}</td>
   <td>{n(l.latest.listing.rating)}{signed(l.change?.rating??null)}</td><td>{n(l.latest.listing.ratingCount)}{signed(l.change?.ratingCount??null)}</td><td>{l.latest.listing.menuItemCount}{signed(l.change?.menuItemCount??null)}</td><td>{n(l.latest.listing.medianPrice)}{signed(l.change?.medianPrice??null)}</td><td>{l.captures} (last {l.latest.capturedAt.slice(0,10)})</td></tr>)}</tbody></table>
 </details>;
}
