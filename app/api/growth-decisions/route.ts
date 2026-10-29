import { NextResponse } from "next/server";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { ensureWorkspaceIdentity } from "@/lib/product-data";
import {
  DecisionError, approveDecision, completeExecution, createDecision, decisionInbox, editDecision, executeDecision, getDecision, scoreDecisionRecord, transitionDecision,
} from "@/lib/growth-decisions";
import { scoreWhatIf } from "@/lib/decision-scoring";
import { briefHandoff, editBrief, generateBrief, latestBrief } from "@/lib/decision-briefs";

/**
 * Growth Decisions (phase D).
 *   GET ?businessId=…       the Opportunity Inbox for a business (or the workspace without businessId)
 *   GET ?id=…               one decision: versions, scores with inputs, events, receipts
 *   GET ?handoff=…          the approved brief as markdown for implementation, with evidence, limitations and QA
 *   POST { action, … }      create · edit · score · what-if · brief-generate · brief-edit · transition (operate) · approve (approve) · execute · complete (operate)
 * A rejection or revision request is a transition with a reason; approving needs the approve permission.
 */
export async function GET(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "read");
    const ws = await ensureWorkspaceIdentity(owner);
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    const handoff = url.searchParams.get("handoff");
    if (handoff) return NextResponse.json({ handoff: await briefHandoff(ws.id, handoff) });
    if (id) { const decision = await getDecision(ws.id, id); return NextResponse.json({ decision, brief: await latestBrief(decision.id) }); }
    return NextResponse.json({ inbox: await decisionInbox(ws.id, url.searchParams.get("businessId") || undefined) });
  } catch (e) { return fail(e); }
}

export async function POST(request: Request) {
  try {
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(b.action || "");
    const owner = await ownerFromRequest(request, action === "approve" ? "approve" : "operate");
    const ws = await ensureWorkspaceIdentity(owner);
    const ctx = { workspaceId: ws.id, actor: actorFromRequest(request) };
    const id = String(b.id || ""), revision = Number(b.revision);
    switch (action) {
      case "create": return NextResponse.json({ decision: await createDecision(ctx, { businessId: String(b.businessId || ""), actionType: String(b.actionType || ""), title: String(b.title || ""), content: (b.content || {}) as never, opportunityIds: Array.isArray(b.opportunityIds) ? b.opportunityIds.map(String) : [], clusterId: b.clusterId ? String(b.clusterId) : undefined }) });
      case "brief-generate": return NextResponse.json(await generateBrief(ctx, { id, revision }));
      case "brief-edit": return NextResponse.json(await editBrief(ctx, { id, revision, changes: (b.changes || {}) as never }));
      case "edit": return NextResponse.json({ decision: await editDecision(ctx, { id, revision, content: (b.content || {}) as never, title: b.title === undefined ? undefined : String(b.title) }) });
      case "score": return NextResponse.json({ decision: await scoreDecisionRecord(ctx, { id, revision, operator: (b.operator || {}) as never }) });
      case "what-if": {
        const d = await getDecision(ws.id, id);
        if (!d.latestScore) throw new DecisionError("Score the decision first.", 409);
        return NextResponse.json({ whatIf: scoreWhatIf(d.latestScore.inputs, (b.change || {}) as never) });
      }
      case "transition": return NextResponse.json({ decision: await transitionDecision(ctx, { id, revision, to: String(b.to || ""), reason: String(b.reason || "") }) });
      case "approve": return NextResponse.json({ decision: await approveDecision(ctx, { id, revision, version: Number(b.version), reason: String(b.reason || ""), permittedAction: String(b.permittedAction || "") }) });
      case "execute": return NextResponse.json(await executeDecision(ctx, { id, idempotencyKey: String(b.idempotencyKey || ""), action: String(b.executionAction || "") }));
      case "complete": return NextResponse.json({ decision: await completeExecution(ctx, { id, idempotencyKey: String(b.idempotencyKey || ""), ok: b.ok === true, externalRef: String(b.externalRef || ""), error: String(b.error || "") }) });
      default: return NextResponse.json({ error: "Unknown action." }, { status: 400 });
    }
  } catch (e) { return fail(e); }
}

function fail(e: unknown) {
  const status = e instanceof DecisionError ? e.status : 400;
  return NextResponse.json({ error: e instanceof Error ? e.message : "Request failed." }, { status });
}
