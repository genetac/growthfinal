import { NextResponse } from "next/server";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { ensureWorkspaceIdentity } from "@/lib/product-data";
import { buildClusterSet, editClusterSet, latestClusterSets } from "@/lib/keyword-clusters";

/** Keyword clusters (phase E). GET ?businessId= latest sets; POST { action: "build", businessId, phrases? } or { action: "edit", setId, edit, reason }. */
export async function GET(request: Request) {
  try {
    const ws = await ensureWorkspaceIdentity(await ownerFromRequest(request, "read"));
    return NextResponse.json({ sets: await latestClusterSets(ws.id, new URL(request.url).searchParams.get("businessId") || "") });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 }); }
}
export async function POST(request: Request) {
  try {
    const ws = await ensureWorkspaceIdentity(await ownerFromRequest(request, "operate"));
    const ctx = { workspaceId: ws.id, actor: actorFromRequest(request) };
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    if (b.action === "build") return NextResponse.json({ set: await buildClusterSet(ctx, { businessId: String(b.businessId || ""), phrases: Array.isArray(b.phrases) ? b.phrases.map(String) : undefined }) });
    if (b.action === "edit") return NextResponse.json({ set: await editClusterSet(ctx, { setId: String(b.setId || ""), edit: (b.edit || {}) as never, reason: String(b.reason || "") }) });
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 400 }); }
}
