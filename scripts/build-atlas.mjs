// Builds lib/atlas.generated.ts: one graph of capabilities, module packs, kit
// modules, connections, providers, journeys and drafting aids, derived from the
// existing catalog and pack sources. `--write` regenerates; without it the
// script fails when the committed graph is stale (npm run verify:atlas).
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';

const root=resolve(import.meta.dirname,'..');
const target='lib/atlas.generated.ts';
const sources=[
 'lib/solution-catalog.ts','lib/module-delivery-scopes.ts','lib/module-contract.ts','lib/alma-kit-capabilities.ts',
 'lib/client-module-packs-meta.generated.ts','lib/client-backbone.ts','lib/module-native-bindings.generated.ts',
 'lib/module-connections.ts','lib/module-pricing.ts','lib/business-growth-plan.ts','lib/internal-ai-job-registry.ts',
 'lib/client-designs.ts','lib/atlas-labels.ts',
];
const {solutions,solutionGroups,solutionProviders,solutionSlices,industryStarters}=await import('../lib/solution-catalog.ts');
const {moduleDeliveryScope}=await import('../lib/module-delivery-scopes.ts');
const {moduleContract}=await import('../lib/module-contract.ts');
const {almaCatalogCoverage,broaderKitCopy}=await import('../lib/alma-kit-capabilities.ts');
const {clientModulePackMeta}=await import('../lib/client-module-packs-meta.generated.ts');
const {backboneModules,backboneCoreModules}=await import('../lib/client-backbone.ts');
const {nativeModuleBindings}=await import('../lib/module-native-bindings.generated.ts');
const {moduleConnections}=await import('../lib/module-connections.ts');
const {modulePriceProposals}=await import('../lib/module-pricing.ts');
const {businessJourneys}=await import('../lib/business-growth-plan.ts');
const {INTERNAL_AI_JOB_REGISTRY}=await import('../lib/internal-ai-job-registry.ts');
const {clientDesigns}=await import('../lib/client-designs.ts');
const {atlasConnectionLabels,atlasSkillCapabilities,atlasPackGroupLabels}=await import('../lib/atlas-labels.ts');

const problems=[];
const fail=message=>problems.push(message);
const text=value=>String(value??'').trim();
const list=value=>Array.isArray(value)?value.map(text).filter(Boolean):[];
const packIds=new Set(clientModulePackMeta.map(p=>p.id));
const capIds=new Set(solutions.map(s=>s.id));
const moduleNode=id=>packIds.has(id)?'pack:'+id:'mod:'+id;
const nodes=[],edges=[];

// Capabilities (catalog areas)
for(const s of solutions){
 const scope=moduleDeliveryScope(s.id),contract=moduleContract(s.id),coverage=almaCatalogCoverage.find(row=>row.id===s.id);
 if(!coverage)fail(`capability ${s.id}: no kit coverage row`);
 const slices=solutionSlices[s.id]??[];
 const presence=coverage?.presence??'not-in-kit';
 const status=presence==='in-kit'?'kit':slices.some(row=>!row.partial)?'pack':presence==='partial'||slices.length?'partial':presence==='service'?'service':'none';
 nodes.push({id:'cap:'+s.id,key:s.id,kind:'capability',title:s.title,summary:s.outcome,group:s.group,status,presence,delivery:s.delivery,
  price:typeof modulePriceProposals[s.id]==='number'?modulePriceProposals[s.id]:null,bestFor:[...s.bestFor],
  unit:text(scope.scopeUnit),beyondUnit:text(scope.beyondUnit),inputs:list(scope.inputs),checks:list(scope.checks),completeWhen:list(scope.completeWhen),
  exclusions:text(contract.exclusions),remaining:list(coverage?.remaining).map(broaderKitCopy),kitNote:broaderKitCopy(text(coverage?.note)),acceptance:s.acceptance,
  runtime:{node:text(coverage?.node)||'not-applicable',php:text(coverage?.php)||'not-applicable'},
  gate:{deferred:Boolean(contract.deferred),presetRequired:Boolean(contract.presetRequired),providerEvidence:Boolean(contract.requiresProviderEvidence),quoteGate:text(contract.quoteGate)},
  admin:{sourcePaths:[...new Set([...s.sourcePaths,...list(scope.sourcePaths)])].sort()}});
 for(const id of s.providers){if(!solutionProviders.some(p=>p.id===id))fail(`capability ${s.id}: unknown provider ${id}`);edges.push({from:'cap:'+s.id,to:'prov:'+id,kind:'uses-provider'});}
 const built=new Map(s.modules.map(id=>[id,{partial:false,reason:''}]));
 for(const slice of slices)built.set(slice.pack,{partial:Boolean(slice.partial),reason:text(slice.note)});
 for(const [id,row] of built){
  if(!backboneModules.some(m=>m.id===id))fail(`capability ${s.id}: unknown kit module ${id}`);
  edges.push({from:'cap:'+s.id,to:moduleNode(id),kind:'built-from',partial:row.partial,...(row.reason?{reason:row.reason}:{})});
 }
}
// Capability-to-capability relations: reuse the merged connection graph.
for(const link of moduleConnections){
 const source=solutions.find(s=>s.id===link.from);
 const kind=source.requires.includes(link.to)?'requires':link.relation==='required'?'needs-unless-existing':link.relation==='included'?'included':link.relation==='recommended'?'recommends':'conditional';
 edges.push({from:'cap:'+link.from,to:'cap:'+link.to,kind,when:text(link.when),reason:text(link.reason),implementation:link.implementation});
}
// Module packs and core kit modules
for(const m of backboneModules){
 const meta=clientModulePackMeta.find(p=>p.id===m.id);
 const support={node:{status:m.node.status,note:m.node.note},php:{status:m.php.status,note:m.php.note}};
 if(meta){
  if(!atlasPackGroupLabels[meta.story.group])fail(`pack ${meta.id}: no label for group ${meta.story.group}`);
  nodes.push({id:'pack:'+m.id,key:m.id,kind:'pack',title:meta.title,summary:meta.story.plain,version:meta.version,group:meta.story.group,
   story:{headline:meta.story.headline,plain:meta.story.plain,benefit:meta.story.benefit,example:meta.story.example,steps:[...meta.story.steps],question:meta.story.question},
   adminLabel:meta.adminLabel,publicLabel:meta.publicLabel??null,scheduled:Array.isArray(meta.scheduled)?meta.scheduled.length>0:Boolean(meta.scheduled),webhook:Boolean(meta.webhook),
   dataClasses:list(meta.dataClasses),support,
   admin:{notes:[meta.node,meta.php,meta.acceptance].map(text).filter(Boolean),permission:meta.permission,endpoint:m.admin?.endpoint,sha256:meta.sha256}});
  for(const id of [...meta.solutions,...Object.keys(meta.partialSolutions??{})])if(!capIds.has(id))fail(`pack ${meta.id}: unknown capability ${id}`);
 }else{
  nodes.push({id:'mod:'+m.id,key:m.id,kind:'core-module',title:m.title,summary:text(m.node.note||m.php.note),core:backboneCoreModules.includes(m.id),restaurantOnly:Boolean(m.restaurantOnly),
   menu:m.admin?.title??null,support,admin:{endpoint:m.admin?.endpoint,permission:m.admin?.permission}});
 }
 for(const dep of m.dependencies)edges.push({from:moduleNode(m.id),to:moduleNode(dep),kind:'depends-on'});
 for(const key of m.connections)edges.push({from:moduleNode(m.id),to:'conn:'+key,kind:'needs-connection'});
}
for(const b of nativeModuleBindings)edges.push({from:moduleNode(b.consumer),to:moduleNode(b.provider),kind:'binding',reason:`Reads the ${b.view} view`});
// Connections, providers, journeys, drafting aids and designs
for(const key of [...new Set(backboneModules.flatMap(m=>m.connections))].sort()){
 if(!atlasConnectionLabels[key])fail(`connection ${key}: no label in lib/atlas-labels.ts`);
 nodes.push({id:'conn:'+key,key,kind:'connection',title:atlasConnectionLabels[key]??key,summary:'Configured privately on the client host. Exports never contain credentials; it stays unverified until tested there.'});
}
for(const p of solutionProviders)nodes.push({id:'prov:'+p.id,key:p.id,kind:'provider',title:p.name,summary:text(p.status),status:text(p.status),cost:text(p.cost),checkedAt:text(p.checkedAt),docs:text(p.docs),pricing:text(p.pricing)});
for(const j of businessJourneys){
 nodes.push({id:'journey:'+j.id,key:j.id,kind:'journey',title:j.title,summary:j.result,trigger:j.trigger,result:j.result,metric:j.metric,goals:[...j.goals],signals:[...j.signals]});
 j.modules.forEach((id,order)=>{if(!capIds.has(id))fail(`journey ${j.id}: unknown capability ${id}`);edges.push({from:'journey:'+j.id,to:'cap:'+id,kind:'journey-step',order:order+1});});
}
for(const job of INTERNAL_AI_JOB_REGISTRY){
 const caps=atlasSkillCapabilities[job.id];
 if(!caps){fail(`AI job ${job.id}: no capability mapping in lib/atlas-labels.ts`);continue;}
 nodes.push({id:'skill:'+job.id,key:job.id,kind:'skill',title:job.label,summary:text(job.description),category:text(job.category),humanApprovalRequired:job.humanApprovalRequiredBeforeExternalUse!==false});
 for(const id of caps){if(!capIds.has(id))fail(`AI job ${job.id}: unknown capability ${id}`);edges.push({from:'skill:'+job.id,to:'cap:'+id,kind:'skill-for'});}
}
for(const key of Object.keys(atlasSkillCapabilities))if(!INTERNAL_AI_JOB_REGISTRY.some(job=>job.id===key))fail(`lib/atlas-labels.ts maps unknown AI job ${key}`);
for(const d of clientDesigns){
 nodes.push({id:'design:'+d.id,key:d.id,kind:'design',title:d.name,summary:'Starting visual direction for a generated client site.',accent:d.accent,background:d.background});
 edges.push({from:'design:'+d.id,to:'cap:website',kind:'skill-for'});
}

// Integrity
const ids=new Set(nodes.map(n=>n.id));
if(ids.size!==nodes.length)fail('duplicate node ids');
for(const e of edges)for(const end of [e.from,e.to])if(!ids.has(end))fail(`edge ${e.kind} ${e.from} -> ${e.to}: unknown node ${end}`);
const requires=new Map(solutions.map(s=>[s.id,s.requires]));
const visit=(id,path)=>{if(path.includes(id))fail('requires cycle: '+[...path,id].join(' -> '));else for(const next of requires.get(id)??[])visit(next,[...path,id]);};
for(const s of solutions)visit(s.id,[]);
if(problems.length){console.error(problems.join('\n'));process.exit(1);}

const kindOrder=['capability','pack','core-module','connection','provider','journey','skill','design'];
nodes.sort((a,b)=>kindOrder.indexOf(a.kind)-kindOrder.indexOf(b.kind)||a.key.localeCompare(b.key));
const edgeKey=e=>[e.from,e.kind,e.to].join('|');
const unique=new Map();for(const e of edges)if(!unique.has(edgeKey(e)))unique.set(edgeKey(e),e);
const sortedEdges=[...unique.values()].sort((a,b)=>edgeKey(a).localeCompare(edgeKey(b)));
const tally=(rows,field)=>Object.fromEntries(Object.entries(rows.reduce((acc,row)=>(acc[row[field]]=(acc[row[field]]??0)+1,acc),{})).sort());
const digest=createHash('sha256');for(const path of sources)digest.update(path+'\0'+readFileSync(resolve(root,path),'utf8').replace(/\r\n/g,'\n')+'\0');
const graph={schema:'growth-atlas/1',sourceDigest:digest.digest('hex'),
 groups:solutionGroups.map(([id,title])=>({id,title})),
 packGroups:Object.entries(atlasPackGroupLabels).map(([id,title])=>({id,title})),
 presets:industryStarters.map(s=>({id:s.id,label:s.label,capabilities:[...s.ids]})),
 coreModules:[...backboneCoreModules],
 counts:{nodes:tally(nodes,'kind'),edges:tally(sortedEdges,'kind')},
 nodes,edges:sortedEdges};
const output=`// GENERATED by scripts/build-atlas.mjs from ${sources.length} catalog and pack sources. Do not edit.\n// Regenerate with: npm run atlas:build. Source references are not live installation or provider acceptance.\nimport type {AtlasGraph} from './atlas-types.ts';\nexport const atlasGraph:AtlasGraph=${JSON.stringify(graph)};\n`;
if(process.argv.includes('--write')){writeFileSync(resolve(root,target),output);console.log(JSON.stringify({written:target,bytes:output.length,...graph.counts},null,1));}
else{
 const current=existsSync(resolve(root,target))?readFileSync(resolve(root,target),'utf8').replace(/\r\n/g,'\n'):'';
 if(current!==output){console.error('The Atlas graph is stale or missing. Run npm run atlas:build and review the changes.');process.exit(1);}
 console.log(JSON.stringify({status:'PASS',target,sourceDigest:graph.sourceDigest,...graph.counts},null,1));
}
