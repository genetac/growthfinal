import { NextResponse } from "next/server";
import { compilePreparedBlueprintAssetPack } from "@/lib/manual-blueprint-control";
import { getMobileOperatorSnapshot } from "@/lib/mobile-operator";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const workspaceSnapshot = await getWorkspaceSnapshot(owner, request);
    const actor = actorFromRequest(request);
    const url = new URL(request.url);
    const businessId = String(url.searchParams.get("businessId") || "").trim();
    const actionId = String(url.searchParams.get("actionId") || "").trim();
    if (!businessId || !actionId) throw new Error("businessId and actionId are required.");
    const mobile = await getMobileOperatorSnapshot({ workspaceSnapshot, actor, requestedBusinessId: businessId });
    const action = mobile.growthBlueprint?.actions.find((row) => row.id === actionId);
    if (!action || !mobile.activeBusiness || !mobile.guidedSetup) throw new Error("Blueprint action is not available for the selected business.");
    if (mobile.growthBlueprint?.actionAuthority.mode === "canonical" && action.actionAuthority !== "canonical-growth-action") {
      throw new Error("This is an analysis proposal, not the current canonical GrowthAction. Recompile strategy before preparing an implementation pack.");
    }
    if (mobile.growthBlueprint?.actionAuthority.mode === "canonical" && !action.manualLifecycleEligible) {
      throw new Error(`Canonical GrowthAction ${action.canonicalGrowthActionId} is in status ${action.canonicalStatus || "unknown"} and is not eligible for a manual implementation pack.`);
    }
    const sourcePack = mobile.guidedSetup.assetPacks.find((row) => row.blueprintActionId === actionId) || null;
    return NextResponse.json({
      assetPack: compilePreparedBlueprintAssetPack({
        business: mobile.activeBusiness,
        action,
        sourcePack,
        aiJobs: mobile.aiJobs,
      }),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Blueprint asset pack could not be prepared." }, { status: 400 });
  }
}
