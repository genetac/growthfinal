import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  updateWorkspaceBranding,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    return NextResponse.json(
      await getWorkspaceSnapshot(await ownerFromRequest(request), request),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Workspace failed." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "manage-team");
    await updateWorkspaceBranding(
      owner,
      actorFromRequest(request),
      await request.json(),
    );
    return NextResponse.json(await getWorkspaceSnapshot(owner, request));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Branding failed." },
      { status: 400 },
    );
  }
}
