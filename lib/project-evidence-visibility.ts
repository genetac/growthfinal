import type {ProjectEvent} from './project-operations-contract.ts';

const scopedTypes=new Set(['module-qualification','module-check','module-provider-check','module-client-acceptance','module-layer-check']);
/** Retain evidence in storage, but return only records scoped to the current business. */
export function projectEvidenceVisibility(events:ProjectEvent[],businessId:string){
 const scope=businessId||'unconfirmed',latest=new Map<string,ProjectEvent>();
 for(const event of events){
  if(event.type!=='module-qualification'||typeof event.payload.moduleId!=='string')continue;
  const id=event.payload.moduleId,prior=latest.get(id);if(!prior||event.revision>prior.revision)latest.set(id,event);
 }
 const visible=events.filter(event=>{
  if(!scopedTypes.has(event.type))return true;
  if(event.payload.businessId!==scope)return false;
  // An unseen newer qualification invalidates all earlier qualifications for
  // this module. Otherwise a client could recompute a falsely ready state from
  // the filtered history, even though the server correctly rejects acceptance.
  if(event.type==='module-qualification'){
   const current=typeof event.payload.moduleId==='string'?latest.get(event.payload.moduleId):undefined;
   if(!current||current.payload.businessId!==scope)return false;
  }
  return true;
 });
 return {events:visible,hiddenBusinessEvents:events.length-visible.length};
}
