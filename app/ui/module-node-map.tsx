'use client';
import {useState} from 'react';
import {solutions,solutionGroups} from '@/lib/solution-catalog';
import {moduleWorkspaceModel} from '@/lib/module-workspace';

type NodeStatus={label:string;state:string};
export function ModuleNodeMap({selected=[],active,onActive,businessName='Your business',statuses={},onlyIds}:{selected?:string[];active:string;onActive:(id:string)=>void;businessName?:string;statuses?:Record<string,NodeStatus>;onlyIds?:string[]}){
  const [filter,setFilter]=useState(''),[query,setQuery]=useState(''),[mode,setMode]=useState<'map'|'list'>('map');
  const model=moduleWorkspaceModel(selected);
  const visible=solutions.filter(row=>(!onlyIds||onlyIds.includes(row.id))&&(!filter||filter==='selected'?filter!=='selected'||model.selected.includes(row.id):row.group===filter)&&(!query||(row.title+' '+row.outcome).toLowerCase().includes(query.toLowerCase())));
  const groups=solutionGroups.map(([id,title])=>({id,title,rows:visible.filter(row=>row.group===id)})).filter(group=>group.rows.length);
  const heights=[20,20];
  const boxes=groups.map((group,index)=>{const side=index%2,y=heights[side],height=52+group.rows.length*34;heights[side]+=height+24;return {...group,x:side?734:18,y,width:348,height};});
  const height=Math.max(500,...heights),hub={x:550,y:Math.min(250,height/2)};
  const positions=new Map(boxes.flatMap(group=>group.rows.map((row,i)=>[row.id,{x:group.x+(group.x>500?0:group.width),y:group.y+59+i*34}] as const)));
  const relationships=model.links.filter(link=>link.from===active||link.to===active);
  const related=new Set(relationships.flatMap(link=>[link.from,link.to]));
  return <section className="mn-map" aria-label="Connected module map">
    <div className="mn-toolbar"><label>Find a module<input aria-label="Search all modules" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Bookings, CRM, backups…"/></label>
      <label>Show<select aria-label="Filter module map" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All {solutions.length} modules</option><option value="selected">Selected build</option>{solutionGroups.map(([id,title])=><option key={id} value={id}>{title}</option>)}</select></label>
      <div className="mn-view" role="group" aria-label="Map display"><button aria-pressed={mode==='map'} onClick={()=>setMode('map')}>Map</button><button aria-pressed={mode==='list'} onClick={()=>setMode('list')}>List</button></div>
    </div>
    <div className="mn-legend"><span><i className="mn-dot selected"/>Selected</span><span><i className="mn-dot needs-improvement"/>Needs improvement</span><span><i className="mn-dot detected"/>Evidence found</span><span><i className="mn-dot"/>Available / not checked</span></div>
    <div className={'mn-viewport '+(mode==='list'?'is-list':'')} tabIndex={mode==='map'?0:undefined} aria-label={mode==='map'?'Module canvas. Scroll to explore all groups.':'Module list'}>
      <div className="mn-canvas" style={{height:mode==='map'?height:undefined}}>
        {mode==='map'&&<><svg className="mn-lines" viewBox={`0 0 1100 ${height}`} preserveAspectRatio="none" aria-hidden="true">
          {boxes.map(box=><path key={box.id} className="mn-spoke" d={`M${hub.x} ${hub.y} C${hub.x} ${box.y+36} ${box.x>500?660:440} ${box.y+36} ${box.x>500?box.x:box.x+box.width} ${box.y+36}`}/>)}
          {relationships.map((link,i)=>{const from=positions.get(link.from),to=positions.get(link.to);if(!from||!to)return null;return <path key={i} className={'mn-edge '+link.kind} d={`M${from.x} ${from.y} C${hub.x} ${from.y} ${hub.x} ${to.y} ${to.x} ${to.y}`}/>;})}
        </svg><div className="mn-business" style={{left:hub.x/11+'%',top:hub.y}}><span className="mn-business-icon">G<span>↗</span></span><small>BUSINESS SYSTEM</small><strong>{businessName}</strong><span>{model.selected.length} selected modules</span><small>One shared foundation</small></div></>}
        {boxes.map(group=><section className="mn-group" key={group.id} style={mode==='map'?{left:group.x/11+'%',top:group.y,width:group.width/11+'%'}:undefined} aria-label={group.title}>
          <header><strong>{group.title}</strong><span>{group.rows.length}</span></header>
          {group.rows.map(row=><button key={row.id} type="button" aria-pressed={active===row.id} className={(related.has(row.id)?'is-related ':'')+(model.selected.includes(row.id)?'is-selected':'')} onClick={()=>onActive(row.id)} title={row.title+(statuses[row.id]?' · '+statuses[row.id].label:'')}>
            <i className={'mn-dot '+(statuses[row.id]?.state==='needs-improvement'?'needs-improvement':model.selected.includes(row.id)?'selected':statuses[row.id]?.state||'')}/><span>{row.title}</span><small>{model.required.includes(row.id)?'REQ':model.selected.includes(row.id)?'✓':'↗'}</small>
          </button>)}
        </section>)}
        {!visible.length&&<p className="mn-empty">No modules match this view. Clear the search or choose all modules.</p>}
      </div>
    </div>
    <p className="mn-caption">{visible.length} modules shown · Select a node to inspect its connections. Solid lines show requirements; dashed lines show optional or bundled relationships. Lines describe the design; they do not indicate a live connection.</p>
  </section>;
}
