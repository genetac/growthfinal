import { NextResponse } from "next/server";
import {
  getPublicApiControlState,
  getApiRecoveryState,
  runPublicApiControlOperation,
} from "@/lib/public-api-runtime";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "manage-team");
    return NextResponse.json(await (new URL(request.url).searchParams.get('view')==='recovery'?getApiRecoveryState(owner):getPublicApiControlState(owner)), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "API control state could not be loaded." },
      { status: 400 },
    );
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "manage-team");
    const body = (await request.json()) as Record<string, unknown>;
    const operation = String(body.operation || "");
    if (!operation) throw new Error("Public API control operation is required.");
    const result = await runPublicApiControlOperation({
      ownerEmail: owner,
      actor: actorFromRequest(request),
      operation,
      body,
    });
    return NextResponse.json(
      {
        result,
        state: await (operation==='retry-api-receipts'?getApiRecoveryState(owner):getPublicApiControlState(owner)),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Public API control operation failed." },
      { status: 400 },
    );
  }
}
