import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { managedClientOnboardingState } from "@/lib/managed-client-onboarding";
import {
  compileNextBestAction,
  decideCurrentActionApproval,
  saveBusinessEconomicsAndConstraints,
  saveGrowthPolicy,
  syncWorkspaceMeasurements,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import type { OwnerEconomicsInput } from "@/lib/business-economics";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const businessId = new URL(request.url).searchParams.get("businessId");
    return NextResponse.json(await managedClientOnboardingState(request, businessId));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Managed-client onboarding could not be loaded." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as {
      businessId?: string;
      operation?: "sync-search-console" | "sync-ga4" | "sync-business-profile" | "save-economics" | "compile-strategy" | "initialize-policy" | "approve-first-action";
      profile?: Partial<OwnerEconomicsInput>;
    };
    if (!input.businessId || !input.operation) throw new Error("Business and onboarding operation are required.");
    const approvalOperation = input.operation === "initialize-policy" || input.operation === "approve-first-action";
    await assertRequestPermission(request, approvalOperation ? "approve" : "operate", input.businessId);
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    let result: unknown = null;
    if (input.operation === "sync-search-console") result = await syncWorkspaceMeasurements(owner, actor, "search-console", input.businessId);
    else if (input.operation === "sync-ga4") result = await syncWorkspaceMeasurements(owner, actor, "ga4", input.businessId);
    else if (input.operation === "sync-business-profile") result = await syncWorkspaceMeasurements(owner, actor, "business-profile", input.businessId);
    else if (input.operation === "save-economics") result = await saveBusinessEconomicsAndConstraints(owner, actor, input.businessId, input.profile || {});
    else if (input.operation === "compile-strategy") result = await compileNextBestAction(owner, actor, input.businessId);
    else if (input.operation === "initialize-policy") result = await saveGrowthPolicy(owner, actor, input.businessId, {
      autonomyLevel: 3,
      externalEffectsRequireApproval: true,
      requireReversibleForAutomaticExecution: true,
      unknownCostBlocksAutomaticExecution: true,
    });
    else if (input.operation === "approve-first-action") result = await decideCurrentActionApproval(owner, actor, input.businessId, "approved", "Approved from managed-client onboarding after reviewing the current immutable Growth Action contract.");
    return NextResponse.json({ result, onboarding: await managedClientOnboardingState(request, input.businessId) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Managed-client onboarding operation failed." }, { status: 400 });
  }
}
