import { NextResponse } from "next/server";
import { aiRouteErrorResponse } from "@/lib/ai-route-response";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { listInternalAIJobDraftReceipts, runInternalAIJobDraft } from "@/lib/internal-ai-job-runner";
import { ownerFromRequest } from "@/lib/runtime";
import {workspaceAccessFromRequest} from '@/lib/access';
import type { InternalAIJobDraftRequest } from "@/lib/types";

function assertBusinessAccess(snapshot: Awaited<ReturnType<typeof getWorkspaceSnapshot>>, businessId: string) {
  if (!snapshot.businesses.some((business) => business.id === businessId)) {
    throw new Error("Business is not available in this workspace.");
  }
}

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const access = await workspaceAccessFromRequest(request);
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const url = new URL(request.url);
    const businessId = url.searchParams.get("businessId") || undefined;
    if (businessId) assertBusinessAccess(snapshot, businessId);
    return NextResponse.json({
      receipts: await listInternalAIJobDraftReceipts({
        workspaceId: snapshot.workspace.id,
        businessId,
        allowedBusinessIds: access.businessIds === null ? undefined : snapshot.businesses.map(row => row.id),
        limit: Number(url.searchParams.get("limit") || 30),
      }),
    });
  } catch (error) {
    const aiRoute = aiRouteErrorResponse(error);
    if (aiRoute) return aiRoute;
    return NextResponse.json({ error: error instanceof Error ? error.message : "Internal AI job receipts could not be loaded." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const snapshot = await getWorkspaceSnapshot(owner, request);
    const input = (await request.json()) as {
      request?: InternalAIJobDraftRequest;
      verificationMode?: "recipe-default" | "required" | "off";
    };
    if (!input.request) throw new Error("A compiled internal AI job request is required.");
    if (input.request.workspaceId !== snapshot.workspace.id) throw new Error("Internal AI job workspace mismatch.");
    assertBusinessAccess(snapshot, input.request.businessId);
    return NextResponse.json(await runInternalAIJobDraft({
      request: input.request,
      verificationMode: input.verificationMode || "recipe-default",
    }));
  } catch (error) {
    // GOLDEN-WALKTHROUGH-2026-10-16 GW-1: the POST handler is the only path on
    // this route that can raise AiRouteRequiredError (runInternalAIJobDraft →
    // runAITaskText), but the shared 409 conversion was previously wired only
    // into the GET catch. Live walkthrough proved POST returned a plain 400
    // without the AI_ROUTE_REQUIRED code/routerPath the UI affordance needs.
    const aiRoute = aiRouteErrorResponse(error);
    if (aiRoute) return aiRoute;
    return NextResponse.json({ error: error instanceof Error ? error.message : "Internal AI job failed." }, { status: 400 });
  }
}
