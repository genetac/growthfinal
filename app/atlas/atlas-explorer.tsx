'use client';
import {atlasViews,atlasPresets,type AtlasAudience,type AtlasEvidence,type AtlasView} from '@/lib/atlas-workspace';
import {AtlasMap} from './atlas-map';
import {AtlasConnect} from './atlas-connect';
import {AtlasPacks,AtlasPlan} from './atlas-packs';
import {AtlasKit} from './atlas-kit';

/**
 * The shared Atlas workspace. It holds no selection of its own: the module
 * workspace owns the selection, the "already in place" marks, scan evidence
 * and the inspector, so every view and the build review stay in step.
 */
export function AtlasExplorer({audience,view,onView,explicit,existing,active,onActive,onAdd,onExisting,onPreset,businessName,statuses,runtime='node'}:{
  audience:AtlasAudience;view:AtlasView;onView:(view:AtlasView)=>void;explicit:readonly string[];existing:readonly string[];
  active:string;onActive:(key:string)=>void;onAdd:(key:string)=>void;onExisting:(key:string,inPlace:boolean)=>void;onPreset?:(keys:string[])=>void;
  businessName?:string;statuses?:Record<string,AtlasEvidence>;runtime?:'node'|'php';
}){
  const views=atlasViews(audience),current=views.some(row=>row.id===view)?view:'map';
  const focus=(key:string)=>{onActive(key);if(current==='packs')onView('connect');};
  return <div className="at-explorer">
    <div className="at-viewbar">
      <div className="at-views" role="tablist" aria-label="Atlas views">{views.map(row=><button key={row.id} type="button" role="tab" aria-selected={current===row.id} onClick={()=>onView(row.id)}><strong>{row.title}</strong><small>{row.hint}</small></button>)}</div>
      {onPreset&&<label className="at-preset">Start from<select value="" onChange={e=>{const preset=atlasPresets().find(row=>row.id===e.target.value);if(preset)onPreset(preset.capabilities);}}><option value="">An industry starter…</option>{atlasPresets().map(row=><option key={row.id} value={row.id}>{row.label} · {row.capabilities.length} areas</option>)}</select></label>}
    </div>
    <div role="tabpanel" aria-label={views.find(row=>row.id===current)?.title}>
      {current==='map'&&<AtlasMap explicit={explicit} active={active} onActive={onActive} audience={audience} businessName={businessName} statuses={statuses}/>}
      {current==='connect'&&<><AtlasConnect focus={active} explicit={explicit} existing={existing} audience={audience} onFocus={onActive} onAdd={onAdd} onExisting={onExisting}/>
        <AtlasKit explicit={explicit} existing={existing} runtime={runtime} audience={audience} onInspect={onActive} onAdd={onAdd} onExisting={onExisting}/></>}
      {current==='packs'&&<AtlasPacks audience={audience} explicit={explicit} onFocus={focus}/>}
      {current==='plan'&&audience==='admin'&&<AtlasPlan/>}
    </div>
  </div>;
}
