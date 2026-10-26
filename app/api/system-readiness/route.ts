import {NextResponse} from 'next/server';
import {env} from 'cloudflare:workers';
import {assertRequestPermission} from '@/lib/access';
import {getWorkspaceSnapshot} from '@/lib/product-data';
import {integrationSettingSummaries} from '@/lib/integration-settings';
import {actorFromRequest,ownerFromRequest,runtimeValue} from '@/lib/runtime';
import {readBoundedText} from '@/lib/request-boundary';
import {buildSystemReadiness} from '@/lib/system-readiness';
import {getDb} from '@/db';
import {activityEvents,providerConnectionChecks} from '@/db/schema';
import {and,desc,eq,isNull} from 'drizzle-orm';
export const dynamic='force-dynamic';
async function review(request:Request,businessId:string,save:boolean){
 const access=await assertRequestPermission(request,'approve');if(access.businessIds!==null)throw Error('System administration requires workspace-wide administrator access.');
 const snapshot=await getWorkspaceSnapshot(await ownerFromRequest(request,'approve'),request),business=businessId?snapshot.businesses.find(b=>b.id===businessId):null;
 if(businessId&&!business)throw Error('Choose a business available in this workspace.');
 const rows=await integrationSettingSummaries(snapshot.workspace.id),collector=Boolean(runtimeValue('GROWTH_OS_COLLECTOR_URL')&&runtimeValue('GROWTH_OS_COLLECTOR_TOKEN'));
 const checks=(await Promise.all(rows.map(provider=>getDb().select().from(providerConnectionChecks).where(and(eq(providerConnectionChecks.workspaceId,snapshot.workspace.id),eq(providerConnectionChecks.providerId,provider.id),business?eq(providerConnectionChecks.businessId,business.id):isNull(providerConnectionChecks.businessId))).orderBy(desc(providerConnectionChecks.checkedAt)).limit(1)))).flat();
 const history=await getDb().select({id:activityEvents.id,createdAt:activityEvents.createdAt,businessId:activityEvents.businessId}).from(activityEvents).where(and(eq(activityEvents.workspaceId,snapshot.workspace.id),eq(activityEvents.action,'system-setup-reviewed'),...(business?[eq(activityEvents.businessId,business.id)]:[]))).orderBy(desc(activityEvents.createdAt)).limit(8);
 const report=buildSystemReadiness({now:new Date().toISOString(),business:business?{id:business.id,name:business.name}:null,encryptionConfigured:Boolean(runtimeValue('GROWTH_OS_CREDENTIAL_ENCRYPTION_KEY')),publicFetchConfigured:collector||Boolean((env as unknown as {PUBLIC_WEB_FETCHER?:unknown}).PUBLIC_WEB_FETCHER),aiConfigured:Boolean(snapshot.aiProviderConnection&&['saved','connected'].includes(snapshot.aiProviderConnection.status)),providers:rows.map(r=>({id:r.id,label:r.label,configured:r.configured,source:r.source,updatedAt:r.updatedAt})),connectionChecks:checks});
 let receipt:null|{id:string;createdAt:string}=null;
 if(save){receipt={id:'setup_review_'+crypto.randomUUID(),createdAt:report.generatedAt};await getDb().insert(activityEvents).values({id:receipt.id,workspaceId:snapshot.workspace.id,businessId:business?.id||null,actor:actorFromRequest(request),action:'system-setup-reviewed',detail:JSON.stringify({schemaVersion:1,evidenceLevel:'configuration-only',summary:report.summary,catalogVersion:report.catalogVersion,externalEffectsExecuted:0}),createdAt:receipt.createdAt});}
 return {report,receipt,businesses:snapshot.businesses.map(b=>({id:b.id,name:b.name})),history};
}
const respond=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request){try{return respond(await review(request,new URL(request.url).searchParams.get('businessId')||'',false));}catch(e){return respond({error:e instanceof Error?e.message:'Readiness unavailable.'},403);}}
export async function POST(request:Request){try{const b=JSON.parse(await readBoundedText(request,3000)) as {operation?:string;businessId?:unknown};if(b.operation!=='review-setup')return respond({error:'Choose review-setup. This endpoint does not execute automations.'},400);if(b.businessId!==undefined&&(typeof b.businessId!=='string'||b.businessId.length>200))return respond({error:'Choose a valid business.'},400);return respond(await review(request,String(b.businessId||''),true));}catch(e){return respond({error:e instanceof Error?e.message:'Setup review failed.'},403);}}
