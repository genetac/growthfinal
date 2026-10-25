import type { CanonicalEvidenceInput } from "./canonical-evidence";
import type { OutcomePatternStatistic } from "./outcome-learning-engine";

export const MARKET_MEMORY_VERSION = "9.61" as const;
export const MARKET_MEMORY_BOUNDARY =
  "Market Memory v9.61 is a deterministic advisory projection over this business's own dated monitoring/outcome history plus anonymity-qualified aggregate Outcome Learning patterns. Raw evidence, business identity, city, workspace ids and private record ids from other businesses never enter the cross-business projection. Historical association is not causality, and Market Memory cannot reprioritize, approve, authorize, execute or verify a GrowthAction.";

export const MARKET_MEMORY_LIMITS = Object.freeze({
  monitoringRuns: 12,
  monitoringChanges: 60,
  recurringSignals: 10,
  privateLearningRecords: 20,
  categoryPatterns: 10,
});

type MonitoringRunLike = {
  id?: string;
  previousRunId?: string;
  status?: string;
  changeCount?: number;
  regressionCount?: number;
  recoveryCount?: number;
  completedAt?: string | null;
  updatedAt?: string;
};

type MonitoringChangeLike = {
  id?: string;
  runId?: string;
  source?: string;
  field?: string;
  changeType?: string;
  severity?: string;
  invalidatesVerification?: boolean;
  requiresStrategyRecompile?: boolean;
  createdAt?: string;
};

type PrivateLearningLike = {
  recordId?: string;
  actionId?: string;
  actionType?: string;
  outcome?: string;
  primaryMetric?: string;
  startingStateBand?: string;
  timeHorizonBand?: string;
  confidenceBand?: string;
  absoluteDelta?: number | null;
  relativeDelta?: number | null;
  recordedAt?: string;
};

export type MarketMemoryProjection = {
  schemaVersion: 1;
  engineVersion: typeof MARKET_MEMORY_VERSION;
  generatedAt: string;
  businessId: string;
  vertical: string;
  readiness: "empty" | "baseline" | "history-ready" | "learning-ready" | "network-ready";
  localHistory: {
    runCount: number;
    comparisonCount: number;
    firstObservedAt: string;
    lastObservedAt: string;
    latestRunId: string;
    totalChanges: number;
    regressions: number;
    recoveries: number;
    trend: "not-measured" | "stable" | "improving" | "regressing" | "mixed";
    recurringSignals: Array<{
      key: string;
      source: string;
      field: string;
      observations: number;
      regressions: number;
      recoveries: number;
      changes: number;
      latestChangeType: string;
      latestObservedAt: string;
      state: "recurring-regression" | "recovering" | "volatile" | "changed";
      truthClass: "CALCULATED";
    }>;
  };
  privateLearning: {
    recordCount: number;
    winnerCount: number;
    neutralCount: number;
    regressionCount: number;
    inconclusiveCount: number;
    actionPatterns: Array<{
      actionType: string;
      sampleCount: number;
      winners: number;
      regressions: number;
      neutral: number;
      inconclusive: number;
      latestRecordedAt: string;
      truthClass: "CALCULATED";
    }>;
  };
  categoryMemory: {
    status: "unavailable" | "eligible-aggregate-only";
    eligiblePatternCount: number;
    patterns: Array<{
      patternId: string;
      actionType: string;
      primaryMetric: string;
      startingStateBand: string;
      timeHorizonBand: string;
      confidenceBand: string;
      sampleCount: number;
      distinctBusinessCount: number;
      distinctWorkspaceCount: number;
      observedWinnerRate: number;
      regressionRate: number;
      directionalWinnerRate: number | null;
      wilsonLowerBound: number | null;
      wilsonUpperBound: number | null;
      playbookScore: number;
      truthClass: "CALCULATED";
    }>;
    boundary: string;
  };
  currentActionMemory: {
    actionId: string;
    actionType: string;
    exactPatternId: string;
    exactPatternScore: number | null;
    privateSameTypeSamples: number;
    status: "no-current-action" | "no-memory-match" | "private-history-only" | "aggregate-pattern-match";
    note: string;
  };
  sourceRefs: {
    monitoringRunIds: string[];
    privateLearningRecordIds: string[];
    aggregatePatternIds: string[];
  };
  boundary: string;
};

const text = (value: unknown, limit = 160) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "";

export function normalizeMarketDimension(value: unknown, fallback = "unknown") {
  return text(value, 100)
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}._+-]+/gu, "-")
    .replace(/^-+|-+$/g, "") || fallback;
}

function stamp(value: unknown) {
  const raw = text(value, 64);
  const time = Date.parse(raw);
  return Number.isFinite(time) ? new Date(time).toISOString() : "";
}

function number(value: unknown) {
  const resolved = Number(value);
  return Number.isFinite(resolved) ? resolved : 0;
}

function localTrend(comparisonCount: number, regressions: number, recoveries: number, totalChanges: number): MarketMemoryProjection["localHistory"]["trend"] {
  if (!comparisonCount) return "not-measured";
  if (!totalChanges) return "stable";
  if (regressions > recoveries * 1.5) return "regressing";
  if (recoveries > regressions * 1.5) return "improving";
  return "mixed";
}

export function compileMarketMemory(input: {
  businessId: string;
  vertical: string;
  monitoringRuns?: MonitoringRunLike[];
  monitoringChanges?: MonitoringChangeLike[];
  privateLearningRecords?: PrivateLearningLike[];
  eligiblePatterns?: OutcomePatternStatistic[];
  currentAction?: { id?: string; actionType?: string } | null;
  generatedAt?: string;
}): MarketMemoryProjection {
  const generatedAt = stamp(input.generatedAt) || new Date().toISOString();
  const vertical = normalizeMarketDimension(input.vertical);
  const runs = [...(input.monitoringRuns || [])]
    .filter((row) => row && row.status === "completed")
    .sort((a, b) => Date.parse(stamp(b.completedAt || b.updatedAt) || "1970-01-01") - Date.parse(stamp(a.completedAt || a.updatedAt) || "1970-01-01"))
    .slice(0, MARKET_MEMORY_LIMITS.monitoringRuns);
  const runIds = new Set(runs.map((row) => text(row.id, 180)).filter(Boolean));
  const changes = [...(input.monitoringChanges || [])]
    .filter((row) => !text(row.runId, 180) || runIds.has(text(row.runId, 180)))
    .sort((a, b) => Date.parse(stamp(b.createdAt) || "1970-01-01") - Date.parse(stamp(a.createdAt) || "1970-01-01"))
    .slice(0, MARKET_MEMORY_LIMITS.monitoringChanges);
  const comparisons = runs.filter((row) => text(row.previousRunId, 180)).length;
  const totalChanges = changes.length;
  const regressions = changes.filter((row) => row.changeType === "regression").length;
  const recoveries = changes.filter((row) => row.changeType === "recovery").length;
  const chronological = [...runs].sort((a, b) => Date.parse(stamp(a.completedAt || a.updatedAt) || "1970-01-01") - Date.parse(stamp(b.completedAt || b.updatedAt) || "1970-01-01"));

  const groupedSignals = new Map<string, MarketMemoryProjection["localHistory"]["recurringSignals"][number]>();
  for (const change of [...changes].reverse()) {
    const source = normalizeMarketDimension(change.source);
    const field = text(change.field, 180) || "unknown-field";
    const key = `${source}|${field}`;
    const prior = groupedSignals.get(key) || {
      key,
      source,
      field,
      observations: 0,
      regressions: 0,
      recoveries: 0,
      changes: 0,
      latestChangeType: "",
      latestObservedAt: "",
      state: "changed" as const,
      truthClass: "CALCULATED" as const,
    };
    prior.observations += 1;
    if (change.changeType === "regression") prior.regressions += 1;
    if (change.changeType === "recovery") prior.recoveries += 1;
    if (change.changeType !== "regression" && change.changeType !== "recovery") prior.changes += 1;
    prior.latestChangeType = text(change.changeType, 40);
    prior.latestObservedAt = stamp(change.createdAt);
    prior.state = prior.regressions >= 2 && prior.regressions > prior.recoveries
      ? "recurring-regression"
      : prior.recoveries > prior.regressions
        ? "recovering"
        : prior.regressions && prior.recoveries
          ? "volatile"
          : "changed";
    groupedSignals.set(key, prior);
  }
  const recurringSignals = [...groupedSignals.values()]
    .sort((a, b) => b.observations - a.observations || b.regressions - a.regressions || a.key.localeCompare(b.key))
    .slice(0, MARKET_MEMORY_LIMITS.recurringSignals);

  const privateRecords = [...(input.privateLearningRecords || [])]
    .sort((a, b) => Date.parse(stamp(b.recordedAt) || "1970-01-01") - Date.parse(stamp(a.recordedAt) || "1970-01-01"))
    .slice(0, MARKET_MEMORY_LIMITS.privateLearningRecords);
  const privateGroups = new Map<string, MarketMemoryProjection["privateLearning"]["actionPatterns"][number]>();
  for (const row of privateRecords) {
    const actionType = normalizeMarketDimension(row.actionType);
    const prior = privateGroups.get(actionType) || {
      actionType,
      sampleCount: 0,
      winners: 0,
      regressions: 0,
      neutral: 0,
      inconclusive: 0,
      latestRecordedAt: "",
      truthClass: "CALCULATED" as const,
    };
    prior.sampleCount += 1;
    if (row.outcome === "winner") prior.winners += 1;
    else if (row.outcome === "regression") prior.regressions += 1;
    else if (row.outcome === "neutral") prior.neutral += 1;
    else prior.inconclusive += 1;
    if (!prior.latestRecordedAt) prior.latestRecordedAt = stamp(row.recordedAt);
    privateGroups.set(actionType, prior);
  }

  const eligiblePatterns = (input.eligiblePatterns || [])
    .filter((pattern) => pattern.eligible === true && normalizeMarketDimension(pattern.vertical) === vertical)
    .sort((a, b) => number(b.playbookScore) - number(a.playbookScore) || text(a.patternId).localeCompare(text(b.patternId)))
    .slice(0, MARKET_MEMORY_LIMITS.categoryPatterns)
    .map((pattern) => ({
      patternId: text(pattern.patternId, 180),
      actionType: normalizeMarketDimension(pattern.actionType),
      primaryMetric: normalizeMarketDimension(pattern.primaryMetric),
      startingStateBand: normalizeMarketDimension(pattern.startingStateBand),
      timeHorizonBand: normalizeMarketDimension(pattern.timeHorizonBand),
      confidenceBand: normalizeMarketDimension(pattern.confidenceBand),
      sampleCount: number(pattern.sampleCount),
      distinctBusinessCount: number(pattern.distinctBusinessCount),
      distinctWorkspaceCount: number(pattern.distinctWorkspaceCount),
      observedWinnerRate: number(pattern.observedWinnerRate),
      regressionRate: number(pattern.regressionRate),
      directionalWinnerRate: pattern.directionalWinnerRate == null ? null : number(pattern.directionalWinnerRate),
      wilsonLowerBound: pattern.wilsonLowerBound == null ? null : number(pattern.wilsonLowerBound),
      wilsonUpperBound: pattern.wilsonUpperBound == null ? null : number(pattern.wilsonUpperBound),
      playbookScore: number(pattern.playbookScore),
      truthClass: "CALCULATED" as const,
    }));

  const currentActionId = text(input.currentAction?.id, 180);
  const currentActionType = normalizeMarketDimension(input.currentAction?.actionType, "");
  const exactPattern = currentActionType ? eligiblePatterns.find((pattern) => pattern.actionType === currentActionType) : undefined;
  const privateSameTypeSamples = currentActionType ? privateGroups.get(currentActionType)?.sampleCount || 0 : 0;
  const currentActionMemory: MarketMemoryProjection["currentActionMemory"] = !currentActionId
    ? { actionId: "", actionType: "", exactPatternId: "", exactPatternScore: null, privateSameTypeSamples: 0, status: "no-current-action", note: "No current canonical GrowthAction exists, so Market Memory has nothing to match." }
    : exactPattern
      ? { actionId: currentActionId, actionType: currentActionType, exactPatternId: exactPattern.patternId, exactPatternScore: exactPattern.playbookScore, privateSameTypeSamples, status: "aggregate-pattern-match", note: "An anonymity-qualified aggregate pattern matches the current immutable action type. It is advisory context only and does not alter Strategy Compiler priority." }
      : privateSameTypeSamples
        ? { actionId: currentActionId, actionType: currentActionType, exactPatternId: "", exactPatternScore: null, privateSameTypeSamples, status: "private-history-only", note: "This business has private verified outcome history for the same action type, but no anonymity-qualified cross-business pattern matches." }
        : { actionId: currentActionId, actionType: currentActionType, exactPatternId: "", exactPatternScore: null, privateSameTypeSamples: 0, status: "no-memory-match", note: "No private same-type history or anonymity-qualified aggregate pattern matches the current action." };

  const readiness: MarketMemoryProjection["readiness"] = eligiblePatterns.length
    ? "network-ready"
    : privateRecords.length
      ? "learning-ready"
      : comparisons
        ? "history-ready"
        : runs.length
          ? "baseline"
          : "empty";

  return {
    schemaVersion: 1,
    engineVersion: MARKET_MEMORY_VERSION,
    generatedAt,
    businessId: text(input.businessId, 180),
    vertical,
    readiness,
    localHistory: {
      runCount: runs.length,
      comparisonCount: comparisons,
      firstObservedAt: stamp(chronological[0]?.completedAt || chronological[0]?.updatedAt),
      lastObservedAt: stamp(runs[0]?.completedAt || runs[0]?.updatedAt),
      latestRunId: text(runs[0]?.id, 180),
      totalChanges,
      regressions,
      recoveries,
      trend: localTrend(comparisons, regressions, recoveries, totalChanges),
      recurringSignals,
    },
    privateLearning: {
      recordCount: privateRecords.length,
      winnerCount: privateRecords.filter((row) => row.outcome === "winner").length,
      neutralCount: privateRecords.filter((row) => row.outcome === "neutral").length,
      regressionCount: privateRecords.filter((row) => row.outcome === "regression").length,
      inconclusiveCount: privateRecords.filter((row) => !["winner", "neutral", "regression"].includes(text(row.outcome))).length,
      actionPatterns: [...privateGroups.values()].sort((a, b) => b.sampleCount - a.sampleCount || a.actionType.localeCompare(b.actionType)),
    },
    categoryMemory: {
      status: eligiblePatterns.length ? "eligible-aggregate-only" : "unavailable",
      eligiblePatternCount: eligiblePatterns.length,
      patterns: eligiblePatterns,
      boundary: "Cross-business Market Memory contains only anonymity-qualified Outcome Learning aggregates. It contains no other business name, city, workspace id, business id, raw evidence payload, private learning record id or source URL.",
    },
    currentActionMemory,
    sourceRefs: {
      monitoringRunIds: runs.map((row) => text(row.id, 180)).filter(Boolean),
      privateLearningRecordIds: privateRecords.map((row) => text(row.recordId, 180)).filter(Boolean),
      aggregatePatternIds: eligiblePatterns.map((row) => row.patternId).filter(Boolean),
    },
    boundary: MARKET_MEMORY_BOUNDARY,
  };
}

export function marketMemoryEvidenceClaim(input: {
  memory: MarketMemoryProjection;
  observedAt?: string;
  evidenceIds?: string[];
}): CanonicalEvidenceInput {
  return {
    field: "market.memory",
    value: input.memory,
    provenance: "calculated",
    qualityState: "supported",
    provider: "growth-os-market-memory",
    observedAt: input.observedAt || input.memory.generatedAt,
    confidenceComponents: { sourceTrust: 0.9, recency: 1, entityMatch: 1, agreement: 1, coverage: input.memory.readiness === "empty" ? 0.2 : input.memory.readiness === "baseline" ? 0.4 : 0.8 },
    evidenceIds: input.evidenceIds || [],
    scope: { memoryVersion: input.memory.engineVersion },
    note: MARKET_MEMORY_BOUNDARY,
  };
}
