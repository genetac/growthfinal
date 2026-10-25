import type { CanonicalEvidenceInput } from "./canonical-evidence";

export const OUTCOME_LEARNING_VERSION = "9.38";

export const OUTCOME_LEARNING_BOUNDARY =
  "Outcome Learning v9.38 records the deterministic result of a verified, completed experiment. Network statistics contain categorical dimensions and aggregates only, are opt-in, and remain hidden until anonymity thresholds are satisfied. Observed association is not causality, and a playbook recommendation never grants execution permission.";

export const OUTCOME_PATTERN_PRIVACY = Object.freeze({
  minimumSamples: 5,
  minimumDistinctBusinesses: 5,
  minimumDistinctWorkspaces: 3,
  minimumDirectionalSamples: 3,
});

export type LearningOutcome = "winner" | "neutral" | "regression" | "inconclusive";
export type LearningAggregation = "count" | "rate";
export type LearningGoalDirection = "increase" | "decrease";
export type MarketSizeBand = "micro" | "small" | "medium" | "large" | "unknown";

export type OutcomeLearningDimensions = {
  vertical: string;
  marketSizeBand: MarketSizeBand;
  startingStateBand: string;
  actionType: string;
  primaryMetric: string;
  aggregation: LearningAggregation;
  goalDirection: LearningGoalDirection;
  timeHorizonBand: string;
  confidenceBand: string;
};

export type OutcomeLearningRecord = OutcomeLearningDimensions & {
  schemaVersion: 1;
  engineVersion: string;
  recordId: string;
  workspaceId: string;
  businessId: string;
  experimentId: string;
  experimentHash: string;
  actionId: string;
  actionContractHash: string;
  verificationReceiptId: string;
  baselineObservationHash: string;
  outcomeObservationHash: string;
  outcome: LearningOutcome;
  baselineValue: number | null;
  outcomeValue: number | null;
  absoluteDelta: number | null;
  relativeDelta: number | null;
  baselineSampleSize: number;
  outcomeSampleSize: number;
  minimumSamplePerWindow: number;
  timeHorizonDays: number;
  observationVolumeBand: string;
  learningHash: string;
  idempotencyKey: string;
  recordedAt: string;
  attribution: string;
  boundary: string;
};

export type OutcomePatternStatistic = OutcomeLearningDimensions & {
  schemaVersion: 1;
  engineVersion: string;
  patternId: string;
  patternHash: string;
  sampleCount: number;
  distinctBusinessCount: number;
  distinctWorkspaceCount: number;
  winnerCount: number;
  neutralCount: number;
  regressionCount: number;
  inconclusiveCount: number;
  conclusiveCount: number;
  directionalSampleCount: number;
  observedWinnerRate: number;
  regressionRate: number;
  neutralRate: number;
  inconclusiveRate: number;
  directionalWinnerRate: number | null;
  wilsonLowerBound: number | null;
  wilsonUpperBound: number | null;
  meanAbsoluteDelta: number | null;
  medianAbsoluteDelta: number | null;
  meanRelativeDelta: number | null;
  medianRelativeDelta: number | null;
  eligible: boolean;
  eligibilityReasons: string[];
  playbookScore: number;
  aggregatedAt: string;
  boundary: string;
};

export type OutcomeBackedPlaybookRecommendation = {
  schemaVersion: 1;
  engineVersion: string;
  recommendationId: string;
  recommendationHash: string;
  playbookId: "outcome-backed-action-v1";
  status: "advisory";
  businessId: string;
  actionId: string;
  actionContractHash: string;
  actionType: string;
  objective: string;
  sourcePatternId: string;
  sourcePatternHash: string;
  score: number;
  matchedConditions: OutcomeLearningDimensions;
  observedStatistics: {
    sampleCount: number;
    distinctBusinessCount: number;
    distinctWorkspaceCount: number;
    winnerCount: number;
    neutralCount: number;
    regressionCount: number;
    inconclusiveCount: number;
    observedWinnerRate: number;
    regressionRate: number;
    directionalWinnerRate: number | null;
    wilsonLowerBound: number | null;
    wilsonUpperBound: number | null;
  };
  tasks: Array<{
    actionType: string;
    objective: string;
    dependencies: string[];
  }>;
  requiredEvidenceIds: string[];
  riskRules: string[];
  verificationPlan: Record<string, unknown>;
  createdAt: string;
  explanation: string;
  boundary: string;
};

const finite = (value: unknown): number | null => {
  // Missing observations are not measured zeros. This boundary receives typed
  // experiment results, so strings, booleans and containers are not numbers.
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

const clamp = (value: number, minimum = 0, maximum = 1) =>
  Math.max(minimum, Math.min(maximum, value));

const round = (value: number, digits = 6) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const text = (value: unknown, limit = 180) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "";

const requiredText = (label: string, value: unknown, limit = 300) => {
  const resolved = text(value, limit);
  if (!resolved) throw new Error(`${label} is required for Outcome Learning v9.38.`);
  return resolved;
};

const normalizeDimension = (value: unknown, fallback = "unknown", limit = 80) => {
  const normalized = text(value, limit)
    .toLocaleLowerCase("en")
    .replace(/[^\p{L}\p{N}._+-]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || fallback;
};

function normalizeForStableJson(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(normalizeForStableJson);
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, normalizeForStableJson(item)]),
  );
}

export const stableOutcomeJson = (value: unknown) => JSON.stringify(normalizeForStableJson(value));

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function marketSizeBand(value: unknown): MarketSizeBand {
  const normalized = normalizeDimension(value);
  return normalized === "micro" || normalized === "small" || normalized === "medium" || normalized === "large"
    ? normalized
    : "unknown";
}

export function classifyStartingState(aggregation: LearningAggregation, value: number | null) {
  value = finite(value);
  if (value === null) return "unknown";
  if (value === 0) return "zero";
  if (aggregation === "rate") {
    if (value < 0.02) return "rate-under-2pct";
    if (value < 0.05) return "rate-2-to-5pct";
    if (value < 0.15) return "rate-5-to-15pct";
    if (value < 0.30) return "rate-15-to-30pct";
    return "rate-30pct-plus";
  }
  if (value < 10) return "count-1-to-9";
  if (value < 50) return "count-10-to-49";
  if (value < 200) return "count-50-to-199";
  return "count-200-plus";
}

export function classifyTimeHorizon(days: number) {
  if (days <= 7) return "up-to-7-days";
  if (days <= 30) return "8-to-30-days";
  if (days <= 90) return "31-to-90-days";
  return "91-days-plus";
}

export function classifyConfidence(value: number | null) {
  value = finite(value);
  if (value === null) return "unknown";
  if (value < 60) return "under-60";
  if (value < 80) return "60-to-79";
  if (value < 90) return "80-to-89";
  return "90-plus";
}

function observationVolumeBand(
  baselineSampleSize: number,
  outcomeSampleSize: number,
  minimumSamplePerWindow: number,
) {
  const minimumObserved = Math.min(baselineSampleSize, outcomeSampleSize);
  if (minimumObserved < minimumSamplePerWindow) return "below-locked-minimum";
  if (minimumObserved >= minimumSamplePerWindow * 5) return "five-times-minimum-plus";
  if (minimumObserved >= minimumSamplePerWindow * 2) return "two-to-five-times-minimum";
  return "meets-locked-minimum";
}

function normalizeDimensions(input: {
  vertical: unknown;
  marketSizeBand?: unknown;
  startingStateBand: unknown;
  actionType: unknown;
  primaryMetric: unknown;
  aggregation: unknown;
  goalDirection: unknown;
  timeHorizonBand: unknown;
  confidenceBand: unknown;
}): OutcomeLearningDimensions {
  const aggregation = input.aggregation === "count" ? "count" : input.aggregation === "rate" ? "rate" : null;
  const goalDirection = input.goalDirection === "increase" ? "increase" : input.goalDirection === "decrease" ? "decrease" : null;
  if (!aggregation) throw new Error("Outcome Learning aggregation must be count or rate.");
  if (!goalDirection) throw new Error("Outcome Learning goal direction must be increase or decrease.");
  return {
    vertical: normalizeDimension(input.vertical),
    marketSizeBand: marketSizeBand(input.marketSizeBand),
    startingStateBand: normalizeDimension(input.startingStateBand),
    actionType: normalizeDimension(input.actionType),
    primaryMetric: normalizeDimension(input.primaryMetric),
    aggregation,
    goalDirection,
    timeHorizonBand: normalizeDimension(input.timeHorizonBand),
    confidenceBand: normalizeDimension(input.confidenceBand),
  };
}

export async function createOutcomeLearningRecord(input: {
  workspaceId: string;
  businessId: string;
  vertical: string;
  marketSizeBand?: MarketSizeBand | string;
  experiment: {
    experimentId: string;
    experimentHash: string;
    verificationReceiptId: string;
    actionId: string;
    actionContractHash: string;
    primaryMetric: string;
    aggregation: LearningAggregation;
    goalDirection: LearningGoalDirection;
    outcomeWindow: { start: string; end: string };
    decisionRule: { minimumSamplePerWindow: number };
  };
  evaluation: {
    status: string;
    outcome: string;
    baselineValue: number | null;
    outcomeValue: number | null;
    absoluteDelta: number | null;
    relativeDelta: number | null;
    baselineSampleSize: number;
    outcomeSampleSize: number;
    attribution?: string;
  };
  action: {
    actionType: string;
    confidence?: number | null;
  };
  baselineObservationHash: string;
  outcomeObservationHash: string;
  recordedAt: string;
}): Promise<OutcomeLearningRecord> {
  const workspaceId = requiredText("Workspace id", input.workspaceId);
  const businessId = requiredText("Business id", input.businessId);
  const experimentId = requiredText("Experiment id", input.experiment.experimentId);
  const experimentHash = requiredText("Experiment hash", input.experiment.experimentHash);
  const verificationReceiptId = requiredText("Verification receipt id", input.experiment.verificationReceiptId);
  const actionId = requiredText("Action id", input.experiment.actionId);
  const actionContractHash = requiredText("Action contract hash", input.experiment.actionContractHash);
  const baselineObservationHash = requiredText("Baseline observation hash", input.baselineObservationHash);
  const outcomeObservationHash = requiredText("Outcome observation hash", input.outcomeObservationHash);
  const recordedAt = new Date(requiredText("Recorded at", input.recordedAt)).toISOString();
  if (input.evaluation.status !== "evaluated") {
    throw new Error("Only a completed deterministic experiment evaluation can enter Outcome Learning.");
  }
  const outcome = input.evaluation.outcome as LearningOutcome;
  if (!["winner", "neutral", "regression", "inconclusive"].includes(outcome)) {
    throw new Error("Outcome Learning accepts only winner, neutral, regression or inconclusive evaluations.");
  }
  const start = Date.parse(input.experiment.outcomeWindow.start);
  const end = Date.parse(input.experiment.outcomeWindow.end);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    throw new Error("The locked outcome window is invalid.");
  }
  const timeHorizonDays = Math.max(1, Math.round((end - start) / 86_400_000));
  const minimumSamplePerWindow = Math.max(1, Math.trunc(finite(input.experiment.decisionRule.minimumSamplePerWindow) || 0));
  const baselineSampleSize = Math.max(0, Math.trunc(finite(input.evaluation.baselineSampleSize) || 0));
  const outcomeSampleSize = Math.max(0, Math.trunc(finite(input.evaluation.outcomeSampleSize) || 0));
  const baselineValue = finite(input.evaluation.baselineValue);
  const outcomeValue = finite(input.evaluation.outcomeValue);
  const absoluteDelta = finite(input.evaluation.absoluteDelta);
  const relativeDelta = finite(input.evaluation.relativeDelta);
  const actionConfidence = finite(input.action.confidence);
  const dimensions = normalizeDimensions({
    vertical: input.vertical,
    marketSizeBand: input.marketSizeBand,
    startingStateBand: classifyStartingState(input.experiment.aggregation, baselineValue),
    actionType: input.action.actionType,
    primaryMetric: input.experiment.primaryMetric,
    aggregation: input.experiment.aggregation,
    goalDirection: input.experiment.goalDirection,
    timeHorizonBand: classifyTimeHorizon(timeHorizonDays),
    confidenceBand: classifyConfidence(actionConfidence === null ? null : clamp(actionConfidence, 0, 100)),
  });
  const idempotencyKey = `${workspaceId}:${experimentId}:outcome-learning:v${OUTCOME_LEARNING_VERSION}`;
  const immutable = {
    schemaVersion: 1 as const,
    engineVersion: OUTCOME_LEARNING_VERSION,
    recordId: `learning:${experimentId}`,
    workspaceId,
    businessId,
    experimentId,
    experimentHash,
    actionId,
    actionContractHash,
    verificationReceiptId,
    baselineObservationHash,
    outcomeObservationHash,
    outcome,
    ...dimensions,
    baselineValue,
    outcomeValue,
    absoluteDelta,
    relativeDelta,
    baselineSampleSize,
    outcomeSampleSize,
    minimumSamplePerWindow,
    timeHorizonDays,
    observationVolumeBand: observationVolumeBand(baselineSampleSize, outcomeSampleSize, minimumSamplePerWindow),
    idempotencyKey,
    recordedAt,
    attribution: text(input.evaluation.attribution, 800) || "Observed after the verified action; causality is not claimed.",
    boundary: OUTCOME_LEARNING_BOUNDARY,
  };
  return {
    ...immutable,
    learningHash: await sha256(stableOutcomeJson(immutable)),
  };
}

const mean = (values: number[]) => values.length
  ? round(values.reduce((sum, value) => sum + value, 0) / values.length)
  : null;

const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
};

function wilson(successes: number, total: number) {
  if (!total) return { lower: null, upper: null };
  const z = 1.96;
  const probability = successes / total;
  const denominator = 1 + (z ** 2) / total;
  const centre = probability + (z ** 2) / (2 * total);
  const spread = z * Math.sqrt((probability * (1 - probability) + (z ** 2) / (4 * total)) / total);
  return {
    lower: round(clamp((centre - spread) / denominator)),
    upper: round(clamp((centre + spread) / denominator)),
  };
}

const dimensionFingerprint = (dimensions: OutcomeLearningDimensions) => stableOutcomeJson(dimensions);

export async function aggregateOutcomePatterns(
  records: OutcomeLearningRecord[],
  aggregatedAt: string,
): Promise<OutcomePatternStatistic[]> {
  const timestamp = new Date(requiredText("Aggregated at", aggregatedAt)).toISOString();
  const unique = Array.from(new Map(records.map((record) => [record.learningHash, record])).values());
  const groups = new Map<string, OutcomeLearningRecord[]>();
  for (const record of unique) {
    const dimensions = normalizeDimensions(record);
    const key = dimensionFingerprint(dimensions);
    groups.set(key, [...(groups.get(key) || []), record]);
  }
  const statistics: OutcomePatternStatistic[] = [];
  for (const [fingerprint, group] of groups.entries()) {
    const dimensions = normalizeDimensions(group[0]);
    const winnerCount = group.filter((item) => item.outcome === "winner").length;
    const neutralCount = group.filter((item) => item.outcome === "neutral").length;
    const regressionCount = group.filter((item) => item.outcome === "regression").length;
    const inconclusiveCount = group.filter((item) => item.outcome === "inconclusive").length;
    const sampleCount = group.length;
    const conclusiveCount = winnerCount + neutralCount + regressionCount;
    const directionalSampleCount = winnerCount + regressionCount;
    const distinctBusinessCount = new Set(group.map((item) => `${item.workspaceId}:${item.businessId}`)).size;
    const distinctWorkspaceCount = new Set(group.map((item) => item.workspaceId)).size;
    const eligibilityReasons = [
      sampleCount < OUTCOME_PATTERN_PRIVACY.minimumSamples
        ? `Requires at least ${OUTCOME_PATTERN_PRIVACY.minimumSamples} opted-in samples.`
        : "",
      distinctBusinessCount < OUTCOME_PATTERN_PRIVACY.minimumDistinctBusinesses
        ? `Requires at least ${OUTCOME_PATTERN_PRIVACY.minimumDistinctBusinesses} distinct businesses.`
        : "",
      distinctWorkspaceCount < OUTCOME_PATTERN_PRIVACY.minimumDistinctWorkspaces
        ? `Requires at least ${OUTCOME_PATTERN_PRIVACY.minimumDistinctWorkspaces} distinct workspaces.`
        : "",
      directionalSampleCount < OUTCOME_PATTERN_PRIVACY.minimumDirectionalSamples
        ? `Requires at least ${OUTCOME_PATTERN_PRIVACY.minimumDirectionalSamples} winner/regression observations.`
        : "",
    ].filter(Boolean);
    const eligible = eligibilityReasons.length === 0;
    const observedWinnerRate = sampleCount ? round(winnerCount / sampleCount) : 0;
    const regressionRate = sampleCount ? round(regressionCount / sampleCount) : 0;
    const neutralRate = sampleCount ? round(neutralCount / sampleCount) : 0;
    const inconclusiveRate = sampleCount ? round(inconclusiveCount / sampleCount) : 0;
    const directionalWinnerRate = directionalSampleCount ? round(winnerCount / directionalSampleCount) : null;
    const interval = wilson(winnerCount, directionalSampleCount);
    const absoluteDeltas = group.map((item) => finite(item.absoluteDelta)).filter((value): value is number => value !== null);
    const relativeDeltas = group.map((item) => finite(item.relativeDelta)).filter((value): value is number => value !== null);
    const volumeReliability = Math.min(1, Math.log10(sampleCount + 1) / Math.log10(21));
    const playbookScore = eligible
      ? round(100 * (
          0.45 * (interval.lower || 0) +
          0.25 * observedWinnerRate +
          0.15 * (1 - regressionRate) +
          0.15 * volumeReliability
        ), 2)
      : 0;
    const patternSeed = {
      schemaVersion: 1 as const,
      engineVersion: OUTCOME_LEARNING_VERSION,
      ...dimensions,
      sampleCount,
      distinctBusinessCount,
      distinctWorkspaceCount,
      winnerCount,
      neutralCount,
      regressionCount,
      inconclusiveCount,
      conclusiveCount,
      directionalSampleCount,
      observedWinnerRate,
      regressionRate,
      neutralRate,
      inconclusiveRate,
      directionalWinnerRate,
      wilsonLowerBound: interval.lower,
      wilsonUpperBound: interval.upper,
      meanAbsoluteDelta: mean(absoluteDeltas),
      medianAbsoluteDelta: median(absoluteDeltas),
      meanRelativeDelta: mean(relativeDeltas),
      medianRelativeDelta: median(relativeDeltas),
      eligible,
      eligibilityReasons,
      playbookScore,
      boundary: OUTCOME_LEARNING_BOUNDARY,
    };
    const dimensionHash = await sha256(fingerprint);
    statistics.push({
      ...patternSeed,
      patternId: `pattern:${dimensionHash.slice(0, 32)}`,
      patternHash: await sha256(stableOutcomeJson(patternSeed)),
      aggregatedAt: timestamp,
    });
  }
  return statistics.sort((left, right) =>
    right.playbookScore - left.playbookScore ||
    right.sampleCount - left.sampleCount ||
    left.patternId.localeCompare(right.patternId));
}

export async function compileOutcomeBackedPlaybook(input: {
  businessId: string;
  action: {
    id: string;
    actionContractHash: string;
    actionType: string;
    objective: string;
    dependencies?: string[];
    evidenceClaimIds?: string[];
    verificationPlan?: Record<string, unknown>;
  };
  context: OutcomeLearningDimensions;
  patterns: OutcomePatternStatistic[];
  createdAt: string;
}): Promise<OutcomeBackedPlaybookRecommendation | null> {
  const businessId = requiredText("Business id", input.businessId);
  const actionId = requiredText("Action id", input.action.id);
  const actionContractHash = requiredText("Action contract hash", input.action.actionContractHash);
  const actionType = normalizeDimension(input.action.actionType);
  const context = normalizeDimensions(input.context);
  if (context.actionType !== actionType) {
    throw new Error("The playbook context must match the immutable GrowthAction type.");
  }
  const exactFingerprint = dimensionFingerprint(context);
  const candidates = input.patterns
    .filter((pattern) => pattern.eligible)
    .filter((pattern) => dimensionFingerprint(normalizeDimensions(pattern)) === exactFingerprint)
    .filter((pattern) => pattern.regressionRate <= 0.25)
    .filter((pattern) => (pattern.wilsonLowerBound || 0) >= 0.35)
    .sort((left, right) => right.playbookScore - left.playbookScore || right.sampleCount - left.sampleCount || left.patternId.localeCompare(right.patternId));
  const pattern = candidates[0];
  if (!pattern) return null;
  const createdAt = new Date(requiredText("Created at", input.createdAt)).toISOString();
  const requiredEvidenceIds = Array.from(new Set((input.action.evidenceClaimIds || []).map(String).filter(Boolean))).sort();
  const seed = {
    schemaVersion: 1 as const,
    engineVersion: OUTCOME_LEARNING_VERSION,
    playbookId: "outcome-backed-action-v1" as const,
    status: "advisory" as const,
    businessId,
    actionId,
    actionContractHash,
    actionType,
    objective: requiredText("Action objective", input.action.objective, 500),
    sourcePatternId: pattern.patternId,
    sourcePatternHash: pattern.patternHash,
    score: pattern.playbookScore,
    matchedConditions: context,
    observedStatistics: {
      sampleCount: pattern.sampleCount,
      distinctBusinessCount: pattern.distinctBusinessCount,
      distinctWorkspaceCount: pattern.distinctWorkspaceCount,
      winnerCount: pattern.winnerCount,
      neutralCount: pattern.neutralCount,
      regressionCount: pattern.regressionCount,
      inconclusiveCount: pattern.inconclusiveCount,
      observedWinnerRate: pattern.observedWinnerRate,
      regressionRate: pattern.regressionRate,
      directionalWinnerRate: pattern.directionalWinnerRate,
      wilsonLowerBound: pattern.wilsonLowerBound,
      wilsonUpperBound: pattern.wilsonUpperBound,
    },
    tasks: [{
      actionType,
      objective: requiredText("Action objective", input.action.objective, 500),
      dependencies: Array.from(new Set((input.action.dependencies || []).map(String).filter(Boolean))).sort(),
    }],
    requiredEvidenceIds,
    riskRules: [
      "This recommendation cannot change autonomy, policy, approval, risk or budget decisions.",
      "The exact GrowthAction must pass current connector capability and deterministic authorization checks.",
      "Execution requires its own durable workflow, independent verification receipt and new formal outcome window.",
      "Never convert an observed pattern into a causal or guaranteed commercial claim.",
    ],
    verificationPlan: {
      ...(input.action.verificationPlan || {}),
      independentVerificationRequired: true,
      formalExperimentRequired: true,
      attribution: "observed-pattern-only",
    },
    createdAt,
    explanation: `This advisory playbook matched ${pattern.sampleCount} anonymized opted-in outcome records across ${pattern.distinctBusinessCount} businesses and ${pattern.distinctWorkspaceCount} workspaces. The observed winner rate was ${(pattern.observedWinnerRate * 100).toFixed(1)}%; association is not causality.`,
    boundary: OUTCOME_LEARNING_BOUNDARY,
  };
  const recommendationHash = await sha256(stableOutcomeJson({
    ...seed,
    createdAt: undefined,
  }));
  return {
    ...seed,
    recommendationId: `playbook:${actionId}:${recommendationHash.slice(0, 20)}`,
    recommendationHash,
  };
}

export function outcomeLearningEvidenceClaims(input: {
  record?: Record<string, unknown> | null;
  recommendation?: Record<string, unknown> | null;
  observedAt: string;
  evidenceIds?: string[];
}): CanonicalEvidenceInput[] {
  const evidenceIds = Array.from(new Set((input.evidenceIds || []).map(String).filter(Boolean)));
  const provider = "growth-os-outcome-learning";
  const claims: CanonicalEvidenceInput[] = [];
  if (input.record) {
    claims.push({
      field: "learning.record",
      value: input.record,
      provenance: "calculated",
      qualityState: input.record.outcome === "inconclusive" ? "supported" : "verified",
      provider,
      observedAt: input.observedAt,
      scope: {
        recordId: input.record.recordId,
        experimentId: input.record.experimentId,
        actionId: input.record.actionId,
        learningHash: input.record.learningHash,
        engineVersion: OUTCOME_LEARNING_VERSION,
      },
      evidenceIds,
      note: OUTCOME_LEARNING_BOUNDARY,
    });
  }
  if (input.recommendation) {
    claims.push({
      field: "playbook.recommendation",
      value: input.recommendation,
      provenance: "calculated",
      qualityState: "supported",
      provider,
      observedAt: input.observedAt,
      scope: {
        recommendationId: input.recommendation.recommendationId,
        actionId: input.recommendation.actionId,
        sourcePatternId: input.recommendation.sourcePatternId,
        recommendationHash: input.recommendation.recommendationHash,
        engineVersion: OUTCOME_LEARNING_VERSION,
      },
      evidenceIds,
      note: OUTCOME_LEARNING_BOUNDARY,
    });
  }
  return claims;
}
