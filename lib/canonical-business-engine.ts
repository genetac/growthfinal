import { canonicalEvidenceForBusiness, type ResolvedEvidenceFact } from "./canonical-evidence";
import { evidenceClaims } from "@/db/schema";
import { selectedCanonicalClaimIds } from "./canonical-evidence-selection";
import { usableCanonicalClaims, OBSERVATION_USABILITY_VERSION } from "./observation-usability.ts";
import { evaluateEvidenceFreshness, evidenceFieldRegistrySummary } from "./evidence-field-registry.ts";
import { sourceReachCapabilityInventory, sourceReachCoverageSummary, type LiveSourceConnectionState } from "./source-reach-live-adapters.ts";
import type { Business, WorkspaceSnapshot } from "./types";

export type CanonicalBusinessEvidenceSnapshot = {
  schemaVersion: 1;
  businessId: string;
  evidenceHash: string;
  totalClaimCount: number;
  resolvedFactCount: number;
  conflictedFactCount: number;
  selectedClaimCount: number;
  selectedClaims: Array<typeof evidenceClaims.$inferSelect>;
  usableClaims: Array<typeof evidenceClaims.$inferSelect>;
  resolvedFacts: Record<string, ResolvedEvidenceFact>;
  twin: Record<string, unknown> | null;
};

async function sha256Text(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Canonical current-evidence projection for analysis/UI consumers.
 *
 * Important: this deliberately does NOT select "the latest N rows".
 * The immutable ledger is resolved first by field+scope using the canonical
 * resolver. Consumers receive only current winners plus strong competing
 * claims needed to preserve conflict visibility.
 */
export async function loadCanonicalBusinessEvidenceSnapshot(businessId: string): Promise<CanonicalBusinessEvidenceSnapshot> {
  const canonical = await canonicalEvidenceForBusiness(businessId);
  const selectedIds = new Set(selectedCanonicalClaimIds(canonical.resolved));
  const selectedClaims = canonical.claims
    .filter((row) => selectedIds.has(row.id))
    .sort((a, b) => {
      const field = a.field.localeCompare(b.field);
      if (field) return field;
      const scope = a.scopeJson.localeCompare(b.scopeJson);
      if (scope) return scope;
      return Date.parse(b.observedAt) - Date.parse(a.observedAt);
    });
  const usableClaims = usableCanonicalClaims({ selectedClaims, claims: canonical.claims, resolvedFacts: canonical.resolved });
  const hashInput = `${OBSERVATION_USABILITY_VERSION}:${usableClaims.map((row) => row.id).sort().join(",")}\n` + selectedClaims
    .map((row) => `${row.id}:${row.payloadHash}:${row.qualityState}:${row.confidence}:${row.observedAt}`)
    .sort()
    .join("\n");
  return {
    schemaVersion: 1,
    businessId,
    evidenceHash: await sha256Text(hashInput),
    totalClaimCount: canonical.claims.length,
    resolvedFactCount: Object.keys(canonical.resolved).length,
    conflictedFactCount: Object.values(canonical.resolved).filter((fact) => fact.conflicted).length,
    selectedClaimCount: selectedClaims.length,
    selectedClaims,
    usableClaims,
    resolvedFacts: canonical.resolved,
    twin: canonical.twin,
  };
}


export type CanonicalBusinessEngineSnapshot = {
  schemaVersion: 1;
  generatedAt: string;
  workspaceId: string;
  businessId: string;
  identity: {
    id: string;
    name: string;
    category: string;
    city: string;
    country: string;
    website: string;
    phone: string;
    address: string;
    status: string;
  };
  evidence: CanonicalBusinessEvidenceSnapshot;
  conflicts: Array<{ key: string; field: string; claimId: string; competingClaimIds: string[] }>;
  coverage: {
    scanCoveragePercent: number | null;
    selectedFactCount: number;
    registryClassifiedCount: number;
    registryUnclassifiedCount: number;
    staleFactCount: number;
    freshFactCount: number;
    noExpiryFactCount: number;
    invalidTimeFactCount: number;
  };
  freshness: Array<{
    key: string;
    field: string;
    claimId: string;
    observedAt: string;
    state: "FRESH" | "STALE" | "NO_EXPIRY" | "INVALID_TIME";
    policyId: string;
    ageHours: number | null;
    expiresAt: string | null;
  }>;
  digitalTwin: Record<string, unknown> | null;
  deterministicAnalysis: {
    latestScan: null | { id: string; status: string; coveragePercent: number; confidence: string; revision: number; createdAt: string };
    findings: Array<{ id: string; pillar: string; severity: string; title: string; detail: string; evidenceState: string; createdAt: string }>;
    competitors: unknown[];
  };
  currentAiArtifact: null | { id: string; contentItemId: string; revision: number; status: string; model: string; title: string; updatedAt: string };
  opportunities: unknown[];
  growthActions: unknown[];
  nextBestAction: unknown | null;
  implementationState: unknown | null;
  verification: unknown[];
  outcomes: unknown[];
  sourceReadiness: ReturnType<typeof sourceReachCoverageSummary> & { rows: ReturnType<typeof sourceReachCapabilityInventory>; liveProbeRequired: true };
  boundary: string;
};

function parseArray(value: string): unknown[] {
  try { const parsed = JSON.parse(value || "[]"); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

function latestFactValue(snapshot: CanonicalBusinessEvidenceSnapshot, field: string): unknown | null {
  const row = Object.values(snapshot.resolvedFacts)
    .filter((fact) => fact.field === field)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0];
  return row?.value ?? null;
}

function allFactValues(snapshot: CanonicalBusinessEvidenceSnapshot, predicate: (field: string) => boolean): unknown[] {
  return Object.values(snapshot.resolvedFacts)
    .filter((fact) => predicate(fact.field))
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))
    .map((fact) => fact.value);
}

function providerConnected(workspace: WorkspaceSnapshot, businessId: string, ids: string[]) {
  return workspace.providerConnections.some((row) => row.businessId === businessId && ids.includes(row.providerId) && row.status === "connected");
}

function integrationConfigured(workspace: WorkspaceSnapshot, ids: string[]) {
  return workspace.integrations.some((row) => ids.includes(row.id) && row.configured && row.status !== "error");
}

function deriveLiveSourceState(workspace: WorkspaceSnapshot, businessId: string, evidence: CanonicalBusinessEvidenceSnapshot): LiveSourceConnectionState {
  const providers = new Set(evidence.selectedClaims.map((row) => row.provider));
  return {
    publicWebFetch: true,
    publicSearchFallback: integrationConfigured(workspace, ["search", "public-search", "google-search"]),
    dataForSeo: providerConnected(workspace, businessId, ["dataforseo"]),
    googleMapsDiscovery: providers.has("google-maps") || integrationConfigured(workspace, ["google-maps", "maps"]),
    registryDiscovery: providers.has("registry") || providers.has("rekvizitai") || integrationConfigured(workspace, ["registry", "rekvizitai"]),
    ga4: providerConnected(workspace, businessId, ["google-analytics", "ga4"]),
    searchConsole: providerConnected(workspace, businessId, ["search-console"]),
    googleBusinessProfile: providerConnected(workspace, businessId, ["business-profile", "google-business-profile"]),
    pageSpeed: integrationConfigured(workspace, ["pagespeed", "page-speed"]),
    crux: integrationConfigured(workspace, ["crux"]),
    githubPublic: integrationConfigured(workspace, ["github"]),
    rssPublic: integrationConfigured(workspace, ["rss"]),
    youtube: integrationConfigured(workspace, ["youtube"]),
    linkedin: integrationConfigured(workspace, ["linkedin"]),
    reddit: integrationConfigured(workspace, ["reddit"]),
  };
}

/**
 * One server-side current-business projection for UI/API/agent consumers.
 * It composes canonical Evidence/Twin truth with current product projections
 * without promoting legacy UI/task rows to canonical facts or actions.
 */
export async function loadCanonicalBusinessEngineSnapshot(input: {
  workspace: WorkspaceSnapshot;
  business: Business;
  now?: number;
}): Promise<CanonicalBusinessEngineSnapshot> {
  if (input.business.workspaceId !== input.workspace.workspace.id) throw new Error("TENANT_VIOLATION: business belongs to another workspace.");
  const evidence = await loadCanonicalBusinessEvidenceSnapshot(input.business.id);
  const now = input.now ?? Date.now();
  const freshness = Object.values(evidence.resolvedFacts)
    .map((fact) => {
      const evaluated = evaluateEvidenceFreshness({ field: fact.field, observedAt: fact.observedAt, now });
      return {
        key: fact.key,
        field: fact.field,
        claimId: fact.claimId,
        observedAt: fact.observedAt,
        state: evaluated.state,
        policyId: evaluated.policy.id,
        ageHours: evaluated.ageHours,
        expiresAt: evaluated.expiresAt,
      };
    })
    .sort((a, b) => a.field.localeCompare(b.field) || a.key.localeCompare(b.key));
  const registry = evidenceFieldRegistrySummary(Object.values(evidence.resolvedFacts).map((fact) => fact.field));
  const scans = input.workspace.scans
    .filter((row) => row.businessId === input.business.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const latestScan = scans[0] || null;
  const findings = input.workspace.findings
    .filter((row) => row.businessId === input.business.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, 50)
    .map((row) => ({ id: row.id, pillar: row.pillar, severity: row.severity, title: row.title, detail: row.detail, evidenceState: row.evidenceState, createdAt: row.createdAt }));
  const contentRevision = input.workspace.contentRevisions
    .filter((row) => row.businessId === input.business.id)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0] || null;
  const sourceRows = sourceReachCapabilityInventory(deriveLiveSourceState(input.workspace, input.business.id, evidence));
  const sourceSummary = sourceReachCoverageSummary(sourceRows);
  const opportunities = allFactValues(evidence, (field) => field === "strategy.opportunity");
  const nextBestAction = latestFactValue(evidence, "strategy.nextBestAction");
  const growthActions = nextBestAction ? [nextBestAction] : [];
  return {
    schemaVersion: 1,
    generatedAt: new Date(now).toISOString(),
    workspaceId: input.workspace.workspace.id,
    businessId: input.business.id,
    identity: {
      id: input.business.id,
      name: input.business.name,
      category: input.business.category,
      city: input.business.city,
      country: input.business.country,
      website: input.business.website,
      phone: input.business.phone,
      address: input.business.address,
      status: input.business.status,
    },
    evidence,
    conflicts: Object.values(evidence.resolvedFacts)
      .filter((fact) => fact.conflicted || fact.competingClaimIds.length)
      .map((fact) => ({ key: fact.key, field: fact.field, claimId: fact.claimId, competingClaimIds: fact.competingClaimIds })),
    coverage: {
      scanCoveragePercent: latestScan ? latestScan.coveragePercent : null,
      selectedFactCount: Object.keys(evidence.resolvedFacts).length,
      registryClassifiedCount: registry.classifiedCount,
      registryUnclassifiedCount: registry.unclassifiedCount,
      staleFactCount: freshness.filter((row) => row.state === "STALE").length,
      freshFactCount: freshness.filter((row) => row.state === "FRESH").length,
      noExpiryFactCount: freshness.filter((row) => row.state === "NO_EXPIRY").length,
      invalidTimeFactCount: freshness.filter((row) => row.state === "INVALID_TIME").length,
    },
    freshness,
    digitalTwin: evidence.twin,
    deterministicAnalysis: {
      latestScan: latestScan ? { id: latestScan.id, status: latestScan.status, coveragePercent: latestScan.coveragePercent, confidence: latestScan.confidence, revision: latestScan.revision, createdAt: latestScan.createdAt } : null,
      findings,
      competitors: latestScan ? parseArray(latestScan.competitorsJson) : [],
    },
    currentAiArtifact: contentRevision ? { id: contentRevision.id, contentItemId: contentRevision.contentItemId, revision: contentRevision.revision, status: contentRevision.status, model: contentRevision.model, title: contentRevision.title, updatedAt: contentRevision.updatedAt } : null,
    opportunities,
    growthActions,
    nextBestAction,
    implementationState: latestFactValue(evidence, "execution.workflow.event"),
    verification: allFactValues(evidence, (field) => field === "verification.observation" || field === "verification.attempt"),
    outcomes: allFactValues(evidence, (field) => field === "experiment.outcome" || field === "experiment.businessOutcomeReceipt" || field === "action.businessOutcomeObservedAfter"),
    sourceReadiness: { ...sourceSummary, rows: sourceRows, liveProbeRequired: true },
    boundary: "This projection is a read model. Canonical Evidence/Claims and the Digital Twin remain truth authority; legacy tasks/UI rows are not promoted to GrowthAction authority; source readiness here is connection/code readiness and still requires live source probes for production health.",
  };
}
