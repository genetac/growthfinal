import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  syncWorkspaceMeasurements,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  const owner = await ownerFromRequest(request, "operate");
  try {
    const input = (await request.json()) as {
      providerId?: string;
      businessId?: string;
    };
    if (!input.providerId || !input.businessId) {
      throw new Error("Provider and business are required.");
    }
    const result = await syncWorkspaceMeasurements(
      owner,
      actorFromRequest(request),
      input.providerId,
      input.businessId,
    );
    return NextResponse.json({
      result,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Measurement sync failed.",
        snapshot: await getWorkspaceSnapshot(owner, request),
      },
      { status: 400 },
    );
  }
}
