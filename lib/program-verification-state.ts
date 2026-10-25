import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  executionWorkflows,
  programCommitments,
  programGrowthActionCompilations,
  programVerificationReceipts,
  verificationAttempts,
  verificationReceipts,
} from "@/db/schema";
import { persistEvidenceClaims, type CanonicalEvidenceInput } from "./canonical-evidence";
import {
  assertProgramVerificationSafety,
  compileProgramVerificationReceipt,
  computeProgramCommitmentVerificationProgress,
  PROGRAM_VERIFICATION_BOUNDARY,
} from "./program-verification-receipts";
import type {
  MobileProgramVerificationState,
  ProgramCanonicalGrowthActionSnapshot,
  ProgramCommitment,
  ProgramCommitmentVerificationProgress,
  ProgramGrowthActionCompilationReceipt,
  ProgramVerificationReceipt,
} from "./types";

const now = () => new Date().toISOString();

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  try { return JSON.parse(value || "") as T; } catch { return fallback; }
}

function compilationFromRow(row: typeof programGrowthActionCompilations.$inferSelect): ProgramGrowthActionCompilationReceipt {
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

function programReceiptFromRow(row: typeof programVerificationReceipts.$inferSelect): ProgramVerificationReceipt {
  return {
    schemaVersion: 1,
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    programId: row.programId,
    commitmentId: row.commitmentId,
    compilationId: row.compilationId,
    opportunityId: row.opportunityId,
    compilerRunId: row.compilerRunId,
    workflowId: row.workflowId,
    executionAttemptId: row.executionAttemptId,
    actionId: row.actionId,
    actionType: row.actionType,
    actionContractHash: row.actionContractHash,
    bindingHash: row.bindingHash,
    verificationReceiptId: row.verificationReceiptId,
    verificationAttemptId: row.verificationAttemptId,
    verificationObservationHash: row.verificationObservationHash,
    verifiedUnits: row.verifiedUnits,
    evidenceClaimIds: parseJson<string[]>(row.evidenceClaimIdsJson, []).map(String).filter(Boolean),
    measurementSnapshot: parseJson<Record<string, unknown>>(row.measurementSnapshotJson, {}),
    receiptHash: row.receiptHash,
    verifiedBy: row.verifiedBy,
    verifiedAt: row.verifiedAt,
    boundary: row.boundary,
  };
}

function verificationView(row: typeof verificationReceipts.$inferSelect) {
  return {
    id: row.id,
    businessId: row.businessId,
    workflowId: row.workflowId,
    executionAttemptId: row.executionAttemptId,
    actionId: row.actionId,
    actionContractHash: row.actionContractHash,
    authorizationSnapshotHash: row.authorizationSnapshotHash,
    status: row.status,
    measurement: parseJson<Record<string, unknown>>(row.measurementJson, {}),
    evidenceClaimIds: parseJson<string[]>(row.evidenceClaimIdsJson, []),
    checkedAt: row.checkedAt,
  };
}

function attemptView(row: typeof verificationAttempts.$inferSelect) {
  return {
    id: row.id,
    receiptId: row.receiptId,
    workflowId: row.workflowId,
    businessId: row.businessId,
    attemptNumber: row.attemptNumber,
    status: row.status,
    observationHash: row.observationHash,
    evidenceClaimIds: parseJson<string[]>(row.evidenceClaimIdsJson, []),
    completedAt: row.completedAt,
  };
}

async function matchingCompilation(input: { workspaceId: string; businessId: string; actionId: string; actionContractHash: string }) {
  return getDb().query.programGrowthActionCompilations.findFirst({
    where: and(
      eq(programGrowthActionCompilations.workspaceId, input.workspaceId),
      eq(programGrowthActionCompilations.businessId, input.businessId),
      eq(programGrowthActionCompilations.actionId, input.actionId),
      eq(programGrowthActionCompilations.actionContractHash, input.actionContractHash),
      eq(programGrowthActionCompilations.status, "compiled"),
    ),
    orderBy: [desc(programGrowthActionCompilations.compiledAt)],
  });
}

export async function markProgramCommitmentAwaitingVerificationForWorkflow(input: {
  workspaceId: string;
  businessId: string;
  workflowId: string;
  actor: string;
}) {
  await ensureRuntimeSchema();
  const db = getDb();
  const workflow = await db.query.executionWorkflows.findFirst({
    where: and(eq(executionWorkflows.id, input.workflowId), eq(executionWorkflows.businessId, input.businessId)),
  });
  if (!workflow || workflow.state !== "succeeded") return { programScoped: false, changed: false };
  const compilationRow = await matchingCompilation({ workspaceId: input.workspaceId, businessId: input.businessId, actionId: workflow.actionId, actionContractHash: workflow.actionContractHash });
  if (!compilationRow) return { programScoped: false, changed: false };
  const commitment = await db.query.programCommitments.findFirst({ where: eq(programCommitments.id, compilationRow.commitmentId) });
  if (!commitment || commitment.programId !== compilationRow.programId || ["completed", "cancelled"].includes(commitment.state)) {
    return { programScoped: true, changed: false };
  }
  const timestamp = now();
  if (commitment.state !== "awaiting-verification") {
    await db.update(programCommitments).set({ state: "awaiting-verification", updatedAt: timestamp }).where(eq(programCommitments.id, commitment.id));
  }
  await persistEvidenceClaims({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    scanId: `program-verification-gate:${workflow.id}:${timestamp}`,
    claims: [{
      field: "program.commitment.verification-gate",
      value: {
        programId: compilationRow.programId,
        commitmentId: commitment.id,
        compilationId: compilationRow.id,
        workflowId: workflow.id,
        actionId: workflow.actionId,
        actionContractHash: workflow.actionContractHash,
        state: "awaiting-verification",
        actor: input.actor,
        boundary: PROGRAM_VERIFICATION_BOUNDARY,
      },
      provenance: "calculated",
      qualityState: "supported",
      provider: "growth-program-verification",
      observedAt: timestamp,
      evidenceIds: parseJson<string[]>(compilationRow.evidenceClaimIdsJson, []),
      scope: { programId: compilationRow.programId, commitmentId: commitment.id, workflowId: workflow.id, actionId: workflow.actionId },
      note: "Workflow execution reported success, but the Program commitment remains incomplete until independent verification proves the postcondition.",
    }],
  });
  return { programScoped: true, changed: commitment.state !== "awaiting-verification", commitmentId: commitment.id };
}

async function progressForCommitment(input: {
  commitment: ProgramCommitment;
  programReceipts: ProgramVerificationReceipt[];
  workflows: Array<typeof executionWorkflows.$inferSelect>;
  verificationRows: Array<typeof verificationReceipts.$inferSelect>;
}) {
  const actionIds = new Set(input.programReceipts.map((row) => row.actionId));
  const currentVerification = input.verificationRows.map(verificationView);
  const workflowSucceeded = input.workflows.some((workflow) => workflow.state === "succeeded");
  const failed = input.verificationRows.some((receipt) => receipt.status === "failed" && (!actionIds.size || actionIds.has(receipt.actionId)));
  const hasVerified = input.verificationRows.some((receipt) => receipt.status === "verified" && (!actionIds.size || actionIds.has(receipt.actionId)));
  const progress = computeProgramCommitmentVerificationProgress({
    commitment: input.commitment,
    receipts: input.programReceipts,
    currentVerificationReceipts: currentVerification,
    workflowSucceededWithoutVerifiedReceipt: workflowSucceeded && !hasVerified,
    currentVerificationFailed: failed,
  });
  assertProgramVerificationSafety(progress);
  return progress;
}

export async function reconcileProgramVerificationFromWorkflow(input: {
  workspaceId: string;
  businessId: string;
  workflowId: string;
  actor: string;
}): Promise<{ programScoped: boolean; progress: ProgramCommitmentVerificationProgress | null; receipt: ProgramVerificationReceipt | null }> {
  await ensureRuntimeSchema();
  const db = getDb();
  const workflow = await db.query.executionWorkflows.findFirst({ where: and(eq(executionWorkflows.id, input.workflowId), eq(executionWorkflows.businessId, input.businessId)) });
  if (!workflow) throw new Error("Execution workflow not found for Program verification reconciliation.");
  const compilationRow = await matchingCompilation({ workspaceId: input.workspaceId, businessId: input.businessId, actionId: workflow.actionId, actionContractHash: workflow.actionContractHash });
  if (!compilationRow) return { programScoped: false, progress: null, receipt: null };
  const commitmentRow = await db.query.programCommitments.findFirst({ where: eq(programCommitments.id, compilationRow.commitmentId) });
  if (!commitmentRow) throw new Error("Program commitment for the compiled action no longer exists.");
  const commitment = commitmentRow as unknown as ProgramCommitment;
  const sourceVerificationRow = await db.query.verificationReceipts.findFirst({ where: and(eq(verificationReceipts.workflowId, workflow.id), eq(verificationReceipts.businessId, input.businessId)) });
  let minted: ProgramVerificationReceipt | null = null;

  if (sourceVerificationRow?.status === "verified") {
    const attemptRow = await db.query.verificationAttempts.findFirst({
      where: and(eq(verificationAttempts.receiptId, sourceVerificationRow.id), eq(verificationAttempts.status, "verified")),
      orderBy: [desc(verificationAttempts.attemptNumber)],
    });
    if (!attemptRow) throw new Error("Verified source receipt has no VERIFIED verification attempt with an observation hash.");
    minted = await compileProgramVerificationReceipt({
      workspaceId: input.workspaceId,
      actor: input.actor,
      commitment,
      compilation: compilationFromRow(compilationRow),
      workflow: {
        id: workflow.id,
        businessId: workflow.businessId,
        actionId: workflow.actionId,
        actionType: workflow.actionType,
        actionContractHash: workflow.actionContractHash,
        authorizationSnapshotHash: workflow.authorizationSnapshotHash,
        state: workflow.state,
        completedAt: workflow.completedAt,
      },
      verificationReceipt: verificationView(sourceVerificationRow),
      verificationAttempt: attemptView(attemptRow),
      verifiedAt: attemptRow.completedAt,
    });
    await db.insert(programVerificationReceipts).values({
      id: minted.id,
      workspaceId: minted.workspaceId,
      businessId: minted.businessId,
      programId: minted.programId,
      commitmentId: minted.commitmentId,
      compilationId: minted.compilationId,
      opportunityId: minted.opportunityId,
      compilerRunId: minted.compilerRunId,
      workflowId: minted.workflowId,
      executionAttemptId: minted.executionAttemptId,
      actionId: minted.actionId,
      actionType: minted.actionType,
      actionContractHash: minted.actionContractHash,
      bindingHash: minted.bindingHash,
      verificationReceiptId: minted.verificationReceiptId,
      verificationAttemptId: minted.verificationAttemptId,
      verificationObservationHash: minted.verificationObservationHash,
      verifiedUnits: minted.verifiedUnits,
      evidenceClaimIdsJson: JSON.stringify(minted.evidenceClaimIds),
      measurementSnapshotJson: JSON.stringify(minted.measurementSnapshot),
      receiptHash: minted.receiptHash,
      verifiedBy: minted.verifiedBy,
      verifiedAt: minted.verifiedAt,
      boundary: minted.boundary,
      createdAt: minted.verifiedAt,
    }).onConflictDoNothing();
  }

  const receiptRows = await db.select().from(programVerificationReceipts).where(eq(programVerificationReceipts.commitmentId, commitment.id));
  const programReceipts = receiptRows.map(programReceiptFromRow);
  const sourceIds = Array.from(new Set(programReceipts.map((row) => row.verificationReceiptId)));
  const verificationRows = sourceIds.length
    ? await db.select().from(verificationReceipts).where(inArray(verificationReceipts.id, sourceIds))
    : sourceVerificationRow ? [sourceVerificationRow] : [];
  const compilationRows = await db.select().from(programGrowthActionCompilations).where(and(eq(programGrowthActionCompilations.programId, commitment.programId), eq(programGrowthActionCompilations.commitmentId, commitment.id)));
  const actionIds = Array.from(new Set(compilationRows.map((row) => row.actionId)));
  const workflowRows = actionIds.length
    ? await db.select().from(executionWorkflows).where(and(eq(executionWorkflows.businessId, input.businessId), inArray(executionWorkflows.actionId, actionIds)))
    : [workflow];
  const progress = await progressForCommitment({ commitment, programReceipts, workflows: workflowRows, verificationRows });

  let nextState = commitment.state;
  if (commitment.state !== "cancelled") {
    if (progress.complete) nextState = "completed";
    else if (progress.verifiedUnits > 0) nextState = "ready"; // quantity commitment: allow the next distinct unit to be compiled.
    else if (sourceVerificationRow?.status === "failed") nextState = "in-progress";
    else if (workflow.state === "succeeded") nextState = "awaiting-verification";
    if (nextState !== commitment.state) {
      await db.update(programCommitments).set({ state: nextState, updatedAt: now() }).where(eq(programCommitments.id, commitment.id));
    }
  }

  const observedAt = now();
  const claims: CanonicalEvidenceInput[] = [{
    field: "program.commitment.verification.progress",
    value: { ...progress, commitmentState: nextState, boundary: PROGRAM_VERIFICATION_BOUNDARY },
    provenance: "calculated" as const,
    qualityState: progress.complete ? "verified" as const : "supported" as const,
    provider: "growth-program-verification",
    observedAt,
    evidenceIds: Array.from(new Set(programReceipts.flatMap((row) => row.evidenceClaimIds))),
    scope: { programId: commitment.programId, commitmentId: commitment.id, workflowId: workflow.id, actionId: workflow.actionId },
    note: progress.note,
  }];
  if (minted) claims.unshift({
    field: "program.commitment.verification.receipt",
    value: minted,
    provenance: "calculated" as const,
    qualityState: "verified" as const,
    provider: "growth-program-verification",
    observedAt: minted.verifiedAt,
    evidenceIds: minted.evidenceClaimIds,
    scope: { programId: minted.programId, commitmentId: minted.commitmentId, workflowId: minted.workflowId, actionId: minted.actionId, verificationReceiptId: minted.verificationReceiptId },
    note: "Immutable Program progress receipt minted from the exact independently VERIFIED canonical GrowthAction. It is not a business-outcome causality receipt.",
  });
  await persistEvidenceClaims({ workspaceId: input.workspaceId, businessId: input.businessId, scanId: `program-verification:${commitment.id}:${observedAt}`, claims });
  return { programScoped: true, progress, receipt: minted };
}

export async function reconcileProgramVerificationMeasurement(input: {
  workspaceId: string;
  businessId: string;
  verificationReceiptId: string;
  actor: string;
}) {
  await ensureRuntimeSchema();
  const source = await getDb().query.verificationReceipts.findFirst({ where: and(eq(verificationReceipts.id, input.verificationReceiptId), eq(verificationReceipts.businessId, input.businessId)) });
  if (!source) return { programScoped: false, progress: null };
  return reconcileProgramVerificationFromWorkflow({ workspaceId: input.workspaceId, businessId: input.businessId, workflowId: source.workflowId, actor: input.actor });
}

export async function loadMobileProgramVerificationState(input: {
  workspaceId: string;
  businessId: string;
  currentCommitmentId?: string;
}): Promise<MobileProgramVerificationState | null> {
  await ensureRuntimeSchema();
  const db = getDb();
  const compilationRows = await db.select().from(programGrowthActionCompilations).where(and(eq(programGrowthActionCompilations.workspaceId, input.workspaceId), eq(programGrowthActionCompilations.businessId, input.businessId))).orderBy(desc(programGrowthActionCompilations.compiledAt));
  if (!compilationRows.length) return null;
  const programId = compilationRows[0].programId;
  const commitmentRows = await db.select().from(programCommitments).where(eq(programCommitments.programId, programId));
  const receiptRows = await db.select().from(programVerificationReceipts).where(eq(programVerificationReceipts.programId, programId)).orderBy(desc(programVerificationReceipts.verifiedAt));
  const sourceIds = Array.from(new Set(receiptRows.map((row) => row.verificationReceiptId)));
  const verificationRows = sourceIds.length ? await db.select().from(verificationReceipts).where(inArray(verificationReceipts.id, sourceIds)) : [];
  const actionIds = Array.from(new Set(compilationRows.map((row) => row.actionId)));
  const workflowRows = actionIds.length ? await db.select().from(executionWorkflows).where(and(eq(executionWorkflows.businessId, input.businessId), inArray(executionWorkflows.actionId, actionIds))) : [];
  const programReceipts = receiptRows.map(programReceiptFromRow);
  const progressRows: ProgramCommitmentVerificationProgress[] = [];
  for (const row of commitmentRows) {
    const commitment = row as unknown as ProgramCommitment;
    const actionSet = new Set(compilationRows.filter((item) => item.commitmentId === commitment.id).map((item) => item.actionId));
    const progress = await progressForCommitment({
      commitment,
      programReceipts: programReceipts.filter((item) => item.commitmentId === commitment.id),
      workflows: workflowRows.filter((item) => actionSet.has(item.actionId)),
      verificationRows: verificationRows.filter((item) => actionSet.has(item.actionId)),
    });
    if (progress.state !== "not-started" || actionSet.size > 0) progressRows.push(progress);
  }
  const currentCommitmentId = input.currentCommitmentId || compilationRows[0]?.commitmentId || "";
  return {
    programId,
    currentCommitmentId,
    current: progressRows.find((row) => row.commitmentId === currentCommitmentId) || null,
    commitments: progressRows,
    recentReceipts: programReceipts.slice(0, 20),
    boundary: PROGRAM_VERIFICATION_BOUNDARY,
  };
}
