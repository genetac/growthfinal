import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import { growthActions, growthOpportunities, strategyCompilerRuns } from "@/db/schema";
import type {
  ProgramOpportunityCategory,
  ProgramOpportunitySourceItem,
  ProgramOpportunitySourceSnapshot,
} from "./types";

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  try { return JSON.parse(value || "") as T; } catch { return fallback; }
}

const fallbackExpectedValue: ProgramOpportunitySourceItem["expectedValue"] = {
  low: null,
  high: null,
  currency: "EUR",
  period: "unknown",
  formula: "",
  scenarioKind: "unquantified",
  basis: "Not quantified in the persisted Strategy Compiler state.",
};

export async function loadLatestProgramOpportunitySource(input: {
  workspaceId: string;
  businessId: string;
}): Promise<ProgramOpportunitySourceSnapshot | null> {
  await ensureRuntimeSchema();
  const db = getDb();
  const run = await db.query.strategyCompilerRuns.findFirst({
    where: and(eq(strategyCompilerRuns.workspaceId, input.workspaceId), eq(strategyCompilerRuns.businessId, input.businessId)),
    orderBy: [desc(strategyCompilerRuns.updatedAt)],
  });
  if (!run) return null;

  const [opportunityRows, actionRows] = await Promise.all([
    db.select().from(growthOpportunities).where(and(
      eq(growthOpportunities.workspaceId, input.workspaceId),
      eq(growthOpportunities.businessId, input.businessId),
      eq(growthOpportunities.compilerRunId, run.id),
    )),
    db.select().from(growthActions).where(and(
      eq(growthActions.workspaceId, input.workspaceId),
      eq(growthActions.businessId, input.businessId),
      eq(growthActions.compilerRunId, run.id),
    )),
  ]);
  const actionByOpportunity = new Map(actionRows.map((row) => [row.opportunityId, row]));
  const opportunities: ProgramOpportunitySourceItem[] = opportunityRows.flatMap((row) => {
    const action = actionByOpportunity.get(row.id);
    if (!action) return [];
    return [{
      opportunityId: row.id,
      ruleId: row.ruleId,
      category: row.category as ProgramOpportunityCategory,
      title: row.title,
      objective: row.objective,
      priorityScore: Number(row.priorityScore || 0),
      opportunityScore: Number(row.opportunityScore || 0),
      evidenceClaimIds: parseJson<string[]>(row.evidenceClaimIdsJson, []).map(String).filter(Boolean),
      expectedValue: parseJson<ProgramOpportunitySourceItem["expectedValue"]>(row.expectedValueJson, fallbackExpectedValue),
      actionType: action.actionType,
      actionTarget: action.target,
      actionStatus: action.status === "blocked" ? "blocked" as const : "ready" as const,
      isNextBest: row.id === run.nextBestOpportunityId,
    }];
  }).sort((a, b) => b.priorityScore - a.priorityScore || a.opportunityId.localeCompare(b.opportunityId));

  return {
    schemaVersion: 1,
    runId: run.id,
    businessId: run.businessId,
    // createdAt is intentionally used for freshness. updatedAt can change because an action was
    // rolled back/promoted without new evidence, which must not make an old opportunity run fresh.
    generatedAt: run.createdAt,
    nextBestOpportunityId: run.nextBestOpportunityId || null,
    boundary: run.boundary,
    opportunities,
  };
}
