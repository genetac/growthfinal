import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  runCampaignTaskAction,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { assertRequestPermission } from "@/lib/access";
import type { CampaignTaskAction } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      taskId?: string;
      action?: CampaignTaskAction;
      note?: string;
    };
    if (!input.businessId || !input.taskId || !input.action) {
      throw new Error("Business, command and action are required.");
    }
    if (["approve", "reject"].includes(input.action)) {
      await assertRequestPermission(request, "approve", input.businessId);
    }
    await runCampaignTaskAction(owner, actorFromRequest(request), {
      businessId: input.businessId,
      taskId: input.taskId,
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
            : "Campaign command failed.",
      },
      { status: 400 },
    );
  }
}
