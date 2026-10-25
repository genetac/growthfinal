import { NextResponse } from "next/server";
import { aiRouteErrorResponse } from "@/lib/ai-route-response";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { ownerFromRequest } from "@/lib/runtime";
import { prepareMobileInternalAIJob } from "@/lib/mobile-operator";
import type { InternalAIJobRecipeId } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const input = await request.json() as { businessId?: string; commitmentId?: string; recipeId?: InternalAIJobRecipeId; verificationMode?: "recipe-default" | "required" | "off" };
    if (!input.businessId || !input.commitmentId || !input.recipeId) throw new Error("businessId, commitmentId and recipeId are required.");
    const receipt = await prepareMobileInternalAIJob({ workspaceSnapshot: snapshot, businessId: input.businessId, commitmentId: input.commitmentId, recipeId: input.recipeId, verificationMode: input.verificationMode });
    return NextResponse.json({ receipt });
  } catch (error) {
    const aiRoute = aiRouteErrorResponse(error);
    if (aiRoute) return aiRoute;
    return NextResponse.json({ error: error instanceof Error ? error.message : "AI draft could not be prepared." }, { status: 400 });
  }
}
