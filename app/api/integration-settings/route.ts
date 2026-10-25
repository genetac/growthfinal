import {assertRequestPermission} from '@/lib/access';
import {readBoundedText} from '@/lib/request-boundary';
import { NextResponse } from 'next/server';
import { ownerFromRequest,actorFromRequest } from '@/lib/runtime';
import { getWorkspaceSnapshot } from '@/lib/product-data';
import { integrationSettingSummaries,saveIntegrationSettings,disconnectIntegrationSettings } from '@/lib/integration-settings';
export async function GET(request:Request){try{const owner=await ownerFromRequest(request),workspace=await getWorkspaceSnapshot(owner,request);return NextResponse.json({integrations:await integrationSettingSummaries(workspace.workspace.id)},{headers:{'Cache-Control':'no-store'}});}catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Settings unavailable.'},{status:400});}}
async function mutate(request:Request,disconnect:boolean){try{const owner=await ownerFromRequest(request,'approve'),workspace=await getWorkspaceSnapshot(owner,request),input=JSON.parse(await readBoundedText(request,20000)) as {providerId?:string;values?:Record<string,unknown>};if(input.providerId==='sender'&&(await assertRequestPermission(request,'approve')).businessIds!==null)throw Error('Workspace-wide Sender credentials require unrestricted administrator access.');const integrations=disconnect?await disconnectIntegrationSettings(workspace.workspace.id,String(input.providerId),actorFromRequest(request)):await saveIntegrationSettings(workspace.workspace.id,String(input.providerId),input.values||{},actorFromRequest(request));return NextResponse.json({integrations},{headers:{'Cache-Control':'no-store'}});}catch(error){return NextResponse.json({error:error instanceof Error?error.message:'Connection could not be saved.'},{status:400});}}
export const PUT=(request:Request)=>mutate(request,false);
export const DELETE=(request:Request)=>mutate(request,true);
