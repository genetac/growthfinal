import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  prepareWordPressDelivery,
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
      throw new Error("Business and content draft are required.");
    }
    const deliveryJobId = await prepareWordPressDelivery(
      owner,
      actorFromRequest(request),
      {
        businessId: input.businessId,
        contentItemId: input.contentItemId,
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
            : "WordPress draft preparation failed.",
      },
      { status: 400 },
    );
  }
}
