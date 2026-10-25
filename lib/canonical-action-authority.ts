import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { growthActions, strategyCompilerRuns } from "@/db/schema";
import type { CanonicalGrowthActionBlueprintInput } from "./unified-growth-blueprint";

export type CanonicalActionAuthoritySnapshot = {
  mode: "canonical" | "not-compiled";
  compilerRunId: string;
  nextBestActionId: string;
  actions: CanonicalGrowthActionBlueprintInput[];
  boundary: string;
};

function parseArray(value: string) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export async function loadCanonicalActionAuthority(input: { workspaceId: string; businessId: string }): Promise<CanonicalActionAuthoritySnapshot> {
  const db = getDb();
  const run = await db.query.strategyCompilerRuns.findFirst({
    where: and(eq(strategyCompilerRuns.workspaceId, input.workspaceId), eq(strategyCompilerRuns.businessId, input.businessId)),
    orderBy: [desc(strategyCompilerRuns.updatedAt)],
  });
  if (!run) return {
    mode: "not-compiled", compilerRunId: "", nextBestActionId: "", actions: [],
    boundary: "No Strategy Compiler run exists yet. Analysis may propose work, but there is no canonical GrowthAction authority for this business."
  };
  const rows = await db.select().from(growthActions).where(and(
    eq(growthActions.workspaceId, input.workspaceId),
    eq(growthActions.businessId, input.businessId),
    eq(growthActions.compilerRunId, run.id),
  ));
  const actions = rows
    .slice()
    .sort((a,b) => (a.id === run.nextBestActionId ? -1 : b.id === run.nextBestActionId ? 1 : 0) || b.confidence - a.confidence || a.id.localeCompare(b.id))
    .map((row) => ({
      id: row.id, compilerRunId: row.compilerRunId, opportunityId: row.opportunityId, actionType: row.actionType, target: row.target,
      objective: row.objective, reason: row.reason, evidenceClaimIds: parseArray(row.evidenceClaimIdsJson), confidence: row.confidence,
      dependencies: parseArray(row.dependenciesJson), status: row.status,
    }));
  return {
    mode: "canonical", compilerRunId: run.id, nextBestActionId: run.nextBestActionId, actions,
    boundary: "Only GrowthActions from this latest Strategy Compiler run may enter manual/governed execution state. Other analyses are proposals until recompilation materializes them as canonical GrowthActions."
  };
}
