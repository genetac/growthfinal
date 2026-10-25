import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  importExtensionResult,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as {
      lead?: Record<string, unknown>;
      category?: string;
      city?: string;
      country?: string;
    };
    const businessId = await importExtensionResult(
      owner,
      actorFromRequest(request),
      input,
    );
    return NextResponse.json({
      businessId,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Extension result import failed.",
      },
      { status: 400 },
    );
  }
}
