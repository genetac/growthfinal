import {env} from 'cloudflare:workers';
export async function engineOperationalState(workspaceId:string,businessId:string,currentScanId='') {
 const [jobs,outbox]=await Promise.all([
  env.DB.prepare("SELECT id,status,stage,attempts,error,updated_at,lease_until FROM research_jobs WHERE workspace_id=? AND business_id=? ORDER BY updated_at DESC LIMIT 10").bind(workspaceId,businessId).all<{id:string;status:string;stage:string;attempts:number;error:string;updated_at:string;lease_until:string}>(),
  env.DB.prepare("SELECT id,state,attempts,last_error,updated_at,next_attempt_at FROM engine_outbox WHERE workspace_id=? AND business_id=? AND state!='complete' ORDER BY CASE WHEN id=? THEN 0 ELSE 1 END,updated_at DESC LIMIT 10").bind(workspaceId,businessId,'scan-derived:'+currentScanId).all<{id:string;state:string;attempts:number;last_error:string;updated_at:string;next_attempt_at:string}>(),
 ]);
 return {jobs:jobs.results||[],pendingProjections:outbox.results||[],attention:(jobs.results||[]).filter(row=>['failed','partial'].includes(row.status)||row.status==='running'&&row.lease_until<new Date().toISOString()),boundary:'Saved work survives closing the UI. Expired leases can recover; exhausted attempts require explicit review. Health is scoped to this business.'};
}
