import { NextResponse } from "next/server";
import { aiRouteErrorResponse } from "@/lib/ai-route-response";
import { augmentNextBestActionWithAI, getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { assertRequestPermission } from "@/lib/access";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as { businessId?: string; actionId?: string };
    if (!input.businessId) throw new Error("Business is required.");
    await assertRequestPermission(request, "operate", input.businessId);
    const result = await augmentNextBestActionWithAI(
      owner,
      actorFromRequest(request),
      input.businessId,
      input.actionId,
    );
    return NextResponse.json({ result, snapshot: await getWorkspaceSnapshot(owner, request) });
  } catch (error) {
    const aiRoute = aiRouteErrorResponse(error);
    if (aiRoute) return aiRoute;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "AI strategy augmentation failed." },
      { status: 400 },
    );
  }
}
