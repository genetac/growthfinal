import { NextResponse } from "next/server";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import {
  loadMobileProgramVerificationState,
  reconcileProgramVerificationFromWorkflow,
} from "@/lib/program-verification-state";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const url = new URL(request.url);
    const businessId = String(url.searchParams.get("businessId") || "").trim();
    const commitmentId = String(url.searchParams.get("commitmentId") || "").trim();
    if (!businessId) throw new Error("businessId is required.");
    if (!snapshot.businesses.some((business) => business.id === businessId)) throw new Error("Business is not available in this workspace.");
    const state = await loadMobileProgramVerificationState({ workspaceId: snapshot.workspace.id, businessId, currentCommitmentId: commitmentId || undefined });
    return NextResponse.json({ state }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Program verification state could not be loaded." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "operate");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const input = await request.json() as { businessId?: string; workflowId?: string };
    const businessId = String(input.businessId || "").trim();
    const workflowId = String(input.workflowId || "").trim();
    if (!businessId || !workflowId) throw new Error("businessId and workflowId are required.");
    if (!snapshot.businesses.some((business) => business.id === businessId)) throw new Error("Business is not available in this workspace.");
    const result = await reconcileProgramVerificationFromWorkflow({ workspaceId: snapshot.workspace.id, businessId, workflowId, actor: actorFromRequest(request) });
    return NextResponse.json({ result });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Program verification could not be reconciled." }, { status: 400 });
  }
}
