import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  prepareGoogleBusinessProfileReviewReply,
  runGoogleBusinessProfileReviewReplyAction,
  syncWorkspaceGoogleBusinessProfileReviews,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    const input = (await request.json()) as {
      operation?: "sync" | "prepare";
      businessId?: string;
      profileReviewId?: string;
      comment?: string;
    };
    if (
      !input.businessId ||
      !input.operation ||
      !["sync", "prepare"].includes(input.operation)
    ) {
      throw new Error("Business and review operation are required.");
    }
    if (input.operation === "sync") {
      const result = await syncWorkspaceGoogleBusinessProfileReviews(
        owner,
        actor,
        input.businessId,
      );
      return NextResponse.json({
        ...result,
        snapshot: await getWorkspaceSnapshot(owner, request),
      });
    }
    if (!input.profileReviewId || !input.comment) {
      throw new Error("Review and exact reply text are required.");
    }
    const profileReviewId = await prepareGoogleBusinessProfileReviewReply(
      owner,
      actor,
      {
        businessId: input.businessId,
        profileReviewId: input.profileReviewId,
        comment: input.comment,
      },
    );
    return NextResponse.json({
      profileReviewId,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Business Profile review operation failed.",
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
      profileReviewId?: string;
      action?: "approve" | "reject" | "publish";
    };
    if (
      !input.businessId ||
      !input.profileReviewId ||
      !input.action ||
      !["approve", "reject", "publish"].includes(input.action)
    ) {
      throw new Error("Review reply and action are required.");
    }
    await runGoogleBusinessProfileReviewReplyAction(
      owner,
      actorFromRequest(request),
      {
        businessId: input.businessId,
        profileReviewId: input.profileReviewId,
        action: input.action,
      },
    );
    return NextResponse.json(await getWorkspaceSnapshot(owner, request));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Business Profile review-reply action failed.",
      },
      { status: 400 },
    );
  }
}
