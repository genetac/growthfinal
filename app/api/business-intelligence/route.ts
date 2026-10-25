import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { loadCanonicalBusinessEngineSnapshot } from "@/lib/canonical-business-engine";
import { compileApplicationBusinessIntelligence } from "@/lib/application-business-intelligence";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const url = new URL(request.url);
    const businessId = String(url.searchParams.get("businessId") || "").trim();
    if (!businessId) throw new Error("businessId is required.");
    await assertRequestPermission(request, "read", businessId);
    const workspace = await getWorkspaceSnapshot(owner, request);
    const business = workspace.businesses.find((row) => row.id === businessId);
    if (!business) throw new Error("Business was not found in this workspace.");
    const canonicalEngine = await loadCanonicalBusinessEngineSnapshot({ workspace, business });
    return NextResponse.json({
      ...compileApplicationBusinessIntelligence({ workspace, business, canonical: canonicalEngine.evidence }),
      canonicalEngine,
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Business intelligence failed." }, { status: 400 });
  }
}
