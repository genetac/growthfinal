import { NextResponse } from "next/server";
import {
  disconnectPrimaryAIConnection,
  savePrimaryAIConnection,
  testPrimaryAIConnection,
} from "@/lib/ai-provider-connections";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function PUT(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const input = (await request.json()) as Record<string, unknown>;
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const connection = await savePrimaryAIConnection({
      workspaceId: snapshot.workspace.id,
      actor: actorFromRequest(request),
      providerId: input.providerId,
      mode: input.mode,
      model: input.model,
      baseUrl: input.baseUrl,
      authType: input.authType,
      apiKey: input.apiKey,
    });
    return NextResponse.json({
      connection,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "The main AI connection could not be saved.",
      },
      { status: 400 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const connection = await testPrimaryAIConnection(snapshot.workspace.id);
    return NextResponse.json({
      connection,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "The main AI connection test failed.",
      },
      { status: 400 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const connection = await disconnectPrimaryAIConnection(
      snapshot.workspace.id,
    );
    return NextResponse.json({
      connection,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "The main AI connection could not be disconnected.",
      },
      { status: 400 },
    );
  }
}
