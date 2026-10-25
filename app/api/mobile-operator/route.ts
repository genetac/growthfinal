import { NextResponse } from "next/server";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { getMobileOperatorSnapshot, setMobileActiveBusiness, setMobileOperatorTab } from "@/lib/mobile-operator";
import type { MobileOperatorTab } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const businessId = new URL(request.url).searchParams.get("businessId");
    return NextResponse.json(await getMobileOperatorSnapshot({ workspaceSnapshot: snapshot, actor: actorFromRequest(request), requestedBusinessId: businessId }), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Mobile Operator Mode failed." }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const input = await request.json() as { businessId?: string; tab?: MobileOperatorTab };
    const actor = actorFromRequest(request);
    if (input.businessId) await setMobileActiveBusiness({ workspaceId: snapshot.workspace.id, businessId: input.businessId, actor, tab: input.tab });
    else if (input.tab) await setMobileOperatorTab({ workspaceId: snapshot.workspace.id, tab: input.tab, actor });
    else throw new Error("businessId or tab is required.");
    return NextResponse.json(await getMobileOperatorSnapshot({ workspaceSnapshot: await getWorkspaceSnapshot(owner, request), actor, requestedBusinessId: input.businessId || null }));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Mobile operator state could not be updated." }, { status: 400 });
  }
}
