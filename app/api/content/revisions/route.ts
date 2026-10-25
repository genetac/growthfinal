import { NextResponse } from "next/server";
import {
  createContentRevision,
  getWorkspaceSnapshot,
  reviewContentRevision,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      contentItemId?: string;
    };
    if (!input.businessId || !input.contentItemId) {
      throw new Error("Business and content brief are required.");
    }
    const contentRevisionId = await createContentRevision(
      owner,
      actorFromRequest(request),
      {
        businessId: input.businessId,
        contentItemId: input.contentItemId,
      },
    );
    return NextResponse.json({
      contentRevisionId,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Content production failed.",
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
      contentRevisionId?: string;
      action?: "approve" | "reject";
      note?: string;
    };
    if (
      !input.businessId ||
      !input.contentRevisionId ||
      !input.action ||
      !["approve", "reject"].includes(input.action)
    ) {
      throw new Error("Business, revision and review action are required.");
    }
    await reviewContentRevision(owner, actorFromRequest(request), {
      businessId: input.businessId,
      contentRevisionId: input.contentRevisionId,
      action: input.action,
      note: input.note,
    });
    return NextResponse.json(await getWorkspaceSnapshot(owner, request));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Content review failed.",
      },
      { status: 400 },
    );
  }
}
