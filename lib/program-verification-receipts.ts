import type {
  ProgramCommitment,
  ProgramCommitmentVerificationProgress,
  ProgramGrowthActionCompilationReceipt,
  ProgramVerificationReceipt,
} from "./types";

export const PROGRAM_VERIFICATION_VERSION = "1.7.0" as const;
export const PROGRAM_VERIFICATION_BOUNDARY =
  "A Growth Program commitment is not completed by workflow success. Current progress counts only independently verified canonical GrowthActions that still have a matching VERIFIED source receipt. Delayed business-outcome measurement remains separate and never proves causality by itself.";

function stableProgramVerificationJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableProgramVerificationJson).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().filter((key) => object[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stableProgramVerificationJson(object[key])}`).join(",")}}`;
}

async function hashProgramVerificationObject(value: unknown) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(stableProgramVerificationJson(value)));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

type WorkflowSnapshot = {
  id: string;
  businessId: string;
  actionId: string;
  actionType: string;
  actionContractHash: string;
  authorizationSnapshotHash: string;
  state: string;
  completedAt?: string | null;
};

type VerificationReceiptSnapshot = {
  id: string;
  businessId: string;
  workflowId: string;
  executionAttemptId: string;
  actionId: string;
  actionContractHash: string;
  authorizationSnapshotHash: string;
  status: string;
  measurement?: Record<string, unknown>;
  evidenceClaimIds?: string[];
  checkedAt?: string | null;
};

type VerificationAttemptSnapshot = {
  id: string;
  receiptId: string;
  workflowId: string;
  businessId: string;
  attemptNumber: number;
  status: string;
  observationHash: string;
  evidenceClaimIds?: string[];
  completedAt: string;
};

function unique<T extends string>(values: T[]): T[] {
  return Array.from(new Set(values.filter(Boolean)));
}

function normalizedMeasurementStatus(value: unknown): "not-scheduled" | "collecting" | "observed" | "insufficient-data" {
  const status = String((value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>).status : "") || "").toLowerCase();
  if (status === "collecting") return "collecting";
  if (status === "observed") return "observed";
  if (status === "insufficient-data") return "insufficient-data";
  return "not-scheduled";
}

export function assertProgramVerificationEligibility(input: {
  commitment: ProgramCommitment;
  compilation: ProgramGrowthActionCompilationReceipt;
  workflow: WorkflowSnapshot;
  verificationReceipt: VerificationReceiptSnapshot;
  verificationAttempt: VerificationAttemptSnapshot;
}) {
  const { commitment, compilation, workflow, verificationReceipt, verificationAttempt } = input;
  if (commitment.id !== compilation.commitmentId) throw new Error("Program commitment does not match the immutable Program → GrowthAction compilation.");
  if (compilation.status !== "compiled") throw new Error("Only a current compiled Program → GrowthAction receipt can accrue Program verification progress.");
  if (workflow.state !== "succeeded") throw new Error("Workflow execution must have succeeded before independent Program verification can count.");
  if (workflow.actionId !== compilation.actionId || workflow.actionType !== compilation.actionType) throw new Error("Workflow action identity does not match the Program compilation.");
  if (workflow.actionContractHash !== compilation.actionContractHash) throw new Error("Workflow action hash does not match the Program compilation.");
  if (verificationReceipt.status !== "verified") throw new Error("Program progress requires an independently VERIFIED source receipt.");
  if (verificationReceipt.workflowId !== workflow.id || verificationReceipt.actionId !== workflow.actionId) throw new Error("Verification receipt does not match the executed Program-scoped workflow/action.");
  if (verificationReceipt.actionContractHash !== workflow.actionContractHash) throw new Error("Verification receipt action hash does not match the executed Program action.");
  if (verificationReceipt.authorizationSnapshotHash !== workflow.authorizationSnapshotHash) throw new Error("Verification receipt authorization hash does not match the executed workflow.");
  if (verificationAttempt.status !== "verified") throw new Error("The latest verification attempt must be VERIFIED before Program progress can count.");
  if (verificationAttempt.receiptId !== verificationReceipt.id || verificationAttempt.workflowId !== workflow.id) throw new Error("Verification attempt does not belong to the exact source receipt/workflow.");
  if (!verificationAttempt.observationHash) throw new Error("Verified Program progress requires an immutable observation hash.");
}

export async function compileProgramVerificationReceipt(input: {
  workspaceId: string;
  actor: string;
  commitment: ProgramCommitment;
  compilation: ProgramGrowthActionCompilationReceipt;
  workflow: WorkflowSnapshot;
  verificationReceipt: VerificationReceiptSnapshot;
  verificationAttempt: VerificationAttemptSnapshot;
  verifiedAt?: string;
}): Promise<ProgramVerificationReceipt> {
  assertProgramVerificationEligibility(input);
  const verifiedAt = input.verifiedAt || input.verificationAttempt.completedAt || input.verificationReceipt.checkedAt || new Date().toISOString();
  const evidenceClaimIds = unique([
    ...input.compilation.evidenceClaimIds,
    ...(input.verificationReceipt.evidenceClaimIds || []),
    ...(input.verificationAttempt.evidenceClaimIds || []),
  ]);
  const base = {
    schemaVersion: 1 as const,
    workspaceId: input.workspaceId,
    businessId: input.compilation.businessId,
    programId: input.compilation.programId,
    commitmentId: input.commitment.id,
    compilationId: input.compilation.id,
    opportunityId: input.compilation.opportunityId,
    compilerRunId: input.compilation.compilerRunId,
    workflowId: input.workflow.id,
    executionAttemptId: input.verificationReceipt.executionAttemptId,
    actionId: input.workflow.actionId,
    actionType: input.workflow.actionType,
    actionContractHash: input.workflow.actionContractHash,
    bindingHash: input.compilation.bindingHash,
    verificationReceiptId: input.verificationReceipt.id,
    verificationAttemptId: input.verificationAttempt.id,
    verificationObservationHash: input.verificationAttempt.observationHash,
    verifiedUnits: 1,
    evidenceClaimIds,
    measurementSnapshot: input.verificationReceipt.measurement || {},
    verifiedBy: input.actor,
    verifiedAt,
    boundary: PROGRAM_VERIFICATION_BOUNDARY,
  };
  const receiptHash = await hashProgramVerificationObject(base);
  return {
    ...base,
    id: `program-verification:${input.compilation.id}:${input.workflow.actionId}`,
    receiptHash,
  };
}

export function computeProgramCommitmentVerificationProgress(input: {
  commitment: ProgramCommitment;
  receipts: ProgramVerificationReceipt[];
  currentVerificationReceipts: Array<{
    id: string;
    actionId: string;
    actionContractHash: string;
    status: string;
    measurement?: Record<string, unknown>;
    checkedAt?: string | null;
  }>;
  workflowSucceededWithoutVerifiedReceipt?: boolean;
  currentVerificationFailed?: boolean;
}): ProgramCommitmentVerificationProgress {
  const currentById = new Map(input.currentVerificationReceipts.map((row) => [row.id, row]));
  const currentValid = new Map<string, ProgramVerificationReceipt>();
  let regressionDetected = false;

  for (const receipt of input.receipts) {
    const current = currentById.get(receipt.verificationReceiptId);
    const valid = Boolean(
      current &&
      current.status === "verified" &&
      current.actionId === receipt.actionId &&
      current.actionContractHash === receipt.actionContractHash,
    );
    if (!valid) {
      regressionDetected = true;
      continue;
    }
    // One exact canonical action can satisfy at most one unit even if verification is rerun.
    const previous = currentValid.get(receipt.actionId);
    if (!previous || Date.parse(receipt.verifiedAt) > Date.parse(previous.verifiedAt)) currentValid.set(receipt.actionId, receipt);
  }

  const active = Array.from(currentValid.values());
  const requiredUnits = Math.max(1, Number(input.commitment.minimumQuantity || 1));
  const verifiedUnits = active.reduce((sum, row) => sum + Math.max(0, Number(row.verifiedUnits || 0)), 0);
  const complete = verifiedUnits >= requiredUnits;
  const statuses = unique(active.map((row) => normalizedMeasurementStatus(currentById.get(row.verificationReceiptId)?.measurement || row.measurementSnapshot)));
  const measurementStatus = statuses.length === 0 ? "not-scheduled" : statuses.length === 1 ? statuses[0] : "mixed";

  let state: ProgramCommitmentVerificationProgress["state"] = "not-started";
  if (regressionDetected && !complete) state = "verification-regressed";
  else if (input.currentVerificationFailed && !complete) state = "verification-failed";
  else if (complete) state = "verified-complete";
  else if (verifiedUnits > 0) state = "partially-verified";
  else if (input.workflowSucceededWithoutVerifiedReceipt) state = "awaiting-verification";

  const latestVerifiedAt = active.length
    ? active.map((row) => row.verifiedAt).sort((a, b) => Date.parse(b) - Date.parse(a))[0]
    : null;

  return {
    schemaVersion: 1,
    programId: input.commitment.programId,
    businessId: input.commitment.businessId,
    commitmentId: input.commitment.id,
    commitmentTitle: input.commitment.title,
    verificationPolicy: input.commitment.verificationPolicy,
    requiredUnits,
    verifiedUnits,
    remainingUnits: Math.max(0, requiredUnits - verifiedUnits),
    complete,
    state,
    activeVerifiedActionIds: active.map((row) => row.actionId),
    programVerificationReceiptIds: active.map((row) => row.id),
    sourceVerificationReceiptIds: active.map((row) => row.verificationReceiptId),
    measurement: {
      status: measurementStatus,
      outcomeMeasurementIsSeparateFromCompletion: true,
      sourceVerificationReceiptIds: active.map((row) => row.verificationReceiptId),
    },
    latestVerifiedAt,
    regressionDetected,
    note: complete
      ? `Independent verification currently proves ${verifiedUnits}/${requiredUnits} required unit(s). The Program deliverable is complete; later outcome movement is measured separately.`
      : verifiedUnits > 0
        ? `Independent verification currently proves ${verifiedUnits}/${requiredUnits} required unit(s). More distinct verified canonical actions are required.`
        : input.workflowSucceededWithoutVerifiedReceipt
          ? "Execution succeeded, but the Program commitment remains incomplete until an independent verification receipt proves the postcondition."
          : "No current independently verified canonical action counts toward this Program commitment yet.",
    rules: {
      workflowSuccessIsNotCompletion: true,
      independentVerificationRequired: true,
      distinctCanonicalActionCountsOnce: true,
      quantityCommitmentsNeedEnoughVerifiedUnits: true,
      regressedVerificationRemovesCurrentProgress: true,
      outcomeMeasurementDoesNotImplyCausality: true,
    },
  };
}

export function assertProgramVerificationSafety(progress: ProgramCommitmentVerificationProgress) {
  if (!progress.rules.workflowSuccessIsNotCompletion) throw new Error("Workflow success must never equal Program completion.");
  if (!progress.rules.independentVerificationRequired) throw new Error("Independent verification must remain mandatory for Program completion.");
  if (!progress.rules.regressedVerificationRemovesCurrentProgress) throw new Error("Regressed verification must remove current Program progress.");
  if (!progress.rules.outcomeMeasurementDoesNotImplyCausality) throw new Error("Outcome measurement must not be treated as causal proof.");
}
