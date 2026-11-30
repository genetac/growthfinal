'use client';
import {useMemo,useState} from 'react';
import {atlasMapModel,atlasMapLayout,atlasJourneys,type AtlasAudience,type AtlasEvidence} from '@/lib/atlas-workspace';
import {atlasGraph} from '@/lib/atlas';

export type AtlasMark={label:string;tone:'foundation'|'proposed'|'requested'};

const statusShort={kit:'KIT',pack:'PACK',partial:'PART',service:'SVC',none:'—'} as const;
const edgeClass:Record<string,string>={requires:'requires','needs-unless-existing':'needs',included:'included',recommends:'suggested',conditional:'conditional'};

/**
 * The Atlas map: every catalog area in its group around the business, with
 * build status, scan evidence, the selection (chosen or added automatically),
 * labelled relationships of the active area and an optional journey path.
 * Shared by the module workspace, Admin project maps and the customer scope map.
 */
export function AtlasMap({explicit,active,onActive,audience='user',businessName='Your business',statuses={},onlyKeys,marks,journey:initialJourney='',caption=true}:{
  explicit:readonly string[];active:string;onActive:(key:string)=>void;audience?:AtlasAudience;businessName?:string;
  statuses?:Record<string,AtlasEvidence>;onlyKeys?:readonly string[];marks?:Record<string,AtlasMark>;journey?:string;caption?:boolean;
}){
  const [group,setGroup]=useState(''),[query,setQuery]=useState(''),[mode,setMode]=useState<'map'|'list'>('map'),[zoom,setZoom]=useState(1),[journey,setJourney]=useState(initialJourney);
  const model=useMemo(()=>atlasMapModel({explicit,active,statuses,journey,onlyKeys,group,query,audience}),[explicit,active,statuses,journey,onlyKeys,group,query,audience]);
  const layout=useMemo(()=>atlasMapLayout(model.groups),[model.groups]);
  const related=new Set(model.edges.flatMap(edge=>[edge.from,edge.to]));
  const journeyPoints=model.journey?model.journey.steps.map(step=>layout.anchors.get(step.key)).filter((point):point is {x:number;y:number}=>Boolean(point)):[];
  const pct=(x:number)=>x/layout.width*100+'%';
  return <section className="mn-map at-map" aria-label="Connected module map">
    <div className="mn-toolbar">
      <label>Find an area<input aria-label="Search all modules" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Bookings, CRM, backups…"/></label>
      <label>Show<select aria-label="Filter module map" value={group} onChange={e=>setGroup(e.target.value)}><option value="">All {onlyKeys?onlyKeys.length:model.counts.total} areas</option><option value="selected">Selected build</option>{atlasGraph.groups.map(row=><option key={row.id} value={row.id}>{row.title}</option>)}</select></label>
      <label>Journey<select aria-label="Highlight a business journey" value={journey} onChange={e=>setJourney(e.target.value)}><option value="">No journey overlay</option>{atlasJourneys().map(row=><option key={row.key} value={row.key}>{row.title}</option>)}</select></label>
      <div className="mn-view" role="group" aria-label="Map display"><button type="button" aria-pressed={mode==='map'} onClick={()=>setMode('map')}>Map</button><button type="button" aria-pressed={mode==='list'} onClick={()=>setMode('list')}>List</button></div>
      {mode==='map'&&<div className="mn-view at-zoom" role="group" aria-label="Zoom"><button type="button" aria-label="Zoom out" disabled={zoom<=0.7} onClick={()=>setZoom(z=>Math.max(0.7,+(z-0.1).toFixed(1)))}>−</button><button type="button" aria-label="Reset zoom" onClick={()=>setZoom(1)}>{Math.round(zoom*100)}%</button><button type="button" aria-label="Zoom in" disabled={zoom>=1.4} onClick={()=>setZoom(z=>Math.min(1.4,+(z+0.1).toFixed(1)))}>+</button></div>}
    </div>
    <div className="mn-legend at-legend">
      <span><i className="mn-dot selected"/>Chosen</span><span><b className="at-req">REQ</b>Added automatically</span><span><i className="mn-dot needs-improvement"/>Scan: needs improvement</span><span><i className="mn-dot detected"/>Scan: evidence found</span>
      <span className="at-legend-sep" aria-hidden="true"/>
      {(['kit','pack','partial','service','none'] as const).map(status=><span key={status}><b className={'at-status '+status}>{statusShort[status]}</b>{status==='kit'?'In kit':status==='pack'?'Pack built':status==='partial'?'Partly built':status==='service'?'Service':'Not built'}</span>)}
      <span className="at-legend-sep" aria-hidden="true"/>
      <span><i className="at-line requires"/>Adds automatically</span><span><i className="at-line needs"/>Needed unless in place</span><span><i className="at-line included"/>Included</span><span><i className="at-line suggested"/>Suggested</span>
    </div>
    {model.journey&&<p className="at-journey-note" role="status"><strong>{model.journey.title}</strong> · {model.journey.steps.filter(step=>step.inPackage).length} of {model.journey.steps.length} steps in this selection{model.journey.complete?' — the journey is covered.':'. Numbered areas show the missing steps.'}</p>}
    <div className={'mn-viewport '+(mode==='list'?'is-list':'')} tabIndex={mode==='map'?0:undefined} aria-label={mode==='map'?'Module canvas. Scroll to explore all groups.':'Module list'}>
      <div className="mn-canvas" style={mode==='map'?{height:layout.height,zoom}:undefined}>
        {mode==='map'&&<><svg className="mn-lines" viewBox={`0 0 ${layout.width} ${layout.height}`} preserveAspectRatio="none" aria-hidden="true">
          {layout.boxes.map(box=><path key={box.id} className="mn-spoke" d={`M${layout.hub.x} ${layout.hub.y} C${layout.hub.x} ${box.y+36} ${box.x>layout.width/2?660:440} ${box.y+36} ${box.x>layout.width/2?box.x:box.x+box.width} ${box.y+36}`}/>)}
          {journeyPoints.length>1&&<path className="at-journey" d={journeyPoints.map((p,i)=>(i?'L':'M')+p.x+' '+p.y).join(' ')}/>}
          {model.edges.map((edge,i)=>{const from=layout.anchors.get(edge.from),to=layout.anchors.get(edge.to);if(!from||!to)return null;return <path key={i} className={'mn-edge at-edge '+edgeClass[edge.kind]} d={`M${from.x} ${from.y} C${layout.hub.x} ${from.y} ${layout.hub.x} ${to.y} ${to.x} ${to.y}`}><title>{edge.label+(edge.when?' — '+edge.when:'')}</title></path>;})}
        </svg>
        <div className="mn-business" style={{left:pct(layout.hub.x),top:layout.hub.y}}><span className="mn-business-icon">G<span>↗</span></span><small>BUSINESS SYSTEM</small><strong>{businessName}</strong><span>{model.counts.explicit} chosen · {model.counts.auto} added</span><small>One shared foundation</small></div></>}
        {layout.boxes.map(box=><section className="mn-group" key={box.id} style={mode==='map'?{left:pct(box.x),top:box.y,width:pct(box.width)}:undefined} aria-label={box.title}>
          <header><strong>{box.title}</strong><span>{box.nodes.length}</span></header>
          {box.nodes.map(node=>{
            const mark=marks?.[node.key],evidence=node.evidence?.state==='needs-improvement'?'needs-improvement':node.selection==='explicit'?'selected':node.evidence?.state||'';
            const label=[node.title,node.statusLabel,node.selection==='explicit'?'chosen':node.selection==='auto'?'added automatically':'',node.evidence?.label,mark?.label].filter(Boolean).join(' · ');
            return <button key={node.key} type="button" aria-pressed={active===node.key} aria-label={label} title={label}
              className={[related.has(node.key)?'is-related':'',node.selection!=='none'?'is-selected':'',node.journeyStep?'is-journey':''].filter(Boolean).join(' ')} onClick={()=>onActive(node.key)}>
              <i className={'mn-dot '+evidence}/><span>{node.journeyStep>0&&<b className="at-step">{node.journeyStep}</b>}{node.title}</span>
              <b className={'at-status '+node.status} aria-hidden="true">{statusShort[node.status]}</b>
              <small>{mark?mark.tone==='foundation'?'KIT':mark.tone==='proposed'?'NEW':'✓':node.selection==='auto'?'REQ':node.selection==='explicit'?'✓':'↗'}</small>
            </button>;})}
        </section>)}
        {!model.counts.visible&&<p className="mn-empty">No areas match this view. Clear the search or choose all areas.</p>}
      </div>
    </div>
    {caption&&<p className="mn-caption">{model.counts.visible} areas shown · Select an area to see its relationships: solid lines are added automatically or needed unless already in place; dotted lines are included scope; dashed lines are suggestions. Lines describe the proposed design, not a live connection or an installed module.</p>}
  </section>;
}
