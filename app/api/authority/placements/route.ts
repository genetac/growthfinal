import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  verifyAuthorityPlacement,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      authorityTargetId?: string;
      outreachDraftId?: string;
      placementId?: string;
      evidenceType?: "backlink" | "citation" | "mention";
      sourceUrl?: string;
      destinationUrl?: string;
    };
    if (!input.businessId) throw new Error("Choose a business dossier.");
    if (
      !input.placementId &&
      (!input.authorityTargetId || !input.evidenceType || !input.sourceUrl)
    ) {
      throw new Error("Publisher, evidence type and live evidence URL are required.");
    }
    const placementId = await verifyAuthorityPlacement(
      owner,
      actorFromRequest(request),
      {
        businessId: input.businessId,
        authorityTargetId: input.authorityTargetId,
        outreachDraftId: input.outreachDraftId,
        placementId: input.placementId,
        evidenceType: input.evidenceType,
        sourceUrl: input.sourceUrl,
        destinationUrl: input.destinationUrl,
      },
    );
    return NextResponse.json({
      placementId,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Live placement verification failed.",
      },
      { status: 400 },
    );
  }
}
