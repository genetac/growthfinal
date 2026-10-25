import { NextResponse } from "next/server";
import { getWorkspaceSnapshot, syncSurgicalWebsiteEvidence } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "operate");
    const input = (await request.json()) as { businessId?: string };
    if (!input.businessId) throw new Error("Choose a business before observing its website.");
    const result = await syncSurgicalWebsiteEvidence(
      owner,
      actorFromRequest(request),
      { businessId: input.businessId },
    );
    return NextResponse.json({
      result,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Website evidence collection failed." },
      { status: 400 },
    );
  }
}
