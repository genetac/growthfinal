import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { resourceAllocationWorkspace, runResourceAllocationScenario } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import type { AllocationScenarioInput } from "@/lib/resource-allocation-engine";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const businessId = String(new URL(request.url).searchParams.get("businessId") || "").trim();
    if (!businessId) throw new Error("businessId is required.");
    await assertRequestPermission(request, "read", businessId);
    const owner = await ownerFromRequest(request);
    return NextResponse.json(await resourceAllocationWorkspace(owner, businessId));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Resource allocation could not be loaded." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { businessId?: string; scenario?: Partial<AllocationScenarioInput> };
    const businessId = String(body.businessId || "").trim();
    if (!businessId) throw new Error("Business is required.");
    await assertRequestPermission(request, "operate", businessId);
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    return NextResponse.json(await runResourceAllocationScenario(owner, actor, businessId, body.scenario || {}));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Resource allocation failed." }, { status: 400 });
  }
}
