import {assertRequestPermission,permissionsForRole} from '@/lib/access';
import {ensureWorkspaceIdentity} from '@/lib/product-data';
import {assertWorkspaceMutation,readBoundedText,RequestBoundaryError} from '@/lib/request-boundary';
import {BusinessCaseError,getBusinessCase,listBusinessCases,runBusinessCaseCommand,type BusinessCaseContext} from '@/lib/business-case';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store'};

async function context(request:Request,businessId=''):Promise<BusinessCaseContext>{
  const access=await assertRequestPermission(request,'read',businessId);
  const workspace=await ensureWorkspaceIdentity(access.ownerEmail);
  return {workspaceId:workspace.id,actor:access.memberEmail||access.ownerEmail,businessIds:access.businessIds,canOperate:permissionsForRole(access.role).canOperate};
}

function failure(error:unknown){
  if(error instanceof BusinessCaseError)return Response.json({error:error.message,code:error.code},{status:error.status,headers});
  if(error instanceof RequestBoundaryError)return Response.json({error:error.message},{status:error.status,headers});
  const message=error instanceof Error?error.message:'';
  const denied=/permission|scope|read-only|role|sign in|authenticat/i.test(message);
  return Response.json({error:denied?message:'The business case could not be loaded.'},{status:denied?403:500,headers});
}

/** GET ?businessId=… returns one case with derived stages; without it, the workspace's recent cases. */
export async function GET(request:Request){
  try{
    const businessId=new URL(request.url).searchParams.get('businessId')||'';
    const ctx=await context(request,businessId.slice(0,200));
    return Response.json(businessId?await getBusinessCase(ctx,businessId):{cases:await listBusinessCases(ctx)},{headers});
  }catch(error){return failure(error);}
}

/** POST one command: open, save-selection, record-assessment or record-proposal. */
export async function POST(request:Request){
  try{
    assertWorkspaceMutation(request);
    let input:unknown;
    try{input=JSON.parse(await readBoundedText(request,32_768,5000));}catch(error){if(error instanceof RequestBoundaryError)throw error;throw new BusinessCaseError('Send one Business Case command as JSON.');}
    const businessId=input&&typeof input==='object'&&'businessId' in input&&typeof input.businessId==='string'?input.businessId.slice(0,200):'';
    const ctx=await context(request,businessId);
    return Response.json(await runBusinessCaseCommand(ctx,input),{headers});
  }catch(error){return failure(error);}
}
