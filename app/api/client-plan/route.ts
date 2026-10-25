import {NextResponse} from 'next/server';
import {ownerFromRequest} from '@/lib/runtime';
import {assertRequestPermission} from '@/lib/access';
import {getWorkspaceSnapshot} from '@/lib/product-data';
import {loadUnifiedDossier} from '@/lib/unified-dossier';
import {buildClientPlan} from '@/lib/client-plan';
import {clientPlanHtml} from '@/lib/client-plan-html';
import {issueClientPlan,assertClientPlanExport} from '@/lib/client-plan-storage';
import {readBoundedText} from '@/lib/request-boundary';
async function scope(request:Request,businessId:string,write=false){
 const owner=await ownerFromRequest(request,write?'approve':'read');await assertRequestPermission(request,write?'approve':'read',businessId);
 const workspace=await getWorkspaceSnapshot(owner,request,businessId),business=workspace.businesses.find(row=>row.id===businessId);if(!business)throw Error('Choose a business in this workspace.');
 return {workspace,data:await loadUnifiedDossier(owner,workspace,business)};
}
const failure=(error:unknown)=>NextResponse.json({error:error instanceof Error?error.message:'Client plan unavailable.'},{status:400,headers:{'Cache-Control':'no-store'}});
export async function GET(request:Request){try{
 const url=new URL(request.url),{data}=await scope(request,url.searchParams.get('businessId')||'');assertClientPlanExport(data);
 const model=buildClientPlan(data),html=url.searchParams.get('format')==='html';
 return new Response(html?clientPlanHtml(model):JSON.stringify(model,null,2),{headers:{'Content-Type':html?'text/html; charset=utf-8':'application/json','Content-Disposition':`attachment; filename="growth-os-client-plan.${html?'html':'json'}"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}catch(error){return failure(error);}}
export async function POST(request:Request){try{
 await ownerFromRequest(request,'approve');const input=JSON.parse(await readBoundedText(request,4096)) as {businessId?:string;revision?:number};
 const {workspace,data}=await scope(request,String(input.businessId||''),true);
 return NextResponse.json(await issueClientPlan(request,workspace.workspace.id,data,Number(input.revision)),{headers:{'Cache-Control':'no-store'}});
}catch(error){return failure(error);}}
