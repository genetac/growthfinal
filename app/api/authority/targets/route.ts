import { NextResponse } from "next/server";
import {
  createAuthorityTarget,
  getWorkspaceSnapshot,
  reviewAuthorityTarget,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      authorityProspectId?: string;
      publisherName?: string;
      publisherUrl?: string;
      contactChannel?: string;
      contactValue?: string;
      discoverySource?: string;
      evidenceNote?: string;
    };
    if (
      !input.businessId ||
      !input.authorityProspectId ||
      !input.publisherName ||
      !input.publisherUrl ||
      !input.contactChannel ||
      !input.contactValue ||
      !input.discoverySource ||
      !input.evidenceNote
    ) {
      throw new Error("Complete every publisher evidence field.");
    }
    const authorityTargetId = await createAuthorityTarget(
      owner,
      actorFromRequest(request),
      {
        businessId: input.businessId,
        authorityProspectId: input.authorityProspectId,
        publisherName: input.publisherName,
        publisherUrl: input.publisherUrl,
        contactChannel: input.contactChannel,
        contactValue: input.contactValue,
        discoverySource: input.discoverySource,
        evidenceNote: input.evidenceNote,
      },
    );
    return NextResponse.json({
      authorityTargetId,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Authority candidate creation failed.",
      },
      { status: 400 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const input = (await request.json()) as {
      businessId?: string;
      authorityTargetId?: string;
      action?: "qualify" | "reject";
      qualification?: Record<string, boolean>;
      note?: string;
    };
    if (
      !input.businessId ||
      !input.authorityTargetId ||
      !input.action ||
      !["qualify", "reject"].includes(input.action)
    ) {
      throw new Error("Candidate and review action are required.");
    }
    await reviewAuthorityTarget(owner, actorFromRequest(request), {
      businessId: input.businessId,
      authorityTargetId: input.authorityTargetId,
      action: input.action,
      qualification: input.qualification,
      note: input.note,
    });
    return NextResponse.json(await getWorkspaceSnapshot(owner, request));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Authority candidate review failed.",
      },
      { status: 400 },
    );
  }
}
