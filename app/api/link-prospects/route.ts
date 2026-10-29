import { NextResponse } from "next/server";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { createAuthorityTarget, ensureWorkspaceIdentity } from "@/lib/product-data";
import { DecisionError } from "@/lib/growth-decisions";
import { authorityBriefs, handOverLinkProspect, listLinkProspects, refreshLinkProspects, reviewLinkProspect } from "@/lib/link-prospects";

/**
 * Link-gap prospects (Growth Decisions phase G), from the archived backlink intersection. Nothing here contacts anyone.
 *   GET ?businessId=…        prospects with reasons and flags, and the authority research briefs a hand-over can use
 *   POST { action, … }       refresh · review (shortlist | reject | reopen) · hand-over (to the existing authority pipeline,
 *                            where outreach drafts need approval and sending is done and recorded by a person)
 */
export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "read");
    const ws = await ensureWorkspaceIdentity(owner);
    const businessId = new URL(request.url).searchParams.get("businessId") || "";
    return NextResponse.json({ prospects: await listLinkProspects(ws.id, businessId), briefs: await authorityBriefs(ws.id, businessId) });
  } catch (e) { return fail(e); }
}

export async function POST(request: Request) {
  try {
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const owner = await ownerFromRequest(request, "operate");
    const ws = await ensureWorkspaceIdentity(owner);
    const actor = actorFromRequest(request);
    const ctx = { workspaceId: ws.id, actor };
    const id = String(b.id || ""), revision = Number(b.revision);
    switch (String(b.action || "")) {
      case "refresh": return NextResponse.json({ result: await refreshLinkProspects(ctx, String(b.businessId || "")), prospects: await listLinkProspects(ws.id, String(b.businessId || "")) });
      case "review": return NextResponse.json({ prospects: await reviewLinkProspect(ctx, { id, revision, action: String(b.review || ""), reason: String(b.reason || "") }) });
      case "hand-over": return NextResponse.json(await handOverLinkProspect(ctx, { id, revision, authorityProspectId: String(b.authorityProspectId || ""), publisherName: String(b.publisherName || ""), contactChannel: String(b.contactChannel || ""), contactValue: String(b.contactValue || "") },
        (input) => createAuthorityTarget(owner, actor, input)));
      default: return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
  } catch (e) { return fail(e); }
}

function fail(e: unknown) {
  const status = e instanceof DecisionError ? e.status : 400;
  return NextResponse.json({ error: e instanceof Error ? e.message : "Request failed." }, { status });
}
