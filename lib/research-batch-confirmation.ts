import type {ResearchRequest} from './research-workspace-model.ts';

/** One explicit selection, individual durable confirmations. Stop at the first
 * uncertain result; the server's existing idempotent identity gate owns retries. */
export async function confirmResearchSelection(request:ResearchRequest,ids:string[],confirm:(body:Record<string,unknown>)=>Promise<ResearchRequest>,accepted:(request:ResearchRequest,businessId:string)=>void=()=>{}){
  if(request.query.mode!=='market'||request.identity_state==='confirmed')throw Error('Select businesses from an area search.');
  if(!ids.length||ids.length>10||new Set(ids).size!==ids.length)throw Error('Choose between one and ten distinct businesses.');
  if(ids.some(id=>!request.candidates.some(row=>row.id===id&&row.decision==='pending')))throw Error('The selection changed. Reload the area results before confirming.');
  let current=request;
  const confirmed:string[]=[];
  for(const businessId of ids){
    const next=await confirm({operation:'confirm-candidate',requestId:request.id,revision:request.revision,businessId});
    if(next.id!==request.id||next.revision!==request.revision||!next.candidates.some(row=>row.id===businessId&&row.decision==='confirmed'))throw Error('A confirmation was not acknowledged for this saved search. Reload before retrying; already confirmed businesses remain saved.');
    confirmed.push(businessId);current=next;accepted(next,businessId);
  }
  return {request:current,confirmed};
}
