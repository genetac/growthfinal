import {assertWorkspaceMutation,readBoundedText,RequestBoundaryError} from './request-boundary.ts';
import {observeWebsiteUrl,websitePlanUrl} from './website-plan-observation.ts';
import {PublicWebError} from './public-web-error.ts';
export const publicReviewRateSql=`INSERT INTO activity_events (id,workspace_id,business_id,actor,action,detail,created_at)
SELECT ?,?,NULL,'public-client','website.public-assessment',?,?
WHERE (SELECT COUNT(*) FROM activity_events WHERE workspace_id=? AND action='website.public-assessment' AND created_at>?)<30
AND (SELECT COUNT(*) FROM activity_events WHERE workspace_id=? AND action='website.public-assessment' AND detail=? AND created_at>?)<6`;
export function publicReviewRateBindings(workspaceId:string,portalId:string,now=new Date()){
 const cutoff=new Date(now.getTime()-3600000).toISOString();
 return [crypto.randomUUID(),workspaceId,portalId,now.toISOString(),workspaceId,cutoff,workspaceId,portalId,cutoff];
}
type Dependencies={catalog:(token:string)=>Promise<{live:boolean;workspaceId?:string;portalId?:string}>;reserve:(workspace:string,portal:string)=>Promise<boolean>;fetch:(url:string,signal:AbortSignal)=>Promise<Response>};
export async function publicWebsiteReview(request:Request,deps:Dependencies):Promise<Response>{
 const headers={'Cache-Control':'private, no-store'};
 try{
  assertWorkspaceMutation(request);
  const input=JSON.parse(await readBoundedText(request,2400,3000));
  if(!input||Array.isArray(input)||typeof input!=='object'||Object.keys(input).some(k=>!['url','token'].includes(k))||typeof input.url!=='string'||typeof input.token!=='string'||! /^[A-Za-z0-9_-]{40,160}$/.test(input.token))return Response.json({error:'Open an active client invitation to scan a website.'},{status:400,headers});
  const url=websitePlanUrl(input.url);
  let scope:Awaited<ReturnType<Dependencies['catalog']>>;
  try{scope=await deps.catalog(input.token);}catch{return Response.json({error:'This client invitation is unavailable or expired. Request a fresh link.'},{status:403,headers});}
  if(!scope.live||!scope.workspaceId||!scope.portalId)return Response.json({error:'Live website review is not active for this client invitation.'},{status:403,headers});
  let reserved:boolean;
  try{reserved=await deps.reserve(scope.workspaceId,scope.portalId);}catch{return Response.json({error:'Website review is temporarily unavailable. Try again later or review a source ZIP.',code:'REVIEW_UNAVAILABLE'},{status:503,headers});}
  if(!reserved)return Response.json({error:'This invitation has reached its website review allowance. Try again in one hour or review a source ZIP.',code:'REVIEW_LIMIT'},{status:429,headers:{...headers,'Retry-After':'3600'}});
  try{return Response.json(await observeWebsiteUrl(url.href,deps.fetch,request.signal,{maxPages:4}),{headers});}
  catch(error){return Response.json({code:error instanceof PublicWebError?error.code:'WEBSITE_REVIEW_FAILED',error:error instanceof PublicWebError?error.message:'This website could not be collected. Use its final public address, a source ZIP, or an explicitly preliminary plan.'},{status:502,headers});}
 }catch(error){const boundary=error instanceof RequestBoundaryError;return Response.json({error:boundary?error.message:'Provide a public website address without login details, queries or fragments.'},{status:boundary?error.status:400,headers});}
}
