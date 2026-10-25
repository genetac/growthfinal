import {researchWebsite} from './business-link-classification';
import type {Business} from './types';
import {researchMarket} from './local-search-scope';
/** Planning scope only; never write search hints into observed identity fields. */
export async function scopedPlanningBusiness(owner:string,business:Business):Promise<Business> {
  const {researchSnapshot}=await import('./research-requests');
  const requests=await researchSnapshot(owner,undefined,business.id);
  const target=researchMarket(business,requests.find(row=>row.identity_state==='confirmed')?.query||{});
  return {...business,website:researchWebsite(business.website),city:target.city,country:target.country};
}
