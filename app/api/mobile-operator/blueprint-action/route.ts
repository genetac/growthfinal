import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { activityEvents } from "@/db/schema";
import { persistEvidenceClaims } from "@/lib/canonical-evidence";
import { BLUEPRINT_ACTIVITY, CANONICAL_ACTION_ACTIVITY } from "@/lib/manual-blueprint-control";
import { getMobileOperatorSnapshot } from "@/lib/mobile-operator";
import { getWorkspaceSnapshot } from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

const operations = new Set(["prepare", "applied", "reopen", "still-missing", "rescan-requested", "observe-complete"]);

function safeSourceUrl(value: unknown) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("A public source URL is required for a re-scan observation.");
  const parsed = new URL(raw);
  if (!new Set(["http:", "https:"]).has(parsed.protocol)) throw new Error("Source URL must use http or https.");
  return parsed.toString();
}

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request, "approve");
    const workspaceSnapshot = await getWorkspaceSnapshot(owner, request);
    const actor = actorFromRequest(request);
    const input = await request.json() as {
      businessId?: string;
      actionId?: string;
      operation?: "prepare" | "applied" | "reopen" | "still-missing" | "rescan-requested" | "observe-complete";
      note?: string;
      observation?: string;
      sourceUrl?: string;
    };
    const businessId = String(input.businessId || "").trim();
    const actionId = String(input.actionId || "").trim();
    const operation = String(input.operation || "").trim();
    if (!businessId || !actionId || !operations.has(operation)) throw new Error("businessId, actionId and a valid operation are required.");
    const mobile = await getMobileOperatorSnapshot({ workspaceSnapshot, actor, requestedBusinessId: businessId });
    const action = mobile.growthBlueprint?.actions.find((row) => row.id === actionId);
    if (!action) throw new Error("Blueprint action is not available for the selected business.");
    const canonicalMode = mobile.growthBlueprint?.actionAuthority.mode === "canonical";
    if (canonicalMode && action.actionAuthority !== "canonical-growth-action") {
      throw new Error("This row is an analysis proposal, not a canonical GrowthAction. Recompile strategy before recording preparation, application or re-scan state.");
    }
    if (canonicalMode && !action.manualLifecycleEligible) {
      throw new Error(`Canonical GrowthAction ${action.canonicalGrowthActionId} is in status ${action.canonicalStatus || "unknown"} and is not eligible for a parallel manual lifecycle.`);
    }

    let sourceUrl = "";
    const observation = String(input.observation || "").replace(/\s+/g, " ").trim().slice(0, 1_500);
    if (operation === "observe-complete" || operation === "still-missing") {
      sourceUrl = safeSourceUrl(input.sourceUrl);
      if (observation.length < 8) throw new Error("Record the concrete public result you observed after applying/re-scanning the action.");
      await persistEvidenceClaims({
        workspaceId: workspaceSnapshot.workspace.id,
        businessId,
        scanId: action.canonicalGrowthActionId ? `growth-action-manual:${businessId}:${action.canonicalGrowthActionId}` : `blueprint-manual:${businessId}:${actionId}`,
        claims: [{
          field: action.canonicalGrowthActionId
            ? (operation === "observe-complete" ? `growth-action.result.${action.canonicalGrowthActionId}` : `growth-action.missing.${action.canonicalGrowthActionId}`)
            : (operation === "observe-complete" ? `blueprint.action-result.${actionId}` : `blueprint.action-missing.${actionId}`),
          value: observation,
          provenance: "direct-observation",
          qualityState: "supported",
          provider: "operator-blueprint-rescan",
          sourceUrl,
          observedAt: new Date().toISOString(),
          scope: { blueprintActionId: actionId, canonicalGrowthActionId: action.canonicalGrowthActionId, compilerRunId: action.compilerRunId, manualLoop: action.canonicalGrowthActionId ? "canonical-growth-action-v11" : "10E-v1", result: operation === "observe-complete" ? "observed-complete" : "still-missing" },
          note: `Source-bound manual re-scan observation recorded by ${actor}. ${action.canonicalGrowthActionId ? `This observation is bound to canonical GrowthAction ${action.canonicalGrowthActionId}; ` : ""}it is not independent Program verification or causal proof.`,
        }],
      });
    }

    const activityMap = action.canonicalGrowthActionId ? CANONICAL_ACTION_ACTIVITY : BLUEPRINT_ACTIVITY;
    const activityAction = operation === "prepare" ? activityMap.prepared
      : operation === "applied" ? activityMap.applied
      : operation === "reopen" ? activityMap.reopened
      : operation === "rescan-requested" ? activityMap.rescanRequested
      : operation === "still-missing" ? activityMap.stillMissing
      : operation === "observe-complete" ? activityMap.observedComplete
      : activityMap.applied;

    await getDb().insert(activityEvents).values({
      id: `blueprint_evt_${crypto.randomUUID()}`,
      workspaceId: workspaceSnapshot.workspace.id,
      businessId,
      actor,
      action: activityAction,
      detail: JSON.stringify({
        version: action.canonicalGrowthActionId ? "canonical-growth-action-v11" : "10E-v1",
        actionId,
        canonicalGrowthActionId: action.canonicalGrowthActionId,
        compilerRunId: action.compilerRunId,
        operation,
        title: action.title,
        note: String(input.note || "").slice(0, 1_200),
        sourceUrl,
        boundary: action.canonicalGrowthActionId
          ? "canonical-growth-action-manual-state-only; bound to exact compiler/action identity; no external mutation or independent verification authority"
          : "compatibility-blueprint-manual-state-only; no external mutation or independent verification authority",
      }),
    });

    const refreshed = await getWorkspaceSnapshot(owner, request);
    return NextResponse.json(await getMobileOperatorSnapshot({ workspaceSnapshot: refreshed, actor, requestedBusinessId: businessId }));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Blueprint manual action could not be recorded." }, { status: 400 });
  }
}
