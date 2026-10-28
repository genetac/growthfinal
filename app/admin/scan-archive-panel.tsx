'use client';
import {useCallback,useEffect,useState} from 'react';

type Obs={id:string;provider:string;capability:string;subject:string;location:string;language:string;capturedAt:string;fresh:boolean;reusable:boolean;items:number;source:string;topDomains?:string[]};
type Prior={business:{name:string;city:string;category:string;domain:string};ownDomain:Obs[];marketSearches:Obs[];competitors:Obs[];sameCityAndCategory:{businessId:string;name:string;observations:number}[];boundary:string};
type Spend={provider:string;mode:'paid'|'reused';count:number;costUsd:number};
type Kw={keyword:string;status:'measured'|'no-data';searchVolume:number|null;cpcUsd:number|null;adCompetitionLevel:string|null;keywordDifficulty:number|null;mainIntent:string|null;observedAt:string;from:'provider'|'archive'};
type Discovery={status:string;detail:string;costUsd:number;fromArchive:number;keywords:Kw[];market:{locationName:string;languageCode:string}};
const show=(v:number|string|null)=>v===null||v===undefined?'no data':String(v);
/** Seeds in, metrics out: archive first, paid only for phrases without fresh data (phase C). */
function KeywordDiscovery({businessId,onDone}:{businessId:string;onDone:()=>void}){
 const [seeds,setSeeds]=useState(''),[mode,setMode]=useState<'overview'|'ideas'>('overview'),[budget,setBudget]=useState('0.20'),[busy,setBusy]=useState(false),[out,setOut]=useState<Discovery|null>(null),[err,setErr]=useState('');
 async function run(){setBusy(true);setErr('');try{const r=await fetch('/api/keyword-discovery',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({businessId,mode,seeds:seeds.split(/\n|,/),budgetLimitUsd:Number(budget)})}),j=await r.json() as {result?:Discovery;error?:string};if(!r.ok){setErr(j.error||'Failed');return;}setOut(j.result||null);onDone();}finally{setBusy(false);}}
 return <div><h4>Find keywords</h4><p className="am-note">One phrase per line. Phrases already measured for this market in the last 30 days come from the archive at no cost. A phrase without data is unknown, not zero.</p>
  <p><label>Phrases<textarea rows={4} cols={50} value={seeds} onChange={e=>setSeeds(e.target.value)}/></label> <label>Mode<select value={mode} onChange={e=>setMode(e.target.value as 'overview'|'ideas')}><option value="overview">Metrics for these phrases</option><option value="ideas">Related phrase ideas</option></select></label> <label>Budget cap $<input size={5} value={budget} onChange={e=>setBudget(e.target.value)}/></label> <button type="button" className="cui-secondary" disabled={busy||!seeds.trim()} onClick={()=>void run()}>Look up</button></p>
  {err&&<p role="alert">{err}</p>}
  {out&&<><p><small>{out.market.locationName} / {out.market.languageCode} · {out.detail} · paid ${out.costUsd.toFixed(4)} · from archive {out.fromArchive}</small></p>
   <table><thead><tr><th>Phrase</th><th>Monthly searches</th><th>Organic difficulty (provider scale)</th><th>Ad competition</th><th>CPC $</th><th>Intent</th><th>Observed</th></tr></thead><tbody>{out.keywords.map(k=><tr key={k.keyword}><td>{k.keyword}</td><td>{show(k.searchVolume)}</td><td>{show(k.keywordDifficulty)}</td><td>{show(k.adCompetitionLevel)}</td><td>{show(k.cpcUsd)}</td><td>{show(k.mainIntent)}</td><td>{k.observedAt.slice(0,10)}{k.from==='archive'?' · archive':''}</td></tr>)}</tbody></table></>}
 </div>;
}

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
 return <section className="cui-view"><p className="cui-eyebrow">SCAN ARCHIVE</p><h3>What we already know{prior?` for ${prior.business.name}`:''}</h3>
  <p className="am-note">Every provider answer is kept with its date. Public market data is shared across this workspace and reused while it is fresh; a client&apos;s private data stays with that client.</p>
  {prior&&<>
   <p><small>Provider spend for this business: ${paid.toFixed(3)} paid · {reused} answers reused at no cost.</small></p>
   <h4>Searches in {prior.business.city} ({prior.business.category})</h4><Rows items={prior.marketSearches} empty="No earlier searches in this market."/>
   <h4>This business&apos;s domain{prior.business.domain?` (${prior.business.domain})`:''}</h4><Rows items={prior.ownDomain} empty="Nothing recorded about this domain yet."/>
   <h4>Competitors seen in those searches</h4><Rows items={prior.competitors} empty="No competitor data yet."/>
   <KeywordDiscovery businessId={businessId} onDone={()=>void load()}/>
   <h4>Other clients here</h4>{prior.sameCityAndCategory.length?<ul>{prior.sameCityAndCategory.map(n=><li key={n.businessId}>{n.name} · {n.observations} observations</li>)}</ul>:<p className="am-note">No other client in the same city and category.</p>}
   <p className="am-note">{prior.boundary}</p></>}
  <p><button type="button" className="cui-secondary" disabled={busy} onClick={()=>void backfill()}>Archive data from earlier scans</button> {msg&&<span role="status">{msg}</span>}</p>
 </section>;
}
