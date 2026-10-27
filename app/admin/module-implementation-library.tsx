'use client';
import {useEffect,useRef,useState} from 'react';
import {solutions,solutionGroups} from '@/lib/solution-catalog';
import {focusModuleStart} from '@/lib/module-navigation';
import {ModuleTransferOverview} from './module-transfer-overview';
import {ModuleAuditPanel} from './module-audit-panel';
import {ModuleScopeExplanation} from '../welcome/module-scope-explanation';

export function ModuleImplementationLibrary({selectedIds=[],onTask,busy=false,initialId}:{selectedIds?:string[];onTask?:(title:string,note:string)=>void;busy?:boolean;initialId?:string}){
 const [view,setView]=useState<'plan'|'audit'|'transfer'>('plan'),body=useRef<HTMLDivElement>(null),pending=useRef(false);
 const [id,setId]=useState(initialId&&solutions.some(s=>s.id===initialId)?initialId:selectedIds.find(id=>solutions.some(s=>s.id===id))||'public-research');
 function choose(id:string){pending.current=true;setId(id);}
 useEffect(()=>{if(pending.current){pending.current=false;focusModuleStart(body.current?.querySelector<HTMLElement>('h3')||null);}},[id]);
 return <details className="po-scope-library" open={initialId?true:undefined}><summary><span><small>MODULE IMPLEMENTATION LIBRARY</small><strong>From partial foundation to a completed scope</strong></span><b>61 plans</b></summary><div className="po-scope-library-body"><p>Inspect the actual starting point, work, inputs and completion checks. Related services are conditional; a compatible existing system or already included output can satisfy them.</p><label>Choose a module<select aria-label="Implementation plan module" value={id} onChange={e=>choose(e.target.value)}>{solutionGroups.map(([group,title])=><optgroup label={title} key={group}>{solutions.filter(s=>s.group===group).map(s=><option value={s.id} key={s.id}>{selectedIds.includes(s.id)?'Selected · ':''}{s.title}</option>)}</optgroup>)}</select></label><nav className="ma-view-nav" aria-label="Module plan or audit"><button type="button" aria-pressed={view==='plan'} onClick={()=>setView('plan')}>Implementation scope</button><button type="button" aria-pressed={view==='audit'} onClick={()=>setView('audit')}>Audit & roadmap · five stages</button><button type="button" aria-pressed={view==='transfer'} onClick={()=>setView('transfer')}>Transfer readiness · 61 modules</button></nav><div ref={body}><fieldset disabled={busy}>{view==='plan'?<ModuleScopeExplanation id={id} view="admin" onSelect={choose} onTask={onTask}/>:view==='audit'?<ModuleAuditPanel id={id} onTask={onTask}/>:<ModuleTransferOverview onSelect={id=>{choose(id);setView('audit');}}/>}</fieldset></div>{onTask&&<p className="po-boundary">Adding a work item creates one project task. It does not approve scope, change price, connect a provider or mark the module complete.</p>}</div></details>;
}
