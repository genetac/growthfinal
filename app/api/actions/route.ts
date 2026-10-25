import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  runProductAction,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { assertRequestPermission } from "@/lib/access";
import type { ProductAction } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as {
      action: ProductAction;
      businessId: string;
      taskId?: string;
    };
    if (!input.action || !input.businessId) {
      throw new Error("Action and business are required.");
    }
    if (["approve-strategy", "approve-deploy"].includes(input.action)) {
      await assertRequestPermission(request, "approve", input.businessId);
    }
    await runProductAction(
      owner,
      actorFromRequest(request),
      input.action,
      input.businessId,
      input.taskId,
    );
    return NextResponse.json(await getWorkspaceSnapshot(owner, request));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Action failed." },
      { status: 400 },
    );
  }
}
