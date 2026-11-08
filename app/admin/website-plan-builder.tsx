'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {
  buildWebsiteImplementationPlan,websitePlanDirections,websitePlanGoals,websitePlanGroups,
  type WebsiteImplementationPlan,type WebsitePlanDirection,type WebsitePlanGoal,type WebsitePlanInput,
} from '@/lib/website-implementation-plan';
import {observeWebsiteZip,websitePlanUrl,uncollectedWebsite,type WebsiteObservation} from '@/lib/website-plan-observation';
import {exportWebsiteImplementationPlan} from '@/lib/website-plan-export';
import {projectZipByteLimit} from '@/lib/project-zip-audit';

type Props={
  projectKey?:string;
  initialWebsite?:string;
  initialName?:string;
  initialCategory?:string;
  initialLocation?:string;
  projectSelection?:string[];
  busy?:boolean;
  onAddToMap?:(ids:string[])=>void;
  onPlanReady?:(plan:WebsiteImplementationPlan)=>void;
};

export function WebsitePlanBuilder({
  projectKey,initialWebsite='',initialName='',initialCategory='',initialLocation='',projectSelection,busy,onAddToMap,onPlanReady,
}:Props){
  const [source,setSource]=useState<'url'|'zip'>('url');
  const [goals,setGoals]=useState<WebsitePlanGoal[]>([]);
  const [direction,setDirection]=useState<WebsitePlanDirection>('visibility');
  const [plans,setPlans]=useState<WebsiteImplementationPlan[]>([]);
  const plan=plans.find(option=>option.direction?.id===direction)??plans[0];
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [authRequired,setAuthRequired]=useState(false);
  const [allowPreliminary,setAllowPreliminary]=useState(false);
  const running=useRef<AbortController|null>(null);
  const resultRef=useRef<HTMLElement>(null);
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
    try{
      let observation:WebsiteObservation;
      if(data.get('source')==='zip'){
        const archive=data.get('archive');
        if(!(archive instanceof File)||!archive.size||!archive.name.toLowerCase().endsWith('.zip'))throw Error('Choose a website ZIP file.');
        if(archive.size>projectZipByteLimit)throw Error('Choose a source ZIP of 25 MiB or less.');
        observation=await observeWebsiteZip(await archive.arrayBuffer(),archive.name);
      }else{
        const url=websitePlanUrl(String(data.get('website')||''));
        const response=await fetch('/api/website-assessment',{
          method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
          body:JSON.stringify({url:url.href,projectKey}),
        });
        const body=await response.json() as WebsiteObservation & {error?:string};
        if(!response.ok){
          if([401,403].includes(response.status)){setAuthRequired(true);throw Error('Website link scans require an authorized workspace session. Open Admin or use the local launcher. ZIP assessment runs in this browser.');}
          if(!allowPreliminary||response.status<500)throw Error(body.error||'The website could not be reviewed.');
          observation=await uncollectedWebsite(url.href,body.error||'The website could not be reviewed.');
        }else observation=body;
      }
      const input:WebsitePlanInput={
        businessName:String(data.get('business')||''),
        category:String(data.get('category')||''),
        location:String(data.get('location')||''),
        mapsWebsiteReportedMissing:data.has('maps-website-reported-missing'),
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
      if(!controller.signal.aborted)setLoading(false);
    }
  }
  function download(){
    if(!plan)return;
    const blob=new Blob([exportWebsiteImplementationPlan(plan)],{type:'text/html;charset=utf-8'});
    const url=URL.createObjectURL(blob);
    const link=document.createElement('a');
    link.href=url;
    link.download=`Growthfinal-${plan.direction?.id??'website'}-plan-${plan.version}.html`;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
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
      if(!(event.target instanceof HTMLInputElement&&event.target.name==='proposal-direction'))setPlans([]);
      setError('');
    }}>
      <fieldset disabled={loading||busy}>
        <legend>Website source</legend>
        <div className="wp-options">
          <label><input type="radio" name="source" value="url" checked={source==='url'} onChange={()=>setSource('url')}/> Public website link</label>
          <label><input type="radio" name="source" value="zip" checked={source==='zip'} onChange={()=>setSource('zip')}/> Website ZIP</label>
        </div>
        {source==='url'?<label key="url" className="wp-field">
          Website address
          <input name="website" inputMode="url" defaultValue={initialWebsite} placeholder="https://yourbusiness.com" maxLength={1000} required/>
          <small>Checks up to four public pages. Use a public address without login details, query parameters or a fragment.</small>
        </label>:<label key="zip" className="wp-field">
          Source ZIP
          <input name="archive" type="file" accept=".zip,application/zip" required/>
          <small>Up to 25 MiB. Inspects first-party routes, module declarations and up to 12 static pages in this browser. Source code is never run. A source-only app needs a rendered page scan for visual and page-quality checks.</small>
        </label>}
        <div className="wp-fields">
          <label className="wp-field">Business name<input name="business" defaultValue={initialName} placeholder="Business name" maxLength={160}/></label>
          <label className="wp-field">Business type<input name="category" defaultValue={initialCategory} placeholder="Restaurant, clinic, shop…" maxLength={120}/></label>
          {source==='url'&&<label className="wp-field">City or address<input name="location" defaultValue={initialLocation} placeholder="City or street address" maxLength={160}/></label>}
        </div>
        {source==='url'?<>
          <fieldset className="wp-directions">
            <legend>Proposal to review first</legend>
            <div className="wp-direction-grid">
              {websitePlanDirections.map(option=><label className="wp-direction" key={option.id}>
                <input type="radio" name="proposal-direction" value={option.id} checked={direction===option.id} onChange={()=>setDirection(option.id)}/>
                <span><strong>{option.title}</strong><small>{option.description}</small></span>
              </label>)}
            </div>
          </fieldset>
          <div className="wp-options">
            <label><input type="checkbox" name="maps-website-reported-missing"/> Website link reported missing on Google Maps</label>
            <label><input type="checkbox" checked={allowPreliminary} onChange={event=>setAllowPreliminary(event.target.checked)}/> If collection fails, prepare a preliminary plan using my details and goals</label>
          </div>
          <details className="wp-build-options"><summary>Set rebuild goals or hosting preferences</summary>{buildOptions}</details>
        </>:buildOptions}
        <button className="cui-primary" type="submit">{loading?'Reviewing the website…':source==='url'?'Scan website and prepare both proposals':'Generate implementation plan'}</button>
      </fieldset>
    </form>
    {loading&&<p role="status">Preparing the evidence and checking the module catalog.</p>}
    {error&&<div className="po-notice error" role="alert"><p>{error}</p>{!authRequired&&<p>For local scans, restart with <code>npm.cmd run local:start</code>. You can also choose a source ZIP or enable a preliminary plan above.</p>}<a href="/admin?view=system">Open system checks ↗</a></div>}
    {plan&&<section className="wp-result" ref={resultRef} tabIndex={-1} aria-label="Website implementation proposal">
      <div className="wp-result-header">
        <div><p className="cui-eyebrow">PROPOSAL FOR REVIEW</p><h4>{plan.businessName}</h4>
          {plan.direction&&<p><strong>{plan.direction.title}</strong></p>}<code>{plan.version}</code></div>
        <div className="wp-options">
          <button className="cui-primary" type="button" onClick={download}>Download client proposal</button>
          {onAddToMap&&<button className="cui-secondary" type="button" disabled={busy} onClick={()=>onAddToMap(plan.recipe.solutions)}>Review findings on module map</button>}
        </div>
      </div>
      {plan.direction&&<div className="wp-options" role="group" aria-label="Switch proposal">
        {websitePlanDirections.map(option=><button className="cui-secondary wp-proposal-tab" key={option.id} type="button"
          aria-pressed={direction===option.id} onClick={()=>{setDirection(option.id);const next=plans.find(plan=>plan.direction?.id===option.id);if(next)onPlanReady?.(next);}}>
          {option.id==='visibility'?'Visibility proposal':'Rebuild proposal'}
        </button>)}
      </div>}
      <div className="wp-score-summary"><div><small>{plan.review.label}</small><strong>{plan.review.score===null?'Not measured':plan.review.score+' / 100'}</strong></div><div><strong>{plan.review.pages}</strong><small>pages inspected</small></div><div><strong>{plan.review.passed}</strong><small>checks passed</small></div><div><strong>{plan.review.failed}</strong><small>checks need review</small></div></div>
      <p className="wp-method">{plan.review.method}</p>
      {plan.review.collection==='unavailable'&&<p className="po-notice error">Collection unavailable. This is a preliminary plan; no website measurements have been established.</p>}
      {plan.review.checks.length>0&&<details open><summary>Observed gaps and source pages</summary><div className="wp-check-list">{plan.review.checks.filter(row=>row.state==='fail').map((row,i)=><article key={i}><strong>{row.label}</strong><p>{row.detail}</p><small>{row.source}</small></article>)}{!plan.review.failed&&<p>No failed checks in the inspected static markup. Test the live journeys before accepting the site.</p>}</div><details><summary>All {plan.review.checked} completed checks</summary><ItemList items={plan.review.checks.filter(row=>row.state!=='not-checked').map(row=>`${row.label}: ${row.state} · ${row.source}`)}/></details></details>}
      {plan.maps&&<div className="wp-maps">
        <h5>Google Maps website link</h5>
        <p>{plan.maps.finding}</p>
        {plan.maps.searchUrl&&<a href={plan.maps.searchUrl} target="_blank" rel="noopener noreferrer">Find the listing on Google Maps</a>}
      </div>}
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
