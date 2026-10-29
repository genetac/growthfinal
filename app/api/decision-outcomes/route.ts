import { NextResponse } from "next/server";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { ensureWorkspaceIdentity } from "@/lib/product-data";
import { DecisionError, getDecision } from "@/lib/growth-decisions";
import { calibrationReport, decideScoringVersion, decisionOutcomes, proposeScoringVersion, recordOutcome, scoringVersions, startMeasurement } from "@/lib/decision-outcomes";

/**
 * Growth Decisions phase F: outcomes and calibration.
 *   GET ?id=…               outcomes recorded for one decision
 *   GET ?report=1           calibration report per scoring version, with the scoring versions (built-in and workspace)
 *   POST { action, … }      measure (operate) · outcome (operate) · propose-version (operate) · decide-version (approve)
 * Outcomes are observed changes, not attributed effects. A proposed scoring version does nothing until approved.
 */
export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "read");
    const ws = await ensureWorkspaceIdentity(owner);
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    if (id) { await getDecision(ws.id, id); return NextResponse.json({ outcomes: await decisionOutcomes(ws.id, id) }); }
    return NextResponse.json({ report: await calibrationReport(ws.id), versions: await scoringVersions(ws.id) });
  } catch (e) { return fail(e); }
}

export async function POST(request: Request) {
  try {
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(b.action || "");
    const owner = await ownerFromRequest(request, action === "decide-version" ? "approve" : "operate");
    const ws = await ensureWorkspaceIdentity(owner);
    const ctx = { workspaceId: ws.id, actor: actorFromRequest(request) };
    const id = String(b.id || "");
    switch (action) {
      case "measure": return NextResponse.json({ decision: await startMeasurement(ctx, { id, revision: Number(b.revision), days: b.days === undefined ? undefined : Number(b.days), lagDays: b.lagDays === undefined ? undefined : Number(b.lagDays) }) });
      case "outcome": return NextResponse.json({ outcome: await recordOutcome(ctx, { id, note: String(b.note || "") }) });
      case "propose-version": return NextResponse.json({ proposal: await proposeScoringVersion(ctx, { weights: (b.weights || undefined) as never, note: String(b.note || "") }) });
      case "decide-version": return NextResponse.json({ versions: await decideScoringVersion(ctx, { id, approve: b.approve === true, reason: String(b.reason || "") }) });
      default: return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
  } catch (e) { return fail(e); }
}

function fail(e: unknown) {
  const status = e instanceof DecisionError ? e.status : 400;
  return NextResponse.json({ error: e instanceof Error ? e.message : "Request failed." }, { status });
}
