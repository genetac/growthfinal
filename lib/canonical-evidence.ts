import { desc, eq, getTableColumns } from "drizzle-orm";
import { getDb } from "@/db";
import { businessDigitalTwins, evidenceClaims } from "@/db/schema";
import { chunkSizeForColumns } from "./d1-limits";
import { evidenceFieldPolicy, evaluateEvidenceFreshness } from './evidence-field-registry';
import type {
  EvidenceConfidenceComponents,
  EvidenceProvenance,
  EvidenceQualityState,
} from "../growth-os-core/packages/contracts/src/index";

export type CanonicalEvidenceInput = {
  field: string;
  value: unknown;
  provenance: EvidenceProvenance;
  qualityState?: EvidenceQualityState;
  provider: string;
  sourceUrl?: string;
  observedAt?: string;
  confidenceComponents?: Partial<EvidenceConfidenceComponents>;
  evidenceIds?: string[];
  scope?: Record<string, unknown>;
  note?: string;
};

export type ResolvedEvidenceFact = {
  key: string;
  field: string;
  scope: Record<string, unknown>;
  value: unknown;
  claimId: string;
  provider: string;
  provenance: string;
  qualityState: string;
  confidence: number;
  observedAt: string;
  conflicted: boolean;
  competingClaimIds: string[];
  freshnessState: ReturnType<typeof evaluateEvidenceFreshness>["state"];
};

const PROVENANCE_TRUST: Record<EvidenceProvenance, number> = {
  "direct-observation": 0.9,
  "google-first-party": 0.98,
  "first-party-measured": 0.96,
  "external-dataset": 0.7,
  "owner-reported": 0.8,
  calculated: 0.75,
  "ai-inference": 0.15,
  unknown: 0.05,
};

const QUALITY_WEIGHT: Record<EvidenceQualityState, number> = {
  verified: 5,
  supported: 4,
  suggested: 2,
  unknown: 1,
  conflicted: 0,
};

function unit(value: unknown, fallback: number) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(1, Math.max(0, number > 1 ? number / 100 : number));
}

export function stableEvidenceJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableEvidenceJson).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object)
    .sort()
    .filter((key) => object[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${stableEvidenceJson(object[key])}`)
    .join(",")}}`;
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function evidenceConfidence(
  provenance: EvidenceProvenance,
  components: Partial<EvidenceConfidenceComponents> = {},
) {
  const normalized: EvidenceConfidenceComponents = {
    sourceTrust: unit(components.sourceTrust, PROVENANCE_TRUST[provenance]),
    recency: unit(components.recency, 1),
    entityMatch: unit(components.entityMatch, 1),
    agreement: unit(components.agreement, 1),
    coverage: unit(components.coverage, 1),
  };
  if (Object.values(normalized).some((value) => value <= 0)) {
    return { confidence: 0, components: normalized };
  }
  const confidence =
    100 *
    normalized.sourceTrust ** 0.3 *
    normalized.recency ** 0.2 *
    normalized.entityMatch ** 0.2 *
    normalized.agreement ** 0.2 *
    normalized.coverage ** 0.1;
  return {
    confidence: Math.round(Math.min(100, Math.max(0, confidence)) * 10) / 10,
    components: normalized,
  };
}

function qualityFor(input: CanonicalEvidenceInput): EvidenceQualityState {
  if (input.qualityState) return input.qualityState;
  if (input.provenance === "ai-inference") return "suggested";
  if (input.provenance === "unknown") return "unknown";
  if (input.provenance === "google-first-party" || input.provenance === "first-party-measured") return "verified";
  return "supported";
}

function valueText(value: unknown) {
  if (typeof value === "string") return value.slice(0, 2_000);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

export type PersistEvidenceClaimsInput = {
  workspaceId: string;
  businessId: string;
  scanId: string;
  claims: CanonicalEvidenceInput[];
};

/**
 * Maps canonical evidence inputs to insertable evidence_claims rows.
 * Pure with respect to the database; exposed for atomic scan completion.
 */
export async function buildEvidenceClaimRows(input: PersistEvidenceClaimsInput) {
  const now = new Date().toISOString();
  const rows: Array<typeof evidenceClaims.$inferInsert> = [];

  for (const claim of input.claims) {
    const field = String(claim.field || "").trim();
    const provider = String(claim.provider || "").trim();
    if (!field || !provider || claim.value === undefined) continue;
    const observedAt = claim.observedAt || now;
    const scope = claim.scope || {};
    const valueJson = stableEvidenceJson(claim.value);
    const scopeJson = stableEvidenceJson(scope);
    const payloadHash = await sha256(
      stableEvidenceJson({
        scanId: input.scanId,
        field,
        provider,
        scope,
        value: claim.value,
      }),
    );
    const scored = evidenceConfidence(claim.provenance, claim.confidenceComponents);
    rows.push({
      id: `evc_${payloadHash.slice(0, 28)}`,
      workspaceId: input.workspaceId,
      businessId: input.businessId,
      scanId: input.scanId,
      field,
      valueJson,
      valueText: valueText(claim.value),
      provenance: claim.provenance,
      qualityState: qualityFor(claim),
      provider,
      sourceUrl: claim.sourceUrl || "",
      observedAt,
      confidence: scored.confidence,
      confidenceComponentsJson: stableEvidenceJson(scored.components),
      evidenceIdsJson: stableEvidenceJson(claim.evidenceIds || []),
      scopeJson,
      payloadHash,
      note: claim.note || "",
      supersededBy: "",
      createdAt: now,
      updatedAt: now,
    });
  }

  return rows;
}

// evidence_claims carries 21 columns; the runtime column list is derived so
// schema drift cannot silently reintroduce an over-limit chunk.
const EVIDENCE_CLAIM_INSERT_COLUMNS = Object.keys(
  getTableColumns(evidenceClaims),
).length;

/**
 * Chunked INSERT builders for evidence_claims rows.
 *
 * D1/workerd enforces a bound-parameter ceiling per statement (documented at
 * 100); 100 rows x 21 columns = 2,100 variables is rejected in production and
 * node:sqlite stand-ins do NOT reproduce that limit. Chunks therefore derive
 * from the column count via chunkSizeForColumns (21 columns -> 4 rows = 84
 * variables), matching the proven convention in lib/product-data.ts.
 * Exposed as statement builders so scan completion can run inside one atomic
 * D1 batch.
 */
export function evidenceClaimInsertStatements(
  db: ReturnType<typeof getDb>,
  rows: Array<typeof evidenceClaims.$inferInsert>,
) {
  const statements: Promise<unknown>[] = [];
  const chunkSize = chunkSizeForColumns(EVIDENCE_CLAIM_INSERT_COLUMNS);
  for (let index = 0; index < rows.length; index += chunkSize) {
    statements.push(
      db
        .insert(evidenceClaims)
        .values(rows.slice(index, index + chunkSize))
        .onConflictDoNothing(),
    );
  }
  return statements;
}

export async function persistEvidenceClaimsWith(
  db: ReturnType<typeof getDb>,
  input: PersistEvidenceClaimsInput,
) {
  if (!input.claims.length) return [];
  const rows = await buildEvidenceClaimRows(input);
  for (const statement of evidenceClaimInsertStatements(db, rows)) {
    await statement;
  }
  return rows;
}

export async function persistEvidenceClaims(input: PersistEvidenceClaimsInput) {
  return persistEvidenceClaimsWith(getDb(), input);
}

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function sameValue(a: unknown, b: unknown) {
  return stableEvidenceJson(a) === stableEvidenceJson(b);
}

function resolutionKey(field: string, scope: Record<string, unknown>) {
  return `${field}|${stableEvidenceJson(scope)}`;
}

export function resolveEvidenceRows(rows: Array<typeof evidenceClaims.$inferSelect>, now = Date.now()) {
  const grouped = new Map<string, Array<typeof evidenceClaims.$inferSelect>>();
  for (const row of rows) {
    const scope = parseJson<Record<string, unknown>>(row.scopeJson, {});
    const key = resolutionKey(row.field, scope);
    grouped.set(key, [...(grouped.get(key) || []), row]);
  }

  const resolved: Record<string, ResolvedEvidenceFact> = {};
  for (const [key, candidates] of grouped) {
    const policy = evidenceFieldPolicy(candidates[0].field);
    const current = candidates.filter(row => !row.supersededBy &&
      !['STALE','INVALID_TIME'].includes(evaluateEvidenceFreshness({ field:row.field, observedAt:row.observedAt, now }).state));
    // Retain historical diagnostics when no current source exists. Eligibility
    // still rejects them; they can never displace a current observed fact.
    const pool = current.length ? current : candidates;
    // A new inference cannot replace a measured/observed fact. Keep unsupported
    // claims in diagnostics only when there is no observed candidate at all.
    const observed = pool.filter(row => ["verified", "supported"].includes(row.qualityState)
      && !["ai-inference", "calculated", "unknown"].includes(row.provenance));
    const eligible = observed.length ? observed : pool;
    const sourceKey = (row: typeof candidates[number]) => {
      let source = row.sourceUrl;
      try { const url = new URL(source); url.hash = "";
        for (const key of [...url.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
        source = url.toString();
      } catch { /* Provider identifiers need not be URLs. */ }
      return `${row.provider}|${row.provenance}|${source}`;
    };
    const latestBySource = new Map<string, number>();
    for (const row of eligible) {
      const source = sourceKey(row), time = Date.parse(row.observedAt) || 0;
      latestBySource.set(source, Math.max(latestBySource.get(source) || 0, time));
    }
    // Preserve contradictory observations at the same instant for review.
    const active = policy.mutable ? eligible.filter(row => (Date.parse(row.observedAt) || 0) === latestBySource.get(sourceKey(row))) : [...eligible];
    active.sort((a, b) => {
      if (policy.conflictPolicy === 'LATEST_MEASURED_WINS') {
        const time = Date.parse(b.observedAt)-Date.parse(a.observedAt);
        if (time) return time;
      }
      if (policy.conflictPolicy === 'AUTHORITATIVE_WINS') {
        const rank = (row: typeof a) => { const n=policy.preferredProvenance.indexOf(row.provenance); return n<0?99:n; };
        const preference=rank(a)-rank(b);if(preference)return preference;
      }
      const q =
        (QUALITY_WEIGHT[b.qualityState as EvidenceQualityState] || 0) -
        (QUALITY_WEIGHT[a.qualityState as EvidenceQualityState] || 0);
      if (q) return q;
      if (b.confidence !== a.confidence) return b.confidence - a.confidence;
      return Date.parse(b.observedAt) - Date.parse(a.observedAt) || a.id.localeCompare(b.id);
    });
    const winner = active[0];
    const winnerValue = parseJson<unknown>(winner.valueJson, winner.valueText);
    const strongCompetitors = active.slice(1).filter((candidate) => {
      if (policy.conflictPolicy === 'LATEST_MEASURED_WINS' && candidate.observedAt !== winner.observedAt) return false;
      if (policy.conflictPolicy === 'AUTHORITATIVE_WINS' && candidate.provenance !== winner.provenance) return false;
      if (candidate.confidence < 60 || winner.confidence - candidate.confidence > 10) return false;
      const candidateValue = parseJson<unknown>(candidate.valueJson, candidate.valueText);
      return !sameValue(winnerValue, candidateValue);
    });
    resolved[key] = {
      key,
      field: winner.field,
      scope: parseJson<Record<string, unknown>>(winner.scopeJson, {}),
      value: winnerValue,
      claimId: winner.id,
      provider: winner.provider,
      provenance: winner.provenance,
      qualityState: strongCompetitors.length ? "conflicted" : winner.qualityState,
      confidence: winner.confidence,
      observedAt: winner.observedAt,
      conflicted: strongCompetitors.length > 0,
      competingClaimIds: strongCompetitors.map((candidate) => candidate.id),
      freshnessState: evaluateEvidenceFreshness({field:winner.field,observedAt:winner.observedAt,now}).state,
    };
  }
  return resolved;
}

function firstResolvedValue(
  resolved: Record<string, ResolvedEvidenceFact>,
  field: string,
  fallback: unknown = "",
) {
  const exact = resolved[resolutionKey(field, {})];
  if (exact) return exact.value;
  const candidate = Object.values(resolved).find((item) => item.field === field);
  return candidate?.value ?? fallback;
}

function latestResolvedFact(
  resolved: Record<string, ResolvedEvidenceFact>,
  field: string,
) {
  return Object.values(resolved)
    .filter((item) => item.field === field)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0];
}

function latestResolvedFactForScope(
  resolved: Record<string, ResolvedEvidenceFact>,
  field: string,
  scopeMatch: Record<string, unknown>,
) {
  return Object.values(resolved)
    .filter(
      (item) =>
        item.field === field &&
        Object.entries(scopeMatch).every(([key, value]) => item.scope[key] === value),
    )
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0];
}

export async function rebuildBusinessDigitalTwin(input: {
  workspaceId: string;
  businessId: string;
  business: {
    name: string;
    website: string;
    phone: string;
    address: string;
    category?: string;
  };
}) {
  const db = getDb();
  const rows = await db.query.evidenceClaims.findMany({
    where: eq(evidenceClaims.businessId, input.businessId),
    orderBy: [desc(evidenceClaims.observedAt)],
  });
  const resolved = resolveEvidenceRows(rows);
  const identity = {
    name: String(firstResolvedValue(resolved, "identity.name", input.business.name) || ""),
    legalName: String(firstResolvedValue(resolved, "identity.legalName", "") || ""),
    companyCode: String(firstResolvedValue(resolved, "identity.companyCode", "") || ""),
    category: String(firstResolvedValue(resolved, "identity.category", input.business.category || "") || ""),
    domain: String(firstResolvedValue(resolved, "identity.domain", input.business.website) || ""),
    domainSuggestion: String(firstResolvedValue(resolved, "identity.domainSuggestion", "") || ""),
    phone: String(firstResolvedValue(resolved, "identity.phone", input.business.phone) || ""),
    address: String(firstResolvedValue(resolved, "identity.address", input.business.address) || ""),
    openingHours: String(firstResolvedValue(resolved, "local.openingHours", "") || ""),
    mapsUrl: String(firstResolvedValue(resolved, "local.mapsUrl", "") || ""),
    legalManager: String(firstResolvedValue(resolved, "identity.managerName", "") || ""),
  };
  const latestClicks = latestResolvedFact(resolved, "search.performance.clicks");
  const latestImpressions = latestResolvedFact(resolved, "search.performance.impressions");
  const latestCtr = latestResolvedFact(resolved, "search.performance.ctr");
  const latestPosition = latestResolvedFact(resolved, "search.performance.averagePosition");
  const latestCoverage = latestResolvedFact(resolved, "search.console.detailCoverage");
  const searchScope =
    latestClicks?.scope || latestImpressions?.scope || latestCtr?.scope || latestPosition?.scope || {};
  const search = {
    property: String(firstResolvedValue(resolved, "search.console.property", "") || ""),
    periodStart: String(searchScope.periodStart || ""),
    periodEnd: String(searchScope.periodEnd || ""),
    searchType: String(searchScope.searchType || ""),
    clicks: latestClicks?.value ?? null,
    impressions: latestImpressions?.value ?? null,
    ctr: latestCtr?.value ?? null,
    averagePosition: latestPosition?.value ?? null,
    detailCoverage: latestCoverage?.value ?? null,
    evidenceClaimIds: [
      latestClicks?.claimId,
      latestImpressions?.claimId,
      latestCtr?.claimId,
      latestPosition?.claimId,
      latestCoverage?.claimId,
    ].filter(Boolean),
  };

  const latestProviderRun = latestResolvedFact(resolved, "external.provider.run");
  const latestSerpFound = latestResolvedFact(resolved, "market.serp.targetFound");
  const latestSerpPosition = latestResolvedFact(resolved, "market.serp.targetPosition");
  const latestSerpWindow = latestResolvedFact(resolved, "market.serp.resultWindow");
  const latestKeywordCount = latestResolvedFact(resolved, "market.keyword.databaseCount");
  const latestReturnedKeywords = latestResolvedFact(resolved, "market.keyword.returnedCount");
  const latestSampleVolume = latestResolvedFact(resolved, "market.keyword.returnedSampleSearchVolume");
  const latestBacklinkRank = latestResolvedFact(resolved, "authority.backlink.rank");
  const latestBacklinks = latestResolvedFact(resolved, "authority.backlink.total");
  const latestReferringDomains = latestResolvedFact(resolved, "authority.backlink.referringDomains");
  const latestBrokenBacklinks = latestResolvedFact(resolved, "authority.backlink.broken");
  const latestNewBacklinks = latestResolvedFact(resolved, "authority.backlink.new30d");
  const latestLostBacklinks = latestResolvedFact(resolved, "authority.backlink.lost30d");
  const latestExternalOnPageScore = latestResolvedFact(resolved, "website.external.onPageScore");
  const latestExternalStatus = latestResolvedFact(resolved, "website.external.statusCode");
  const latestExternalFailures = latestResolvedFact(resolved, "website.external.failedCheckCount");
  const latestSerpSnapshotAt = String(
    latestSerpFound?.scope.snapshotAt ||
      latestSerpPosition?.scope.snapshotAt ||
      latestSerpWindow?.scope.snapshotAt ||
      "",
  );
  const serpResults = Object.values(resolved)
    .filter(
      (item) =>
        item.field === "market.serp.organicResult" &&
        (!latestSerpSnapshotAt || String(item.scope.snapshotAt || "") === latestSerpSnapshotAt),
    )
    .sort((a, b) => {
      const av = Number((a.value as { position?: unknown } | null)?.position);
      const bv = Number((b.value as { position?: unknown } | null)?.position);
      return (Number.isFinite(av) ? av : 999) - (Number.isFinite(bv) ? bv : 999);
    })
    .slice(0, 10);
  const external = {
    run: latestProviderRun?.value ?? null,
    serp: {
      query: String(latestSerpFound?.scope.query || latestSerpPosition?.scope.query || ""),
      location: String(latestSerpFound?.scope.location || latestSerpPosition?.scope.location || ""),
      language: String(latestSerpFound?.scope.language || latestSerpPosition?.scope.language || ""),
      device: String(latestSerpFound?.scope.device || latestSerpPosition?.scope.device || ""),
      snapshotAt: latestSerpSnapshotAt,
      targetFound: latestSerpFound?.value ?? null,
      targetPosition: latestSerpPosition?.value ?? null,
      resultWindow: latestSerpWindow?.value ?? null,
      topResults: serpResults.map((item) => item.value),
      evidenceClaimIds: [
        latestSerpFound?.claimId,
        latestSerpPosition?.claimId,
        latestSerpWindow?.claimId,
        ...serpResults.map((item) => item.claimId),
      ].filter(Boolean),
    },
    keywords: {
      databaseKeywordCount: latestKeywordCount?.value ?? null,
      returnedKeywords: latestReturnedKeywords?.value ?? null,
      returnedSampleSearchVolume: latestSampleVolume?.value ?? null,
      snapshotAt: String(latestKeywordCount?.scope.snapshotAt || latestReturnedKeywords?.scope.snapshotAt || ""),
      evidenceClaimIds: [
        latestKeywordCount?.claimId,
        latestReturnedKeywords?.claimId,
        latestSampleVolume?.claimId,
      ].filter(Boolean),
    },
    authority: {
      providerRank: latestBacklinkRank?.value ?? null,
      backlinks: latestBacklinks?.value ?? null,
      referringDomains: latestReferringDomains?.value ?? null,
      brokenBacklinks: latestBrokenBacklinks?.value ?? null,
      newBacklinks30d: latestNewBacklinks?.value ?? null,
      lostBacklinks30d: latestLostBacklinks?.value ?? null,
      snapshotAt: String(latestBacklinkRank?.scope.snapshotAt || latestBacklinks?.scope.snapshotAt || ""),
      evidenceClaimIds: [
        latestBacklinkRank?.claimId,
        latestBacklinks?.claimId,
        latestReferringDomains?.claimId,
        latestBrokenBacklinks?.claimId,
        latestNewBacklinks?.claimId,
        latestLostBacklinks?.claimId,
      ].filter(Boolean),
    },
    onPageVerification: {
      statusCode: latestExternalStatus?.value ?? null,
      providerScore: latestExternalOnPageScore?.value ?? null,
      failedCheckCount: latestExternalFailures?.value ?? null,
      url: String(latestExternalStatus?.scope.url || latestExternalOnPageScore?.scope.url || ""),
      snapshotAt: String(latestExternalStatus?.scope.snapshotAt || latestExternalOnPageScore?.scope.snapshotAt || ""),
      evidenceClaimIds: [
        latestExternalStatus?.claimId,
        latestExternalOnPageScore?.claimId,
        latestExternalFailures?.claimId,
      ].filter(Boolean),
    },
  };
  const latestLabStatus = latestResolvedFact(resolved, "performance.lab.status");
  const latestLabMeasured = latestLabStatus?.value === "measured";
  const latestLabScore = latestResolvedFact(resolved, "performance.lab.mobileScore");
  const latestLabLcp = latestResolvedFact(resolved, "performance.lab.lcpMs");
  const latestLabTbt = latestResolvedFact(resolved, "performance.lab.tbtMs");
  const latestLabCls = latestResolvedFact(resolved, "performance.lab.cls");
  const latestLabFcp = latestResolvedFact(resolved, "performance.lab.fcpMs");
  const latestLabSpeedIndex = latestResolvedFact(resolved, "performance.lab.speedIndexMs");
  const fieldProjection = (granularity: "url" | "origin") => {
    const status = latestResolvedFactForScope(resolved, "performance.field.status", { granularity });
    const lcp = latestResolvedFactForScope(resolved, "performance.field.lcpP75Ms", { granularity });
    const inp = latestResolvedFactForScope(resolved, "performance.field.inpP75Ms", { granularity });
    const cls = latestResolvedFactForScope(resolved, "performance.field.clsP75", { granularity });
    const cwv = latestResolvedFactForScope(resolved, "performance.field.coreWebVitals", { granularity });
    const measured = status?.value === "measured";
    const scope = measured
      ? lcp?.scope || inp?.scope || cls?.scope || cwv?.scope || status?.scope || {}
      : status?.scope || {};
    return {
      status: status?.value ?? "unknown",
      identifier: String(scope.identifier || ""),
      formFactor: String(scope.formFactor || ""),
      collectionPeriodStart: String(scope.collectionPeriodStart || ""),
      collectionPeriodEnd: String(scope.collectionPeriodEnd || ""),
      lcpP75Ms: measured ? lcp?.value ?? null : null,
      inpP75Ms: measured ? inp?.value ?? null : null,
      clsP75: measured ? cls?.value ?? null : null,
      coreWebVitals: measured ? cwv?.value ?? null : null,
      evidenceClaimIds: measured
        ? [status?.claimId, lcp?.claimId, inp?.claimId, cls?.claimId, cwv?.claimId].filter(Boolean)
        : [status?.claimId].filter(Boolean),
    };
  };
  const fieldUrl = fieldProjection("url");
  const fieldOrigin = fieldProjection("origin");
  const performance = {
    lab: {
      status: latestLabStatus?.value ?? "unknown",
      measurementType: String(latestLabStatus?.scope.measurementType || latestLabScore?.scope.measurementType || ""),
      strategy: String(latestLabStatus?.scope.strategy || latestLabScore?.scope.strategy || ""),
      url: String(latestLabMeasured ? latestLabScore?.scope.url || latestLabLcp?.scope.url || latestLabStatus?.scope.requestedUrl || "" : latestLabStatus?.scope.requestedUrl || ""),
      lighthouseVersion: String(latestLabMeasured ? latestLabScore?.scope.lighthouseVersion || "" : ""),
      measuredAt: latestLabMeasured ? latestLabScore?.observedAt || latestLabLcp?.observedAt || latestLabStatus?.observedAt || "" : latestLabStatus?.observedAt || "",
      mobileScore: latestLabMeasured ? latestLabScore?.value ?? null : null,
      lcpMs: latestLabMeasured ? latestLabLcp?.value ?? null : null,
      tbtMs: latestLabMeasured ? latestLabTbt?.value ?? null : null,
      cls: latestLabMeasured ? latestLabCls?.value ?? null : null,
      fcpMs: latestLabMeasured ? latestLabFcp?.value ?? null : null,
      speedIndexMs: latestLabMeasured ? latestLabSpeedIndex?.value ?? null : null,
      evidenceClaimIds: latestLabMeasured
        ? [
            latestLabStatus?.claimId,
            latestLabScore?.claimId,
            latestLabLcp?.claimId,
            latestLabTbt?.claimId,
            latestLabCls?.claimId,
            latestLabFcp?.claimId,
            latestLabSpeedIndex?.claimId,
          ].filter(Boolean)
        : [latestLabStatus?.claimId].filter(Boolean),
    },
    field: {
      preferredGranularity: fieldUrl.status === "measured" ? "url" : fieldOrigin.status === "measured" ? "origin" : "none",
      url: fieldUrl,
      origin: fieldOrigin,
    },
    boundary:
      "Lighthouse lab diagnostics and CrUX real-user field data are intentionally separate. TBT is lab-only and is never substituted for INP. Missing CrUX remains unknown.",
  };

  const latestEntityRun = latestResolvedFact(resolved, "entity.consistency.run");
  const latestEntityRunId = String(latestEntityRun?.scope.runId || "");
  const entityComparisons = Object.values(resolved)
    .filter((item) => item.field.startsWith("entity.consistency.") && item.field !== "entity.consistency.run")
    .filter((item) => !latestEntityRunId || String(item.scope.runId || "") === latestEntityRunId)
    .map((item) => item.value)
    .filter((value): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value)))
    .sort((a, b) => String(a.dimension || "").localeCompare(String(b.dimension || "")));
  const entity = {
    runId: latestEntityRunId,
    generatedAt: latestEntityRun?.observedAt || "",
    counts: (latestEntityRun?.value && typeof latestEntityRun.value === "object" && !Array.isArray(latestEntityRun.value))
      ? (latestEntityRun.value as Record<string, unknown>).counts || null
      : null,
    comparisons: entityComparisons,
    boundary: (latestEntityRun?.value && typeof latestEntityRun.value === "object" && !Array.isArray(latestEntityRun.value))
      ? String((latestEntityRun.value as Record<string, unknown>).boundary || "")
      : "",
    evidenceClaimIds: [
      latestEntityRun?.claimId,
      ...Object.values(resolved)
        .filter((item) => item.field.startsWith("entity.consistency.") && item.field !== "entity.consistency.run")
        .filter((item) => !latestEntityRunId || String(item.scope.runId || "") === latestEntityRunId)
        .map((item) => item.claimId),
    ].filter(Boolean),
  };

  const latestEconomicsProfile = latestResolvedFact(resolved, "economics.profile");
  const latestEconomicsScenarioRun = latestResolvedFact(resolved, "economics.scenario.run");
  const economicsInputFacts = Object.values(resolved)
    .filter((item) => item.field.startsWith("economics."))
    .filter((item) => !item.field.startsWith("economics.scenario."))
    .filter((item) => item.field !== "economics.profile")
    .sort((a, b) => a.field.localeCompare(b.field));
  const economics = {
    profile: latestEconomicsProfile?.value ?? null,
    inputs: Object.fromEntries(economicsInputFacts.map((item) => [
      item.field,
      {
        value: item.value,
        provenance: item.provenance,
        provider: item.provider,
        confidence: item.confidence,
        evidenceClaimId: item.claimId,
        observedAt: item.observedAt,
      },
    ])),
    scenarios: (latestEconomicsScenarioRun?.value && typeof latestEconomicsScenarioRun.value === "object" && !Array.isArray(latestEconomicsScenarioRun.value))
      ? (latestEconomicsScenarioRun.value as Record<string, unknown>).scenarios || []
      : [],
    currency: (latestEconomicsScenarioRun?.value && typeof latestEconomicsScenarioRun.value === "object" && !Array.isArray(latestEconomicsScenarioRun.value))
      ? String((latestEconomicsScenarioRun.value as Record<string, unknown>).currency || firstResolvedValue(resolved, "economics.currency", "EUR") || "EUR")
      : String(firstResolvedValue(resolved, "economics.currency", "EUR") || "EUR"),
    boundary: (latestEconomicsScenarioRun?.value && typeof latestEconomicsScenarioRun.value === "object" && !Array.isArray(latestEconomicsScenarioRun.value))
      ? String((latestEconomicsScenarioRun.value as Record<string, unknown>).boundary || "")
      : "Economic inputs retain provenance; calculated scenarios require explicit dependencies and never substitute missing values.",
    evidenceClaimIds: [
      latestEconomicsProfile?.claimId,
      latestEconomicsScenarioRun?.claimId,
      ...economicsInputFacts.map((item) => item.claimId),
    ].filter(Boolean),
  };

  const latestConstraintRun = latestResolvedFact(resolved, "constraint.run");
  const constraintStages = Object.values(resolved)
    .filter((item) => item.field.startsWith("constraint.stage."))
    .map((item) => item.value)
    .filter((value): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value)))
    .sort((a, b) => String(a.id || "").localeCompare(String(b.id || "")));
  const constraintRunValue = (latestConstraintRun?.value && typeof latestConstraintRun.value === "object" && !Array.isArray(latestConstraintRun.value))
    ? latestConstraintRun.value as Record<string, unknown>
    : {};
  const constraints = {
    generatedAt: latestConstraintRun?.observedAt || "",
    sufficientlyEvidencedStages: Number(constraintRunValue.sufficientlyEvidencedStages || 0),
    coveragePercent: Number(constraintRunValue.coveragePercent || 0),
    primaryBottleneck: constraintRunValue.primaryBottleneck || null,
    primaryBottleneckReason: String(constraintRunValue.primaryBottleneckReason || "No canonical constraint run exists yet."),
    stages: constraintStages,
    boundary: String(constraintRunValue.boundary || "Unknown/partial stages cannot become the primary bottleneck."),
    evidenceClaimIds: [
      latestConstraintRun?.claimId,
      ...Object.values(resolved).filter((item) => item.field.startsWith("constraint.stage.")).map((item) => item.claimId),
    ].filter(Boolean),
  };

  const latestStrategyRun = latestResolvedFact(resolved, "strategy.compiler.run");
  const latestStrategyRunId = String(latestStrategyRun?.scope.runId || "");
  const opportunityFacts = Object.values(resolved)
    .filter((item) => item.field === "strategy.opportunity")
    .filter((item) => !latestStrategyRunId || String(item.scope.runId || "") === latestStrategyRunId)
    .map((item) => ({ claimId: item.claimId, value: item.value }))
    .filter((item): item is { claimId: string; value: Record<string, unknown> } => Boolean(item.value && typeof item.value === "object" && !Array.isArray(item.value)))
    .sort((a, b) => Number(b.value.priorityScore || 0) - Number(a.value.priorityScore || 0));
  const latestNextBestAction = Object.values(resolved)
    .filter((item) => item.field === "strategy.nextBestAction")
    .filter((item) => !latestStrategyRunId || String(item.scope.runId || "") === latestStrategyRunId)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0] || null;
  const nextBestActionValue = (latestNextBestAction?.value && typeof latestNextBestAction.value === "object" && !Array.isArray(latestNextBestAction.value))
    ? (latestNextBestAction.value as Record<string, unknown>).action
    : null;
  const nextBestActionId = (nextBestActionValue && typeof nextBestActionValue === "object" && !Array.isArray(nextBestActionValue))
    ? String((nextBestActionValue as Record<string, unknown>).id || "")
    : "";
  const latestProgramActionCompilation = latestResolvedFact(resolved, "program.growth-action.compilation");
  const programActionCompilationValue = latestProgramActionCompilation?.value && typeof latestProgramActionCompilation.value === "object" && !Array.isArray(latestProgramActionCompilation.value)
    ? latestProgramActionCompilation.value as Record<string, unknown>
    : {};
  const compiledProgramActionId = String(programActionCompilationValue.actionId || "");
  // Strategy's Next Best Action remains analytical truth. When an approved Growth
  // Program has explicitly compiled one exact action, that immutable receipt becomes
  // the control-plane execution target used by connector/policy/workflow projections.
  const executionTargetActionId = compiledProgramActionId || nextBestActionId;
  const latestResourceAllocation = Object.values(resolved)
    .filter((item) => item.field === "strategy.resource-allocation.scenario")
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0] || null;
  const latestAiAugmentation = Object.values(resolved)
    .filter((item) => item.field === "ai.strategy.augmentation")
    .filter((item) => !executionTargetActionId || String(item.scope.actionId || "") === executionTargetActionId)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0] || null;
  const latestAiRun = Object.values(resolved)
    .filter((item) => item.field === "ai.strategy.run")
    .filter((item) => !executionTargetActionId || String(item.scope.actionId || "") === executionTargetActionId)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0] || null;
  const strategy = {
    runId: latestStrategyRunId,
    generatedAt: latestStrategyRun?.observedAt || "",
    opportunityCount: Number((latestStrategyRun?.value && typeof latestStrategyRun.value === "object" && !Array.isArray(latestStrategyRun.value)) ? (latestStrategyRun.value as Record<string, unknown>).opportunityCount || 0 : 0),
    nextBestOpportunityId: String((latestStrategyRun?.value && typeof latestStrategyRun.value === "object" && !Array.isArray(latestStrategyRun.value)) ? (latestStrategyRun.value as Record<string, unknown>).nextBestOpportunityId || "" : ""),
    nextBestAction: nextBestActionValue || null,
    executionTargetActionId,
    programExecutionTarget: Object.keys(programActionCompilationValue).length
      ? { ...programActionCompilationValue, observedAt: latestProgramActionCompilation?.observedAt || "", evidenceClaimId: latestProgramActionCompilation?.claimId || "" }
      : null,
    opportunities: opportunityFacts.map((item) => item.value),
    aiAugmentation: latestAiAugmentation?.value && typeof latestAiAugmentation.value === "object" && !Array.isArray(latestAiAugmentation.value)
      ? {
          ...(latestAiAugmentation.value as Record<string, unknown>),
          observedAt: latestAiAugmentation.observedAt,
          evidenceClaimId: latestAiAugmentation.claimId,
          runEvidenceClaimId: latestAiRun?.claimId || "",
          provenance: latestAiAugmentation.provenance,
          qualityState: latestAiAugmentation.qualityState,
        }
      : null,
    boundary: String((latestStrategyRun?.value && typeof latestStrategyRun.value === "object" && !Array.isArray(latestStrategyRun.value)) ? (latestStrategyRun.value as Record<string, unknown>).boundary || "" : ""),
    legacyBoundary: String((latestStrategyRun?.value && typeof latestStrategyRun.value === "object" && !Array.isArray(latestStrategyRun.value)) ? (latestStrategyRun.value as Record<string, unknown>).legacyBoundary || "" : ""),
    resourceAllocation: latestResourceAllocation?.value && typeof latestResourceAllocation.value === "object" && !Array.isArray(latestResourceAllocation.value)
      ? { ...(latestResourceAllocation.value as Record<string, unknown>), observedAt: latestResourceAllocation.observedAt, evidenceClaimId: latestResourceAllocation.claimId }
      : null,
    missingEvidence: (latestStrategyRun?.value && typeof latestStrategyRun.value === "object" && !Array.isArray(latestStrategyRun.value) && Array.isArray((latestStrategyRun.value as Record<string, unknown>).missingEvidence))
      ? ((latestStrategyRun.value as Record<string, unknown>).missingEvidence as unknown[]).map(String)
      : [],
    evidenceClaimIds: [
      latestStrategyRun?.claimId,
      latestNextBestAction?.claimId,
      latestAiAugmentation?.claimId,
      latestAiRun?.claimId,
      latestProgramActionCompilation?.claimId,
      ...opportunityFacts.map((item) => item.claimId),
    ].filter(Boolean),
  };

  const latestConnectorRun = latestResolvedFact(resolved, "connector.discovery.run");
  const latestConnectorRunId = String(latestConnectorRun?.scope.runId || "");
  const connectorStates = Object.values(resolved)
    .filter((item) => item.field === "connector.state")
    .filter((item) => !latestConnectorRunId || String(item.scope.runId || "") === latestConnectorRunId)
    .map((item) => item.value)
    .filter((value): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value)))
    .sort((a, b) => String(a.label || a.id || "").localeCompare(String(b.label || b.id || "")));
  const connectorRunValue = latestConnectorRun?.value && typeof latestConnectorRun.value === "object" && !Array.isArray(latestConnectorRun.value)
    ? (latestConnectorRun.value as Record<string, unknown>)
    : {};
  const connectorRunActionId = String(connectorRunValue.nextBestActionId || "");
  const connectorStaleForCurrentAction = Boolean(
    latestConnectorRun && connectorRunActionId !== executionTargetActionId,
  );
  const connectorActionMatches = connectorStaleForCurrentAction
    ? []
    : Object.values(resolved)
        .filter((item) => item.field === "connector.action.match")
        .filter((item) => !latestConnectorRunId || String(item.scope.runId || "") === latestConnectorRunId)
        .map((item) => item.value)
        .filter((value): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value)))
        .sort((a, b) => String(a.connectorLabel || a.connectorId || "").localeCompare(String(b.connectorLabel || b.connectorId || "")));
  const connectors = {
    runId: latestConnectorRunId,
    generatedAt: latestConnectorRun?.observedAt || "",
    frameworkVersion: String(connectorRunValue.frameworkVersion || ""),
    nextBestActionId: connectorRunActionId,
    nextBestActionType: String(connectorRunValue.nextBestActionType || ""),
    currentStrategyActionId: nextBestActionId,
    currentExecutionActionId: executionTargetActionId,
    staleForCurrentAction: connectorStaleForCurrentAction,
    counts: connectorRunValue.counts || null,
    states: connectorStates,
    actionMatches: connectorActionMatches,
    boundary: connectorStaleForCurrentAction
      ? "Connector discovery belongs to an older canonical action. Refresh connector capabilities before using any action match; framework execution remains disabled."
      : String(connectorRunValue.boundary || "Connector capabilities have not been refreshed yet."),
    evidenceClaimIds: [
      latestConnectorRun?.claimId,
      ...Object.values(resolved)
        .filter((item) => item.field === "connector.state" || item.field === "connector.action.match")
        .filter((item) => !latestConnectorRunId || String(item.scope.runId || "") === latestConnectorRunId)
        .map((item) => item.claimId),
    ].filter(Boolean),
  };

  const latestPolicyProfile = latestResolvedFact(resolved, "policy.profile");
  const latestPolicyAuthorization = latestResolvedFact(resolved, "policy.authorization");
  const latestPolicyApproval = Object.values(resolved)
    .filter((item) => item.field === "policy.action.approval")
    .filter((item) => !executionTargetActionId || String(item.scope.actionId || "") === executionTargetActionId)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0] || null;
  const policyProfileValue = latestPolicyProfile?.value && typeof latestPolicyProfile.value === "object" && !Array.isArray(latestPolicyProfile.value)
    ? (latestPolicyProfile.value as Record<string, unknown>)
    : {};
  const policyAuthorizationValue = latestPolicyAuthorization?.value && typeof latestPolicyAuthorization.value === "object" && !Array.isArray(latestPolicyAuthorization.value)
    ? (latestPolicyAuthorization.value as Record<string, unknown>)
    : {};
  const policyActionId = String(policyAuthorizationValue.actionId || "");
  const policyConnectorRunId = String(policyAuthorizationValue.connectorRunId || "");
  const policyStaleForCurrentAction = Boolean(
    latestPolicyAuthorization && (
      policyActionId !== executionTargetActionId ||
      (!compiledProgramActionId && policyActionId !== nextBestActionId) ||
      policyConnectorRunId !== latestConnectorRunId ||
      connectorStaleForCurrentAction
    ),
  );
  const policy = {
    policyId: String(policyProfileValue.policyId || policyAuthorizationValue.policyId || ""),
    profile: policyProfileValue,
    currentStrategyActionId: nextBestActionId,
    currentExecutionActionId: executionTargetActionId,
    currentConnectorRunId: latestConnectorRunId,
    staleForCurrentAction: policyStaleForCurrentAction,
    authorization: policyStaleForCurrentAction ? null : (latestPolicyAuthorization ? policyAuthorizationValue : null),
    approval: policyStaleForCurrentAction
      ? null
      : latestPolicyApproval?.value && typeof latestPolicyApproval.value === "object" && !Array.isArray(latestPolicyApproval.value)
        ? latestPolicyApproval.value
        : null,
    frameworkExecutionEnabled: false,
    boundary: policyStaleForCurrentAction
      ? "Policy authorization belongs to an older action or connector discovery state. Re-evaluate policy before treating any authorization result as current; execution remains disabled."
      : String(policyAuthorizationValue.boundary || "Policy authorization has not been evaluated for the current action yet. Execution remains disabled."),
    evidenceClaimIds: [
      latestPolicyProfile?.claimId,
      latestPolicyAuthorization?.claimId,
      latestPolicyApproval?.claimId,
      ...Object.values(resolved)
        .filter((item) => item.field === "policy.authorization.run")
        .filter((item) => !policyActionId || String(item.scope.actionId || "") === policyActionId)
        .map((item) => item.claimId),
    ].filter(Boolean),
  };

  const latestExecutionWorkflow = latestResolvedFact(resolved, "execution.workflow");
  const executionWorkflowValue = latestExecutionWorkflow?.value && typeof latestExecutionWorkflow.value === "object" && !Array.isArray(latestExecutionWorkflow.value)
    ? (latestExecutionWorkflow.value as Record<string, unknown>)
    : {};
  const executionWorkflowId = String(executionWorkflowValue.id || executionWorkflowValue.workflowId || "");
  const executionActionId = String(executionWorkflowValue.actionId || "");
  const executionStaleForCurrentAction = Boolean(latestExecutionWorkflow && executionActionId !== executionTargetActionId);
  const executionEvents = executionStaleForCurrentAction || !executionWorkflowId
    ? []
    : Object.values(resolved)
        .filter((item) => item.field === "execution.workflow.event")
        .filter((item) => String(item.scope.workflowId || "") === executionWorkflowId)
        .map((item) => item.value)
        .filter((value): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value)))
        .sort((a, b) => Number(a.sequence || 0) - Number(b.sequence || 0));
  const latestOrchestrationDispatch = latestResolvedFact(resolved, "execution.orchestration.dispatch");
  const orchestrationDispatchValue = latestOrchestrationDispatch?.value && typeof latestOrchestrationDispatch.value === "object" && !Array.isArray(latestOrchestrationDispatch.value)
    ? (latestOrchestrationDispatch.value as Record<string, unknown>)
    : {};
  const orchestrationMatchesCurrentWorkflow = Boolean(
    latestOrchestrationDispatch &&
    !executionStaleForCurrentAction &&
    executionWorkflowId &&
    String(orchestrationDispatchValue.workflowId || "") === executionWorkflowId,
  );
  const execution = {
    workflowId: executionStaleForCurrentAction ? "" : executionWorkflowId,
    currentStrategyActionId: nextBestActionId,
    currentExecutionActionId: executionTargetActionId,
    staleForCurrentAction: executionStaleForCurrentAction,
    workflow: executionStaleForCurrentAction ? null : (latestExecutionWorkflow ? executionWorkflowValue : null),
    events: executionEvents,
    state: executionStaleForCurrentAction ? "" : String(executionWorkflowValue.state || ""),
    authorizationRunId: executionStaleForCurrentAction ? "" : String(executionWorkflowValue.authorizationRunId || ""),
    authorizationSnapshotHash: executionStaleForCurrentAction ? "" : String(executionWorkflowValue.authorizationSnapshotHash || ""),
    connectorId: executionStaleForCurrentAction ? "" : String(executionWorkflowValue.connectorId || ""),
    orchestration: orchestrationMatchesCurrentWorkflow ? orchestrationDispatchValue : null,
    verificationRequired: Boolean(latestExecutionWorkflow && !executionStaleForCurrentAction && String(executionWorkflowValue.state || "") === "succeeded"),
    boundary: executionStaleForCurrentAction
      ? "The latest durable workflow belongs to an older canonical action. Historical execution state is retained, but it is not projected onto the current Next Best Action."
      : String(executionWorkflowValue.boundary || "No durable execution workflow exists for the current action yet. Workflow success, when present, is not independent verification."),
    evidenceClaimIds: [
      latestExecutionWorkflow?.claimId,
      orchestrationMatchesCurrentWorkflow ? latestOrchestrationDispatch?.claimId : null,
      ...Object.values(resolved)
        .filter((item) => item.field === "execution.workflow.event")
        .filter((item) => !executionWorkflowId || String(item.scope.workflowId || "") === executionWorkflowId)
        .map((item) => item.claimId),
    ].filter(Boolean),
  };

  const latestVerificationReceipt = latestResolvedFact(resolved, "verification.receipt");
  const verificationReceiptValue = latestVerificationReceipt?.value && typeof latestVerificationReceipt.value === "object" && !Array.isArray(latestVerificationReceipt.value)
    ? (latestVerificationReceipt.value as Record<string, unknown>)
    : {};
  const verificationWorkflowId = String(verificationReceiptValue.workflowId || "");
  const verificationActionId = String(verificationReceiptValue.actionId || "");
  const verificationStaleForCurrentWorkflow = Boolean(
    latestVerificationReceipt && (
      executionStaleForCurrentAction ||
      !executionWorkflowId ||
      verificationWorkflowId !== executionWorkflowId ||
      verificationActionId !== executionTargetActionId
    ),
  );
  const verificationStatus = verificationStaleForCurrentWorkflow ? "" : String(verificationReceiptValue.status || "");
  const verification = {
    receiptId: verificationStaleForCurrentWorkflow ? "" : String(verificationReceiptValue.id || verificationReceiptValue.receiptId || ""),
    workflowId: verificationStaleForCurrentWorkflow ? "" : verificationWorkflowId,
    actionId: verificationStaleForCurrentWorkflow ? "" : verificationActionId,
    status: verificationStatus,
    verifierType: verificationStaleForCurrentWorkflow ? "" : String(verificationReceiptValue.verifierType || ""),
    checkedAt: verificationStaleForCurrentWorkflow ? null : (verificationReceiptValue.checkedAt || null),
    implementationPostconditionVerified: verificationStatus === "verified",
    precondition: verificationStaleForCurrentWorkflow ? null : (verificationReceiptValue.precondition || null),
    expectedPostcondition: verificationStaleForCurrentWorkflow ? null : (verificationReceiptValue.expectedPostcondition || null),
    observedPostcondition: verificationStaleForCurrentWorkflow ? null : (verificationReceiptValue.observedPostcondition || null),
    checks: verificationStaleForCurrentWorkflow ? [] : (Array.isArray(verificationReceiptValue.checks) ? verificationReceiptValue.checks : []),
    measurement: verificationStaleForCurrentWorkflow ? null : (verificationReceiptValue.measurement || null),
    staleForCurrentWorkflow: verificationStaleForCurrentWorkflow,
    boundary: verificationStaleForCurrentWorkflow
      ? "The latest verification receipt belongs to an older workflow/action. Historical proof is retained but is not projected onto the current canonical action."
      : String(verificationReceiptValue.note || "No formal postcondition verification receipt exists for the current successful workflow yet."),
    evidenceClaimIds: [
      latestVerificationReceipt?.claimId,
      ...Object.values(resolved)
        .filter((item) => item.field === "verification.observation" || item.field === "verification.attempt")
        .filter((item) => !verificationWorkflowId || String(item.scope.workflowId || "") === verificationWorkflowId)
        .map((item) => item.claimId),
    ].filter(Boolean),
  };
  execution.verificationRequired = Boolean(
    latestExecutionWorkflow &&
    !executionStaleForCurrentAction &&
    String(executionWorkflowValue.state || "") === "succeeded" &&
    verificationStatus !== "verified"
  );

  const latestExperimentRecord = latestResolvedFact(resolved, "experiment.record");
  const experimentRecordValue = latestExperimentRecord?.value && typeof latestExperimentRecord.value === "object" && !Array.isArray(latestExperimentRecord.value)
    ? (latestExperimentRecord.value as Record<string, unknown>)
    : {};
  const experimentId = String(experimentRecordValue.id || experimentRecordValue.experimentId || "");
  const experimentWorkflowId = String(experimentRecordValue.workflowId || "");
  const experimentActionId = String(experimentRecordValue.actionId || "");
  const experimentReceiptId = String(experimentRecordValue.verificationReceiptId || "");
  const experimentStaleForCurrentWorkflow = Boolean(
    latestExperimentRecord && (
      verificationStaleForCurrentWorkflow ||
      verificationStatus !== "verified" ||
      !verificationWorkflowId ||
      experimentWorkflowId !== verificationWorkflowId ||
      experimentActionId !== verificationActionId ||
      experimentReceiptId !== String(verificationReceiptValue.id || verificationReceiptValue.receiptId || "")
    ),
  );
  const experimentObservations = experimentId && !experimentStaleForCurrentWorkflow
    ? Object.values(resolved)
        .filter((item) => item.field === "experiment.observation")
        .filter((item) => String(item.scope.experimentId || "") === experimentId)
        .map((item) => item.value)
        .filter((value): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value)))
    : [];
  const experiment = {
    ...(experimentStaleForCurrentWorkflow ? {} : experimentRecordValue),
    experimentId: experimentStaleForCurrentWorkflow ? "" : experimentId,
    workflowId: experimentStaleForCurrentWorkflow ? "" : experimentWorkflowId,
    actionId: experimentStaleForCurrentWorkflow ? "" : experimentActionId,
    verificationReceiptId: experimentStaleForCurrentWorkflow ? "" : experimentReceiptId,
    currentVerificationReceiptId: String(verificationReceiptValue.id || verificationReceiptValue.receiptId || ""),
    staleForCurrentWorkflow: experimentStaleForCurrentWorkflow,
    observations: experimentObservations,
    baselineObservation: experimentStaleForCurrentWorkflow
      ? null
      : experimentRecordValue.baselineObservation || experimentObservations.find((item) => item.phase === "baseline") || null,
    outcomeObservation: experimentStaleForCurrentWorkflow
      ? null
      : experimentRecordValue.outcomeObservation || experimentObservations.find((item) => item.phase === "outcome") || null,
    boundary: experimentStaleForCurrentWorkflow
      ? "The latest experiment belongs to an older verified workflow/action. Historical observations remain durable but are not projected onto the current execution receipt."
      : String(experimentRecordValue.boundary || "No formal v9.37 experiment is locked for the current verified action. Outcome measurement remains observational and non-causal."),
    evidenceClaimIds: [
      latestExperimentRecord?.claimId,
      ...Object.values(resolved)
        .filter((item) => item.field === "experiment.observation" || item.field === "experiment.outcome")
        .filter((item) => !experimentId || String(item.scope.experimentId || "") === experimentId)
        .map((item) => item.claimId),
    ].filter(Boolean),
  };

  const latestLearningRecord = latestResolvedFact(resolved, "learning.record");
  const learningRecordValue = latestLearningRecord?.value && typeof latestLearningRecord.value === "object" && !Array.isArray(latestLearningRecord.value)
    ? latestLearningRecord.value as Record<string, unknown>
    : {};
  const learningRecordExperimentId = String(learningRecordValue.experimentId || "");
  const learningRecordActionId = String(learningRecordValue.actionId || "");
  const learningRecordStaleForCurrentExperiment = Boolean(
    Object.keys(learningRecordValue).length && (
      !experimentId ||
      learningRecordExperimentId !== experimentId ||
      learningRecordActionId !== experimentActionId
    ),
  );
  const latestPlaybookRecommendation = Object.values(resolved)
    .filter((item) => item.field === "playbook.recommendation")
    .filter((item) => !executionTargetActionId || String(item.scope.actionId || "") === executionTargetActionId)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0] || null;
  const playbookRecommendationValue = latestPlaybookRecommendation?.value && typeof latestPlaybookRecommendation.value === "object" && !Array.isArray(latestPlaybookRecommendation.value)
    ? latestPlaybookRecommendation.value as Record<string, unknown>
    : {};
  const recommendationActionId = String(playbookRecommendationValue.actionId || "");
  const recommendationStaleForCurrentAction = Boolean(
    Object.keys(playbookRecommendationValue).length && (
      !executionTargetActionId || recommendationActionId !== executionTargetActionId
    ),
  );
  const learning = {
    engineVersion: "9.38",
    record: learningRecordStaleForCurrentExperiment ? null : Object.keys(learningRecordValue).length ? learningRecordValue : null,
    recordId: learningRecordStaleForCurrentExperiment ? "" : String(learningRecordValue.recordId || ""),
    experimentId: learningRecordStaleForCurrentExperiment ? "" : learningRecordExperimentId,
    actionId: learningRecordStaleForCurrentExperiment ? "" : learningRecordActionId,
    recordStaleForCurrentExperiment: learningRecordStaleForCurrentExperiment,
    recommendation: recommendationStaleForCurrentAction ? null : Object.keys(playbookRecommendationValue).length ? playbookRecommendationValue : null,
    recommendationId: recommendationStaleForCurrentAction ? "" : String(playbookRecommendationValue.recommendationId || ""),
    recommendationStaleForCurrentAction,
    boundary: "Outcome Learning records verified experiment results privately. Only opt-in anonymous aggregates that pass minimum sample, business, workspace and directional thresholds can support an advisory playbook; no causal or execution permission claim is created.",
    evidenceClaimIds: [
      latestLearningRecord?.claimId,
      latestPlaybookRecommendation?.claimId,
    ].filter(Boolean),
  };

  const latestOutcome30d = latestResolvedFactForScope(resolved, "business.outcome.summary", { window: "30d" });
  const latestOutcomeLifetime = latestResolvedFactForScope(resolved, "business.outcome.summary", { window: "lifetime" });
  const outcome30dValue = latestOutcome30d?.value && typeof latestOutcome30d.value === "object" && !Array.isArray(latestOutcome30d.value)
    ? latestOutcome30d.value as Record<string, unknown>
    : {};
  const outcomeLifetimeValue = latestOutcomeLifetime?.value && typeof latestOutcomeLifetime.value === "object" && !Array.isArray(latestOutcomeLifetime.value)
    ? latestOutcomeLifetime.value as Record<string, unknown>
    : {};
  const experimentOutcomeReceipts = Object.values(resolved)
    .filter((item) => item.field === "experiment.businessOutcomeReceipt")
    .map((item) => item.value)
    .filter((value): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value)));
  const actionOutcomeReceipts = Object.values(resolved)
    .filter((item) => item.field === "action.businessOutcomeObservedAfter")
    .map((item) => item.value)
    .filter((value): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value)));
  const outcomes = {
    engineVersion: "9.54",
    recent30d: Object.keys(outcome30dValue).length ? outcome30dValue : null,
    lifetime: Object.keys(outcomeLifetimeValue).length ? outcomeLifetimeValue : null,
    experimentReceipts: experimentOutcomeReceipts,
    actionObservedAfterReceipts: actionOutcomeReceipts,
    latestObservedAt: latestOutcome30d?.observedAt || latestOutcomeLifetime?.observedAt || "",
    boundary: "Business outcome receipts prove that leads, bookings, sales or monetary outcomes were recorded by the named source. Temporal/action/experiment associations remain observational and do not prove causality.",
    evidenceClaimIds: [
      latestOutcome30d?.claimId,
      latestOutcomeLifetime?.claimId,
      ...Object.values(resolved).filter((item) => item.field === "experiment.businessOutcomeReceipt" || item.field === "action.businessOutcomeObservedAfter").map((item) => item.claimId),
    ].filter(Boolean),
  };

  const latestMonitoringProfile = latestResolvedFact(resolved, "monitoring.profile");
  const monitoringProfileValue = latestMonitoringProfile?.value && typeof latestMonitoringProfile.value === "object" && !Array.isArray(latestMonitoringProfile.value)
    ? (latestMonitoringProfile.value as Record<string, unknown>)
    : {};
  const latestMonitoringRun = latestResolvedFact(resolved, "monitoring.run");
  const monitoringRunValue = latestMonitoringRun?.value && typeof latestMonitoringRun.value === "object" && !Array.isArray(latestMonitoringRun.value)
    ? (latestMonitoringRun.value as Record<string, unknown>)
    : {};
  const monitoringRunId = String(monitoringRunValue.runId || "");
  const monitoringChanges = monitoringRunId
    ? Object.values(resolved)
        .filter((item) => item.field === "monitoring.change")
        .filter((item) => String(item.scope.runId || "") === monitoringRunId)
        .map((item) => item.value)
        .filter((value): value is Record<string, unknown> => Boolean(value && typeof value === "object" && !Array.isArray(value)))
    : [];
  const latestAutopilot = latestResolvedFact(resolved, "monitoring.autopilot");
  const autopilotValue = latestAutopilot?.value && typeof latestAutopilot.value === "object" && !Array.isArray(latestAutopilot.value)
    ? (latestAutopilot.value as Record<string, unknown>)
    : {};
  const monitoring = {
    runId: monitoringRunId,
    profileId: String(monitoringProfileValue.profileId || monitoringRunValue.profileId || ""),
    previousRunId: String(monitoringRunValue.previousRunId || ""),
    snapshotHash: String(monitoringRunValue.snapshotHash || ""),
    sources: Array.isArray(monitoringProfileValue.sources) ? monitoringProfileValue.sources : Array.isArray(monitoringRunValue.sources) ? monitoringRunValue.sources : [],
    profile: Object.keys(monitoringProfileValue).length ? monitoringProfileValue : monitoringRunValue.profile && typeof monitoringRunValue.profile === "object" && !Array.isArray(monitoringRunValue.profile) ? monitoringRunValue.profile : null,
    pointCount: Number(monitoringRunValue.pointCount || 0),
    changeCount: Number(monitoringRunValue.changeCount || monitoringChanges.length || 0),
    regressionCount: Number(monitoringRunValue.regressionCount || monitoringChanges.filter((item) => item.changeType === "regression").length || 0),
    recoveryCount: Number(monitoringRunValue.recoveryCount || monitoringChanges.filter((item) => item.changeType === "recovery").length || 0),
    criticalCount: Number(monitoringRunValue.criticalCount || monitoringChanges.filter((item) => item.severity === "critical").length || 0),
    highCount: Number(monitoringRunValue.highCount || monitoringChanges.filter((item) => item.severity === "high").length || 0),
    baseline: Boolean(latestMonitoringRun && !String(monitoringRunValue.previousRunId || "")),
    verificationRegressed: monitoringChanges.some((item) => item.invalidatesVerification === true),
    requiresStrategyRecompile: monitoringChanges.some((item) => item.requiresStrategyRecompile === true),
    requiresPolicyReevaluation: monitoringChanges.some((item) => item.requiresPolicyReevaluation === true),
    refresh: monitoringRunValue.refresh && typeof monitoringRunValue.refresh === "object" ? monitoringRunValue.refresh : {},
    changes: monitoringChanges,
    autopilot: Object.keys(autopilotValue).length ? autopilotValue : null,
    boundary: String(monitoringRunValue.boundary || "No continuous monitoring baseline exists yet. v9.57 can hand material drift to the separate policy-governed Continuous Autopilot coordinator only when explicitly enabled."),
    evidenceClaimIds: [
      latestMonitoringProfile?.claimId,
      latestMonitoringRun?.claimId,
      latestAutopilot?.claimId,
      ...Object.values(resolved)
        .filter((item) => item.field === "monitoring.change")
        .filter((item) => !monitoringRunId || String(item.scope.runId || "") === monitoringRunId)
        .map((item) => item.claimId),
    ].filter(Boolean),
  };

  const latestMarketMemory = latestResolvedFact(resolved, "market.memory");
  const marketMemoryValue = latestMarketMemory?.value && typeof latestMarketMemory.value === "object" && !Array.isArray(latestMarketMemory.value)
    ? latestMarketMemory.value as Record<string, unknown>
    : {};
  const marketMemory = {
    ...(Object.keys(marketMemoryValue).length ? marketMemoryValue : {
      engineVersion: "9.61",
      readiness: "empty",
      localHistory: { runCount: 0, comparisonCount: 0, trend: "not-measured", recurringSignals: [] },
      privateLearning: { recordCount: 0, actionPatterns: [] },
      categoryMemory: { status: "unavailable", eligiblePatternCount: 0, patterns: [] },
      currentActionMemory: { status: "no-memory-match" },
    }),
    evidenceClaimIds: [latestMarketMemory?.claimId].filter(Boolean),
    boundary: String((marketMemoryValue as Record<string, unknown>).boundary || "Market Memory is not compiled yet. It may use this business's own dated history plus anonymity-qualified aggregate patterns only; no cross-client raw evidence is exposed."),
  };

  const now = new Date().toISOString();
  const schemaHistory = {
    preExperiments: { schemaVersion: 13 },
    experiments: { schemaVersion: 14 },
    outcomeReceipts: { schemaVersion: 16 },
    resourceAllocation: { schemaVersion: 17 },
    continuousAutopilot: { schemaVersion: 18 },
    marketMemory: { schemaVersion: 19 },
  };
  const snapshot = {
    schemaVersion: 19,
    schemaHistory,
    businessId: input.businessId,
    identity,
    search,
    external,
    performance,
    entity,
    economics,
    constraints,
    strategy,
    connectors,
    policy,
    execution,
    verification,
    experiment,
    learning,
    outcomes,
    monitoring,
    marketMemory,
    resolvedFacts: resolved,
    evidenceClaimIds: rows.map((row) => row.id),
    updatedAt: now,
  };
  const record = {
    id: `twin:${input.businessId}`,
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    schemaVersion: 19,
    identityJson: stableEvidenceJson(identity),
    snapshotJson: stableEvidenceJson(snapshot),
    evidenceClaimIdsJson: stableEvidenceJson(rows.map((row) => row.id)),
    resolutionJson: stableEvidenceJson(resolved),
    createdAt: now,
    updatedAt: now,
  };
  await db
    .insert(businessDigitalTwins)
    .values(record)
    .onConflictDoUpdate({
      target: businessDigitalTwins.businessId,
      set: {
        schemaVersion: record.schemaVersion,
        identityJson: record.identityJson,
        snapshotJson: record.snapshotJson,
        evidenceClaimIdsJson: record.evidenceClaimIdsJson,
        resolutionJson: record.resolutionJson,
        updatedAt: now,
      },
    });
  return snapshot;
}

export async function canonicalEvidenceForBusiness(businessId: string) {
  const db = getDb();
  const [claims, twin] = await Promise.all([
    db.query.evidenceClaims.findMany({
      where: eq(evidenceClaims.businessId, businessId),
      orderBy: [desc(evidenceClaims.observedAt)],
    }),
    db.query.businessDigitalTwins.findFirst({
      where: eq(businessDigitalTwins.businessId, businessId),
    }),
  ]);
  return {
    claims,
    resolved: resolveEvidenceRows(claims),
    twin: twin ? parseJson<Record<string, unknown>>(twin.snapshotJson, {}) : null,
  };
}
