'use client';
import {useState} from 'react';
import {solutions,solutionGroups} from '@/lib/solution-catalog';
import {ModuleScopeExplanation} from '../welcome/module-scope-explanation';

export function ModuleImplementationLibrary({selectedIds=[],onTask,busy=false}:{selectedIds?:string[];onTask?:(title:string,note:string)=>void;busy?:boolean}){
 const [id,setId]=useState(selectedIds.find(id=>solutions.some(s=>s.id===id))||'public-research');
 return <details className="po-scope-library"><summary><span><small>MODULE IMPLEMENTATION LIBRARY</small><strong>From partial foundation to a completed scope</strong></span><b>61 plans</b></summary><div className="po-scope-library-body"><p>Inspect the actual starting point, work, inputs and completion checks. Related services are conditional; a compatible existing system or already included output can satisfy them.</p><label>Choose a module<select aria-label="Implementation plan module" value={id} onChange={e=>setId(e.target.value)}>{solutionGroups.map(([group,title])=><optgroup label={title} key={group}>{solutions.filter(s=>s.group===group).map(s=><option value={s.id} key={s.id}>{selectedIds.includes(s.id)?'Selected · ':''}{s.title}</option>)}</optgroup>)}</select></label><fieldset disabled={busy}><ModuleScopeExplanation id={id} view="admin" onSelect={setId} onTask={onTask}/></fieldset>{onTask&&<p className="po-boundary">Adding a work item creates one project task. It does not approve scope, change price, connect a provider or mark the module complete.</p>}</div></details>;
}
