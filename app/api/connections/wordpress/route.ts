import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { ensureWorkspaceIdentity } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { disconnectWordPressConnection, saveWordPressConnection } from "@/lib/wordpress-managed";
import { wordPressManagedState } from "@/lib/wordpress-action-preparation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const businessId = new URL(request.url).searchParams.get("businessId") || "";
    if (!businessId) throw new Error("Choose a managed business.");
    await assertRequestPermission(request, "read", businessId);
    return NextResponse.json(await wordPressManagedState(await ownerFromRequest(request), businessId));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "WordPress connection state could not be loaded." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const input = await request.json() as { businessId?: string; operation?: "connect" | "disconnect"; siteUrl?: string; username?: string; applicationPassword?: string };
    if (!input.businessId) throw new Error("Choose a managed business.");
    await assertRequestPermission(request, "approve", input.businessId);
    const owner = await ownerFromRequest(request);
    const workspace = await ensureWorkspaceIdentity(owner);
    const operation = input.operation || "connect";
    if (operation === "disconnect") {
      await disconnectWordPressConnection(workspace.id, input.businessId);
    } else {
      await saveWordPressConnection({ workspaceId: workspace.id, businessId: input.businessId, siteUrl: input.siteUrl || "", username: input.username || "", applicationPassword: input.applicationPassword || "", actor: actorFromRequest(request) });
    }
    return NextResponse.json(await wordPressManagedState(owner, input.businessId));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "WordPress connection operation failed." }, { status: 400 });
  }
}
