import { NextResponse } from "next/server";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { aiRouteErrorResponse } from "@/lib/ai-route-response";
import { getMobileOperatorSnapshot } from "@/lib/mobile-operator";
import { runSeoGeoMasterReview } from "@/lib/seo-geo-master-review-ai";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    const workspaceSnapshot = await getWorkspaceSnapshot(owner, request);
    const input = await request.json() as { businessId?: string };
    const businessId = String(input.businessId || "").trim();
    if (!businessId) throw new Error("businessId is required.");
    const mobile = await getMobileOperatorSnapshot({ workspaceSnapshot, actor, requestedBusinessId: businessId });
    if (!mobile.activeBusiness || !mobile.seoGeoMasterPlan || !mobile.canonicalEvidence) throw new Error("Canonical SEO/GEO Master Plan is not available for this business yet.");
    const review = await runSeoGeoMasterReview({
      workspaceId: workspaceSnapshot.workspace.id,
      business: mobile.activeBusiness,
      masterPlan: mobile.seoGeoMasterPlan,
      canonicalEvidence: mobile.evidence.map((row) => ({ claimId: row.claimId, field: row.field, value: row.value, provider: row.provider, sourceUrl: row.sourceUrl, observedAt: row.observedAt, confidence: row.confidence })),
      actor,
    });
    const refreshed = await getWorkspaceSnapshot(owner, request);
    return NextResponse.json({ review, snapshot: await getMobileOperatorSnapshot({ workspaceSnapshot: refreshed, actor, requestedBusinessId: businessId }) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const aiRoute = aiRouteErrorResponse(error);
    if (aiRoute) return aiRoute;
    return NextResponse.json({ error: error instanceof Error ? error.message : "SEO/GEO Master Review failed." }, { status: 400 });
  }
}
