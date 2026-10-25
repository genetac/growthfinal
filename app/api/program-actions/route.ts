import { NextResponse } from "next/server";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { loadProgramGrowthActionState, persistCurrentProgramGrowthActionCompilation } from "@/lib/program-growth-action-state";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const businessId = new URL(request.url).searchParams.get("businessId") || "";
    if (!businessId) throw new Error("businessId is required.");
    if (!snapshot.businesses.some((business) => business.id === businessId)) throw new Error("Business is not available in this workspace.");
    const state = await loadProgramGrowthActionState({ workspaceId: snapshot.workspace.id, businessId });
    const { bundle: _bundle, ...safeState } = state;
    return NextResponse.json(safeState, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Program GrowthAction state could not be loaded." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const input = await request.json() as { businessId?: string };
    const businessId = String(input.businessId || "").trim();
    if (!businessId) throw new Error("businessId is required.");
    if (!snapshot.businesses.some((business) => business.id === businessId)) throw new Error("Business is not available in this workspace.");
    const receipt = await persistCurrentProgramGrowthActionCompilation({ workspaceId: snapshot.workspace.id, businessId, actor: actorFromRequest(request) });
    const state = await loadProgramGrowthActionState({ workspaceId: snapshot.workspace.id, businessId });
    const { bundle: _bundle, ...safeState } = state;
    return NextResponse.json({ receipt, state: safeState });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Program-scoped GrowthAction could not be compiled." }, { status: 400 });
  }
}
