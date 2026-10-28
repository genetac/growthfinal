'use client';
import {useCallback,useEffect,useState} from 'react';

type Fit={fit:string;why:string};
type Unit={id:string;title:string;status:string;state:string;scope:string[];excludes:string[];acceptance:string[];fit:Fit};
type Blueprint={id:string;version:number;revision:number;status:'draft'|'approved'|'exported';businessType:string;typeConfirmed:boolean;updatedBy:string;approvedBy:string|null;exportedAt:string|null;errors:string[];regulatedConfirmation:{confirmedBy:string;role:string;at:string;scope:string}|null;
 config:{thresholds:{mode:'team'|'solo';adjustEuro:number;redemptionEuro:number;coolOffHours:number};programs:Program[];segments:{regularCount:number;atRiskDays:number;lapsedDays:number};restrictedKeywords:string[];wording?:{source:'business-type'|'edited';businessType:string;locale:'lt'|'en';at:string;by:string}}};
type Reward={key:string;name:string;cost:number;[k:string]:unknown};
type Program={key:string;name:string;status:string;unit:string;approvals:{adjustFreeUpTo:number;redemptionApprovalAbove:number|null;coolOffHours:number};rules:unknown[];rewards:Reward[];[k:string]:unknown};
type Cov={feature:string;status:string;reason:string;providerTask:string|null;price:string|null};type CovSet={entries:Cov[];providerTasks:{feature:string;task:string;price:string|null}[]};
type State={coverage?:{version:number;any:CovSet;kits:{node:CovSet;php:CovSet}};intake:{id:string;name:string;category:string};suggestedType:string|null;noBlueprintSector:string|null;restrictions:{fit:string;summary:string;reasons:string[]};units:Unit[];blueprints:Blueprint[];boundary:string};

const TYPES=['restaurant','beauty','fitness','retail','services','trades','health','accommodation','education','events','nonprofit','general'];
const FIT_LABEL:Record<string,string>={fits:'Fits',restricted:'Restricted',custom_quote:'Custom quote',blocked:'Blocked',internal:'Internal'};

/** Customer value units for a project's loyalty and customer modules, with the blueprint draft for its business type. */
export function EngagementPanel({intakeId,canWork,canApprove}:{intakeId:string;canWork:boolean;canApprove:boolean}){
 const [state,setState]=useState<State|null>(null),[error,setError]=useState<string[]>([]),[busy,setBusy]=useState(false),[kitKey,setKitKey]=useState('');
 const fetchState=useCallback(async()=>{const r=await fetch('/api/engagement-blueprint?intakeId='+encodeURIComponent(intakeId),{cache:'no-store'}),j=(await r.json()) as State&{error?:string};if(!r.ok)throw new Error(j.error||'Unavailable');return j as State;},[intakeId]);
 const load=useCallback(async()=>{try{setState(await fetchState());setError([]);}catch(e){setError([e instanceof Error?e.message:'Unavailable']);}},[fetchState]);
 useEffect(()=>{let live=true;fetchState().then(j=>{if(live){setState(j);setError([]);}}).catch(e=>{if(live)setError([e instanceof Error?e.message:'Unavailable']);});return()=>{live=false;};},[fetchState]);
 const draft=state?.blueprints.find(b=>b.status==='draft')||null,latest=state?.blueprints[0]||null;
 async function act(body:Record<string,unknown>,download?:string){setBusy(true);setError([]);try{const r=await fetch('/api/engagement-blueprint',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),j=(await r.json()) as {error?:string;errors?:string[]};if(!r.ok){setError([j.error||'Failed',...(j.errors||[])]);return;}if(download){const url=URL.createObjectURL(new Blob([JSON.stringify(j,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=download;a.click();URL.revokeObjectURL(url);}await load();}catch(e){setError([e instanceof Error?e.message:'Failed']);}finally{setBusy(false);}}
 if(!state)return <section className="pa-panel" aria-label="Customer value"><p className="am-note">{error[0]||'Loading customer value units…'}</p></section>;
 return <section className="pa-panel ev-panel" aria-label="Customer value units"><header className="pa-intro"><div><p className="cui-eyebrow">CUSTOMER VALUE</p><h3>Loyalty and customer records for {state.intake.name}</h3><p>Finite units under the loyalty and customer modules, with what each business type may switch on. Detected type: <strong>{state.suggestedType||'none'}</strong>. {state.restrictions.summary}</p></div></header>
  {state.noBlueprintSector&&<p className="am-note" role="alert">“{state.intake.category}” is a {state.noBlueprintSector} business. No blueprint is offered; an operator reviews it first.</p>}
  <ul className="ev-units">{state.units.map(u=><li key={u.id}><details><summary><strong>{u.id}</strong> {u.title} <span className={'ev-fit ev-'+u.fit.fit}>{FIT_LABEL[u.fit.fit]||u.fit.fit}</span></summary><p>{u.state}</p><p><small>{u.fit.why}</small></p><h4>Scope</h4><ul>{u.scope.map(x=><li key={x}>{x}</li>)}</ul><h4>Not included</h4><ul>{u.excludes.map(x=><li key={x}>{x}</li>)}</ul><h4>Acceptance checks</h4><ul>{u.acceptance.map(x=><li key={x}>{x}</li>)}</ul></details></li>)}</ul>
  {state.coverage&&<CoverageTable c={state.coverage}/>}
  <h4>Program draft</h4>
  {!latest&&<CreateDraft key={state.suggestedType||'none'} initial={state.suggestedType||'general'} disabled={!canWork||busy||!!state.noBlueprintSector} onCreate={t=>void act({action:'create-draft',intakeId,businessType:t})}/>}
  {state.blueprints.map(b=><article key={b.id} className="ev-draft"><p><strong>Version {b.version}</strong> · {b.status}{b.typeConfirmed?' · type confirmed':' · type not confirmed yet'} · last changed by {b.updatedBy}{b.approvedBy?' · approved by '+b.approvedBy:''}</p>
   <table><thead><tr><th>Program</th><th>Status</th><th>Adjust without approval up to</th><th>Redemptions needing approval above</th><th>Rules</th><th>Rewards</th></tr></thead><tbody>{b.config.programs.map(p=><tr key={p.key}><td>{p.name} ({p.unit})</td><td>{p.status}</td><td>{p.approvals.adjustFreeUpTo}</td><td>{p.approvals.redemptionApprovalAbove??'never'}</td><td>{p.rules.length}</td><td>{p.rewards.length}</td></tr>)}</tbody></table>
   <p><small>Segments: regular from {b.config.segments.regularCount} visits · at risk after {b.config.segments.atRiskDays} days · lapsed after {b.config.segments.lapsedDays} days. Restricted words added: {b.config.restrictedKeywords.join(', ')||'none'}. Points have no cash value, cannot be transferred and are redeemed only with the business.</small></p>
   {b.errors.length>0&&<ul className="am-note" role="alert">{b.errors.map(e=><li key={e}>{e}</li>)}</ul>}
   <p><small>Reward names: {b.config.wording?(b.config.wording.source==='edited'?`edited by ${b.config.wording.by}`:`suggested for ${b.config.wording.businessType}`)+` (${b.config.wording.locale==='lt'?'Lithuanian':'English'})`:'from the engine defaults'} · {b.config.programs.flatMap(p=>p.rewards.map(r=>`${r.name} (${r.cost} ${p.unit})`)).join(' · ')||'no rewards'}</small></p>
   {b.status==='draft'&&<RewardEditor key={'rw:'+b.id+':'+b.revision} b={b} disabled={!canWork||busy} onSave={body=>void act({action:'save-draft',id:b.id,revision:b.revision,...body})}/>}
   {b.status==='draft'&&<DraftForm key={b.id+':'+b.revision} b={b} disabled={!canWork||busy} canApprove={canApprove} onSave={body=>void act({action:'save-draft',id:b.id,revision:b.revision,confirmType:true,...body})} onApprove={()=>void act({action:'approve',id:b.id,revision:b.revision})}/>}
   {b.status!=='draft'&&canApprove&&<p><button type="button" className="cui-primary" disabled={busy} onClick={()=>void act({action:'export',id:b.id},`engagement-config-v${b.version}.json`)}>Download signed file for the client kit</button> <button type="button" className="cui-secondary" disabled={busy||!!draft} onClick={()=>void act({action:'new-version',id:b.id})}>Start a new version</button></p>}
  </article>)}
  {canApprove&&<p><button type="button" className="cui-secondary" disabled={busy} onClick={async()=>{try{const r=await fetch('/api/engagement-blueprint?kitKey=1'),j=(await r.json()) as {publicKey?:string;keyId?:string;error?:string};setKitKey(r.ok?`ENGAGEMENT_CONFIG_PUBLIC_KEY=${j.publicKey}  (key ${j.keyId})`:String(j.error));}catch{setKitKey('Unavailable');}}}>Show the kit verification key</button> {kitKey&&<code>{kitKey}</code>}</p>}
  {error.length>0&&<ul className="am-note" role="alert">{error.map(e=><li key={e}>{e}</li>)}</ul>}
  <p className="am-note">{state.boundary}</p></section>;
}

const COV_LABEL:Record<string,string>={ready:'Ready',owner_setup:'Owner sets up',provider_work:'Provider work',not_offered:'Not offered'};
const FEATURE_LABEL:Record<string,string>={customers:'Customer records',points:'Points',stamps:'Stamp card',tiers:'Member tiers',tier_boost:'Tier: extra points',tier_rewards:'Tier-only rewards',tier_thank_you:'Tier thank-you',referrals:'Refer a friend',newsletters:'Newsletter e-mails',member_page:'Member page'};
const featureLabel=(f:string)=>FEATURE_LABEL[f]||f.replace(/^activity:(\w+):(\w+)$/,(_m,k:string,w:string)=>`${k} — ${w==='manual'?'staff records':'automatic'}`);
/** Coverage for this business type in each client kit. Provider work carries the task the agency must do first. */
function CoverageTable({c}:{c:NonNullable<State['coverage']>}){
 const tasks=[...c.kits.node.providerTasks,...c.kits.php.providerTasks].filter((t,i,a)=>a.findIndex(x=>x.task===t.task)===i);
 return <details className="ev-coverage"><summary><strong>What this client can use</strong> (coverage map v{c.version})</summary>
  <table><thead><tr><th>Feature</th><th>Node kit</th><th>PHP kit</th><th>Why</th></tr></thead><tbody>{c.kits.node.entries.map((e,i)=>{const p=c.kits.php.entries[i];return <tr key={e.feature}><td>{featureLabel(e.feature)}</td><td>{COV_LABEL[e.status]||e.status}</td><td>{COV_LABEL[p?.status]||p?.status}</td><td><small>{e.reason}{p&&p.reason!==e.reason?' PHP: '+p.reason:''}</small></td></tr>;})}</tbody></table>
  <h4>Provider work</h4>{tasks.length?<ul>{tasks.map(t=><li key={t.task}>{t.task}{t.price?` (${t.price})`:''}</li>)}</ul>:<p className="am-note">None.</p>}
 </details>;
}

function CreateDraft({initial,disabled,onCreate}:{initial:string;disabled:boolean;onCreate:(type:string)=>void}){
 const [type,setType]=useState(initial);
 return <p><label>Business type<select value={type} onChange={e=>setType(e.target.value)} disabled={disabled}>{TYPES.map(t=><option key={t} value={t}>{t}</option>)}</select></label> <button type="button" className="cui-primary" disabled={disabled} onClick={()=>onCreate(type)}>Create draft from this type</button></p>;
}

function DraftForm({b,disabled,canApprove,onSave,onApprove}:{b:Blueprint;disabled:boolean;canApprove:boolean;onSave:(body:Record<string,unknown>)=>void;onApprove:()=>void}){
 const [type,setType]=useState(b.businessType),[mode,setMode]=useState(b.config.thresholds.mode),[adjust,setAdjust]=useState(String(b.config.thresholds.adjustEuro)),[redeem,setRedeem]=useState(String(b.config.thresholds.redemptionEuro)),
  [who,setWho]=useState(b.regulatedConfirmation?.confirmedBy||''),[role,setRole]=useState(b.regulatedConfirmation?.role||''),[scope,setScope]=useState(b.regulatedConfirmation?.scope||'');
 return <fieldset disabled={disabled}><legend>Edit and confirm</legend>
  <label>Business type<select value={type} onChange={e=>setType(e.target.value)}>{TYPES.map(t=><option key={t} value={t}>{t}</option>)}</select></label>
  <label>Control<select value={mode} onChange={e=>setMode(e.target.value as 'team'|'solo')}><option value="solo">One owner (cool-off, then owner approves)</option><option value="team">Two or more staff (second person approves)</option></select></label>
  <label>Adjust freely up to (€ of spend)<input inputMode="decimal" value={adjust} onChange={e=>setAdjust(e.target.value)}/></label>
  <label>Second look above (€ reward)<input inputMode="decimal" value={redeem} onChange={e=>setRedeem(e.target.value)}/></label>
  {type==='health'&&<><p className="am-note">A health program stays a draft until the client’s own adviser has confirmed in writing.</p><label>Adviser<input value={who} onChange={e=>setWho(e.target.value)}/></label><label>Role<input value={role} onChange={e=>setRole(e.target.value)}/></label><label>What was confirmed<input value={scope} onChange={e=>setScope(e.target.value)}/></label></>}
  <button type="button" className="cui-secondary" onClick={()=>onSave({businessType:type,mode,adjustEuro:Number(adjust),redemptionEuro:Number(redeem),...(type==='health'?{regulatedConfirmation:{confirmedBy:who,role,at:b.regulatedConfirmation?.at||new Date().toISOString(),scope}}:{})})}>Save and confirm type</button>
  {canApprove&&<button type="button" className="cui-primary" onClick={onApprove}>Approve (a second operator)</button>}
 </fieldset>;
}

/** Reward names and prices for the draft. Suggestions follow the business type; anything can be renamed. Alcohol, tobacco, cash and prize draws are refused on save. */
function RewardEditor({b,disabled,onSave}:{b:Blueprint;disabled:boolean;onSave:(body:Record<string,unknown>)=>void}){
 const [programs,setPrograms]=useState<Program[]>(()=>structuredClone(b.config.programs)),[locale,setLocale]=useState<'lt'|'en'>(b.config.wording?.locale||'lt');
 const edit=(pi:number,ri:number,patch:Partial<Reward>)=>setPrograms(ps=>ps.map((p,i)=>i!==pi?p:{...p,rewards:p.rewards.map((r,j)=>j!==ri?r:{...r,...patch})}));
 return <fieldset disabled={disabled}><legend>Rewards and their wording</legend>
  {programs.map((p,pi)=><div key={p.key}><p><strong>{p.name}</strong> ({p.unit})</p>{p.rewards.length===0&&<p className="am-note">No rewards in this program.</p>}
   {p.rewards.map((r,ri)=><p key={r.key}><label>Name<input value={r.name} maxLength={80} onChange={e=>edit(pi,ri,{name:e.target.value})}/></label> <label>Price ({p.unit})<input inputMode="numeric" value={String(r.cost)} onChange={e=>edit(pi,ri,{cost:Math.trunc(Number(e.target.value))||0})}/></label></p>)}</div>)}
  <label>Language<select value={locale} onChange={e=>setLocale(e.target.value as 'lt'|'en')}><option value="lt">Lithuanian</option><option value="en">English</option></select></label>
  <button type="button" className="cui-secondary" onClick={()=>onSave({programs,locale})}>Save reward wording</button>
  <button type="button" className="cui-secondary" onClick={()=>onSave({suggestRewards:true,locale})}>Use suggestions for {b.businessType}</button>
 </fieldset>;
}
