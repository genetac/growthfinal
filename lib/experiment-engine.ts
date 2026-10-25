import type { CanonicalEvidenceInput } from "./canonical-evidence";

function stableEvidenceJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableEvidenceJson).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object)
    .sort()
    .filter((key) => object[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${stableEvidenceJson(object[key])}`)
    .join(",")}}`;
}

export const EXPERIMENT_ENGINE_VERSION = "9.37" as const;
export const EXPERIMENT_ENGINE_BOUNDARY =
  "v9.37 binds one verified Growth Action to immutable baseline and outcome observations plus a visible deterministic decision rule. Winner, neutral and regression describe the rule result for this business-specific observational window comparison; they do not prove that the action caused the movement. Missing volume, missing observations, incompatible windows or overlapping interventions remain inconclusive.";

export type ExperimentAggregation = "count" | "rate";
export type ExperimentGoalDirection = "increase" | "decrease";
export type ExperimentPhase = "baseline" | "outcome";
export type ExperimentOutcome =
  | "not-evaluated"
  | "winner"
  | "neutral"
  | "regression"
  | "inconclusive";
export type ExperimentStatus = "collecting" | "evaluated";

export type ExperimentWindow = {
  start: string;
  end: string;
};

export type ExperimentDecisionRule = {
  minimumSamplePerWindow: number;
  minimumAbsoluteChange: number;
  minimumRelativeChange: number | null;
  neutralBandAbsolute: number;
  neutralBandRelative: number | null;
};

export type ExperimentBlueprint = {
  schemaVersion: 1;
  engineVersion: typeof EXPERIMENT_ENGINE_VERSION;
  experimentId: string;
  idempotencyKey: string;
  experimentHash: string;
  workspaceId: string;
  businessId: string;
  workflowId: string;
  actionId: string;
  verificationReceiptId: string;
  actionContractHash: string;
  authorizationSnapshotHash: string;
  hypothesis: string;
  metricSource: "privacy-analytics";
  metricNames: string[];
  primaryMetric: string;
  sampleMetric: string;
  aggregation: ExperimentAggregation;
  goalDirection: ExperimentGoalDirection;
  baselineWindow: ExperimentWindow;
  outcomeWindow: ExperimentWindow;
  decisionRule: ExperimentDecisionRule;
  causalStrength: "observational-before-after";
  boundary: string;
};

export type ExperimentMetricEvent = {
  eventName: string;
  occurredAt: string;
};

export type ExperimentObservation = {
  schemaVersion: 1;
  engineVersion: typeof EXPERIMENT_ENGINE_VERSION;
  id: string;
  experimentId: string;
  phase: ExperimentPhase;
  source: "privacy-analytics";
  metricNames: string[];
  primaryMetric: string;
  sampleMetric: string;
  aggregation: ExperimentAggregation;
  window: ExperimentWindow;
  metricValues: Record<string, number>;
  primaryValue: number | null;
  sampleSize: number;
  unit: "events" | "ratio";
  observationHash: string;
  observedAt: string;
  boundary: string;
};

export type ExperimentEvaluation = {
  schemaVersion: 1;
  engineVersion: typeof EXPERIMENT_ENGINE_VERSION;
  experimentId: string;
  status: ExperimentStatus;
  outcome: ExperimentOutcome;
  observedAt: string;
  primaryMetric: string;
  sampleMetric: string;
  aggregation: ExperimentAggregation;
  baselineValue: number | null;
  outcomeValue: number | null;
  baselineSampleSize: number;
  outcomeSampleSize: number;
  absoluteDelta: number | null;
  relativeDelta: number | null;
  goalAdjustedAbsoluteDelta: number | null;
  goalAdjustedRelativeDelta: number | null;
  overlapWorkflowIds: string[];
  reasons: string[];
  rule: ExperimentDecisionRule;
  attribution: string;
  boundary: string;
};

function text(value: unknown, maximum = 1_000) {
  return String(value ?? "").trim().slice(0, maximum);
}

function uniqueMetricNames(value: unknown) {
  const names = Array.isArray(value)
    ? value.map((item) => text(item, 120)).filter(Boolean)
    : [];
  return Array.from(new Set(names)).slice(0, 20);
}

function finiteNumber(value: unknown, label: string, minimum: number, maximum: number) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum || number > maximum) {
    throw new Error(`${label} must be a finite number from ${minimum} through ${maximum}.`);
  }
  return number;
}

function optionalRatio(value: unknown, label: string) {
  if (value === null || value === undefined || value === "") return null;
  return finiteNumber(value, label, 0, 10);
}

function isoTimestamp(value: unknown, label: string) {
  const raw = text(value, 100);
  const timestamp = Date.parse(raw);
  if (!raw || !Number.isFinite(timestamp)) throw new Error(`${label} must be a valid ISO timestamp.`);
  return new Date(timestamp).toISOString();
}

function normalizeWindow(value: ExperimentWindow, label: string): ExperimentWindow {
  const start = isoTimestamp(value?.start, `${label} start`);
  const end = isoTimestamp(value?.end, `${label} end`);
  if (Date.parse(end) <= Date.parse(start)) throw new Error(`${label} must end after it starts.`);
  return { start, end };
}

function normalizeDecisionRule(value: ExperimentDecisionRule): ExperimentDecisionRule {
  const minimumSamplePerWindow = Math.round(
    finiteNumber(value?.minimumSamplePerWindow, "Minimum sample per window", 1, 10_000_000),
  );
  const minimumAbsoluteChange = finiteNumber(
    value?.minimumAbsoluteChange,
    "Minimum absolute change",
    0.000001,
    10_000_000,
  );
  const minimumRelativeChange = optionalRatio(
    value?.minimumRelativeChange,
    "Minimum relative change",
  );
  const neutralBandAbsolute = finiteNumber(
    value?.neutralBandAbsolute,
    "Neutral-band absolute change",
    0,
    10_000_000,
  );
  const neutralBandRelative = optionalRatio(
    value?.neutralBandRelative,
    "Neutral-band relative change",
  );
  if (neutralBandAbsolute >= minimumAbsoluteChange) {
    throw new Error("The neutral absolute band must be smaller than the winner/regression absolute threshold.");
  }
  if (
    minimumRelativeChange !== null &&
    neutralBandRelative !== null &&
    neutralBandRelative >= minimumRelativeChange
  ) {
    throw new Error("The neutral relative band must be smaller than the winner/regression relative threshold.");
  }
  return {
    minimumSamplePerWindow,
    minimumAbsoluteChange,
    minimumRelativeChange,
    neutralBandAbsolute,
    neutralBandRelative,
  };
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function createExperimentBlueprint(input: {
  workspaceId: string;
  businessId: string;
  workflowId: string;
  actionId: string;
  verificationReceiptId: string;
  actionContractHash: string;
  authorizationSnapshotHash: string;
  hypothesis: string;
  metricNames: string[];
  primaryMetric: string;
  sampleMetric: string;
  aggregation: ExperimentAggregation;
  goalDirection: ExperimentGoalDirection;
  baselineWindow: ExperimentWindow;
  outcomeWindow: ExperimentWindow;
  decisionRule: ExperimentDecisionRule;
}): Promise<ExperimentBlueprint> {
  const workspaceId = text(input.workspaceId, 200);
  const businessId = text(input.businessId, 200);
  const workflowId = text(input.workflowId, 300);
  const actionId = text(input.actionId, 300);
  const verificationReceiptId = text(input.verificationReceiptId, 300);
  const actionContractHash = text(input.actionContractHash, 200);
  const authorizationSnapshotHash = text(input.authorizationSnapshotHash, 200);
  const hypothesis = text(input.hypothesis, 1_000);
  if (!workspaceId || !businessId || !workflowId || !actionId || !verificationReceiptId) {
    throw new Error("Experiment identity requires workspace, business, workflow, action and verification receipt IDs.");
  }
  if (!actionContractHash || !authorizationSnapshotHash) {
    throw new Error("Experiment identity requires the locked action and authorization hashes.");
  }
  if (hypothesis.length < 12) throw new Error("Write a concrete experiment hypothesis of at least 12 characters.");
  const metricNames = uniqueMetricNames(input.metricNames);
  const primaryMetric = text(input.primaryMetric, 120);
  const sampleMetric = text(input.sampleMetric, 120);
  if (!metricNames.length || !metricNames.includes(primaryMetric) || !metricNames.includes(sampleMetric)) {
    throw new Error("The primary and sample metrics must both exist in the locked measurement metric list.");
  }
  const aggregation = input.aggregation;
  if (aggregation !== "count" && aggregation !== "rate") throw new Error("Experiment aggregation must be count or rate.");
  if (aggregation === "rate" && primaryMetric === sampleMetric) {
    throw new Error("A rate experiment requires different numerator and sample metrics.");
  }
  const goalDirection = input.goalDirection;
  if (goalDirection !== "increase" && goalDirection !== "decrease") {
    throw new Error("Experiment goal direction must be increase or decrease.");
  }
  const baselineWindow = normalizeWindow(input.baselineWindow, "Baseline window");
  const outcomeWindow = normalizeWindow(input.outcomeWindow, "Outcome window");
  if (baselineWindow.end !== outcomeWindow.start) {
    throw new Error("The immutable baseline and outcome windows must be contiguous.");
  }
  const baselineDuration = Date.parse(baselineWindow.end) - Date.parse(baselineWindow.start);
  const outcomeDuration = Date.parse(outcomeWindow.end) - Date.parse(outcomeWindow.start);
  if (baselineDuration !== outcomeDuration) {
    throw new Error("The immutable baseline and outcome windows must have equal duration.");
  }
  const decisionRule = normalizeDecisionRule(input.decisionRule);
  const locked = {
    schemaVersion: 1 as const,
    engineVersion: EXPERIMENT_ENGINE_VERSION,
    workspaceId,
    businessId,
    workflowId,
    actionId,
    verificationReceiptId,
    actionContractHash,
    authorizationSnapshotHash,
    hypothesis,
    metricSource: "privacy-analytics" as const,
    metricNames,
    primaryMetric,
    sampleMetric,
    aggregation,
    goalDirection,
    baselineWindow,
    outcomeWindow,
    decisionRule,
    causalStrength: "observational-before-after" as const,
    boundary: EXPERIMENT_ENGINE_BOUNDARY,
  };
  const experimentHash = await sha256(stableEvidenceJson(locked));
  return {
    ...locked,
    experimentId: `experiment:${businessId}:${experimentHash.slice(0, 24)}`,
    idempotencyKey: `${workflowId}:${verificationReceiptId}:${experimentHash}`,
    experimentHash,
  };
}

function eventCounts(
  events: ExperimentMetricEvent[],
  metricNames: string[],
  window: ExperimentWindow,
) {
  const counts = Object.fromEntries(metricNames.map((name) => [name, 0])) as Record<string, number>;
  const start = Date.parse(window.start);
  const end = Date.parse(window.end);
  for (const event of events) {
    const occurredAt = Date.parse(String(event.occurredAt || ""));
    if (
      !Number.isFinite(occurredAt) ||
      occurredAt < start ||
      occurredAt >= end ||
      counts[event.eventName] === undefined
    ) continue;
    counts[event.eventName] += 1;
  }
  return counts;
}

export async function buildExperimentObservation(input: {
  experiment: ExperimentBlueprint;
  phase: ExperimentPhase;
  events: ExperimentMetricEvent[];
  observedAt?: string;
}): Promise<ExperimentObservation> {
  const experiment = input.experiment;
  const phase = input.phase;
  if (phase !== "baseline" && phase !== "outcome") throw new Error("Observation phase must be baseline or outcome.");
  const window = phase === "baseline" ? experiment.baselineWindow : experiment.outcomeWindow;
  const metricValues = eventCounts(input.events || [], experiment.metricNames, window);
  const numerator = Number(metricValues[experiment.primaryMetric] || 0);
  const sampleSize = Number(metricValues[experiment.sampleMetric] || 0);
  const primaryValue = experiment.aggregation === "rate"
    ? sampleSize > 0 ? numerator / sampleSize : null
    : numerator;
  const observedAt = isoTimestamp(input.observedAt || new Date().toISOString(), "Observation time");
  const immutable = {
    schemaVersion: 1 as const,
    engineVersion: EXPERIMENT_ENGINE_VERSION,
    experimentId: experiment.experimentId,
    phase,
    source: "privacy-analytics" as const,
    metricNames: experiment.metricNames,
    primaryMetric: experiment.primaryMetric,
    sampleMetric: experiment.sampleMetric,
    aggregation: experiment.aggregation,
    window,
    metricValues,
    primaryValue,
    sampleSize,
    unit: experiment.aggregation === "rate" ? "ratio" as const : "events" as const,
    observedAt,
    boundary: EXPERIMENT_ENGINE_BOUNDARY,
  };
  const observationHash = await sha256(stableEvidenceJson(immutable));
  return {
    ...immutable,
    id: `experiment-observation:${experiment.experimentId}:${phase}:${observationHash.slice(0, 20)}`,
    observationHash,
  };
}

function inconclusive(
  experiment: ExperimentBlueprint,
  observedAt: string,
  baseline: ExperimentObservation | null,
  outcome: ExperimentObservation | null,
  overlapWorkflowIds: string[],
  reasons: string[],
): ExperimentEvaluation {
  return {
    schemaVersion: 1,
    engineVersion: EXPERIMENT_ENGINE_VERSION,
    experimentId: experiment.experimentId,
    status: "evaluated",
    outcome: "inconclusive",
    observedAt,
    primaryMetric: experiment.primaryMetric,
    sampleMetric: experiment.sampleMetric,
    aggregation: experiment.aggregation,
    baselineValue: baseline?.primaryValue ?? null,
    outcomeValue: outcome?.primaryValue ?? null,
    baselineSampleSize: baseline?.sampleSize || 0,
    outcomeSampleSize: outcome?.sampleSize || 0,
    absoluteDelta: null,
    relativeDelta: null,
    goalAdjustedAbsoluteDelta: null,
    goalAdjustedRelativeDelta: null,
    overlapWorkflowIds,
    reasons,
    rule: experiment.decisionRule,
    attribution: "No causal or directional result is claimed because the deterministic experiment rule could not be satisfied safely.",
    boundary: EXPERIMENT_ENGINE_BOUNDARY,
  };
}

export function evaluateExperiment(input: {
  experiment: ExperimentBlueprint;
  baselineObservation: ExperimentObservation | null;
  outcomeObservation: ExperimentObservation | null;
  overlapWorkflowIds?: string[];
  observedAt?: string;
}): ExperimentEvaluation {
  const experiment = input.experiment;
  const observedAt = isoTimestamp(input.observedAt || new Date().toISOString(), "Evaluation time");
  const overlapWorkflowIds = Array.from(new Set((input.overlapWorkflowIds || []).map((id) => text(id, 300)).filter(Boolean))).sort();
  if (Date.parse(observedAt) < Date.parse(experiment.outcomeWindow.end)) {
    return {
      schemaVersion: 1,
      engineVersion: EXPERIMENT_ENGINE_VERSION,
      experimentId: experiment.experimentId,
      status: "collecting",
      outcome: "not-evaluated",
      observedAt,
      primaryMetric: experiment.primaryMetric,
      sampleMetric: experiment.sampleMetric,
      aggregation: experiment.aggregation,
      baselineValue: input.baselineObservation?.primaryValue ?? null,
      outcomeValue: null,
      baselineSampleSize: input.baselineObservation?.sampleSize || 0,
      outcomeSampleSize: 0,
      absoluteDelta: null,
      relativeDelta: null,
      goalAdjustedAbsoluteDelta: null,
      goalAdjustedRelativeDelta: null,
      overlapWorkflowIds: [],
      reasons: ["The locked outcome window is still collecting; no outcome observation or conclusion was created early."],
      rule: experiment.decisionRule,
      attribution: "No outcome has been evaluated.",
      boundary: EXPERIMENT_ENGINE_BOUNDARY,
    };
  }
  const baseline = input.baselineObservation;
  const outcome = input.outcomeObservation;
  if (!baseline || !outcome) {
    return inconclusive(experiment, observedAt, baseline, outcome, overlapWorkflowIds, [
      "Both immutable baseline and outcome observations are required after the collection window closes.",
    ]);
  }
  if (
    baseline.experimentId !== experiment.experimentId ||
    outcome.experimentId !== experiment.experimentId ||
    baseline.phase !== "baseline" ||
    outcome.phase !== "outcome" ||
    baseline.observationHash === outcome.observationHash
  ) {
    return inconclusive(experiment, observedAt, baseline, outcome, overlapWorkflowIds, [
      "Observation identity does not match the exact experiment and separate baseline/outcome phases.",
    ]);
  }
  if (overlapWorkflowIds.length) {
    return inconclusive(experiment, observedAt, baseline, outcome, overlapWorkflowIds, [
      `${overlapWorkflowIds.length} overlapping business intervention(s) were completed inside the locked comparison period.`,
    ]);
  }
  const rule = experiment.decisionRule;
  if (
    baseline.sampleSize < rule.minimumSamplePerWindow ||
    outcome.sampleSize < rule.minimumSamplePerWindow
  ) {
    return inconclusive(experiment, observedAt, baseline, outcome, [], [
      `The baseline and outcome windows each require at least ${rule.minimumSamplePerWindow} ${experiment.sampleMetric} sample event(s).`,
    ]);
  }
  const baselineValue = baseline.primaryValue;
  const outcomeValue = outcome.primaryValue;
  if (baselineValue === null || outcomeValue === null || !Number.isFinite(baselineValue) || !Number.isFinite(outcomeValue)) {
    return inconclusive(experiment, observedAt, baseline, outcome, [], [
      "The primary metric value is unavailable in at least one immutable observation.",
    ]);
  }
  const absoluteDelta = outcomeValue - baselineValue;
  const relativeDelta = baselineValue === 0 ? null : absoluteDelta / Math.abs(baselineValue);
  if (rule.minimumRelativeChange !== null && relativeDelta === null) {
    return inconclusive(experiment, observedAt, baseline, outcome, [], [
      "The baseline primary value is zero, so the locked relative-change rule cannot be evaluated.",
    ]);
  }
  const factor = experiment.goalDirection === "increase" ? 1 : -1;
  const goalAdjustedAbsoluteDelta = absoluteDelta * factor;
  const goalAdjustedRelativeDelta = relativeDelta === null ? null : relativeDelta * factor;
  const relativeImprovementSatisfied =
    rule.minimumRelativeChange === null ||
    (goalAdjustedRelativeDelta !== null && goalAdjustedRelativeDelta >= rule.minimumRelativeChange);
  const relativeRegressionSatisfied =
    rule.minimumRelativeChange === null ||
    (goalAdjustedRelativeDelta !== null && goalAdjustedRelativeDelta <= -rule.minimumRelativeChange);
  const absoluteNeutral = Math.abs(absoluteDelta) <= rule.neutralBandAbsolute;
  const relativeNeutral =
    rule.neutralBandRelative === null ||
    (relativeDelta !== null && Math.abs(relativeDelta) <= rule.neutralBandRelative);
  let outcomeState: ExperimentOutcome;
  let reason: string;
  if (
    goalAdjustedAbsoluteDelta >= rule.minimumAbsoluteChange &&
    relativeImprovementSatisfied
  ) {
    outcomeState = "winner";
    reason = "The goal-adjusted absolute and relative improvement thresholds were both satisfied.";
  } else if (
    goalAdjustedAbsoluteDelta <= -rule.minimumAbsoluteChange &&
    relativeRegressionSatisfied
  ) {
    outcomeState = "regression";
    reason = "The movement crossed the locked absolute and relative thresholds against the experiment goal.";
  } else if (absoluteNeutral && relativeNeutral) {
    outcomeState = "neutral";
    reason = "The movement remained inside both locked neutral bands.";
  } else {
    outcomeState = "inconclusive";
    reason = "The movement fell between the locked neutral and winner/regression thresholds.";
  }
  return {
    schemaVersion: 1,
    engineVersion: EXPERIMENT_ENGINE_VERSION,
    experimentId: experiment.experimentId,
    status: "evaluated",
    outcome: outcomeState,
    observedAt,
    primaryMetric: experiment.primaryMetric,
    sampleMetric: experiment.sampleMetric,
    aggregation: experiment.aggregation,
    baselineValue,
    outcomeValue,
    baselineSampleSize: baseline.sampleSize,
    outcomeSampleSize: outcome.sampleSize,
    absoluteDelta,
    relativeDelta,
    goalAdjustedAbsoluteDelta,
    goalAdjustedRelativeDelta,
    overlapWorkflowIds: [],
    reasons: [reason],
    rule,
    attribution:
      "This is the deterministic result of a business-specific observational before/after rule. Improvement or regression was observed after the action; causality is not claimed.",
    boundary: EXPERIMENT_ENGINE_BOUNDARY,
  };
}

export function experimentEvidenceClaims(input: {
  experiment: Record<string, unknown>;
  baselineObservation?: Record<string, unknown> | null;
  outcomeObservation?: Record<string, unknown> | null;
  sourceEvidenceIds?: string[];
  observedAt: string;
}): CanonicalEvidenceInput[] {
  const experimentId = text(input.experiment.id || input.experiment.experimentId, 400);
  const workflowId = text(input.experiment.workflowId, 400);
  const actionId = text(input.experiment.actionId, 400);
  const outcome = text(input.experiment.outcome, 100) || "not-evaluated";
  const evidenceIds = Array.from(new Set((input.sourceEvidenceIds || []).map(String).filter(Boolean)));
  const provider = "growth-os-experiment-engine";
  const claims: CanonicalEvidenceInput[] = [{
    field: "experiment.record",
    value: input.experiment,
    provenance: "calculated",
    qualityState: outcome === "winner" || outcome === "neutral" || outcome === "regression" ? "verified" : "supported",
    provider,
    observedAt: input.observedAt,
    scope: { experimentId, workflowId, actionId, engineVersion: EXPERIMENT_ENGINE_VERSION },
    evidenceIds,
    note: EXPERIMENT_ENGINE_BOUNDARY,
  }];
  for (const observation of [input.baselineObservation, input.outcomeObservation]) {
    if (!observation) continue;
    claims.push({
      field: "experiment.observation",
      value: observation,
      provenance: "first-party-measured",
      qualityState: "verified",
      provider,
      observedAt: String(observation.observedAt || input.observedAt),
      scope: {
        experimentId,
        workflowId,
        actionId,
        phase: text(observation.phase, 40),
        observationHash: text(observation.observationHash, 200),
      },
      evidenceIds,
      note: "Immutable aggregated first-party observation. Raw analytics events are not copied into the experiment record.",
    });
  }
  if (outcome !== "not-evaluated") {
    claims.push({
      field: "experiment.outcome",
      value: {
        experimentId,
        workflowId,
        actionId,
        status: input.experiment.status,
        outcome,
        result: input.experiment.result,
        evaluatedAt: input.experiment.evaluatedAt,
        boundary: EXPERIMENT_ENGINE_BOUNDARY,
      },
      provenance: "calculated",
      qualityState: outcome === "winner" || outcome === "neutral" || outcome === "regression" ? "verified" : "supported",
      provider,
      observedAt: input.observedAt,
      scope: { experimentId, workflowId, actionId, outcome },
      evidenceIds,
      note: EXPERIMENT_ENGINE_BOUNDARY,
    });
  }
  return claims;
}
