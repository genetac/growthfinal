import type { CanonicalEvidenceInput } from "./canonical-evidence";

export const BUSINESS_OUTCOME_ENGINE_VERSION = "9.54" as const;
export const BUSINESS_OUTCOME_BOUNDARY =
  "Business outcome receipts record first-party or owner-reported operational events such as leads, bookings and sales. They prove that an outcome was recorded by the named source; they do not prove that a Growth Action caused it. Raw customer names, emails, phone numbers and addresses are outside this canonical receipt layer.";

export const BUSINESS_OUTCOME_EVENT_TYPES = [
  "lead.received",
  "lead.qualified",
  "call.received",
  "form.submitted",
  "booking.created",
  "booking.completed",
  "sale.recorded",
  "revenue.recorded",
  "gross_profit.recorded",
] as const;

export type BusinessOutcomeEventType = (typeof BUSINESS_OUTCOME_EVENT_TYPES)[number];
export type BusinessOutcomeSourceType =
  | "manual"
  | "website"
  | "crm"
  | "booking"
  | "pos"
  | "public-api"
  | "webhook"
  | "provider";
export type BusinessOutcomeProvenance = "owner-reported" | "first-party-measured";
export type BusinessOutcomeAssociation = "unattributed" | "observed-after" | "experiment-window";

export type BusinessOutcomeReceiptInput = {
  eventType: BusinessOutcomeEventType;
  occurredAt?: string;
  quantity?: number;
  amount?: number | null;
  currency?: string;
  sourceType?: BusinessOutcomeSourceType;
  sourceSystem?: string;
  sourceEventId?: string;
  idempotencyKey?: string;
  journeyReference?: string;
  subjectReference?: string;
  service?: string;
  channel?: string;
  relatedActionId?: string;
  relatedExperimentId?: string;
  association?: BusinessOutcomeAssociation;
  note?: string;
  metadata?: Record<string, unknown>;
};

export type NormalizedBusinessOutcomeReceipt = {
  schemaVersion: 1;
  engineVersion: typeof BUSINESS_OUTCOME_ENGINE_VERSION;
  eventType: BusinessOutcomeEventType;
  occurredAt: string;
  quantity: number;
  amount: number | null;
  currency: string;
  sourceType: BusinessOutcomeSourceType;
  sourceSystem: string;
  sourceEventIdHash: string;
  idempotencyHash: string;
  journeyHash: string;
  subjectHash: string;
  service: string;
  channel: string;
  relatedActionId: string;
  relatedExperimentId: string;
  association: BusinessOutcomeAssociation;
  note: string;
  metadata: Record<string, unknown>;
  provenance: BusinessOutcomeProvenance;
  boundary: string;
};

export type BusinessOutcomeReceiptView = NormalizedBusinessOutcomeReceipt & {
  id: string;
  workspaceId: string;
  businessId: string;
  status: "active" | "voided";
  receiptHash: string;
  recordedBy: string;
  recordedAt: string;
  voidedAt: string;
  voidedBy: string;
  voidReason: string;
};

export type BusinessOutcomeSummary = {
  schemaVersion: 1;
  engineVersion: typeof BUSINESS_OUTCOME_ENGINE_VERSION;
  businessId: string;
  window: "30d" | "lifetime";
  periodStart: string;
  periodEnd: string;
  receiptCount: number;
  measuredReceiptCount: number;
  ownerReportedReceiptCount: number;
  counts: Record<BusinessOutcomeEventType, number>;
  revenue: number | null;
  grossProfit: number | null;
  currency: string;
  rates: {
    leadQualification: number | null;
    leadToBooking: number | null;
    leadToSale: number | null;
    bookingCompletion: number | null;
  };
  boundary: string;
};

const allowedTypes = new Set<string>(BUSINESS_OUTCOME_EVENT_TYPES);
const allowedSources = new Set<BusinessOutcomeSourceType>([
  "manual", "website", "crm", "booking", "pos", "public-api", "webhook", "provider",
]);
const blockedMetadataKey = /(email|phone|telephone|name|address|customer|contact|message|full.?name|first.?name|last.?name)/i;

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object).sort().filter((key) => object[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stableJson(object[key])}`).join(",")}}`;
}

export async function businessOutcomeSha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function cleanText(value: unknown, maximum = 500) {
  return String(value ?? "").trim().slice(0, maximum);
}

function iso(value: unknown, fallback: string) {
  const raw = cleanText(value, 100) || fallback;
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) throw new Error("Outcome occurrence time must be a valid ISO timestamp.");
  return new Date(parsed).toISOString();
}

function positiveInteger(value: unknown, fallback = 1) {
  const number = Number(value ?? fallback);
  if (!Number.isFinite(number) || number <= 0 || number > 1_000_000) {
    throw new Error("Outcome quantity must be a positive number no greater than 1,000,000.");
  }
  return Math.round(number);
}

function optionalAmount(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 1_000_000_000) {
    throw new Error("Outcome amount must be a non-negative finite number.");
  }
  return Math.round(number * 100) / 100;
}

function sanitizeMetadata(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, 25)) {
    if (blockedMetadataKey.test(key)) {
      throw new Error(`Outcome metadata key '${key}' is not allowed because raw customer/contact PII is outside this receipt layer.`);
    }
    if (item === null || typeof item === "boolean" || typeof item === "number") result[key.slice(0, 80)] = item;
    else if (typeof item === "string") result[key.slice(0, 80)] = item.slice(0, 500);
  }
  return result;
}

export async function normalizeBusinessOutcomeReceipt(input: {
  businessId: string;
  receipt: BusinessOutcomeReceiptInput;
  defaultSourceType?: BusinessOutcomeSourceType;
  defaultSourceSystem?: string;
  defaultProvenance?: BusinessOutcomeProvenance;
  now?: string;
}): Promise<NormalizedBusinessOutcomeReceipt> {
  const businessId = cleanText(input.businessId, 200);
  if (!businessId) throw new Error("Business outcome receipt requires a business ID.");
  const eventType = cleanText(input.receipt.eventType, 80) as BusinessOutcomeEventType;
  if (!allowedTypes.has(eventType)) throw new Error("Unsupported business outcome event type.");
  const now = iso(input.now || new Date().toISOString(), new Date().toISOString());
  const occurredAt = iso(input.receipt.occurredAt, now);
  if (Date.parse(occurredAt) > Date.parse(now) + 5 * 60 * 1000) {
    throw new Error("Business outcome receipts cannot be recorded materially in the future.");
  }
  const quantity = positiveInteger(input.receipt.quantity, 1);
  const amount = optionalAmount(input.receipt.amount);
  if ((eventType === "revenue.recorded" || eventType === "gross_profit.recorded") && amount === null) {
    throw new Error(`${eventType} requires a monetary amount.`);
  }
  const currency = cleanText(input.receipt.currency || "EUR", 8).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error("Outcome currency must be a three-letter ISO-style code such as EUR.");
  const sourceType = (cleanText(input.receipt.sourceType || input.defaultSourceType || "manual", 40) || "manual") as BusinessOutcomeSourceType;
  if (!allowedSources.has(sourceType)) throw new Error("Unsupported business outcome source type.");
  const sourceSystem = cleanText(input.receipt.sourceSystem || input.defaultSourceSystem || sourceType, 160) || sourceType;
  const provenance: BusinessOutcomeProvenance = input.defaultProvenance || (sourceType === "manual" ? "owner-reported" : "first-party-measured");
  const sourceEventRaw = cleanText(input.receipt.sourceEventId, 1_000);
  const idempotencyRaw = cleanText(input.receipt.idempotencyKey || sourceEventRaw, 1_000);
  const journeyRaw = cleanText(input.receipt.journeyReference, 1_000);
  const subjectRaw = cleanText(input.receipt.subjectReference, 1_000);
  const association = (cleanText(input.receipt.association || "unattributed", 40) || "unattributed") as BusinessOutcomeAssociation;
  if (!new Set(["unattributed", "observed-after", "experiment-window"]).has(association)) {
    throw new Error("Outcome association must be unattributed, observed-after or experiment-window.");
  }
  const relatedActionId = cleanText(input.receipt.relatedActionId, 300);
  const relatedExperimentId = cleanText(input.receipt.relatedExperimentId, 300);
  if (association === "experiment-window" && !relatedExperimentId) {
    throw new Error("Experiment-window association requires a related experiment ID.");
  }
  if (association === "observed-after" && !relatedActionId) {
    throw new Error("Observed-after association requires a related Growth Action ID.");
  }
  const referenceSalt = `growth-os-business-outcome:${businessId}:`;
  return {
    schemaVersion: 1,
    engineVersion: BUSINESS_OUTCOME_ENGINE_VERSION,
    eventType,
    occurredAt,
    quantity,
    amount,
    currency,
    sourceType,
    sourceSystem,
    sourceEventIdHash: sourceEventRaw ? await businessOutcomeSha256(referenceSalt + sourceEventRaw) : "",
    idempotencyHash: idempotencyRaw ? await businessOutcomeSha256(referenceSalt + idempotencyRaw) : "",
    journeyHash: journeyRaw ? await businessOutcomeSha256(referenceSalt + journeyRaw) : "",
    subjectHash: subjectRaw ? await businessOutcomeSha256(referenceSalt + subjectRaw) : "",
    service: cleanText(input.receipt.service, 240),
    channel: cleanText(input.receipt.channel, 120),
    relatedActionId,
    relatedExperimentId,
    association,
    note: cleanText(input.receipt.note, 1_000),
    metadata: sanitizeMetadata(input.receipt.metadata),
    provenance,
    boundary: BUSINESS_OUTCOME_BOUNDARY,
  };
}

export async function businessOutcomeReceiptHash(receipt: NormalizedBusinessOutcomeReceipt) {
  return businessOutcomeSha256(stableJson(receipt));
}

function zeroCounts(): Record<BusinessOutcomeEventType, number> {
  return Object.fromEntries(BUSINESS_OUTCOME_EVENT_TYPES.map((type) => [type, 0])) as Record<BusinessOutcomeEventType, number>;
}

function ratio(numerator: number, denominator: number) {
  return denominator > 0 ? Math.round((numerator / denominator) * 10_000) / 10_000 : null;
}

export function summarizeBusinessOutcomeReceipts(input: {
  businessId: string;
  window: "30d" | "lifetime";
  periodStart: string;
  periodEnd: string;
  receipts: BusinessOutcomeReceiptView[];
}): BusinessOutcomeSummary {
  const active = input.receipts.filter((receipt) => receipt.status === "active");
  const counts = zeroCounts();
  const currencies = new Set<string>();
  let revenue = 0;
  let revenueObserved = false;
  let grossProfit = 0;
  let grossProfitObserved = false;
  let measuredReceiptCount = 0;
  let ownerReportedReceiptCount = 0;
  for (const receipt of active) {
    counts[receipt.eventType] += receipt.quantity;
    if (receipt.provenance === "first-party-measured") measuredReceiptCount += 1;
    else ownerReportedReceiptCount += 1;
    if (receipt.amount !== null) currencies.add(receipt.currency);
    if (receipt.eventType === "revenue.recorded" && receipt.amount !== null) {
      revenue += receipt.amount;
      revenueObserved = true;
    }
    if (receipt.eventType === "gross_profit.recorded" && receipt.amount !== null) {
      grossProfit += receipt.amount;
      grossProfitObserved = true;
    }
  }
  const leadBase = counts["lead.received"];
  const bookingBase = counts["booking.created"];
  return {
    schemaVersion: 1,
    engineVersion: BUSINESS_OUTCOME_ENGINE_VERSION,
    businessId: input.businessId,
    window: input.window,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    receiptCount: active.length,
    measuredReceiptCount,
    ownerReportedReceiptCount,
    counts,
    revenue: revenueObserved ? Math.round(revenue * 100) / 100 : null,
    grossProfit: grossProfitObserved ? Math.round(grossProfit * 100) / 100 : null,
    currency: currencies.size === 0 ? "" : currencies.size === 1 ? [...currencies][0] : "mixed",
    rates: {
      leadQualification: ratio(counts["lead.qualified"], leadBase),
      leadToBooking: ratio(counts["booking.created"], leadBase),
      leadToSale: ratio(counts["sale.recorded"], leadBase),
      bookingCompletion: ratio(counts["booking.completed"], bookingBase),
    },
    boundary: BUSINESS_OUTCOME_BOUNDARY,
  };
}

export function businessOutcomeReceiptEvidenceClaims(receipt: BusinessOutcomeReceiptView): CanonicalEvidenceInput[] {
  const base: CanonicalEvidenceInput = {
    field: `business.outcome.${receipt.eventType}`,
    value: {
      receiptId: receipt.id,
      eventType: receipt.eventType,
      quantity: receipt.quantity,
      amount: receipt.amount,
      currency: receipt.amount === null ? "" : receipt.currency,
      service: receipt.service,
      channel: receipt.channel,
      sourceSystem: receipt.sourceSystem,
      status: receipt.status,
      association: receipt.association,
      relatedActionId: receipt.relatedActionId,
      relatedExperimentId: receipt.relatedExperimentId,
      boundary: BUSINESS_OUTCOME_BOUNDARY,
    },
    provenance: receipt.provenance,
    qualityState: receipt.provenance === "first-party-measured" ? "verified" : "supported",
    provider: `business-outcome:${receipt.sourceSystem}`,
    observedAt: receipt.occurredAt,
    scope: { receiptId: receipt.id, eventType: receipt.eventType },
    note: receipt.note,
  };
  const claims = [base];
  if (receipt.relatedExperimentId && receipt.association === "experiment-window") {
    claims.push({
      ...base,
      field: "experiment.businessOutcomeReceipt",
      value: {
        receiptId: receipt.id,
        eventType: receipt.eventType,
        quantity: receipt.quantity,
        amount: receipt.amount,
        currency: receipt.amount === null ? "" : receipt.currency,
        experimentId: receipt.relatedExperimentId,
        phase: String(receipt.metadata.experimentPhase || ""),
        boundary: BUSINESS_OUTCOME_BOUNDARY,
      },
      scope: { experimentId: receipt.relatedExperimentId, phase: String(receipt.metadata.experimentPhase || ""), receiptId: receipt.id },
      note: "This receipt occurred inside a locked experiment window. It is an observational business outcome and is not a causal attribution result.",
    });
  }
  if (receipt.relatedActionId && receipt.association === "observed-after") {
    claims.push({
      ...base,
      field: "action.businessOutcomeObservedAfter",
      value: { receiptId: receipt.id, eventType: receipt.eventType, actionId: receipt.relatedActionId, boundary: BUSINESS_OUTCOME_BOUNDARY },
      scope: { actionId: receipt.relatedActionId, receiptId: receipt.id },
      note: "The operator/source associated this outcome as observed after the action. This relationship is temporal/observational, not causal.",
    });
  }
  return claims;
}

export function businessOutcomeSummaryEvidenceClaims(summary: BusinessOutcomeSummary): CanonicalEvidenceInput[] {
  return [{
    field: "business.outcome.summary",
    value: summary,
    provenance: "calculated",
    qualityState: "supported",
    provider: "growth-os-business-outcome-engine",
    observedAt: summary.periodEnd,
    scope: { window: summary.window, periodStart: summary.periodStart, periodEnd: summary.periodEnd },
    note: "Calculated from active business outcome receipts. The summary is observational and does not attribute causality to any Growth Action.",
  }];
}
