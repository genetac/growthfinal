import type { CanonicalEvidenceInput } from "./canonical-evidence";
import type { MonitoringChange } from "./monitoring-engine";

export const CONTINUOUS_AUTOPILOT_VERSION = "9.57" as const;
export const CONTINUOUS_AUTOPILOT_BOUNDARY =
  "Continuous Autopilot reacts only to persisted monitoring changes. It may recompile strategy, refresh connector capability, reevaluate deterministic policy, and dispatch an already-authorized immutable Growth Action. It never creates approval, weakens policy, invents economics, or treats monitoring drift as causal proof.";

export type AutopilotDecision =
  | "observe-only"
  | "no-material-change"
  | "recompile"
  | "policy-only";

export type AutopilotExecutionDisposition =
  | "not-requested"
  | "await-approval"
  | "manual-only"
  | "blocked"
  | "dispatch-approved"
  | "dispatch-automatic";

export function planContinuousAutopilot(input: {
  enabled: boolean;
  changes: MonitoringChange[];
}) {
  const strategyChanges = input.changes.filter((change) => change.requiresStrategyRecompile);
  const policyChanges = input.changes.filter((change) => change.requiresPolicyReevaluation);
  const material = input.changes.filter((change) =>
    change.requiresStrategyRecompile ||
    change.requiresPolicyReevaluation ||
    change.invalidatesVerification ||
    ["critical", "high"].includes(change.severity),
  );
  const decision: AutopilotDecision = !input.enabled
    ? "observe-only"
    : strategyChanges.length
      ? "recompile"
      : policyChanges.length
        ? "policy-only"
        : "no-material-change";
  return {
    schemaVersion: 1 as const,
    engineVersion: CONTINUOUS_AUTOPILOT_VERSION,
    enabled: input.enabled,
    decision,
    shouldRecompileStrategy: input.enabled && strategyChanges.length > 0,
    shouldRefreshConnectors: input.enabled && (strategyChanges.length > 0 || policyChanges.some((change) => change.source === "connectors")),
    shouldReevaluatePolicy: input.enabled && (strategyChanges.length > 0 || policyChanges.length > 0),
    materialChangeIds: material.map((change) => change.id),
    strategyChangeIds: strategyChanges.map((change) => change.id),
    policyChangeIds: policyChanges.map((change) => change.id),
    boundary: CONTINUOUS_AUTOPILOT_BOUNDARY,
  };
}

export function executionDispositionFromPolicy(input: {
  policyDecision: string;
  approvalId?: string;
  autonomyLevel?: number;
}): AutopilotExecutionDisposition {
  if (input.policyDecision === "automatic-eligible" && Number(input.autonomyLevel || 0) >= 4) {
    return "dispatch-automatic";
  }
  if (input.policyDecision === "eligible-after-approval" && String(input.approvalId || "").trim()) {
    return "dispatch-approved";
  }
  if (input.policyDecision === "approval-required") return "await-approval";
  if (input.policyDecision === "manual-only") return "manual-only";
  if (input.policyDecision === "blocked") return "blocked";
  return "not-requested";
}


export function continuousAutopilotEvidenceClaim(input: {
  runId: string;
  monitoringRunId: string;
  status: string;
  decision: string;
  priorNextBestActionId: string;
  currentNextBestActionId: string;
  strategyCompilerRunId: string;
  connectorRunId: string;
  policyRunId: string;
  policyDecision: string;
  executionDisposition: string;
  workflowId: string;
  dispatchId: string;
  steps: unknown[];
  note: string;
  observedAt: string;
  evidenceIds?: string[];
}): CanonicalEvidenceInput {
  return {
    field: "monitoring.autopilot",
    value: {
      schemaVersion: 1,
      engineVersion: CONTINUOUS_AUTOPILOT_VERSION,
      runId: input.runId,
      monitoringRunId: input.monitoringRunId,
      status: input.status,
      decision: input.decision,
      priorNextBestActionId: input.priorNextBestActionId,
      currentNextBestActionId: input.currentNextBestActionId,
      strategyCompilerRunId: input.strategyCompilerRunId,
      connectorRunId: input.connectorRunId,
      policyRunId: input.policyRunId,
      policyDecision: input.policyDecision,
      executionDisposition: input.executionDisposition,
      workflowId: input.workflowId,
      dispatchId: input.dispatchId,
      steps: input.steps,
      note: input.note,
      boundary: CONTINUOUS_AUTOPILOT_BOUNDARY,
    },
    provenance: "calculated",
    qualityState: "verified",
    provider: "growth-os-continuous-autopilot",
    observedAt: input.observedAt,
    scope: { monitoringRunId: input.monitoringRunId },
    evidenceIds: input.evidenceIds || [],
    note: input.note,
  };
}
