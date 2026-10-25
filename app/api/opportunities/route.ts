import { NextResponse } from "next/server";
import { compileNextBestAction, getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { assertRequestPermission } from "@/lib/access";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as { businessId?: string };
    if (!input.businessId) throw new Error("Business is required.");
    await assertRequestPermission(request, "operate", input.businessId);
    const result = await compileNextBestAction(
      owner,
      actorFromRequest(request),
      input.businessId,
    );
    return NextResponse.json({
      result,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Opportunity compilation failed." },
      { status: 400 },
    );
  }
}
