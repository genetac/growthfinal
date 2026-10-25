import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  prepareGoogleBusinessProfilePost,
  runGoogleBusinessProfilePostAction,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      contentItemId?: string;
      summary?: string;
      languageCode?: string;
      actionType?: string;
      actionUrl?: string;
    };
    if (!input.businessId || !input.contentItemId || !input.summary) {
      throw new Error("Business, local-post brief and exact post text are required.");
    }
    const deliveryJobId = await prepareGoogleBusinessProfilePost(
      owner,
      actorFromRequest(request),
      {
        businessId: input.businessId,
        contentItemId: input.contentItemId,
        summary: input.summary,
        languageCode: input.languageCode,
        actionType: input.actionType,
        actionUrl: input.actionUrl,
      },
    );
    return NextResponse.json({
      deliveryJobId,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Profile-post preparation failed.",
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
      deliveryJobId?: string;
      action?: "approve" | "reject" | "publish";
    };
    if (
      !input.businessId ||
      !input.deliveryJobId ||
      !input.action ||
      !["approve", "reject", "publish"].includes(input.action)
    ) {
      throw new Error("Profile-post delivery request and action are required.");
    }
    await runGoogleBusinessProfilePostAction(
      owner,
      actorFromRequest(request),
      {
        businessId: input.businessId,
        deliveryJobId: input.deliveryJobId,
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
            : "Profile-post action failed.",
      },
      { status: 400 },
    );
  }
}
