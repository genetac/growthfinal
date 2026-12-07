'use client';
import {solutions} from '@/lib/solution-catalog';
import type {ModuleConnection} from '@/lib/module-connections';
export function ModuleConnectionCard({connection,active,onInspect,onAdd}:{connection:ModuleConnection;active?:string;onInspect?:(id:string)=>void;onAdd?:(id:string)=>void}){
 const from=solutions.find(row=>row.id===connection.from)!,to=solutions.find(row=>row.id===connection.to)!;
 const other=active===to.id?from:to;
 return <article className="ms-connection-card"><header>{onInspect?<button onClick={()=>onInspect(other.id)}>{other.title} ↗</button>:<strong>{from.title} → {to.title}</strong>}<span>{connection.relation==='required'?(connection.prerequisite?(active===to.id?'Required by':'Requires'):(active===to.id?'Needed by, if it applies':'Needs, if it applies')):connection.relation==='recommended'?'Recommended':connection.relation==='included'?'Check bundle inclusion':'Optional connection'}</span></header><small>For {from.title} · connects with {to.title}</small><p>{connection.reason}</p><small>{connection.implementationLabel}</small><p>{connection.dataFlow}</p>{onAdd&&<button className="cui-secondary" onClick={()=>onAdd(other.id)}>Add capability to review</button>}<details><summary>Connection guide & separate scope</summary><p>{connection.when}</p><ol>{connection.guidance.map(step=><li key={step}>{step}</li>)}</ol><p>{connection.commercial}</p><strong>Acceptance checks</strong><ul>{connection.acceptance.map(step=><li key={step}>{step}</li>)}</ul></details></article>;
}
