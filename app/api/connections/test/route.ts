import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  testWorkspaceConnection,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as {
      providerId?: string;
      businessId?: string;
    };
    if (!input.providerId) throw new Error("Provider is required.");
    const result = await testWorkspaceConnection(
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
            : "Connection test failed.",
      },
      { status: 400 },
    );
  }
}
