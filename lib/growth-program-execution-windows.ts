import { GROWTH_METRIC_CATALOG } from "./growth-program.ts";
import type {
  DynamicProgramExecutionPlan,
  GrowthMetricKey,
  GrowthProgramBundle,
  ProgramConstraint,
  ProgramExecutionPriorityTrace,
  ProgramExecutionReadiness,
  ProgramExecutionWindowItem,
  ProgramExecutionWindowKey,
  ProgramObservedOpportunitySignal,
} from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

const WINDOW_ORDER: ProgramExecutionWindowKey[] = [
  "now",
  "next-7-days",
  "next-14-days",
  "next-30-days",
  "later",
  "blocked",
  "completed",
];

const WINDOW_LABELS: Record<ProgramExecutionWindowKey, string> = {
  now: "Now / Today",
  "next-7-days": "Next 7 days",
  "next-14-days": "Next 14 days",
  "next-30-days": "Next 30 days",
  later: "Later",
  blocked: "Blocked",
  completed: "Completed",
};

const metricRoleByKey = new Map(GROWTH_METRIC_CATALOG.map((metric) => [metric.key, metric.role]));

function parseJsonArray<T>(value: string): T[] {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function parseTimestamp(value: string | null): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

function isoOrNull(time: number | null): string | null {
  return time == null ? null : new Date(time).toISOString();
}

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value));
}

function windowForTimestamp(time: number | null, now: number): ProgramExecutionWindowKey | null {
  if (time == null) return null;
  const delta = time - now;
  if (delta <= DAY_MS) return "now";
  if (delta <= 7 * DAY_MS) return "next-7-days";
  if (delta <= 14 * DAY_MS) return "next-14-days";
  if (delta <= 30 * DAY_MS) return "next-30-days";
  return "later";
}

function forecastWindowForScore(score: number, waitingDependency: boolean): ProgramExecutionWindowKey {
  if (score >= 80) return waitingDependency ? "next-7-days" : "now";
  if (score >= 65) return "next-7-days";
  if (score >= 50) return "next-14-days";
  if (score >= 35) return "next-30-days";
  return "later";
}

function operationalWindowIndex(window: ProgramExecutionWindowKey): number {
  switch (window) {
    case "now": return 0;
    case "next-7-days": return 1;
    case "next-14-days": return 2;
    case "next-30-days": return 3;
    case "later": return 4;
    default: return 4;
  }
}

function windowAtLeast(
  current: ProgramExecutionWindowKey,
  minimum: ProgramExecutionWindowKey,
): ProgramExecutionWindowKey {
  return operationalWindowIndex(current) >= operationalWindowIndex(minimum) ? current : minimum;
}

function commitmentTimingAnchor(commitment: GrowthProgramBundle["commitments"][number], now: number): number | null {
  const earliest = parseTimestamp(commitment.earliestStartAt);
  const preferred =
    parseTimestamp(commitment.targetStartAt)
    ?? parseTimestamp(commitment.targetEndAt)
    ?? parseTimestamp(commitment.deadlineAt);

  if (earliest != null && preferred != null) return Math.max(earliest, preferred);
  return earliest ?? preferred ?? null;
}

function urgencyWeight(commitment: GrowthProgramBundle["commitments"][number], now: number): number {
  const deadline = parseTimestamp(commitment.deadlineAt);
  const target = parseTimestamp(commitment.targetEndAt) ?? parseTimestamp(commitment.targetStartAt);
  const anchor = deadline ?? target;
  if (anchor == null) return 0;
  const days = (anchor - now) / DAY_MS;
  if (days <= 0) return 15;
  if (days <= 1) return 13;
  if (days <= 7) return 10;
  if (days <= 14) return 6;
  if (days <= 30) return 3;
  return 0;
}

function directConstraintsForCommitment(
  bundle: GrowthProgramBundle,
  commitmentId: string,
  workstream: string,
): ProgramConstraint[] {
  return bundle.constraints.filter((constraint) => {
    if (constraint.state !== "active") return false;
    const commitmentIds = parseJsonArray<string>(constraint.blocksCommitmentIdsJson);
    const workstreams = parseJsonArray<string>(constraint.blocksWorkstreamsJson);
    return commitmentIds.includes(commitmentId) || workstreams.includes(workstream);
  });
}

function projectedUnblockAt(constraints: ProgramConstraint[]): number | null {
  if (constraints.length === 0) return null;
  const values = constraints.map((constraint) => parseTimestamp(constraint.expectedResolutionAt));
  if (values.some((value) => value == null)) return null;
  return Math.max(...(values as number[]));
}

function validateObservedOpportunitySignals(
  bundle: GrowthProgramBundle,
  signals: ProgramObservedOpportunitySignal[],
  now: number,
): Map<string, ProgramObservedOpportunitySignal> {
  const commitmentIds = new Set(bundle.commitments.map((commitment) => commitment.id));
  const map = new Map<string, ProgramObservedOpportunitySignal>();

  for (const signal of signals) {
    if (!commitmentIds.has(signal.commitmentId)) {
      throw new Error(`Observed opportunity references unknown commitment: ${signal.commitmentId}`);
    }
    if (!Number.isFinite(signal.score) || signal.score < 0 || signal.score > 100) {
      throw new Error(`Observed opportunity score must be between 0 and 100: ${signal.commitmentId}`);
    }
    if (!signal.evidenceClaimIds.length) {
      throw new Error(`Observed opportunity requires evidence claim references: ${signal.commitmentId}`);
    }
    const observedAt = Date.parse(signal.observedAt);
    if (!Number.isFinite(observedAt) || observedAt > now) {
      throw new Error(`Observed opportunity has invalid/future observedAt: ${signal.commitmentId}`);
    }
    const current = map.get(signal.commitmentId);
    if (!current || Date.parse(signal.observedAt) > Date.parse(current.observedAt)) {
      map.set(signal.commitmentId, signal);
    }
  }

  return map;
}

function priorityTrace(input: {
  bundle: GrowthProgramBundle;
  commitment: GrowthProgramBundle["commitments"][number];
  dependentCount: number;
  now: number;
  opportunitySignal?: ProgramObservedOpportunitySignal;
  riskConstraints: ProgramConstraint[];
}): ProgramExecutionPriorityTrace {
  const { bundle, commitment, dependentCount, now, opportunitySignal, riskConstraints } = input;
  const metricKeys = parseJsonArray<GrowthMetricKey>(commitment.successMetricKeysJson);
  const metricSet = new Set(metricKeys);
  const primarySet = new Set(bundle.metricStrategy.primaryMetricKeys);
  const secondarySet = new Set(bundle.metricStrategy.secondaryMetricKeys);
  const diagnosticSet = new Set(bundle.metricStrategy.diagnosticMetricKeys);

  const primaryMatch = [...metricSet].some((key) => primarySet.has(key));
  const businessOutcomeMatch = [...metricSet].some((key) => metricRoleByKey.get(key) === "business-outcome");
  const secondaryMatch = [...metricSet].some((key) => secondarySet.has(key));
  const diagnosticOnly = metricKeys.length > 0
    && !primaryMatch
    && !businessOutcomeMatch
    && !secondaryMatch
    && metricKeys.some((key) => diagnosticSet.has(key));

  const requiredWeight = commitment.required ? 10 : 0;
  const programPriorityWeight = commitment.priority === "P0" ? 25 : commitment.priority === "P1" ? 15 : 5;
  const businessOutcomeWeight = primaryMatch ? 20 : businessOutcomeMatch ? 12 : 0;
  const conversionWeight = secondaryMatch ? 8 : 0;
  // Diagnostic SEO/GEO metrics may help break ties, but cannot dominate company-outcome work.
  const diagnosticWeight = diagnosticOnly ? 2 : 0;
  const dependencyUnlockWeight = Math.min(10, dependentCount * 2);
  const urgency = urgencyWeight(commitment, now);
  const observedOpportunityWeight = opportunitySignal ? Math.round(opportunitySignal.score * 0.15 * 10) / 10 : 0;
  const constraintRiskPenalty = riskConstraints.reduce((sum, constraint) => {
    if (constraint.severity === "high") return sum + 8;
    if (constraint.severity === "medium") return sum + 4;
    if (constraint.severity === "low") return sum + 1;
    return sum;
  }, 0);

  const total = Math.round(clamp(
    requiredWeight
      + programPriorityWeight
      + businessOutcomeWeight
      + conversionWeight
      + diagnosticWeight
      + dependencyUnlockWeight
      + urgency
      + observedOpportunityWeight
      - constraintRiskPenalty,
  ) * 10) / 10;

  return {
    requiredWeight,
    programPriorityWeight,
    businessOutcomeWeight,
    conversionWeight,
    diagnosticWeight,
    dependencyUnlockWeight,
    urgencyWeight: urgency,
    observedOpportunityWeight,
    constraintRiskPenalty,
    total,
    note: "Planning priority only. It is not an estimated SEO, revenue or ranking outcome; observed opportunity can influence it only when evidence references are supplied.",
  };
}

export function compileDynamicExecutionWindows(input: {
  bundle: GrowthProgramBundle;
  now?: string;
  observedOpportunitySignals?: ProgramObservedOpportunitySignal[];
}): DynamicProgramExecutionPlan {
  const { bundle } = input;
  const nowIso = input.now ?? new Date().toISOString();
  const now = Date.parse(nowIso);
  if (!Number.isFinite(now)) throw new Error(`Invalid execution-window timestamp: ${nowIso}`);

  if (bundle.metricStrategy.optimizationObjective !== "business-outcomes") {
    throw new Error("Dynamic execution windows require the business-outcomes metric strategy");
  }
  if (!bundle.metricStrategy.rankingsAreDiagnosticNotGoal || !bundle.metricStrategy.prohibitSyntheticPerformanceEstimates) {
    throw new Error("Dynamic execution windows require outcome-first SEO/GEO safety rules");
  }

  const observedSignals = validateObservedOpportunitySignals(
    bundle,
    input.observedOpportunitySignals ?? [],
    now,
  );

  const commitmentById = new Map(bundle.commitments.map((commitment) => [commitment.id, commitment]));
  const dependentCounts = new Map<string, number>();
  for (const commitment of bundle.commitments) {
    for (const dependencyId of parseJsonArray<string>(commitment.dependencyIdsJson)) {
      dependentCounts.set(dependencyId, (dependentCounts.get(dependencyId) ?? 0) + 1);
    }
  }

  const itemById = new Map<string, ProgramExecutionWindowItem>();

  for (const commitment of bundle.commitments) {
    if (commitment.state === "cancelled") continue;

    const dependencyIds = parseJsonArray<string>(commitment.dependencyIdsJson);
    const unmetDependencyIds = dependencyIds.filter((dependencyId) => commitmentById.get(dependencyId)?.state !== "completed");
    const constraints = directConstraintsForCommitment(bundle, commitment.id, commitment.workstream);
    const blockingConstraints = constraints.filter((constraint) => constraint.severity === "blocking");
    const riskConstraints = constraints.filter((constraint) => constraint.severity !== "blocking");
    const projectedUnblock = projectedUnblockAt(blockingConstraints);
    const trace = priorityTrace({
      bundle,
      commitment,
      dependentCount: dependentCounts.get(commitment.id) ?? 0,
      now,
      opportunitySignal: observedSignals.get(commitment.id),
      riskConstraints,
    });
    const metricKeys = parseJsonArray<GrowthMetricKey>(commitment.successMetricKeysJson);
    const timingAnchor = commitmentTimingAnchor(commitment, now);

    let readiness: ProgramExecutionReadiness;
    let window: ProgramExecutionWindowKey;
    const reasons: string[] = [];

    if (commitment.state === "completed") {
      readiness = "completed";
      window = "completed";
      reasons.push("Commitment is already completed.");
    } else if (commitment.state === "blocked") {
      readiness = "state-blocked";
      window = "blocked";
      reasons.push("Commitment state is explicitly blocked.");
    } else if (["in-progress", "awaiting-approval", "awaiting-verification"].includes(commitment.state)) {
      readiness = "state-blocked";
      window = "blocked";
      reasons.push(commitment.state === "awaiting-verification"
        ? "Execution has occurred for this commitment, but independent verification is still outstanding; do not schedule a duplicate action."
        : `Commitment is already ${commitment.state}; do not schedule a duplicate action until the current lifecycle resolves.`);
    } else if (blockingConstraints.length > 0) {
      readiness = "constraint-blocked";
      window = "blocked";
      reasons.push(`Blocked by ${blockingConstraints.length} active blocking constraint(s).`);
      if (projectedUnblock != null) {
        reasons.push(`Expected constraint resolution ${isoOrNull(projectedUnblock)} is forecast-only and does not auto-resolve the blocker.`);
      }
    } else {
      const earliest = parseTimestamp(commitment.earliestStartAt);
      const waitingDependency = unmetDependencyIds.length > 0;
      if (waitingDependency) {
        readiness = "waiting-dependency";
        reasons.push(`Waiting for ${unmetDependencyIds.length} incomplete dependency/dependencies.`);
      } else if (earliest != null && earliest > now) {
        readiness = "scheduled-future";
        reasons.push(`Earliest allowed start is ${commitment.earliestStartAt}.`);
      } else {
        readiness = "ready";
        reasons.push("No active blocking constraint or incomplete dependency prevents planning this work now.");
      }

      window = windowForTimestamp(timingAnchor, now)
        ?? forecastWindowForScore(trace.total, waitingDependency);
    }

    if (observedSignals.has(commitment.id)) {
      reasons.push("Evidence-bound observed opportunity signal contributed to prioritization.");
    }
    if (metricKeys.some((key) => bundle.metricStrategy.primaryMetricKeys.includes(key))) {
      reasons.push("Commitment is directly connected to a primary company outcome metric.");
    } else if (metricKeys.length && metricKeys.every((key) => bundle.metricStrategy.diagnosticMetricKeys.includes(key))) {
      reasons.push("SEO/GEO/technical metrics are diagnostic only and receive only a small tie-break weight.");
    }

    itemById.set(commitment.id, {
      commitmentId: commitment.id,
      title: commitment.title,
      workstream: commitment.workstream,
      priority: commitment.priority,
      required: commitment.required,
      window,
      readiness,
      planningPriorityScore: trace.total,
      priorityTrace: trace,
      outcomeMetricKeys: metricKeys,
      unmetDependencyIds,
      blockingConstraintIds: blockingConstraints.map((constraint) => constraint.id),
      riskConstraintIds: riskConstraints.map((constraint) => constraint.id),
      earliestStartAt: commitment.earliestStartAt,
      targetStartAt: commitment.targetStartAt,
      targetEndAt: commitment.targetEndAt,
      deadlineAt: commitment.deadlineAt,
      projectedUnblockAt: isoOrNull(projectedUnblock),
      reasons,
    });
  }

  // Dependency sequencing can move work later, but never rewrites source dates or approved commitments.
  // Repeat a few passes so deeper dependency chains settle deterministically.
  for (let pass = 0; pass < bundle.commitments.length; pass += 1) {
    let changed = false;
    for (const item of itemById.values()) {
      if (item.window === "blocked" || item.window === "completed" || item.unmetDependencyIds.length === 0) continue;

      let minimumWindow: ProgramExecutionWindowKey = "now";
      for (const dependencyId of item.unmetDependencyIds) {
        const dependency = itemById.get(dependencyId);
        if (!dependency) continue;
        let dependencyWindow = dependency.window;
        if (dependency.window === "blocked") {
          const projected = parseTimestamp(dependency.projectedUnblockAt);
          dependencyWindow = projected != null ? (windowForTimestamp(projected, now) ?? "later") : "later";
        }
        if (dependency.window === "completed") continue;
        if (operationalWindowIndex(dependencyWindow) > operationalWindowIndex(minimumWindow)) {
          minimumWindow = dependencyWindow;
        }
      }

      // If a dependency must happen today, dependent work is forecast no earlier than the next-7-days window.
      if (minimumWindow === "now") minimumWindow = "next-7-days";
      const nextWindow = windowAtLeast(item.window, minimumWindow);
      if (nextWindow !== item.window) {
        item.window = nextWindow;
        item.reasons.push(`Execution window moved later to respect incomplete dependency sequencing (${minimumWindow}).`);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const windows = WINDOW_ORDER.map((key) => ({
    key,
    label: WINDOW_LABELS[key],
    items: [...itemById.values()]
      .filter((item) => item.window === key)
      .sort((a, b) => {
        if (b.planningPriorityScore !== a.planningPriorityScore) return b.planningPriorityScore - a.planningPriorityScore;
        const aDate = parseTimestamp(a.deadlineAt) ?? parseTimestamp(a.targetEndAt) ?? parseTimestamp(a.targetStartAt) ?? Number.POSITIVE_INFINITY;
        const bDate = parseTimestamp(b.deadlineAt) ?? parseTimestamp(b.targetEndAt) ?? parseTimestamp(b.targetStartAt) ?? Number.POSITIVE_INFINITY;
        if (aDate !== bDate) return aDate - bDate;
        return a.title.localeCompare(b.title);
      }),
  }));

  const count = (key: ProgramExecutionWindowKey) => windows.find((window) => window.key === key)?.items.length ?? 0;

  return {
    schemaVersion: 1,
    programId: bundle.program.id,
    businessId: bundle.program.businessId,
    generatedAt: new Date(now).toISOString(),
    optimizationObjective: "business-outcomes",
    sourceCommitmentCount: bundle.commitments.length,
    sourceConstraintCount: bundle.constraints.length,
    windows,
    summary: {
      now: count("now"),
      next7Days: count("next-7-days"),
      next14Days: count("next-14-days"),
      next30Days: count("next-30-days"),
      later: count("later"),
      blocked: count("blocked"),
      completed: count("completed"),
      cancelledExcluded: bundle.commitments.filter((commitment) => commitment.state === "cancelled").length,
    },
    rules: {
      approvedCommitmentsRemainImmutable: true,
      sourceAuthorityRemainsImmutable: true,
      rankingsCannotBecomePrimaryObjective: true,
      noSyntheticPerformanceEstimates: true,
      expectedConstraintResolutionIsForecastOnly: true,
      directExecutionForbidden: true,
    },
  };
}

export function assertDynamicExecutionPlanningSafety(plan: DynamicProgramExecutionPlan): true {
  if (plan.optimizationObjective !== "business-outcomes") {
    throw new Error("Execution plan must optimize business outcomes");
  }
  if (!plan.rules.approvedCommitmentsRemainImmutable || !plan.rules.sourceAuthorityRemainsImmutable) {
    throw new Error("Execution windows may not rewrite approved scope or source authority");
  }
  if (!plan.rules.rankingsCannotBecomePrimaryObjective || !plan.rules.noSyntheticPerformanceEstimates) {
    throw new Error("SEO/GEO diagnostics cannot replace observed business outcomes");
  }
  if (!plan.rules.expectedConstraintResolutionIsForecastOnly) {
    throw new Error("Expected constraint resolution must remain forecast-only");
  }
  if (!plan.rules.directExecutionForbidden) {
    throw new Error("Dynamic execution windows are planning-only until canonical GrowthAction compilation");
  }
  return true;
}
