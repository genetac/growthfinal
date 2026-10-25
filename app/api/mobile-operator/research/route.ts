import { NextResponse } from "next/server";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { getMobileOperatorSnapshot, startMobileResearchSprint } from "@/lib/mobile-operator";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const input = await request.json() as { businessId?: string; operation?: "start" | "restart" };
    if (!input.businessId) throw new Error("businessId is required.");
    await startMobileResearchSprint({
      workspaceId: snapshot.workspace.id,
      businessId: input.businessId,
      actor: actorFromRequest(request),
      restart: input.operation === "restart",
    });
    return NextResponse.json(await getMobileOperatorSnapshot({ workspaceSnapshot: await getWorkspaceSnapshot(owner, request), actor: actorFromRequest(request), requestedBusinessId: input.businessId }));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Research sprint could not be started." }, { status: 400 });
  }
}
