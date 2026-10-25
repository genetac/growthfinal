import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  runDeliveryAction,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const input = (await request.json()) as {
      businessId?: string;
      deliveryJobId?: string;
      action?: "approve" | "reject" | "publish-draft";
    };
    if (!input.businessId || !input.deliveryJobId || !input.action) {
      throw new Error("Delivery request and action are required.");
    }
    await runDeliveryAction(owner, actorFromRequest(request), {
      businessId: input.businessId,
      deliveryJobId: input.deliveryJobId,
      action: input.action,
    });
    return NextResponse.json(await getWorkspaceSnapshot(owner, request));
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Delivery action failed.",
      },
      { status: 400 },
    );
  }
}
