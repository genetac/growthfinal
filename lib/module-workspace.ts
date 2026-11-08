import {solutions} from './solution-catalog.ts';
import {moduleDeliveryScope} from './module-delivery-scopes.ts';

export function normalizeModuleDraft(value:unknown):string[]{
  if(!Array.isArray(value))return [];
  return solutions.filter(row=>value.includes(row.id)).map(row=>row.id);
}
export function moduleWorkspaceModel(requested:unknown){
  const explicit=normalizeModuleDraft(requested),selected=new Set(explicit);
  for(const id of selected)for(const required of solutions.find(row=>row.id===id)!.requires)selected.add(required);
  const links=solutions.flatMap(row=>{
    const scope=moduleDeliveryScope(row.id);
    const related=scope.relatedServices.filter(link=>solutions.some(other=>other.id===link.id)&&link.id!==row.id);
    const required=row.requires.filter(id=>!related.some(link=>link.id===id&&link.kind==='required')).map(id=>({id,kind:'required' as const,when:'Required by the selected capability.',reason:'This capability needs the prerequisite to complete its workflow.'}));
    return [...related,...required].map(link=>({from:row.id,to:link.id,kind:link.kind,when:link.when,reason:link.reason}));
  });
  return {explicit,selected:[...selected],required:[...selected].filter(id=>!explicit.includes(id)),links};
}
