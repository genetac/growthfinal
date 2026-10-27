import {projectSolutionScope} from './module-contract.ts';
import {normalizeSolutionSelection} from './solution-catalog';
import {and,eq} from 'drizzle-orm';
import {getDb} from '@/db';
import {agencyOrderPortals,growthArtifactVersions} from '@/db/schema';
import {saveAgencyOrderPortal,issueAgencyOrderPortal,getPublicAgencyOrderPortal,submitPublicAgencyOrder} from './agency-order-engine';
import {storeGrowthArtifactVersion} from './growth-artifact-storage';
import {exportableResearchEvidence} from './research-source-policy';
import {buildClientPlan,type ClientPlan} from './client-plan';
import type {UnifiedDossier} from './unified-dossier';
import {sha256Hex} from './public-api-contract';
import {stableAgencyOrderJson} from './agency-order-contract';
import {clientServiceEstimate} from './client-service-estimate';

export function assertClientPlanExport(data:UnifiedDossier){
 if(exportableResearchEvidence(data.evidence).withheld.length)throw Error('Some source data cannot be shared under its current policy. Review Sources & verification before exporting a client plan.');
}
export async function issueClientPlan(request:Request,workspaceId:string,data:UnifiedDossier,revision:number){
 assertClientPlanExport(data);
 if(!data.clientIntegrationSelection||data.clientIntegrationSelection.revision!==revision)throw Error('Save the current choices, then create the client link.');
 const model=buildClientPlan(data);
 if(!model.services.length)throw Error('Add an active, publicly orderable service to your agency catalog before creating an order link.');
 if(model.unavailableServices.length)throw Error('Remove unavailable services and save the updated choices.');
 if(model.services.length>75)throw Error('Choose a smaller public service catalog (at most 75 services).');
 const portal=await saveAgencyOrderPortal(request,{name:`${model.business.name} · client plan`,headline:model.headline,introduction:model.summary,catalogItemIds:model.services.map(row=>row.id),defaultCountry:model.business.country,validDays:7});
 // Save the exact client-safe plan BEFORE making its revocable capability live.
 await storeGrowthArtifactVersion({workspaceId,businessId:data.businessId,artifactKey:`client-plan-portal:${portal.id}`,category:'plans',name:'client-plan.json',content:{model,businessId:data.businessId,selectionRevision:revision},expectedVersion:0});
 const issued=await issueAgencyOrderPortal(request,portal.id);
 return {url:new URL('/client-plan/'+issued.token,request.url).href,expiresAt:issued.expiresAt,portalId:portal.id};
}
export async function publicClientPlan(token:string){
 if(!/^[A-Za-z0-9_-]{40,160}$/.test(token))return null;
 const shared=await getPublicAgencyOrderPortal(token);if(!shared)return null;
 const portal=await getDb().query.agencyOrderPortals.findFirst({where:eq(agencyOrderPortals.id,shared.portal.id)});if(!portal)return null;
 const row=await getDb().query.growthArtifactVersions.findFirst({where:and(eq(growthArtifactVersions.workspaceId,portal.workspaceId),eq(growthArtifactVersions.artifactKey,`client-plan-portal:${portal.id}`),eq(growthArtifactVersions.version,1))});
 if(!row)return null;
 const saved=JSON.parse(row.contentJson) as {model:ClientPlan;businessId:string;selectionRevision:number};
 if(saved.businessId!==row.businessId)return null;
 const available=new Set(shared.services.map(service=>service.id)),ids=(saved.model.selection.serviceIds||[]).filter(id=>available.has(id));
 const model={...saved.model,services:shared.services,estimate:clientServiceEstimate(shared.services,ids),selection:{...saved.model.selection,serviceIds:ids}};
 return {model,workspaceId:portal.workspaceId,businessId:row.businessId,portalId:portal.id,expiresAt:portal.validUntil,snapshotId:row.id,catalogHash:await sha256Hex(stableAgencyOrderJson(shared.services))};
}
export async function submitClientPlan(token:string,input:Record<string,unknown>){
 const shared=await publicClientPlan(token);if(!shared)throw Error('This client plan is unavailable or expired.');
 if(input.catalogHash!==shared.catalogHash||input.snapshotId!==shared.snapshotId)throw Error('The plan or prices changed. Reload and review the current estimate before confirming.');
 if(!Array.isArray(input.selectedServiceIds)||input.selectedServiceIds.length>12||input.selectedServiceIds.some(id=>typeof id!=='string'))throw Error('Choose up to twelve available services.');
 const estimate=clientServiceEstimate(shared.model.services,input.selectedServiceIds as string[]);
 if(!estimate.selected.length)throw Error('Choose a service before confirming your request.');
 const scope=normalizeSolutionSelection(input.selectedSolutionIds===undefined?shared.model.selection.solutionIds:input.selectedSolutionIds,input.providerChoices===undefined?shared.model.selection.providerChoices:input.providerChoices);
 const b=shared.model.business;
 const result=await submitPublicAgencyOrder(token,{idempotencyKey:input.idempotencyKey,company:input.company,contactName:input.contactName,contactEmail:input.contactEmail,contactPhone:input.contactPhone,consent:input.consent,businessName:b.name,category:b.category,city:b.city,country:b.country,website:b.website,goal:b.website?'fix-existing-website':'launch-new-website',goalDetail:String(input.note||'').slice(0,1800),selectedServiceIds:estimate.selected.map(row=>row.id),budgetCurrency:estimate.totals[0]?.currency||'EUR',autonomyPreference:'approve-before-changes',desiredStart:'this-month'}, {businessId:shared.businessId,snapshotId:shared.snapshotId,selection:{...shared.model.selection,...scope,serviceIds:estimate.selected.map(row=>row.id)},solutionScope:projectSolutionScope(scope.solutionIds,shared.model.selection.runtime,scope.providerChoices),estimate});
 return {...result,notification:'agency-inbox',responseTarget:shared.model.responseTarget};
}
