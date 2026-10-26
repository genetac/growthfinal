export const AGENCY_ORDER_VERSION = "9.42" as const;

export const AGENCY_ORDER_GOALS = [
  "more-qualified-calls",
  "more-bookings",
  "more-sales",
  "more-footfall",
  "improve-visibility",
  "fix-existing-website",
  "launch-new-website",
  "understand-opportunity",
] as const;
export type AgencyOrderGoal = (typeof AGENCY_ORDER_GOALS)[number];

export const AGENCY_ORDER_AUTONOMY_PREFERENCES = [
  "observe-only",
  "advice-only",
  "prepare-for-me",
  "approve-before-changes",
] as const;
export type AgencyOrderAutonomyPreference =
  (typeof AGENCY_ORDER_AUTONOMY_PREFERENCES)[number];

export const AGENCY_ORDER_QUALIFICATION_OUTCOMES = [
  "qualified",
  "manual-review",
  "partial-fit",
  "not-fit",
] as const;
export type AgencyOrderQualificationOutcome =
  (typeof AGENCY_ORDER_QUALIFICATION_OUTCOMES)[number];

export const AGENCY_ORDER_BOUNDARY =
  "An order request is an immutable intake receipt, not a contract, invoice, payment, Business Digital Twin match, Growth Action approval, autonomy change, workflow instruction, or connector execution authorization.";

export const AGENCY_ORDER_PRIVACY_NOTICE =
  "The information submitted here is used to assess this growth request and prepare a response. Do not submit passwords, API keys, payment-card data, health data or other secrets.";

const cleanText = (value: unknown, limit: number) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);

const normalizeKey = (value: unknown, limit = 160) =>
  cleanText(value, limit)
    .toLocaleLowerCase("en-US")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const uniqueText = (value: unknown, maximum = 30, limit = 160) => {
  const values = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/\r?\n|,/)
      : [];
  return Array.from(
    new Set(values.map((item) => cleanText(item, limit)).filter(Boolean)),
  ).slice(0, maximum);
};

const finiteMoney = (value: unknown) => {
  if (value === "" || value === null || value === undefined) return null;
  const amount = Number(value);
  return Number.isFinite(amount)
    ? Math.round(Math.max(0, amount) * 100) / 100
    : null;
};

export function normalizePublicWebsite(value: unknown) {
  const raw = cleanText(value, 500);
  if (!raw) return "";
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(raw)
    ? raw
    : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error("Enter a valid public website URL or leave it empty.");
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error("Only a public HTTP or HTTPS website URL is allowed.");
  }
  url.hash = "";
  return url.toString().replace(/\/$/, "").slice(0, 500);
}

export type AgencyServiceEligibility = {
  orderable: boolean;
  countries: string[];
  categories: string[];
  goals: AgencyOrderGoal[];
  websiteState: "any" | "present" | "missing";
  minimumBudget: number | null;
  budgetCadence: "any" | "one-time" | "monthly";
};

export function normalizeAgencyServiceEligibility(
  value: unknown,
): AgencyServiceEligibility {
  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  return {
    orderable: record.orderable === true,
    countries: uniqueText(record.countries, 30, 80),
    categories: uniqueText(record.categories, 30, 120),
    goals: uniqueText(record.goals, 20, 80).filter((goal) =>
      AGENCY_ORDER_GOALS.includes(goal as AgencyOrderGoal),
    ) as AgencyOrderGoal[],
    websiteState: ["present", "missing"].includes(String(record.websiteState))
      ? (String(record.websiteState) as "present" | "missing")
      : "any",
    minimumBudget: finiteMoney(record.minimumBudget),
    budgetCadence: ["one-time", "monthly"].includes(
      String(record.budgetCadence),
    )
      ? (String(record.budgetCadence) as "one-time" | "monthly")
      : "any",
  };
}

export function normalizeAgencyOrderPortalInput(value: {
  name?: unknown;
  headline?: unknown;
  introduction?: unknown;
  catalogItemIds?: unknown;
  defaultCountry?: unknown;
  validDays?: unknown;
}) {
  const name = cleanText(value.name, 160) || "Grow my business";
  const catalogItemIds = uniqueText(value.catalogItemIds, 75, 160).sort();
  if (!catalogItemIds.length) {
    throw new Error("Select at least one active, publicly orderable service.");
  }
  const validDays = [7, 14, 30, 60, 90, 180, 365].includes(
    Number(value.validDays),
  )
    ? Number(value.validDays)
    : 90;
  return {
    name,
    headline:
      cleanText(value.headline, 220) ||
      "Tell us what growth would look like for your business",
    introduction:
      cleanText(value.introduction, 1_500) ||
      "Share the essentials. We will review fit, evidence needs and the most useful next step before preparing any proposal.",
    catalogItemIds,
    defaultCountry: cleanText(value.defaultCountry, 80) || "Lithuania",
    validDays,
  };
}

export type NormalizedAgencyOrderIntake = {
  idempotencyKey: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  businessName: string;
  category: string;
  city: string;
  country: string;
  website: string;
  goal: AgencyOrderGoal;
  goalDetail: string;
  budgetAmount: number | null;
  budgetCurrency: string;
  budgetCadence: "one-time" | "monthly" | "unknown";
  autonomyPreference: AgencyOrderAutonomyPreference;
  selectedServiceIds: string[];
  desiredStart: "as-soon-as-possible" | "this-month" | "next-quarter" | "exploring";
  capacityNote: string;
  consentVersion: "agency-order-v1";
};

export function normalizeAgencyOrderIntake(
  value: Record<string, unknown>,
  allowedServiceIds: string[],
): NormalizedAgencyOrderIntake {
  if (cleanText(value.company, 100)) {
    throw new Error("Order request was rejected.");
  }
  const idempotencyKey = cleanText(value.idempotencyKey, 200);
  if (!/^[A-Za-z0-9:_-]{12,200}$/.test(idempotencyKey)) {
    throw new Error("A valid order submission key is required.");
  }
  const contactName = cleanText(value.contactName, 160);
  const contactEmail = cleanText(value.contactEmail, 254).toLowerCase();
  const businessName = cleanText(value.businessName, 200);
  const category = cleanText(value.category, 160);
  const city = cleanText(value.city, 120);
  const country = cleanText(value.country, 80);
  if (!contactName || !businessName || !category || !city || !country) {
    throw new Error(
      "Contact name, business name, category, city and country are required.",
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    throw new Error("Enter a valid contact email.");
  }
  if (value.consent !== true) {
    throw new Error("Confirm the intake privacy notice before submitting.");
  }
  const goal = String(value.goal || "") as AgencyOrderGoal;
  if (!AGENCY_ORDER_GOALS.includes(goal)) {
    throw new Error("Choose a supported growth goal.");
  }
  const autonomyPreference = String(
    value.autonomyPreference || "approve-before-changes",
  ) as AgencyOrderAutonomyPreference;
  if (!AGENCY_ORDER_AUTONOMY_PREFERENCES.includes(autonomyPreference)) {
    throw new Error("Choose a supported collaboration preference.");
  }
  const selectedServiceIds = uniqueText(
    value.selectedServiceIds,
    12,
    160,
  ).sort();
  const permitted = new Set(allowedServiceIds);
  if (
    !selectedServiceIds.length ||
    selectedServiceIds.some((serviceId) => !permitted.has(serviceId))
  ) {
    throw new Error("Choose one or more services available in this order portal.");
  }
  const budgetCurrency = cleanText(value.budgetCurrency, 3).toUpperCase() || "EUR";
  if (!/^[A-Z]{3}$/.test(budgetCurrency)) {
    throw new Error("Budget currency must be a three-letter ISO code.");
  }
  const budgetCadence = ["one-time", "monthly"].includes(
    String(value.budgetCadence),
  )
    ? (String(value.budgetCadence) as "one-time" | "monthly")
    : "unknown";
  const desiredStart = [
    "as-soon-as-possible",
    "this-month",
    "next-quarter",
    "exploring",
  ].includes(String(value.desiredStart))
    ? (String(value.desiredStart) as NormalizedAgencyOrderIntake["desiredStart"])
    : "exploring";
  return {
    idempotencyKey,
    contactName,
    contactEmail,
    contactPhone: cleanText(value.contactPhone, 80),
    businessName,
    category,
    city,
    country,
    website: normalizePublicWebsite(value.website),
    goal,
    goalDetail: cleanText(value.goalDetail, 1_000),
    budgetAmount: finiteMoney(value.budgetAmount),
    budgetCurrency,
    budgetCadence,
    autonomyPreference,
    selectedServiceIds,
    desiredStart,
    capacityNote: cleanText(value.capacityNote, 800),
    consentVersion: "agency-order-v1",
  };
}

export type AgencyOrderQualificationService = {
  id: string;
  name: string;
  currency: string;
  priceType: "fixed" | "from" | "custom";
  amount: number | null;
  billingCadence: "one-time" | "monthly";
  eligibility: AgencyServiceEligibility;
};

export function qualifyAgencyOrder(input: {
  intake: NormalizedAgencyOrderIntake;
  services: AgencyOrderQualificationService[];
  linkedBusinessId?: string;
  currentActionCount?: number;
}) {
  const serviceResults = input.services.map((service) => {
    const blockers: string[] = [];
    const reviewReasons: string[] = [];
    const eligibility = normalizeAgencyServiceEligibility(service.eligibility);
    if (!eligibility.orderable) blockers.push("service-not-publicly-orderable");
    if (
      eligibility.countries.length &&
      !eligibility.countries.some(
        (country) => normalizeKey(country) === normalizeKey(input.intake.country),
      )
    ) {
      blockers.push("country-outside-service-scope");
    }
    if (
      eligibility.categories.length &&
      !eligibility.categories.some(
        (category) => normalizeKey(category) === normalizeKey(input.intake.category),
      )
    ) {
      reviewReasons.push("category-needs-operator-match");
    }
    if (eligibility.goals.length && !eligibility.goals.includes(input.intake.goal)) {
      reviewReasons.push("goal-needs-operator-match");
    }
    if (
      eligibility.websiteState === "present" &&
      !input.intake.website
    ) {
      blockers.push("service-requires-existing-website");
    }
    if (
      eligibility.websiteState === "missing" &&
      input.intake.website
    ) {
      blockers.push("service-is-for-businesses-without-a-website");
    }
    const minimum = Math.max(
      eligibility.minimumBudget || 0,
      service.amount || 0,
    );
    const requiredBudgetCadence =
      eligibility.budgetCadence === "any"
        ? service.billingCadence
        : eligibility.budgetCadence;
    if (input.intake.budgetAmount === null) {
      reviewReasons.push("budget-not-reported");
    } else if (input.intake.budgetCurrency !== service.currency) {
      reviewReasons.push("budget-currency-needs-review");
    } else if (
      input.intake.budgetCadence !== "unknown" &&
      input.intake.budgetCadence !== requiredBudgetCadence
    ) {
      reviewReasons.push("budget-cadence-needs-review");
    } else if (minimum > 0 && input.intake.budgetAmount < minimum) {
      blockers.push("reported-budget-below-explicit-minimum");
    }
    if (service.priceType === "custom" || service.amount === null) {
      reviewReasons.push("custom-price-needs-review");
    }
    return {
      serviceId: service.id,
      serviceName: service.name,
      fit: blockers.length
        ? ("not-fit" as const)
        : reviewReasons.length
          ? ("manual-review" as const)
          : ("qualified" as const),
      blockers: Array.from(new Set(blockers)).sort(),
      reviewReasons: Array.from(new Set(reviewReasons)).sort(),
      explicitMinimum: minimum || null,
      currency: service.currency,
      billingCadence: service.billingCadence,
      requiredBudgetCadence,
    };
  });
  const recommendedServiceIds = serviceResults
    .filter((result) => result.fit !== "not-fit")
    .map((result) => result.serviceId)
    .sort();
  const blockedCount = serviceResults.filter(
    (result) => result.fit === "not-fit",
  ).length;
  const manualCount = serviceResults.filter(
    (result) => result.fit === "manual-review",
  ).length;
  const outcome: AgencyOrderQualificationOutcome = !recommendedServiceIds.length
    ? "not-fit"
    : blockedCount
      ? "partial-fit"
      : manualCount
        ? "manual-review"
        : "qualified";
  const missingPrerequisites: string[] = [];
  if (!input.linkedBusinessId) missingPrerequisites.push("digital-twin-link");
  if (!Number(input.currentActionCount || 0)) {
    missingPrerequisites.push("current-evidence-backed-actions");
  }
  return {
    outcome,
    serviceResults,
    recommendedServiceIds,
    blockedCount,
    manualCount,
    missingPrerequisites,
    proposalReady:
      Boolean(input.linkedBusinessId) &&
      Number(input.currentActionCount || 0) > 0 &&
      recommendedServiceIds.length > 0,
    boundary: AGENCY_ORDER_BOUNDARY,
  };
}

function websiteHost(value: unknown) {
  try {
    return new URL(normalizePublicWebsite(value)).hostname
      .replace(/^www\./, "")
      .toLowerCase();
  } catch {
    return "";
  }
}

export function matchAgencyOrderCandidates(
  intake: Pick<
    NormalizedAgencyOrderIntake,
    "businessName" | "city" | "country" | "website"
  >,
  candidates: Array<{
    id: string;
    name: string;
    city: string;
    country: string;
    website: string;
  }>,
) {
  const intakeHost = websiteHost(intake.website);
  const intakeName = normalizeKey(intake.businessName);
  const intakeCity = normalizeKey(intake.city);
  const intakeCountry = normalizeKey(intake.country);
  return candidates
    .map((candidate) => {
      const exactWebsite =
        Boolean(intakeHost) && websiteHost(candidate.website) === intakeHost;
      const exactName = normalizeKey(candidate.name) === intakeName;
      const exactCity = normalizeKey(candidate.city) === intakeCity;
      const exactCountry = normalizeKey(candidate.country) === intakeCountry;
      const score = exactWebsite
        ? 100
        : exactName && exactCity
          ? 90
          : exactName && exactCountry
            ? 75
            : exactName
              ? 60
              : 0;
      return {
        ...candidate,
        score,
        reason: exactWebsite
          ? "exact-website"
          : exactName && exactCity
            ? "exact-name-city"
            : exactName && exactCountry
              ? "exact-name-country"
              : exactName
                ? "exact-name"
                : "no-deterministic-match",
      };
    })
    .filter((candidate) => candidate.score >= 60)
    .sort(
      (left, right) =>
        right.score - left.score || left.name.localeCompare(right.name),
    )
    .slice(0, 5);
}

export function stableAgencyOrderJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableAgencyOrderJson(item)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${stableAgencyOrderJson(record[key])}`,
      )
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}
