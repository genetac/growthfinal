import {NextResponse} from 'next/server';
import {ownerFromRequest,actorFromRequest} from '@/lib/runtime';
import {assertRequestPermission} from '@/lib/access';
import {getWorkspaceSnapshot} from '@/lib/product-data';
import {loadClientPresentationSelection,saveClientPresentationSelection,GrowthArtifactConflictError} from '@/lib/client-presentation-storage';
import {readBoundedText} from '@/lib/request-boundary';
async function scope(request:Request,businessId:string,write=false){
  if(!businessId||businessId.length>200)throw Error('A businessId is required.');
  const owner=await ownerFromRequest(request,write?'operate':'read');await assertRequestPermission(request,write?'operate':'read',businessId);
  const workspace=await getWorkspaceSnapshot(owner,request,businessId);if(!workspace.businesses.some(row=>row.id===businessId))throw Error('Business was not found in this workspace.');
  return workspace.workspace.id;
}
function failure(error:unknown){return NextResponse.json({error:error instanceof Error?error.message:'Selection unavailable.'},{status:error instanceof GrowthArtifactConflictError?409:400,headers:{'Cache-Control':'no-store'}});}
export async function GET(request:Request){try{const businessId=new URL(request.url).searchParams.get('businessId')||'',workspaceId=await scope(request,businessId);return NextResponse.json({proposal:await loadClientPresentationSelection(workspaceId,businessId)},{headers:{'Cache-Control':'no-store'}});}catch(error){return failure(error);}}
export async function PUT(request:Request){try{
  await ownerFromRequest(request,'operate');
  const raw=await readBoundedText(request,12000);
  let input;try{input=JSON.parse(raw) as {businessId?:unknown;selection?:unknown;revision?:unknown};}catch{throw Error('Use a valid selection request.');}
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!['businessId','selection','revision'].includes(key)))throw Error('Use the business, selection and revision fields only.');
  const businessId=typeof input.businessId==='string'?input.businessId:'',workspaceId=await scope(request,businessId,true);
  const proposal=await saveClientPresentationSelection(workspaceId,businessId,input.selection,input.revision as number,actorFromRequest(request));return NextResponse.json({proposal},{headers:{'Cache-Control':'no-store'}});
}catch(error){return failure(error);}}
