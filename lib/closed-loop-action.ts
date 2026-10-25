import type { CanonicalEvidenceInput } from "./canonical-evidence";

export const CLOSED_LOOP_ACTION_VERSION = "9.34" as const;
export const GOVERNED_ROLLBACK_VERSION = "9.35" as const;
export const CLOSED_LOOP_ACTION_BOUNDARY =
  "v9.34 locks an exact implementation payload, connector, cost, rollback contract, verification plan and outcome-measurement plan into the canonical GrowthAction. Execution authorization remains deterministic, implementation verification remains independent from the executor, and later metric movement is reported as observed-after rather than caused-by.";
export const GOVERNED_ROLLBACK_BOUNDARY =
  "v9.35 represents rollback as a separate protected GrowthAction. The source workflow, deployed release, restore target and connector are immutable inputs; rollback needs its own hash-bound human approval, idempotent execution and independent postcondition verification before the source workflow becomes rolled-back.";

export type LockedActionImplementation = {
  schemaVersion: 1;
  kind: string;
  [key: string]: unknown;
};

export type ActionCostContract = {
  amount: number | null;
  currency: string;
  providerCost: number | null;
  basis: string;
};

export type ActionMeasurementPlan = {
  schemaVersion: 1;
  method: string;
  metricNames: string[];
  primaryMetric: string;
  baselineWindowDays: number;
  outcomeWindowDays: number;
  minimumObservedEvents: number;
  source: string;
  causality: string;
};

export type ManagedSiteReleaseState = {
  releaseId: string;
  managedSiteId: string;
  websiteRevisionId: string;
  releaseNumber: number;
  status: "prepared" | "approved" | "failed" | "active" | "superseded" | "rolled_back";
  publicPath: string;
  previousActiveReleaseId: string;
  approvedBy: string;
  approvedAt: string | null;
  activatedAt: string | null;
  rollbackOfReleaseId: string;
};

export type ManagedRollbackReleaseRef = {
  id: string;
  websiteRevisionId: string;
  rollbackOfReleaseId?: string | null;
};

export type ManagedRollbackReadiness = {
  ready: boolean;
  idempotentReplay: boolean;
  sourceReleaseId: string;
  targetReleaseId: string;
  activeReleaseId: string;
  blocker: string;
};

export function managedSiteReleaseStateClaim(
  value: ManagedSiteReleaseState,
  observedAt: string,
): CanonicalEvidenceInput {
  return {
    field: "managed-site.release.state",
    value,
    provenance: "first-party-measured",
    qualityState: "verified",
    provider: "growth-os-managed-site-state",
    observedAt,
    scope: { releaseId: value.releaseId },
    confidenceComponents: {
      sourceTrust: 1,
      recency: 1,
      entityMatch: 1,
      agreement: 1,
      coverage: 1,
    },
    note:
      "Fresh Growth OS managed-site state. Approval records the exact immutable release; activation and rollback remain separate governed operations.",
  };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function cleanReference(value: unknown) {
  return String(value ?? "").trim().slice(0, 1_000);
}

export function evaluateManagedRollbackReadiness(input: {
  implementation: Record<string, unknown>;
  activeReleaseId: string;
  releases: ManagedRollbackReleaseRef[];
}): ManagedRollbackReadiness {
  const implementation = record(input.implementation);
  const sourceReleaseId = cleanReference(implementation.sourceReleaseId);
  const targetReleaseId = cleanReference(implementation.targetReleaseId);
  const activeReleaseId = cleanReference(input.activeReleaseId);
  const releases = Array.isArray(input.releases) ? input.releases : [];
  const source = releases.find((item) => item.id === sourceReleaseId);
  const target = releases.find((item) => item.id === targetReleaseId);
  const active = releases.find((item) => item.id === activeReleaseId);
  const base = {
    sourceReleaseId,
    targetReleaseId,
    activeReleaseId,
  };
  if (
    implementation.kind !== "managed-site-release-rollback" ||
    !sourceReleaseId ||
    !targetReleaseId
  ) {
    return {
      ...base,
      ready: false,
      idempotentReplay: false,
      blocker:
        "The protected rollback action does not lock both sourceReleaseId and targetReleaseId.",
    };
  }
  if (!source || !target) {
    return {
      ...base,
      ready: false,
      idempotentReplay: false,
      blocker: !source
        ? "The locked source release no longer exists in this business release history."
        : "The locked rollback target no longer exists in this business release history.",
    };
  }
  if (sourceReleaseId === targetReleaseId) {
    return {
      ...base,
      ready: false,
      idempotentReplay: false,
      blocker: "The source and rollback target releases must be different.",
    };
  }
  if (activeReleaseId === sourceReleaseId) {
    return {
      ...base,
      ready: true,
      idempotentReplay: false,
      blocker: "",
    };
  }
  if (
    active &&
    active.websiteRevisionId === target.websiteRevisionId &&
    cleanReference(active.rollbackOfReleaseId) === sourceReleaseId
  ) {
    return {
      ...base,
      ready: true,
      idempotentReplay: true,
      blocker: "",
    };
  }
  return {
    ...base,
    ready: false,
    idempotentReplay: false,
    blocker:
      "The locked source release is no longer active, and the active release is not the idempotent result of this exact rollback contract.",
  };
}

export function deriveLockedExecutionInput(input: {
  actionType: string;
  implementation: Record<string, unknown>;
  callerInput?: Record<string, unknown>;
}) {
  const callerInput = { ...(input.callerInput || {}) };
  const implementation = record(input.implementation);
  if (
    input.actionType === "website.release.activate" &&
    implementation.kind === "managed-site-release-activation"
  ) {
    const releaseId = cleanReference(implementation.releaseId);
    if (!releaseId) {
      throw new Error(
        "The locked managed-site activation contract is missing its releaseId.",
      );
    }
    if (
      callerInput.releaseId !== undefined &&
      cleanReference(callerInput.releaseId) !== releaseId
    ) {
      throw new Error(
        "Execution input cannot replace the releaseId locked into the approved GrowthAction contract.",
      );
    }
    return { ...callerInput, releaseId };
  }
  if (
    input.actionType === "website.release.rollback" &&
    implementation.kind === "managed-site-release-rollback"
  ) {
    const sourceWorkflowId = cleanReference(implementation.sourceWorkflowId);
    const sourceActionId = cleanReference(implementation.sourceActionId);
    const sourceActionContractHash = cleanReference(
      implementation.sourceActionContractHash,
    );
    const sourceReleaseId = cleanReference(implementation.sourceReleaseId);
    const targetReleaseId = cleanReference(implementation.targetReleaseId);
    const targetWebsiteRevisionId = cleanReference(
      implementation.targetWebsiteRevisionId,
    );
    if (!sourceWorkflowId || !sourceActionId || !sourceReleaseId || !targetReleaseId) {
      throw new Error(
        "The locked managed-site rollback contract is missing its source workflow/action or source/target release identity.",
      );
    }
    for (const [key, lockedValue] of [
      ["sourceWorkflowId", sourceWorkflowId],
      ["sourceActionId", sourceActionId],
      ["sourceActionContractHash", sourceActionContractHash],
      ["sourceReleaseId", sourceReleaseId],
      ["targetReleaseId", targetReleaseId],
      ["targetWebsiteRevisionId", targetWebsiteRevisionId],
    ] as const) {
      if (!lockedValue) continue;
      if (
        callerInput[key] !== undefined &&
        cleanReference(callerInput[key]) !== lockedValue
      ) {
        throw new Error(
          `Execution input cannot replace the ${key} locked into the approved rollback GrowthAction contract.`,
        );
      }
    }
    return {
      ...callerInput,
      sourceWorkflowId,
      sourceActionId,
      ...(sourceActionContractHash ? { sourceActionContractHash } : {}),
      sourceReleaseId,
      targetReleaseId,
      ...(targetWebsiteRevisionId ? { targetWebsiteRevisionId } : {}),
    };
  }
  return callerInput;
}

const DAY_MS = 86_400_000;

function finiteDayCount(value: unknown, fallback: number) {
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.max(1, Math.min(365, Math.round(number)))
    : fallback;
}

function validDate(value: unknown) {
  const timestamp = Date.parse(String(value || ""));
  if (!Number.isFinite(timestamp)) {
    throw new Error("A valid workflow completion time is required to schedule outcome measurement.");
  }
  return timestamp;
}

export function scheduleOutcomeMeasurement(
  planValue: Record<string, unknown>,
  workflowCompletedAt: string,
) {
  const plan = record(planValue);
  if (String(plan.method || "") !== "privacy-analytics-window-comparison") {
    return {
      status: "not-applicable" as const,
      ...plan,
      boundary: CLOSED_LOOP_ACTION_BOUNDARY,
    };
  }
  const completedAt = validDate(workflowCompletedAt);
  const baselineWindowDays = finiteDayCount(plan.baselineWindowDays, 14);
  const outcomeWindowDays = finiteDayCount(plan.outcomeWindowDays, 14);
  const baselineStart = new Date(completedAt - baselineWindowDays * DAY_MS).toISOString();
  const baselineEnd = new Date(completedAt).toISOString();
  const outcomeStart = baselineEnd;
  const outcomeEnd = new Date(completedAt + outcomeWindowDays * DAY_MS).toISOString();
  return {
    ...plan,
    baselineWindowDays,
    outcomeWindowDays,
    baselineWindow: { start: baselineStart, end: baselineEnd },
    outcomeWindow: { start: outcomeStart, end: outcomeEnd },
    earliestMeasureAt: outcomeEnd,
    status: "collecting" as const,
    boundary: CLOSED_LOOP_ACTION_BOUNDARY,
  };
}

type AnalyticsEvent = { eventName: string; occurredAt: string };

function metricNames(value: unknown) {
  const names = Array.isArray(value)
    ? value.map((item) => String(item || "").trim()).filter(Boolean)
    : [];
  return [...new Set(names)].slice(0, 20);
}

function countMetrics(
  events: AnalyticsEvent[],
  names: string[],
  start: number,
  end: number,
) {
  const counts = Object.fromEntries(names.map((name) => [name, 0])) as Record<
    string,
    number
  >;
  for (const event of events) {
    const occurredAt = Date.parse(event.occurredAt);
    if (
      !Number.isFinite(occurredAt) ||
      occurredAt < start ||
      occurredAt >= end ||
      counts[event.eventName] === undefined
    ) {
      continue;
    }
    counts[event.eventName] += 1;
  }
  return counts;
}

export function evaluateOutcomeMeasurement(input: {
  scheduledMeasurement: Record<string, unknown>;
  events: AnalyticsEvent[];
  observedAt?: string;
}) {
  const measurement = record(input.scheduledMeasurement);
  const observedAt = input.observedAt || new Date().toISOString();
  if (String(measurement.method || "") !== "privacy-analytics-window-comparison") {
    return { ...measurement, status: "not-applicable", observedAt };
  }
  const earliest = validDate(measurement.earliestMeasureAt);
  const observedTimestamp = validDate(observedAt);
  if (observedTimestamp < earliest) {
    return {
      ...measurement,
      status: "collecting",
      observedAt,
      remainingMs: earliest - observedTimestamp,
      note: "The defined outcome window is still collecting data; no result is reported early.",
    };
  }
  const baselineWindow = record(measurement.baselineWindow);
  const outcomeWindow = record(measurement.outcomeWindow);
  const baselineStart = validDate(baselineWindow.start);
  const baselineEnd = validDate(baselineWindow.end);
  const outcomeStart = validDate(outcomeWindow.start);
  const outcomeEnd = validDate(outcomeWindow.end);
  const names = metricNames(measurement.metricNames);
  const baseline = countMetrics(input.events, names, baselineStart, baselineEnd);
  const outcome = countMetrics(input.events, names, outcomeStart, outcomeEnd);
  const deltas = Object.fromEntries(
    names.map((name) => [name, outcome[name] - baseline[name]]),
  );
  const observedEventCount = Object.values(baseline).reduce((sum, value) => sum + value, 0) +
    Object.values(outcome).reduce((sum, value) => sum + value, 0);
  const minimumObservedEvents = Math.max(
    1,
    Number(measurement.minimumObservedEvents) || 1,
  );
  const status =
    observedEventCount >= minimumObservedEvents
      ? "observed"
      : "insufficient-data";
  const primaryMetric = String(measurement.primaryMetric || names[0] || "");
  const primaryDelta = primaryMetric ? Number(deltas[primaryMetric] || 0) : 0;
  const direction =
    status !== "observed"
      ? "unknown"
      : primaryDelta > 0
        ? "improved"
        : primaryDelta < 0
          ? "declined"
          : "unchanged";
  return {
    ...measurement,
    status,
    observedAt,
    baseline,
    outcome,
    deltas,
    observedEventCount,
    primaryMetric,
    direction,
    attribution:
      "Metric movement was observed after deployment. This window comparison does not prove that the action caused the movement.",
    note:
      status === "observed"
        ? "The complete, equal-duration first-party analytics windows were compared."
        : `Only ${observedEventCount} relevant consented event(s) were observed; at least ${minimumObservedEvents} are required for a directional result.`,
  };
}
