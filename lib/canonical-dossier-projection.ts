import type { Business, DossierPresentation, EvidenceState, Finding, GrowthTask } from "./types";
import type { CanonicalBusinessEvidenceSnapshot } from "./canonical-business-engine";
import type { growthActions, growthOpportunities, strategyCompilerRuns } from "@/db/schema";

type StrategyRunRow = typeof strategyCompilerRuns.$inferSelect;
type OpportunityRow = typeof growthOpportunities.$inferSelect;
type ActionRow = typeof growthActions.$inferSelect;

export type CanonicalDossierInput = {
  snapshot: CanonicalBusinessEvidenceSnapshot;
  compilerRun: StrategyRunRow | null;
  opportunities: OpportunityRow[];
  actions: ActionRow[];
};

export type CanonicalDossierProjection = {
  schemaVersion: 1;
  status: "canonical" | "compatibility-fallback";
  evidenceHash: string;
  totalClaimCount: number;
  selectedClaimCount: number;
  resolvedFactCount: number;
  conflictedFactCount: number;
  averageConfidence: number;
  compilerRunId: string;
  nextBestOpportunityId: string;
  nextBestActionId: string;
  identity: Partial<DossierPresentation["identity"]>;
  scores: DossierPresentation["scores"];
  findings: Finding[];
  commands: GrowthTask[];
  competitors: DossierPresentation["competitors"];
  evidence: DossierPresentation["evidence"];
  missingEvidence: string[];
  domainCounts: Array<{ domain: string; count: number }>;
  boundary: string;
};

function text(value: unknown) {
  return String(value ?? "").trim();
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function parseStringArray(value: string) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function factsByField(snapshot: CanonicalBusinessEvidenceSnapshot, field: string) {
  return Object.values(snapshot.resolvedFacts)
    .filter((fact) => fact.field === field)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
}

function latestFact(snapshot: CanonicalBusinessEvidenceSnapshot, field: string) {
  return factsByField(snapshot, field)[0] || null;
}

function factText(snapshot: CanonicalBusinessEvidenceSnapshot, field: string) {
  return text(latestFact(snapshot, field)?.value);
}

function evidenceStateForFact(
  fact: CanonicalBusinessEvidenceSnapshot["resolvedFacts"][string] | null,
): EvidenceState {
  if (!fact) return "not-measured";
  if (fact.provenance === "first-party-measured" || fact.provenance === "google-first-party") return "measured";
  if (fact.provenance === "calculated" || fact.provenance === "ai-inference") return "calculated";
  if (fact.provenance === "unknown") return "not-measured";
  return "observed";
}

function factScore(snapshot: CanonicalBusinessEvidenceSnapshot, field: string) {
  const fact = latestFact(snapshot, field);
  if (!fact) return null;
  const value = object(fact.value);
  if(value.score===null||value.score===undefined||value.score==='')return null;
  const score = Number(value.score);
  return Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : null;
}

function websiteHealthScore(snapshot: CanonicalBusinessEvidenceSnapshot) {
  const checks = Object.values(snapshot.resolvedFacts).filter((fact) => fact.field.startsWith("website.check."));
  const statuses = checks.map((fact) => text(object(fact.value).status).toLowerCase()).filter((status) => status === "pass" || status === "fail");
  if (!statuses.length) return null;
  return Math.round((statuses.filter((status) => status === "pass").length / statuses.length) * 100);
}

function score(
  key: DossierPresentation["scores"][number]["key"],
  label: string,
  value: number | null,
  state: EvidenceState,
): DossierPresentation["scores"][number] {
  return { key, label, value: state==='not-measured'?null:value, evidenceState: value === null ? "not-measured" : state };
}

function severityFor(priorityScore: number) {
  if (priorityScore >= 75) return "high";
  if (priorityScore >= 50) return "medium";
  return "low";
}

function priorityFor(index: number, action: ActionRow, opportunity?: OpportunityRow) {
  if (action.status === "blocked") return "BLOCKED";
  const value = Number(opportunity?.priorityScore || 0);
  if (index === 0 || value >= 75) return "P1";
  if (value >= 50) return "P2";
  return "P3";
}

function canonicalEvidenceRows(snapshot: CanonicalBusinessEvidenceSnapshot): DossierPresentation["evidence"] {
  return snapshot.selectedClaims
    .slice()
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))
    .slice(0, 40)
    .map((claim) => {
      let rendered = text(claim.valueText);
      if (!rendered) {
        try {
          const parsed = JSON.parse(claim.valueJson || "null");
          rendered = typeof parsed === "string" ? parsed : JSON.stringify(parsed);
        } catch {
          rendered = "Observed structured evidence";
        }
      }
      const resolved = latestFact(snapshot, claim.field);
      return {
        label: claim.field,
        value: rendered.slice(0, 800) || "Observed evidence",
        evidenceState: evidenceStateForFact(resolved),
        capturedAt: claim.observedAt,
      };
    });
}

function competitorRows(snapshot: CanonicalBusinessEvidenceSnapshot): DossierPresentation["competitors"] {
  const claimById = new Map(snapshot.selectedClaims.map((claim) => [claim.id, claim]));
  return factsByField(snapshot, "search.competitorCandidate")
    .slice(0, 10)
    .map((fact, index) => {
      const claim = claimById.get(fact.claimId);
      const scope = fact.scope || {};
      const bestRank = Number(scope.bestObservedRank || scope.observedRank || 0);
      const name = text(fact.value) || `Observed market candidate ${index + 1}`;
      return {
        name,
        position: bestRank > 0 ? `Observed at result ${bestRank}` : "Observed market candidate",
        url: claim?.sourceUrl || "",
        evidenceState: evidenceStateForFact(fact),
        query: Array.isArray(scope.queries) ? scope.queries.map(String).join(" · ") : text(scope.query),
        sourceUrl: claim?.sourceUrl || "",
        capturedAt: fact.observedAt,
      };
    });
}

function domainCounts(snapshot: CanonicalBusinessEvidenceSnapshot) {
  const counts = new Map<string, number>();
  for (const fact of Object.values(snapshot.resolvedFacts)) {
    const domain = fact.field.split(".")[0] || "other";
    counts.set(domain, (counts.get(domain) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));
}

export function buildCanonicalDossierProjection(
  business: Business,
  input: CanonicalDossierInput | null | undefined,
): CanonicalDossierProjection | null {
  if (!input?.snapshot || (!input.snapshot.selectedClaimCount && !input.compilerRun)) return null;
  const snapshot = input.snapshot;
  const runId = input.compilerRun?.id || "";
  const opportunities = input.opportunities
    .filter((row) => !runId || row.compilerRunId === runId)
    .slice()
    .sort((a, b) => b.priorityScore - a.priorityScore || b.opportunityScore - a.opportunityScore);
  const opportunityById = new Map(opportunities.map((row) => [row.id, row]));
  const actions = input.actions
    .filter((row) => !runId || row.compilerRunId === runId)
    .slice()
    .sort((a, b) => {
      if (a.id === input.compilerRun?.nextBestActionId) return -1;
      if (b.id === input.compilerRun?.nextBestActionId) return 1;
      const ap = opportunityById.get(a.opportunityId)?.priorityScore || 0;
      const bp = opportunityById.get(b.opportunityId)?.priorityScore || 0;
      return bp - ap;
    });

  const findings: Finding[] = opportunities.slice(0, 12).map((row) => ({
    id: row.id,
    businessId: business.id,
    scanId: row.compilerRunId,
    pillar: row.category,
    severity: severityFor(row.priorityScore),
    title: row.title,
    detail: [row.problem, row.reason].filter(Boolean).join(" ").slice(0, 2_000),
    evidenceState: "calculated",
    source: `canonical-strategy-compiler:${row.compilerRunId}`,
    createdAt: row.updatedAt,
  }));

  const commands: GrowthTask[] = actions.slice(0, 12).map((row, index) => ({
    id: row.id,
    businessId: business.id,
    title: row.objective || `${row.actionType}${row.target ? ` · ${row.target}` : ""}`,
    rationale: row.reason,
    priority: priorityFor(index, row, opportunityById.get(row.opportunityId)),
    owner: "Growth OS canonical engine",
    status: row.status,
    dueAt: "",
    createdAt: row.updatedAt,
  }));

  const visibilityFact = latestFact(snapshot, "constraint.stage.visibility");
  const visibility = factScore(snapshot, "constraint.stage.visibility");
  const website = websiteHealthScore(snapshot);
  const averageConfidence = (() => {
    const values = Object.values(snapshot.resolvedFacts).map((fact) => Number(fact.confidence)).filter(Number.isFinite);
    return values.length ? Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10 : 0;
  })();

  return {
    schemaVersion: 1,
    status: "canonical",
    evidenceHash: snapshot.evidenceHash,
    totalClaimCount: snapshot.totalClaimCount,
    selectedClaimCount: snapshot.selectedClaimCount,
    resolvedFactCount: snapshot.resolvedFactCount,
    conflictedFactCount: snapshot.conflictedFactCount,
    averageConfidence,
    compilerRunId: runId,
    nextBestOpportunityId: input.compilerRun?.nextBestOpportunityId || "",
    nextBestActionId: input.compilerRun?.nextBestActionId || "",
    identity: {
      name: factText(snapshot, "identity.name") || business.name,
      category: factText(snapshot, "identity.category") || business.category,
      website: factText(snapshot, "identity.domain") || factText(snapshot, "website.finalUrl") || business.website,
      address: factText(snapshot, "identity.address") || business.address,
      phone: factText(snapshot, "identity.phone") || business.phone,
      hours: factText(snapshot, "local.openingHours"),
      mapsUrl: factText(snapshot, "local.mapsUrl"),
      rating: (() => { const value = Number(latestFact(snapshot, "local.rating")?.value); return Number.isFinite(value) ? value : null; })(),
      reviewCount: (() => { const value = Number(latestFact(snapshot, "local.reviewCount")?.value); return Number.isFinite(value) ? value : null; })(),
    },
    scores: [
      score("visibility", "Visibility", visibility, evidenceStateForFact(visibilityFact)),
      score("website", "Website health", website, website === null ? "not-measured" : "calculated"),
      score("local", "Local", null, "not-measured"),
      score("authority", "Authority", null, "not-measured"),
    ],
    findings,
    commands,
    competitors: competitorRows(snapshot),
    evidence: canonicalEvidenceRows(snapshot),
    missingEvidence: parseStringArray(input.compilerRun?.missingEvidenceJson || "[]"),
    domainCounts: domainCounts(snapshot),
    boundary: input.compilerRun?.boundary || "Canonical Dossier is a read projection of resolved evidence plus the latest deterministic Strategy Compiler run. Legacy findings/tasks may remain stored for compatibility but are not authoritative when this projection is available.",
  };
}
