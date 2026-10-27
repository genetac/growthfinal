/** Project-specific planning projection. No selection installs a module or changes an order. */
import {solutions} from './solution-catalog.ts';
import {moduleDeliveryScope,type RelatedService} from './module-delivery-scopes.ts';
import {moduleContract} from './module-contract.ts';

type Selection={solutionIds:string[];includedFoundationIds:string[]};
export type ArchitectureNode={id:string;title:string;group:string;requested:boolean;foundation:boolean;proposed:boolean;deferred:boolean;presence:string};
export type ArchitectureLink={from:string;to:string;kind:RelatedService['kind'];when:string;reason:string};
export type ArchitectureRecommendation={id:string;title:string;from:string;fromTitle:string;kind:RelatedService['kind'];when:string;reason:string};
const ids=new Set(solutions.map(s=>s.id));
export function normalizeArchitectureExtras(value:unknown,selection:Selection[]):string[]{
 if(!Array.isArray(value)||value.length>solutions.length||value.some(id=>typeof id!=='string'||!ids.has(id))||new Set(value).size!==value.length)throw Error('Choose unique known modules for the project map.');
 const baseline=new Set(selection.flatMap(s=>[...s.solutionIds,...s.includedFoundationIds]));
 return (value as string[]).filter(id=>!baseline.has(id)).sort();
}
export function projectArchitecture(selection:Selection[],extras:unknown=[]){
 const additionalIds=normalizeArchitectureExtras(extras,selection),requested=new Set(selection.flatMap(s=>s.solutionIds)),foundation=new Set(selection.flatMap(s=>s.includedFoundationIds)),included=new Set([...requested,...foundation,...additionalIds]);
 const nodes:ArchitectureNode[]=solutions.filter(s=>included.has(s.id)).map(s=>({id:s.id,title:s.title,group:s.group,requested:requested.has(s.id),foundation:foundation.has(s.id),proposed:additionalIds.includes(s.id),deferred:moduleContract(s.id).deferred,presence:moduleContract(s.id).coverage.presence}));
 const links:ArchitectureLink[]=[],recommendations:ArchitectureRecommendation[]=[];
 for(const node of nodes){const scope=moduleDeliveryScope(node.id);for(const rel of scope.relatedServices){
  const destination=solutions.find(s=>s.id===rel.id);if(!destination||rel.id===node.id)continue;
  if(included.has(rel.id))links.push({from:node.id,to:rel.id,kind:rel.kind,when:rel.when,reason:rel.reason});
  else recommendations.push({id:rel.id,title:destination.title,from:node.id,fromTitle:node.title,kind:rel.kind,when:rel.when,reason:rel.reason});
 }}
 return {additionalIds,nodes,links,recommendations,boundary:'Planning relationships only. Selections do not change the accepted order, configure a provider, install code or prove client acceptance.'};
}
