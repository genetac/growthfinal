import { primaryAIConnectionSummary, savePrimaryAIConnection, testPrimaryAIConnection, disconnectPrimaryAIConnection } from "@/lib/ai-provider-connections";
import { NextResponse } from "next/server";
import {
  disconnectAIRouterRoute,
  getAIRouterSummary,
  saveAIRouterRoute,
  testAIRouterRoute,
} from "@/lib/ai-task-router";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

async function summary(workspaceId:string) { return {...await getAIRouterSummary(workspaceId), primary:await primaryAIConnectionSummary(workspaceId)}; }

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const snapshot = await getWorkspaceSnapshot(owner, request);
    return NextResponse.json(await summary(snapshot.workspace.id));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "AI router could not be loaded." }, { status: 400 });
  }
}

export async function PUT(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const input = (await request.json()) as Record<string, unknown>;
    if(input.target==='primary') {await savePrimaryAIConnection({workspaceId:snapshot.workspace.id,actor:actorFromRequest(request),providerId:input.providerId,mode:input.mode,model:input.model,baseUrl:input.baseUrl,authType:input.authType,apiKey:input.apiKey});return NextResponse.json(await summary(snapshot.workspace.id));}
    const router = await saveAIRouterRoute({
      workspaceId: snapshot.workspace.id,
      actor: actorFromRequest(request),
      id: input.id,
      providerId: input.providerId,
      mode: input.mode,
      model: input.model,
      baseUrl: input.baseUrl,
      authType: input.authType,
      apiKey: input.apiKey,
      taskClasses: input.taskClasses,
      costTier: input.costTier,
      qualityTier: input.qualityTier,
      enabled: input.enabled,
    });
    return NextResponse.json({...router,primary:await primaryAIConnectionSummary(snapshot.workspace.id)});
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "AI route could not be saved." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const input = (await request.json()) as { id?: string;target?:string };
    if(input.target==='primary') { await testPrimaryAIConnection(snapshot.workspace.id);return NextResponse.json(await summary(snapshot.workspace.id));}
    if (!input.id) throw new Error("AI route ID is required.");
    await testAIRouterRoute(snapshot.workspace.id,input.id);return NextResponse.json(await summary(snapshot.workspace.id));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "AI route test failed." }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const input = (await request.json()) as { id?: string;target?:string };
    if(input.target==='primary') {await disconnectPrimaryAIConnection(snapshot.workspace.id);return NextResponse.json(await summary(snapshot.workspace.id));}
    if (!input.id) throw new Error("AI route ID is required.");
    await disconnectAIRouterRoute(snapshot.workspace.id,input.id);return NextResponse.json(await summary(snapshot.workspace.id));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "AI route could not be disconnected." }, { status: 400 });
  }
}
