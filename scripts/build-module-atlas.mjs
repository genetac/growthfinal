// Code Atlas: reads every layer of the module system from source and checks that the layers correspond.
//   catalog areas → backbone modules → pack module.json → contract.json → Node api/store → PHP Pack.php handlers
//   → published/consumed views → settings and connections → scheduled jobs → UE bridge events → builder output.
// Every fact names the file and line it came from. PHP handlers are read by loading each Pack.php the way the PHP kit
// does (scripts/atlas/php-pack-probe.php); builder correspondence is checked by compiling every area and generating
// six real client kits in memory. Nothing is deployed, sent or written outside this repository.
//
//   node scripts/build-module-atlas.mjs                 check: fail on a broken correspondence or a stale atlas
//   node scripts/build-module-atlas.mjs --write         write lib/module-atlas.generated.ts
//   node scripts/build-module-atlas.mjs --html [file]   also write the standalone atlas page (default dist/atlas/)
import {spawnSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {solutions,solutionGroups,solutionProviders,solutionSlices,industryStarters,compileSolutionScope} from '../lib/solution-catalog.ts';
import {backboneModules,backboneCoreModules,compileClientBackbone,defaultBackboneModules} from '../lib/client-backbone.ts';
import {clientModulePackMeta} from '../lib/client-module-packs-meta.generated.ts';
import {clientModulePackSources,clientModuleKernelFiles,clientModulePhpKernelFiles} from '../lib/client-module-packs.generated.ts';
import {moduleConnections} from '../lib/module-connections.ts';
import {nativeModuleBindings} from '../lib/module-native-bindings.generated.ts';
import {moduleDeliveryScope} from '../lib/module-delivery-scopes.ts';
import {kitConnections,nonSettingLiterals} from '../lib/kit-connections.ts';
import {buildClientProject} from '../lib/client-project-builder.ts';
import {readClientZip} from '../lib/client-project-zip.ts';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2),write=args.includes('--write'),htmlAt=args.indexOf('--html');
const target='lib/module-atlas.generated.ts';
// Tests point the atlas at a modified copy of the pack sources to prove that broken correspondences are caught.
const defaultModules=resolve(root,'client-runtime-adapters/modules');
const modulesDir=process.env.GROWTH_ATLAS_MODULES_DIR?resolve(process.env.GROWTH_ATLAS_MODULES_DIR):defaultModules;
const modulesPath=modulesDir===defaultModules?'client-runtime-adapters/modules':modulesDir;
const read=path=>readFileSync(resolve(root,path),'utf8');
const sources=new Map(),breaks=new Map();
function source(path){if(!sources.has(path))sources.set(path,existsSync(resolve(root,path))?read(path):'');return sources.get(path);}
function lineAt(path,index){let b=breaks.get(path);if(!b){b=[];const s=source(path);for(let i=0;i<s.length;i++)if(s.charCodeAt(i)===10)b.push(i);breaks.set(path,b);}
 let lo=0,hi=b.length;while(lo<hi){const mid=(lo+hi)>>1;if(b[mid]<index)lo=mid+1;else hi=mid;}return lo+1;}
function scan(path,re){const s=source(path),out=[];for(const m of s.matchAll(re))out.push({m,at:`${path}:${lineAt(path,m.index)}`});return out;}
const uniq=list=>[...new Set(list)];
const sorted=list=>uniq(list).sort();
// File references sort by path, then by line number (store.ts:73 before store.ts:164).
const sortedAt=list=>uniq(list).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));

// ---------- Settings: environment variable names each runtime reads ----------
const settingName=/^[A-Z][A-Z0-9]*_[A-Z0-9_]+$/,nonSetting=new Set(nonSettingLiterals);
function settingsIn(path,runtime){
 const found=[],add=(name,at)=>{if(settingName.test(name)&&!nonSetting.has(name))found.push({name,at});};
 for(const {m,at} of scan(path,/['"`]([A-Z][A-Z0-9]*_[A-Z0-9_]+)['"`]/g))add(m[1],at);
 if(runtime==='node'){
  for(const {m,at} of scan(path,/(?:\bprocess\.env|\benv\(\)|\benv|\be)\.([A-Z][A-Z0-9_]+)\b/g))add(m[1],at);
  for(const {m} of scan(path,/\btype Env=\{([^}]*)\}/g))for(const k of m[1].matchAll(/([A-Z][A-Z0-9_]+)\??:/g))add(k[1],`${path}:${lineAt(path,m.index+m[0].indexOf(k[0]))}`);
 }
 return found;
}
const connectionBySetting=new Map();
for(const c of kitConnections)for(const name of [...c.settings.node,...c.settings.php])connectionBySetting.set(name,c.id);
function settingRows(node,php){
 const names=sorted([...node,...php].map(row=>row.name));
 return names.map(name=>({name,connection:connectionBySetting.get(name)??null,node:sortedAt(node.filter(r=>r.name===name).map(r=>r.at)),php:sortedAt(php.filter(r=>r.name===name).map(r=>r.at))}));
}

// ---------- Checks ----------
const checks=[];
function check(id,title,layers){const row={id,title,layers,checked:0,status:'pass',findings:[]};checks.push(row);
 return {count(n=1){row.checked+=n;},find(level,subject,message,at){row.findings.push({level,subject,message,...(at?{at}:{})});}};}
const decisions=[];

// ---------- Packs: facts from source ----------
const meta=new Map(clientModulePackMeta.map(p=>[p.id,p]));
const packIds=clientModulePackMeta.map(p=>p.id);
const dirs=readdirSync(modulesDir).filter(n=>existsSync(join(modulesDir,n,'module.json'))).sort();
const contracts=Object.fromEntries(packIds.map(id=>[id,JSON.parse(clientModulePackSources[id].phpFiles[`almachaab-app/growth-modules/${id}/contract.json`])]));
const files=id=>{const base=`${modulesPath}/${id}`;return {base,manifest:base+'/module.json',node:[base+'/api.ts',base+'/store.ts'],php:base+'/php/Pack.php'};};
const viewDef=/CREATE VIEW (?:IF NOT EXISTS )?([a-z][a-z0-9_]*)/g;
const guardRe=/integration\(\s*['"]([a-z0-9-]+)['"]\s*,\s*['"]([a-z0-9_]+)['"]\s*\)/g;
const publishes=new Map(),viewOwner=new Map();
for(const id of packIds){const f=files(id),rows=new Map();
 for(const path of f.node)for(const {m,at} of scan(path,viewDef))rows.set(m[1],{view:m[1],node:at,php:null});
 for(const {m,at} of scan(f.php,viewDef)){const r=rows.get(m[1])??{view:m[1],node:null,php:null};r.php=at;rows.set(m[1],r);}
 publishes.set(id,[...rows.values()].sort((a,b)=>a.view.localeCompare(b.view)));for(const v of rows.keys())viewOwner.set(v,id);}

// Kernel: settings and UE events, per runtime.
const kernelNode=readdirSync(resolve(root,'client-runtime-adapters/kernel/node')).filter(n=>n.endsWith('.ts')).sort().map(n=>'client-runtime-adapters/kernel/node/'+n);
const kernelPhp=readdirSync(resolve(root,'client-runtime-adapters/kernel/php')).filter(n=>n.endsWith('.php')).sort().map(n=>'client-runtime-adapters/kernel/php/'+n);
const kernelSettings=settingRows(kernelNode.flatMap(p=>settingsIn(p,'node')),kernelPhp.flatMap(p=>settingsIn(p,'php')));
const eventsIn=(paths,re)=>paths.flatMap(p=>scan(p,re).map(({m,at})=>({type:m[1],at,path:p})));
const nodeEvents=eventsIn(kernelNode,/(?:ueEmit\(|eventType:)\s*'([a-z][a-z._]+)'/g),phpEvents=eventsIn(kernelPhp,/(?:ueEmit\(|'eventType'=>)\s*'([a-z][a-z._]+)'/g);
const ueContract=JSON.parse(read('contracts/ue-bridge-v1.json'));
const kernelEvents=sorted([...nodeEvents,...phpEvents].map(e=>e.type).concat(Object.keys(ueContract.events))).map(type=>({type,node:nodeEvents.find(e=>e.type===type)?.at??null,php:phpEvents.find(e=>e.type===type)?.at??null,contract:type in ueContract.events}));
const workflowEvents=sorted(nodeEvents.filter(e=>e.path.endsWith('/workflow.ts')).map(e=>e.type));

const background=/^(dispatch|run-due|deliver|drain|sweep|process-due|send-due)$/;
// Behaviour flags come from module.json itself; C13 checks that the generated metadata still matches it.
const manifests=new Map(packIds.map(id=>{const mf=JSON.parse(source(files(id).manifest)||'{}');
 return [id,{connections:mf.connections??[],scheduled:(mf.scheduled??[]).map(j=>({command:j.command,every:j.every,purpose:j.purpose,env:j.env??{}})),optional:mf.optional??[],webhook:!!mf.webhook,webhookGet:!!mf.webhookGet,public:!!mf.public,publicLabel:mf.public?mf.publicLabel??null:null}];}));
const packs=[];
for(const id of packIds){
 const f=files(id),m={...meta.get(id),...manifests.get(id)},c=contracts[id];
 const nodeSettings=f.node.flatMap(p=>settingsIn(p,'node')),phpSettings=settingsIn(f.php,'php');
 // Scheduled commands read their env through the generated scheduler on both runtimes.
 for(const job of m.scheduled)for(const name of Object.values(job.env)){const at=scan(f.manifest,new RegExp(`"${name}"`,'g'))[0]?.at??f.manifest;nodeSettings.push({name,at});phpSettings.push({name,at});}
 const reads=[];
 for(const path of f.node)for(const {m:g,at} of scan(path,guardRe))if(!reads.some(r=>r.provider===g[1]&&r.view===g[2]))reads.push({provider:g[1],view:g[2],node:at,php:null});
 for(const {m:g,at} of scan(f.php,guardRe)){const r=reads.find(x=>x.provider===g[1]&&x.view===g[2]);if(r)r.php??=at;else reads.push({provider:g[1],view:g[2],node:null,php:at});}
 const uses=/kernel\/node\/workflow/.test(f.node.map(source).join('\n'));
 packs.push({id,title:m.title,areas:[...m.solutions],permission:m.permission,public:m.public,connections:[...m.connections],
  settings:settingRows(nodeSettings,phpSettings),publishes:publishes.get(id),
  reads:reads.sort((a,b)=>(a.provider+a.view).localeCompare(b.provider+b.view)).map(r=>({...r,declaredOptional:m.optional.includes(r.provider),explainedBy:null})),readBy:[],
  actions:{queries:Object.keys(c.queries??{}).length,commands:Object.keys(c.commands??{}).length,publicQueries:Object.keys(c.publicQueries??{}).length,publicCommands:Object.keys(c.publicCommands??{}).length},phpHandlersMatch:false,
  scheduled:m.scheduled.map(j=>({command:j.command,every:j.every,env:Object.values(j.env)})),webhook:{post:m.webhook,get:m.webhookGet},
  events:uses?workflowEvents:[],background:Object.keys(c.commands??{}).filter(k=>background.test(k)&&!m.scheduled.some(j=>j.command===k)).sort(),
  _workflow:uses,_phpWorkflow:/\bWorkflow\b|WorkflowStore\b/.test(source(f.php))});
}
for(const p of packs)for(const r of p.reads){const q=packs.find(x=>x.id===r.provider);if(q&&!q.readBy.includes(p.id))q.readBy.push(p.id);}
for(const p of packs)p.readBy.sort();

// ---------- C1 Catalog ↔ backbone ↔ packs ----------
{const k=check('C1','Every catalog area resolves to backend modules, and every pack names the areas it implements',['catalog','backbone','module.json']);
 const backboneIds=new Set(backboneModules.map(r=>r.id));
 for(const s of solutions){k.count();
  for(const mod of s.modules)if(!backboneIds.has(mod))k.find('fail',s.id,`Names backend module ${mod}, which the backbone does not define.`,'lib/solution-catalog.ts');
  for(const mod of s.modules)if(meta.has(mod)&&!meta.get(mod).solutions.includes(s.id))k.find('fail',s.id,`Lists pack ${mod}, but ${mod}/module.json does not list this area.`,files(mod).manifest);
  if(s.delivery==='client-kit'&&!(solutionSlices[s.id]??[]).some(sl=>!sl.partial)&&!s.modules.some(mod=>!meta.has(mod)))k.find('warn',s.id,'Delivered through the client kit, but no pack or kit module covers it completely.');}
 for(const p of clientModulePackMeta){k.count();
  if(!backboneIds.has(p.id))k.find('fail',p.id,'Pack has no backbone module.',files(p.id).manifest);
  if(!dirs.includes(p.id))k.find('fail',p.id,'Pack metadata has no source folder; regenerate the packs.');
  for(const sid of p.solutions)if(!solutions.find(s=>s.id===sid)?.modules.includes(p.id))k.find('fail',p.id,`Implements ${sid}, but that area does not list the pack.`,files(p.id).manifest);}
 for(const d of dirs)if(!meta.has(d))k.find('fail',d,'Pack folder is missing from the generated metadata; regenerate the packs.');}

// ---------- C2 Relations ----------
{const k=check('C2','Catalog relations point at real areas, prerequisites are acyclic and labelled as prerequisites',['catalog','delivery scopes','connection cards']);
 const ids=new Set(solutions.map(s=>s.id));
 for(const s of solutions){
  for(const t of [...s.requires,...s.recommends]){k.count();if(!ids.has(t)||t===s.id)k.find('fail',s.id,`Relation target ${t} is not another catalog area.`,'lib/solution-catalog.ts');}
  for(const rel of moduleDeliveryScope(s.id).relatedServices){k.count();if(!ids.has(rel.id))k.find('fail',s.id,`Delivery scope names unknown area ${rel.id}.`,'lib/module-delivery-scopes.ts');}
  for(const t of s.requires)if(!moduleConnections.some(c=>c.from===s.id&&c.to===t&&c.prerequisite))k.find('fail',s.id,`Requires ${t}, but the connection card does not mark it as a prerequisite.`,'lib/module-connections.ts');}
 const visiting=new Set(),done=new Set();
 const visit=(id,path)=>{if(done.has(id))return;if(visiting.has(id)){k.find('fail',id,'Prerequisite cycle: '+[...path,id].join(' → '));return;}visiting.add(id);for(const t of solutions.find(s=>s.id===id).requires)visit(t,[...path,id]);visiting.delete(id);done.add(id);};
 for(const s of solutions)visit(s.id,[]);
 for(const c of moduleConnections.filter(c=>c.relation==='required'&&!c.prerequisite))k.find('info',c.from,`Needs ${c.to} only when it applies (${c.when.split('. ')[0].replace(/\.$/,'')}); shown as a recommendation, not added automatically.`,'lib/module-delivery-scopes.ts');}

// ---------- C3 Contract ↔ PHP handlers (probe) ----------
const probe=(()=>{const dir=mkdtempSync(join(tmpdir(),'growth-atlas-'));
 try{const file=join(dir,'contracts.json');writeFileSync(file,JSON.stringify(contracts));
  const r=spawnSync('php',['-f',resolve(root,'scripts/atlas/php-pack-probe.php'),modulesDir,file],{encoding:'utf8',maxBuffer:16*1024*1024});
  if(r.error||r.status!==0)throw Error('The Code Atlas needs the PHP 8.3 CLI to read the PHP pack handlers: '+(r.error?.message??r.stderr.slice(0,400)));
  return JSON.parse(r.stdout);}finally{rmSync(dir,{recursive:true,force:true});}})();
{const k=check('C3','Each PHP pack registers exactly the actions its contract.json allows',['contract.json','php/Pack.php']);
 for(const p of packs){const c=contracts[p.id],pr=probe[p.id],f=files(p.id);k.count();
  if(!pr?.present){k.find('fail',p.id,'php/Pack.php is missing.',f.php);continue;}
  if(pr.error){k.find('fail',p.id,'php/Pack.php does not load: '+pr.error,f.php);continue;}
  let ok=true;
  for(const kind of ['queries','commands','publicQueries','publicCommands']){const want=Object.keys(c[kind]??{}),have=pr[kind]??[];
   for(const a of want.filter(a=>!have.includes(a))){ok=false;k.find('fail',p.id,`Contract ${kind} ${a} has no PHP handler.`,f.php);}
   for(const a of have.filter(a=>!want.includes(a))){ok=false;k.find('fail',p.id,`PHP registers ${kind} ${a}, which the contract (from Node api.ts) does not have.`,f.php);}}
  if(pr.webhook!==p.webhook.post){ok=false;k.find('fail',p.id,`module.json webhook is ${p.webhook.post}, but PHP ${pr.webhook?'registers':'does not register'} a webhook handler.`,f.php);}
  if(pr.webhookGet!==p.webhook.get){ok=false;k.find('fail',p.id,'module.json webhookGet and the PHP webhookGet handler disagree.',f.php);}
  if(!pr.store){ok=false;k.find('fail',p.id,'PHP pack has no store factory.',f.php);}
  p.phpHandlersMatch=ok;}}

// ---------- C4 Public surface ----------
{const k=check('C4','A pack has public routes exactly when its contract has public actions, and homepage links lead to a page',['module.json','contract.json','Node routes']);
 for(const p of packs){k.count();const pub=p.actions.publicQueries+p.actions.publicCommands>0,route=`src/app/api/${p.id}/route.ts` in clientModulePackSources[p.id].files;
  if(pub!==p.public)k.find('fail',p.id,pub?'Contract has public actions, but module.json does not make the pack public, so no route serves them.':'module.json makes the pack public, but its contract has no public action.',files(p.id).manifest);
  if(route!==meta.get(p.id).public)k.find('fail',p.id,'Generated public route does not follow module.json public; regenerate the packs.');
  if(p.webhook.post!==(`src/app/api/${p.id}/webhook/route.ts` in clientModulePackSources[p.id].files))k.find('fail',p.id,'Generated webhook route does not follow module.json webhook; regenerate the packs.');
  // The kit homepage links every publicLabel to /growth-console.html?module=<id>&mode=public, which needs a public page.
  if(manifests.get(p.id).publicLabel&&!contracts[p.id].publicUi)k.find('fail',p.id,`The homepage links “${manifests.get(p.id).publicLabel}” to a public console page, but the pack has none.`,files(p.id).manifest);
  if(pub&&!contracts[p.id].publicUi)k.find('info',p.id,'Public actions have no console page; customers reach them through a private link, a document page or the client’s own pages.',files(p.id).node[0]);}}

// ---------- C5 Native reads ----------
{const k=check('C5','Each cross-pack read targets a published view, is guarded, matches on Node and PHP and is declared optional',['store.ts','php/Pack.php','module.json optional']);
 const referenced=new Set();
 for(const p of packs){const f=files(p.id);
  for(const r of p.reads){k.count();const owner=viewOwner.get(r.view),pub=publishes.get(r.provider)?.find(v=>v.view===r.view);
   if(!meta.has(r.provider))k.find('fail',p.id,`Reads from ${r.provider}, which is not a pack.`,r.node??r.php);
   else if(!pub)k.find('fail',p.id,`Reads ${r.view}, which ${r.provider} does not publish${owner?` (${owner} does)`:''}.`,r.node??r.php);
   else{if(!pub.node)k.find('fail',p.id,`${r.provider} does not create ${r.view} on Node.`,pub.php);if(!pub.php)k.find('fail',p.id,`${r.provider} does not create ${r.view} on PHP.`,pub.node);}
   if(!r.node)k.find('fail',p.id,`PHP reads ${r.provider}/${r.view}; Node does not.`,r.php);
   if(!r.php)k.find('fail',p.id,`Node reads ${r.provider}/${r.view}; PHP does not.`,r.node);
   if(!r.declaredOptional)k.find('fail',p.id,`Reads ${r.provider} but module.json optional does not list it, so the plan never offers the connection.`,f.manifest);}
  // Every reference to another pack's view must sit behind an integration() guard for that pack.
  for(const path of [...f.node,f.php])for(const [view,owner] of viewOwner){if(owner===p.id)continue;
   for(const {at} of scan(path,new RegExp(`\\b${view}\\b`,'g'))){k.count();referenced.add(view);
    if(p.reads.some(r=>r.view===view))continue;
    if(p.reads.some(r=>r.provider===owner))k.find('info',p.id,`Reads ${view} under the ${owner} guard for ${p.reads.filter(r=>r.provider===owner).map(r=>r.view).join(', ')}; both views come from the same pack version.`,at);
    else k.find('fail',p.id,`Reads ${view} from ${owner} without an integration() guard.`,at);}}}
 for(const p of packs)for(const v of p.publishes)if(!referenced.has(v.view))k.find('info',p.id,`Publishes ${v.view}, which no pack reads yet.`,v.node??v.php);}

// ---------- C6 Reads explained by the catalog ----------
{const k=check('C6','Every native read is explained by a catalog relation or a shared area',['store.ts','catalog relations']);
 const areasOf=id=>solutions.filter(s=>s.modules.includes(id)).map(s=>s.id);
 for(const p of packs)for(const r of p.reads){k.count();const from=areasOf(p.id),to=areasOf(r.provider);
  const shared=from.find(a=>to.includes(a));
  const link=moduleConnections.find(c=>(from.includes(c.from)&&to.includes(c.to))||(from.includes(c.to)&&to.includes(c.from)));
  r.explainedBy=shared?`area:${shared}`:link?`relation:${link.id}`:null;
  if(!r.explainedBy)k.find('warn',p.id,`Reads ${r.provider}, but no catalog relation connects their areas, so plans never explain this connection.`,r.node??r.php);}
 const atlasReads=sorted(packs.flatMap(p=>p.reads.filter(r=>r.node).map(r=>[p.id,r.provider,r.view].join(':'))));
 const generated=sorted(nativeModuleBindings.map(b=>[b.consumer,b.provider,b.view].join(':')));k.count();
 if(modulesDir===defaultModules&&JSON.stringify(atlasReads)!==JSON.stringify(generated))k.find('fail','native bindings','lib/module-native-bindings.generated.ts differs from the reads in source; run npm run verify:module-connections -- --write.','lib/module-native-bindings.generated.ts');}

// ---------- C7 Scheduled and background commands ----------
{const k=check('C7','Scheduled commands exist and run as staff; background commands have a schedule or an owner decision',['module.json scheduled','contract.json','growth-schedule']);
 for(const p of packs){const c=contracts[p.id],f=files(p.id);
  for(const j of p.scheduled){k.count();const cmd=c.commands?.[j.command];
   if(!cmd)k.find('fail',p.id,`Schedules ${j.command}, which the contract does not have.`,f.manifest);else if(cmd.owner)k.find('fail',p.id,`Schedules owner command ${j.command}.`,f.manifest);}
  for(const cmd of p.background){k.count();const at=scan(f.node[0],new RegExp(`['"]?${cmd}['"]?:\\{`,'g'))[0]?.at;
   k.find('decision',p.id+' '+cmd,`${p.title}: ${cmd} is a background command with no schedule, so it only runs when someone presses it.`,at);
   decisions.push({id:`${p.id}:${cmd}`,subject:`${p.title} · ${cmd}`,question:`Should ${cmd} run on the host's schedule (like care checks), or stay a manual action in the console?`,options:['Schedule it (add to module.json scheduled with a cadence)','Keep it manual and say so in the console']});}}}

// ---------- C8 Settings ----------
{const k=check('C8','Every setting a pack or the kernel reads belongs to a declared connection and is read by both runtimes',['Node source','PHP source','module.json connections','lib/kit-connections.ts']);
 for(const p of packs)for(const s of p.settings){k.count();const f=files(p.id);
  if(!s.connection)k.find('fail',p.id,`Reads ${s.name}, which no connection in lib/kit-connections.ts provides.`,s.node[0]??s.php[0]);
  else if(!p.connections.includes(s.connection))k.find('fail',p.id,`Reads ${s.name} (${s.connection}) but module.json connections does not declare ${s.connection}.`,f.manifest);
  if(!s.node.length)k.find('fail',p.id,`PHP reads ${s.name}; Node does not.`,s.php[0]);
  if(!s.php.length)k.find('fail',p.id,`Node reads ${s.name}; PHP does not.`,s.node[0]);}
 for(const s of kernelSettings){k.count();
  if(!s.connection)k.find('fail','kernel',`Kernel reads ${s.name}, which no connection provides.`,s.node[0]??s.php[0]);
  const c=kitConnections.find(x=>x.id===s.connection);
  if(c&&s.node.length&&!c.settings.node.includes(s.name))k.find('fail','kernel',`Node kernel reads ${s.name}, but ${c.id} does not list it for Node.`,s.node[0]);
  if(c&&s.php.length&&!c.settings.php.includes(s.name))k.find('fail','kernel',`PHP kernel reads ${s.name}, but ${c.id} does not list it for PHP.`,s.php[0]);}
 for(const c of kitConnections)for(const rt of ['node','php'])for(const name of c.settings[rt]){k.count();
  const readers=[...packs.filter(p=>p.connections.includes(c.id)&&p.settings.some(s=>s.name===name&&s[rt].length)).map(p=>p.id),...(kernelSettings.some(s=>s.name===name&&s[rt].length)?['kernel']:[])];
  if(!readers.length)k.find('warn',c.id,`Lists ${name} for ${rt}, but nothing that declares ${c.id} reads it there.`,'lib/kit-connections.ts');}
 const ue=Object.keys(ueContract.environment).sort(),bridge=[...kitConnections.find(c=>c.id==='engine.bridge').settings.node].sort();k.count();
 if(JSON.stringify(ue)!==JSON.stringify(bridge))k.find('fail','engine.bridge',`Settings differ from contracts/ue-bridge-v1.json environment (${ue.join(', ')}).`,'lib/kit-connections.ts');
 for(const id of uniq(kernelSettings.map(s=>s.connection).filter(Boolean))){k.count();const c=kitConnections.find(x=>x.id===id);
  if(!c.optional&&!backboneCoreModules.some(m=>backboneModules.find(b=>b.id===m).connections.includes(id)))k.find('fail','kernel',`Kernel needs ${id}, but no always-selected backbone module declares it.`,'lib/client-backbone.ts');}}

// ---------- C9 Connection obligations ----------
{const k=check('C9','Connections follow behaviour: schedules need the scheduler, care checks the engine link, webhooks a verified inbound connection',['module.json','kernel workflow','lib/kit-connections.ts']);
 const inbound=new Set(kitConnections.filter(c=>c.inbound).map(c=>c.id));
 for(const p of packs){const f=files(p.id);k.count(4);
  if(p.scheduled.length&&!p.connections.includes('automation.scheduler'))k.find('fail',p.id,'Schedules commands but does not declare automation.scheduler.',f.manifest);
  if(!p.scheduled.length&&p.connections.includes('automation.scheduler'))k.find('fail',p.id,'Declares automation.scheduler but schedules nothing.',f.manifest);
  if(p._workflow!==p._phpWorkflow)k.find('fail',p.id,`Uses the workflow kernel on ${p._workflow?'Node':'PHP'} only.`,p._workflow?f.php:f.node[0]);
  if(p.events.length&&!p.connections.includes('engine.bridge'))k.find('fail',p.id,'Its care checks can raise engine events, but it does not declare engine.bridge.',f.manifest);
  if(!p.events.length&&p.connections.includes('engine.bridge'))k.find('fail',p.id,'Declares engine.bridge but raises no engine event.',f.manifest);
  if(p.webhook.post&&!p.connections.some(c=>inbound.has(c)))k.find('fail',p.id,'Receives webhooks but declares no inbound connection that verifies them.',f.manifest);
  if(!p.webhook.post&&p.connections.some(c=>inbound.has(c)))k.find('fail',p.id,`Declares inbound ${p.connections.filter(c=>inbound.has(c)).join(', ')} but has no webhook route.`,f.manifest);}}

// ---------- C10 UE bridge events ----------
{const k=check('C10','Engine events are identical on Node, PHP and in the UE bridge contract',['kernel/node','kernel/php','contracts/ue-bridge-v1.json']);
 for(const e of kernelEvents){k.count();
  if(!e.node)k.find('fail',e.type,'PHP sends this event; Node does not.',e.php??'contracts/ue-bridge-v1.json');
  if(!e.php)k.find('fail',e.type,'Node sends this event; PHP does not.',e.node??'contracts/ue-bridge-v1.json');
  if(!e.contract)k.find('fail',e.type,'Not defined in contracts/ue-bridge-v1.json.',e.node??e.php);}
 for(const p of packs){k.count();const raw=[...files(p.id).node,files(p.id).php].map(source).join('\n');
  if(/ueEmit\(/.test(raw))k.find('warn',p.id,'Calls ueEmit directly; pack events should go through the kernel workflow so both runtimes stay identical.');}}

// ---------- C11 Backbone ----------
{const k=check('C11','Backbone modules have known, acyclic dependencies, unique admin endpoints and the connections their packs declare',['lib/client-backbone.ts','module.json']);
 const ids=new Set(backboneModules.map(m=>m.id)),endpoints=new Map();
 for(const m of backboneModules){k.count();
  for(const d of m.dependencies)if(!ids.has(d))k.find('fail',m.id,`Depends on unknown module ${d}.`,'lib/client-backbone.ts');
  for(const c of m.connections)if(!kitConnections.some(x=>x.id===c))k.find('fail',m.id,`Names unregistered connection ${c}.`,'lib/client-backbone.ts');
  // Kit modules may share one admin screen (reservations use the order screen); a pack needs its own endpoint.
  if(m.admin){const prior=endpoints.get(m.admin.endpoint);if(prior)k.find(meta.has(m.id)||meta.has(prior)?'fail':'info',m.id,`Shares admin endpoint ${m.admin.endpoint} with ${prior}.`,'lib/client-backbone.ts');endpoints.set(m.admin.endpoint,m.id);}
  if(meta.has(m.id)){if(m.admin?.endpoint!=='/api/admin/'+m.id)k.find('fail',m.id,'Pack admin endpoint does not match its route.','lib/client-backbone.ts');
   if(JSON.stringify([...m.connections].sort())!==JSON.stringify([...meta.get(m.id).connections].sort()))k.find('fail',m.id,'Backbone connections differ from module.json connections.','lib/client-backbone.ts');}}
 const state=new Map();const visit=id=>{if(state.get(id)===2)return;if(state.get(id)===1){k.find('fail',id,'Dependency cycle.');return;}state.set(id,1);for(const d of backboneModules.find(m=>m.id===id)?.dependencies??[])visit(d);state.set(id,2);};
 for(const m of backboneModules)visit(m.id);}

// ---------- C12 Builder correspondence ----------
const builds=[];
{const k=check('C12','Every area compiles on both runtimes, and generated kits contain exactly the selected packs, schedules, routes and connections',['compileSolutionScope','compileClientBackbone','buildClientProject']);
 const base={schemaVersion:1,displayName:'Atlas check',origin:'https://example.com',designId:'calm-local',market:{city:'Kaunas',country:'LT',locale:'lt-LT',timeZone:'Europe/Vilnius',currency:'EUR'}};
 const modulesFor=(ids,rt)=>uniq(compileSolutionScope(ids,rt).flatMap(r=>r.modules));
 for(const s of solutions)for(const runtime of ['node','php'])for(const vertical of ['general','restaurant']){k.count();
  try{const plan=compileClientBackbone({...base,clientId:'atlas',runtime,vertical,modules:modulesFor([s.id],runtime)});
   const supported=new Set(plan.adminSections.map(a=>a.moduleId).concat(plan.modules.filter(m=>!plan.blockers.some(b=>b.moduleId===m.id)).map(m=>m.id)));
   for(const m of plan.modules)if(supported.has(m.id))for(const c of m.connections)if(!plan.connections.some(x=>x.id===c))k.find('fail',s.id,`${runtime}/${vertical}: plan omits ${c}, which ${m.id} needs.`);
   for(const c of plan.connections){const reg=kitConnections.find(x=>x.id===c.id);if(JSON.stringify(c.settings)!==JSON.stringify(reg.settings[runtime]))k.find('fail',s.id,`${runtime}: plan lists different settings for ${c.id}.`);}
   for(const m of plan.modules)if(meta.has(m.id)&&!plan.blockers.some(b=>b.moduleId===m.id)&&!plan.adminSections.some(a=>a.moduleId===m.id))k.find('fail',s.id,`${runtime}/${vertical}: pack ${m.id} has no admin section in the plan.`);}
  catch(e){k.find('fail',s.id,`${runtime}/${vertical}: plan does not compile: ${e.message}`);}}
 const registry=JSON.parse(read('public/client-kits/registry.json'));
 const kitFile=t=>{const p=registry.packages.find(x=>x.target===t);return new Uint8Array(readFileSync(resolve(root,'public/client-kits',p.file)));};
 const kits={node:kitFile('node-app'),php:kitFile('getspace-php')};
 const alma=['website','visual-editor','customer-portal','transactional-email','restaurant-menu','table-reservations','loyalty','pickup-delivery'];
 // The Alma Chaab reference set (kit modules only), a restaurant growing into packs, and every pack at once.
 const cases=[['alma-reference','restaurant',alma],['restaurant-growth','restaurant',[...alma,'payments','ecommerce','web-chat','monitoring','sms-marketing']],['all-packs','general',null]];
 for(const [name,vertical,areas] of cases)for(const runtime of ['node','php']){k.count();const id=`${name}-${runtime}`,problems=[];
  const modules=areas?modulesFor(areas,runtime):[...defaultBackboneModules('general'),...packIds];
  let row={id,runtime,vertical,areas:areas??[],modules:0,packs:0,files:0,scheduled:[],connections:[],problems};
  try{const built=buildClientProject(kits[runtime],{profile:{...base,clientId:'atlas-'+name,runtime,vertical,modules},identity:{phone:'',address:''},evidenceHash:'atlas',pageBriefs:[]});
   const out=readClientZip(built.bytes),names=new Set(out.keys()),text=n=>out.has(n)?new TextDecoder().decode(out.get(n)):'';
   const plan=built.plan,enabled=plan.modules.map(m=>m.id),selected=packIds.filter(p=>enabled.includes(p));
   if(JSON.stringify(built.manifest.enabledModules)!==JSON.stringify(enabled))problems.push('Manifest modules differ from the plan.');
   for(const p of selected)for(const n of Object.keys(runtime==='node'?clientModulePackSources[p].files:clientModulePackSources[p].phpFiles))if(!names.has(n))problems.push(`${p}: missing ${n}`);
   for(const p of packIds.filter(p=>!selected.includes(p)))if([...names].some(n=>n.includes(`growth-modules/${p}/`)||n.startsWith(`src/app/api/${p}/`)||n.startsWith(`src/app/api/admin/${p}/`)))problems.push(`${p}: present although not selected`);
   if(selected.length)for(const n of Object.keys(runtime==='node'?clientModuleKernelFiles:clientModulePhpKernelFiles))if(!names.has(n))problems.push(`kernel: missing ${n}`);
   const want=sorted(selected.flatMap(p=>meta.get(p).scheduled.map(j=>`${p}:${j.command}`)));
   const schedulePath=runtime==='node'?'scripts/growth-schedule.mts':'almachaab-app/growth-schedule.php';
   const have=sorted([...text(schedulePath).matchAll(runtime==='node'?/\{module:"([a-z0-9-]+)",command:"([a-z0-9-]+)"/g:/\['module'=>"([a-z0-9-]+)",'command'=>"([a-z0-9-]+)"/g)].map(m=>`${m[1]}:${m[2]}`));
   if(JSON.stringify(want)!==JSON.stringify(have))problems.push(`Schedule has ${have.length} jobs; the selected packs declare ${want.length}.`);
   for(const c of sorted(selected.flatMap(p=>meta.get(p).connections)))if(!plan.connections.some(x=>x.id===c))problems.push(`Plan omits connection ${c}.`);
   // Node compiles the enabled list into its module guard; PHP's guard reads the kit manifest at runtime.
   const guard=runtime==='node'?text('src/lib/growth-modules.ts'):JSON.stringify(JSON.parse(text('almachaab-app/growth-client.manifest.json')||'{}').enabledModules??[]);
   for(const p of selected)if(!guard.includes(`"${p}"`)&&!guard.includes(`'${p}'`))problems.push(`Module guard does not enable ${p}.`);
   if(runtime==='php'){const routes=text('almachaab-app/routes.php'),pub=routes.match(/#\^\/api\/\(([^)]*)\)\$#', 'GrowthModulesApi::public'/),ids=pub?pub[1].split('|'):[];
    for(const p of selected)if(meta.get(p).public!==ids.includes(p))problems.push(`PHP public route for ${p} does not follow module.json public.`);}
   else for(const p of selected)if(meta.get(p).public!==names.has(`src/app/api/${p}/route.ts`))problems.push(`Node public route for ${p} does not follow module.json public.`);
   row={...row,modules:enabled.length,packs:selected.length,files:names.size,scheduled:have,connections:plan.connections.map(c=>c.id)};}
  catch(e){problems.push('Build failed: '+e.message);}
  for(const pr of problems)k.find('fail',id,pr);
  builds.push(row);}}

// ---------- C13 Freshness ----------
{const k=check('C13','Generated pack sources are current and match every module.json',['scripts/generate-client-module-packs.mjs','module.json']);
 for(const id of packIds){k.count();const m=meta.get(id),mf=manifests.get(id);
  for(const key of Object.keys(mf))if(JSON.stringify(m[key]??null)!==JSON.stringify(mf[key]??null))k.find('fail',id,`module.json ${key} differs from the generated metadata; run node scripts/generate-client-module-packs.mjs.`,files(id).manifest);}
 k.count();const r=spawnSync(process.execPath,[resolve(root,'scripts/generate-client-module-packs.mjs'),'--check'],{cwd:root,encoding:'utf8'});
 if(r.status!==0)k.find('fail','generated packs','Pack sources are stale; run node scripts/generate-client-module-packs.mjs.');}

// ---------- Connections ----------
const connections=kitConnections.map(c=>({id:c.id,title:c.title,clientLabel:c.clientLabel,inbound:!!c.inbound,optional:!!c.optional,settings:{node:[...c.settings.node],php:[...c.settings.php]},
 usedBy:{packs:packs.filter(p=>p.connections.includes(c.id)).map(p=>p.id),kit:backboneModules.filter(m=>!meta.has(m.id)&&m.connections.includes(c.id)).map(m=>m.id),kernel:kernelSettings.some(s=>s.connection===c.id)}}));
{const k=check('C14','Every registered connection is used somewhere',['lib/kit-connections.ts']);
 for(const c of connections){k.count();if(!c.usedBy.packs.length&&!c.usedBy.kit.length&&!c.usedBy.kernel)k.find('warn',c.id,'Registered but not used by any module or the kernel.','lib/kit-connections.ts');}}

for(const c of checks){const levels=new Set(c.findings.map(f=>f.level));c.status=levels.has('fail')?'fail':levels.has('decision')?'needs-decision':levels.has('warn')?'warn':'pass';}
const summary={areas:solutions.length,backboneModules:backboneModules.length,packs:packs.length,relations:moduleConnections.length,nativeReads:packs.reduce((n,p)=>n+p.reads.length,0),
 connections:connections.length,settings:uniq([...packs.flatMap(p=>p.settings.map(s=>s.name)),...kernelSettings.map(s=>s.name)]).length,
 checks:{pass:0,warn:0,'needs-decision':0,fail:0},builds:builds.length,decisions:decisions.length};
for(const c of checks)summary.checks[c.status]++;
const atlas={schemaVersion:1,basis:'Static source inspection with file:line references, a PHP handler probe (each Pack.php loaded as the PHP kit loads it) and six generated client kits checked in memory. No site, provider, schedule or deployment is run.',
 summary,kernel:{settings:kernelSettings,events:kernelEvents},connections,packs:packs.map(p=>Object.fromEntries(Object.entries(p).filter(([key])=>!key.startsWith('_')))),checks,builds,decisions};
const generated='// GENERATED by scripts/build-module-atlas.mjs --write. Do not edit. Facts are read from source; see lib/module-atlas.ts.\nexport const moduleAtlas='+JSON.stringify(atlas)+';\n';

for(const c of checks){const mark={pass:'ok  ',warn:'warn','needs-decision':'ask ',fail:'FAIL'}[c.status];console.log(`${mark} ${c.id} ${c.title} (${c.checked} checked)`);
 for(const f of c.findings.filter(f=>f.level!=='info'))console.log(`     ${f.level}: ${f.subject}: ${f.message}${f.at?` [${f.at}]`:''}`);}
console.log(`Atlas: ${summary.areas} areas, ${summary.packs} packs, ${summary.nativeReads} native reads, ${summary.connections} connections, ${summary.settings} settings, ${summary.builds} kit builds, ${summary.decisions} decisions.`);

if(write){if(modulesDir!==defaultModules)throw Error('Refusing to write the atlas from a modified copy of the pack sources.');writeFileSync(resolve(root,target),generated);console.log('Wrote '+target);}
else if(!existsSync(resolve(root,target))||read(target)!==generated){console.error('The Code Atlas is stale. Run npm run atlas and review the changes.');process.exitCode=1;}
if(htmlAt>=0){
 const out=resolve(root,args[htmlAt+1]&&!args[htmlAt+1].startsWith('--')?args[htmlAt+1]:'dist/atlas/growthfinal-atlas.html');
 const {renderAtlasPage}=await import('./atlas/render-atlas-page.mjs');
 mkdirSync(dirname(out),{recursive:true});writeFileSync(out,renderAtlasPage({atlas,root,catalog:{solutions,solutionGroups,solutionProviders,solutionSlices,industryStarters,backboneModules,backboneCoreModules,packMeta:clientModulePackMeta,contracts}}));
 console.log('Wrote '+out);
}
if(checks.some(c=>c.status==='fail'))process.exitCode=1;
