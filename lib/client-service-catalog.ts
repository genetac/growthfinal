import {and,eq} from 'drizzle-orm';
import {getDb} from '@/db';
import {agencyServiceCatalogItems} from '@/db/schema';
import {normalizeAgencyServiceEligibility} from './agency-order-contract';
import type {ClientService} from './client-service-estimate';
export async function clientServiceCatalog(workspaceId:string):Promise<ClientService[]> {
 const rows=await getDb().select().from(agencyServiceCatalogItems).where(and(eq(agencyServiceCatalogItems.workspaceId,workspaceId),eq(agencyServiceCatalogItems.status,'active')));
 return rows.filter(row=>{try{return normalizeAgencyServiceEligibility(JSON.parse(row.eligibilityJson)).orderable;}catch{return false;}}).map(row=>{let deliverables:string[]=[];try{const list=JSON.parse(row.deliverablesJson);if(Array.isArray(list))deliverables=list.filter(item=>typeof item==='string').slice(0,20);}catch{}return {id:row.id,name:row.name,description:row.description,currency:row.currency,priceType:row.priceType,amount:row.amount,billingCadence:row.billingCadence,deliverables};}).sort((a,b)=>a.name.localeCompare(b.name));
}
