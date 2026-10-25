import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  runOutreachAction,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const input = (await request.json()) as {
      businessId?: string;
      outreachDraftId?: string;
      action?: "approve" | "reject" | "mark-sent-manual";
      note?: string;
    };
    if (!input.businessId || !input.outreachDraftId || !input.action) {
      throw new Error("Outreach record and action are required.");
    }
    await runOutreachAction(owner, actorFromRequest(request), {
      businessId: input.businessId,
      outreachDraftId: input.outreachDraftId,
      action: input.action,
      note: input.note,
    });
    return NextResponse.json(await getWorkspaceSnapshot(owner, request));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Outreach action failed.",
      },
      { status: 400 },
    );
  }
}
