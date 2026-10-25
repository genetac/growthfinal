import type { CanonicalEvidenceInput, ResolvedEvidenceFact } from "./canonical-evidence";


function stableEvidenceJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableEvidenceJson).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().filter((key) => object[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stableEvidenceJson(object[key])}`).join(",")}}`;
}

export const MONITORING_ENGINE_VERSION = "9.57" as const;
export const MONITORING_BOUNDARY =
  "v9.57 detects material state drift by comparing deterministic fingerprints of trusted evidence. Monitoring may hand a material change to the separate Continuous Autopilot coordinator, but the monitor itself never grants execution permission. Policy/autonomy, immutable action contracts, connector readiness, budgets and verification remain authoritative. Paid external provider refresh is still disabled by this monitoring profile.";

export type MonitoringSource =
  | "website"
  | "entity"
  | "verification"
  | "connectors"
  | "search-console"
  | "performance"
  | "business-profile"
  | "business-outcomes";

export type MonitoringChangeType = "changed" | "regression" | "recovery" | "added" | "removed";
export type MonitoringSeverity = "critical" | "high" | "medium" | "low" | "info";

export type MonitoringProfile = {
  schemaVersion: 1;
  engineVersion: typeof MONITORING_ENGINE_VERSION;
  enabled: boolean;
  cadenceHours: number;
  sources: MonitoringSource[];
  paidExternalEnabled: false;
  continuousAutopilotEnabled: boolean;
  thresholds: {
    lighthouseScoreDrop: number;
    cruxLcpRegressionMs: number;
    cruxInpRegressionMs: number;
    cruxClsRegression: number;
    searchMetricChangePercent: number;
    businessProfileMetricChangePercent: number;
    outcomeMetricChangePercent: number;
    reviewRatingDrop: number;
  };
  boundary: string;
};

export type MonitoringPoint = {
  key: string;
  source: MonitoringSource;
  field: string;
  scope: Record<string, unknown>;
  value: unknown;
  fingerprint: string;
  claimId: string;
  provider: string;
  provenance: string;
  qualityState: string;
  observedAt: string;
};

export type MonitoringSnapshot = {
  schemaVersion: 1;
  engineVersion: typeof MONITORING_ENGINE_VERSION;
  generatedAt: string;
  sources: MonitoringSource[];
  points: MonitoringPoint[];
  snapshotHash: string;
  boundary: string;
};

export type MonitoringChange = {
  id: string;
  source: MonitoringSource;
  pointKey: string;
  field: string;
  scope: Record<string, unknown>;
  changeType: MonitoringChangeType;
  severity: MonitoringSeverity;
  previousClaimId: string;
  currentClaimId: string;
  previousValue: unknown;
  currentValue: unknown;
  invalidatesVerification: boolean;
  requiresStrategyRecompile: boolean;
  requiresPolicyReevaluation: boolean;
  note: string;
};

const DEFAULT_SOURCES: MonitoringSource[] = ["website", "entity", "verification", "connectors", "business-outcomes"];

export function defaultMonitoringProfile(): MonitoringProfile {
  return {
    schemaVersion: 1,
    engineVersion: MONITORING_ENGINE_VERSION,
    enabled: true,
    cadenceHours: 24,
    sources: [...DEFAULT_SOURCES],
    paidExternalEnabled: false,
    continuousAutopilotEnabled: false,
    thresholds: {
      lighthouseScoreDrop: 10,
      cruxLcpRegressionMs: 500,
      cruxInpRegressionMs: 50,
      cruxClsRegression: 0.05,
      searchMetricChangePercent: 25,
      businessProfileMetricChangePercent: 25,
      outcomeMetricChangePercent: 25,
      reviewRatingDrop: 0.2,
    },
    boundary: MONITORING_BOUNDARY,
  };
}

const VALID_SOURCES = new Set<MonitoringSource>([
  "website",
  "entity",
  "verification",
  "connectors",
  "search-console",
  "performance",
  "business-profile",
  "business-outcomes",
]);

function clampNumber(value: unknown, fallback: number, min: number, max: number) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

export function normalizeMonitoringProfile(input: Partial<MonitoringProfile> | null | undefined): MonitoringProfile {
  const defaults = defaultMonitoringProfile();
  const sources = Array.isArray(input?.sources)
    ? Array.from(new Set(input!.sources.filter((value): value is MonitoringSource => VALID_SOURCES.has(value as MonitoringSource))))
    : defaults.sources;
  const thresholds = input?.thresholds || defaults.thresholds;
  return {
    ...defaults,
    enabled: input?.enabled !== false,
    cadenceHours: Math.round(clampNumber(input?.cadenceHours, defaults.cadenceHours, 1, 24 * 30)),
    sources: sources.length ? sources : defaults.sources,
    paidExternalEnabled: false,
    continuousAutopilotEnabled: input?.continuousAutopilotEnabled === true,
    thresholds: {
      lighthouseScoreDrop: clampNumber(thresholds.lighthouseScoreDrop, defaults.thresholds.lighthouseScoreDrop, 1, 100),
      cruxLcpRegressionMs: clampNumber(thresholds.cruxLcpRegressionMs, defaults.thresholds.cruxLcpRegressionMs, 50, 10_000),
      cruxInpRegressionMs: clampNumber(thresholds.cruxInpRegressionMs, defaults.thresholds.cruxInpRegressionMs, 10, 5_000),
      cruxClsRegression: clampNumber(thresholds.cruxClsRegression, defaults.thresholds.cruxClsRegression, 0.01, 1),
      searchMetricChangePercent: clampNumber(thresholds.searchMetricChangePercent, defaults.thresholds.searchMetricChangePercent, 1, 100),
      businessProfileMetricChangePercent: clampNumber(thresholds.businessProfileMetricChangePercent, defaults.thresholds.businessProfileMetricChangePercent, 1, 100),
      outcomeMetricChangePercent: clampNumber(thresholds.outcomeMetricChangePercent, defaults.thresholds.outcomeMetricChangePercent, 1, 100),
      reviewRatingDrop: clampNumber(thresholds.reviewRatingDrop, defaults.thresholds.reviewRatingDrop, 0.05, 2),
    },
    boundary: MONITORING_BOUNDARY,
  };
}

function sourceForField(field: string): MonitoringSource | null {
  if (field.startsWith("website.")) return "website";
  if (field.startsWith("entity.consistency.")) return "entity";
  if (field === "verification.receipt") return "verification";
  if (field === "connector.state" || field === "connector.action.match") return "connectors";
  if (field.startsWith("search.performance.") || field.startsWith("search.console.")) return "search-console";
  if (field.startsWith("performance.lab.") || field.startsWith("performance.field.")) return "performance";
  if (field.startsWith("businessProfile.performance.") || field.startsWith("business.profile.")) return "business-profile";
  if (field === "business.outcome.summary") return "business-outcomes";
  return null;
}

function shouldMonitorField(field: string) {
  if (field.startsWith("website.")) {
    return field.startsWith("website.check.") || [
      "website.finalUrl",
      "website.robots.status",
      "website.sitemap.status",
      "website.page.httpStatus",
      "website.page.title",
      "website.page.metaDescription",
      "website.page.h1Count",
      "website.page.canonical",
      "website.page.indexability",
      "website.page.mobileViewport",
      "website.page.schemaTypes",
      "website.entity.siteName",
      "website.entity.address",
      "website.entity.openingHours",
      "website.entity.socialProfile",
      "website.schema.entity",
      "website.contact.phone",
      "website.contact.email",
    ].includes(field);
  }
  if (field.startsWith("entity.consistency.")) return field !== "entity.consistency.run";
  if (field === "verification.receipt") return true;
  if (field === "connector.state" || field === "connector.action.match") return true;
  if (field.startsWith("search.performance.")) return true;
  if (["search.console.property", "search.console.permissionLevel"].includes(field)) return true;
  if (field.startsWith("performance.lab.")) return !field.endsWith("status") || field === "performance.lab.status";
  if (field.startsWith("performance.field.")) return true;
  if (field.startsWith("businessProfile.performance.")) return true;
  if (["business.profile.review.summary", "business.profile.location.state"].includes(field)) return true;
  if (field === "business.outcome.summary") return true;
  return false;
}

function monitoringScope(field: string, scope: Record<string, unknown>) {
  const volatile = new Set([
    "runId",
    "generatedAt",
    "observedAt",
    "capturedAt",
    "snapshotAt",
    "periodStart",
    "periodEnd",
    "collectionPeriodStart",
    "collectionPeriodEnd",
    "engineVersion",
    "frameworkVersion",
    "attemptNumber",
    // Ratings are derived from the measured value. Keeping them in identity
    // scope turns a value regression into an unrelated remove/add pair.
    "rating",
  ]);
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(scope || {})) {
    if (volatile.has(key)) continue;
    output[key] = value;
  }
  if (field === "verification.receipt") {
    return {
      workflowId: output.workflowId || "",
      actionId: output.actionId || "",
      receiptId: output.receiptId || "",
    };
  }
  return output;
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function monitoringValue(field: string, value: unknown) {
  if (field !== "business.outcome.summary" || !value || typeof value !== "object" || Array.isArray(value)) return value;
  const source = value as Record<string, unknown>;
  return {
    window: source.window,
    receiptCount: source.receiptCount,
    measuredReceiptCount: source.measuredReceiptCount,
    ownerReportedReceiptCount: source.ownerReportedReceiptCount,
    counts: source.counts,
    revenue: source.revenue,
    grossProfit: source.grossProfit,
    currency: source.currency,
    rates: source.rates,
  };
}

export async function buildMonitoringSnapshot(input: {
  facts: ResolvedEvidenceFact[];
  profile: MonitoringProfile;
  generatedAt?: string;
  freshAfterBySource?: Partial<Record<MonitoringSource, string>>;
  previousSnapshot?: MonitoringSnapshot | null;
  preserveSources?: MonitoringSource[];
}): Promise<MonitoringSnapshot> {
  const allowedSources = new Set(input.profile.sources);
  const preserveSources = new Set(input.preserveSources || []);
  const pointsByKey = new Map<string, MonitoringPoint>();
  for (const fact of input.facts) {
    const source = sourceForField(fact.field);
    if (!source || !allowedSources.has(source) || !shouldMonitorField(fact.field)) continue;
    if (preserveSources.has(source)) continue;
    const freshAfter = input.freshAfterBySource?.[source];
    if (freshAfter && Date.parse(fact.observedAt) < Date.parse(freshAfter)) continue;
    const scope = monitoringScope(fact.field, fact.scope || {});
    const key = `${fact.field}|${stableEvidenceJson(scope)}`;
    const value = monitoringValue(fact.field, fact.value);
    const fingerprint = await sha256(stableEvidenceJson({ field: fact.field, scope, value }));
    const point: MonitoringPoint = {
      key,
      source,
      field: fact.field,
      scope,
      value,
      fingerprint,
      claimId: fact.claimId,
      provider: fact.provider,
      provenance: fact.provenance,
      qualityState: fact.qualityState,
      observedAt: fact.observedAt,
    };
    const current = pointsByKey.get(key);
    const currentTime = current ? Date.parse(current.observedAt) : Number.NEGATIVE_INFINITY;
    const candidateTime = Date.parse(point.observedAt);
    if (
      !current ||
      candidateTime > currentTime ||
      (candidateTime === currentTime && point.claimId.localeCompare(current.claimId) > 0)
    ) {
      pointsByKey.set(key, point);
    }
  }
  if (input.previousSnapshot && preserveSources.size) {
    for (const point of input.previousSnapshot.points) {
      if (allowedSources.has(point.source) && preserveSources.has(point.source)) {
        pointsByKey.set(point.key, point);
      }
    }
  }
  const points = [...pointsByKey.values()];
  points.sort((a, b) => a.key.localeCompare(b.key));
  const generatedAt = input.generatedAt || new Date().toISOString();
  const snapshotHash = await sha256(stableEvidenceJson(points.map(({ key, fingerprint }) => ({ key, fingerprint }))));
  return {
    schemaVersion: 1,
    engineVersion: MONITORING_ENGINE_VERSION,
    generatedAt,
    sources: [...input.profile.sources],
    points,
    snapshotHash,
    boundary: MONITORING_BOUNDARY,
  };
}

function record(value: unknown) {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function stateToken(point: MonitoringPoint | undefined) {
  if (!point) return "";
  const value = record(point.value);
  if (point.field.startsWith("website.check.")) return String(value.status || "").toLowerCase();
  if (point.field === "website.page.indexability") return String(point.value || "").toLowerCase();
  if (point.field.startsWith("entity.consistency.")) return String(value.status || "").toUpperCase();
  if (point.field === "verification.receipt") return String(value.status || "").toLowerCase();
  if (point.field === "connector.state") return String(value.health || "").toLowerCase();
  if (point.field === "connector.action.match") return String(value.state || "").toLowerCase();
  if (point.field === "performance.field.coreWebVitals") {
    if (value.passes === true) return "pass";
    if (value.passes === false) return "fail";
    return "unknown";
  }
  if (point.field.endsWith("Rating")) return String(point.value || "").toLowerCase();
  if (point.field.endsWith("status")) return String(record(point.value).status || point.value || "").toLowerCase();
  return "";
}

function rankState(point: MonitoringPoint | undefined) {
  const token = stateToken(point);
  if (!token) return null;
  const ranks: Record<string, number> = {
    pass: 3,
    verified: 3,
    MATCH: 3,
    ready: 3,
    measured: 3,
    indexable: 3,
    good: 3,
    partial: 2,
    "manual-only": 2,
    inconclusive: 2,
    pending: 2,
    unknown: 2,
    UNKNOWN: 2,
    degraded: 2,
    "needs-improvement": 2,
    suggested: 2,
    missing: 1,
    MISSING: 1,
    "not-configured": 1,
    unsupported: 1,
    "not-found": 1,
    fail: 0,
    failed: 0,
    MISMATCH: 0,
    "not-indexable": 0,
    noindex: 0,
    poor: 0,
  };
  return Object.prototype.hasOwnProperty.call(ranks, token) ? ranks[token] : null;
}

function numeric(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function percentChange(previous: number, current: number) {
  if (previous === 0) return current === 0 ? 0 : 100;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function classifyNumericChange(previous: MonitoringPoint, current: MonitoringPoint, profile: MonitoringProfile) {
  const before = numeric(previous.value);
  const after = numeric(current.value);
  if (before === null || after === null) return null;
  if (current.field === "performance.lab.mobileScore") {
    if (before - after >= profile.thresholds.lighthouseScoreDrop) return "regression" as const;
    if (after - before >= profile.thresholds.lighthouseScoreDrop) return "recovery" as const;
  }
  if (current.field === "performance.field.lcpP75Ms") {
    if (after - before >= profile.thresholds.cruxLcpRegressionMs) return "regression" as const;
    if (before - after >= profile.thresholds.cruxLcpRegressionMs) return "recovery" as const;
  }
  if (current.field === "performance.field.inpP75Ms") {
    if (after - before >= profile.thresholds.cruxInpRegressionMs) return "regression" as const;
    if (before - after >= profile.thresholds.cruxInpRegressionMs) return "recovery" as const;
  }
  if (current.field === "performance.field.clsP75") {
    if (after - before >= profile.thresholds.cruxClsRegression) return "regression" as const;
    if (before - after >= profile.thresholds.cruxClsRegression) return "recovery" as const;
  }
  if (current.field.startsWith("search.performance.")) {
    const delta = percentChange(before, after);
    if (delta <= -profile.thresholds.searchMetricChangePercent) return "regression" as const;
    if (delta >= profile.thresholds.searchMetricChangePercent) return "recovery" as const;
  }
  if (current.field.startsWith("businessProfile.performance.")) {
    const delta = percentChange(before, after);
    if (delta <= -profile.thresholds.businessProfileMetricChangePercent) return "regression" as const;
    if (delta >= profile.thresholds.businessProfileMetricChangePercent) return "recovery" as const;
  }
  return null;
}

function classifyStructuredChange(previous: MonitoringPoint, current: MonitoringPoint, profile: MonitoringProfile) {
  if (current.field === "business.profile.review.summary") {
    const before = record(previous.value);
    const after = record(current.value);
    const beforeRating = numeric(before.averageRating);
    const afterRating = numeric(after.averageRating);
    const beforeCount = numeric(before.totalReviewCount) || 0;
    const afterCount = numeric(after.totalReviewCount) || 0;
    const latestStar = numeric(after.latestStarRating);
    if (beforeRating !== null && afterRating !== null && beforeRating - afterRating >= profile.thresholds.reviewRatingDrop) return "regression" as const;
    if (beforeRating !== null && afterRating !== null && afterRating - beforeRating >= profile.thresholds.reviewRatingDrop) return "recovery" as const;
    if (afterCount > beforeCount && latestStar !== null && latestStar <= 2) return "regression" as const;
    if (afterCount > beforeCount) return "changed" as const;
  }
  if (current.field === "business.outcome.summary") {
    const before = record(previous.value);
    const after = record(current.value);
    if (String(after.window || current.scope.window || "") !== "30d") return "changed" as const;
    const beforeCounts = record(before.counts);
    const afterCounts = record(after.counts);
    for (const metric of ["lead.received", "booking.completed", "sale.recorded"]) {
      const a = numeric(beforeCounts[metric]);
      const b = numeric(afterCounts[metric]);
      if (a === null || b === null) continue;
      const delta = percentChange(a, b);
      if (delta <= -profile.thresholds.outcomeMetricChangePercent) return "regression" as const;
      if (delta >= profile.thresholds.outcomeMetricChangePercent) return "recovery" as const;
    }
    for (const metric of ["revenue", "grossProfit"]) {
      const a = numeric(before[metric]);
      const b = numeric(after[metric]);
      if (a === null || b === null) continue;
      const delta = percentChange(a, b);
      if (delta <= -profile.thresholds.outcomeMetricChangePercent) return "regression" as const;
      if (delta >= profile.thresholds.outcomeMetricChangePercent) return "recovery" as const;
    }
  }
  if (current.field === "business.profile.location.state") return "changed" as const;
  return null;
}

function severityFor(input: { type: MonitoringChangeType; field: string; previous?: MonitoringPoint; current?: MonitoringPoint }): MonitoringSeverity {
  if (input.type === "recovery") return "info";
  if (input.type === "added") return "low";
  if (input.type === "removed") return input.field.startsWith("website.schema.") || input.field.startsWith("website.contact.") ? "medium" : "low";
  if (input.type !== "regression") return "low";
  if (input.field === "verification.receipt") return "critical";
  if (input.field === "website.check.http-success" || input.field === "website.page.httpStatus") return "critical";
  if (["website.check.indexable", "website.check.canonical-present"].includes(input.field)) return "high";
  if (input.field.startsWith("entity.consistency.")) return "high";
  if (input.field === "performance.field.coreWebVitals") return "high";
  if (input.field === "connector.action.match" || input.field === "connector.state") return "high";
  if (input.field.startsWith("performance.")) return "medium";
  if (input.field.startsWith("search.performance.")) return "medium";
  if (input.field.startsWith("businessProfile.performance.")) return "medium";
  if (input.field === "business.profile.review.summary") return input.type === "regression" ? "high" : "medium";
  if (input.field === "business.profile.location.state") return "high";
  if (input.field === "business.outcome.summary") return input.type === "regression" ? "high" : "medium";
  if (input.field.startsWith("website.check.")) return "medium";
  return "medium";
}

function noteFor(changeType: MonitoringChangeType, previous: MonitoringPoint | undefined, current: MonitoringPoint | undefined) {
  const field = current?.field || previous?.field || "evidence";
  if (changeType === "regression") return `${field} moved to a deterministically worse observed state. The monitor records the observation; the separate Continuous Autopilot coordinator may recompile strategy/policy only when enabled.`;
  if (changeType === "recovery") return `${field} moved to a deterministically healthier observed state. Recovery is observed, not attributed to a specific action.`;
  if (changeType === "added") return `${field} appeared in the monitored evidence snapshot.`;
  if (changeType === "removed") return `${field} disappeared from the monitored snapshot. Historical evidence remains stored.`;
  return `${field} changed between trusted monitoring snapshots without a deterministic regression/recovery classification.`;
}

export function compareMonitoringSnapshots(input: {
  previous: MonitoringSnapshot | null;
  current: MonitoringSnapshot;
  profile: MonitoringProfile;
}): MonitoringChange[] {
  if (!input.previous) return [];
  // Disabling a source is a configuration change, not evidence that every
  // point produced by that source disappeared from the business.
  const currentSources = new Set(input.current.sources);
  const before = new Map(
    input.previous.points
      .filter((point) => currentSources.has(point.source))
      .map((point) => [point.key, point]),
  );
  const after = new Map(input.current.points.map((point) => [point.key, point]));
  const keys = new Set([...before.keys(), ...after.keys()]);
  const changes: MonitoringChange[] = [];
  for (const key of [...keys].sort()) {
    const previous = before.get(key);
    const current = after.get(key);
    if (previous?.fingerprint === current?.fingerprint) continue;
    let changeType: MonitoringChangeType = previous && current ? "changed" : previous ? "removed" : "added";
    if (previous && current) {
      const previousRank = rankState(previous);
      const currentRank = rankState(current);
      if (previousRank !== null && currentRank !== null && previousRank !== currentRank) {
        changeType = currentRank < previousRank ? "regression" : "recovery";
      } else {
        const structuredClassification = classifyStructuredChange(previous, current, input.profile);
        const numericClassification = classifyNumericChange(previous, current, input.profile);
        if (structuredClassification) changeType = structuredClassification;
        else if (numericClassification) changeType = numericClassification;
      }
    }
    const field = current?.field || previous?.field || "";
    const severity = severityFor({ type: changeType, field, previous, current });
    const invalidatesVerification = Boolean(
      field === "verification.receipt" && previous && stateToken(previous) === "verified" && (!current || stateToken(current) !== "verified"),
    );
    const materialStrategyField =
      field.startsWith("businessProfile.performance.") ||
      field === "business.profile.review.summary" ||
      field === "business.profile.location.state" ||
      field === "business.outcome.summary" ||
      field.startsWith("search.performance.") ||
      field.startsWith("performance.") ||
      field.startsWith("website.check.") ||
      field.startsWith("entity.consistency.");
    const materialChange = ["regression", "recovery", "removed", "added"].includes(changeType) || (changeType === "changed" && field === "business.profile.location.state");
    const requiresStrategyRecompile = materialChange && materialStrategyField && !field.startsWith("connector.") && field !== "verification.receipt";
    const requiresPolicyReevaluation =
      (materialChange && field.startsWith("connector.")) ||
      invalidatesVerification ||
      requiresStrategyRecompile;
    changes.push({
      id: `change:${input.current.snapshotHash.slice(0, 12)}:${(current?.fingerprint || previous?.fingerprint || "none").slice(0, 16)}`,
      source: current?.source || previous!.source,
      pointKey: key,
      field,
      scope: current?.scope || previous?.scope || {},
      changeType,
      severity,
      previousClaimId: previous?.claimId || "",
      currentClaimId: current?.claimId || "",
      previousValue: previous?.value ?? null,
      currentValue: current?.value ?? null,
      invalidatesVerification,
      requiresStrategyRecompile,
      requiresPolicyReevaluation,
      note: noteFor(changeType, previous, current),
    });
  }
  return changes;
}

export function monitoringProfileEvidenceClaim(input: {
  profileId: string;
  profile: MonitoringProfile;
  nextRunAt?: string | null;
  observedAt: string;
  provenance?: "owner-reported" | "calculated";
}): CanonicalEvidenceInput {
  return {
    field: "monitoring.profile",
    value: {
      profileId: input.profileId,
      enabled: input.profile.enabled,
      cadenceHours: input.profile.cadenceHours,
      sources: input.profile.sources,
      paidExternalEnabled: false,
      continuousAutopilotEnabled: input.profile.continuousAutopilotEnabled,
      thresholds: input.profile.thresholds,
      nextRunAt: input.nextRunAt || null,
      boundary: MONITORING_BOUNDARY,
    },
    provenance: input.provenance || "owner-reported",
    qualityState: "supported",
    provider: "growth-os-monitoring-engine",
    observedAt: input.observedAt,
    scope: { profileId: input.profileId },
    note: "Durable monitoring configuration. Continuous Autopilot is explicit opt-in; paid external provider monitoring remains disabled in v9.57.",
  };
}

export function monitoringEvidenceClaims(input: {
  runId: string;
  profileId: string;
  previousRunId: string;
  snapshot: MonitoringSnapshot;
  changes: MonitoringChange[];
  refresh: Record<string, unknown>;
  profile: MonitoringProfile;
  generatedAt: string;
}): CanonicalEvidenceInput[] {
  const sourceEvidenceIds = Array.from(new Set(input.snapshot.points.map((point) => point.claimId).filter(Boolean)));
  const claims: CanonicalEvidenceInput[] = input.changes.map((change) => ({
    field: "monitoring.change",
    value: change,
    provenance: "calculated",
    qualityState: change.changeType === "changed" || change.changeType === "added" || change.changeType === "removed" ? "supported" : "verified",
    provider: "growth-os-monitoring-engine",
    observedAt: input.generatedAt,
    scope: { runId: input.runId, source: change.source, pointKey: change.pointKey, field: change.field },
    evidenceIds: [change.previousClaimId, change.currentClaimId].filter(Boolean),
    note: change.note,
  }));
  claims.push({
    field: "monitoring.run",
    value: {
      runId: input.runId,
      profileId: input.profileId,
      previousRunId: input.previousRunId,
      snapshotHash: input.snapshot.snapshotHash,
      sources: input.snapshot.sources,
      profile: {
        enabled: input.profile.enabled,
        cadenceHours: input.profile.cadenceHours,
        paidExternalEnabled: false,
        continuousAutopilotEnabled: input.profile.continuousAutopilotEnabled,
        thresholds: input.profile.thresholds,
      },
      pointCount: input.snapshot.points.length,
      changeCount: input.changes.length,
      regressionCount: input.changes.filter((change) => change.changeType === "regression").length,
      recoveryCount: input.changes.filter((change) => change.changeType === "recovery").length,
      criticalCount: input.changes.filter((change) => change.severity === "critical").length,
      highCount: input.changes.filter((change) => change.severity === "high").length,
      refresh: input.refresh,
      boundary: MONITORING_BOUNDARY,
    },
    provenance: "calculated",
    qualityState: "supported",
    provider: "growth-os-monitoring-engine",
    observedAt: input.generatedAt,
    scope: { runId: input.runId, profileId: input.profileId },
    evidenceIds: sourceEvidenceIds,
    note: input.previousRunId
      ? "Compared the current trusted evidence fingerprint set with the previous successful monitoring run."
      : "Established the first monitoring baseline. No historical change claim is made on a baseline run.",
  });
  return claims;
}
