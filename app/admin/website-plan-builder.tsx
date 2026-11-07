'use client';

import {useEffect,useRef,useState,type FormEvent} from 'react';
import {
  buildWebsiteImplementationPlan,websitePlanGoals,websitePlanGroups,websitePlanPhases,
  type WebsiteImplementationPlan,type WebsitePlanGoal,type WebsitePlanInput,
} from '@/lib/website-implementation-plan';
import {observeWebsiteZip,websitePlanUrl,type WebsiteObservation} from '@/lib/website-plan-observation';
import {exportWebsiteImplementationPlan} from '@/lib/website-plan-export';
import {projectZipByteLimit} from '@/lib/project-zip-audit';

type Props={
  projectKey?:string;
  initialWebsite?:string;
  initialName?:string;
  initialCategory?:string;
  projectSelection?:string[];
  busy?:boolean;
  onAddToMap?:(ids:string[])=>void;
};

export function WebsitePlanBuilder({
  projectKey,initialWebsite='',initialName='',initialCategory='',projectSelection,busy,onAddToMap,
}:Props){
  const [source,setSource]=useState<'url'|'zip'>('url');
  const [goals,setGoals]=useState<WebsitePlanGoal[]>([]);
  const [plan,setPlan]=useState<WebsiteImplementationPlan|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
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
    setPlan(null);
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
        if(!response.ok)throw Error(body.error||'The website could not be reviewed.');
        observation=body;
      }
      const result=await buildWebsiteImplementationPlan(observation,{
        businessName:String(data.get('business')||''),
        category:String(data.get('category')||''),goals,
        runtime:data.get('runtime') as WebsitePlanInput['runtime'],projectSelection,
      });
      if(controller.signal.aborted)return;
      setPlan(result);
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
    link.download=`Growthfinal-website-plan-${plan.version}.html`;
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
  }
  return <section className="wp-builder">
    <header>
      <p className="cui-eyebrow">WEBSITE TO IMPLEMENTATION PLAN</p>
      <h3>Plan improvements for a business</h3>
      <p>Start with a public website or its source ZIP. Review what the site already shows, which modules fit, and the proposed version to build.</p>
    </header>
    <form onSubmit={prepare} onChange={()=>{setPlan(null);setError('');}}>
      <fieldset disabled={loading||busy}>
        <legend>Website source</legend>
        <div className="wp-options">
          <label><input type="radio" name="source" value="url" checked={source==='url'} onChange={()=>setSource('url')}/> Public website link</label>
          <label><input type="radio" name="source" value="zip" checked={source==='zip'} onChange={()=>setSource('zip')}/> Website ZIP</label>
        </div>
        {source==='url'?<label key="url" className="wp-field">
          Website address
          <input name="website" inputMode="url" defaultValue={initialWebsite} placeholder="https://yourbusiness.com" maxLength={1000} required/>
          <small>Use a public page without login details, query parameters or a fragment. The collector reads the page’s initial HTML.</small>
        </label>:<label key="zip" className="wp-field">
          Source ZIP
          <input name="archive" type="file" accept=".zip,application/zip" required/>
          <small>Choose a ZIP you have permission to review, up to 25 MiB. It stays in this browser. File paths and a small static homepage provide the evidence.</small>
        </label>}
        <div className="wp-fields">
          <label className="wp-field">Business name<input name="business" defaultValue={initialName} placeholder="Business name" maxLength={160}/></label>
          <label className="wp-field">Business type<input name="category" defaultValue={initialCategory} placeholder="Restaurant, clinic, shop…" maxLength={120}/></label>
          <label className="wp-field">Build target<select name="runtime" defaultValue="auto">
            <option value="auto">Recommend a target</option>
            <option value="node">Node.js</option>
            <option value="php">PHP</option>
          </select></label>
        </div>
        <div className="wp-options" role="group" aria-label="Business goals">
          {websitePlanGoals.map(goal=><label key={goal.id}>
            <input type="checkbox" checked={goals.includes(goal.id)} onChange={event=>setGoals(current=>event.target.checked?[...current,goal.id]:current.filter(id=>id!==goal.id))}/>
            {goal.label}
          </label>)}
        </div>
        <button className="cui-primary" type="submit">{loading?'Reviewing the website…':'Generate implementation plan'}</button>
      </fieldset>
    </form>
    {loading&&<p role="status">Preparing the evidence and checking the module catalog.</p>}
    {error&&<p className="po-notice error" role="alert">{error}</p>}
    {plan&&<section className="wp-result" ref={resultRef} tabIndex={-1} aria-label="Website implementation proposal">
      <div className="wp-result-header">
        <div><p className="cui-eyebrow">PROPOSAL FOR REVIEW</p><h4>{plan.businessName}</h4><code>{plan.version}</code></div>
        <div className="wp-options">
          <button className="cui-primary" type="button" onClick={download}>Download client proposal</button>
          {onAddToMap&&<button className="cui-secondary" type="button" disabled={busy} onClick={()=>onAddToMap(plan.recipe.solutions)}>Add proposed modules to map</button>}
        </div>
      </div>
      <p><strong>{plan.recipe.target}</strong> · Growthfinal source {plan.recipe.sourceRelease}</p>
      <p>{plan.recipe.runtimeReason}</p>
      <p>{plan.recipe.requirements}</p>
      {plan.recipe.blockers.length>0&&<><h5>Adapter work to resolve</h5><ItemList items={plan.recipe.blockers}/></>}
      <details><summary>Source evidence and review limits</summary>
        <p><strong>{plan.source.label}</strong></p><p>{plan.source.scope}</p>
        <ItemList items={[...plan.source.evidence.map(row=>`${row.label} (${row.basis})`),...plan.source.notices]}/>
      </details>
      <details><summary>Build requirements and {plan.recipe.modules.length} candidate backend modules</summary>
        <ItemList items={plan.recipe.confirmations}/>
        <ItemList items={plan.recipe.modules.map(row=>`${row.title} (${row.status}). ${row.note}`)}/>
      </details>
      <p>{plan.recipe.solutions.length} areas in the proposed build · {plan.features.length} catalog areas reviewed</p>
      {websitePlanPhases.map(phase=>{
        const rows=plan.recipe.solutions.map(id=>plan.features.find(feature=>feature.id===id)!).filter(row=>row.phase===phase.id);
        return rows.length>0&&<section className="wp-phase" key={phase.id}>
          <h5>{phase.title}</h5><p>{phase.description}</p>
          {rows.map(feature=><Feature key={feature.id} feature={feature}/>)}
        </section>;
      })}
      <details className="wp-other"><summary>Other capabilities to review ({plan.features.length-plan.recipe.solutions.length})</summary>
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
    <summary><span>{feature.title}</span><small>{feature.decision}</small></summary>
    <dl>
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
