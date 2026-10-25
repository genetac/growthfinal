import { NextResponse } from "next/server";
import {
  createOutreachDraft,
  getWorkspaceSnapshot,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      authorityTargetId?: string;
      engine?: boolean;
    };
    if (!input.businessId || !input.authorityTargetId) {
      throw new Error("Choose a qualified publisher.");
    }
    const outreachDraftId = await createOutreachDraft(
      owner,
      actorFromRequest(request),
      {
        businessId: input.businessId,
        authorityTargetId: input.authorityTargetId,
      },
      // BLOCKER 2 slice: engine:true generates through the grounded
      // ContentArtifactEngine and persists outreach_drafts.content_artifact_id.
      input.engine ? { engine: true } : undefined,
    );
    return NextResponse.json({
      outreachDraftId,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Outreach draft creation failed.",
      },
      { status: 400 },
    );
  }
}
