import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  runAuthorityFollowUpAction,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function PATCH(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      followUpId?: string;
      action?: "mark-sent-manual" | "skip";
      note?: string;
    };
    if (!input.businessId || !input.followUpId || !input.action) {
      throw new Error("Follow-up record and action are required.");
    }
    await runAuthorityFollowUpAction(owner, actorFromRequest(request), {
      businessId: input.businessId,
      followUpId: input.followUpId,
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
            : "Follow-up action failed.",
      },
      { status: 400 },
    );
  }
}
