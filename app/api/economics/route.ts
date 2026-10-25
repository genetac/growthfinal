import { NextResponse } from "next/server";
import { getWorkspaceSnapshot, saveBusinessEconomicsAndConstraints } from "@/lib/product-data";
import type { OwnerEconomicsInput } from "@/lib/business-economics";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  const owner = await ownerFromRequest(request, "operate");
  try {
    const input = (await request.json()) as {
      businessId?: string;
      profile?: Record<string, unknown>;
    };
    if (!input.businessId) throw new Error("Choose a business dossier first.");
    const result = await saveBusinessEconomicsAndConstraints(
      owner,
      actorFromRequest(request),
      input.businessId,
      (input.profile || {}) as Partial<OwnerEconomicsInput>,
    );
    return NextResponse.json({
      result,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Business economics update failed.",
        snapshot: await getWorkspaceSnapshot(owner, request),
      },
      { status: 400 },
    );
  }
}
