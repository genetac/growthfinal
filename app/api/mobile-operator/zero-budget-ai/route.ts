import { NextResponse } from "next/server";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { aiRouteErrorResponse } from "@/lib/ai-route-response";
import { getMobileOperatorSnapshot } from "@/lib/mobile-operator";
import { runZeroBudgetAIEnrichment } from "@/lib/zero-budget-growth-ai";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const input = await request.json() as { businessId?: string };
    const businessId = String(input.businessId || "").trim();
    if (!businessId) throw new Error("businessId is required.");
    const mobile = await getMobileOperatorSnapshot({ workspaceSnapshot: snapshot, actor, requestedBusinessId: businessId });
    if (!mobile.activeBusiness || !mobile.zeroBudgetPlan) throw new Error("Zero-Budget Mode is not available for this business yet.");
    const enrichment = await runZeroBudgetAIEnrichment({
      workspaceId: snapshot.workspace.id,
      business: mobile.activeBusiness,
      plan: mobile.zeroBudgetPlan,
      evidence: mobile.evidence.map((row) => ({ claimId: row.claimId, field: row.field, value: row.value, provider: row.provider, sourceUrl: row.sourceUrl, observedAt: row.observedAt, confidence: row.confidence })),
      actor,
      evidenceHash: mobile.canonicalEvidence?.evidenceHash || "",
      compilerRunId: mobile.growthBlueprint?.actionAuthority.compilerRunId || "",
      nextBestActionId: mobile.growthBlueprint?.actionAuthority.nextBestActionId || "",
    });
    const refreshed = await getWorkspaceSnapshot(owner, request);
    return NextResponse.json({
      enrichment,
      snapshot: await getMobileOperatorSnapshot({ workspaceSnapshot: refreshed, actor, requestedBusinessId: businessId }),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const aiRoute = aiRouteErrorResponse(error);
    if (aiRoute) return aiRoute;
    return NextResponse.json({ error: error instanceof Error ? error.message : "Zero-Budget AI enrichment failed." }, { status: 400 });
  }
}
