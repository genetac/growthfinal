'use client';
import {useEffect,useRef,useState} from 'react';
import {solutions,solutionGroups} from '@/lib/solution-catalog';
import {moduleContract} from '@/lib/module-contract';
import {moduleReviewDraft} from '@/lib/proposal-review-handoff';
import {clientModulePackMeta} from '@/lib/client-module-packs-meta.generated';
import {moduleWorkspaceModel,normalizeModuleDraft,moduleDraftStorageKey} from '@/lib/module-workspace';
import {connectionReview,connectionDeliveryModes,internalModuleConnections,type ConnectionDeliveryMode} from '@/lib/module-connections';
import {ModuleConnectionCard} from './module-connection-card';
import {backboneModules,compileClientBackbone,type BackboneRuntime} from '@/lib/client-backbone';
import {clientSourceRelease,defaultDeliveryTarget} from '@/lib/client-runtime-packages';
import {defaultModuleChoices,presentationFor} from '@/lib/module-presentation';
import type {WebsiteImplementationPlan} from '@/lib/website-implementation-plan';
import {AtlasExplorer} from './atlas/atlas-explorer';
import {AtlasKit,AtlasCompiledPackage} from './atlas/atlas-kit';
import {atlasIntakeFit,atlasKnownKeys,type AtlasView} from '@/lib/atlas-workspace';
import {WebsitePlanBuilder} from './admin/website-plan-builder';
import {ModuleVisual} from './welcome/module-explorer';
import type {BusinessCaseView} from '@/lib/business-case';
import {businessCaseCommand,fetchBusinessCase,CASE_CHANGED_EVENT,type CaseRequestError} from './ui/business-case-client';

const CASE_SOURCE='module-workspace';
const caseKey=(explicit:readonly string[],existing:readonly string[],runtime:string)=>JSON.stringify([[...explicit].sort(),[...existing].filter(key=>!explicit.includes(key)).sort(),runtime]);

export function ModuleSystemWorkspace({initialBusinessId='',audience='admin',initialTab='map',initialActive='website',initialWebsite='',initialName='',initialCategory='',initialLocation='',clientScanToken}:{initialBusinessId?:string;clientScanToken?:string;initialWebsite?:string;initialName?:string;initialCategory?:string;initialLocation?:string;audience?:'user'|'admin';initialTab?:'map'|'assess'|'review';initialActive?:string}){
  const [tab,setTab]=useState<'map'|'assess'|'review'>(initialTab),[active,setActive]=useState(solutions.some(row=>row.id===initialActive)?initialActive:'website');
  const [requested,setRequested]=useState<string[]>([]),[ready,setReady]=useState(false),[plan,setPlan]=useState<WebsiteImplementationPlan|null>(null);
  const [connectionSupport,setConnectionSupport]=useState<ConnectionDeliveryMode>('guide');
  const [runtime,setRuntime]=useState<BackboneRuntime>('node');
  const [detail,setDetail]=useState<'overview'|'connections'|'example'|'checks'>('overview');
  const [choices,setChoices]=useState(defaultModuleChoices),[notice,setNotice]=useState('');
  const [atlasView,setAtlasView]=useState<AtlasView>('map'),[existing,setExisting]=useState<string[]>([]);
  const inspector=useRef<HTMLElement>(null);
  const draftKey=moduleDraftStorageKey(initialBusinessId,initialWebsite),existingKey=draftKey+':existing';
  const model=moduleWorkspaceModel(requested),solution=solutions.find(row=>row.id===active)!,contract=moduleContract(active);
  const packs=clientModulePackMeta.filter(pack=>(pack.solutions as readonly string[]).includes(active));
  const feature=plan?.features.find(row=>row.id===active);
  const links=model.links.filter(link=>link.from===active||link.to===active);
  useEffect(()=>{let disposed=false;queueMicrotask(()=>{if(disposed)return;try{setRequested(normalizeModuleDraft(JSON.parse(sessionStorage.getItem(draftKey)||'[]')));setExisting(atlasKnownKeys(JSON.parse(sessionStorage.getItem(existingKey)||'[]')));}catch{}setReady(true);});return()=>{disposed=true;};},[draftKey,existingKey]);
  useEffect(()=>{if(ready)try{sessionStorage.setItem(draftKey,JSON.stringify(requested));sessionStorage.setItem(existingKey,JSON.stringify(existing));}catch{}},[requested,existing,ready,draftKey,existingKey]);
  const intake=atlasIntakeFit(model.explicit);
  // Business Case (Admin with a saved business): the persisted case is authoritative; the session draft is a local cache.
  const caseEnabled=audience==='admin'&&!!initialBusinessId;
  const [caseView,setCaseView]=useState<BusinessCaseView|null>(null),[caseNote,setCaseNote]=useState(''),[caseBusy,setCaseBusy]=useState(false);
  const savedKey=useRef(''),revision=useRef(0),queue=useRef<Promise<unknown>>(Promise.resolve()),[savedSelection,setSavedSelection]=useState('');
  const localKey=caseKey(model.explicit,existing,runtime);
  function adoptCase(view:BusinessCaseView,keepLocal=false){
    setCaseView(view);
    if(!view.case)return;
    revision.current=view.case.revision;
    savedKey.current=caseKey(view.case.selection.explicit,view.case.selection.existing,view.case.runtime);setSavedSelection(savedKey.current);
    if(!keepLocal){setRequested(view.case.selection.explicit);setExisting(view.case.selection.existing);setRuntime(view.case.runtime);}
  }
  function enqueue(task:()=>Promise<void>){queue.current=queue.current.then(task,task);return queue.current;}
  async function reloadCase(message:string){try{adoptCase(await fetchBusinessCase(initialBusinessId));}catch{}setNotice(message);}
  useEffect(()=>{
    if(!caseEnabled)return;
    let disposed=false;
    queueMicrotask(()=>{void (async()=>{
      try{
        let view=await fetchBusinessCase(initialBusinessId);
        if(!view.case&&view.canOperate)view=await businessCaseCommand({command:'open',businessId:initialBusinessId},CASE_SOURCE);
        if(disposed)return;
        const fresh=!!view.case&&view.case.revision===1&&!view.case.selection.explicit.length&&!view.case.selection.existing.length;
        adoptCase(view,fresh);
        if(fresh)setCaseNote('New business case. Your current map selection will be saved to it.');
      }catch(error){if(!disposed)setCaseNote((error as Error).message+' The selection stays in this browser session only.');}
    })();});
    const changed=(event:Event)=>{const detail=(event as CustomEvent<{businessId:string;revision:number;source:string}>).detail;if(detail?.businessId===initialBusinessId&&detail.source!==CASE_SOURCE&&detail.revision>revision.current)void reloadCase('The business case was updated from the Case bar or another screen. The saved selection is shown.');};
    window.addEventListener(CASE_CHANGED_EVENT,changed);
    return()=>{disposed=true;window.removeEventListener(CASE_CHANGED_EVENT,changed);};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[caseEnabled,initialBusinessId]);
  useEffect(()=>{
    if(!caseView?.case||!caseView.canOperate||!ready||localKey===savedKey.current)return;
    const explicit=[...model.explicit],kept=existing.filter(key=>!explicit.includes(key)),chosenRuntime=runtime,direction=caseView.case.direction;
    const timer=window.setTimeout(()=>{void enqueue(async()=>{
      if(caseKey(explicit,kept,chosenRuntime)===savedKey.current)return;
      try{const view=await businessCaseCommand({command:'save-selection',businessId:initialBusinessId,revision:revision.current,selection:{explicit,existing:kept},runtime:chosenRuntime,direction},CASE_SOURCE);adoptCase(view,true);setCaseNote('');}
      catch(error){const e=error as CaseRequestError;if(e.status===409)await reloadCase('This case was changed elsewhere. The saved selection is shown; apply your change again.');else setCaseNote(e.message);}
    });},700);
    return()=>window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[localKey,caseView?.case?.revision,ready]);
  function recordAssessment(value:WebsiteImplementationPlan){
    if(!caseView?.case||!caseView.canOperate)return;
    if(value.review.collection==='unavailable'){setCaseNote('The website could not be collected, so no assessment was recorded in the case. Use a source ZIP, or choose details only when there is no website.');return;}
    void enqueue(async()=>{
      try{
        const view=await businessCaseCommand({command:'record-assessment',businessId:initialBusinessId,revision:revision.current,assessment:{version:value.version,sourceKind:value.source.kind,sourceLabel:value.source.label.slice(0,300),pages:value.review.pages,direction:value.implementationMode,
          features:value.features.slice(0,61).map(row=>({id:row.id.slice(0,80),state:row.assessment.state.slice(0,40),label:row.assessment.label.slice(0,120)}))}},CASE_SOURCE);
        adoptCase(view,true);setCaseNote('Assessment recorded in the business case against the current evidence.');
      }catch(error){const e=error as CaseRequestError;setCaseNote(e.code==='identity-unconfirmed'?'Confirm the exact business identity to record this assessment in the case.':e.message);if(e.code==='conflict')await reloadCase('The case changed while recording. Review the assessment again to record it.');}
    });
  }
  function recordProposal(){
    if(!caseView?.case)return;
    const direction=caseView.case.direction;
    setCaseBusy(true);
    void enqueue(async()=>{
      try{
        if(localKey!==savedKey.current){const kept=existing.filter(key=>!model.explicit.includes(key));adoptCase(await businessCaseCommand({command:'save-selection',businessId:initialBusinessId,revision:revision.current,selection:{explicit:model.explicit,existing:kept},runtime,direction},CASE_SOURCE),true);}
        adoptCase(await businessCaseCommand({command:'record-proposal',businessId:initialBusinessId,revision:revision.current},CASE_SOURCE),true);
        setNotice('Proposal saved to the business case. It becomes stale if the selection, evidence or identity changes.');
      }catch(error){const e=error as CaseRequestError;setCaseNote(e.code==='identity-unconfirmed'?'Confirm the exact business identity before saving a proposal.':e.message);if(e.code==='conflict')await reloadCase('This case was changed elsewhere. Review the selection and save the proposal again.');}
      finally{setCaseBusy(false);}
    });
  }
  const proposalStage=caseView?.stages.find(row=>row.id==='propose');
  function addArea(id:string){setRequested(current=>normalizeModuleDraft([...current,id]));setExisting(current=>current.filter(key=>key!==id));setNotice('Area added for review. Required foundations are included automatically.');}
  function markExisting(id:string,inPlace:boolean){setExisting(current=>inPlace?atlasKnownKeys([...current,id]):current.filter(key=>key!==id));setNotice(inPlace?'Marked as already in place. It is not priced again and stays unverified until it is checked during review.':'The area is needed again unless it is added or confirmed as already in place.');}
  function focusArea(id:string){setActive(id);setDetail('overview');}
  function handoffScope(){try{sessionStorage.setItem('growth-module-map-v1',JSON.stringify(model.explicit));}catch{setNotice('This browser could not retain the selected scope. Use the exported module draft.');}}
  function select(id:string){setActive(id);setDetail('overview');if(window.matchMedia('(max-width:1000px)').matches)requestAnimationFrame(()=>{inspector.current?.focus({preventScroll:true});inspector.current?.scrollIntoView({block:'start'});});}
  function toggle(){setRequested(current=>current.includes(active)?current.filter(id=>id!==active):[...current,active]);setNotice('Build selection updated. Required modules are included automatically.');}
  function reviewPlan(value:WebsiteImplementationPlan){setPlan(value);setConnectionSupport(value.growth.connections.delivery.id);setRuntime(value.recipe.runtime??'node');recordAssessment(value);}
  function addPlan(ids:string[]){setRequested(normalizeModuleDraft(ids));setTab('map');setNotice('The proposed scope is on the map. Review detected features before adding or replacing anything.');}
  function download(mode:ConnectionDeliveryMode){
    const blob=new Blob([JSON.stringify(moduleReviewDraft(model.explicit,runtime,mode,plan),null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='Growthfinal-module-build-plan.json';link.target='_blank';link.rel='noopener';
    document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  return <section className="ms-workspace">
    <header className="ms-heading"><div><p className="ms-eyebrow">GROWTHFINAL / CONNECTED BUSINESS</p><h1>Your business, connected.</h1><p>See what each module does, what works together, and what your website needs next.</p></div><div className="ms-heading-actions"><button className="cui-primary" onClick={()=>setTab(tab==='map'?'assess':'map')}>{tab==='map'?'Assess a website ↗':'Back to module map'}</button></div></header>
    <div className="ms-steps"><button aria-pressed={tab==='map'} onClick={()=>setTab('map')}><span>01</span><strong>Explore & connect</strong><small>{solutions.length} modules, one map</small></button><button aria-pressed={tab==='assess'} onClick={()=>setTab('assess')}><span>02</span><strong>Assess your website</strong><small>Link or source ZIP</small></button><button aria-pressed={tab==='review'} onClick={()=>setTab('review')} disabled={!model.selected.length}><span>03</span><strong>Review the build</strong><small>{model.selected.length} selected · configuration & steps</small></button></div>
    {notice&&<p className="ms-notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss selection message">×</button></p>}
    <div hidden={tab!=='assess'}><WebsitePlanBuilder initialBusinessId={initialBusinessId} clientScanToken={clientScanToken} onInspectModule={id=>{select(id);setTab('map');}} initialWebsite={initialWebsite} initialName={initialName} initialCategory={initialCategory} initialLocation={initialLocation} onPlanReady={reviewPlan} onPlanInvalidated={()=>setPlan(null)} onAddToMap={addPlan}/></div>
    {tab==='review'&&<ModuleBuildReview audience={audience} explicit={model.explicit} existing={existing} onExisting={markExisting} runtime={runtime} setRuntime={setRuntime} onScope={handoffScope} support={connectionSupport} setSupport={setConnectionSupport} onAdd={id=>setRequested(current=>normalizeModuleDraft([...current,id]))} clientScanToken={clientScanToken} ids={model.selected} required={model.required} plan={plan} onExport={download} onModule={id=>{select(id);setTab('map');}}/>}
    {tab==='map'&&<>
      <div className="ms-map-heading"><div><h2>{plan?plan.businessName:'Implementation map'}</h2><p>{plan?`${plan.review.pages} pages checked · ${plan.features.filter(row=>row.assessment.state==='needs-improvement').length} module areas with observed gaps`:'Choose any module. Explore its example, then add it to your build.'}</p></div><div><span title={intake.message} className={intake.within?'':'at-over'}>{model.explicit.length} chosen + {model.required.length} required{intake.within?'':' · over '+intake.limit}</span>{requested.length>0&&<a className="cui-secondary" onClick={handoffScope} href={'/app?'+new URLSearchParams({view:'plan',fromMap:'1',...(clientScanToken?{offer:clientScanToken}:{})})}>Review client scope ↗</a>}<button className="cui-secondary" disabled={!requested.length} onClick={()=>{setRequested([]);setNotice('Build selection cleared. Scan evidence is retained for this session.');}}>Clear selection</button>{caseView?.case&&caseView.canOperate&&<button className="cui-primary" disabled={caseBusy||!model.explicit.length} onClick={recordProposal} title={proposalStage?.why}>{caseBusy?'Saving…':proposalStage?.state==='done'?'Proposal saved ✓':proposalStage?.state==='stale'?'Save proposal again':'Save as proposal'}</button>}</div></div>
      {caseEnabled&&<p className={'ms-case-status'+(proposalStage?.state==='stale'?' is-stale':'')} role="status">{caseView?.case?<>Business case · revision {caseView.case.revision} · {localKey===savedSelection?'selection saved':'saving selection…'} · proposal {proposalStage?.state==='done'?'current':proposalStage?.state==='stale'?'stale — '+proposalStage.why:'not saved yet'}</>:caseView?'Read-only: this role can view the case but not change it.':'Loading the business case…'}{caseNote&&<span> {caseNote}</span>}</p>}
      <div className="ms-connected-layout">
        <AtlasExplorer audience={audience} view={atlasView} onView={setAtlasView} explicit={model.explicit} existing={existing} active={active} onActive={atlasView==='map'?select:focusArea} onAdd={addArea} onExisting={markExisting}
          onPreset={keys=>{setRequested(normalizeModuleDraft(keys));setNotice('Industry starter applied. It is a starting selection: remove what the business does not need and review evidence before quoting.');}}
          businessName={plan?.businessName} runtime={runtime} statuses={Object.fromEntries(plan?.features.map(row=>[row.id,row.assessment])??[])}/>
        <aside className="ms-inspector" aria-label="Selected module details" ref={inspector} tabIndex={-1}>
          <p className="ms-eyebrow">{solutionGroups.find(row=>row[0]===solution.group)?.[1]}</p><h2>{solution.title}</h2><p>{packs[0]?.story.plain||solution.outcome}</p>
          <div className="ms-module-state"><span>{feature?.assessment.label||'Available capability'}</span><small>{packs.length?'Node + PHP module source':solution.delivery==='engine'?'Growthfinal engine':solution.modules.length?'Client kit foundation':'Scoped integration or service'}</small></div>
          <button className="cui-primary ms-select" onClick={toggle} disabled={model.required.includes(active)}>{model.required.includes(active)?'Required by your selection':requested.includes(active)?'Remove from build':'Add to build'}</button>
          <div className="at-inspector-links">{atlasView!=='connect'&&<button type="button" className="cui-secondary" onClick={()=>setAtlasView('connect')}>See its full kit ↗</button>}{atlasView!=='map'&&<button type="button" className="cui-secondary" onClick={()=>setAtlasView('map')}>Show on the map</button>}{existing.includes(active)&&<small>Marked as already in place · unverified</small>}</div>
          <div className="ms-detail-tabs" role="group" aria-label="Module detail view">{(['overview','connections','example','checks'] as const).map(value=><button key={value} aria-pressed={detail===value} onClick={()=>setDetail(value)}>{value==='overview'?'Purpose':value==='connections'?'Connections':value==='example'?'Example':'Verify'}</button>)}</div>
          {detail==='overview'&&<div className="ms-detail-content"><h3>Why it helps</h3><p>{packs[0]?.story.benefit||solution.outcome}</p>{feature&&<><h3>What the scan found</h3><p>{feature.assessment.summary}</p>{feature.evidence.length>0&&<ul>{feature.evidence.map(e=><li key={e}>{e}</li>)}</ul>}{feature.assessment.gaps.map((gap,i)=><div className="ms-gap" key={i}><strong>{gap.label}</strong><p>{gap.detail}</p><small>{gap.source}</small></div>)}</>}
            <h3>How it works</h3><ol>{(packs[0]?.story.steps||contract.work.slice(0,4)).map(step=><li key={step}>{step}</li>)}</ol>
            <details><summary>Current source and delivery scope</summary><p>{contract.unit}</p>{packs.length?packs.map(pack=><p key={pack.id}>{pack.node}</p>):<ul>{contract.existing.map(item=><li key={item}>{item}</li>)}</ul>}</details>
          </div>}
          {detail==='connections'&&<div className="ms-detail-content"><h3>How this module connects</h3><p>Requirements are added to your selection. Optional partners can be reviewed individually.</p>{internalModuleConnections(active).length>0&&<details><summary>Connections inside this capability ({internalModuleConnections(active).length})</summary>{internalModuleConnections(active).map(binding=><p key={binding.consumer+binding.view}><strong>{backboneModules.find(row=>row.id===binding.consumer)?.title} ← {backboneModules.find(row=>row.id===binding.provider)?.title}</strong><br/>Declared {binding.view} read model. Source is present; verify configuration and runtime acceptance. This does not establish automatic writes or delivery.</p>)}</details>}{links.map(link=><ModuleConnectionCard key={link.id} connection={link} active={active} onInspect={select} onAdd={!model.selected.includes(link.from===active?link.to:link.from)?id=>{setRequested(current=>normalizeModuleDraft([...current,id]));setNotice('Optional capability added for review. Connection guidance is a separate scope unless included in your agreement.');}:undefined}/>)}{!links.length&&<p>This capability has no declared module dependency. Confirm its data sources and access during review.</p>}</div>}
          {detail==='example'&&<div className="ms-detail-content"><h3>See the experience</h3>{presentationFor(active).preview==='path'&&packs.length?<>{packs.map(pack=><PackExample key={pack.id} pack={pack}/>)}</>:<><p className="ms-example-note">Alma Chaab kit reference · isolated sample content. No client data is copied into your project.</p><ModuleVisual key={active} id={active} choices={choices} onChoices={setChoices} disabled={false}/></>}</div>}
          {detail==='checks'&&<div className="ms-detail-content"><h3>Actual runtime support</h3><p>Source and controlled tests are separate from verification of this business’s installation.</p>{(['node','php'] as const).map(runtime=><details key={runtime}><summary>{runtime==='node'?'Node.js':'PHP'} source and limitations</summary>{solution.modules.map(id=>{const row=backboneModules.find(module=>module.id===id)!;return <p key={id}><strong>{row.title} · {row[runtime].status}</strong><br/>{row[runtime].note}</p>;})}{!solution.modules.length&&<p>This is an engine or service workflow. Confirm its own delivery scope and required systems.</p>}</details>)}<h3>Ready when these checks pass</h3><ul>{contract.checks.map(check=><li key={check.id}>{check.expected}</li>)}</ul><h3>Inputs to prepare</h3><ul>{contract.inputs.map(input=><li key={input}>{input}</li>)}</ul><p className="ms-example-note">Checks are acceptance criteria. A module preview or source file is not proof that this client’s setup has passed.</p>{audience==='admin'&&<a href="/admin?view=projects">Open projects to record implementation and verification ↗</a>}</div>}
        </aside>
      </div>
    </>}
  </section>;
}

function ModuleBuildReview({audience,explicit,existing,onExisting,runtime,setRuntime,onScope,support,setSupport,ids,required,plan,onExport,onModule,clientScanToken,onAdd}:{audience:'user'|'admin';explicit:string[];existing:string[];onExisting:(id:string,inPlace:boolean)=>void;runtime:BackboneRuntime;setRuntime:(runtime:BackboneRuntime)=>void;onScope:()=>void;support:ConnectionDeliveryMode;setSupport:(mode:ConnectionDeliveryMode)=>void;clientScanToken?:string;ids:string[];required:string[];plan:WebsiteImplementationPlan|null;onExport:(mode:ConnectionDeliveryMode)=>void;onModule:(id:string)=>void;onAdd:(id:string)=>void}){
  const connections=connectionReview(ids,support);
  const rows=solutions.filter(row=>ids.includes(row.id)),ordered=new Set<string>();
  function visit(id:string){if(ordered.has(id))return;for(const dependency of solutions.find(row=>row.id===id)!.requires)visit(dependency);ordered.add(id);}
  for(const row of rows)visit(row.id);
  const compiled=compileClientBackbone({schemaVersion:1,clientId:'module-map-review',displayName:'Module build review',runtime,vertical:ids.includes('restaurant-menu')||ids.includes('table-reservations')?'restaurant':'general',origin:'',designId:'module-map-review',market:{city:'',country:'',locale:'',timeZone:'',currency:''},modules:[...new Set(rows.flatMap(row=>row.modules))],deliveryTarget:defaultDeliveryTarget(runtime)});
  return <section className="ms-build-review"><header><div><p className="ms-eyebrow">PROPOSED BUILD / REVIEW REQUIRED</p><h2>{plan?.businessName||'Your selected system'}</h2><p>{ids.length} capability areas · {compiled.modules.length} backend modules · source {clientSourceRelease}</p></div><button className="cui-secondary" onClick={()=>onExport(support)}>Export module draft</button></header><div className="ms-runtime-row"><label>Review runtime<select value={runtime} onChange={event=>setRuntime(event.target.value as BackboneRuntime)}><option value="node">Node.js</option><option value="php">PHP</option></select></label><p>Both targets use their existing Growthfinal foundations. Review adapter requirements before choosing a host.</p><label>Connection support<select value={support} onChange={event=>setSupport(event.target.value as ConnectionDeliveryMode)}>{connectionDeliveryModes.map(mode=><option key={mode.id} value={mode.id}>{mode.title}</option>)}</select></label><a className="cui-primary" onClick={onScope} href={'/app?'+new URLSearchParams({view:'plan',fromMap:'1',...(clientScanToken?{offer:clientScanToken}:{})})}>Review client scope ↗</a></div>{compiled.blockers.length>0&&<div className="ms-gap"><strong>Resolve before build</strong><ul>{compiled.blockers.map((row,index)=><li key={index}>{row.message}</li>)}</ul></div>}<AtlasKit explicit={explicit} existing={existing} runtime={runtime} audience={audience} onInspect={onModule} onAdd={onAdd} onExisting={onExisting} showBuild={false} title={plan?.businessName?plan.businessName+': what this build brings with it':'What this build brings with it'}/>{audience==='admin'&&<AtlasCompiledPackage explicit={explicit} runtime={runtime}/>}<details><summary>Hosting and setup inputs to confirm</summary><ul>{compiled.missingInputs.map(input=><li key={input}>{input}</li>)}</ul></details><details className="gp-connections"><summary>Recommended optional connections ({connections.recommendations.length})</summary>{connections.recommendations.map(c=><ModuleConnectionCard key={c.id} connection={c} onInspect={onModule} onAdd={onAdd}/>)}</details><details className="gp-connections"><summary>Connection work within this build ({connections.links.length})</summary>{connections.links.map(c=><ModuleConnectionCard key={c.id} connection={c} onInspect={onModule}/>)}</details><h3>Implementation order</h3><p>Required capabilities appear before the modules that use them. Existing workflows are retained after verification.</p><ol className="ms-build-list">{[...ordered].map(id=>{const row=solutions.find(row=>row.id===id)!,assessment=plan?.features.find(feature=>feature.id===id)?.assessment;return <li key={id}><div><button onClick={()=>onModule(id)}>{row.title} ↗</button><small>{required.includes(id)?'Required by selection':'Chosen scope'}{assessment?' · '+assessment.label:''}</small><p>{row.outcome}</p><details><summary>Implementation and acceptance</summary><ol>{moduleContract(id).work.map(work=><li key={work}>{work}</li>)}</ol><p><strong>Verify:</strong> {row.acceptance}</p></details></div></li>;})}</ol><p className="ms-example-note">This review configures a proposed scope. Use an Admin project to record the agreed build, checks and acceptance. No installation or provider connection is started here.</p></section>;
}

function PackExample({pack}:{pack:typeof clientModulePackMeta[number]}){
  const [step,setStep]=useState(0);
  return <div className="ms-pack-example"><span>ILLUSTRATIVE WORKFLOW</span><h4>{pack.story.headline}</h4><p>{pack.story.example}</p><div className="ms-example-progress">{pack.story.steps.map((label,index)=><button key={label} aria-pressed={step===index} onClick={()=>setStep(index)}><b>{index+1}</b>{label}</button>)}</div><p>{pack.story.steps[step]}</p><small>This walkthrough explains the implemented source workflow. Test the actual client module on its chosen runtime before accepting delivery.</small><details><summary>Open this module in a client installation</summary><p>{pack.acceptance}</p></details></div>;
}
