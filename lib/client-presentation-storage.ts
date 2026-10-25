import {and,desc,eq} from 'drizzle-orm';
import {getDb} from '@/db';
import {growthArtifactVersions} from '@/db/schema';
import {storeGrowthArtifactVersion,GrowthArtifactConflictError} from './growth-artifact-storage';
import {validatePresentationSelection} from './client-presentation.ts';
import {clientServiceCatalog} from './client-service-catalog';
import {clientServiceEstimate} from './client-service-estimate';
export {GrowthArtifactConflictError};
const selectionKey=(workspaceId:string,businessId:string)=>`client-presentation:${workspaceId}:${businessId}`;
export async function loadClientPresentationSelection(workspaceId:string,businessId:string){
  const rows=await getDb().select().from(growthArtifactVersions).where(and(eq(growthArtifactVersions.workspaceId,workspaceId),eq(growthArtifactVersions.businessId,businessId),eq(growthArtifactVersions.artifactKey,selectionKey(workspaceId,businessId)))).orderBy(desc(growthArtifactVersions.version)).limit(1),row=rows[0];
  return row?{selection:validatePresentationSelection(JSON.parse(row.contentJson)),revision:row.version,updatedAt:row.createdAt}:null;
}
export async function saveClientPresentationSelection(workspaceId:string,businessId:string,selection:unknown,revision:number,actor:string){
  if(!Number.isSafeInteger(revision)||revision<0)throw Error('Provide the loaded selection revision.');
  const value=validatePresentationSelection(selection);
  clientServiceEstimate(await clientServiceCatalog(workspaceId),value.serviceIds||[]);
  const saved=await storeGrowthArtifactVersion({workspaceId,businessId,artifactKey:selectionKey(workspaceId,businessId),category:'plans',name:'client-integration-selection.json',content:value,expectedVersion:revision,createdBy:{type:'user',id:actor}});
  return {selection:value,revision:saved.version,updatedAt:saved.createdAt};
}
