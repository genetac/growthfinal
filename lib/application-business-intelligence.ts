import type { Business, WorkspaceSnapshot } from "./types";
import type { WebsiteCanonicalSnapshot } from "./website-readiness-framework.ts";
import { compileDossierMvpIntelligence } from "./dossier-mvp-intelligence.ts";
import { deriveLeadSignalsFromWorkspace } from "./lead-intelligence-extraction.ts";

export const APPLICATION_BUSINESS_INTELLIGENCE_VERSION = "csi11-application-intelligence-v1" as const;

function safeArrayJson(value: string): unknown[] {
  try { const parsed = JSON.parse(value || "[]"); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}

export function compileApplicationBusinessIntelligence(input: {
  workspace: WorkspaceSnapshot;
  business: Business;
  canonical: WebsiteCanonicalSnapshot;
}) {
  if (input.business.workspaceId !== input.workspace.workspace.id) throw new Error("Business belongs to another workspace.");
  if (input.canonical.businessId !== input.business.id) throw new Error("Canonical evidence belongs to another business.");
  const signals = deriveLeadSignalsFromWorkspace(input);
  const dossier = compileDossierMvpIntelligence({ business: input.business, snapshot: input.canonical, leadSignals: signals });
  const scans = input.workspace.scans.filter((row) => row.businessId === input.business.id).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const latestScan = scans[0] || null;
  const findings = input.workspace.findings.filter((row) => row.businessId === input.business.id).slice(0, 30);
  const competitors = latestScan ? safeArrayJson(latestScan.competitorsJson) : [];
  const aiConnection = input.workspace.aiProviderConnection;
  const connectedAI = Boolean(aiConnection && aiConnection.status === "connected" && aiConnection.hasCredential);
  return {
    schemaVersion: 1 as const,
    version: APPLICATION_BUSINESS_INTELLIGENCE_VERSION,
    business: dossier.business,
    lead: {
      priorityScore: dossier.serviceDemand.leadPriorityScore,
      tier: dossier.serviceDemand.tier,
      researchReady: dossier.serviceDemand.researchReady,
      knownServiceCount: dossier.serviceDemand.knownServiceCount,
      topServices: dossier.serviceDemand.topServices,
      reasons: dossier.serviceDemand.reasons,
    },
    research: {
      scanId: latestScan?.id || null,
      coveragePercent: latestScan?.coveragePercent ?? 0,
      confidence: latestScan?.confidence || "low",
      revision: latestScan?.revision ?? 0,
      canonicalEvidenceHash: input.canonical.evidenceHash,
      selectedClaims: input.canonical.selectedClaimCount,
      conflicts: input.canonical.conflictedFactCount,
      findings,
      competitors,
      firstAnalysisReady: dossier.serviceDemand.researchReady && Boolean(latestScan),
    },
    dossier,
    ai: {
      connected: connectedAI,
      providerId: aiConnection?.providerId || null,
      providerLabel: aiConnection?.providerLabel || null,
      model: aiConnection?.model || null,
      status: aiConnection?.status || "disconnected",
      routes: input.workspace.aiRouter.routes,
      useBoundary: "AI may explain, draft and revise only from server-resolved canonical evidence. It cannot manufacture measurements, legal facts, rankings, reviews, backlinks, traffic or promised outcomes.",
    },
  };
}

export function rankApplicationLeads(rows: ReturnType<typeof compileApplicationBusinessIntelligence>[]) {
  return [...rows]
    .sort((a, b) => {
      const ar = a.lead.researchReady ? 1 : 0;
      const br = b.lead.researchReady ? 1 : 0;
      if (ar !== br) return br - ar;
      const ap = a.lead.priorityScore;
      const bp = b.lead.priorityScore;
      if (ap === null && bp !== null) return 1;
      if (bp === null && ap !== null) return -1;
      if (ap !== null && bp !== null && ap !== bp) return bp - ap;
      return b.research.coveragePercent - a.research.coveragePercent || a.business.name.localeCompare(b.business.name);
    })
    .map((row, index) => ({ rank: index + 1, ...row }));
}
