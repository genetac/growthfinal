import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  runScanIntake,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import type { ScanIntake } from "@/lib/types";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const input = (await request.json()) as ScanIntake;
    const businessId = await runScanIntake(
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
          error instanceof Error ? error.message : "Guided scan failed.",
      },
      { status: 400 },
    );
  }
}
