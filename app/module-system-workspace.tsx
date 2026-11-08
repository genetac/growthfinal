'use client';
import {useEffect,useRef,useState} from 'react';
import {solutions,solutionGroups} from '@/lib/solution-catalog';
import {moduleContract} from '@/lib/module-contract';
import {clientModulePackMeta} from '@/lib/client-module-packs-meta.generated';
import {moduleWorkspaceModel,normalizeModuleDraft} from '@/lib/module-workspace';
import {compileClientBackbone,type BackboneRuntime} from '@/lib/client-backbone';
import {clientSourceRelease,defaultDeliveryTarget} from '@/lib/client-runtime-packages';
import {defaultModuleChoices,presentationFor} from '@/lib/module-presentation';
import type {WebsiteImplementationPlan} from '@/lib/website-implementation-plan';
import {ModuleNodeMap} from './ui/module-node-map';
import {WebsitePlanBuilder} from './admin/website-plan-builder';
import {ModuleVisual} from './welcome/module-explorer';

export function ModuleSystemWorkspace({audience='admin',initialTab='map',initialActive='website',initialWebsite='',initialName='',initialCategory='',initialLocation=''}:{initialWebsite?:string;initialName?:string;initialCategory?:string;initialLocation?:string;audience?:'user'|'admin';initialTab?:'map'|'assess';initialActive?:string}){
  const [tab,setTab]=useState<'map'|'assess'|'review'>(initialTab),[active,setActive]=useState(solutions.some(row=>row.id===initialActive)?initialActive:'website');
  const [requested,setRequested]=useState<string[]>([]),[ready,setReady]=useState(false),[plan,setPlan]=useState<WebsiteImplementationPlan|null>(null);
  const [detail,setDetail]=useState<'overview'|'connections'|'example'|'checks'>('overview');
  const [choices,setChoices]=useState(defaultModuleChoices),[notice,setNotice]=useState('');
  const inspector=useRef<HTMLElement>(null);
  const model=moduleWorkspaceModel(requested),solution=solutions.find(row=>row.id===active)!,contract=moduleContract(active);
  const packs=clientModulePackMeta.filter(pack=>(pack.solutions as readonly string[]).includes(active));
  const feature=plan?.features.find(row=>row.id===active);
  const links=model.links.filter(link=>link.from===active||link.to===active);
  useEffect(()=>{let disposed=false;queueMicrotask(()=>{if(disposed)return;try{setRequested(normalizeModuleDraft(JSON.parse(sessionStorage.getItem('growth-module-map-v1')||'[]')));}catch{}setReady(true);});return()=>{disposed=true;};},[]);
  useEffect(()=>{if(ready)try{sessionStorage.setItem('growth-module-map-v1',JSON.stringify(requested));}catch{}},[requested,ready]);
  function select(id:string){setActive(id);setDetail('overview');if(window.matchMedia('(max-width:1000px)').matches)requestAnimationFrame(()=>{inspector.current?.focus({preventScroll:true});inspector.current?.scrollIntoView({block:'start'});});}
  function toggle(){setRequested(current=>current.includes(active)?current.filter(id=>id!==active):[...current,active]);setNotice('Build selection updated. Required modules are included automatically.');}
  function reviewPlan(value:WebsiteImplementationPlan){setPlan(value);}
  function addPlan(ids:string[]){setRequested(normalizeModuleDraft(ids));setTab('map');setNotice('The proposed scope is on the map. Review detected features before adding or replacing anything.');}
  function download(){const blob=new Blob([JSON.stringify({schemaVersion:1,selected:model.selected,requested:model.explicit,required:model.required,connections:model.links.filter(link=>model.selected.includes(link.from)&&model.selected.includes(link.to)),scanVersion:plan?.version||null,boundary:'Review draft. No modules installed or providers connected.'},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download='Growthfinal-module-build-plan.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
  return <section className="ms-workspace">
    <header className="ms-heading"><div><p className="ms-eyebrow">GROWTHFINAL / CONNECTED BUSINESS</p><h1>Your business, connected.</h1><p>See what each module does, what works together, and what your website needs next.</p></div><div className="ms-heading-actions"><button className="cui-primary" onClick={()=>setTab(tab==='map'?'assess':'map')}>{tab==='map'?'Assess a website ↗':'Back to module map'}</button></div></header>
    <div className="ms-steps"><button aria-pressed={tab==='map'} onClick={()=>setTab('map')}><span>01</span><strong>Explore & connect</strong><small>{solutions.length} modules, one map</small></button><button aria-pressed={tab==='assess'} onClick={()=>setTab('assess')}><span>02</span><strong>Assess your website</strong><small>Link or source ZIP</small></button><button aria-pressed={tab==='review'} onClick={()=>setTab('review')} disabled={!model.selected.length}><span>03</span><strong>Review the build</strong><small>{model.selected.length} selected · configuration & steps</small></button></div>
    {notice&&<p className="ms-notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss selection message">×</button></p>}
    <div hidden={tab!=='assess'}><WebsitePlanBuilder initialWebsite={initialWebsite} initialName={initialName} initialCategory={initialCategory} initialLocation={initialLocation} onPlanReady={reviewPlan} onAddToMap={addPlan}/></div>
    {tab==='review'&&<ModuleBuildReview ids={model.selected} required={model.required} plan={plan} onExport={download} onModule={id=>{select(id);setTab('map');}}/>}
    {tab==='map'&&<>
      <div className="ms-map-heading"><div><h2>{plan?plan.businessName:'Implementation map'}</h2><p>{plan?`${plan.review.pages} pages checked · ${plan.features.filter(row=>row.assessment.state==='needs-improvement').length} module areas with observed gaps`:'Choose any module. Explore its example, then add it to your build.'}</p></div><div><span>{model.explicit.length} chosen + {model.required.length} required</span>{requested.length>0&&<a className="cui-secondary" href="/app?view=plan&fromMap=1">Review client scope ↗</a>}<button className="cui-secondary" disabled={!requested.length} onClick={()=>{setRequested([]);setNotice('Build selection cleared. Scan evidence is retained for this session.');}}>Clear selection</button></div></div>
      <div className="ms-connected-layout">
        <ModuleNodeMap selected={model.selected} active={active} onActive={select} businessName={plan?.businessName} statuses={Object.fromEntries(plan?.features.map(row=>[row.id,row.assessment])??[])}/>
        <aside className="ms-inspector" aria-label="Selected module details" ref={inspector} tabIndex={-1}>
          <p className="ms-eyebrow">{solutionGroups.find(row=>row[0]===solution.group)?.[1]}</p><h2>{solution.title}</h2><p>{packs[0]?.story.plain||solution.outcome}</p>
          <div className="ms-module-state"><span>{feature?.assessment.label||'Available capability'}</span><small>{packs.length?'Node + PHP module source':solution.delivery==='engine'?'Growthfinal engine':solution.modules.length?'Client kit foundation':'Scoped integration or service'}</small></div>
          <button className="cui-primary ms-select" onClick={toggle} disabled={model.required.includes(active)}>{model.required.includes(active)?'Required by your selection':requested.includes(active)?'Remove from build':'Add to build'}</button>
          <div className="ms-detail-tabs" role="group" aria-label="Module detail view">{(['overview','connections','example','checks'] as const).map(value=><button key={value} aria-pressed={detail===value} onClick={()=>setDetail(value)}>{value==='overview'?'Purpose':value==='connections'?'Connections':value==='example'?'Example':'Verify'}</button>)}</div>
          {detail==='overview'&&<div className="ms-detail-content"><h3>Why it helps</h3><p>{packs[0]?.story.benefit||solution.outcome}</p>{feature&&<><h3>What the scan found</h3><p>{feature.assessment.summary}</p>{feature.evidence.length>0&&<ul>{feature.evidence.map(e=><li key={e}>{e}</li>)}</ul>}{feature.assessment.gaps.map((gap,i)=><div className="ms-gap" key={i}><strong>{gap.label}</strong><p>{gap.detail}</p><small>{gap.source}</small></div>)}</>}
            <h3>How it works</h3><ol>{(packs[0]?.story.steps||contract.work.slice(0,4)).map(step=><li key={step}>{step}</li>)}</ol>
            <details><summary>Current source and delivery scope</summary><p>{contract.unit}</p>{packs.length?packs.map(pack=><p key={pack.id}>{pack.node}</p>):<ul>{contract.existing.map(item=><li key={item}>{item}</li>)}</ul>}</details>
          </div>}
          {detail==='connections'&&<div className="ms-detail-content"><h3>How this module connects</h3><p>Requirements are added to your selection. Optional partners can be reviewed individually.</p>{links.map((link,i)=>{const other=solutions.find(row=>row.id===(link.from===active?link.to:link.from))!;return <article className="ms-relation" key={i}><button onClick={()=>select(other.id)}>{other.title} ↗</button><span>{link.kind==='required'?(link.from===active?'Requires':'Required by'):link.kind==='conditional'?'Optional connection':link.kind}{model.selected.includes(other.id)?' · in your build':''}</span><p>{link.when} {link.reason}</p></article>;})}{!links.length&&<p>This capability has no declared module dependency. Confirm its data sources and access during review.</p>}</div>}
          {detail==='example'&&<div className="ms-detail-content"><h3>See the experience</h3>{presentationFor(active).preview==='path'&&packs.length?<>{packs.map(pack=><PackExample key={pack.id} pack={pack}/>)}</>:<><p className="ms-example-note">Alma Chaab kit reference · isolated sample content. No client data is copied into your project.</p><ModuleVisual key={active} id={active} choices={choices} onChoices={setChoices} disabled={false}/></>}</div>}
          {detail==='checks'&&<div className="ms-detail-content"><h3>Ready when these checks pass</h3><ul>{contract.checks.map(check=><li key={check.id}>{check.expected}</li>)}</ul><h3>Inputs to prepare</h3><ul>{contract.inputs.map(input=><li key={input}>{input}</li>)}</ul><p className="ms-example-note">Checks are acceptance criteria. A module preview or source file is not proof that this client’s setup has passed.</p>{audience==='admin'&&<a href="/admin?view=projects">Open projects to record implementation and verification ↗</a>}</div>}
        </aside>
      </div>
    </>}
  </section>;
}

function ModuleBuildReview({ids,required,plan,onExport,onModule}:{ids:string[];required:string[];plan:WebsiteImplementationPlan|null;onExport:()=>void;onModule:(id:string)=>void}){
  const [runtime,setRuntime]=useState<BackboneRuntime>(plan?.recipe.runtime??'node');
  const rows=solutions.filter(row=>ids.includes(row.id)),ordered=new Set<string>();
  function visit(id:string){if(ordered.has(id))return;for(const dependency of solutions.find(row=>row.id===id)!.requires)visit(dependency);ordered.add(id);}
  for(const row of rows)visit(row.id);
  const compiled=compileClientBackbone({schemaVersion:1,clientId:'module-map-review',displayName:'Module build review',runtime,vertical:ids.includes('restaurant-menu')||ids.includes('table-reservations')?'restaurant':'general',origin:'',designId:'module-map-review',market:{city:'',country:'',locale:'',timeZone:'',currency:''},modules:[...new Set(rows.flatMap(row=>row.modules))],deliveryTarget:defaultDeliveryTarget(runtime)});
  return <section className="ms-build-review"><header><div><p className="ms-eyebrow">PROPOSED BUILD / REVIEW REQUIRED</p><h2>{plan?.businessName||'Your selected system'}</h2><p>{ids.length} capability areas · {compiled.modules.length} backend modules · source {clientSourceRelease}</p></div><button className="cui-secondary" onClick={onExport}>Export module draft</button></header><div className="ms-runtime-row"><label>Review runtime<select value={runtime} onChange={event=>setRuntime(event.target.value as BackboneRuntime)}><option value="node">Node.js</option><option value="php">PHP</option></select></label><p>Both targets use their existing Growthfinal foundations. Review adapter requirements before choosing a host.</p><a className="cui-primary" href="/app?view=plan&fromMap=1">Review client scope ↗</a></div>{compiled.blockers.length>0&&<div className="ms-gap"><strong>Resolve before build</strong><ul>{compiled.blockers.map((row,index)=><li key={index}>{row.message}</li>)}</ul></div>}<details><summary>Hosting and setup inputs to confirm</summary><ul>{compiled.missingInputs.map(input=><li key={input}>{input}</li>)}</ul></details><h3>Implementation order</h3><p>Required capabilities appear before the modules that use them. Existing workflows are retained after verification.</p><ol className="ms-build-list">{[...ordered].map(id=>{const row=solutions.find(row=>row.id===id)!,assessment=plan?.features.find(feature=>feature.id===id)?.assessment;return <li key={id}><div><button onClick={()=>onModule(id)}>{row.title} ↗</button><small>{required.includes(id)?'Required by selection':'Chosen scope'}{assessment?' · '+assessment.label:''}</small><p>{row.outcome}</p><details><summary>Implementation and acceptance</summary><ol>{moduleContract(id).work.map(work=><li key={work}>{work}</li>)}</ol><p><strong>Verify:</strong> {row.acceptance}</p></details></div></li>;})}</ol><p className="ms-example-note">This review configures a proposed scope. Use an Admin project to record the agreed build, checks and acceptance. No installation or provider connection is started here.</p></section>;
}

function PackExample({pack}:{pack:typeof clientModulePackMeta[number]}){
  const [step,setStep]=useState(0);
  return <div className="ms-pack-example"><span>ILLUSTRATIVE WORKFLOW</span><h4>{pack.story.headline}</h4><p>{pack.story.example}</p><div className="ms-example-progress">{pack.story.steps.map((label,index)=><button key={label} aria-pressed={step===index} onClick={()=>setStep(index)}><b>{index+1}</b>{label}</button>)}</div><p>{pack.story.steps[step]}</p><small>This walkthrough explains the implemented source workflow. Test the actual client module on its chosen runtime before accepting delivery.</small><details><summary>Open this module in a client installation</summary><p>{pack.acceptance}</p></details></div>;
}
