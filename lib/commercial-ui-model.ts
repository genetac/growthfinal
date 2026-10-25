export const COMMERCIAL_UI_MODEL_VERSION = "csi13-commercial-ui-model-v1" as const;

export type CommercialLeadTier = "hot" | "warm" | "watch" | "low" | "unscored";

export type CommercialLeadCard = {
  rank: number;
  businessId: string;
  name: string;
  category: string;
  market: string;
  website: string;
  priorityScore: number | null;
  tier: CommercialLeadTier;
  researchReady: boolean;
  coveragePercent: number;
  confidence: string;
  topServices: Array<{
    key: string;
    label: string;
    needScore: number | null;
    confidence: number | null;
    sellabilityScore: number | null;
    evidenceCoveragePercent: number;
    offeredService: string;
  }>;
  reasons: string[];
};

export type CommercialOpportunityRow = {
  key: string;
  label: string;
  currentStrength: number | null;
  opportunity: number | null;
  confidence: number | null;
  evidenceCoveragePercent: number;
  sellability: number | null;
};

export type CommercialWebsiteFix = {
  id: string;
  readinessItemId: string;
  label: string;
  state: "measure-first" | "ready-to-prepare" | "manual-verification" | string;
  currentState: string;
  priority: number;
  service: string;
  gap: string;
  observed: string;
  deliverable: string;
  aiMayPrepare: boolean;
  humanApprovalRequired: boolean;
};

export type CommercialDossierTool = {
  id: string;
  label: string;
  when: string;
  output: string;
  aiAllowed: boolean;
  approvalRequired: boolean;
};

export type CommercialDossierProjection = {
  business: {
    id: string;
    name: string;
    category: string;
    city: string;
    country: string;
    website: string;
  };
  lead: {
    priorityScore: number | null;
    tier: CommercialLeadTier;
    researchReady: boolean;
    knownServiceCount: number;
    reasons: string[];
  };
  research: {
    coveragePercent: number;
    confidence: string;
    revision: number;
    selectedClaims: number;
    conflicts: number;
    firstAnalysisReady: boolean;
    competitors: Array<Record<string, unknown>>;
    findings: Array<Record<string, unknown>>;
  };
  opportunityGraph: CommercialOpportunityRow[];
  websiteReadiness: {
    readinessScore: number | null;
    opportunityScore: number | null;
    evidenceCoveragePercent: number;
    counts: Record<string, number>;
    topGaps: Array<{
      id: string;
      label: string;
      state: string;
      gap: string;
      observed: string;
      nextAction: string;
    }>;
  };
  websiteFixes: CommercialWebsiteFix[];
  dossierTools: CommercialDossierTool[];
  providers: Array<{
    id: string;
    label: string;
    priority: string;
    capabilityStatus: string;
    reason: string;
  }>;
  ai: {
    connected: boolean;
    providerLabel: string | null;
    model: string | null;
    status: string;
  };
  boundary: string;
};

const record = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const rows = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
const text = (value: unknown, fallback = "") => String(value ?? fallback).trim();
const finite = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
};
const bool = (value: unknown) => value === true;

function normalizeTier(value: unknown): CommercialLeadTier {
  const tier = text(value).toLowerCase();
  return ["hot", "warm", "watch", "low", "unscored"].includes(tier) ? tier as CommercialLeadTier : "unscored";
}

function normalizeService(value: unknown) {
  const row = record(value);
  return {
    key: text(row.key),
    label: text(row.label, "Service opportunity"),
    needScore: finite(row.needScore),
    confidence: finite(row.confidence),
    sellabilityScore: finite(row.sellabilityScore),
    evidenceCoveragePercent: finite(row.evidenceCoveragePercent) ?? 0,
    offeredService: text(row.offeredService),
  };
}

export function projectCommercialLeadCards(payload: unknown): CommercialLeadCard[] {
  const root = record(payload);
  return rows(root.leads).map((value, index) => {
    const row = record(value);
    const business = record(row.business);
    const lead = record(row.lead);
    const research = record(row.research);
    return {
      rank: Number.isFinite(Number(row.rank)) ? Number(row.rank) : index + 1,
      businessId: text(business.id),
      name: text(business.name, "Unnamed business"),
      category: text(business.category, "Local business"),
      market: [text(business.city), text(business.country)].filter(Boolean).join(", "),
      website: text(business.website),
      priorityScore: finite(lead.priorityScore),
      tier: normalizeTier(lead.tier),
      researchReady: bool(lead.researchReady),
      coveragePercent: finite(research.coveragePercent) ?? 0,
      confidence: text(research.confidence, "low"),
      topServices: rows(lead.topServices).map(normalizeService).filter((item) => item.key),
      reasons: rows(lead.reasons).map((item) => text(item)).filter(Boolean),
    };
  }).filter((row) => row.businessId);
}

export function projectCommercialDossier(payload: unknown): CommercialDossierProjection {
  const root = record(payload);
  const business = record(root.business);
  const lead = record(root.lead);
  const research = record(root.research);
  const dossier = record(root.dossier);
  const readiness = record(dossier.websiteReadiness);
  const remediation = record(dossier.websiteRemediation);
  const ai = record(root.ai);

  return {
    business: {
      id: text(business.id),
      name: text(business.name, "Unnamed business"),
      category: text(business.category, "Local business"),
      city: text(business.city),
      country: text(business.country),
      website: text(business.website),
    },
    lead: {
      priorityScore: finite(lead.priorityScore),
      tier: normalizeTier(lead.tier),
      researchReady: bool(lead.researchReady),
      knownServiceCount: Number.isFinite(Number(lead.knownServiceCount)) ? Number(lead.knownServiceCount) : 0,
      reasons: rows(lead.reasons).map((item) => text(item)).filter(Boolean),
    },
    research: {
      coveragePercent: finite(research.coveragePercent) ?? 0,
      confidence: text(research.confidence, "low"),
      revision: Number.isFinite(Number(research.revision)) ? Number(research.revision) : 0,
      selectedClaims: Number.isFinite(Number(research.selectedClaims)) ? Number(research.selectedClaims) : 0,
      conflicts: Number.isFinite(Number(research.conflicts)) ? Number(research.conflicts) : 0,
      firstAnalysisReady: bool(research.firstAnalysisReady),
      competitors: rows(research.competitors).map(record),
      findings: rows(research.findings).map(record),
    },
    opportunityGraph: rows(dossier.opportunityGraph).map((value) => {
      const row = record(value);
      return {
        key: text(row.key),
        label: text(row.label, "Opportunity"),
        currentStrength: finite(row.currentStrength),
        opportunity: finite(row.opportunity),
        confidence: finite(row.confidence),
        evidenceCoveragePercent: finite(row.evidenceCoveragePercent) ?? 0,
        sellability: finite(row.sellability),
      };
    }).filter((row) => row.key),
    websiteReadiness: {
      readinessScore: finite(readiness.readinessScore),
      opportunityScore: finite(readiness.opportunityScore),
      evidenceCoveragePercent: finite(readiness.evidenceCoveragePercent) ?? 0,
      counts: record(readiness.counts) as Record<string, number>,
      topGaps: rows(readiness.topGaps).map((value) => {
        const row = record(value);
        return {
          id: text(row.id),
          label: text(row.label, "Website item"),
          state: text(row.state, "not-measured"),
          gap: text(row.gap),
          observed: text(row.observed),
          nextAction: text(row.nextAction),
        };
      }).filter((row) => row.id),
    },
    websiteFixes: rows(remediation.tasks).map((value) => {
      const row = record(value);
      return {
        id: text(row.id),
        readinessItemId: text(row.readinessItemId),
        label: text(row.label, "Website fix"),
        state: text(row.state),
        currentState: text(row.currentState),
        priority: finite(row.priority) ?? 0,
        service: text(row.service),
        gap: text(row.gap),
        observed: text(row.observed),
        deliverable: text(row.deliverable),
        aiMayPrepare: bool(row.aiMayPrepare),
        humanApprovalRequired: bool(row.humanApprovalRequired),
      };
    }).filter((row) => row.id),
    dossierTools: rows(dossier.dossierTools).map((value) => {
      const row = record(value);
      return {
        id: text(row.id),
        label: text(row.label),
        when: text(row.when),
        output: text(row.output),
        aiAllowed: bool(row.aiAllowed),
        approvalRequired: bool(row.approvalRequired),
      };
    }).filter((row) => row.id),
    providers: rows(dossier.providerRecommendations).map((value) => {
      const row = record(value);
      return {
        id: text(row.id),
        label: text(row.label),
        priority: text(row.priority),
        capabilityStatus: text(row.capabilityStatus),
        reason: text(row.reason),
      };
    }).filter((row) => row.id),
    ai: {
      connected: bool(ai.connected),
      providerLabel: text(ai.providerLabel) || null,
      model: text(ai.model) || null,
      status: text(ai.status, "disconnected"),
    },
    boundary: text(dossier.boundary || root.boundary),
  };
}

export function commercialLeadSummary(leads: CommercialLeadCard[]) {
  return {
    total: leads.length,
    researchReady: leads.filter((row) => row.researchReady).length,
    hot: leads.filter((row) => row.tier === "hot").length,
    warm: leads.filter((row) => row.tier === "warm").length,
    incomplete: leads.filter((row) => !row.researchReady).length,
  };
}
