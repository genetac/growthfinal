'use client';
import {useCallback,useEffect,useState} from 'react';

type Obs={id:string;provider:string;capability:string;subject:string;location:string;language:string;capturedAt:string;fresh:boolean;reusable:boolean;items:number;source:string;topDomains?:string[]};
type Prior={business:{name:string;city:string;category:string;domain:string};ownDomain:Obs[];marketSearches:Obs[];competitors:Obs[];sameCityAndCategory:{businessId:string;name:string;observations:number}[];boundary:string};
type Spend={provider:string;mode:'paid'|'reused';count:number;costUsd:number};

const day=(iso:string)=>iso.slice(0,10);
function Rows({items,empty}:{items:Obs[];empty:string}){
 if(!items.length)return <p className="am-note">{empty}</p>;
 return <table><thead><tr><th>About</th><th>Data</th><th>Provider</th><th>Observed</th><th>State</th></tr></thead><tbody>{items.slice(0,30).map(o=><tr key={o.id}><td>{o.subject.replace(/^\w+:/,'')}{o.topDomains?.length?<small> · top: {o.topDomains.join(', ')}</small>:null}</td><td>{o.capability} ({o.items})</td><td>{o.provider}</td><td>{day(o.capturedAt)}{o.source==='earlier scan'?' · earlier scan':''}</td><td>{o.reusable?'fresh, reused instead of paying':o.fresh?'fresh':'history'}</td></tr>)}</tbody></table>;
}

/** What the scan archive already holds for this business, other clients' market data included (Growth Decisions phase B). */
export function ScanArchivePanel({businessId}:{businessId:string}){
 const [prior,setPrior]=useState<Prior|null>(null),[spend,setSpend]=useState<Spend[]>([]),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false);
 const fetchState=useCallback(async()=>{const r=await fetch('/api/scan-archive?'+new URLSearchParams({businessId})),j=await r.json() as {prior?:Prior;spend?:Spend[];error?:string};if(!r.ok)throw new Error(j.error||'Unavailable');return j;},[businessId]);
 const apply=(j:{prior?:Prior;spend?:Spend[]})=>{setPrior(j.prior||null);setSpend(j.spend||[]);};
 const load=useCallback(async()=>{try{apply(await fetchState());}catch(e){setMsg(e instanceof Error?e.message:'Scan archive unavailable.');}},[fetchState]);
 useEffect(()=>{let live=true;fetchState().then(j=>{if(live)apply(j);}).catch(e=>{if(live)setMsg(e instanceof Error?e.message:'Scan archive unavailable.');});return()=>{live=false;};},[fetchState]);
 async function backfill(){setBusy(true);setMsg('');try{const r=await fetch('/api/scan-archive',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'backfill'})}),j=await r.json() as {backfill?:{created:number;scansWithProviderData:number};error?:string};setMsg(r.ok?`Archived ${j.backfill!.created} datasets from ${j.backfill!.scansWithProviderData} earlier scans.`:(j.error||'Failed'));await load();}finally{setBusy(false);}}
 const paid=spend.filter(s=>s.mode==='paid').reduce((n,s)=>n+s.costUsd,0),reused=spend.filter(s=>s.mode==='reused').reduce((n,s)=>n+s.count,0);
 return <section className="cui-view"><p className="cui-eyebrow">Scan archive</p><h3>What we already know{prior?` for ${prior.business.name}`:''}</h3>
  <p className="am-note">Every provider answer is kept with its date. Public market data is shared across this workspace and reused while it is fresh; a client&apos;s private data stays with that client.</p>
  {prior&&<>
   <p><small>Provider spend for this business: ${paid.toFixed(3)} paid · {reused} answers reused at no cost.</small></p>
   <h4>Searches in {prior.business.city} ({prior.business.category})</h4><Rows items={prior.marketSearches} empty="No earlier searches in this market."/>
   <h4>This business&apos;s domain{prior.business.domain?` (${prior.business.domain})`:''}</h4><Rows items={prior.ownDomain} empty="Nothing recorded about this domain yet."/>
   <h4>Competitors seen in those searches</h4><Rows items={prior.competitors} empty="No competitor data yet."/>
   <h4>Other clients here</h4>{prior.sameCityAndCategory.length?<ul>{prior.sameCityAndCategory.map(n=><li key={n.businessId}>{n.name} · {n.observations} observations</li>)}</ul>:<p className="am-note">No other client in the same city and category.</p>}
   <p className="am-note">{prior.boundary}</p></>}
  <p><button type="button" className="cui-secondary" disabled={busy} onClick={()=>void backfill()}>Archive data from earlier scans</button> {msg&&<span role="status">{msg}</span>}</p>
 </section>;
}
