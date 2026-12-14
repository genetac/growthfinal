/**
 * Query layer over the generated Atlas graph. Every map, recommendation and
 * build preview reads the same graph, so the explanations shown to people and
 * to external tools cannot drift from the catalog and pack sources.
 * Results are proposals: nothing here installs code, activates a provider,
 * changes a price or approves scope.
 */
import {atlasGraph} from './atlas.generated.ts';
import {atlasEdgeLabels} from './atlas-labels.ts';
import {compileClientBackbone,type BackboneModuleId,type BackboneRuntime} from './client-backbone.ts';
import {compileSolutionScope} from './solution-catalog.ts';
import type {AtlasCapability,AtlasEdge,AtlasEdgeKind,AtlasNode,AtlasNodeKind} from './atlas-types.ts';

export type {AtlasCapability,AtlasEdge,AtlasEdgeKind,AtlasNode,AtlasNodeKind} from './atlas-types.ts';
export {atlasGraph};

export const ATLAS_BOUNDARY='Atlas relationships describe the proposed design from catalog and pack sources. They are not live connectivity, installation, provider verification or client acceptance.';

const byId=new Map(atlasGraph.nodes.map(node=>[node.id,node]));
const outgoing=new Map<string,AtlasEdge[]>(),incoming=new Map<string,AtlasEdge[]>();
for(const edge of atlasGraph.edges){
  if(!outgoing.has(edge.from))outgoing.set(edge.from,[]);outgoing.get(edge.from)!.push(edge);
  if(!incoming.has(edge.to))incoming.set(edge.to,[]);incoming.get(edge.to)!.push(edge);
}
const capabilities=atlasGraph.nodes.filter((node):node is AtlasCapability=>node.kind==='capability');
const capabilityByKey=new Map(capabilities.map(node=>[node.key,node]));

export class AtlasError extends Error {}

/** Look up any node by its Atlas id (for example `cap:crm` or `pack:cash-flow`). */
export function atlasNode(id:string):AtlasNode{
  const node=byId.get(String(id));
  if(!node)throw new AtlasError('Unknown Atlas node.');
  return node;
}

/** Look up a catalog capability by its catalog key (for example `crm`). */
export function atlasCapability(key:string):AtlasCapability{
  const node=capabilityByKey.get(String(key));
  if(!node)throw new AtlasError('Unknown capability.');
  return node;
}

export function atlasEdges(id:string,direction:'out'|'in'='out',kinds?:readonly AtlasEdgeKind[]){
  atlasNode(id);
  const rows=(direction==='out'?outgoing:incoming).get(id)??[];
  return kinds?rows.filter(edge=>kinds.includes(edge.kind)):rows;
}

/** A node with its labelled relationships in both directions. */
export function atlasNeighbourhood(id:string){
  const node=atlasNode(id);
  const describe=(edge:AtlasEdge,other:string)=>({...edge,label:atlasEdgeLabels[edge.kind],node:summaryOf(atlasNode(other))});
  return {node,out:atlasEdges(id,'out').map(edge=>describe(edge,edge.to)),in:atlasEdges(id,'in').map(edge=>describe(edge,edge.from))};
}

function summaryOf(node:AtlasNode){
  return {id:node.id,key:node.key,kind:node.kind,title:node.title,...('status' in node&&node.kind==='capability'?{status:node.status}:{})};
}

export function atlasSearch(query='',filters:{kinds?:readonly AtlasNodeKind[];group?:string;status?:string;limit?:number}={}){
  const q=String(query).trim().toLowerCase().slice(0,120),limit=Math.max(1,Math.min(200,Math.trunc(filters.limit??50)));
  return atlasGraph.nodes.filter(node=>
    (!filters.kinds?.length||filters.kinds.includes(node.kind))&&
    (!filters.group||('group' in node&&node.group===filters.group))&&
    (!filters.status||(node.kind==='capability'&&node.status===filters.status))&&
    (!q||[node.key,node.title,node.summary].some(value=>value.toLowerCase().includes(q))))
    .slice(0,limit).map(summaryOf);
}

function normalizeSelection(selected:readonly string[]){
  if(!Array.isArray(selected)||selected.length>capabilities.length)throw new AtlasError('Choose catalog capabilities.');
  const keys=[...new Set(selected.map(String))];
  for(const key of keys)atlasCapability(key);
  return keys.sort();
}

/** Required prerequisites only, transitively; the same set compileSolutionScope resolves. */
export function atlasClosure(selected:readonly string[]){
  const all=new Set<string>();
  const add=(key:string)=>{if(all.has(key))return;all.add(key);for(const edge of atlasEdges('cap:'+key,'out',['requires']))add(atlasNode(edge.to).key);};
  normalizeSelection(selected).forEach(add);
  return [...all].sort();
}

export type AtlasBuildOptions={runtime?:BackboneRuntime;vertical?:'restaurant'|'general'};

/** Dry-run build: what the existing backbone compiler would plan for these capabilities. Writes nothing. */
export function atlasBuildPreview(selected:readonly string[],options:AtlasBuildOptions={}){
  const runtime=options.runtime==='php'?'php':'node',all=atlasClosure(selected);
  const vertical=options.vertical??(all.includes('restaurant-menu')||all.includes('table-reservations')?'restaurant':'general');
  const scope=compileSolutionScope(all,runtime);
  const modules=[...new Set(scope.flatMap(row=>row.modules))] as BackboneModuleId[];
  const plan=compileClientBackbone({schemaVersion:1,clientId:'atlas-preview',displayName:'Atlas build preview',runtime,vertical,origin:'',designId:'atlas-preview',market:{city:'',country:'',locale:'',timeZone:'',currency:''},modules});
  return {runtime,vertical,capabilities:scope.map(row=>({key:row.id,title:row.title,readiness:row.readiness,modules:[...row.modules]})),
    modules:plan.modules.map(row=>({key:row.id,title:row.title,requested:row.requested,support:row.support.status})),
    blockers:plan.blockers,connections:plan.connections.map(row=>{const node=byId.get('conn:'+row.id);return {key:row.id,title:node?.title??row.id,state:row.state};}),
    adminSections:plan.adminSections.map(row=>({key:row.moduleId,title:row.title})),status:plan.status,
    missingInputs:plan.missingInputs,boundary:plan.boundary};
}

type Suggestion={key:string;title:string;kind:AtlasEdgeKind;from:string[];when:string;reason:string};

/**
 * The "full kit" for a selection: what is added automatically, what is needed
 * unless an existing system covers it, suggested partners, connections,
 * providers, client inputs, journeys, proposed prices and runtime blockers.
 */
export function atlasRecommend(input:{selected:readonly string[];existing?:readonly string[]}&AtlasBuildOptions){
  const explicit=normalizeSelection(input.selected),existing=new Set(normalizeSelection(input.existing??[]));
  const all=atlasClosure(explicit),inPackage=new Set(all);
  const auto=all.filter(key=>!explicit.includes(key)).map(key=>({key,title:atlasCapability(key).title,because:explicit.filter(root=>atlasClosure([root]).includes(key)).map(root=>atlasCapability(root).title)}));
  const collect=(kinds:AtlasEdgeKind[],skip:(key:string)=>boolean)=>{
    const rows=new Map<string,Suggestion>();
    for(const key of all)for(const edge of atlasEdges('cap:'+key,'out',kinds)){
      const target=atlasNode(edge.to).key;if(skip(target))continue;
      const row=rows.get(target)??{key:target,title:atlasCapability(target).title,kind:edge.kind,from:[],when:edge.when??'',reason:edge.reason??''};
      row.from.push(atlasCapability(key).title);rows.set(target,row);
    }
    return [...rows.values()].sort((a,b)=>b.from.length-a.from.length||a.key.localeCompare(b.key));
  };
  const needed=collect(['needs-unless-existing'],key=>inPackage.has(key));
  const preview=atlasBuildPreview(explicit,input);
  const providers=new Map<string,{key:string;title:string;status:string;cost:string;for:string[]}>();
  for(const key of all)for(const edge of atlasEdges('cap:'+key,'out',['uses-provider'])){
    const node=atlasNode(edge.to);if(node.kind!=='provider')continue;
    const row=providers.get(node.key)??{key:node.key,title:node.title,status:node.status,cost:node.cost,for:[]};row.for.push(atlasCapability(key).title);providers.set(node.key,row);
  }
  const journeys=atlasGraph.nodes.filter(node=>node.kind==='journey').map(node=>{
    const steps=atlasEdges(node.id,'out',['journey-step']).slice().sort((a,b)=>(a.order??0)-(b.order??0)).map(edge=>{const cap=atlasNode(edge.to);return {key:cap.key,title:cap.title,inPackage:inPackage.has(cap.key)};});
    return {key:node.key,title:node.title,metric:'metric' in node?node.metric:'',steps,complete:steps.every(step=>step.inPackage)};
  }).filter(row=>row.steps.some(step=>step.inPackage));
  const priced=(keys:string[])=>keys.reduce((sum,key)=>sum+(atlasCapability(key).price??0),0);
  const autoKeys=auto.map(row=>row.key);
  return {
    explicit:explicit.map(key=>({key,title:atlasCapability(key).title})),auto,
    neededUnlessExisting:needed.filter(row=>!existing.has(row.key)),coveredByExisting:needed.filter(row=>existing.has(row.key)),
    included:collect(['included'],()=>false),
    suggested:collect(['recommends','conditional'],key=>inPackage.has(key)||existing.has(key)),
    connections:preview.connections,providers:[...providers.values()],
    inputs:all.map(key=>({key,title:atlasCapability(key).title,inputs:atlasCapability(key).inputs})).filter(row=>row.inputs.length),
    journeys,
    price:{currency:'EUR',explicit:priced(explicit),automatic:priced(autoKeys),total:priced(all),unpriced:all.filter(key=>atlasCapability(key).price===null),
      basis:'Proposed starting prices per capability. Bundles, included foundations and reviewed offers can reduce them; nothing here is a quote or an activated price.'},
    build:{runtime:preview.runtime,vertical:preview.vertical,status:preview.status,modules:preview.modules.length,blockers:preview.blockers},
    boundary:ATLAS_BOUNDARY,
  };
}

/** Customer-safe copy of a node: internal source paths, notes and endpoints are removed. */
export function atlasClientView<T extends AtlasNode>(node:T):Omit<T,'admin'>{
  if(!('admin' in node))return node;
  const {admin:_admin,...rest}=node as T&{admin:unknown};
  void _admin;
  return rest;
}
