import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { persistDiscoveryCandidates } from "@/lib/discovery-persistence";
import { checkLeadWebsites, decideLeads, findBusinesses, importLeadList, LeadFinderError, leadFinderOverview, listLeads, promoteLeads } from "@/lib/lead-finder";
import { leadFinderContext, leadFinderError } from "@/lib/lead-finder-http";

const MAX_BODY = 1_500_000;

export async function GET(request: Request) {
  try {
    const ctx = await leadFinderContext(request, "read");
    const params = new URL(request.url).searchParams;
    if (params.get("view") === "leads") {
      return NextResponse.json(await listLeads(ctx, {
        runId: params.get("runId") || "", status: params.get("status") || "", typeId: params.get("typeId") || "",
        website: params.get("website") || "", search: params.get("search") || "",
        limit: Number(params.get("limit") || 100), offset: Number(params.get("offset") || 0),
      }));
    }
    return NextResponse.json(await leadFinderOverview(ctx));
  } catch (error) {
    return leadFinderError(error);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await leadFinderContext(request, "operate");
    const text = await request.text();
    if (text.length > MAX_BODY) throw new LeadFinderError("The request is too large. Split the list into smaller files.", 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(text); } catch { throw new LeadFinderError("The request is not valid JSON."); }
    switch (body.action) {
      case "find": return NextResponse.json(await findBusinesses(ctx, body));
      case "import": return NextResponse.json(await importLeadList(ctx, body));
      case "decide": return NextResponse.json(await decideLeads(ctx, body.ids, body.decision));
      case "check": return NextResponse.json(await checkLeadWebsites(ctx, body.ids));
      case "promote": return NextResponse.json(await promoteLeads(ctx, body.ids, candidates => persistDiscoveryCandidates(getDb(), ctx.workspaceId, {}, candidates)));
      default: throw new LeadFinderError("Unknown lead finder action.");
    }
  } catch (error) {
    return leadFinderError(error);
  }
}
