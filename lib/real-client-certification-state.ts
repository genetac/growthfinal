import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  businessEconomicsProfiles,
  businessLifecycleProfiles,
  businessOutcomeReceipts,
  businesses,
  evidenceClaims,
  executionAttempts,
  executionWorkflows,
  growthPrograms,
  policyActionApprovals,
  policyAuthorizationRuns,
  programCommitments,
  programGrowthActionCompilations,
  programSources,
  programVerificationReceipts,
  realClientClosedLoopCertifications,
  strategyCompilerRuns,
  verificationAttempts,
  verificationReceipts,
} from "@/db/schema";
import { buildOutcomeFirstMetricStrategy } from "./growth-program";
import {
  assertRealClientClosedLoopCertificationSafety,
  compileRealClientClosedLoopCertification,
  REAL_CLIENT_CLOSED_LOOP_CERTIFICATION_BOUNDARY,
  realClientPrimaryOutcomeEventTypes,
} from "./real-client-closed-loop-certification";
import type {
  GrowthMetricKey,
  MobileRealClientClosedLoopCertificationState,
  ProgramCanonicalGrowthActionSnapshot,
  ProgramMetricStrategy,
  RealClientClosedLoopCertification,
  RealClientClosedLoopCertificationCheckpoint,
  RealClientClosedLoopCertificationInput,
} from "./types";

const now = () => new Date().toISOString();
const parseJson = <T,>(value: string | null | undefined, fallback: T): T => { try { return JSON.parse(value || "") as T; } catch { return fallback; } };
const clean = (value: unknown) => String(value ?? "").trim();

function checkpointFromRow(row: typeof realClientClosedLoopCertifications.$inferSelect): RealClientClosedLoopCertificationCheckpoint {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    programId: row.programId,
    status: row.status as RealClientClosedLoopCertificationCheckpoint["status"],
    strength: row.strength as RealClientClosedLoopCertificationCheckpoint["strength"],
    traceHash: row.traceHash,
    snapshot: parseJson<RealClientClosedLoopCertification>(row.snapshotJson, {} as RealClientClosedLoopCertification),
    requestedBy: row.requestedBy,
    certifiedAt: row.certifiedAt,
    boundary: row.boundary,
  };
}

function economicsReady(row: typeof businessEconomicsProfiles.$inferSelect | undefined | null) {
  if (!row) return false;
  const profile = parseJson<Record<string, unknown>>(row.profileJson, {});
  const commercial = [
    profile.grossProfitPerSale,
    profile.averageTransactionValue,
    profile.leadToSaleRate,
    profile.bookingCloseRate,
    profile.phoneCallCloseRate,
    profile.currentWeeklyLeads,
    profile.weeklyLeadCapacity,
    profile.monthlyMarketingBudget,
  ].filter((value) => value !== null && value !== undefined && value !== "");
  return Boolean(profile.growthObjective && commercial.length >= 1);
}

function metricStrategy(program: typeof growthPrograms.$inferSelect, business: typeof businesses.$inferSelect): ProgramMetricStrategy {
  const parsed = parseJson<ProgramMetricStrategy | null>(program.optimizationProfileJson, null);
  return parsed?.optimizationObjective === "business-outcomes" ? parsed : buildOutcomeFirstMetricStrategy(business);
}

export async function compileCurrentRealClientClosedLoopCertification(input: {
  workspaceId: string;
  businessId: string;
  compiledAt?: string;
}): Promise<RealClientClosedLoopCertification> {
  await ensureRuntimeSchema();
  const db = getDb();
  const business = await db.query.businesses.findFirst({
    where: and(eq(businesses.workspaceId, input.workspaceId), eq(businesses.id, input.businessId)),
  });
  if (!business) throw new Error("Business is not available in this workspace.");

  const [lifecycle, program, economics, evidenceRows] = await Promise.all([
    db.query.businessLifecycleProfiles.findFirst({ where: eq(businessLifecycleProfiles.businessId, business.id) }),
    db.query.growthPrograms.findFirst({ where: and(eq(growthPrograms.workspaceId, input.workspaceId), eq(growthPrograms.businessId, business.id)), orderBy: [desc(growthPrograms.updatedAt)] }),
    db.query.businessEconomicsProfiles.findFirst({ where: eq(businessEconomicsProfiles.businessId, business.id) }),
    db.select().from(evidenceClaims).where(and(eq(evidenceClaims.workspaceId, input.workspaceId), eq(evidenceClaims.businessId, business.id))).orderBy(desc(evidenceClaims.observedAt)).limit(250),
  ]);

  const sourceRows = program ? await db.select().from(programSources).where(eq(programSources.programId, program.id)) : [];
  const commitmentRows = program ? await db.select().from(programCommitments).where(eq(programCommitments.programId, program.id)) : [];
  const primaryMetricKeys = program ? metricStrategy(program, business).primaryMetricKeys : buildOutcomeFirstMetricStrategy(business).primaryMetricKeys;
  const primaryEventTypes = realClientPrimaryOutcomeEventTypes(primaryMetricKeys);

  // Prefer the newest independently proven Program unit as the trace anchor. If
  // no proof exists yet, trace the newest exact Program compilation in progress.
  const proofRow = program ? await db.query.programVerificationReceipts.findFirst({
    where: and(eq(programVerificationReceipts.workspaceId, input.workspaceId), eq(programVerificationReceipts.businessId, business.id), eq(programVerificationReceipts.programId, program.id)),
    orderBy: [desc(programVerificationReceipts.verifiedAt)],
  }) : null;
  const compilationRow = proofRow
    ? await db.query.programGrowthActionCompilations.findFirst({ where: eq(programGrowthActionCompilations.id, proofRow.compilationId) })
    : program ? await db.query.programGrowthActionCompilations.findFirst({
        where: and(eq(programGrowthActionCompilations.workspaceId, input.workspaceId), eq(programGrowthActionCompilations.businessId, business.id), eq(programGrowthActionCompilations.programId, program.id), eq(programGrowthActionCompilations.status, "compiled")),
        orderBy: [desc(programGrowthActionCompilations.compiledAt)],
      }) : null;

  const compilerRun = compilationRow
    ? await db.query.strategyCompilerRuns.findFirst({ where: eq(strategyCompilerRuns.id, compilationRow.compilerRunId) })
    : await db.query.strategyCompilerRuns.findFirst({ where: and(eq(strategyCompilerRuns.workspaceId, input.workspaceId), eq(strategyCompilerRuns.businessId, business.id)), orderBy: [desc(strategyCompilerRuns.createdAt)] });

  const actionSnapshot = compilationRow ? parseJson<ProgramCanonicalGrowthActionSnapshot | null>(compilationRow.actionSnapshotJson, null) : null;
  const approval = compilationRow ? await db.query.policyActionApprovals.findFirst({
    where: and(eq(policyActionApprovals.businessId, business.id), eq(policyActionApprovals.actionId, compilationRow.actionId), eq(policyActionApprovals.actionContractHash, compilationRow.actionContractHash)),
    orderBy: [desc(policyActionApprovals.updatedAt)],
  }) : null;
  const workflow = compilationRow ? await db.query.executionWorkflows.findFirst({
    where: and(eq(executionWorkflows.businessId, business.id), eq(executionWorkflows.actionId, compilationRow.actionId), eq(executionWorkflows.actionContractHash, compilationRow.actionContractHash)),
    orderBy: [desc(executionWorkflows.updatedAt)],
  }) : null;
  const authorization = workflow?.authorizationRunId
    ? await db.query.policyAuthorizationRuns.findFirst({ where: eq(policyAuthorizationRuns.id, workflow.authorizationRunId) })
    : compilationRow ? await db.query.policyAuthorizationRuns.findFirst({
        where: and(eq(policyAuthorizationRuns.businessId, business.id), eq(policyAuthorizationRuns.actionId, compilationRow.actionId), eq(policyAuthorizationRuns.actionContractHash, compilationRow.actionContractHash)),
        orderBy: [desc(policyAuthorizationRuns.updatedAt)],
      }) : null;
  const executionAttempt = workflow ? await db.query.executionAttempts.findFirst({ where: eq(executionAttempts.workflowId, workflow.id), orderBy: [desc(executionAttempts.attemptNumber)] }) : null;

  const sourceVerification = proofRow
    ? await db.query.verificationReceipts.findFirst({ where: eq(verificationReceipts.id, proofRow.verificationReceiptId) })
    : workflow ? await db.query.verificationReceipts.findFirst({ where: eq(verificationReceipts.workflowId, workflow.id) }) : null;
  const sourceVerificationAttempt = proofRow?.verificationAttemptId
    ? await db.query.verificationAttempts.findFirst({ where: eq(verificationAttempts.id, proofRow.verificationAttemptId) })
    : sourceVerification ? await db.query.verificationAttempts.findFirst({ where: eq(verificationAttempts.receiptId, sourceVerification.id), orderBy: [desc(verificationAttempts.attemptNumber)] }) : null;

  const outcomeRows = proofRow ? await db.select().from(businessOutcomeReceipts)
    .where(eq(businessOutcomeReceipts.businessId, business.id))
    .orderBy(desc(businessOutcomeReceipts.occurredAt))
    .limit(250) : [];
  const postVerificationOutcomes = outcomeRows.filter((row) => row.status === "active" && Date.parse(row.occurredAt) >= Date.parse(proofRow?.verifiedAt || "9999-12-31T00:00:00.000Z"));
  const latestPrimaryOutcome = postVerificationOutcomes.find((row) => primaryEventTypes.includes(row.eventType)) || null;

  // Creation time is intentionally used rather than updatedAt: lifecycle/state
  // updates must not make an old strategy decision look newly evidence-informed.
  const strategyRows = latestPrimaryOutcome ? await db.select().from(strategyCompilerRuns)
    .where(and(eq(strategyCompilerRuns.workspaceId, input.workspaceId), eq(strategyCompilerRuns.businessId, business.id)))
    .orderBy(desc(strategyCompilerRuns.createdAt))
    .limit(100) : [];
  const nextDecision = latestPrimaryOutcome
    ? strategyRows.find((row) => Date.parse(row.createdAt) > Date.parse(latestPrimaryOutcome.occurredAt)) || null
    : null;

  const authoritative = sourceRows.filter((row) => ["contractual", "client-approved"].includes(row.authority));
  const inputModel: RealClientClosedLoopCertificationInput = {
    workspaceId: input.workspaceId,
    compiledAt: input.compiledAt || now(),
    primaryMetricKeys: primaryMetricKeys as GrowthMetricKey[],
    client: {
      businessId: business.id,
      isDemo: Boolean(business.isDemo),
      lifecycleMode: lifecycle?.mode || "",
      lifecycleRecordId: lifecycle?.id || "",
      lifecycleUpdatedAt: lifecycle?.updatedAt || null,
    },
    program: program ? {
      programId: program.id,
      title: program.title,
      status: program.status,
      requiredCommitmentCount: commitmentRows.filter((row) => Boolean(row.required)).length,
      authoritativeSourceCount: authoritative.length,
      unhashedAuthoritativeSourceCount: authoritative.filter((row) => !clean(row.sourceHash)).length,
      sourceIds: authoritative.map((row) => row.id),
      updatedAt: program.updatedAt,
    } : null,
    evidence: {
      totalClaims: evidenceRows.length,
      firstPartyClaims: evidenceRows.filter((row) => row.provenance === "first-party-measured" || row.provenance === "google-first-party").length,
      latestClaimIds: evidenceRows.slice(0, 20).map((row) => row.id),
      latestObservedAt: evidenceRows[0]?.observedAt || null,
    },
    economics: { ready: economicsReady(economics), profileId: economics?.id || "", updatedAt: economics?.updatedAt || null },
    opportunity: compilerRun && (compilationRow?.opportunityId || compilerRun.nextBestOpportunityId) ? {
      compilerRunId: compilerRun.id,
      opportunityId: compilationRow?.opportunityId || compilerRun.nextBestOpportunityId,
      actionId: compilationRow?.actionId || compilerRun.nextBestActionId,
      evidenceClaimIds: parseJson<string[]>(compilerRun.evidenceClaimIdsJson, []).map(String).filter(Boolean),
      createdAt: compilerRun.createdAt,
    } : null,
    programAction: compilationRow ? {
      compilationId: compilationRow.id,
      commitmentId: compilationRow.commitmentId,
      opportunityId: compilationRow.opportunityId,
      compilerRunId: compilationRow.compilerRunId,
      actionId: compilationRow.actionId,
      actionType: compilationRow.actionType,
      actionContractHash: compilationRow.actionContractHash,
      approvalRequired: /human-approval|required|approval/i.test(actionSnapshot?.approvalPolicy || ""),
      evidenceClaimIds: parseJson<string[]>(compilationRow.evidenceClaimIdsJson, []).map(String).filter(Boolean),
      compiledAt: compilationRow.compiledAt,
    } : null,
    approval: approval ? {
      approvalId: approval.id,
      actionId: approval.actionId,
      actionContractHash: approval.actionContractHash,
      decision: approval.decision,
      updatedAt: approval.updatedAt,
    } : null,
    authorization: authorization ? {
      authorizationRunId: authorization.id,
      actionId: authorization.actionId,
      actionContractHash: authorization.actionContractHash,
      decision: authorization.decision,
      updatedAt: authorization.updatedAt,
    } : null,
    execution: workflow ? {
      workflowId: workflow.id,
      executionAttemptId: executionAttempt?.id || "",
      actionId: workflow.actionId,
      actionContractHash: workflow.actionContractHash,
      state: workflow.state,
      updatedAt: workflow.updatedAt,
      completedAt: workflow.completedAt,
    } : null,
    verification: sourceVerification ? {
      verificationReceiptId: sourceVerification.id,
      verificationAttemptId: sourceVerificationAttempt?.id || "",
      workflowId: sourceVerification.workflowId,
      actionId: sourceVerification.actionId,
      actionContractHash: sourceVerification.actionContractHash,
      status: sourceVerification.status,
      observationHash: sourceVerificationAttempt?.observationHash || "",
      evidenceClaimIds: parseJson<string[]>(sourceVerification.evidenceClaimIdsJson, []).map(String).filter(Boolean),
      checkedAt: sourceVerification.checkedAt,
    } : null,
    programProof: proofRow ? {
      programVerificationReceiptId: proofRow.id,
      compilationId: proofRow.compilationId,
      commitmentId: proofRow.commitmentId,
      actionId: proofRow.actionId,
      actionContractHash: proofRow.actionContractHash,
      verificationReceiptId: proofRow.verificationReceiptId,
      evidenceClaimIds: parseJson<string[]>(proofRow.evidenceClaimIdsJson, []).map(String).filter(Boolean),
      verifiedAt: proofRow.verifiedAt,
    } : null,
    outcomes: postVerificationOutcomes.map((row) => ({
      receiptId: row.id,
      eventType: row.eventType,
      occurredAt: row.occurredAt,
      provenance: row.provenance === "first-party-measured" ? "first-party-measured" as const : "owner-reported" as const,
      eligiblePrimaryOutcome: primaryEventTypes.includes(row.eventType),
    })),
    nextDecision: nextDecision ? {
      compilerRunId: nextDecision.id,
      nextBestActionId: nextDecision.nextBestActionId,
      evidenceClaimIds: parseJson<string[]>(nextDecision.evidenceClaimIdsJson, []).map(String).filter(Boolean),
      createdAt: nextDecision.createdAt,
    } : null,
  };

  return assertRealClientClosedLoopCertificationSafety(await compileRealClientClosedLoopCertification(inputModel));
}

export async function listRealClientClosedLoopCertificationCheckpoints(input: { workspaceId: string; businessId: string; limit?: number }) {
  await ensureRuntimeSchema();
  const rows = await getDb().select().from(realClientClosedLoopCertifications)
    .where(and(eq(realClientClosedLoopCertifications.workspaceId, input.workspaceId), eq(realClientClosedLoopCertifications.businessId, input.businessId)))
    .orderBy(desc(realClientClosedLoopCertifications.certifiedAt))
    .limit(Math.max(1, Math.min(50, Number(input.limit || 10))));
  return rows.map(checkpointFromRow);
}

export async function persistRealClientClosedLoopCertificationCheckpoint(input: { workspaceId: string; businessId: string; actor: string }) {
  const certification = await compileCurrentRealClientClosedLoopCertification({ workspaceId: input.workspaceId, businessId: input.businessId });
  const db = getDb();
  const existing = await db.query.realClientClosedLoopCertifications.findFirst({ where: eq(realClientClosedLoopCertifications.traceHash, certification.traceHash) });
  if (existing) return checkpointFromRow(existing);
  const certifiedAt = certification.compiledAt;
  const id = `phase8:${input.businessId}:${certification.traceHash.slice(0, 32)}`;
  await db.insert(realClientClosedLoopCertifications).values({
    id,
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    programId: certification.programId,
    status: certification.status,
    strength: certification.strength,
    traceHash: certification.traceHash,
    snapshotJson: JSON.stringify(certification),
    requestedBy: input.actor,
    certifiedAt,
    boundary: REAL_CLIENT_CLOSED_LOOP_CERTIFICATION_BOUNDARY,
    createdAt: certifiedAt,
  }).onConflictDoNothing({ target: realClientClosedLoopCertifications.traceHash });
  const row = await db.query.realClientClosedLoopCertifications.findFirst({ where: eq(realClientClosedLoopCertifications.traceHash, certification.traceHash) });
  if (!row) throw new Error("Phase 8 certification checkpoint could not be persisted.");
  return checkpointFromRow(row);
}

export async function loadMobileRealClientClosedLoopCertificationState(input: { workspaceId: string; businessId: string }): Promise<MobileRealClientClosedLoopCertificationState> {
  const [current, recentCheckpoints] = await Promise.all([
    compileCurrentRealClientClosedLoopCertification(input),
    listRealClientClosedLoopCertificationCheckpoints({ ...input, limit: 8 }),
  ]);
  return {
    current,
    latestCheckpoint: recentCheckpoints[0] || null,
    recentCheckpoints,
    boundary: REAL_CLIENT_CLOSED_LOOP_CERTIFICATION_BOUNDARY,
  };
}
