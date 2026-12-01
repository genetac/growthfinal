'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {useBotCheck} from '../ui/bot-check';
import {
  buildWebsiteImplementationPlan,websitePlanDirections,websitePlanGoals,websitePlanGroups,
  type WebsiteImplementationPlan,type WebsitePlanDirection,type WebsitePlanGoal,type WebsitePlanInput,
} from '@/lib/website-implementation-plan';
import {observeWebsiteZip,websitePlanUrl,uncollectedWebsite,type WebsiteObservation} from '@/lib/website-plan-observation';
import {exportWebsiteImplementationPlan} from '@/lib/website-plan-export';
import {connectionDeliveryModes,type ConnectionDeliveryMode} from '@/lib/module-connections';
import {solutions} from '@/lib/solution-catalog';
import {GrowthPlanReview} from '../growth-plan-review';
import {projectZipByteLimit} from '@/lib/project-zip-audit';
import type {WebsiteResearchContext} from '@/lib/website-growth-research';
import {WebsiteResearchReview} from '../website-research-review';
import {ProposalJourneyPreview} from '../proposal-journey-preview';
import {reviewWebsiteProposal} from '@/lib/proposal-review-handoff';

type Props={
  initialBusinessId?:string;
  clientScanToken?:string;
  onInspectModule?:(id:string)=>void;
  projectKey?:string;
  initialWebsite?:string;
  initialName?:string;
  initialCategory?:string;
  initialLocation?:string;
  projectSelection?:string[];
  busy?:boolean;
  onAddToMap?:(ids:string[])=>void;
  onPlanReady?:(plan:WebsiteImplementationPlan)=>void;
  onPlanInvalidated?:()=>void;
};

export function WebsitePlanBuilder({
  initialBusinessId='',clientScanToken,onInspectModule,projectKey,initialWebsite='',initialName='',initialCategory='',initialLocation='',projectSelection,busy,onAddToMap,onPlanReady,onPlanInvalidated,
}:Props){
  const [source,setSource]=useState<'url'|'zip'|'research'>(initialBusinessId&&!clientScanToken?'research':'url');
  const [researchContext,setResearchContext]=useState<WebsiteResearchContext|null>(null),[researchError,setResearchError]=useState('');
  const [goals,setGoals]=useState<WebsitePlanGoal[]>([]);
  const bot=useBotCheck();
  const [direction,setDirection]=useState<WebsitePlanDirection>('visibility');
  const [plans,setPlans]=useState<WebsiteImplementationPlan[]>([]);
  const plan=plans.find(option=>option.direction?.id===direction)??plans[0];
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [authRequired,setAuthRequired]=useState(false);
  const [existingModules,setExistingModules]=useState<string[]>([]);
  const [existingSearch,setExistingSearch]=useState('');
  const [connectionDelivery,setConnectionDelivery]=useState<ConnectionDeliveryMode>('guide');
  const [allowPreliminary,setAllowPreliminary]=useState(false);
  const running=useRef<AbortController|null>(null);
  const resultRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!initialBusinessId||clientScanToken)return;
    const controller=new AbortController();
    void fetch('/api/unified-dossier?'+new URLSearchParams({businessId:initialBusinessId,purpose:'website-proposal'}),{cache:'no-store',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(20000)])})
      .then(async response=>{const value=await response.json() as WebsiteResearchContext&{error?:string};if(!response.ok||value.businessId!==initialBusinessId)throw Error(value.error||'Saved research could not be linked.');return value;})
      .then(value=>{if(!controller.signal.aborted)setResearchContext(value);})
      .catch(cause=>{if(!controller.signal.aborted)setResearchError(cause instanceof Error?cause.message:'Saved research is unavailable.');});
    return()=>controller.abort();
  },[initialBusinessId,clientScanToken]);
  useEffect(()=>()=>running.current?.abort(),[]);
  async function prepare(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(running.current)return;
    const data=new FormData(event.currentTarget);
    const controller=new AbortController();
    running.current=controller;
    setLoading(true);
    setError('');
    setAuthRequired(false);
    setPlans([]);
    onPlanInvalidated?.();
    try{
      let observation:WebsiteObservation;
      if(source==='research'){
        if(!researchContext||researchContext.businessId!==initialBusinessId)throw Error(researchError||'Wait for the saved research, or choose a URL / ZIP review.');
        observation=researchContext.observation;
      }else if(data.get('source')==='zip'){
        const archive=data.get('archive');
        if(!(archive instanceof File)||!archive.size||!archive.name.toLowerCase().endsWith('.zip'))throw Error('Choose a website ZIP file.');
        if(archive.size>projectZipByteLimit)throw Error('Choose a source ZIP of 25 MiB or less.');
        observation=await observeWebsiteZip(await archive.arrayBuffer(),archive.name);
      }else{
        const url=websitePlanUrl(String(data.get('website')||''));
        const response=await fetch(clientScanToken?'/api/website-assessment/public':'/api/website-assessment',{
          method:'POST',headers:{'Content-Type':'application/json',...(clientScanToken?bot.headers():{})},signal:controller.signal,
          body:JSON.stringify(clientScanToken?{url:url.href,token:clientScanToken}:{url:url.href,projectKey}),
        });
        const body=await response.json() as WebsiteObservation & {error?:string};
        if(!response.ok){
          if([401,403].includes(response.status)&&!String((body as {code?:string}).code||'').startsWith('bot_check')){setAuthRequired(true);throw Error(clientScanToken?(body.error||'This client invitation is unavailable. Request a fresh link.'):'Website link scans need an active client invitation or an authorized workspace session. Open your invitation or use the local launcher. ZIP assessment runs in this browser.');}
          if(!allowPreliminary||response.status<500)throw Error(body.error||'The website could not be reviewed.');
          observation=await uncollectedWebsite(url.href,body.error||'The website could not be reviewed.');
        }else observation=body;
      }
      const input:WebsitePlanInput={
        businessName:source==='research'?researchContext!.name:String(data.get('business')||''),
        category:source==='research'?researchContext!.category:String(data.get('category')||''),
        location:source==='research'?researchContext!.city:String(data.get('location')||''),
        brief:{country:String(data.get('country')||(source==='research'?researchContext?.country:'')||''),services:String(data.get('services')||''),audience:String(data.get('audience')||''),priorities:String(data.get('priorities')||''),constraints:String(data.get('constraints')||''),suppliedBy:data.get('suppliedBy')==='worker'?'worker':data.get('suppliedBy')==='creator'?'creator':'business'},
        research:source==='research'?researchContext??undefined:undefined,
        mapsWebsiteReportedMissing:data.has('maps-website-reported-missing'),
        featureEnrichment:data.has('feature-enrichment'),
        existingModuleIds:existingModules,connectionDelivery,
        goals,runtime:data.get('runtime') as WebsitePlanInput['runtime'],projectSelection,
      };
      const result=await Promise.all(observation.kind==='url'
        ?websitePlanDirections.map(option=>buildWebsiteImplementationPlan(observation,{...input,direction:option.id}))
        :[buildWebsiteImplementationPlan(observation,input)]);
      if(controller.signal.aborted)return;
      setPlans(result);
      onPlanReady?.(result.find(option=>option.direction?.id===direction)??result[0]);
      requestAnimationFrame(()=>resultRef.current?.focus());
    }catch(error){
      if(!controller.signal.aborted)setError(error instanceof Error?error.message:'The proposal could not be prepared.');
    }finally{
      running.current=null;
      if(clientScanToken)bot.reset();
      if(!controller.signal.aborted)setLoading(false);
    }
  }
  function chooseDirection(value:WebsitePlanDirection){
    setDirection(value);
    reviewWebsiteProposal(plans,value,onPlanReady);
  }
  function download(){
    if(!plan)return;
    const blob=new Blob([exportWebsiteImplementationPlan(plan)],{type:'text/html;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;
    link.download=`Growthfinal-${plan.direction?.id??'website'}-plan-${plan.version}.html`;
    link.target='_blank';link.rel='noopener';document.body.appendChild(link);
    link.click();
    link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  const buildOptions=<>
    <label className="wp-field">Build target<select name="runtime" defaultValue="auto">
      <option value="auto">Recommend a target</option>
      <option value="node">Node.js</option>
      <option value="php">PHP</option>
    </select></label>
    <div className="wp-options" role="group" aria-label="Business goals">
      {websitePlanGoals.map(goal=><label key={goal.id}>
        <input type="checkbox" checked={goals.includes(goal.id)} onChange={event=>setGoals(current=>event.target.checked?[...current,goal.id]:current.filter(id=>id!==goal.id))}/>
        {goal.label}
      </label>)}
    </div>
  </>;
  return <section className="wp-builder">
    <header>
      <p className="cui-eyebrow">ASSESS → UNDERSTAND → IMPLEMENT</p>
      <h3>What does this website need?</h3>
      <p>Review existing features and specific gaps across the module catalog. Keep what works, improve visibility, or plan a new Growthfinal website.</p>
    </header>
    <form onSubmit={prepare} onChange={event=>{
      if(!(event.target instanceof HTMLInputElement&&event.target.name==='proposal-direction')){setPlans([]);onPlanInvalidated?.();}
      setError('');
    }}>
      <fieldset disabled={loading||busy}>
        <legend>Website source</legend>
        <div className="wp-options">
          {initialBusinessId&&!clientScanToken&&<label><input type="radio" name="source" value="research" checked={source==='research'} onChange={()=>setSource('research')}/> Saved SEO / GEO research</label>}
          <label><input type="radio" name="source" value="url" checked={source==='url'} onChange={()=>setSource('url')}/> Public website link</label>
          <label><input type="radio" name="source" value="zip" checked={source==='zip'} onChange={()=>setSource('zip')}/> Website ZIP</label>
        </div>
        {source==='research'?<div className="ms-notice"><strong>{researchContext?.name||'Loading the saved business…'}</strong><p>{researchError||researchContext?.observation.scope||'Reading this business’s existing analyzer results. This does not start a new crawl.'}</p>{researchContext&&<small>{researchContext.boundary}</small>}<a href={'/admin?'+new URLSearchParams({view:'analysis',businessId:initialBusinessId})}>Open research and refresh evidence ↗</a></div>:source==='url'?<label key="url" className="wp-field">
          Website address
          <input name="website" inputMode="url" defaultValue={initialWebsite} placeholder="https://yourbusiness.com" maxLength={1000} required/>
          <small>Checks up to four public pages. Use a public address without login details, query parameters or a fragment.</small>
          <small>{clientScanToken?'Your client invitation enables live website review.':'Link scans need an active client invitation or your authorized local/Admin session. ZIP review runs in this browser.'}</small>
        </label>:<label key="zip" className="wp-field">
          Source ZIP
          <input name="archive" type="file" accept=".zip,application/zip" required/>
          <small>Up to 25 MiB. Inspects first-party routes, module declarations and up to 12 static pages in this browser. Source code is never run. A source-only app needs a rendered page scan for visual and page-quality checks.</small>
        </label>}
        <div className="wp-fields">
          <label className="wp-field">Business name<input name="business" key={source+researchContext?.name} readOnly={source==='research'} defaultValue={source==='research'?researchContext?.name:initialName} placeholder="Business name" maxLength={160}/></label>
          <label className="wp-field">Business type<input name="category" key={source+researchContext?.category} readOnly={source==='research'} defaultValue={source==='research'?researchContext?.category:initialCategory} placeholder="Restaurant, clinic, shop…" maxLength={120}/></label>
          <label className="wp-field">City or service area<input name="location" key={source+researchContext?.city} readOnly={source==='research'} defaultValue={source==='research'?researchContext?.city:initialLocation} placeholder="City or area for local research" maxLength={160}/></label>
          <label className="wp-field">Country<input name="country" defaultValue={researchContext?.country||''} placeholder="Lithuania, United Kingdom…" maxLength={100}/></label>
        </div>
        <details className="wr-business-input"><summary>Tell us what the business needs</summary><div className="wp-fields"><label className="wp-field">Details provided by<select name="suppliedBy"><option value="business">Business / client</option><option value="creator">Growthfinal creator</option><option value="worker">Authorized worker</option></select><small>Planning attribution only; it does not change account permissions.</small></label><label className="wp-field">Services or products<textarea name="services" maxLength={1200} placeholder="Separate services with commas; include only what this business offers."/></label><label className="wp-field">Main customers<input name="audience" maxLength={500} placeholder="Who should this website help?"/></label><label className="wp-field">Problems and priorities<textarea name="priorities" maxLength={1200} placeholder="Missed enquiries, manual bookings, outdated content…"/></label><label className="wp-field">Constraints / existing systems<textarea name="constraints" maxLength={1200} placeholder="What must stay? Who handles requests? Budget or hosting constraints?"/></label></div></details>
        {source!=='zip'?<>
          <fieldset className="wp-directions">
            <legend>Proposal to review first</legend>
            <div className="wp-direction-grid">
              {websitePlanDirections.map(option=><label className="wp-direction" key={option.id}>
                <input type="radio" name="proposal-direction" value={option.id} checked={direction===option.id} onChange={()=>chooseDirection(option.id)}/>
                <span><strong>{option.title}</strong><small>{option.description}</small></span>
              </label>)}
            </div>
          </fieldset>
          <div className="wp-options">
            <label><input type="checkbox" name="maps-website-reported-missing"/> Website link reported missing on Google Maps</label>
            <label><input type="checkbox" checked={allowPreliminary} onChange={event=>setAllowPreliminary(event.target.checked)}/> If collection fails, prepare a preliminary plan using my details and goals</label>
          </div>
          <details className="wp-build-options" open><summary>Business goals and implementation preferences</summary><label className="wp-enrichment"><input type="checkbox" name="feature-enrichment"/> Add the selected features to the existing website as part of the visibility proposal</label><p>Keep the current site and plan only the approved booking, enquiry, ordering or other additions. Existing systems and integration points still need review.</p>{buildOptions}</details>
        </>:buildOptions}
        <details className="wp-build-options"><summary>Existing tools and connection support</summary><p>Tell us which capabilities you already use. These are your reports, not verified scan findings; compatible tools should be retained.</p><input aria-label="Find existing capabilities" value={existingSearch} onChange={event=>setExistingSearch(event.target.value)} placeholder="CRM, email, bookings…"/><div className="wp-existing-list">{solutions.filter(row=>!existingSearch||row.title.toLowerCase().includes(existingSearch.toLowerCase())).map(row=><label key={row.id}><input type="checkbox" checked={existingModules.includes(row.id)} onChange={event=>setExistingModules(current=>event.target.checked?[...current,row.id]:current.filter(id=>id!==row.id))}/>{row.title}</label>)}</div><label className="wp-field">Connection support<select value={connectionDelivery} onChange={event=>setConnectionDelivery(event.target.value as ConnectionDeliveryMode)}>{connectionDeliveryModes.map(mode=><option key={mode.id} value={mode.id}>{mode.title}</option>)}</select></label><p>{connectionDeliveryModes.find(mode=>mode.id===connectionDelivery)?.description} Scope and price require agreement; included work is not charged again.</p></details>
        {clientScanToken&&source==='url'&&bot.widget}
        <button className="cui-primary" type="submit">{loading?'Reviewing the website…':source==='url'?'Scan website and prepare both proposals':'Generate implementation plan'}</button>
      </fieldset>
    </form>
    {loading&&<p role="status">Preparing the evidence and checking the module catalog.</p>}
    {error&&<div className="po-notice error" role="alert"><p>{error}</p>{clientScanToken?<p>Use a source ZIP, or ask your Growthfinal contact to check this invitation and the collector. A preliminary plan is available only after a collection failure.</p>:<>{!authRequired&&<p>For local scans, restart with <code>npm.cmd run local:start</code>. You can also choose a source ZIP or enable a preliminary plan above.</p>}<a href="/admin?view=system">Open system checks ↗</a></>}</div>}
    {plan&&<section className="wp-result" ref={resultRef} tabIndex={-1} aria-label="Website implementation proposal">
      <div className="wp-result-header">
        <div><p className="cui-eyebrow">PROPOSAL FOR REVIEW</p><h4>{plan.businessName}</h4>
          {plan.direction&&<p><strong>{plan.direction.title}</strong></p>}<code>{plan.version}</code></div>
        <div className="wp-options">
          <button className="cui-primary" type="button" onClick={download}>Download client proposal</button>
          {onAddToMap&&<button className="cui-secondary" type="button" disabled={busy} onClick={()=>onAddToMap(plan.recipe.solutions)}>Review findings on module map</button>}
        </div>
      </div>
      {plan.implementationMode==='enrich-existing'&&<p className="ms-notice">Keep the existing website and add the selected capabilities through reviewed integration points. A complete website rebuild is not part of this option.</p>}
      {plan.direction&&<div className="wp-options" role="group" aria-label="Switch proposal">
        {websitePlanDirections.map(option=><button className="cui-secondary wp-proposal-tab" key={option.id} type="button"
          aria-pressed={direction===option.id} onClick={()=>chooseDirection(option.id)}>
          {option.id==='visibility'?'Visibility proposal':'Rebuild proposal'}
        </button>)}
      </div>}
      <div className="wp-score-summary"><div><small>{plan.review.label}</small><strong>{plan.review.score===null?'Not measured':plan.review.score+' / 100'}</strong></div><div><strong>{plan.review.pages}</strong><small>pages inspected</small></div><div><strong>{plan.review.passed}</strong><small>checks passed</small></div><div><strong>{plan.review.failed}</strong><small>checks need review</small></div></div>
      <p className="wp-method">{plan.review.method}</p>
      {plan.review.collection==='unavailable'&&<p className="po-notice error">Collection unavailable. This is a preliminary plan; no website measurements have been established.</p>}
      {plan.review.checks.length>0&&<details><summary>Observed gaps and source pages</summary><div className="wp-check-list">{plan.review.checks.filter(row=>row.state==='fail').map((row,i)=><article key={i}><strong>{row.label}</strong><p>{row.detail}</p><small>{row.source}</small></article>)}{!plan.review.failed&&<p>No failed checks in the inspected static markup. Test the live journeys before accepting the site.</p>}</div><details><summary>All {plan.review.checked} completed checks</summary><ItemList items={plan.review.checks.filter(row=>row.state!=='not-checked').map(row=>`${row.label}: ${row.state} · ${row.source}`)}/></details></details>}
      {plan.maps&&<div className="wp-maps">
        <h5>Google Maps website link</h5>
        <p>{plan.maps.finding}</p>
        {plan.maps.searchUrl&&<a href={plan.maps.searchUrl} target="_blank" rel="noopener noreferrer">Find the listing on Google Maps</a>}
      </div>}
      <WebsiteResearchReview research={plan.research} onInspect={onInspectModule}/>
      <ProposalJourneyPreview key={plan.version} plan={plan} onInspect={onInspectModule}/>
      <GrowthPlanReview growth={plan.growth} onInspect={onInspectModule} onChoose={onAddToMap?ids=>onAddToMap([...new Set([...plan.recipe.solutions,...ids])]):undefined}/>
      <p><strong>{plan.recipe.target}</strong>{plan.recipe.runtime&&<> · Growthfinal source {plan.recipe.sourceRelease}</>}</p>
      <p>{plan.recipe.runtimeReason}</p>
      <p>{plan.recipe.requirements}</p>
      {plan.recipe.blockers.length>0&&<><h5>Adapter work to resolve</h5><ItemList items={plan.recipe.blockers}/></>}
      <details><summary>Source evidence and review limits</summary>
        <p><strong>{plan.source.label}</strong></p><p>{plan.source.scope}</p>
        <ItemList items={[...plan.source.evidence.map(row=>`${row.label} (${row.basis})`),...plan.source.notices]}/>
      </details>
      <details><summary>{plan.recipe.runtime?`Build requirements and ${plan.recipe.modules.length} candidate backend modules`:'Access and baseline to confirm'}</summary>
        <ItemList items={plan.recipe.confirmations}/>
        <ItemList items={plan.recipe.modules.map(row=>`${row.title} (${row.status}). ${row.note}`)}/>
      </details>
      <p>{plan.recipe.solutions.length} areas in the proposal · {plan.features.length} catalog areas reviewed</p>
      {plan.phases.map(phase=>{
        const rows=plan.recipe.solutions.map(id=>plan.features.find(feature=>feature.id===id)!).filter(row=>row.phase===phase.id);
        return rows.length>0&&<section className="wp-phase" key={phase.id}>
          <h5>{phase.title}</h5><p>{phase.description}</p>
          {rows.map(feature=><Feature key={feature.id} feature={feature}/>)}
        </section>;
      })}
      <details className="wp-other"><summary>Remaining capabilities · evidence coverage ({plan.features.length-plan.recipe.solutions.length})</summary><p>These are not recommendations to buy or install. Private workflows, unvisited pages and business needs must be verified separately.</p>
        {websitePlanGroups.map(([group,label])=>{
          const rows=plan.features.filter(feature=>feature.group===group&&!feature.selected);
          return rows.length>0&&<section className="wp-phase" key={group}><h5>{label}</h5>
            {rows.map(feature=><Feature key={feature.id} feature={feature}/>)}</section>;
        })}
      </details>
      <p className="am-note">Draft for client and technical review. Confirm business details, access, scope, provider costs and launch approval before implementation.</p>
    </section>}
  </section>;
}

function ItemList({items}:{items:string[]}){
  return items.length>0&&<ul>{items.map((item,index)=><li key={index}>{item}</li>)}</ul>;
}

function Feature({feature}:{feature:WebsiteImplementationPlan['features'][number]}){
  return <details className="wp-feature">
    <summary><span>{feature.title}</span><small>{feature.assessment.label} · {feature.decision}</small></summary>
    <dl>
      <dt>Current evidence</dt><dd>{feature.assessment.summary}</dd>
      <dt>Why it fits</dt><dd>{feature.why}</dd>
      <dt>Business benefit</dt><dd>{feature.outcome}</dd>
      <dt>Scope to agree</dt><dd>{feature.scope}</dd>
      {feature.evidence.length>0&&<><dt>Website evidence</dt><dd><ItemList items={feature.evidence}/></dd></>}
      <dt>How it would work</dt><dd><ItemList items={feature.how}/></dd>
      <dt>What we need</dt><dd><ItemList items={feature.inputs}/></dd>
      {feature.dependencies.length>0&&<><dt>Related capabilities</dt><dd><ItemList items={feature.dependencies.map(row=>`${row.title} (${row.kind}). ${row.when} ${row.reason}`)}/></dd></>}
      {feature.providers.observed.length>0&&<><dt>Provider references to verify</dt><dd>{feature.providers.observed.join(', ')}</dd></>}
      {feature.providers.options.length>0&&<><dt>Provider options to review</dt><dd>{feature.providers.options.join(', ')}</dd></>}
      <dt>Delivery on this target</dt><dd>{feature.delivery}<ItemList items={feature.adapterWork}/></dd>
      <dt>How we verify</dt><dd><ItemList items={feature.checks}/></dd>
    </dl>
  </details>;
}
