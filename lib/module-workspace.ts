import {solutions} from './solution-catalog.ts';
import {moduleConnections} from './module-connections.ts';

export function moduleDraftStorageKey(businessId='',website=''){
  return 'growth-module-map-v1'+(businessId?':business:'+encodeURIComponent(businessId.slice(0,200)):website?':website:'+encodeURIComponent(website.slice(0,1000)):'');
}

export function normalizeModuleDraft(value:unknown):string[]{
  if(!Array.isArray(value))return [];
  return solutions.filter(row=>value.includes(row.id)).map(row=>row.id);
}
export function moduleWorkspaceModel(requested:unknown){
  const explicit=normalizeModuleDraft(requested),selected=new Set(explicit);
  for(const id of selected)for(const required of solutions.find(row=>row.id===id)!.requires)selected.add(required);
  const links=moduleConnections;
  return {explicit,selected:[...selected],required:[...selected].filter(id=>!explicit.includes(id)),links};
}
