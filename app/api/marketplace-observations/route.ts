import { NextResponse } from "next/server";
import { ownerFromRequest } from "@/lib/runtime";
import { ensureWorkspaceIdentity } from "@/lib/product-data";
import { DecisionError } from "@/lib/growth-decisions";
import { marketplaceHistory, recordMarketplaceListing } from "@/lib/marketplace-observations";

/**
 * Marketplace listings (Growth Decisions phase G). The local Scrapling service reads one public listing page; its answer
 * is posted here and archived as a market observation (cost 0, one per URL per day).
 *   GET ?businessId=…        listing history from the workspace archive with the change since the previous capture
 *   POST { businessId, role: own | competitor | market, answer }   store one observed listing
 */
export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "read");
    const ws = await ensureWorkspaceIdentity(owner);
    return NextResponse.json({ listings: await marketplaceHistory(ws.id, new URL(request.url).searchParams.get("businessId") || null) });
  } catch (e) { return fail(e); }
}

export async function POST(request: Request) {
  try {
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const owner = await ownerFromRequest(request, "operate");
    const ws = await ensureWorkspaceIdentity(owner);
    const businessId = b.businessId ? String(b.businessId) : null;
    return NextResponse.json(await recordMarketplaceListing(ws.id, businessId, b.answer, String(b.role || "market")));
  } catch (e) { return fail(e); }
}

function fail(e: unknown) {
  const status = e instanceof DecisionError ? e.status : 400;
  return NextResponse.json({ error: e instanceof Error ? e.message : "Request failed." }, { status });
}
