'use client';
import {useState} from 'react';
import {atlasPacksModel,type AtlasAudience} from '@/lib/atlas-workspace';
import {engineRoadmap} from '@/lib/engine-roadmap.generated';

const support:Record<string,string>={'source-present':'Source present',limited:'Limited',adapter:'Adapter needed',unsupported:'Not supported'};

/** Packs: the building blocks behind the areas, grouped by family. Internal notes only for Admin. */
export function AtlasPacks({audience='user',explicit,onFocus}:{audience?:AtlasAudience;explicit:readonly string[];onFocus:(key:string)=>void}){
  const [query,setQuery]=useState(''),[onlyPackage,setOnlyPackage]=useState(false);
  const groups=atlasPacksModel({audience,query,explicit}).map(group=>({...group,packs:onlyPackage?group.packs.filter(pack=>pack.inPackage):group.packs})).filter(group=>group.packs.length);
  return <section className="at-packs" aria-label={audience==='admin'?'Module packs':'Building blocks'}>
    <div className="mn-toolbar"><label>Find a {audience==='admin'?'pack':'building block'}<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Loyalty, backups, invoices…"/></label>
      <label className="at-check"><input type="checkbox" checked={onlyPackage} onChange={e=>setOnlyPackage(e.target.checked)}/>Only blocks used by this selection</label></div>
    {groups.map(group=><section key={group.id} className="at-pack-group"><header><h4>{group.title}</h4><span>{group.packs.length}</span></header><div className="at-pack-grid">
      {group.packs.map(pack=><details key={pack.key} className={'at-pack'+(pack.inPackage?' is-in':'')}>
        <summary><strong>{pack.title}</strong><small>{pack.story?.headline??pack.summary}</small>{pack.inPackage&&<em>✓ In package</em>}</summary>
        <p>{pack.story?.plain??pack.summary}</p>{pack.story?.benefit&&<p className="at-benefit">{pack.story.benefit}</p>}
        {pack.story?.steps&&<ol className="at-steps">{pack.story.steps.map(step=><li key={step}>{step}</li>)}</ol>}
        <dl>
          <dt>Serves</dt><dd>{pack.serves.map(row=><button key={row.key} type="button" className="at-link" onClick={()=>onFocus(row.key)}>{row.title}{row.partial?' (part)':''}</button>)}</dd>
          {pack.dependsOn.length>0&&<><dt>Depends on</dt><dd>{pack.dependsOn.join(', ')}</dd></>}
          {pack.readsFrom.length>0&&<><dt>Reads data from</dt><dd>{pack.readsFrom.join(', ')}</dd></>}
          {pack.connections.length>0&&<><dt>Needs a connection</dt><dd>{pack.connections.join(', ')}</dd></>}
          {pack.runtime&&<><dt>Runtimes</dt><dd>Node.js: {support[pack.runtime.node]??pack.runtime.node} · PHP: {support[pack.runtime.php]??pack.runtime.php}</dd></>}
        </dl>
        {pack.admin&&<div className="at-admin"><small>Internal</small><p>{pack.admin.scheduled?'Scheduled jobs · ':''}{pack.admin.webhook?'Webhook · ':''}Data: {pack.admin.dataClasses.join(', ')||'none declared'}</p>{pack.admin.notes.map(note=><p key={note}>{note}</p>)}</div>}
      </details>)}
    </div></section>)}
    {!groups.length&&<p className="mn-empty">No building blocks match this view.</p>}
    <p className="at-note">Building blocks are source modules. Installing, configuring and accepting them for a business are separate, recorded steps.</p>
  </section>;
}

/** Admin: the engine roadmap. A tick needs a completed test receipt; live gates stay open. */
export function AtlasPlan(){
  return <section className="at-plan" aria-label="Engine roadmap"><header><p className="ms-eyebrow">Engine roadmap</p><h3>{engineRoadmap.title}</h3><p>{engineRoadmap.rule}</p></header>
    <ol>{engineRoadmap.milestones.map(row=><li key={row.id} className={'is-'+row.state}>
      <span className="at-plan-id">{row.id}</span>
      <div><strong>{row.title}</strong><p>{row.scope}</p>
        <small>{row.state==='verified'&&row.receipt?`✓ Verified by ${row.pair} · ${row.receipt.passed} tests · receipt ${row.receipt.file}`:row.state==='proposed'?`Proposed · test pair ${row.pair} has no completed receipt`:'Open gate · no test pair can tick this'}</small>
        {row.gate&&<small className="at-gate">Gate: {row.gate}</small>}
      </div>
      <b>{row.state==='verified'?'Verified':row.state==='proposed'?'Proposed':'Open'}</b>
    </li>)}</ol>
  </section>;
}
