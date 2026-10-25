import { NextResponse } from "next/server";
import { assertRequestPermission } from "@/lib/access";
import { loadCanonicalBusinessEvidenceSnapshot } from "@/lib/canonical-business-engine";
import { compileApplicationBusinessIntelligence, rankApplicationLeads } from "@/lib/application-business-intelligence";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { ownerFromRequest } from "@/lib/runtime";

export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const access = await assertRequestPermission(request, "read");
    const workspace = await getWorkspaceSnapshot(owner, request);
    const visibleBusinesses = access.businessIds === null ? workspace.businesses : workspace.businesses.filter((business) => access.businessIds?.includes(business.id));
    const rows = await Promise.all(visibleBusinesses.map(async (business) => {
      const canonical = await loadCanonicalBusinessEvidenceSnapshot(business.id);
      return compileApplicationBusinessIntelligence({ workspace, business, canonical });
    }));
    return NextResponse.json({
      schemaVersion: 1,
      generatedFrom: "canonical-business-evidence",
      leads: rankApplicationLeads(rows),
      boundary: "Lead ranking prioritizes evidence-backed service need and research readiness. It does not infer willingness to buy or revenue potential from missing data.",
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Lead intelligence failed." }, { status: 400 });
  }
}
