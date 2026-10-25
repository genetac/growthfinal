import { NextResponse } from 'next/server';
import { ownerFromRequest, actorFromRequest } from '@/lib/runtime';
import { assertRequestPermission } from '@/lib/access';
import { getWorkspaceSnapshot, prepareManagedSiteRelease, reviewManagedSiteRelease, activateManagedSiteRelease } from '@/lib/product-data';
export const dynamic='force-dynamic';
type ReviewAction = "approve" | "reject" | "activate";
async function command(request:Request,prepare:boolean) {
  try {
    const raw=await request.text(); if(raw.length>6000)throw Error('Release request is too large.');
    const input=JSON.parse(raw) as Record<string,unknown>;
    const businessId=String(input.businessId||''),releaseId=String(input.releaseId||'');
    if(!businessId||businessId.length>200)throw Error('Select a business dossier.');
    const action=prepare?'prepare':String(input.action||'');
    const reviewActions:ReviewAction[]=['approve','reject','activate'];
    if(action==='rollback')throw Error('Direct rollback is disabled. Use the governed rollback action and exact approval.');
    if(action!=='prepare'&&!reviewActions.includes(action as ReviewAction))throw Error('Unknown release action.');
    const owner=prepare?await ownerFromRequest(request, "operate"):await ownerFromRequest(request, "approve");
    await assertRequestPermission(request,prepare?'operate':'approve',businessId);
    const actor=actorFromRequest(request);
    if(prepare)await prepareManagedSiteRelease(owner,actor,{businessId,websiteRevisionId:typeof input.websiteRevisionId==='string'?input.websiteRevisionId:undefined});
    else {
      if(!releaseId||releaseId.length>200)throw Error('Select the exact release.');
      if(action==='activate')await activateManagedSiteRelease(owner,actor,businessId,releaseId);
       else await reviewManagedSiteRelease(owner,actor,businessId,releaseId,action as "approve" | "reject",String(input.note||''));
    }
    return NextResponse.json(await getWorkspaceSnapshot(owner,request),{headers:{'Cache-Control':'no-store'}});
  }catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Release action failed.'},{status:400,headers:{'Cache-Control':'no-store'}});}
}
export const POST=(request:Request)=>command(request,true);
export const PATCH=(request:Request)=>command(request,false);
