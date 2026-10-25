import {ownerFromRequest} from '@/lib/runtime';
import {assertRequestPermission} from '@/lib/access';
import {getWorkspaceSnapshot} from '@/lib/product-data';
import {verifySenderConnection} from '@/lib/sender-connection';
export async function POST(request:Request){try{
 const owner=await ownerFromRequest(request,'approve'),access=await assertRequestPermission(request,'approve');
 if(access.businessIds!==null)throw Error('Workspace-wide Sender verification requires unrestricted administrator access.');
 const workspace=await getWorkspaceSnapshot(owner,request);
 return Response.json({result:await verifySenderConnection(workspace.workspace.id)},{headers:{'Cache-Control':'no-store'}});
}catch(error){return Response.json({error:error instanceof Error?error.message:'Sender verification failed.'},{status:400,headers:{'Cache-Control':'no-store'}});}}
