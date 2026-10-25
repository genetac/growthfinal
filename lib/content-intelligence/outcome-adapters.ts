import type { ContentArtifact, ContentOutcomeSourceKind } from "./types.ts";

export const CONTENT_OUTCOME_ADAPTER_VERSION = "csi14-outcome-adapters-v1" as const;

export type TrustedOutcomeInput = {
  outcomeType: string;
  measured: boolean;
  valueNumeric?: number | null;
  valueText?: string | null;
  evidenceIds: string[];
  sourceKind: ContentOutcomeSourceKind;
  sourceRef: string;
  unit?: string | null;
  windowStart?: string | null;
  windowEnd?: string | null;
  experimentId?: string | null;
  verificationReceiptId?: string | null;
  verified: true;
  observedAt: string;
};

function required(value: unknown, label: string, limit = 500) {
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "";
  if (!text) throw new Error(`${label} is required for a trusted outcome adapter.`);
  return text;
}

function evidence(values: unknown) {
  if (!Array.isArray(values)) throw new Error("Trusted outcome adapter requires evidence ids.");
  const rows = [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))];
  if (!rows.length) throw new Error("Trusted outcome adapter requires evidence ids.");
  return rows;
}

export function outreachOutcome(input: {
  artifact: ContentArtifact;
  outcomeType: "delivered" | "opened" | "reply" | "positive-reply" | "meeting-booked" | "bounce";
  messageId: string;
  evidenceIds: string[];
  observedAt: string;
  valueText?: string;
}): TrustedOutcomeInput {
  if (!["sales-pitch", "cold-email", "follow-up-email", "backlink-outreach"].includes(input.artifact.type)) {
    throw new Error("Outreach outcome adapter requires an outreach-capable artifact type.");
  }
  return {
    outcomeType: input.outcomeType,
    measured: true,
    valueNumeric: null,
    valueText: input.valueText || null,
    evidenceIds: evidence(input.evidenceIds),
    sourceKind: "outreach",
    sourceRef: `message:${required(input.messageId, "messageId", 200)}`,
    verified: true,
    observedAt: required(input.observedAt, "observedAt", 80),
  };
}

export function proposalOutcome(input: {
  artifact: ContentArtifact;
  outcomeType: "proposal-viewed" | "proposal-accepted" | "proposal-rejected" | "contract-won" | "contract-lost" | "contract-value" | "time-to-response";
  proposalRef: string;
  evidenceIds: string[];
  observedAt: string;
  valueNumeric?: number | null;
  valueText?: string | null;
  unit?: string | null;
}): TrustedOutcomeInput {
  if (input.artifact.type !== "proposal") throw new Error("Proposal outcome adapter requires a proposal artifact.");
  return {
    outcomeType: input.outcomeType,
    measured: true,
    valueNumeric: typeof input.valueNumeric === "number" && Number.isFinite(input.valueNumeric) ? input.valueNumeric : null,
    valueText: input.valueText || null,
    evidenceIds: evidence(input.evidenceIds),
    sourceKind: "proposal",
    sourceRef: `proposal:${required(input.proposalRef, "proposalRef", 200)}`,
    unit: input.unit || null,
    verified: true,
    observedAt: required(input.observedAt, "observedAt", 80),
  };
}

export function searchPerformanceOutcome(input: {
  artifact: ContentArtifact;
  outcomeType: "indexed" | "impressions" | "clicks" | "position" | "conversion" | "conversion-rate";
  sourceKind: "analytics" | "search-console";
  sourceRef: string;
  evidenceIds: string[];
  observedAt: string;
  valueNumeric?: number | null;
  valueText?: string | null;
  unit?: string | null;
  windowStart?: string | null;
  windowEnd?: string | null;
}): TrustedOutcomeInput {
  if (!["seo-plan", "keyword-plan", "landing-page", "article-draft", "gbp-post", "local-page"].includes(input.artifact.type)) {
    throw new Error("Search/analytics outcome adapter requires an SEO/content artifact.");
  }
  return {
    outcomeType: input.outcomeType,
    measured: true,
    valueNumeric: typeof input.valueNumeric === "number" && Number.isFinite(input.valueNumeric) ? input.valueNumeric : null,
    valueText: input.valueText || null,
    evidenceIds: evidence(input.evidenceIds),
    sourceKind: input.sourceKind,
    sourceRef: required(input.sourceRef, "sourceRef", 400),
    unit: input.unit || null,
    windowStart: input.windowStart || null,
    windowEnd: input.windowEnd || null,
    verified: true,
    observedAt: required(input.observedAt, "observedAt", 80),
  };
}

export function authorityOutcome(input: {
  artifact: ContentArtifact;
  outcomeType: "verified-backlink" | "citation" | "mention" | "lost-placement";
  placementRef: string;
  evidenceIds: string[];
  observedAt: string;
}): TrustedOutcomeInput {
  if (!["backlink-plan", "backlink-outreach"].includes(input.artifact.type)) throw new Error("Authority outcome adapter requires a backlink artifact.");
  return {
    outcomeType: input.outcomeType,
    measured: true,
    valueNumeric: null,
    valueText: null,
    evidenceIds: evidence(input.evidenceIds),
    sourceKind: "authority-verification",
    sourceRef: `placement:${required(input.placementRef, "placementRef", 300)}`,
    verified: true,
    observedAt: required(input.observedAt, "observedAt", 80),
  };
}
