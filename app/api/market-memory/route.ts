import { NextResponse } from "next/server";
import {
  getMarketMemoryState,
  getWorkspaceSnapshot,
  refreshMarketMemoryForBusiness,
} from "@/lib/product-data";
import { assertRequestPermission } from "@/lib/access";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export const dynamic = "force-dynamic";

type MarketMemoryOperation = "get" | "refresh";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    const input = (await request.json()) as { businessId?: string; operation?: MarketMemoryOperation };
    if (!input.businessId) throw new Error("Choose a business dossier.");
    const operation: MarketMemoryOperation = input.operation || "get";
    await assertRequestPermission(request, "operate", input.businessId);
    const result = operation === "refresh"
      ? await refreshMarketMemoryForBusiness(owner, actor, input.businessId)
      : await getMarketMemoryState(owner, input.businessId);
    return NextResponse.json({ result, snapshot: await getWorkspaceSnapshot(owner, request) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Market Memory operation failed." },
      { status: 400 },
    );
  }
}
