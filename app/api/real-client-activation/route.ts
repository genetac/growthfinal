import { NextResponse } from "next/server";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import {
  armRealClientProductionActivation,
  compileCurrentRealClientProductionActivation,
  listRealClientProductionActivationSessions,
} from "@/lib/real-client-production-activation-state";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const businessId = String(new URL(request.url).searchParams.get("businessId") || "").trim();
    if (!businessId) throw new Error("businessId is required.");
    if (!snapshot.businesses.some((business) => business.id === businessId)) throw new Error("Business is not available in this workspace.");
    const [current, sessions] = await Promise.all([
      compileCurrentRealClientProductionActivation({ workspaceId: snapshot.workspace.id, businessId }),
      listRealClientProductionActivationSessions({ workspaceId: snapshot.workspace.id, businessId, limit: 10 }),
    ]);
    return NextResponse.json({ current, sessions }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Real-client production activation could not be loaded." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "operate");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const input = await request.json() as { businessId?: string; operation?: "arm" };
    const businessId = String(input.businessId || "").trim();
    if (!businessId) throw new Error("businessId is required.");
    if (!snapshot.businesses.some((business) => business.id === businessId)) throw new Error("Business is not available in this workspace.");
    if (input.operation && input.operation !== "arm") throw new Error("Phase 9 exposes production activation arming only; approval/execution/verification remain outside this API.");
    const session = await armRealClientProductionActivation({ workspaceId: snapshot.workspace.id, businessId, actor: actorFromRequest(request) });
    const current = await compileCurrentRealClientProductionActivation({ workspaceId: snapshot.workspace.id, businessId });
    return NextResponse.json({ session, current });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Real-client production activation could not be armed." }, { status: 400 });
  }
}
