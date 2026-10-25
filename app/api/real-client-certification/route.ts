import { NextResponse } from "next/server";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import {
  compileCurrentRealClientClosedLoopCertification,
  listRealClientClosedLoopCertificationCheckpoints,
  persistRealClientClosedLoopCertificationCheckpoint,
} from "@/lib/real-client-certification-state";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const businessId = String(new URL(request.url).searchParams.get("businessId") || "").trim();
    if (!businessId) throw new Error("businessId is required.");
    if (!snapshot.businesses.some((business) => business.id === businessId)) throw new Error("Business is not available in this workspace.");
    const [current, checkpoints] = await Promise.all([
      compileCurrentRealClientClosedLoopCertification({ workspaceId: snapshot.workspace.id, businessId }),
      listRealClientClosedLoopCertificationCheckpoints({ workspaceId: snapshot.workspace.id, businessId, limit: 10 }),
    ]);
    return NextResponse.json({ current, checkpoints }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Real-client certification state could not be loaded." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "operate");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const input = await request.json() as { businessId?: string; operation?: "checkpoint" };
    const businessId = String(input.businessId || "").trim();
    if (!businessId) throw new Error("businessId is required.");
    if (!snapshot.businesses.some((business) => business.id === businessId)) throw new Error("Business is not available in this workspace.");
    if (input.operation && input.operation !== "checkpoint") throw new Error("Phase 8 exposes checkpoint certification only; execution is outside this API.");
    const checkpoint = await persistRealClientClosedLoopCertificationCheckpoint({ workspaceId: snapshot.workspace.id, businessId, actor: actorFromRequest(request) });
    return NextResponse.json({ checkpoint });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Real-client certification checkpoint failed." }, { status: 400 });
  }
}
