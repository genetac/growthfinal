'use client';
import {useEffect,useRef,useState} from 'react';
import {solutions,solutionGroups} from '@/lib/solution-catalog';
import {focusModuleStart} from '@/lib/module-navigation';
import {ModuleTransferOverview} from './module-transfer-overview';
import {ModuleAuditPanel} from './module-audit-panel';
import {ModuleLayerPanel} from './module-layer-panel';
import {ModuleScopeExplanation} from '../welcome/module-scope-explanation';
import type {ProjectDetail} from '@/lib/project-operations';

export function ModuleImplementationLibrary({selectedIds=[],onTask,busy=false,initialId,project,mutate}:{selectedIds?:string[];onTask?:(title:string,note:string)=>void;busy?:boolean;initialId?:string;project?:ProjectDetail;mutate?:(operation:string,data:Record<string,unknown>)=>Promise<boolean>}){
 const [view,setView]=useState<'layers'|'plan'|'audit'|'transfer'>('layers'),body=useRef<HTMLDivElement>(null),pending=useRef(false);
 const [id,setId]=useState(initialId&&solutions.some(s=>s.id===initialId)?initialId:selectedIds.find(id=>solutions.some(s=>s.id===id))||'public-research');
 function choose(id:string){pending.current=true;setId(id);}
 useEffect(()=>{if(pending.current){pending.current=false;focusModuleStart(body.current?.querySelector<HTMLElement>('h3')||null);}},[id]);
 return <details className="po-scope-library" open={initialId?true:undefined}><summary><span><small>Module implementation library</small><strong>Inspect each module layer</strong></span><b>61 plans</b></summary><div className="po-scope-library-body"><p>Inspect requirements, data, behavior, permissions, runtimes, connections, design bindings and evidence separately. Compatible existing systems can satisfy a genuine prerequisite.</p><label>Choose a module<select aria-label="Implementation plan module" value={id} onChange={e=>choose(e.target.value)}>{solutionGroups.map(([group,title])=><optgroup label={title} key={group}>{solutions.filter(s=>s.group===group).map(s=><option value={s.id} key={s.id}>{selectedIds.includes(s.id)?'Selected · ':''}{s.title}</option>)}</optgroup>)}</select></label><nav className="ma-view-nav" aria-label="Module plan or audit"><button type="button" aria-pressed={view==='layers'} onClick={()=>setView('layers')}>Layer checks</button><button type="button" aria-pressed={view==='plan'} onClick={()=>setView('plan')}>Implementation scope</button><button type="button" aria-pressed={view==='audit'} onClick={()=>setView('audit')}>Audit & roadmap</button><button type="button" aria-pressed={view==='transfer'} onClick={()=>setView('transfer')}>Transfer readiness</button></nav><div ref={body}><fieldset disabled={busy}>{view==='layers'?<ModuleLayerPanel id={id} project={project} mutate={mutate} onTask={onTask} busy={busy}/>:view==='plan'?<ModuleScopeExplanation id={id} view="admin" onSelect={choose} onTask={onTask}/>:view==='audit'?<ModuleAuditPanel id={id} onTask={onTask}/>:<ModuleTransferOverview onSelect={id=>{choose(id);setView('layers');}}/>}</fieldset></div>{onTask&&<p className="po-boundary">Adding a work item creates one project task. It does not approve scope, change price, connect a provider or mark the module complete.</p>}</div></details>;
}
