'use client';
// What the Code Atlas read from source for the modules behind one capability. Admins see every connection, the setting
// names each runtime reads (with file and line), the views packs share and any open finding. Clients see only the
// tools the package is built with, in plain words.
import {atlas,atlasConnection,atlasFindingsFor,atlasPack} from '@/lib/module-atlas';
import {backboneModules} from '@/lib/client-backbone';

const level={fail:'Fails',decision:'Needs a decision',warn:'Warning',info:'Note'} as const;
/** "client-runtime-adapters/modules/x/store.ts:14" ×3 → "x/store.ts: 14, 16, 181", one entry per file. */
function compact(list:readonly (string|null)[]){
  const files=new Map<string,string[]>();
  for(const at of list){if(!at)continue;const cut=at.lastIndexOf(':'),file=at.slice(0,cut).replace(/^client-runtime-adapters\/modules\//,'');files.set(file,[...(files.get(file)??[]),at.slice(cut+1)]);}
  return [...files].map(([file,lines])=>`${file}: ${lines.join(', ')}`);
}

export function ModuleAtlasPanel({moduleIds,audience,onInspectModule}:{moduleIds:readonly string[];audience:'user'|'admin';onInspectModule?:(packId:string)=>void}){
  const modules=moduleIds.map(id=>backboneModules.find(row=>row.id===id)).filter(row=>!!row);
  const connectionIds=[...new Set(modules.flatMap(row=>row.connections))].sort();
  if(audience!=='admin')return <div className="ms-detail-content ma-panel"><h3>Built with</h3>
    {connectionIds.length?<ul>{connectionIds.map(id=><li key={id}>{atlasConnection(id)?.clientLabel??id}</li>)}</ul>:<p>Your hosting only. Nothing else needs to be connected for this part.</p>}
    <p className="ms-example-note">Provider accounts stay yours. Secrets are entered on your host and never appear in plans or exports.</p></div>;
  const {summary}=atlas,passing=summary.checks.pass;
  return <div className="ms-detail-content ma-panel">
    <p className="ma-health"><strong>{passing} of {atlas.checks.length} atlas checks pass</strong>{summary.checks.fail?` · ${summary.checks.fail} failing`:''}{summary.decisions?` · ${summary.decisions} decisions open`:''}<br/><small>Read from source by <code>scripts/build-module-atlas.mjs</code>. Run <code>npm run atlas</code> for the full page.</small></p>
    {!modules.length&&<p>This capability is an engine or service workflow. It has no kit module, so the atlas has nothing to read for it.</p>}
    {modules.map(module=>{const pack=atlasPack(module.id),findings=pack?atlasFindingsFor(module.id).filter(f=>f.level!=='info'):[];
      return <section key={module.id} className="ma-module">
        <h3>{module.title}{pack?<small> · module pack</small>:<small> · reference kit</small>}</h3>
        {module.connections.length?<ul className="ma-connections">{module.connections.map(id=>{const connection=atlasConnection(id),settings=pack?.settings.filter(row=>row.connection===id)??[];
          return <li key={id}><strong>{connection?.title??id}</strong>{connection?.optional&&<span className="ma-tag">optional</span>}{connection?.inbound&&<span className="ma-tag">verifies inbound calls</span>}<br/><code>{id}</code>
            {settings.length>0?<details><summary>{settings.map(row=>row.name).join(', ')}</summary>{settings.map(row=><p key={row.name}><code>{row.name}</code><br/>Node: {compact(row.node).map(at=><span key={at} className="ma-at">{at}</span>)}PHP: {compact(row.php).map(at=><span key={at} className="ma-at">{at}</span>)}</p>)}</details>
              :connection&&(connection.settings.node.length||connection.settings.php.length)?<p>Settings: {[...new Set([...connection.settings.node,...connection.settings.php])].join(', ')}</p>:<p>Configured in the kit or on the host; no module setting.</p>}</li>;})}</ul>
          :<p>Needs nothing beyond the kit’s own database and storage.</p>}
        {pack&&<>
          {pack.reads.length>0&&<><h3>Reads from other packs</h3><ul>{pack.reads.map(read=><li key={read.provider+read.view}><button className="ma-link" onClick={()=>onInspectModule?.(read.provider)}>{atlasPack(read.provider)?.title??read.provider}</button> · <code>{read.view}</code>{compact([read.node,read.php]).map(at=><span key={at} className="ma-at">{at}</span>)}{read.explainedBy&&<small> Explained by {read.explainedBy.replace('area:','shared area ').replace('relation:','catalog relation ')}.</small>}</li>)}</ul></>}
          {pack.publishes.length>0&&<><h3>Shares with other packs</h3><p>{pack.publishes.map(view=><code key={view.view}>{view.view} </code>)}{pack.readBy.length?<> read by {pack.readBy.map(id=>atlasPack(id)?.title??id).join(', ')}.</>:<> No pack reads it yet.</>}</p></>}
          <h3>Actions</h3><p>{pack.actions.queries} queries, {pack.actions.commands} commands{pack.actions.publicQueries+pack.actions.publicCommands?`, ${pack.actions.publicQueries+pack.actions.publicCommands} public actions`:''}. {pack.phpHandlersMatch?'PHP registers exactly the same actions.':'PHP handlers differ from the contract.'}</p>
          {pack.scheduled.length>0&&<p>Runs on the host schedule: {pack.scheduled.map(job=>`${job.command} (${job.every})`).join(', ')}.</p>}
          {pack.events.length>0&&<p>Can raise engine events: {pack.events.map(event=><code key={event}>{event} </code>)}</p>}
          {findings.length>0&&<><h3>Open atlas findings</h3><ul>{findings.map(f=><li key={f.check+f.message}><strong>{level[f.level]} · {f.check}</strong> {f.message}{f.at&&<span className="ma-at">{compact([f.at])[0]}</span>}</li>)}</ul></>}
        </>}
      </section>;})}
    <p className="ms-example-note">The atlas compares source files. It does not prove that this client’s host, providers or schedule are set up.</p>
  </div>;
}
