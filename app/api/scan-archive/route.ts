import { NextResponse } from "next/server";
import { ownerFromRequest } from "@/lib/runtime";
import { ensureWorkspaceIdentity } from "@/lib/product-data";
import { backfillScanObservations, observationSpend, priorKnowledge, visibleObservations, type SubjectKind } from "@/lib/market-observations";

/**
 * Scan archive (Growth Decisions phases A-B):
 *   GET ?businessId=…                 what the archive already knows for this business (prior knowledge) and its spend
 *   GET ?subject=query|domain|url&key=… history of one subject across the workspace (market data only)
 *   POST { action: "backfill" }       turn provider datasets in past scans into observations (operators; idempotent)
 */
export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "read");
    const workspace = await ensureWorkspaceIdentity(owner);
    const url = new URL(request.url);
    const businessId = url.searchParams.get("businessId");
    const subject = url.searchParams.get("subject") as SubjectKind | null;
    if (subject && ["query", "domain", "url", "place", "area"].includes(subject)) {
      const key = url.searchParams.get("key") || "";
      return NextResponse.json({ history: await visibleObservations(workspace.id, businessId, { subjectKind: subject, subjectKeys: [key], limit: 100 }) });
    }
    if (!businessId) return NextResponse.json({ spend: await observationSpend(workspace.id) });
    const prior = await priorKnowledge(workspace.id, businessId);
    if (!prior) return NextResponse.json({ error: "Business not found in this workspace." }, { status: 404 });
    return NextResponse.json({ prior, spend: await observationSpend(workspace.id, { businessId }) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Scan archive unavailable." }, { status: 400 });
  }
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "operate");
    const workspace = await ensureWorkspaceIdentity(owner);
    const body = (await request.json().catch(() => ({}))) as { action?: string; limit?: number };
    if (body.action !== "backfill") return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    return NextResponse.json({ backfill: await backfillScanObservations(workspace.id, { limit: body.limit }) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Scan archive unavailable." }, { status: 400 });
  }
}
