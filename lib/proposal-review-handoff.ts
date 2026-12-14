import type {WebsiteImplementationPlan,WebsitePlanDirection} from './website-implementation-plan.ts';
import type {BackboneRuntime} from './client-backbone.ts';
import {moduleWorkspaceModel} from './module-workspace.ts';
import {connectionDeliveryModes,type ConnectionDeliveryMode} from './module-connections.ts';

/** Both direction controls hand the exact displayed proposal to the module map. */
export function reviewWebsiteProposal(plans:WebsiteImplementationPlan[],direction:WebsitePlanDirection,onReady?:(plan:WebsiteImplementationPlan)=>void){
  const plan=plans.find(row=>row.direction?.id===direction);
  if(plan)onReady?.(plan);
  return plan;
}

/** The chosen review runtime belongs in the exported draft, including PHP. */
export function moduleReviewDraft(requested:unknown,runtime:BackboneRuntime,support:ConnectionDeliveryMode,plan:WebsiteImplementationPlan|null){
  if(runtime!=='node'&&runtime!=='php')throw Error('Choose a supported build runtime.');
  const connectionSupport=connectionDeliveryModes.find(row=>row.id===support);
  if(!connectionSupport)throw Error('Choose a supported connection scope.');
  const model=moduleWorkspaceModel(requested);
  return {
    schemaVersion:3,runtime,selected:model.selected,requested:model.explicit,required:model.required,connectionSupport,
    connections:model.links.filter(link=>model.selected.includes(link.from)&&model.selected.includes(link.to)).map(({id,from,to,relation,reason,implementationLabel,dataFlow,guidance,acceptance,commercial})=>({id,from,to,relation,reason,implementationLabel,dataFlow,guidance,acceptance,commercial})),
    growth:plan?{journeys:plan.growth.journeys,phases:plan.growth.phases,existingReported:plan.growth.existingReported,boundary:plan.growth.boundary}:null,
    scanVersion:plan?.version??null,proposalDirection:plan?.direction?.id??null,implementationMode:plan?.implementationMode??null,
    assessmentSuggested:plan?.recipe.solutions??[],
    boundary:'Review draft. No modules installed or providers connected. Growth journeys describe the original assessment; compare them with the selected scope and chosen runtime. Attach the client proposal for the full business brief and evidence.'
  };
}
