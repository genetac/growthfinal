import { NextResponse } from "next/server";
import { getWorkspaceSnapshot, refreshBusinessConstraints } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  const owner = await ownerFromRequest(request, "operate");
  try {
    const input = (await request.json()) as { businessId?: string };
    if (!input.businessId) throw new Error("Choose a business dossier first.");
    const result = await refreshBusinessConstraints(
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
      {
        error: error instanceof Error ? error.message : "Constraint refresh failed.",
        snapshot: await getWorkspaceSnapshot(owner, request),
      },
      { status: 400 },
    );
  }
}
