/**
 * View models for the shared Atlas workspace (Map, Connect, Packs, Build and
 * Plan). Every surface that shows modules - the User and Admin module
 * workspace, an Admin project map and the customer scope map - reads these
 * functions, which read only the generated Atlas graph. A selection, scan
 * evidence or an "already in place" mark therefore means the same thing on
 * every screen. Nothing here installs code, verifies a provider or changes a
 * price.
 */
import {atlasGraph,atlasNode,atlasEdges,atlasClosure,atlasRecommend,atlasBuildPreview,atlasClientView,ATLAS_BOUNDARY,type AtlasEdge,type AtlasEdgeKind,type AtlasNode} from './atlas.ts';
import {atlasEdgeLabels,atlasStatusLabels,atlasDeliveryLabels} from './atlas-labels.ts';
import type {AtlasCapability} from './atlas-types.ts';

export type AtlasAudience='user'|'admin';
export type AtlasEvidence={label:string;state:string};
export type AtlasView='map'|'connect'|'packs'|'plan';

/** The priced intake and the agency order both accept at most twelve scope lines. */
export const ATLAS_INTAKE_LIMIT=12;
export const ATLAS_CAPABILITY_KINDS:readonly AtlasEdgeKind[]=['requires','needs-unless-existing','included','recommends','conditional'];

const capabilities=atlasGraph.nodes.filter((node):node is AtlasCapability=>node.kind==='capability');
const capabilityByKey=new Map(capabilities.map(node=>[node.key,node]));
const groupTitle=new Map(atlasGraph.groups.map(group=>[group.id,group.title]));

export function atlasViews(audience:AtlasAudience):{id:AtlasView;title:string;hint:string}[]{
  const views:{id:AtlasView;title:string;hint:string}[]=[
    {id:'map',title:'Map',hint:'Every area and how it connects'},
    {id:'connect',title:'Connect',hint:'One area and its full kit'},
    {id:'packs',title:audience==='admin'?'Packs':'Building blocks',hint:audience==='admin'?'Node and PHP module packs':'What your system is made of'},
  ];
  if(audience==='admin')views.push({id:'plan',title:'Plan',hint:'Engine roadmap and verified receipts'});
  return views;
}

/** Drafts from older sessions may name retired areas: keep the known ones, in catalog order. */
export function atlasKnownKeys(keys:readonly unknown[]){
  const wanted=new Set(Array.isArray(keys)?keys.map(String):[]);
  return capabilities.filter(node=>wanted.has(node.key)).map(node=>node.key);
}

export function atlasSelection(explicitKeys:readonly unknown[]){
  const explicit=atlasKnownKeys(explicitKeys),all=new Set(atlasClosure(explicit));
  const order=capabilities.map(node=>node.key).filter(key=>all.has(key));
  return {explicit,auto:order.filter(key=>!explicit.includes(key)),all:order};
}

export function atlasSelectionState(key:string,selection:ReturnType<typeof atlasSelection>):'explicit'|'auto'|'none'{
  return selection.explicit.includes(key)?'explicit':selection.auto.includes(key)?'auto':'none';
}

/** Wording that differs between the customer view and the internal view. */
export function atlasCapabilityWords(node:AtlasCapability,audience:AtlasAudience){
  const delivery=(audience==='admin'?atlasDeliveryLabels.admin:atlasDeliveryLabels.client) as Record<string,string>;
  return {status:atlasStatusLabels[node.status],delivery:delivery[node.delivery]??node.delivery,group:groupTitle.get(node.group)??node.group};
}

export type AtlasMapFilters={onlyKeys?:readonly string[];group?:string;query?:string};

/** Groups, nodes and the labelled relationships of the active area for the Map view. */
export function atlasMapModel(input:{explicit:readonly unknown[];active?:string;statuses?:Record<string,AtlasEvidence>;journey?:string;audience?:AtlasAudience}&AtlasMapFilters){
  const selection=atlasSelection(input.explicit),statuses=input.statuses??{},q=String(input.query??'').trim().toLowerCase().slice(0,120);
  const only=input.onlyKeys?new Set(input.onlyKeys):null;
  const visible=capabilities.filter(node=>(!only||only.has(node.key))
    &&(!input.group||(input.group==='selected'?selection.all.includes(node.key):node.group===input.group))
    &&(!q||[node.key,node.title,node.summary].some(value=>value.toLowerCase().includes(q))));
  const visibleKeys=new Set(visible.map(node=>node.key));
  const journey=input.journey?atlasJourney(input.journey,selection):null;
  const journeyStep=new Map(journey?.steps.map((step,index)=>[step.key,index+1])??[]);
  const groups=atlasGraph.groups.map(group=>({id:group.id,title:group.title,nodes:visible.filter(node=>node.group===group.id).map(node=>({
    key:node.key,title:node.title,summary:node.summary,status:node.status,statusLabel:atlasStatusLabels[node.status],
    selection:atlasSelectionState(node.key,selection),evidence:statuses[node.key]??null,
    builtFrom:atlasEdges(node.id,'out',['built-from']).length,journeyStep:journeyStep.get(node.key)??0,
  }))})).filter(group=>group.nodes.length);
  const active=input.active&&capabilityByKey.has(input.active)?input.active:'';
  const edges=active?[...atlasEdges('cap:'+active,'out',ATLAS_CAPABILITY_KINDS),...atlasEdges('cap:'+active,'in',ATLAS_CAPABILITY_KINDS)]
    .map(edge=>({from:atlasNode(edge.from).key,to:atlasNode(edge.to).key,kind:edge.kind,label:atlasEdgeLabels[edge.kind],when:edge.when??''}))
    .filter(edge=>visibleKeys.has(edge.from)&&visibleKeys.has(edge.to)):[];
  return {groups,edges,journey,selection,counts:{visible:visible.length,total:capabilities.length,explicit:selection.explicit.length,auto:selection.auto.length}};
}

export type AtlasMapModel=ReturnType<typeof atlasMapModel>;

/**
 * Two-column canvas layout around the business hub (the same layout the
 * earlier module map used, so existing screens keep their look).
 */
export function atlasMapLayout(groups:AtlasMapModel['groups'],width=1100){
  const heights=[20,20],column=Math.round(width*0.316),gap=Math.round(width*0.016);
  const boxes=groups.map((group,index)=>{const side=index%2,y=heights[side],height=52+group.nodes.length*34;heights[side]+=height+24;return {...group,x:side?width-column-gap:gap,y,width:column,height};});
  const height=Math.max(500,...heights),hub={x:width/2,y:Math.min(250,height/2)};
  const anchors=new Map(boxes.flatMap(box=>box.nodes.map((node,i)=>[node.key,{x:box.x+(box.x>width/2?0:box.width),y:box.y+59+i*34}] as const)));
  return {boxes,height,width,hub,anchors};
}

export function atlasJourneys(){
  return atlasGraph.nodes.filter(node=>node.kind==='journey').map(node=>({key:node.key,title:node.title}));
}

export function atlasJourney(key:string,selection=atlasSelection([])){
  const node=atlasNode('journey:'+key);
  const steps=atlasEdges(node.id,'out',['journey-step']).slice().sort((a,b)=>(a.order??0)-(b.order??0)).map(edge=>{
    const cap=atlasNode(edge.to);return {key:cap.key,title:cap.title,inPackage:selection.all.includes(cap.key)};
  });
  return {key:node.key,title:node.title,summary:node.summary,metric:'metric' in node?String(node.metric):'',steps,complete:steps.every(step=>step.inPackage)};
}

type Linked={key:string;title:string;kind:AtlasEdgeKind;label:string;when:string;reason:string;inPackage:boolean;existing:boolean};

/**
 * The Connect view: one focus area with everything it touches - what it adds,
 * what it needs, what it bundles, what it suggests, who uses it, what it is
 * built from, the connections and providers to configure, and the journeys
 * it belongs to.
 */
export function atlasConnectModel(input:{focus:string;explicit:readonly unknown[];existing?:readonly unknown[];audience?:AtlasAudience}){
  const audience=input.audience??'user',focus=capabilityByKey.get(input.focus)??capabilityByKey.get('website')!;
  const selection=atlasSelection(input.explicit),existing=new Set(atlasKnownKeys(input.existing??[]));
  const linked=(edge:AtlasEdge,other:string):Linked=>{const node=atlasNode(other);return {key:node.key,title:node.title,kind:edge.kind,label:atlasEdgeLabels[edge.kind],when:edge.when??'',reason:edge.reason??'',inPackage:selection.all.includes(node.key),existing:existing.has(node.key)};};
  const out=(kinds:AtlasEdgeKind[])=>atlasEdges(focus.id,'out',kinds).map(edge=>linked(edge,edge.to));
  const builtOn=atlasEdges(focus.id,'out',['built-from']).map(edge=>{
    const node=atlasNode(edge.to),story=(atlasClientView(node) as {story?:{plain?:string}}).story;
    return {key:node.key,id:node.id,kind:node.kind,title:node.title,summary:story?.plain||node.summary,partial:Boolean(edge.partial)};
  });
  const connections=new Map<string,{key:string;title:string;summary:string;for:string[]}>();
  for(const block of builtOn)for(const edge of atlasEdges(block.id,'out',['needs-connection'])){
    const node=atlasNode(edge.to),row=connections.get(node.key)??{key:node.key,title:node.title,summary:node.summary,for:[]};
    if(!row.for.includes(block.title))row.for.push(block.title);connections.set(node.key,row);
  }
  const providers=atlasEdges(focus.id,'out',['uses-provider']).map(edge=>{const node=atlasNode(edge.to);return {key:node.key,title:node.title,status:'status' in node?String(node.status):'',cost:'cost' in node?String(node.cost):''};});
  const journeys=atlasEdges(focus.id,'in',['journey-step']).map(edge=>atlasJourney(atlasNode(edge.from).key,selection));
  const aids=atlasEdges(focus.id,'in',['skill-for']).map(edge=>atlasNode(edge.from))
    .filter(node=>audience==='admin'||node.kind==='design')
    .map(node=>({key:node.key,kind:node.kind,title:node.title,summary:node.summary}));
  const words=atlasCapabilityWords(focus,audience);
  return {
    focus:{key:focus.key,title:focus.title,summary:focus.summary,status:focus.status,statusLabel:words.status,delivery:words.delivery,group:words.group,
      price:focus.price,unit:focus.unit,selection:atlasSelectionState(focus.key,selection)},
    needs:out(['requires','needs-unless-existing']),
    partners:out(['included','recommends','conditional']),
    usedBy:atlasEdges(focus.id,'in',ATLAS_CAPABILITY_KINDS).map(edge=>linked(edge,edge.from)),
    builtOn,connections:[...connections.values()],providers,journeys,aids,
  };
}

/** Module packs grouped by plain-language family; internal facts only for Admin. */
export function atlasPacksModel(input:{audience?:AtlasAudience;query?:string;explicit?:readonly unknown[]}={}){
  const audience=input.audience??'user',q=String(input.query??'').trim().toLowerCase().slice(0,120),selection=atlasSelection(input.explicit??[]);
  const packs=atlasGraph.nodes.filter(node=>node.kind==='pack');
  return atlasGraph.packGroups.map(group=>({id:group.id,title:group.title,packs:packs.filter(node=>'group' in node&&node.group===group.id)
    .filter(node=>!q||[node.key,node.title,node.summary].some(value=>value.toLowerCase().includes(q)))
    .map(node=>{
      const view=(audience==='admin'?node:atlasClientView(node)) as AtlasNode&Record<string,unknown>;
      const serves=atlasEdges(node.id,'in',['built-from']).map(edge=>{const cap=atlasNode(edge.from);return {key:cap.key,title:cap.title,partial:Boolean(edge.partial),inPackage:selection.all.includes(cap.key)};});
      const story=(view.story??null) as null|{headline:string;plain:string;benefit:string;example:string;steps:string[]};
      const support=(view.support??null) as null|{node:{status:string;note:string};php:{status:string;note:string}};
      return {key:node.key,title:node.title,summary:node.summary,story,serves,
        inPackage:serves.some(row=>row.inPackage),
        dependsOn:atlasEdges(node.id,'out',['depends-on']).map(edge=>atlasNode(edge.to).title),
        readsFrom:atlasEdges(node.id,'out',['binding']).map(edge=>atlasNode(edge.to).title),
        connections:atlasEdges(node.id,'out',['needs-connection']).map(edge=>atlasNode(edge.to).title),
        runtime:support?{node:support.node.status,php:support.php.status}:null,
        admin:audience==='admin'?{scheduled:Boolean(view.scheduled),webhook:Boolean(view.webhook),dataClasses:(view.dataClasses as string[]|undefined)??[],
          notes:((view.admin as {notes?:string[]}|undefined)?.notes)??[],support}:undefined};
    })})).filter(group=>group.packs.length);
}

/** How a selection fits the priced intake (at most twelve scope lines). */
export function atlasIntakeFit(explicitKeys:readonly unknown[]){
  const explicit=atlasKnownKeys(explicitKeys),count=explicit.length,within=count<=ATLAS_INTAKE_LIMIT;
  return {count,limit:ATLAS_INTAKE_LIMIT,within,
    message:!count?'Choose at least one area to review its scope and starting price.'
      :within?`${count} of ${ATLAS_INTAKE_LIMIT} scope lines for one priced request. Required foundations are added by the catalog.`
      :`${count} chosen areas is more than one priced request accepts (${ATLAS_INTAKE_LIMIT}). The whole map stays saved and exportable; review a starting bundle or split it into separate requests.`};
}

/**
 * The full kit for a selection, shaped for display: the Atlas recommendation,
 * the customer-safe wording, the intake fit and the boundary sentence.
 */
export function atlasKitModel(input:{explicit:readonly unknown[];existing?:readonly unknown[];runtime?:'node'|'php';audience?:AtlasAudience}){
  const explicit=atlasKnownKeys(input.explicit),existing=atlasKnownKeys(input.existing??[]).filter(key=>!explicit.includes(key));
  if(!explicit.length)return null;
  const kit=atlasRecommend({selected:explicit,existing,runtime:input.runtime});
  return {...kit,intake:atlasIntakeFit(explicit),audience:input.audience??'user',existing};
}

/** Admin build preview with the compiled package; the customer sees the kit summary instead. */
export function atlasBuildModel(input:{explicit:readonly unknown[];runtime?:'node'|'php';vertical?:'restaurant'|'general'}){
  const explicit=atlasKnownKeys(input.explicit);
  if(!explicit.length)return null;
  return atlasBuildPreview(explicit,{runtime:input.runtime,vertical:input.vertical});
}

export function atlasPresets(){
  return atlasGraph.presets.map(preset=>({id:preset.id,label:preset.label,capabilities:atlasKnownKeys(preset.capabilities)}));
}

export {ATLAS_BOUNDARY};
