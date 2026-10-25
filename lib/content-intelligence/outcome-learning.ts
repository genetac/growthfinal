import type { ContentIntelligenceRepositories } from "./repositories.ts";
import type {
  ContentArtifact,
  ContentExperimentLink,
  ContentLearningOutcome,
  ContentLearningRecord,
  ContentLearningSubjectKind,
  ContentLearningSubjectSummary,
  ContentOutcomeSourceKind,
  ContentPerformanceObservation,
  RepositoryScope,
} from "./types.ts";

export const CONTENT_OUTCOME_LEARNING_VERSION = "csi14-content-outcome-learning-v1" as const;
export const CONTENT_OUTCOME_LEARNING_BOUNDARY =
  "Content outcome learning is advisory. It binds verified outcomes to exact immutable artifact revisions, preserves NOT_MEASURED as unknown, keeps observational association separate from controlled experiment evidence, never rewrites canonical Evidence/Claims, and never grants execution permission.";

const SUCCESS_OUTCOMES = new Set([
  "positive-reply", "meeting-booked", "proposal-accepted", "contract-won",
  "published", "indexed", "verified-backlink", "citation", "mention",
]);
const FAILURE_OUTCOMES = new Set([
  "bounce", "proposal-rejected", "contract-lost", "rejected", "lost-placement",
]);
const NEUTRAL_OUTCOMES = new Set(["reply", "proposal-viewed", "opened", "delivered"]);

const OUTCOME_TYPES_BY_ARTIFACT: Record<string, Set<string>> = {
  "sales-pitch": new Set(["delivered", "opened", "reply", "positive-reply", "meeting-booked", "proposal-accepted", "proposal-rejected", "contract-won", "contract-lost", "bounce"]),
  "cold-email": new Set(["delivered", "opened", "reply", "positive-reply", "meeting-booked", "proposal-accepted", "proposal-rejected", "contract-won", "contract-lost", "bounce"]),
  "follow-up-email": new Set(["delivered", "opened", "reply", "positive-reply", "meeting-booked", "proposal-accepted", "proposal-rejected", "contract-won", "contract-lost", "bounce"]),
  proposal: new Set(["proposal-viewed", "proposal-accepted", "proposal-rejected", "contract-won", "contract-lost", "contract-value", "time-to-response"]),
  "backlink-outreach": new Set(["delivered", "reply", "positive-reply", "verified-backlink", "citation", "mention", "lost-placement", "bounce"]),
  "backlink-plan": new Set(["verified-backlink", "citation", "mention", "lost-placement"]),
  "seo-plan": new Set(["published", "indexed", "impressions", "clicks", "position", "conversion", "conversion-rate"]),
  "keyword-plan": new Set(["indexed", "impressions", "clicks", "position", "conversion", "conversion-rate"]),
  "landing-page": new Set(["published", "indexed", "impressions", "clicks", "position", "conversion", "conversion-rate"]),
  "article-draft": new Set(["published", "indexed", "impressions", "clicks", "position", "conversion", "conversion-rate"]),
  "gbp-post": new Set(["published", "impressions", "clicks", "conversion", "conversion-rate"]),
  "local-page": new Set(["published", "indexed", "impressions", "clicks", "position", "conversion", "conversion-rate"]),
  "client-report": new Set([]),
  "content-brief": new Set([]),
};

function normalizeText(value: unknown, limit = 300) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "";
}

function finite(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function clamp(value: number, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function stableValue(value: unknown): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(stableValue);
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, stableValue(item)]),
  );
}

export function stableContentLearningJson(value: unknown) {
  return JSON.stringify(stableValue(value));
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function validateWindow(start: string | null | undefined, end: string | null | undefined) {
  if (!start && !end) return;
  if (!start || !end) throw new Error("Outcome measurement windows require both windowStart and windowEnd.");
  const from = Date.parse(start);
  const to = Date.parse(end);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) throw new Error("Outcome measurement window must be valid and end after it starts.");
}

export function allowedOutcomeTypesForArtifact(artifact: ContentArtifact) {
  return [...(OUTCOME_TYPES_BY_ARTIFACT[artifact.type] || new Set<string>())];
}

export function classifyContentOutcome(observation: ContentPerformanceObservation): ContentLearningOutcome {
  if (!observation.measured || observation.verified !== true) return "unknown";
  if (SUCCESS_OUTCOMES.has(observation.outcomeType)) return "success";
  if (FAILURE_OUTCOMES.has(observation.outcomeType)) return "failure";
  if (NEUTRAL_OUTCOMES.has(observation.outcomeType)) return "neutral";
  return "unknown";
}

export async function createContentPerformanceObservation(input: {
  artifact: ContentArtifact;
  outcomeType: string;
  measured: boolean;
  valueNumeric?: number | null;
  valueText?: string | null;
  evidenceIds?: string[];
  sourceKind?: ContentOutcomeSourceKind;
  sourceRef?: string | null;
  unit?: string | null;
  windowStart?: string | null;
  windowEnd?: string | null;
  experimentId?: string | null;
  verificationReceiptId?: string | null;
  verified?: boolean;
  observedAt: string;
}): Promise<ContentPerformanceObservation> {
  const artifact = input.artifact;
  const outcomeType = normalizeText(input.outcomeType, 80).toLowerCase();
  if (!outcomeType) throw new Error("outcomeType is required.");
  const allowed = OUTCOME_TYPES_BY_ARTIFACT[artifact.type] || new Set<string>();
  if (!allowed.has(outcomeType)) throw new Error(`Outcome ${outcomeType} is not valid for artifact type ${artifact.type}.`);
  if (artifact.status === "blocked" || artifact.status === "rejected") {
    throw new Error("Blocked or rejected artifact revisions cannot receive performance outcomes.");
  }
  validateWindow(input.windowStart, input.windowEnd);
  const observedAtMs = Date.parse(input.observedAt);
  if (!Number.isFinite(observedAtMs)) throw new Error("observedAt must be a valid timestamp.");

  const measured = input.measured === true;
  const verified = input.verified === true;
  const valueNumeric = finite(input.valueNumeric);
  const valueText = normalizeText(input.valueText, 500) || null;
  const evidenceIds = [...new Set((input.evidenceIds || []).map((value) => normalizeText(value, 160)).filter(Boolean))];
  const sourceKind: ContentOutcomeSourceKind = input.sourceKind || "system";
  const sourceRef = normalizeText(input.sourceRef, 500) || null;
  const verificationReceiptId = normalizeText(input.verificationReceiptId, 160) || null;
  const experimentId = normalizeText(input.experimentId, 160) || null;

  if (!measured) {
    if (valueNumeric !== null) throw new Error("NOT_MEASURED outcome cannot carry a numeric value.");
    if (verified) throw new Error("NOT_MEASURED outcome cannot be marked verified.");
    if (experimentId) throw new Error("NOT_MEASURED outcome cannot claim experiment lineage.");
  } else {
    if (!verified) throw new Error("Measured outcome must be verified before it can enter content learning.");
    if (!sourceRef) throw new Error("Verified measured outcome requires a sourceRef.");
    if (!evidenceIds.length) throw new Error("Verified measured outcome requires evidenceIds.");
  }
  if (experimentId && !verificationReceiptId) {
    throw new Error("Experiment-linked outcome requires a verificationReceiptId.");
  }

  const identity = await sha256(stableContentLearningJson({
    artifactId: artifact.id, outcomeType, measured, valueNumeric, valueText, evidenceIds,
    sourceKind, sourceRef, windowStart: input.windowStart || null, windowEnd: input.windowEnd || null,
    experimentId, verificationReceiptId, observedAt: input.observedAt,
  }));

  return {
    id: `cpo_${identity.slice(0, 24)}`,
    workspaceId: artifact.workspaceId,
    businessId: artifact.businessId,
    artifactId: artifact.id,
    outcomeType,
    valueNumeric,
    valueText,
    measured,
    evidenceIds,
    sourceKind,
    sourceRef,
    unit: normalizeText(input.unit, 50) || null,
    windowStart: input.windowStart || null,
    windowEnd: input.windowEnd || null,
    experimentId,
    verificationReceiptId,
    verified,
    observedAt: input.observedAt,
  };
}

function learningSubjects(artifact: ContentArtifact): Array<{ kind: ContentLearningSubjectKind; key: string }> {
  const subjects: Array<{ kind: ContentLearningSubjectKind; key: string }> = [
    { kind: "artifact-type", key: artifact.type },
    { kind: "generator-model", key: artifact.generatorModel },
  ];
  if (artifact.voiceProfileId) subjects.push({ kind: "voice-profile", key: artifact.voiceProfileId });
  return subjects.filter((row) => Boolean(normalizeText(row.key, 160)));
}

export async function buildObservationalLearningRecords(input: {
  artifact: ContentArtifact;
  observation: ContentPerformanceObservation;
}): Promise<ContentLearningRecord[]> {
  const { artifact, observation } = input;
  if (artifact.id !== observation.artifactId || artifact.workspaceId !== observation.workspaceId || artifact.businessId !== observation.businessId) {
    throw new Error("Outcome observation must bind to the exact artifact revision and tenant.");
  }
  const outcome = classifyContentOutcome(observation);
  const confidence = outcome === "unknown" ? null : 0.5;
  const rows: ContentLearningRecord[] = [];
  for (const subject of learningSubjects(artifact)) {
    const idempotencyKey = `content-learning:${artifact.id}:${observation.id}:${subject.kind}:${subject.key}:observational`;
    const hash = await sha256(idempotencyKey);
    rows.push({
      id: `clr_${hash.slice(0, 24)}`,
      workspaceId: artifact.workspaceId,
      businessId: artifact.businessId,
      artifactId: artifact.id,
      experimentId: observation.experimentId || null,
      subjectKind: subject.kind,
      subjectKey: subject.key,
      outcome,
      mode: "observational",
      confidence,
      evidenceIds: observation.evidenceIds,
      detail: {
        outcomeType: observation.outcomeType,
        sourceKind: observation.sourceKind || "system",
        sourceRef: observation.sourceRef || null,
        valueNumeric: observation.valueNumeric,
        valueText: observation.valueText,
        associationOnly: true,
      },
      idempotencyKey,
      boundary: CONTENT_OUTCOME_LEARNING_BOUNDARY,
      recordedAt: observation.observedAt,
    });
  }
  return rows;
}

export async function recordArtifactOutcome(input: {
  repositories: ContentIntelligenceRepositories;
  scope: RepositoryScope;
  artifactId: string;
  outcome: Omit<Parameters<typeof createContentPerformanceObservation>[0], "artifact">;
}) {
  const artifact = await input.repositories.artifacts.getById(input.scope, input.artifactId);
  if (!artifact) throw new Error("Content artifact revision was not found in the active tenant scope.");
  const observation = await createContentPerformanceObservation({ artifact, ...input.outcome });
  await input.repositories.performance.insert(input.scope, observation);
  const learningRecords = await buildObservationalLearningRecords({ artifact, observation });
  for (const record of learningRecords) await input.repositories.learning.insert(input.scope, record);
  return { artifact, observation, learningRecords };
}

export async function prepareContentExperimentLink(input: {
  repositories: ContentIntelligenceRepositories;
  scope: RepositoryScope;
  experimentId: string;
  controlArtifactId: string;
  variantArtifactId: string;
  primaryMetric: string;
  aggregation: "count" | "rate" | "value";
  goalDirection: "increase" | "decrease";
  minimumSamplePerWindow: number;
  windowDays: number;
  sourceKind: ContentOutcomeSourceKind;
  createdAt: string;
}) {
  const control = await input.repositories.artifacts.getById(input.scope, input.controlArtifactId);
  const variant = await input.repositories.artifacts.getById(input.scope, input.variantArtifactId);
  if (!control || !variant) throw new Error("Both control and variant artifact revisions must exist in the active tenant scope.");
  if (control.id === variant.id) throw new Error("Control and variant must be different immutable artifact revisions.");
  if (control.workspaceId !== variant.workspaceId || control.businessId !== variant.businessId) throw new Error("Content experiment artifacts must belong to the same business and workspace.");
  if (control.type !== variant.type) throw new Error("Content experiment artifacts must have the same artifact type.");
  const primaryMetric = normalizeText(input.primaryMetric, 100);
  if (!primaryMetric) throw new Error("primaryMetric is required.");
  const minimumSamplePerWindow = Math.floor(Number(input.minimumSamplePerWindow));
  const windowDays = Math.floor(Number(input.windowDays));
  if (!Number.isFinite(minimumSamplePerWindow) || minimumSamplePerWindow < 1) throw new Error("minimumSamplePerWindow must be at least 1.");
  if (!Number.isFinite(windowDays) || windowDays < 1 || windowDays > 365) throw new Error("windowDays must be between 1 and 365.");
  const experimentId = normalizeText(input.experimentId, 160);
  if (!experimentId) throw new Error("experimentId is required.");
  const hash = await sha256(stableContentLearningJson({ experimentId, control: control.id, variant: variant.id, primaryMetric }));
  const link: ContentExperimentLink = {
    id: `cel_${hash.slice(0, 24)}`,
    workspaceId: control.workspaceId,
    businessId: control.businessId,
    experimentId,
    controlArtifactId: control.id,
    variantArtifactId: variant.id,
    artifactType: control.type,
    primaryMetric,
    measurementContract: {
      aggregation: input.aggregation,
      goalDirection: input.goalDirection,
      minimumSamplePerWindow,
      windowDays,
      sourceKind: input.sourceKind,
    },
    status: "prepared",
    createdAt: input.createdAt,
  };
  await input.repositories.experiments.insert(input.scope, link);
  return link;
}

export async function buildExperimentLearningRecords(input: {
  artifact: ContentArtifact;
  link: ContentExperimentLink;
  evaluation: { status: string; outcome: "winner" | "neutral" | "regression" | "inconclusive"; baselineValue: number | null; outcomeValue: number | null; absoluteDelta: number | null; relativeDelta: number | null };
  evidenceIds: string[];
  verificationReceiptId: string;
  recordedAt: string;
}): Promise<ContentLearningRecord[]> {
  const { artifact, link, evaluation } = input;
  if (artifact.id !== link.variantArtifactId) throw new Error("Experiment learning must bind to the exact variant artifact revision.");
  if (artifact.workspaceId !== link.workspaceId || artifact.businessId !== link.businessId) throw new Error("Experiment learning tenant mismatch.");
  if (evaluation.status !== "evaluated") throw new Error("Only completed evaluated experiments can create experiment learning.");
  const outcome: ContentLearningOutcome = evaluation.outcome === "winner" ? "success"
    : evaluation.outcome === "regression" ? "failure"
      : evaluation.outcome === "neutral" ? "neutral" : "inconclusive";
  const confidence = evaluation.outcome === "inconclusive" ? 0.5 : 0.9;
  const evidenceIds = [...new Set(input.evidenceIds.map((value) => normalizeText(value, 160)).filter(Boolean))];
  if (!evidenceIds.length) throw new Error("Experiment learning requires evidenceIds.");
  if (!normalizeText(input.verificationReceiptId, 160)) throw new Error("Experiment learning requires a verification receipt.");
  const rows: ContentLearningRecord[] = [];
  for (const subject of learningSubjects(artifact)) {
    const idempotencyKey = `content-learning:${artifact.id}:${link.experimentId}:${subject.kind}:${subject.key}:experiment`;
    const hash = await sha256(idempotencyKey);
    rows.push({
      id: `clr_${hash.slice(0, 24)}`,
      workspaceId: artifact.workspaceId,
      businessId: artifact.businessId,
      artifactId: artifact.id,
      experimentId: link.experimentId,
      subjectKind: subject.kind,
      subjectKey: subject.key,
      outcome,
      mode: "experiment",
      confidence,
      evidenceIds,
      detail: {
        primaryMetric: link.primaryMetric,
        verificationReceiptId: input.verificationReceiptId,
        evaluationOutcome: evaluation.outcome,
        baselineValue: finite(evaluation.baselineValue),
        outcomeValue: finite(evaluation.outcomeValue),
        absoluteDelta: finite(evaluation.absoluteDelta),
        relativeDelta: finite(evaluation.relativeDelta),
        causalClaim: false,
      },
      idempotencyKey,
      boundary: CONTENT_OUTCOME_LEARNING_BOUNDARY,
      recordedAt: input.recordedAt,
    });
  }
  return rows;
}

function emptyCounts() {
  return { successes: 0, failures: 0, neutral: 0, inconclusive: 0, unknown: 0, samples: 0, successRate: null as number | null };
}

export function summarizeContentLearning(records: ContentLearningRecord[]): ContentLearningSubjectSummary[] {
  const grouped = new Map<string, { kind: ContentLearningSubjectKind; key: string; observational: ReturnType<typeof emptyCounts>; experiment: ReturnType<typeof emptyCounts> }>();
  for (const record of records) {
    const groupKey = `${record.subjectKind}\u0000${record.subjectKey}`;
    const group = grouped.get(groupKey) || { kind: record.subjectKind, key: record.subjectKey, observational: emptyCounts(), experiment: emptyCounts() };
    const bucket = record.mode === "experiment" ? group.experiment : group.observational;
    bucket.samples += 1;
    if (record.outcome === "success") bucket.successes += 1;
    else if (record.outcome === "failure") bucket.failures += 1;
    else if (record.outcome === "neutral") bucket.neutral += 1;
    else if (record.outcome === "inconclusive") bucket.inconclusive += 1;
    else bucket.unknown += 1;
    grouped.set(groupKey, group);
  }
  const summaries: ContentLearningSubjectSummary[] = [];
  for (const group of grouped.values()) {
    for (const bucket of [group.observational, group.experiment]) {
      const directional = bucket.successes + bucket.failures;
      bucket.successRate = directional > 0 ? Math.round((bucket.successes / directional) * 1000) / 1000 : null;
    }
    let advisoryPreference: ContentLearningSubjectSummary["advisoryPreference"] = "insufficient-evidence";
    let reason = "No controlled content experiment evidence is strong enough to alter future preference.";
    if (group.experiment.successes + group.experiment.failures >= 3 && group.experiment.successRate !== null) {
      if (group.experiment.successRate >= 0.67) {
        advisoryPreference = "prefer";
        reason = `Controlled content experiments observed ${group.experiment.successes} success(es) and ${group.experiment.failures} failure(s); this is advisory and not a causal guarantee.`;
      } else if (group.experiment.successRate <= 0.33) {
        advisoryPreference = "avoid";
        reason = `Controlled content experiments observed ${group.experiment.successes} success(es) and ${group.experiment.failures} failure(s); this is advisory and not a causal guarantee.`;
      }
    } else if (group.observational.successes + group.observational.failures >= 5) {
      reason = `Observational history exists (${group.observational.samples} record(s)) but does not grant a preference without controlled experiment support.`;
    }
    summaries.push({
      subjectKind: group.kind,
      subjectKey: group.key,
      observational: group.observational,
      experiment: group.experiment,
      advisoryPreference,
      reason,
    });
  }
  return summaries.sort((a, b) => a.subjectKind.localeCompare(b.subjectKind) || a.subjectKey.localeCompare(b.subjectKey));
}

export async function persistExperimentLearning(input: {
  repositories: ContentIntelligenceRepositories;
  scope: RepositoryScope;
  experimentId: string;
  evaluation: { status: string; outcome: "winner" | "neutral" | "regression" | "inconclusive"; baselineValue: number | null; outcomeValue: number | null; absoluteDelta: number | null; relativeDelta: number | null };
  evidenceIds: string[];
  verificationReceiptId: string;
  recordedAt: string;
}) {
  const link = await input.repositories.experiments.getByExperimentId(input.scope, input.experimentId);
  if (!link) throw new Error("Content experiment link was not found in the active tenant scope.");
  const artifact = await input.repositories.artifacts.getById(input.scope, link.variantArtifactId);
  if (!artifact) throw new Error("Variant artifact revision was not found.");
  const records = await buildExperimentLearningRecords({
    artifact, link, evaluation: input.evaluation, evidenceIds: input.evidenceIds,
    verificationReceiptId: input.verificationReceiptId, recordedAt: input.recordedAt,
  });
  for (const record of records) await input.repositories.learning.insert(input.scope, record);
  return { link, artifact, records };
}

export async function getContentLearningState(input: {
  repositories: ContentIntelligenceRepositories;
  scope: RepositoryScope;
  artifactId?: string;
}) {
  const records = input.artifactId
    ? await input.repositories.learning.listForArtifact(input.scope, input.artifactId)
    : await input.repositories.learning.listForBusiness(input.scope, 500);
  const observations = input.artifactId
    ? await input.repositories.performance.listForArtifact(input.scope, input.artifactId)
    : [];
  const experiments = await input.repositories.experiments.listForBusiness(input.scope, 200);
  return {
    version: CONTENT_OUTCOME_LEARNING_VERSION,
    boundary: CONTENT_OUTCOME_LEARNING_BOUNDARY,
    records,
    observations,
    experiments,
    summaries: summarizeContentLearning(records),
  };
}
