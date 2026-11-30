'use client';
import {atlasKitModel,atlasBuildModel,type AtlasAudience} from '@/lib/atlas-workspace';

const euro=(value:number)=>new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(value);

/**
 * The full kit for a selection: what is added automatically and why, what is
 * needed unless already in place, included scope, suggestions, connections,
 * providers, inputs, journeys, proposed prices, the priced-intake fit and
 * build blockers. Shown in Connect, in the build review and on project maps.
 */
export function AtlasKit({explicit,existing=[],runtime='node',audience='user',onInspect,onAdd,onExisting,showBuild=true,title}:{
  explicit:readonly string[];existing?:readonly string[];runtime?:'node'|'php';audience?:AtlasAudience;
  onInspect?:(key:string)=>void;onAdd?:(key:string)=>void;onExisting?:(key:string,inPlace:boolean)=>void;showBuild?:boolean;title?:string;
}){
  const kit=atlasKitModel({explicit,existing,runtime,audience});
  if(!kit)return <section className="at-kit is-empty" aria-label="Full kit"><p className="ms-eyebrow">FULL KIT</p><p>Choose an area to see everything it brings with it: what is added automatically, what you need to provide and what it costs to start.</p></section>;
  const link=(key:string,label:string)=>onInspect?<button type="button" className="at-link" onClick={()=>onInspect(key)}>{label}</button>:<strong>{label}</strong>;
  return <section className="at-kit" aria-label="Full kit">
    <header><div><p className="ms-eyebrow">FULL KIT · PROPOSAL</p><h3>{title??`${kit.explicit.length} chosen ${kit.explicit.length===1?'area':'areas'} → ${kit.explicit.length+kit.auto.length} in the package`}</h3></div>
      <div className="at-price"><strong>{euro(kit.price.total)}</strong><small>proposed starting price{kit.price.unpriced.length?` · ${kit.price.unpriced.length} quoted separately`:''}</small></div></header>
    <p className={'at-intake '+(kit.intake.within?'':'is-over')} role={kit.intake.within?undefined:'alert'}>{kit.intake.message}</p>
    <div className="at-kit-grid">
      {kit.auto.length>0&&<div><h4>Added automatically <span>{kit.auto.length}</span></h4><ul>{kit.auto.map(row=><li key={row.key}>{link(row.key,row.title)}<small>Required by {row.because.join(', ')}</small></li>)}</ul></div>}
      {(kit.neededUnlessExisting.length>0||kit.coveredByExisting.length>0)&&<div><h4>Needed unless already in place <span>{kit.neededUnlessExisting.length}</span></h4><ul>
        {kit.neededUnlessExisting.map(row=><li key={row.key}>{link(row.key,row.title)}<small>{row.when||row.reason} · for {row.from.join(', ')}</small>
          <span className="at-actions">{onAdd&&<button type="button" className="cui-secondary" onClick={()=>onAdd(row.key)}>Add</button>}{onExisting&&<button type="button" className="cui-secondary" onClick={()=>onExisting(row.key,true)}>Already in place</button>}</span></li>)}
        {kit.coveredByExisting.map(row=><li key={row.key} className="is-covered">{link(row.key,row.title)}<small>Marked as already in place — not priced, not verified. Confirm it during review.</small>{onExisting&&<span className="at-actions"><button type="button" className="cui-secondary" onClick={()=>onExisting(row.key,false)}>Undo</button></span>}</li>)}
      </ul></div>}
      {kit.included.length>0&&<div><h4>Included in scope <span>{kit.included.length}</span></h4><ul>{kit.included.map(row=><li key={row.key}>{link(row.key,row.title)}<small>Inside {row.from.join(', ')} — never charged again</small></li>)}</ul></div>}
      {kit.suggested.length>0&&<div><h4>Suggested partners <span>{kit.suggested.length}</span></h4><ul>{kit.suggested.slice(0,8).map(row=><li key={row.key}>{link(row.key,row.title)}<small>{row.when||row.reason}</small>{onAdd&&<span className="at-actions"><button type="button" className="cui-secondary" onClick={()=>onAdd(row.key)}>Add</button></span>}</li>)}</ul>{kit.suggested.length>8&&<small className="at-more">+{kit.suggested.length-8} more on the map</small>}</div>}
      {kit.connections.length>0&&<div><h4>Connections to configure <span>{kit.connections.length}</span></h4><ul>{kit.connections.map(row=><li key={row.key}><strong>{row.title}</strong><small>Not verified until tested on the client host</small></li>)}</ul></div>}
      {kit.providers.length>0&&<div><h4>Providers to choose <span>{kit.providers.length}</span></h4><ul>{kit.providers.map(row=><li key={row.key}><strong>{row.title}</strong><small>{row.cost}</small></li>)}</ul></div>}
      {kit.journeys.length>0&&<div className="at-kit-wide"><h4>Business journeys <span>{kit.journeys.length}</span></h4><ul className="at-journeys">{kit.journeys.map(row=><li key={row.key} className={row.complete?'is-complete':''}><strong>{row.title}</strong><ol>{row.steps.map(step=><li key={step.key} className={step.inPackage?'is-in':''}>{onInspect?<button type="button" onClick={()=>onInspect(step.key)}>{step.title}</button>:step.title}</li>)}</ol><small>{row.complete?'Every step is in this selection.':'Steps without a tick are not in this selection yet.'}{row.metric?' · Measure: '+row.metric:''}</small></li>)}</ul></div>}
    </div>
    {kit.inputs.length>0&&<details className="at-kit-inputs"><summary>Inputs to prepare ({kit.inputs.reduce((sum,row)=>sum+row.inputs.length,0)})</summary>{kit.inputs.map(row=><div key={row.key}><strong>{row.title}</strong><ul>{row.inputs.map(input=><li key={input}>{input}</li>)}</ul></div>)}</details>}
    {showBuild&&<div className={'at-build-line '+(kit.build.blockers.length?'has-blockers':'')}><strong>{kit.build.runtime==='php'?'PHP':'Node.js'} build preview · {kit.build.modules} backend modules · {kit.build.vertical==='restaurant'?'restaurant':'general'} business</strong>{kit.build.blockers.length?<ul>{kit.build.blockers.map((row,index)=><li key={index}>{row.message}</li>)}</ul>:<small>No compiler blockers for this selection. Hosting inputs and acceptance checks still apply.</small>}</div>}
    <p className="at-boundary">{kit.price.basis} {kit.boundary}</p>
  </section>;
}

/** Admin: the compiled package the backbone compiler would plan. Writes nothing. */
export function AtlasCompiledPackage({explicit,runtime='node'}:{explicit:readonly string[];runtime?:'node'|'php'}){
  const plan=atlasBuildModel({explicit,runtime});
  if(!plan)return null;
  return <details className="at-compiled"><summary>Compiled package · {plan.modules.length} modules · {plan.adminSections.length} admin sections · {plan.connections.length} connections</summary>
    <div className="at-kit-grid">
      <div><h4>Kit modules</h4><ul>{plan.modules.map(row=><li key={row.key}><strong>{row.title}</strong><small>{row.requested?'Requested':'Dependency'} · {row.support}</small></li>)}</ul></div>
      <div><h4>Admin menu</h4><ul>{plan.adminSections.map(row=><li key={row.key}><strong>{row.title}</strong></li>)}</ul></div>
      <div><h4>Connections</h4><ul>{plan.connections.map(row=><li key={row.key}><strong>{row.title}</strong><small>{row.state}</small></li>)}</ul></div>
      <div><h4>Before generation</h4><ul>{plan.missingInputs.map(input=><li key={input}>{input}</li>)}</ul></div>
    </div>
    <p className="at-boundary">{plan.boundary}</p>
  </details>;
}
