import {solutions} from './solution-catalog.ts';
import {moduleDeliveryScope} from './module-delivery-scopes.ts';
import {nativeModuleBindings} from './module-native-bindings.generated.ts';
export const connectionDeliveryModes=[
 {id:'guide',title:'Connection guide',description:'A separate, bounded integration blueprint for your existing tools. Your technical team implements it.'},
 {id:'assisted',title:'Guided configuration',description:'Configure a compatible existing connection together and record the agreed tests.'},
 {id:'managed',title:'Implementation & care',description:'Scope adapter work, staged rollout, handover and ongoing checks with Growthfinal.'},
] as const;
export type ConnectionDeliveryMode=typeof connectionDeliveryModes[number]['id'];
export type ModuleConnection={id:string;from:string;to:string;kind:'required'|'recommended'|'conditional'|'included';relation:'required'|'recommended'|'conditional'|'included';prerequisite:boolean;when:string;reason:string;implementation:'native-source'|'foundation'|'review-required';implementationLabel:string;dataFlow:string;sourceBindings:typeof nativeModuleBindings[number][];guidance:string[];acceptance:string[];commercial:string};
const priority={required:4,included:3,recommended:2,conditional:1};
const rows=new Map<string,ModuleConnection>();
for(const s of solutions){
 const related=moduleDeliveryScope(s.id).relatedServices.map(link=>({...link,kind:link.kind==='bundled'?'included':link.kind as ModuleConnection['kind']}));
 const declared=[...related,...s.recommends.map(id=>({id,kind:'recommended' as const,when:'Recommended alongside this capability; optional for selection.',reason:solutions.find(row=>row.id===id)!.outcome})),...s.requires.map(id=>({id,kind:'required' as const,when:'Required by this capability.',reason:'Provides a foundation this capability needs.'}))];
 for(const link of declared){
  const target=solutions.find(row=>row.id===link.id);if(!target||target.id===s.id)continue;
  const id=s.id+'--'+target.id,old=rows.get(id);
  const relation=old&&priority[old.kind]>=priority[link.kind]?old.kind:link.kind;
  const sourceBindings=nativeModuleBindings.filter(b=>s.modules.includes(b.consumer as typeof s.modules[number])&&target.modules.includes(b.provider as typeof s.modules[number]));
  const foundation=s.modules.some(m=>target.modules.includes(m))&&relation==='required';
  const implementation=sourceBindings.length?'native-source':foundation?'foundation':'review-required';
  // Only catalog requirements are prerequisites (selection adds them). A delivery scope can also mark a link required,
  // but only under the condition in its "when" text, so it stays a recommendation to review.
  const prerequisite=s.requires.includes(target.id as typeof s.requires[number]);
  rows.set(id,{id,from:s.id,to:target.id,kind:relation,relation,prerequisite,
   when:[...new Set([old?.when,link.when].filter(Boolean))].join(' '),reason:[...new Set([old?.reason,link.reason].filter(Boolean))].join(' '),implementation,
   implementationLabel:implementation==='native-source'?'Native connection source · verify setup':implementation==='foundation'?'Shared foundation · verify configuration':'Connection design / adapter review needed',
   dataFlow:sourceBindings.length?`${target.title} supplies a declared read model to ${s.title}. This does not imply automatic writes or campaign delivery.`:'Agree the trigger, data direction and authoritative records before connecting these workflows.',sourceBindings,
   guidance:[`Confirm whether an existing ${target.title.toLowerCase()} tool already meets the need; retain compatible systems.`,
    `Agree the information exchanged with ${s.title.toLowerCase()}, its source of truth and the permitted purpose.`,
    'Map fields and stable identifiers; specify duplicate handling, permissions, consent and deletion behavior.',
    'Configure supported bindings or quote the missing adapter. Define retries, uncertain outcomes, cost caps and the failure owner.',
    'Test success, denied access, duplicate delivery, opt-out and outage/recovery in staging; approve activation separately.'],
   acceptance:[s.acceptance,target.acceptance,'Record the exact runtime, adapter/configuration, test result and business approval.'],
   commercial:relation==='included'?'Check the agreed bundle first. Do not charge again for included connection work.':'Connection guidance, configuration or new adapter work is a separately agreed service unless the accepted scope already includes it. Provider subscriptions, usage and care are reviewed separately; no price is implied.',
  });
 }
}
export const moduleConnections=[...rows.values()];
export function internalModuleConnections(id:string){
 const modules=solutions.find(row=>row.id===id)?.modules??[];
 return nativeModuleBindings.filter(binding=>modules.includes(binding.consumer)&&modules.includes(binding.provider));
}
export function recommendedModuleConnections(selected:string[]){
 const chosen=new Set(selected);
 return moduleConnections.filter(row=>chosen.has(row.from)&&!chosen.has(row.to)&&!row.prerequisite).map(row=>({...row,module:solutions.find(s=>s.id===row.to)!}));
}
export function connectionReview(selected:string[],mode:ConnectionDeliveryMode='guide'){
 const chosen=new Set(selected),delivery=connectionDeliveryModes.find(row=>row.id===mode)??connectionDeliveryModes[0];
 return {delivery,links:moduleConnections.filter(row=>chosen.has(row.from)&&chosen.has(row.to)),recommendations:recommendedModuleConnections(selected),boundary:'A connection plan is a proposed scope. No integration, message, campaign or live automation is activated.'};
}
