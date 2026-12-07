// Renders the standalone Code Atlas page (scripts/atlas/atlas-template.html) from the catalog, the generated packs and
// the atlas facts. The page needs no server: open the file in a browser. Called by build-module-atlas.mjs --html.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {moduleDeliveryScope} from '../../lib/module-delivery-scopes.ts';
import {moduleContract} from '../../lib/module-contract.ts';
import {clientModulePackSources,clientModuleKernelFiles,clientModulePhpKernelFiles} from '../../lib/client-module-packs.generated.ts';

function snapshot(root){
 try{const commit=execFileSync('git',['rev-parse','--short','HEAD'],{cwd:root,encoding:'utf8'}).trim(),dirty=execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim().length>0;
  return {commit:commit+(dirty?' with local changes':''),date:execFileSync('git',['log','-1','--format=%cs'],{cwd:root,encoding:'utf8'}).trim()};}
 catch{return {commit:'working copy',date:new Date().toISOString().slice(0,10)};}
}

export function renderAtlasPage({atlas,root,catalog}){
 const {solutions,solutionGroups,solutionProviders,solutionSlices,industryStarters,backboneModules,backboneCoreModules,packMeta,contracts}=catalog;
 const packIds=new Set(packMeta.map(p=>p.id)),backbone=new Map(backboneModules.map(m=>[m.id,m]));
 const sol=solutions.map(s=>{const sc=moduleDeliveryScope(s.id),cv=sc.coverage,c=moduleContract(s.id);
  return {id:s.id,t:s.title,g:s.group,out:s.outcome,dl:s.delivery,req:s.requires,rec:s.recommends,prov:s.providers,needs:s.needs,acc:s.acceptance,best:s.bestFor,mods:s.modules,
   pres:cv.presence,node:cv.node,php:cv.php,note:cv.note,remaining:cv.remaining??[],packs:(solutionSlices[s.id]??[]).map(x=>[x.pack,x.partial,x.note]),
   rel:sc.relatedServices.map(r=>[r.id,r.kind,r.when,r.reason]),unit:sc.scopeUnit,beyond:sc.beyondUnit,existing:sc.existing,will:sc.willImplement,inputs:sc.inputs,checks:sc.checks,complete:sc.completeWhen,
   excl:c.exclusions??[],deferred:!!c.deferred,srcPaths:s.sourcePaths};});
 const packs=packMeta.map(p=>{const c=contracts[p.id]??{},b=backbone.get(p.id),src=clientModulePackSources[p.id];
  return {id:p.id,t:p.title,sol:p.solutions,psol:p.partialSolutions,perm:p.permission,story:p.story,admin:p.adminLabel,pubLabel:p.publicLabel,pub:p.public,data:p.dataClasses,opt:p.optional,
   sched:p.scheduled,webhook:p.webhook,phpReady:p.phpReady,ver:p.version,nodeNote:p.node,phpNote:p.php,acceptance:p.acceptance,files:{node:Object.keys(src.files),php:Object.keys(src.phpFiles)},
   cmds:Object.keys(c.commands??{}).sort(),queries:Object.keys(c.queries??{}).sort(),pcmds:Object.keys(c.publicCommands??{}).sort(),pqueries:Object.keys(c.publicQueries??{}).sort(),
   views:(c.ui?.views??[]).map(v=>v.title),intro:c.ui?.intro??'',deps:b.dependencies,
   flow:(c.workflow?.actions??[]).map(a=>[a.action,a.from,a.to,a.requiredEvidenceKinds??[],!!a.independentActor]),init:c.workflow?.initialState??null,
   sup:{node:b.node.status,php:b.php.status},conn:b.connections,adminEp:b.admin??null};});
 const core=backboneModules.filter(m=>!packIds.has(m.id)).map(m=>({id:m.id,t:m.title,deps:m.dependencies,node:m.node,php:m.php,conn:m.connections,admin:m.admin??null,ro:!!m.restaurantOnly,bind:(m.bindings??[]).length}));
 const data={kernel:{node:Object.keys(clientModuleKernelFiles),php:Object.keys(clientModulePhpKernelFiles)},meta:{...snapshot(root),catalog:'generated'},groups:solutionGroups,sol,packs,core,
  order:backboneModules.map(m=>m.id),coreDefault:backboneCoreModules,starters:industryStarters.map(s=>({id:s.id,label:s.label,ids:s.ids})),
  providers:solutionProviders.map(p=>({id:p.id,name:p.name,status:p.status,cost:p.cost})),atlas};
 // Embedded in a <script>: keep "</script>" and the line separators U+2028 and U+2029 from ending or breaking it.
 const json=JSON.stringify(data).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
 const template=readFileSync(resolve(root,'scripts/atlas/atlas-template.html'),'utf8');
 if(!template.includes('/*DATA*/null'))throw Error('The atlas template has no data slot.');
 return template.replace('/*DATA*/null',()=>json);
}
