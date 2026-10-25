/** Evidence eligibility for analysis. Diagnostic records remain in the ledger. */
import { evaluateEvidenceFreshness } from './evidence-field-registry';
export const OBSERVATION_USABILITY_VERSION = "v2-policy-expiry";

export type ObservationRow = {
  id: string;
  businessId?: string;
  field: string;
  provenance: string;
  qualityState: string;
  observedAt: string;
  confidence: number;
  valueJson: string;
  valueText: string;
  scopeJson: string;
  supersededBy?: string;
  status?: string;
  observationStatus?: string;
  measurementStatus?: string;
  truthClass?: string;
  freshUntil?: string;
  expiresAt?: string;
  stale?: boolean;
  conflicted?: boolean;
};

const normalized = (value: unknown) => String(value ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
const unavailable = new Set(["not_measured", "not_observed", "blocked", "provider_error", "stale", "error", "unknown", "unavailable", "not_configured", "no_data", "insufficient_data", "pending", "queued", "running", "hypothesis", "ai_derived", "calculated", "suggested", "conflicted", "voided", "cancelled", "superseded", "retracted"]);
const observedProvenance = new Set(["direct-observation", "google-first-party", "first-party-measured", "external-dataset", "owner-reported"]);
const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value));

export function observationValue(row: ObservationRow): unknown {
  try { return JSON.parse(row.valueJson); } catch { return row.valueText; }
}

export function observationScope(row: ObservationRow): Record<string, unknown> | null {
  try { const scope: unknown = JSON.parse(row.scopeJson); return record(scope) ? scope : null; } catch { return null; }
}

function invalidMetadata(value: unknown, now: number): boolean {
  if (Array.isArray(value)) return value.some((item) => invalidMetadata(item, now));
  if (!record(value)) return false;
  return Object.entries(value).some(([key, child]) => {
    const name = normalized(key).replaceAll("_", "");
    if (["status", "observationstatus", "measurementstatus", "truthclass"].includes(name) && unavailable.has(normalized(child))) return true;
    if (["freshuntil", "expiresat"].includes(name) && child !== undefined && child !== null) {
      const expiry = Date.parse(String(child));
      if (!Number.isFinite(expiry) || expiry <= now) return true;
    }
    if (["stale", "conflicted"].includes(name) && child === true) return true;
    return invalidMetadata(child, now);
  });
}

export function isUsableObservation(row: ObservationRow, now = Date.now()): boolean {
  if (!["verified", "supported"].includes(row.qualityState) || !observedProvenance.has(row.provenance)
    || !Number.isFinite(row.confidence) || row.confidence <= 0 || row.supersededBy || row.conflicted) return false;
  const observedAt = Date.parse(row.observedAt);
  if (!Number.isFinite(now) || !Number.isFinite(observedAt) || observedAt > now) return false;
  const freshness = evaluateEvidenceFreshness({ field: row.field, observedAt: row.observedAt, now });
  if (freshness.state === 'STALE' || freshness.state === 'INVALID_TIME') return false;
  // A successful collection status is still not an observed metric or finding.
  if (/(?:^|\.)(?:status|freshUntil|costUsd|itemCount|providerUpdatedAt|rankingUpdatedAt)$/i.test(row.field)) return false;
  const scope = observationScope(row);
  const value = observationValue(row);
  if (!scope || value === null || value === undefined || (typeof value === "string" && (!value.trim() || unavailable.has(normalized(value))))) return false;
  if (typeof value === "number" && !Number.isFinite(value)) return false;
  if (typeof value === "object" && !Object.keys(value).length) return false;
  if (record(value) && Object.hasOwn(value, "value") && (value.value === null || value.value === undefined || unavailable.has(normalized(value.value)))) return false;
  return !invalidMetadata({ status: row.status, observationStatus: row.observationStatus, measurementStatus: row.measurementStatus, truthClass: row.truthClass, freshUntil: row.freshUntil, expiresAt: row.expiresAt, stale: row.stale, scope, value }, now);
}

export function isMeasuredObservation(row: ObservationRow, now = Date.now()): boolean {
  if (!isUsableObservation(row, now) || row.provenance === "owner-reported") return false;
  const scope = observationScope(row)!;
  return ["first-party-measured", "google-first-party"].includes(row.provenance)
    || normalized(row.observationStatus || row.measurementStatus || scope.observationStatus || scope.measurementStatus) === "measured";
}

/** Resolve eligibility separately from diagnostic/conflict visibility. */
export function usableCanonicalClaims<T extends ObservationRow>(input: {
  selectedClaims: T[];
  claims?: T[];
  resolvedFacts: Record<string, { claimId: string; competingClaimIds?: string[]; conflicted?: boolean }>;
}, now = Date.now()): T[] {
  const conflicts = new Set(Object.values(input.resolvedFacts).filter((fact) => fact.conflicted || fact.competingClaimIds?.length)
    .flatMap((fact) => [fact.claimId, ...(fact.competingClaimIds || [])]));
  // Legacy provider rows store dataset state/expiry as sibling claims.
  const unavailableDatasets = new Set<string>();
  const datasetKey = (row: ObservationRow) => {
    const scope = observationScope(row);
    return typeof scope?.datasetId === "string" ? JSON.stringify([row.businessId || "", scope.datasetId, scope.snapshotAt || row.observedAt]) : "";
  };
  for (const row of input.claims || input.selectedClaims) {
    const key = datasetKey(row);
    if (!key) continue;
    const value = observationValue(row);
    if (row.field === "external.dataset.status" && normalized(value) !== "measured") unavailableDatasets.add(key);
    if (row.field === "external.dataset.freshUntil" && (!Number.isFinite(Date.parse(String(value))) || Date.parse(String(value)) <= now)) unavailableDatasets.add(key);
  }
  return input.selectedClaims.filter((row) => !conflicts.has(row.id) && isUsableObservation(row, now)
    && !unavailableDatasets.has(datasetKey(row)));
}
