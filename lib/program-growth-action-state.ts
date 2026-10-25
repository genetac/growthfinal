import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  businesses,
  growthActions,
  growthPrograms,
  programCommitments,
  programConstraints,
  programGrowthActionCompilations,
  programMilestones,
  programSources,
} from "@/db/schema";
import { lockedActionContractFromRow } from "./ai-strategy-augmentation";
import { persistEvidenceClaims } from "./canonical-evidence";
import { buildOutcomeFirstMetricStrategy } from "./growth-program";
import { compileOpportunityAwareProgramPlan, compileProgramOpportunityBridge } from "./growth-program-opportunity-bridge";
import { compileDynamicExecutionWindows } from "./growth-program-execution-windows";
import { assertProgramGrowthActionBridgeSafety, compileProgramGrowthActionBridge } from "./program-growth-action-bridge";
import { loadLatestProgramOpportunitySource } from "./program-opportunity-state";
import type {
  Business,
  GrowthProgram,
  GrowthProgramBundle,
  MobileProgramGrowthActionState,
  ProgramCanonicalGrowthActionSnapshot,
  ProgramCommitment,
  ProgramConstraint,
  ProgramGrowthActionCompilationReceipt,
  ProgramMilestone,
  ProgramSource,
} from "./types";

const now = () => new Date().toISOString();

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  try { return JSON.parse(value || "") as T; } catch { return fallback; }
}
function asBusiness(row: typeof businesses.$inferSelect): Business { return row as unknown as Business; }
function asProgram(row: typeof growthPrograms.$inferSelect): GrowthProgram { return row as unknown as GrowthProgram; }
function asCommitment(row: typeof programCommitments.$inferSelect): ProgramCommitment { return row as unknown as ProgramCommitment; }
function asConstraint(row: typeof programConstraints.$inferSelect): ProgramConstraint { return row as unknown as ProgramConstraint; }
function asSource(row: typeof programSources.$inferSelect): ProgramSource { return row as unknown as ProgramSource; }
function asMilestone(row: typeof programMilestones.$inferSelect): ProgramMilestone { return row as unknown as ProgramMilestone; }

function receiptFromRow(row: typeof programGrowthActionCompilations.$inferSelect): ProgramGrowthActionCompilationReceipt {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    programId: row.programId,
    commitmentId: row.commitmentId,
    opportunityId: row.opportunityId,
    compilerRunId: row.compilerRunId,
    actionId: row.actionId,
    actionType: row.actionType,
    actionContractHash: row.actionContractHash,
    bindingHash: row.bindingHash,
    executionWindow: row.executionWindow as ProgramGrowthActionCompilationReceipt["executionWindow"],
    planningPriorityScore: Number(row.planningPriorityScore || 0),
    evidenceClaimIds: parseJson<string[]>(row.evidenceClaimIdsJson, []).map(String).filter(Boolean),
    actionSnapshot: parseJson<ProgramCanonicalGrowthActionSnapshot>(row.actionSnapshotJson, {} as ProgramCanonicalGrowthActionSnapshot),
    compiledBy: row.compiledBy,
    compiledAt: row.compiledAt,
    status: row.status === "superseded" ? "superseded" : "compiled",
    boundary: row.boundary,
  };
}

async function loadBundle(workspaceId: string, business: Business): Promise<GrowthProgramBundle | null> {
  const db = getDb();
  const row = await db.query.growthPrograms.findFirst({
    where: and(eq(growthPrograms.workspaceId, workspaceId), eq(growthPrograms.businessId, business.id)),
    orderBy: [desc(growthPrograms.updatedAt)],
  });
  if (!row) return null;
  const program = asProgram(row);
  const [sourceRows, commitmentRows, constraintRows, milestoneRows] = await Promise.all([
    db.select().from(programSources).where(eq(programSources.programId, program.id)),
    db.select().from(programCommitments).where(eq(programCommitments.programId, program.id)),
    db.select().from(programConstraints).where(eq(programConstraints.programId, program.id)),
    db.select().from(programMilestones).where(eq(programMilestones.programId, program.id)),
  ]);
  let metricStrategy;
  try {
    const parsed = JSON.parse(program.optimizationProfileJson || "{}");
    metricStrategy = parsed?.optimizationObjective === "business-outcomes" ? parsed : buildOutcomeFirstMetricStrategy(business);
  } catch { metricStrategy = buildOutcomeFirstMetricStrategy(business); }
  return {
    program,
    sources: sourceRows.map(asSource),
    commitments: commitmentRows.map(asCommitment),
    constraints: constraintRows.map(asConstraint),
    milestones: milestoneRows.map(asMilestone),
    metricStrategy,
  };
}

export async function loadProgramGrowthActionState(input: {
  workspaceId: string;
  businessId: string;
  generatedAt?: string;
}): Promise<MobileProgramGrowthActionState & { bundle: GrowthProgramBundle | null }> {
  await ensureRuntimeSchema();
  const db = getDb();
  const businessRow = await db.query.businesses.findFirst({ where: and(eq(businesses.workspaceId, input.workspaceId), eq(businesses.id, input.businessId)) });
  if (!businessRow) throw new Error("Business is not available in this workspace.");
  const business = asBusiness(businessRow);
  const bundle = await loadBundle(input.workspaceId, business);
  if (!bundle) return { bundle: null, bridge: null, latestReceipt: null, state: "no-program", blocker: "No persisted Growth Program exists for this business." };

  const opportunitySource = await loadLatestProgramOpportunitySource({ workspaceId: input.workspaceId, businessId: input.businessId });
  const opportunityAware = opportunitySource
    ? compileOpportunityAwareProgramPlan({ bundle, opportunitySource, now: input.generatedAt })
    : { bridge: compileProgramOpportunityBridge({ bundle, opportunitySource: null, now: input.generatedAt }), executionPlan: compileDynamicExecutionWindows({ bundle, now: input.generatedAt }) };
  const actionRows = opportunityAware.bridge.compilerRunId
    ? await db.select().from(growthActions).where(and(
        eq(growthActions.workspaceId, input.workspaceId),
        eq(growthActions.businessId, input.businessId),
        eq(growthActions.compilerRunId, opportunityAware.bridge.compilerRunId),
      ))
    : [];
  const canonicalActions = actionRows.map((row) => lockedActionContractFromRow(row) as ProgramCanonicalGrowthActionSnapshot);
  const bridge = await compileProgramGrowthActionBridge({
    bundle,
    opportunityBridge: opportunityAware.bridge,
    executionPlan: opportunityAware.executionPlan,
    canonicalActions,
    now: input.generatedAt,
  });
  assertProgramGrowthActionBridgeSafety(bridge);

  const current = bridge.current;
  let latestReceipt: ProgramGrowthActionCompilationReceipt | null = null;
  if (current) {
    const receiptRow = await db.query.programGrowthActionCompilations.findFirst({
      where: and(
        eq(programGrowthActionCompilations.workspaceId, input.workspaceId),
        eq(programGrowthActionCompilations.businessId, input.businessId),
        eq(programGrowthActionCompilations.programId, bundle.program.id),
        eq(programGrowthActionCompilations.commitmentId, current.commitmentId),
        eq(programGrowthActionCompilations.opportunityId, current.opportunityId),
        eq(programGrowthActionCompilations.actionId, current.actionId),
        eq(programGrowthActionCompilations.actionContractHash, current.actionContractHash),
        eq(programGrowthActionCompilations.bindingHash, current.bindingHash),
        eq(programGrowthActionCompilations.status, "compiled"),
      ),
      orderBy: [desc(programGrowthActionCompilations.compiledAt)],
    });
    if (receiptRow) latestReceipt = receiptFromRow(receiptRow);
  }

  if (bridge.freshness !== "fresh") {
    return { bundle, bridge, latestReceipt, state: "stale", blocker: "Canonical Opportunity evidence is stale or missing. Recompile evidence/opportunities before preparing a GrowthAction." };
  }
  if (!current) {
    const blocked = bridge.bindings.find((item) => item.state === "blocked" || item.state === "invalid");
    return { bundle, bridge, latestReceipt, state: blocked ? "blocked" : "no-current-action", blocker: blocked?.reasons.join(" ") || "No fresh Program-scoped canonical GrowthAction is currently eligible in the 'now' execution window." };
  }
  if (latestReceipt) return { bundle, bridge, latestReceipt, state: "compiled", blocker: "" };
  return { bundle, bridge, latestReceipt: null, state: "ready-to-compile", blocker: "" };
}

export async function persistCurrentProgramGrowthActionCompilation(input: {
  workspaceId: string;
  businessId: string;
  actor: string;
  compiledAt?: string;
}): Promise<ProgramGrowthActionCompilationReceipt> {
  const state = await loadProgramGrowthActionState({ workspaceId: input.workspaceId, businessId: input.businessId, generatedAt: input.compiledAt });
  if (!state.bundle || !state.bridge?.current) throw new Error(state.blocker || "No Program-scoped canonical GrowthAction is currently eligible.");
  const current = state.bridge.current;
  if (current.state !== "eligible" || !current.actionSnapshot) throw new Error("Current Program → GrowthAction binding is not eligible for compilation.");
  if (state.latestReceipt) return state.latestReceipt;

  const compiledAt = input.compiledAt || now();
  const id = `program-action:${state.bundle.program.id}:${current.bindingHash.slice(0, 32)}`;
  const boundary = "Compilation receipt only. The exact existing canonical GrowthAction is locked to approved Program scope and fresh opportunity evidence. This receipt grants no approval, policy authorization, workflow creation or external execution authority.";
  await getDb().insert(programGrowthActionCompilations).values({
    id,
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    programId: state.bundle.program.id,
    commitmentId: current.commitmentId,
    opportunityId: current.opportunityId,
    compilerRunId: current.compilerRunId,
    actionId: current.actionId,
    actionType: current.actionType,
    actionContractHash: current.actionContractHash,
    bindingHash: current.bindingHash,
    executionWindow: current.executionWindow,
    planningPriorityScore: current.planningPriorityScore,
    evidenceClaimIdsJson: JSON.stringify(current.evidenceClaimIds),
    actionSnapshotJson: JSON.stringify(current.actionSnapshot),
    compiledBy: input.actor,
    compiledAt,
    status: "compiled",
    boundary,
    createdAt: compiledAt,
    updatedAt: compiledAt,
  }).onConflictDoUpdate({
    target: [
      programGrowthActionCompilations.programId,
      programGrowthActionCompilations.commitmentId,
      programGrowthActionCompilations.opportunityId,
      programGrowthActionCompilations.actionContractHash,
    ],
    set: {
      bindingHash: current.bindingHash,
      executionWindow: current.executionWindow,
      planningPriorityScore: current.planningPriorityScore,
      evidenceClaimIdsJson: JSON.stringify(current.evidenceClaimIds),
      actionSnapshotJson: JSON.stringify(current.actionSnapshot),
      compiledBy: input.actor,
      compiledAt,
      status: "compiled",
      boundary,
      updatedAt: compiledAt,
    },
  });

  // Project the immutable Program execution target into canonical evidence so
  // connector/policy/workflow projections align to the same action. This is a
  // control-plane receipt only; it is not evidence that an external mutation happened.
  await persistEvidenceClaims({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    scanId: id,
    claims: [{
      field: "program.growth-action.compilation",
      value: {
        id,
        programId: state.bundle.program.id,
        commitmentId: current.commitmentId,
        opportunityId: current.opportunityId,
        compilerRunId: current.compilerRunId,
        actionId: current.actionId,
        actionType: current.actionType,
        actionContractHash: current.actionContractHash,
        bindingHash: current.bindingHash,
        status: "compiled",
        boundary,
      },
      provenance: "calculated",
      qualityState: "supported",
      provider: "growth-program",
      observedAt: compiledAt,
      evidenceIds: current.evidenceClaimIds,
      scope: {
        programId: state.bundle.program.id,
        commitmentId: current.commitmentId,
        actionId: current.actionId,
      },
      note: boundary,
    }],
  });

  const row = await getDb().query.programGrowthActionCompilations.findFirst({ where: eq(programGrowthActionCompilations.id, id) });
  if (!row) throw new Error("Program → GrowthAction compilation receipt could not be persisted.");
  return receiptFromRow(row);
}
