import { NextResponse } from "next/server";
import { createBusiness, getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const businessId = await createBusiness(
      owner,
      actorFromRequest(request),
      await request.json(),
    );
    return NextResponse.json({
      businessId,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Business failed." },
      { status: 400 },
    );
  }
}
