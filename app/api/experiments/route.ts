import { NextResponse } from "next/server";
import {
  createGrowthExperiment,
  evaluateGrowthExperiment,
  getWorkspaceSnapshot,
  listGrowthExperiments,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { assertRequestPermission } from "@/lib/access";
import type {
  ExperimentAggregation,
  ExperimentDecisionRule,
  ExperimentGoalDirection,
} from "@/lib/experiment-engine";

export const dynamic = "force-dynamic";

type ExperimentOperation = "list" | "create-from-receipt" | "evaluate";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      operation?: ExperimentOperation;
      experimentId?: string;
      receiptId?: string;
      hypothesis?: string;
      sampleMetric?: string;
      aggregation?: ExperimentAggregation;
      goalDirection?: ExperimentGoalDirection;
      decisionRule?: ExperimentDecisionRule;
    };
    if (!input.businessId) throw new Error("Choose a business dossier.");
    const operation: ExperimentOperation = input.operation || "list";
    await assertRequestPermission(request, "operate", input.businessId);
    const result = operation === "create-from-receipt"
      ? await createGrowthExperiment(owner, actor, input.businessId, {
          receiptId: input.receiptId,
          hypothesis: input.hypothesis,
          sampleMetric: input.sampleMetric,
          aggregation: input.aggregation,
          goalDirection: input.goalDirection,
          decisionRule: input.decisionRule,
        })
      : operation === "evaluate"
        ? await evaluateGrowthExperiment(owner, actor, input.businessId, input.experimentId || "")
        : await listGrowthExperiments(owner, input.businessId);
    return NextResponse.json({
      result,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Experiment/outcome operation failed.",
      },
      { status: 400 },
    );
  }
}
