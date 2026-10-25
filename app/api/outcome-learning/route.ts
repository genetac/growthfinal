import { NextResponse } from "next/server";
import {
  compileOutcomeBackedPlaybookForBusiness,
  getOutcomeLearningState,
  getWorkspaceSnapshot,
  rebuildOutcomeLearningStatistics,
  recordOutcomeLearningFromExperiment,
  saveOutcomeLearningPolicy,
} from "@/lib/product-data";
import { assertRequestPermission } from "@/lib/access";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";

export const dynamic = "force-dynamic";

type OutcomeLearningOperation =
  | "list"
  | "save-policy"
  | "record-experiment"
  | "rebuild-statistics"
  | "compile-playbook";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      operation?: OutcomeLearningOperation;
      experimentId?: string;
      actionId?: string;
      contributeAnonymizedOutcomes?: boolean;
    };
    if (!input.businessId) throw new Error("Choose a business dossier.");
    const operation: OutcomeLearningOperation = input.operation || "list";
    await assertRequestPermission(
      request,
      operation === "save-policy" ? "approve" : "operate",
      input.businessId,
    );
    const result = operation === "save-policy"
      ? await saveOutcomeLearningPolicy(
          owner,
          actor,
          input.businessId,
          input.contributeAnonymizedOutcomes === true,
        )
      : operation === "record-experiment"
        ? await recordOutcomeLearningFromExperiment(
            owner,
            actor,
            input.businessId,
            input.experimentId || "",
          )
        : operation === "rebuild-statistics"
          ? await rebuildOutcomeLearningStatistics(owner, actor, input.businessId)
          : operation === "compile-playbook"
            ? await compileOutcomeBackedPlaybookForBusiness(
                owner,
                actor,
                input.businessId,
                input.actionId || "",
              )
            : await getOutcomeLearningState(owner, input.businessId);
    return NextResponse.json({
      result,
      state: await getOutcomeLearningState(owner, input.businessId),
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Outcome Learning operation failed." },
      { status: 400 },
    );
  }
}
