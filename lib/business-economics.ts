import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { businessEconomicsProfiles } from "@/db/schema";
import type { CanonicalEvidenceInput } from "./canonical-evidence";

export type OwnerEconomicsProfile = {
  schemaVersion: "1.0";
  businessId: string;
  currency: string;
  averageTransactionValue: number | null;
  grossProfitPerSale: number | null;
  leadToSaleRate: number | null;
  visitorToLeadRate: number | null;
  phoneCallCloseRate: number | null;
  bookingCloseRate: number | null;
  repeatPurchaseRate: number | null;
  repeatPurchaseValue: number | null;
  customerLifetimeValue: number | null;
  currentWeeklyLeads: number | null;
  weeklyLeadCapacity: number | null;
  monthlyMarketingBudget: number | null;
  geographicRadiusKm: number | null;
  highestMarginServices: string[];
  priorityServices: string[];
  undesirableServices: string[];
  seasonality: string;
  growthObjective: string;
  targets: {
    organicAveragePosition: number | null;
    organicCtr: number | null;
    visitorToLeadRate: number | null;
    phoneCallCloseRate: number | null;
    bookingCloseRate: number | null;
    leadToSaleRate: number | null;
    repeatPurchaseRate: number | null;
  };
  provenance: "owner-reported";
  updatedAt: string;
};

export type OwnerEconomicsInput = Omit<
  OwnerEconomicsProfile,
  "schemaVersion" | "businessId" | "provenance" | "updatedAt"
>;

function nullableNonNegative(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  return number;
}

function nullablePositive(value: unknown): number | null {
  const number = nullableNonNegative(value);
  return number !== null && number > 0 ? number : null;
}

function nullableRate(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  let number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  // API accepts either decimal rates (0.08) or explicit percentage-style values (8).
  if (number > 1 && number <= 100) number /= 100;
  if (number > 1) return null;
  return Math.round(number * 1_000_000) / 1_000_000;
}

function nullableTargetRate(value: unknown): number | null {
  const rate = nullableRate(value);
  return rate !== null && rate > 0 ? rate : null;
}

function nullablePosition(value: unknown): number | null {
  const number = nullablePositive(value);
  return number === null ? null : Math.round(number * 10) / 10;
}

function strings(value: unknown): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[,\n]/)
      : [];
  return [...new Set(raw.map((item) => String(item || "").trim()).filter(Boolean))].slice(0, 50);
}

function text(value: unknown, max = 2_000) {
  return String(value || "").trim().slice(0, max);
}

export function normalizeOwnerEconomicsInput(
  businessId: string,
  input: Partial<OwnerEconomicsInput> = {},
  now = new Date().toISOString(),
): OwnerEconomicsProfile {
  return {
    schemaVersion: "1.0",
    businessId,
    currency: text(input.currency || "EUR", 8).toUpperCase() || "EUR",
    averageTransactionValue: nullableNonNegative(input.averageTransactionValue),
    grossProfitPerSale: nullableNonNegative(input.grossProfitPerSale),
    leadToSaleRate: nullableRate(input.leadToSaleRate),
    visitorToLeadRate: nullableRate(input.visitorToLeadRate),
    phoneCallCloseRate: nullableRate(input.phoneCallCloseRate),
    bookingCloseRate: nullableRate(input.bookingCloseRate),
    repeatPurchaseRate: nullableRate(input.repeatPurchaseRate),
    repeatPurchaseValue: nullableNonNegative(input.repeatPurchaseValue),
    customerLifetimeValue: nullableNonNegative(input.customerLifetimeValue),
    currentWeeklyLeads: nullableNonNegative(input.currentWeeklyLeads),
    weeklyLeadCapacity: nullablePositive(input.weeklyLeadCapacity),
    monthlyMarketingBudget: nullableNonNegative(input.monthlyMarketingBudget),
    geographicRadiusKm: nullableNonNegative(input.geographicRadiusKm),
    highestMarginServices: strings(input.highestMarginServices),
    priorityServices: strings(input.priorityServices),
    undesirableServices: strings(input.undesirableServices),
    seasonality: text(input.seasonality),
    growthObjective: text(input.growthObjective),
    targets: {
      organicAveragePosition: nullablePosition(input.targets?.organicAveragePosition),
      organicCtr: nullableTargetRate(input.targets?.organicCtr),
      visitorToLeadRate: nullableTargetRate(input.targets?.visitorToLeadRate),
      phoneCallCloseRate: nullableTargetRate(input.targets?.phoneCallCloseRate),
      bookingCloseRate: nullableTargetRate(input.targets?.bookingCloseRate),
      leadToSaleRate: nullableTargetRate(input.targets?.leadToSaleRate),
      repeatPurchaseRate: nullableTargetRate(input.targets?.repeatPurchaseRate),
    },
    provenance: "owner-reported",
    updatedAt: now,
  };
}

export async function saveOwnerEconomicsProfile(input: {
  workspaceId: string;
  businessId: string;
  actor: string;
  profile: Partial<OwnerEconomicsInput>;
}) {
  const now = new Date().toISOString();
  const profile = normalizeOwnerEconomicsInput(input.businessId, input.profile, now);
  const row = {
    id: `economics:${input.businessId}`,
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    schemaVersion: 1,
    currency: profile.currency,
    profileJson: JSON.stringify(profile),
    provenance: "owner-reported",
    source: "business-owner-input",
    updatedBy: input.actor,
    createdAt: now,
    updatedAt: now,
  };
  await getDb()
    .insert(businessEconomicsProfiles)
    .values(row)
    .onConflictDoUpdate({
      target: businessEconomicsProfiles.businessId,
      set: {
        schemaVersion: row.schemaVersion,
        currency: row.currency,
        profileJson: row.profileJson,
        provenance: row.provenance,
        source: row.source,
        updatedBy: row.updatedBy,
        updatedAt: row.updatedAt,
      },
    });
  return profile;
}

export async function ownerEconomicsProfileForBusiness(businessId: string) {
  const row = await getDb().query.businessEconomicsProfiles.findFirst({
    where: eq(businessEconomicsProfiles.businessId, businessId),
  });
  if (!row) return null;
  try {
    return JSON.parse(row.profileJson) as OwnerEconomicsProfile;
  } catch {
    return null;
  }
}

const ECONOMICS_FIELDS: Array<[string, (profile: OwnerEconomicsProfile) => unknown, string]> = [
  ["economics.currency", (p) => p.currency, "Owner-selected currency for commercial scenarios."],
  ["economics.averageTransactionValue", (p) => p.averageTransactionValue, "Average transaction value reported by the business owner/operator."],
  ["economics.grossProfitPerSale", (p) => p.grossProfitPerSale, "Gross profit per completed sale reported by the business owner/operator."],
  ["economics.leadToSaleRate", (p) => p.leadToSaleRate, "Lead-to-sale rate reported by the business owner/operator."],
  ["economics.visitorToLeadRate", (p) => p.visitorToLeadRate, "Website visitor-to-lead rate reported by the business owner/operator."],
  ["economics.phoneCallCloseRate", (p) => p.phoneCallCloseRate, "Phone-call close rate reported by the business owner/operator."],
  ["economics.bookingCloseRate", (p) => p.bookingCloseRate, "Booking/enquiry close rate reported by the business owner/operator."],
  ["economics.repeatPurchaseRate", (p) => p.repeatPurchaseRate, "Repeat-purchase rate reported by the business owner/operator."],
  ["economics.repeatPurchaseValue", (p) => p.repeatPurchaseValue, "Repeat-purchase value reported by the business owner/operator."],
  ["economics.customerLifetimeValue", (p) => p.customerLifetimeValue, "Customer lifetime value reported by the business owner/operator."],
  ["economics.currentWeeklyLeads", (p) => p.currentWeeklyLeads, "Current weekly qualified lead/enquiry flow reported by the business owner/operator."],
  ["economics.weeklyLeadCapacity", (p) => p.weeklyLeadCapacity, "Maximum weekly qualified lead/enquiry capacity reported by the business owner/operator."],
  ["economics.monthlyMarketingBudget", (p) => p.monthlyMarketingBudget, "Monthly marketing budget reported by the business owner/operator."],
  ["economics.geographicRadiusKm", (p) => p.geographicRadiusKm, "Service/geographic radius reported by the business owner/operator."],
  ["economics.highestMarginServices", (p) => p.highestMarginServices, "Highest-margin services identified by the business owner/operator."],
  ["economics.priorityServices", (p) => p.priorityServices, "Priority services identified by the business owner/operator."],
  ["economics.undesirableServices", (p) => p.undesirableServices, "Services the business does not want Growth OS to prioritize."],
  ["economics.seasonality", (p) => p.seasonality, "Seasonality note reported by the business owner/operator."],
  ["economics.growthObjective", (p) => p.growthObjective, "Growth objective reported by the business owner/operator."],
  ["economics.target.organicAveragePosition", (p) => p.targets.organicAveragePosition, "Owner-defined organic average-position target used only for deterministic constraint normalization."],
  ["economics.target.organicCtr", (p) => p.targets.organicCtr, "Owner-defined organic CTR target used only for deterministic constraint normalization."],
  ["economics.target.visitorToLeadRate", (p) => p.targets.visitorToLeadRate, "Owner-defined visitor-to-lead target."],
  ["economics.target.phoneCallCloseRate", (p) => p.targets.phoneCallCloseRate, "Owner-defined phone close-rate target."],
  ["economics.target.bookingCloseRate", (p) => p.targets.bookingCloseRate, "Owner-defined booking close-rate target."],
  ["economics.target.leadToSaleRate", (p) => p.targets.leadToSaleRate, "Owner-defined lead-to-sale target."],
  ["economics.target.repeatPurchaseRate", (p) => p.targets.repeatPurchaseRate, "Owner-defined repeat-purchase target."],
];

export function ownerEconomicsClaims(profile: OwnerEconomicsProfile): CanonicalEvidenceInput[] {
  const common = {
    provenance: "owner-reported" as const,
    qualityState: "supported" as const,
    provider: "business-owner-input",
    sourceUrl: "",
    observedAt: profile.updatedAt,
    confidenceComponents: {
      sourceTrust: 0.82,
      recency: 1,
      entityMatch: 1,
      agreement: 1,
      coverage: 1,
    },
  };
  return [
    ...ECONOMICS_FIELDS.map(([field, getter, note]) => ({
      field,
      value: getter(profile),
      ...common,
      note: `${note} Null means the owner explicitly left this input unknown; Growth OS must not substitute an industry estimate.`,
    })),
    {
      field: "economics.profile",
      value: profile,
      ...common,
      note: "Owner-reported Business Economics profile. Values are inputs, not externally measured business performance.",
    },
  ];
}
