import { runtimeValue } from "./runtime";
import type { EntitlementSummary, UsageMeter } from "./types";

export type CommercialPlan = EntitlementSummary["plan"];
export type MeteredLimit = keyof EntitlementSummary["limits"];

type PlanDefinition = {
  label: string;
  monthlyPriceEur: number | null;
  limits: EntitlementSummary["limits"];
};

export const PLAN_CATALOG: Record<CommercialPlan, PlanDefinition> = {
  personal: {
    label: "Personal",
    monthlyPriceEur: null,
    limits: {
      businesses: null,
      scans: null,
      campaigns: null,
      shares: null,
      deliveries: null,
      outreach: null,
    },
  },
  trial: {
    label: "Trial",
    monthlyPriceEur: 0,
    limits: {
      businesses: 1,
      scans: 20,
      campaigns: 1,
      shares: 5,
      deliveries: 3,
      outreach: 5,
    },
  },
  starter: {
    label: "Starter",
    monthlyPriceEur: 39,
    limits: {
      businesses: 3,
      scans: 100,
      campaigns: 10,
      shares: 50,
      deliveries: 20,
      outreach: 50,
    },
  },
  pro: {
    label: "Pro",
    monthlyPriceEur: 149,
    limits: {
      businesses: 20,
      scans: 500,
      campaigns: 50,
      shares: 300,
      deliveries: 100,
      outreach: 300,
    },
  },
  agency: {
    label: "Agency",
    monthlyPriceEur: 499,
    limits: {
      businesses: 100,
      scans: 2_500,
      campaigns: 250,
      shares: 2_000,
      deliveries: 500,
      outreach: 2_000,
    },
  },
  custom: {
    label: "Custom",
    monthlyPriceEur: null,
    limits: {
      businesses: null,
      scans: null,
      campaigns: null,
      shares: null,
      deliveries: null,
      outreach: null,
    },
  },
};

export const CHECKOUT_PLANS = ["starter", "pro", "agency"] as const;
export type CheckoutPlan = (typeof CHECKOUT_PLANS)[number];

export function isCheckoutPlan(value: unknown): value is CheckoutPlan {
  return (
    typeof value === "string" &&
    CHECKOUT_PLANS.includes(value as CheckoutPlan)
  );
}

export function normalizedPlan(value: string): CommercialPlan {
  return Object.hasOwn(PLAN_CATALOG, value)
    ? (value as CommercialPlan)
    : "trial";
}

export function personalModeFor(ownerEmail: string) {
  return (
    ownerEmail.toLowerCase().endsWith("@growth-os.local") ||
    (runtimeValue("GROWTH_OS_LOCAL").toLowerCase() === "true" && runtimeValue("GROWTH_OS_PERSONAL_MODE").toLowerCase() === "true")
  );
}

export function currentUsagePeriodStart(reference = new Date()) {
  return new Date(
    Date.UTC(reference.getUTCFullYear(), reference.getUTCMonth(), 1),
  ).toISOString();
}

export function meteredLimitFor(meter: UsageMeter): MeteredLimit | null {
  const mapping: Partial<Record<UsageMeter, MeteredLimit>> = {
    business: "businesses",
    scan: "scans",
    campaign: "campaigns",
    share: "shares",
    delivery: "deliveries",
    outreach: "outreach",
  };
  return mapping[meter] || null;
}

export function planLimitError(
  plan: CommercialPlan,
  meter: MeteredLimit,
  limit: number,
) {
  const label = PLAN_CATALOG[plan].label;
  return `${label} includes ${limit.toLocaleString()} ${meter}.${
    plan === "trial"
      ? " Choose Starter, Pro or Agency in Controls to continue."
      : " Upgrade the workspace in Controls to continue."
  }`;
}
