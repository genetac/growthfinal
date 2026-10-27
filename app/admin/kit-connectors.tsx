'use client';
import {useEffect,useMemo,useState,type ChangeEvent} from 'react';
import {backboneModules} from '@/lib/client-backbone';
import {ModulePricingView} from './module-pricing-view';
import {kitConnectorLayers,kitClosure,kitBacklog,compareKitTree,detectKitRuntime,splitPhpMethods,sha256Hex,kitCompareSkips,type KitConnectorManifest,type KitManifestConnector,type KitComparison,type KitTreeFile} from '@/lib/kit-connectors';

type Tab='modules'|'map'|'package'|'sync'|'backlog';
type PhpState='present'|'limited'|'missing';
const W=172,H=52,GX=38,GY=16,X0=8,Y0=30;
const TEXT=/\.(tsx?|mts|mjs|css|php)$/i, MAX_FILES=4000, MAX_BYTES=2_000_000;

function runtimeState(c:KitManifestConnector,runtime:'node'|'php'):[PhpState,string]{
 const row=backboneModules.find(m=>m.id===c.id);
 if(row){const s=row[runtime];return [s.status==='source-present'?'present':s.status==='limited'?'limited':'missing',s.note];}
 if(runtime==='php'&&c.id==='outbox')return ['present','Growth OS adapter overlay: Outbox.php, GrowthOutcomes.php and OutboxApi.'];
 return ['present',runtime==='php'?`${c.php.classFiles.length} classes, ${c.php.routes.length} routes.`:`${c.node.files.length} files.`];
}

export function KitConnectors(){
 const [manifest,setManifest]=useState<KitConnectorManifest|null>(null);
 const [failed,setFailed]=useState('');
 const [tab,setTab]=useState<Tab>('modules');
 const [selected,setSelected]=useState('pickup');
 const [picked,setPicked]=useState<Set<string>>(()=>new Set(['site','menu','pickup']));
 const [codeOnly,setCodeOnly]=useState(false);
 useEffect(()=>{let live=true;import('@/lib/kit-connectors.generated.json').then(m=>{if(live)setManifest((m.default||m) as unknown as KitConnectorManifest);}).catch(()=>{if(live)setFailed('The connector manifest could not be loaded.');});return()=>{live=false;};},[]);
 if(failed)return <section className="kc-page"><div className="cui-message error" role="alert">{failed}</div></section>;
 if(!manifest)return <section className="kc-page"><p className="kc-muted" role="status">Loading the Broader kit connector map…</p></section>;
 return <section className="kc-page" aria-labelledby="kc-title">
  <header className="kc-heading"><div><p className="ml-eyebrow">MODULE MAP<b>NEW</b></p><h1 id="kc-title">Every module, priced per business, built from connectors.</h1>
   <p>The rc.{manifest.generatedFrom.release.split('rc.')[1]} Node and PHP kits split into {manifest.connectors.length} connectors, measured from their real imports and class references. Choose a business type to see each of the 61 catalogue modules at its price for that type, then follow a module to the connectors that build it, what a client’s selection actually ships, and what still blocks separate delivery.</p></div>
   <nav className="kc-tabs" aria-label="Connector views">{([['modules','Modules & prices'],['map','Connectors'],['package','Package for a client'],['sync','Bring in changes'],['backlog','Decoupling backlog']] as [Tab,string][]).map(([id,label])=><button key={id} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</nav></header>
  {tab==='modules'&&<ModulePricingView manifest={manifest} onOpenConnector={id=>{setSelected(id);setTab('map');}}/>}
  {tab==='map'&&<MapView manifest={manifest} selected={selected} onSelect={setSelected}/>}
  {tab==='package'&&<PackageView manifest={manifest} picked={picked} setPicked={setPicked} codeOnly={codeOnly} setCodeOnly={setCodeOnly}/>}
  {tab==='sync'&&<SyncView manifest={manifest} onOpen={id=>{setSelected(id);setTab('map');}}/>}
  {tab==='backlog'&&<BacklogView manifest={manifest} onOpen={id=>{setSelected(id);setTab('map');}}/>}
  <p className="kc-boundary">{manifest.boundary} Source: {manifest.generatedFrom.node.kit} and {manifest.generatedFrom.php.kit}.</p>
 </section>;
}

function Graph({manifest,focus,highlight,onSelect,caption}:{manifest:KitConnectorManifest;focus?:string;highlight?:{picked:Set<string>;shipped:Set<string>};onSelect:(id:string)=>void;caption:string}){
 const layout=useMemo(()=>{const cols:KitManifestConnector[][]=kitConnectorLayers.map(()=>[]);manifest.connectors.forEach(c=>cols[c.layer].push(c));const pos=new Map<string,{x:number;y:number}>();cols.forEach((col,i)=>col.forEach((c,j)=>pos.set(c.id,{x:X0+i*(W+GX),y:Y0+j*(H+GY)})));return {pos,width:X0*2+cols.length*(W+GX)-GX,height:Y0+Math.max(...cols.map(c=>c.length))*(H+GY)};},[manifest]);
 const backlog=useMemo(()=>new Set(kitBacklog(manifest).filter(b=>b.reason==='wrong-way').map(b=>`${b.from}>${b.to}`)),[manifest]);
 const related=focus?new Set([focus,...manifest.connectors.find(c=>c.id===focus)!.dependsOn.map(d=>d.id),...manifest.connectors.filter(c=>c.dependsOn.some(d=>d.id===focus)).map(c=>c.id)]):null;
 return <div className="kc-graph-wrap"><svg className="kc-graph" viewBox={`0 0 ${layout.width} ${layout.height}`} style={{minWidth:Math.round(layout.width*.9)}} role="img" aria-label={caption}>
  {kitConnectorLayers.map((label,i)=><text key={label} className="kc-lane" x={X0+i*(W+GX)} y={16}>{label.toUpperCase()}</text>)}
  {manifest.connectors.flatMap(c=>c.dependsOn.map(d=>{const a=layout.pos.get(c.id)!,b=layout.pos.get(d.id);if(!b)return null;const x1=a.x+(b.x<a.x?0:b.x>a.x?W:W/2),x2=b.x+(b.x<a.x?W:b.x>a.x?0:W/2),y1=a.y+H/2,y2=b.y+H/2,mx=(x1+x2)/2;
   const on=focus?c.id===focus||d.id===focus:highlight?highlight.shipped.has(c.id)&&highlight.shipped.has(d.id):true;
   return <path key={`${c.id}>${d.id}`} d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} className={`kc-edge ${d.kind}${backlog.has(`${c.id}>${d.id}`)?' wrong':''}${on?(focus?' on':''):' off'}`}/>;}))}
  {manifest.connectors.map(c=>{const p=layout.pos.get(c.id)!;const [php]=runtimeState(c,'php');const cls=['kc-node',focus===c.id?'focus':'',related&&!related.has(c.id)?'dim':'',highlight?.picked.has(c.id)?'picked':highlight?.shipped.has(c.id)?'pulled':highlight?'dim':'',c.node.files.length+c.php.classFiles.length===0?'empty':''].join(' ');
   return <g key={c.id} className={cls} transform={`translate(${p.x},${p.y})`} tabIndex={0} role="button" aria-label={`${c.title}: ${c.node.files.length} Node files, PHP ${php}`} onClick={()=>onSelect(c.id)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(c.id);}}}>
    <rect width={W} height={H} rx={9}/><text x={11} y={21} className="kc-node-title">{c.title.length>23?c.title.slice(0,22)+'…':c.title}</text>
    <text x={11} y={39} className="kc-node-sub">{c.node.files.length} node · {c.php.routes.length} php routes</text><circle cx={W-13} cy={15} r={4.5} className={`kc-php ${php}`}/></g>;})}
 </svg>
 <div className="kc-legend"><span><i/>code dependency</span><span><i className="component"/>embeds a component</span><span><i className="wrong"/>points the wrong way</span><span><b className="kc-php present"/>PHP present</span><span><b className="kc-php limited"/>limited</span><span><b className="kc-php missing"/>adapter required</span></div></div>;
}

function MapView({manifest,selected,onSelect}:{manifest:KitConnectorManifest;selected:string;onSelect:(id:string)=>void}){
 const c=manifest.connectors.find(row=>row.id===selected)||manifest.connectors[0];
 const usedBy=manifest.connectors.filter(row=>row.dependsOn.some(d=>d.id===c.id));
 const [nodeState,nodeNote]=runtimeState(c,'node'),[phpState,phpNote]=runtimeState(c,'php');
 const declared=new Set(c.declared),measured=new Set(c.dependsOn.map(d=>d.id));
 const title=(id:string)=>manifest.connectors.find(row=>row.id===id)?.title||id;
 const clientFiles=[...c.node.files,...c.php.classFiles].filter(f=>f.clientSpecific),overrides=[...c.node.files,...c.php.classFiles].filter(f=>f.override);
 return <div className="kc-split"><Graph manifest={manifest} focus={c.id} onSelect={onSelect} caption="Connector dependency map"/>
  <aside className="kc-detail" aria-live="polite"><p className="ml-eyebrow">{kitConnectorLayers[c.layer].toUpperCase()}{c.structural?' · STRUCTURAL':''}</p><h2>{c.title}</h2><code className="kc-id">{c.id}</code>
   {c.note&&<p className="kc-muted">{c.note}</p>}
   <div className="kc-badges"><span className={`kc-badge ${nodeState}`}>Node · {nodeState}</span><span className={`kc-badge ${phpState}`}>PHP · {phpState}</span>{clientFiles.length>0&&<span className="kc-badge limited">{clientFiles.length} Alma-specific</span>}{overrides.length>0&&<span className="kc-badge">{overrides.length} adapter overrides</span>}</div>
   <dl className="kc-runtime"><dt>Node</dt><dd>{nodeNote}</dd><dt>PHP</dt><dd>{phpNote}</dd></dl>
   {c.catalog.length>0&&<><h3>Catalogue modules</h3><p className="kc-chips">{c.catalog.map(id=><code key={id}>{id}</code>)}</p></>}
   <h3>Depends on · measured {c.dependsOn.length}{declared.size?` · declared ${declared.size}`:''}</h3>
   {c.dependsOn.length?<ul className="kc-deps">{c.dependsOn.map(d=><li key={d.id}><button className="kc-link" onClick={()=>onSelect(d.id)}>{title(d.id)}</button> <span className={`kc-badge ${d.kind==='code'?'':'muted'}`}>{d.kind}</span>{d.runtimes.map(r=><span key={r} className="kc-badge muted">{r}</span>)}{!declared.has(d.id)&&backboneModules.some(m=>m.id===c.id)&&backboneModules.some(m=>m.id===d.id)&&<span className="kc-badge limited">not declared</span>}
    <details><summary>Where</summary><ul>{d.evidence.map(e=><li key={e}><code>{e}</code></li>)}</ul></details></li>)}</ul>:<p className="kc-muted">No dependencies.</p>}
   {[...declared].filter(id=>!measured.has(id)).length>0&&<p className="kc-muted">Declared but not imported directly: {[...declared].filter(id=>!measured.has(id)).map(title).join(', ')}.</p>}
   <h3>Used by</h3>{usedBy.length?<p className="kc-chips">{usedBy.map(u=><button key={u.id} className="kc-link" onClick={()=>onSelect(u.id)}>{u.title}</button>)}</p>:<p className="kc-muted">Nothing depends on it.</p>}
   {c.node.models.length>0&&<><h3>Database models</h3><p className="kc-chips">{c.node.models.map(m=><code key={m}>{m}</code>)}</p></>}
   {c.node.routes.length>0&&<details className="kc-more"><summary>Node routes ({c.node.routes.length})</summary><ul>{c.node.routes.map(r=><li key={r}><code>{r}</code></li>)}</ul></details>}
   {c.php.routes.length>0&&<details className="kc-more"><summary>PHP routes ({c.php.routes.length})</summary><ul>{c.php.routes.map(r=><li key={r}><code>{r}</code></li>)}</ul></details>}
   {clientFiles.length>0&&<details className="kc-more"><summary>Alma-specific content to move into client data ({clientFiles.length})</summary><ul>{clientFiles.map(f=><li key={f.path}><code>{f.path}</code></li>)}</ul></details>}
   <details className="kc-more"><summary>All files ({c.node.files.length+c.php.classFiles.length})</summary><ul>{[...c.node.files,...c.php.classFiles].map(f=><li key={f.path}><code>{f.path}</code>{f.override&&<span className="kc-badge muted">override</span>}</li>)}</ul></details>
  </aside></div>;
}

function PackageView({manifest,picked,setPicked,codeOnly,setCodeOnly}:{manifest:KitConnectorManifest;picked:Set<string>;setPicked:(s:Set<string>)=>void;codeOnly:boolean;setCodeOnly:(v:boolean)=>void}){
 const shipped=new Set(kitClosure(manifest,picked,{codeOnly}));
 const rows=manifest.connectors.filter(c=>shipped.has(c.id));
 const pulled=rows.filter(c=>!picked.has(c.id)&&c.id!=='core');
 const files=rows.reduce((n,c)=>n+c.node.files.length,0),alma=rows.reduce((n,c)=>n+[...c.node.files,...c.php.classFiles].filter(f=>f.clientSpecific).length,0);
 const phpLimits=rows.map(c=>[c,runtimeState(c,'php')] as const).filter(([,s])=>s[0]!=='present');
 const [copied,setCopied]=useState('');
 const toggle=(id:string)=>{const next=new Set(picked);if(next.has(id))next.delete(id);else next.add(id);setPicked(next);};
 const copy=async()=>{const payload={schemaVersion:1,release:manifest.generatedFrom.release,selected:[...picked],shipped:[...shipped],nodeFiles:rows.flatMap(c=>c.node.files.map(f=>f.path)),phpClasses:rows.flatMap(c=>c.php.classFiles.map(f=>f.path)),phpLimits:phpLimits.map(([c,s])=>({id:c.id,state:s[0]}))};try{await navigator.clipboard.writeText(JSON.stringify(payload,null,1));setCopied('Copied.');}catch{setCopied('The browser blocked clipboard access.');}};
 return <div className="kc-split"><Graph manifest={manifest} highlight={{picked,shipped}} onSelect={toggle} caption="Connectors shipped for this selection"/>
  <aside className="kc-detail"><h2>Package for a client</h2><p className="kc-muted">Tick what the client ordered. Outlined connectors come along because of today’s code coupling. Nothing is installed or removed from a kit here.</p>
   <fieldset className="kc-picks"><legend>Ordered connectors</legend>{manifest.connectors.filter(c=>c.id!=='core').map(c=><label key={c.id}><input type="checkbox" checked={picked.has(c.id)} onChange={()=>toggle(c.id)}/> {c.title}</label>)}</fieldset>
   <label className="kc-toggle"><input type="checkbox" checked={codeOnly} onChange={e=>setCodeOnly(e.target.checked)}/> Ignore component embeds (what remains once site and admin use slots)</label>
   <div className="kc-totals"><div><strong>{picked.size}</strong>ordered</div><div><strong>{shipped.size}</strong>shipped</div><div><strong>{files}</strong>Node files</div><div><strong>{alma}</strong>Alma-specific files</div></div>
   {pulled.length>0&&<div className="kc-note"><strong>Pulled in without being ordered:</strong> {pulled.map(c=>c.title).join(', ')}.</div>}
   {phpLimits.length>0&&<div className="kc-note"><strong>PHP / shared hosting:</strong><ul>{phpLimits.map(([c,s])=><li key={c.id}>{c.title} — {s[0]==='missing'?'adapter required':'limited'}: {s[1]}</li>)}</ul></div>}
   <button className="cui-primary" onClick={()=>void copy()}>Copy package manifest</button> <span className="kc-muted" role="status">{copied}</span>
  </aside></div>;
}

async function readTree(list:FileList,onProgress:(n:number,total:number)=>void):Promise<{files:KitTreeFile[];skipped:number}>{
 const all=[...list].filter(f=>{const p=(f as File&{webkitRelativePath?:string}).webkitRelativePath||f.name;return TEXT.test(p)&&!kitCompareSkips.test(p.replace(/\\/g,'/'));});
 if(all.length>MAX_FILES)throw Error(`The folder has ${all.length} source files; the limit is ${MAX_FILES}. Choose the project folder itself, without node_modules.`);
 const files:KitTreeFile[]=[];let skipped=0,i=0;
 for(const f of all){i++;if(i%25===0)onProgress(i,all.length);if(f.size>MAX_BYTES){skipped++;continue;}
  const path=(f as File&{webkitRelativePath?:string}).webkitRelativePath||f.name,bytes=new Uint8Array(await f.arrayBuffer()),text=new TextDecoder().decode(bytes);
  const row:KitTreeFile={path,sha256:await sha256Hex(bytes)};if(text.includes('\r\n'))row.normalizedSha256=await sha256Hex(text.replace(/\r\n/g,'\n'));
  if(/\/Api\/\w+\.php$/.test(path.replace(/\\/g,'/'))){row.phpMethods={};for(const [m,body] of Object.entries(splitPhpMethods(text)))row.phpMethods[m]=await sha256Hex(body);}
  files.push(row);}
 onProgress(all.length,all.length);return {files,skipped};
}

function SyncView({manifest,onOpen}:{manifest:KitConnectorManifest;onOpen:(id:string)=>void}){
 const [state,setState]=useState<{busy?:string;error?:string;result?:KitComparison;skipped?:number;name?:string}>({});
 const choose=async(event:ChangeEvent<HTMLInputElement>)=>{const list=event.target.files;if(!list?.length)return;const name=((list[0] as File&{webkitRelativePath?:string}).webkitRelativePath||'').split('/')[0]||'Selected folder';
  setState({busy:'Reading files…',name});
  try{const {files,skipped}=await readTree(list,(n,t)=>setState(s=>({...s,busy:`Hashing ${n} of ${t} files…`})));const runtime=detectKitRuntime(files.map(f=>f.path));
   if(!runtime){setState({name,error:'No kit root found. Choose the folder containing src/app/layout.tsx (Node) or almachaab-app/routes.php (PHP).'});return;}
   setState({name,result:compareKitTree(manifest,runtime,files),skipped});}catch(error){setState({name,error:error instanceof Error?error.message:'The folder could not be read.'});}
  event.target.value='';};
 const r=state.result,title=(id:string)=>manifest.connectors.find(c=>c.id===id)?.title||'Not in a connector yet';
 const groups=r?[...new Set(r.changes.map(c=>c.connector))].map(id=>({id,rows:r.changes.filter(c=>c.connector===id)})):[];
 return <div className="kc-sync"><div className="kc-card"><h2>Bring in changes from the original project</h2>
   <p className="kc-muted">Choose the original Alma Chaab folder after you fix or improve something there — the Node project root, or the Getspace folder that holds <code>almachaab-app</code>. Your browser hashes the source files and compares them with this kit copy, connector by connector. <strong>Files are read in this browser only; nothing is uploaded or changed.</strong> Databases, uploads and node_modules are skipped.</p>
   <label className="kc-drop"><input type="file" multiple onChange={e=>void choose(e)} {...{webkitdirectory:'',directory:''}}/><span>Choose a folder…</span></label>
   {state.busy&&<p role="status" className="kc-muted">{state.busy}</p>}{state.error&&<div className="cui-message error" role="alert">{state.error}</div>}</div>
  {r&&<div className="kc-card" aria-live="polite"><h2>{state.name} · {r.runtime==='node'?'Node':'PHP'}</h2>
   <div className="kc-totals"><div><strong>{r.scanned}</strong>files compared</div><div><strong>{r.unchanged}</strong>unchanged</div><div><strong>{r.touched.length}</strong>connectors touched</div><div><strong>{r.overrideConflicts}</strong>manual merges</div></div>
   {!r.changes.length?<p className="kc-ok">No differences: the kit copy is in step with this folder.</p>:<>
    <p className="kc-muted">Re-sync only the connectors listed. Files the kit copy overrides need a manual merge, because the Growth OS adapter changed them too.{state.skipped?` ${state.skipped} files over 2 MB were skipped.`:''}</p>
    {groups.map(g=><section key={g.id} className="kc-group"><h3>{g.id==='unassigned'?<span>Not in a connector yet</span>:<button className="kc-link" onClick={()=>onOpen(g.id)}>{title(g.id)}</button>} <span className="kc-badge muted">{g.rows.length}</span></h3>
     <ul>{g.rows.map(c=><li key={c.connector+c.path}><span className={`kc-badge ${c.state==='changed'&&c.override?'missing':c.state==='line-endings-only'?'muted':c.state==='removed'?'limited':''}`}>{c.state==='line-endings-only'?'line endings only':c.override&&c.state==='changed'?'merge by hand':c.state}</span> <code>{c.path}</code>{c.detail&&<small> {c.detail}</small>}</li>)}</ul></section>)}</>}
  </div>}</div>;
}

function BacklogView({manifest,onOpen}:{manifest:KitConnectorManifest;onOpen:(id:string)=>void}){
 const items=useMemo(()=>kitBacklog(manifest),[manifest]);
 const title=(id:string)=>manifest.connectors.find(c=>c.id===id)?.title||id;
 const sections=[['wrong-way','Points the wrong way','A lower-layer connector reaches up into a feature. Cut these first: they make every package ship more than ordered.'],['undeclared','Measured but not declared','The code needs this connector, but the backbone catalogue does not list the dependency, so a compiled plan under-reports what ships.'],['host-static-import','Host imports a feature directly','The public site or admin shell imports the feature statically. Replace with a section slot or tab registry so it ships only when selected.']] as const;
 return <div className="kc-backlog">{sections.map(([reason,heading,intro])=>{const rows=items.filter(i=>i.reason===reason);return <section key={reason} className="kc-card"><h2>{heading} <span className="kc-badge muted">{rows.length}</span></h2><p className="kc-muted">{intro}</p>
  <table className="kc-table"><thead><tr><th scope="col">From → to</th><th scope="col">Evidence</th><th scope="col">Proposed fix</th></tr></thead><tbody>{rows.map(i=><tr key={i.from+i.to}><td><button className="kc-link" onClick={()=>onOpen(i.from)}>{title(i.from)}</button> → {title(i.to)}<br/><span className="kc-badge muted">{i.kind}</span></td><td>{i.evidence.slice(0,3).map(e=><code key={e}>{e}</code>)}</td><td>{i.fix}</td></tr>)}</tbody></table></section>;})}</div>;
}
