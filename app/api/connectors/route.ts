import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  refreshConnectorCapabilityFramework,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { assertRequestPermission } from "@/lib/access";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    const input = (await request.json()) as { businessId?: string };
    if (!input.businessId) throw new Error("Choose a business dossier.");
    await assertRequestPermission(request, "operate", input.businessId);
    const result = await refreshConnectorCapabilityFramework(
      owner,
      actor,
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
            : "Connector capability refresh failed.",
      },
      { status: 400 },
    );
  }
}
