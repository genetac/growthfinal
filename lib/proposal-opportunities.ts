/** Load the workspace-scoped marketplace used by the existing proposal compiler. */
export type MarketplaceOpportunity={id:string;businessId:string;businessName:string;title:string;priorityScore:number;evidenceCoveragePercent:number;action:{id:string;actionType:string;status:string}|null};
export async function loadProposalOpportunities(fetcher:typeof fetch,signal?:AbortSignal):Promise<MarketplaceOpportunity[]>{
 const response=await fetcher('/api/agency',{cache:'no-store',signal}),body=await response.json() as {error?:string;marketplace?:unknown};
 if(!response.ok||!Array.isArray(body.marketplace))throw Error(body.error||'Current opportunities could not be loaded.');
 return body.marketplace.filter((value):value is MarketplaceOpportunity=>{if(!value||typeof value!=='object'||Array.isArray(value))return false;const x=value as Record<string,unknown>;return typeof x.id==='string'&&typeof x.businessId==='string'&&typeof x.businessName==='string'&&typeof x.title==='string'&&typeof x.priorityScore==='number'&&typeof x.evidenceCoveragePercent==='number'&&(x.action===null||!!x.action&&typeof x.action==='object'&&!Array.isArray(x.action)&&typeof (x.action as Record<string,unknown>).id==='string');});
}
export function opportunitiesForProposal(rows:MarketplaceOpportunity[],businessId:string){return rows.filter(row=>row.businessId===businessId&&row.action!==null);}
/** A prior dossier selection does not silently choose a business for a new quote. */
export function proposalBusinessFromLocation(search:string){const params=new URLSearchParams(search);return params.get('view')==='crm'?(params.get('businessId')||''):'';}
