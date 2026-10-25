import type {
  GrowthMetricKey,
  RealClientClosedLoopCertification,
  RealClientClosedLoopCertificationGate,
  RealClientClosedLoopCertificationInput,
  RealClientClosedLoopCertificationStatus,
  RealClientClosedLoopStrength,
} from "./types";

export const REAL_CLIENT_CLOSED_LOOP_CERTIFICATION_VERSION = "1.0" as const;
export const REAL_CLIENT_CLOSED_LOOP_CERTIFICATION_BOUNDARY =
  "Phase 8 is an audit/certification layer over existing durable Growth OS records. It never creates a GrowthAction, grants approval, starts a workflow, performs an external mutation, fabricates an outcome, or claims causality. A loop closes only when the same real non-demo managed client can be traced through approved Program scope → canonical evidence/opportunity → exact Program-bound GrowthAction → Policy/Approval → durable execution → independent verification → Program proof → observed business outcome → a later Strategy Compiler decision.";

const requiredOutcomeEvents: Partial<Record<GrowthMetricKey, string[]>> = {
  qualified_leads: ["lead.qualified"],
  bookings: ["booking.created", "booking.completed"],
  calls: ["call.received"],
  form_submits: ["form.submitted"],
  sales: ["sale.recorded"],
  revenue: ["revenue.recorded"],
  gross_profit: ["gross_profit.recorded"],
};

const encoder = new TextEncoder();
const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer)).map((byte) => byte.toString(16).padStart(2, "0")).join("");

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().filter((key) => record[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
}

export async function realClientClosedLoopTraceHash(value: unknown) {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(stableJson(value))));
}

function gate(input: Omit<RealClientClosedLoopCertificationGate, "schemaVersion">): RealClientClosedLoopCertificationGate {
  return { schemaVersion: 1, ...input };
}

function isoMillis(value: string | null | undefined) {
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? parsed : null;
}

export function realClientPrimaryOutcomeEventTypes(metricKeys: GrowthMetricKey[]) {
  return [...new Set(metricKeys.flatMap((key) => requiredOutcomeEvents[key] || []))];
}

function statusFromGates(gates: RealClientClosedLoopCertificationGate[]): RealClientClosedLoopCertificationStatus {
  const required = gates.filter((item) => item.required);
  const firstFailure = required.find((item) => item.state === "failed");
  if (firstFailure) return "failed";
  const firstBlocked = required.find((item) => item.state === "blocked");
  if (firstBlocked) return "blocked";
  const waiting = new Set(required.filter((item) => item.state !== "passed" && item.state !== "not-applicable").map((item) => item.key));
  if (!waiting.size) return "loop-closed";
  if (waiting.has("program") || waiting.has("source-provenance") || waiting.has("evidence-baseline") || waiting.has("opportunity") || waiting.has("program-action")) return "preparing";
  if (waiting.has("approval") || waiting.has("policy-authorization")) return "awaiting-approval";
  if (waiting.has("execution")) return "awaiting-execution";
  if (waiting.has("independent-verification") || waiting.has("program-proof")) return "awaiting-verification";
  if (waiting.has("business-outcome")) return "awaiting-outcome";
  if (waiting.has("next-decision")) return "awaiting-next-decision";
  return "preparing";
}

function strengthFromInput(input: RealClientClosedLoopCertificationInput, status: RealClientClosedLoopCertificationStatus): RealClientClosedLoopStrength {
  if (status !== "loop-closed") return "incomplete";
  const postVerification = input.outcomes.filter((item) => item.eligiblePrimaryOutcome);
  if (postVerification.some((item) => item.provenance === "first-party-measured")) return "verified-outcome";
  return postVerification.length ? "supported-owner-reported-outcome" : "incomplete";
}

export async function compileRealClientClosedLoopCertification(input: RealClientClosedLoopCertificationInput): Promise<RealClientClosedLoopCertification> {
  const primaryEvents = realClientPrimaryOutcomeEventTypes(input.primaryMetricKeys);
  const outcomeCandidates = input.outcomes.filter((item) => item.eligiblePrimaryOutcome);
  const latestOutcome = [...outcomeCandidates].sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))[0] || null;
  const verificationTime = isoMillis(input.programProof?.verifiedAt);
  const nextDecisionTime = isoMillis(input.nextDecision?.createdAt);
  const outcomeTime = isoMillis(latestOutcome?.occurredAt);
  const actionApprovalRequired = Boolean(input.programAction?.approvalRequired);

  const gates: RealClientClosedLoopCertificationGate[] = [
    gate({
      key: "real-client",
      label: "Real managed client",
      required: true,
      state: input.client.isDemo ? "blocked" : input.client.lifecycleMode === "managed-client" ? "passed" : "blocked",
      detail: input.client.isDemo
        ? "Demo businesses cannot satisfy the real-client certification gate."
        : input.client.lifecycleMode === "managed-client"
          ? `Business ${input.client.businessId} is non-demo and is durably classified as a managed client.`
          : "Convert the business to managed-client lifecycle state before certifying a real closed loop.",
      evidenceIds: input.client.lifecycleRecordId ? [input.client.lifecycleRecordId] : [],
      observedAt: input.client.lifecycleUpdatedAt || null,
    }),
    gate({
      key: "program",
      label: "Active approved Growth Program",
      required: true,
      state: input.program ? (input.program.status === "active" && input.program.requiredCommitmentCount > 0 ? "passed" : "blocked") : "blocked",
      detail: input.program
        ? `${input.program.title} is ${input.program.status}; ${input.program.requiredCommitmentCount} required commitment(s) are persisted.`
        : "No persisted Growth Program exists for this business.",
      evidenceIds: input.program ? [input.program.programId] : [],
      observedAt: input.program?.updatedAt || null,
    }),
    gate({
      key: "source-provenance",
      label: "Program source provenance",
      required: true,
      state: !input.program ? "waiting" : input.program.authoritativeSourceCount > 0 && input.program.unhashedAuthoritativeSourceCount === 0 ? "passed" : "blocked",
      detail: !input.program
        ? "Program source provenance cannot be evaluated before a Growth Program exists."
        : input.program.authoritativeSourceCount === 0
          ? "No client-approved/contractual source is attached to the Program."
          : input.program.unhashedAuthoritativeSourceCount > 0
            ? `${input.program.unhashedAuthoritativeSourceCount} authoritative source(s) lack an immutable source hash.`
            : `${input.program.authoritativeSourceCount} authoritative Program source(s) retain source hashes; scope is not inferred from AI output.`,
      evidenceIds: input.program?.sourceIds || [],
      observedAt: input.program?.updatedAt || null,
    }),
    gate({
      key: "evidence-baseline",
      label: "Canonical evidence baseline",
      required: true,
      state: input.evidence.totalClaims > 0 ? "passed" : "blocked",
      detail: input.evidence.totalClaims > 0
        ? `${input.evidence.totalClaims} canonical evidence claim(s) exist (${input.evidence.firstPartyClaims} first-party/provider-measured).`
        : "Capture at least one canonical observed evidence claim before compiling opportunities.",
      evidenceIds: input.evidence.latestClaimIds,
      observedAt: input.evidence.latestObservedAt,
    }),
    gate({
      key: "economics",
      label: "Business economics context",
      required: false,
      state: input.economics.ready ? "passed" : "waiting",
      detail: input.economics.ready
        ? "Owner-reported/calculated economics context is available for conservative opportunity valuation."
        : "Economics inputs remain incomplete. Growth OS may continue the operational loop, but must keep unknown commercial values unknown rather than inventing ROI.",
      evidenceIds: input.economics.profileId ? [input.economics.profileId] : [],
      observedAt: input.economics.updatedAt,
    }),
    gate({
      key: "opportunity",
      label: "Evidence-backed opportunity decision",
      required: true,
      state: input.opportunity?.compilerRunId && input.opportunity.opportunityId ? "passed" : "waiting",
      detail: input.opportunity?.compilerRunId && input.opportunity.opportunityId
        ? `Strategy Compiler run ${input.opportunity.compilerRunId} selected opportunity ${input.opportunity.opportunityId} from canonical evidence.`
        : "Compile current evidence into at least one deterministic opportunity before Program execution binding.",
      evidenceIds: input.opportunity?.evidenceClaimIds || [],
      observedAt: input.opportunity?.createdAt || null,
    }),
    gate({
      key: "program-action",
      label: "Exact Program-bound GrowthAction",
      required: true,
      state: !input.programAction
        ? "waiting"
        : input.opportunity && (
            input.programAction.actionId !== input.opportunity.actionId
            || input.programAction.opportunityId !== input.opportunity.opportunityId
            || input.programAction.compilerRunId !== input.opportunity.compilerRunId
          )
          ? "failed"
          : "passed",
      detail: !input.programAction
        ? "No immutable Phase 6 Program → GrowthAction compilation receipt exists yet."
        : input.opportunity && (
            input.programAction.actionId !== input.opportunity.actionId
            || input.programAction.opportunityId !== input.opportunity.opportunityId
            || input.programAction.compilerRunId !== input.opportunity.compilerRunId
          )
          ? "The Program compilation no longer matches the traced Strategy Compiler opportunity/action. Recompile the exact current action rather than certifying a substituted trace."
          : `Compilation ${input.programAction.compilationId} locks action ${input.programAction.actionId} (${input.programAction.actionType}) to Program commitment ${input.programAction.commitmentId} with exact action hash ${input.programAction.actionContractHash.slice(0, 12)}….`,
      evidenceIds: input.programAction ? [input.programAction.compilationId, ...input.programAction.evidenceClaimIds] : [],
      observedAt: input.programAction?.compiledAt || null,
    }),
    gate({
      key: "approval",
      label: "Human approval when required",
      required: actionApprovalRequired,
      state: !input.programAction
        ? "waiting"
        : !actionApprovalRequired
          ? "not-applicable"
          : input.approval?.decision === "approved" && input.approval.actionId === input.programAction.actionId && input.approval.actionContractHash === input.programAction.actionContractHash
            ? "passed"
            : "waiting",
      detail: !input.programAction
        ? "Approval requirements are evaluated only after an exact Program-bound action exists."
        : !actionApprovalRequired
          ? "The exact protected action contract does not require explicit human approval; Policy remains authoritative."
          : input.approval?.decision === "approved"
            ? `Approval ${input.approval.approvalId} is bound to the exact action/hash.`
            : "This action requires human approval bound to the exact action contract hash.",
      evidenceIds: input.approval?.approvalId ? [input.approval.approvalId] : [],
      observedAt: input.approval?.updatedAt || null,
    }),
    gate({
      key: "policy-authorization",
      label: "Canonical Policy authorization",
      required: true,
      state: !input.programAction
        ? "waiting"
        : input.authorization?.actionId === input.programAction.actionId && input.authorization.actionContractHash === input.programAction.actionContractHash && !["blocked", "approval-required"].includes(input.authorization.decision)
          ? "passed"
          : input.authorization?.decision === "blocked" ? "blocked" : "waiting",
      detail: !input.programAction
        ? "Policy cannot authorize an action before the Program compilation receipt exists."
        : input.authorization
          ? `Policy run ${input.authorization.authorizationRunId} returned ${input.authorization.decision} for the exact Program-bound action hash.`
          : "No matching durable Policy authorization run exists for the exact Program-bound action.",
      evidenceIds: input.authorization?.authorizationRunId ? [input.authorization.authorizationRunId] : [],
      observedAt: input.authorization?.updatedAt || null,
    }),
    gate({
      key: "execution",
      label: "Durable execution",
      required: true,
      state: !input.programAction
        ? "waiting"
        : !input.execution
          ? "waiting"
          : input.execution.actionId !== input.programAction.actionId || input.execution.actionContractHash !== input.programAction.actionContractHash
            ? "failed"
            : input.execution.state === "succeeded" ? "passed" : ["failed", "dead-letter", "cancelled"].includes(input.execution.state) ? "failed" : "waiting",
      detail: input.execution
        ? `Workflow ${input.execution.workflowId} is ${input.execution.state}; execution state alone never completes the Program commitment.`
        : "No durable workflow execution exists for the exact Program-bound action.",
      evidenceIds: input.execution?.workflowId ? [input.execution.workflowId, ...(input.execution.executionAttemptId ? [input.execution.executionAttemptId] : [])] : [],
      observedAt: input.execution?.completedAt || input.execution?.updatedAt || null,
    }),
    gate({
      key: "independent-verification",
      label: "Independent postcondition verification",
      required: true,
      state: !input.execution || input.execution.state !== "succeeded"
        ? "waiting"
        : !input.verification
          ? "waiting"
          : input.verification.workflowId !== input.execution.workflowId
            || input.verification.actionId !== input.execution.actionId
            || input.verification.actionContractHash !== input.execution.actionContractHash
            ? "failed"
            : input.verification.status === "verified" && input.verification.observationHash ? "passed" : input.verification.status === "failed" ? "failed" : "waiting",
      detail: !input.verification
        ? "Execution must be independently re-observed by the existing Verification Engine."
        : input.execution && (input.verification.workflowId !== input.execution.workflowId || input.verification.actionId !== input.execution.actionId || input.verification.actionContractHash !== input.execution.actionContractHash)
          ? "The verification receipt does not bind to the exact executed workflow/action/hash and cannot satisfy certification."
          : `Verification receipt ${input.verification.verificationReceiptId} is ${input.verification.status}${input.verification.observationHash ? ` with observation ${input.verification.observationHash.slice(0, 12)}…` : ""}.`,
      evidenceIds: input.verification ? [input.verification.verificationReceiptId, input.verification.verificationAttemptId, ...input.verification.evidenceClaimIds].filter(Boolean) : [],
      observedAt: input.verification?.checkedAt || null,
    }),
    gate({
      key: "program-proof",
      label: "Program proof receipt",
      required: true,
      state: !input.programProof
        ? "waiting"
        : !input.programAction || !input.verification
          ? "waiting"
          : input.programProof.compilationId !== input.programAction.compilationId
            || input.programProof.commitmentId !== input.programAction.commitmentId
            || input.programProof.actionId !== input.programAction.actionId
            || input.programProof.actionContractHash !== input.programAction.actionContractHash
            || input.programProof.verificationReceiptId !== input.verification.verificationReceiptId
            ? "failed"
            : "passed",
      detail: !input.programProof
        ? "Phase 7 Program proof has not yet reconciled the verified action into Program completion/progress."
        : !input.programAction || !input.verification
          ? "Program proof exists, but the exact Program action and verification trace are not both available for cross-checking."
          : input.programProof.compilationId !== input.programAction.compilationId
            || input.programProof.commitmentId !== input.programAction.commitmentId
            || input.programProof.actionId !== input.programAction.actionId
            || input.programProof.actionContractHash !== input.programAction.actionContractHash
            || input.programProof.verificationReceiptId !== input.verification.verificationReceiptId
            ? "The Program proof receipt does not bind to the exact Phase 6 compilation/action/hash and Phase 7 verification receipt; substituted proof cannot close a real-client loop."
            : `Program proof ${input.programProof.programVerificationReceiptId} binds commitment ${input.programProof.commitmentId} to independently verified action ${input.programProof.actionId}.`,
      evidenceIds: input.programProof ? [input.programProof.programVerificationReceiptId, input.programProof.verificationReceiptId, ...input.programProof.evidenceClaimIds] : [],
      observedAt: input.programProof?.verifiedAt || null,
    }),
    gate({
      key: "business-outcome",
      label: "Observed primary business outcome",
      required: true,
      state: !input.programProof
        ? "waiting"
        : outcomeCandidates.length > 0 ? "passed" : "waiting",
      detail: !input.programProof
        ? "Outcome measurement begins after independently verified operational change."
        : outcomeCandidates.length
          ? `${outcomeCandidates.length} active post-verification outcome receipt(s) match primary metric event(s) ${primaryEvents.join(", ") || "defined by the Program"}. ${outcomeCandidates.some((item) => item.provenance === "first-party-measured") ? "At least one is first-party measured." : "Current proof is owner-reported and remains lower-confidence than direct first-party measurement."}`
          : `No post-verification outcome receipt yet matches the Program primary metric(s) ${input.primaryMetricKeys.join(", ")}. Record actual lead/booking/call/sale/revenue/profit evidence; do not substitute rankings or impressions.`,
      evidenceIds: outcomeCandidates.map((item) => item.receiptId),
      observedAt: latestOutcome?.occurredAt || null,
    }),
    gate({
      key: "next-decision",
      label: "Next decision after outcome",
      required: true,
      state: !latestOutcome
        ? "waiting"
        : input.nextDecision && nextDecisionTime !== null && outcomeTime !== null && nextDecisionTime > outcomeTime ? "passed" : "waiting",
      detail: !latestOutcome
        ? "A new decision is meaningful only after an actual primary business outcome is observed."
        : input.nextDecision && nextDecisionTime !== null && outcomeTime !== null && nextDecisionTime > outcomeTime
          ? `Strategy Compiler run ${input.nextDecision.compilerRunId} was created after the latest outcome receipt and selected ${input.nextDecision.nextBestActionId || "no action"}; this is a new evidence-informed decision, not a lifecycle timestamp refresh.`
          : "Recompile the Strategy Compiler after the latest observed outcome so the next action/no-action decision uses the new evidence state.",
      evidenceIds: input.nextDecision ? [input.nextDecision.compilerRunId, ...input.nextDecision.evidenceClaimIds] : [],
      observedAt: input.nextDecision?.createdAt || null,
    }),
  ];

  const status = statusFromGates(gates);
  const strength = strengthFromInput(input, status);
  const requiredPassed = gates.filter((item) => item.required && (item.state === "passed" || item.state === "not-applicable")).length;
  const requiredTotal = gates.filter((item) => item.required).length;
  const nextGate = gates.find((item) => item.required && item.state !== "passed" && item.state !== "not-applicable") || null;
  const trace = {
    businessId: input.client.businessId,
    programId: input.program?.programId || "",
    compilerRunId: input.opportunity?.compilerRunId || "",
    opportunityId: input.opportunity?.opportunityId || "",
    compilationId: input.programAction?.compilationId || "",
    actionId: input.programAction?.actionId || "",
    actionContractHash: input.programAction?.actionContractHash || "",
    approvalId: input.approval?.approvalId || "",
    authorizationRunId: input.authorization?.authorizationRunId || "",
    workflowId: input.execution?.workflowId || "",
    executionAttemptId: input.execution?.executionAttemptId || "",
    verificationReceiptId: input.verification?.verificationReceiptId || "",
    verificationAttemptId: input.verification?.verificationAttemptId || "",
    verificationObservationHash: input.verification?.observationHash || "",
    programVerificationReceiptId: input.programProof?.programVerificationReceiptId || "",
    outcomeReceiptIds: outcomeCandidates.map((item) => item.receiptId).sort(),
    latestOutcomeOccurredAt: latestOutcome?.occurredAt || "",
    nextDecisionRunId: input.nextDecision?.compilerRunId || "",
    nextDecisionCreatedAt: input.nextDecision?.createdAt || "",
  };
  const traceHash = await realClientClosedLoopTraceHash({ version: REAL_CLIENT_CLOSED_LOOP_CERTIFICATION_VERSION, trace, gates: gates.map(({ key, state, required, evidenceIds, observedAt }) => ({ key, state, required, evidenceIds, observedAt })) });

  if (verificationTime !== null && outcomeCandidates.some((item) => (isoMillis(item.occurredAt) || 0) < verificationTime)) {
    throw new Error("Phase 8 invariant violation: an outcome classified as post-verification occurred before the Program proof timestamp.");
  }

  return {
    schemaVersion: 1,
    engineVersion: REAL_CLIENT_CLOSED_LOOP_CERTIFICATION_VERSION,
    workspaceId: input.workspaceId,
    businessId: input.client.businessId,
    programId: input.program?.programId || "",
    status,
    strength,
    requiredPassed,
    requiredTotal,
    progressPercent: requiredTotal ? Math.round((requiredPassed / requiredTotal) * 100) : 0,
    nextGateKey: nextGate?.key || null,
    nextGateLabel: nextGate?.label || null,
    primaryMetricKeys: input.primaryMetricKeys,
    expectedPrimaryOutcomeEventTypes: primaryEvents,
    gates,
    trace,
    traceHash,
    compiledAt: input.compiledAt,
    rules: {
      realNonDemoManagedClientRequired: true,
      approvedProgramScopeRequired: true,
      exactProgramBoundGrowthActionRequired: true,
      policyAndApprovalCannotBeBypassed: true,
      durableExecutionRequired: true,
      independentVerificationRequired: true,
      workflowSuccessIsNotProgramCompletion: true,
      primaryBusinessOutcomeRequired: true,
      seoDiagnosticsCannotSubstituteForBusinessOutcome: true,
      nextDecisionMustBeCreatedAfterOutcome: true,
      outcomeObservationDoesNotProveCausality: true,
      certificationCannotExecute: true,
    },
    boundary: REAL_CLIENT_CLOSED_LOOP_CERTIFICATION_BOUNDARY,
  };
}

export function assertRealClientClosedLoopCertificationSafety(certification: RealClientClosedLoopCertification) {
  if (!certification.rules.certificationCannotExecute) throw new Error("Phase 8 certification must remain non-executing.");
  if (!certification.rules.independentVerificationRequired) throw new Error("Phase 8 may not weaken independent verification.");
  if (!certification.rules.seoDiagnosticsCannotSubstituteForBusinessOutcome) throw new Error("SEO diagnostics may not satisfy the Phase 8 business-outcome gate.");
  if (certification.status === "loop-closed") {
    const required = certification.gates.filter((item) => item.required);
    if (required.some((item) => item.state !== "passed" && item.state !== "not-applicable")) throw new Error("A closed loop cannot contain an unresolved required gate.");
    if (!certification.trace.programVerificationReceiptId || !certification.trace.verificationObservationHash || !certification.trace.outcomeReceiptIds.length || !certification.trace.nextDecisionRunId) {
      throw new Error("A closed loop requires Program proof, independent observation, business outcome and a later next decision.");
    }
  }
  return certification;
}
