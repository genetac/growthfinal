'use client';
import {atlasConnectModel,type AtlasAudience} from '@/lib/atlas-workspace';

type Ring={key:string;title:string;kind:string;label:string;when:string;inPackage:boolean;existing:boolean;side:'needs'|'partners'};
const W=1000,H=480,C={x:W/2,y:H/2},LIMIT=6;
const cls:Record<string,string>={requires:'requires','needs-unless-existing':'needs',included:'included',recommends:'suggested',conditional:'conditional'};

/** Needs in a left column, partners in a right column, evenly spaced; the rest is listed below. */
function place(rows:Ring[],side:Ring['side']){
  const shown=rows.slice(0,LIMIT),x=side==='needs'?W*0.15:W*0.85,step=H/(shown.length+1);
  return shown.map((row,i)=>({...row,x,y:step*(i+1)}));
}

/**
 * Connect: one focus area in the centre with what it needs (left), what it
 * bundles or suggests (right) and what uses it (top). Selecting an area
 * refocuses the view and the shared inspector; nothing is added without a
 * click on Add.
 */
export function AtlasConnect({focus,explicit,existing=[],audience='user',onFocus,onAdd,onExisting}:{
  focus:string;explicit:readonly string[];existing?:readonly string[];audience?:AtlasAudience;onFocus:(key:string)=>void;onAdd?:(key:string)=>void;onExisting?:(key:string,inPlace:boolean)=>void;
}){
  const model=atlasConnectModel({focus,explicit,existing,audience});
  const ring=[...place(model.needs.map(row=>({...row,side:'needs' as const})),'needs'),...place(model.partners.map(row=>({...row,side:'partners' as const})),'partners')];
  const hidden=Math.max(0,model.needs.length-LIMIT)+Math.max(0,model.partners.length-LIMIT);
  const pct=(v:number,total:number)=>v/total*100+'%';
  return <section className="at-connect" aria-label={'Connections of '+model.focus.title}>
    <div className="at-usedby" aria-label="Areas that use this one"><small>USED BY {model.usedBy.length}</small>{model.usedBy.length?model.usedBy.map(row=><button key={row.key} type="button" className={row.inPackage?'is-in':''} title={row.when||row.label} onClick={()=>onFocus(row.key)}>{row.title}{row.inPackage?' ✓':''}</button>):<span>No other area depends on this one.</span>}</div>
    <div className="at-ring" role="group" aria-label="Connected areas">
      <div className="at-ring-heads" aria-hidden="true"><span>NEEDS {model.needs.length}</span><span>INCLUDES & SUGGESTS {model.partners.length}</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        {ring.map(row=><path key={row.side+row.key} className={'at-edge '+cls[row.kind]} d={`M${C.x} ${C.y} C${(C.x+row.x)/2} ${C.y} ${(C.x+row.x)/2} ${row.y} ${row.x+(row.side==='needs'?115:-115)} ${row.y}`}/>)}
      </svg>
      <div className={'at-focus is-'+model.focus.selection} style={{left:'50%',top:'50%'}}>
        <small>{model.focus.group}</small><strong>{model.focus.title}</strong>
        <span><b className={'at-status '+model.focus.status}>{model.focus.statusLabel}</b></span>
        <em>{model.focus.selection==='explicit'?'Chosen':model.focus.selection==='auto'?'Added automatically':'Not in the selection'}</em>
        {onAdd&&model.focus.selection==='none'&&<button type="button" className="cui-primary" onClick={()=>onAdd(model.focus.key)}>Add to build</button>}
      </div>
      {ring.map(row=><div key={row.side+row.key} className={'at-orb '+row.side+(row.inPackage?' is-in':'')+(row.existing?' is-existing':'')} style={{left:pct(row.x,W),top:pct(row.y,H)}}>
        <button type="button" onClick={()=>onFocus(row.key)} title={row.when||row.label}><small>{row.label}</small><strong>{row.title}</strong>{row.inPackage?<em>✓ In package</em>:row.existing?<em>Already in place</em>:null}</button>
        {!row.inPackage&&!row.existing&&onAdd&&<button type="button" className="at-orb-add" aria-label={'Add '+row.title} onClick={()=>onAdd(row.key)}>+</button>}
        {!row.inPackage&&row.kind==='needs-unless-existing'&&onExisting&&<button type="button" className="at-orb-existing" onClick={()=>onExisting(row.key,!row.existing)}>{row.existing?'Undo':'Have it'}</button>}
      </div>)}
      {!ring.length&&<p className="at-ring-empty">This area has no declared relationship with other areas. Confirm its data sources during review.</p>}
    </div>
    {hidden>0&&<p className="at-note">{hidden} more relationships are listed below the ring.</p>}
    <div className="at-connect-columns">
      <article><h4>Built from</h4>{model.builtOn.length?<ul>{model.builtOn.map(row=><li key={row.id}><strong>{row.title}</strong><small>{row.kind==='pack'?(audience==='admin'?'Module pack (Node + PHP)':'Building block'):'Kit module'}{row.partial?' · covers part of this area':''}</small><p>{row.summary}</p></li>)}</ul>:<p>Delivered as a service or a scoped integration; no module pack is built for it.</p>}</article>
      <article><h4>To configure</h4>{model.connections.length+model.providers.length?<ul>{model.connections.map(row=><li key={row.key}><strong>{row.title}</strong><small>For {row.for.join(', ')} · not verified until tested</small></li>)}{model.providers.map(row=><li key={row.key}><strong>{row.title}</strong><small>{row.cost||row.status}</small></li>)}</ul>:<p>No runtime connection or provider is declared for this area.</p>}</article>
      <article><h4>Journeys</h4>{model.journeys.length?<ul>{model.journeys.map(row=><li key={row.key}><strong>{row.title}</strong><small>{row.steps.filter(step=>step.inPackage).length} of {row.steps.length} steps in this selection</small><ol className="at-steps">{row.steps.map(step=><li key={step.key} className={step.inPackage?'is-in':''}><button type="button" onClick={()=>onFocus(step.key)}>{step.title}</button></li>)}</ol></li>)}</ul>:<p>This area is not a step of a listed business journey.</p>}</article>
      {model.aids.length>0&&<article><h4>{audience==='admin'?'Designs and drafting aids':'Design directions'}</h4><ul>{model.aids.map(row=><li key={row.kind+row.key}><strong>{row.title}</strong><small>{row.kind==='skill'?'Internal drafting aid · human approval before use':'Starting visual direction'}</small></li>)}</ul></article>}
      {hidden>0&&<article className="at-connect-all"><h4>All relationships</h4><ul>{[...model.needs,...model.partners].map(row=><li key={row.kind+row.key}><button type="button" className="at-link" onClick={()=>onFocus(row.key)}>{row.title}</button><small>{row.label}{row.when?' — '+row.when:''}</small></li>)}{model.usedBy.map(row=><li key={'in'+row.key}><button type="button" className="at-link" onClick={()=>onFocus(row.key)}>{row.title}</button><small>Uses this area · {row.label.toLowerCase()}</small></li>)}</ul></article>}
    </div>
  </section>;
}
