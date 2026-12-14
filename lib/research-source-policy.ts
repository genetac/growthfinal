import {evaluateEvidenceFreshness} from './evidence-field-registry.ts';
export type SourcePolicy={id:string;use:'private-review'|'owner-authorized-measurement';export:'attributed-private-review'|'contract-review-required';attribution:'source-url-and-observed-time';refresh:'explicit-recollection';regionalReview:string;retention:string};
/** Operational defaults, not a claim that accessing a public page grants a
 * database licence. Commercial reuse requires the adapter's actual agreement. */
export function researchSourcePolicy(provider:string,provenance:string):SourcePolicy {
 const licensed=/dataforseo|semrush|serpapi|valueserp|places/i.test(provider)||provenance==='external-dataset';
 return {id:licensed?'licensed-source-v1':/maps|google/i.test(provider)?'public-maps-observation-v1':provenance==='owner-reported'?'owner-input-v1':'public-website-v1',use:provenance==='first-party-measured'?'owner-authorized-measurement':'private-review',export:licensed?'contract-review-required':'attributed-private-review',attribution:'source-url-and-observed-time',refresh:'explicit-recollection',regionalReview:licensed||/maps|google/i.test(provider)?'Check the account agreement and region, including EEA applicability, before commercial reuse.':'Retain only necessary business facts; source access does not establish ownership.',retention:'Use field expiry for active analysis. Archive access and deletion follow the workspace retention policy; no perpetual source rights are inferred.'};
}
export function exportableResearchEvidence<T extends {id?:string;claimId?:string;field:string;observedAt:string;provider:string;provenance?:string;sourceUrl?:string}>(rows:T[],now=Date.now()){
 const withheld:Array<{id:string;reason:string;policyId:string}>=[],evidence:T[]=[];
 for(const row of rows){const policy=researchSourcePolicy(row.provider,row.provenance||''),fresh=evaluateEvidenceFreshness({field:row.field,observedAt:row.observedAt,now});
  const reason=['STALE','INVALID_TIME'].includes(fresh.state)?'expired-or-invalid-observation':policy.export==='contract-review-required'?'source-export-agreement-unverified':'';
  if(reason)withheld.push({id:row.id||row.claimId||'',reason,policyId:policy.id});else evidence.push(row);
 }
 return {evidence,withheld};
}
