export type EvidenceFieldFamily =
  | "legal-identity"
  | "contact"
  | "location-hours"
  | "local-reputation"
  | "website"
  | "website-performance"
  | "search-console"
  | "analytics"
  | "keyword"
  | "competitor"
  | "authority"
  | "strategy"
  | "execution"
  | "verification"
  | "outcome"
  | "ai-inference"
  | "generic";

export type EvidenceConflictPolicy = "AUTHORITATIVE_WINS" | "KEEP_CONFLICT_VISIBLE" | "LATEST_MEASURED_WINS";
export type EvidenceCustomerVisibility = "VISIBLE" | "SUMMARY_ONLY" | "INTERNAL_ONLY";

export type EvidenceFieldPolicy = {
  id: string;
  family: EvidenceFieldFamily;
  description: string;
  mutable: boolean;
  defaultFreshnessHours: number | null;
  conflictPolicy: EvidenceConflictPolicy;
  customerVisibility: EvidenceCustomerVisibility;
  preferredProvenance: string[];
  aiInferenceCanResolveFact: boolean;
};

export type EvidenceFreshnessState = "FRESH" | "STALE" | "NO_EXPIRY" | "INVALID_TIME";

const DAY = 24;

const POLICIES: Array<{ test: (field: string) => boolean; policy: EvidenceFieldPolicy }> = [
  {
    test: (field) => /^(identity\.(?:legalName|companyCode)|registry\.(?:legalName|companyCode|registration))/i.test(field),
    policy: {
      id: "legal-identity",
      family: "legal-identity",
      description: "Legal identity changes infrequently and should prefer authoritative registry/owner-confirmed evidence.",
      mutable: true,
      defaultFreshnessHours: 365 * DAY,
      conflictPolicy: "AUTHORITATIVE_WINS",
      customerVisibility: "VISIBLE",
      preferredProvenance: ["google-first-party", "owner-reported", "direct-observation", "external-dataset"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /(?:phone|email|contact)/i.test(field),
    policy: {
      id: "contact",
      family: "contact",
      description: "Contact facts are mutable and should be refreshed before sales/execution use.",
      mutable: true,
      defaultFreshnessHours: 90 * DAY,
      conflictPolicy: "KEEP_CONFLICT_VISIBLE",
      customerVisibility: "VISIBLE",
      preferredProvenance: ["owner-reported", "google-first-party", "direct-observation", "external-dataset"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /(?:address|openingHours|mapsUrl|location)/i.test(field),
    policy: {
      id: "location-hours",
      family: "location-hours",
      description: "Location and opening-hour facts are operationally mutable and require periodic refresh.",
      mutable: true,
      defaultFreshnessHours: 30 * DAY,
      conflictPolicy: "KEEP_CONFLICT_VISIBLE",
      customerVisibility: "VISIBLE",
      preferredProvenance: ["google-first-party", "owner-reported", "direct-observation"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /(?:rating|reviewCount|reviews?\.)/i.test(field),
    policy: {
      id: "local-reputation",
      family: "local-reputation",
      description: "Ratings/review counts change continuously and should be treated as dated measurements.",
      mutable: true,
      defaultFreshnessHours: 7 * DAY,
      conflictPolicy: "LATEST_MEASURED_WINS",
      customerVisibility: "VISIBLE",
      preferredProvenance: ["google-first-party", "first-party-measured", "external-dataset"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /^performance\.|(?:pagespeed|crux|coreWebVitals|lighthouse)/i.test(field),
    policy: {
      id: "website-performance",
      family: "website-performance",
      description: "Performance is a dated lab/field measurement; stale measurements should not describe current performance.",
      mutable: true,
      defaultFreshnessHours: 7 * DAY,
      conflictPolicy: "LATEST_MEASURED_WINS",
      customerVisibility: "VISIBLE",
      preferredProvenance: ["first-party-measured", "google-first-party", "direct-observation"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /^website\./i.test(field),
    policy: {
      id: "website",
      family: "website",
      description: "Website structure/content facts should be refreshed after deployments and periodically for sales research.",
      mutable: true,
      defaultFreshnessHours: 30 * DAY,
      conflictPolicy: "KEEP_CONFLICT_VISIBLE",
      customerVisibility: "VISIBLE",
      preferredProvenance: ["direct-observation", "first-party-measured", "external-dataset"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /^(search\.console|search\.performance)\./i.test(field),
    policy: {
      id: "search-console",
      family: "search-console",
      description: "Search Console values are period-scoped first-party measurements.",
      mutable: true,
      defaultFreshnessHours: 3 * DAY,
      conflictPolicy: "LATEST_MEASURED_WINS",
      customerVisibility: "VISIBLE",
      preferredProvenance: ["google-first-party", "first-party-measured"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /^(analytics|ga4)\./i.test(field),
    policy: {
      id: "analytics",
      family: "analytics",
      description: "Analytics values are period-scoped first-party measurements.",
      mutable: true,
      defaultFreshnessHours: 3 * DAY,
      conflictPolicy: "LATEST_MEASURED_WINS",
      customerVisibility: "VISIBLE",
      preferredProvenance: ["first-party-measured", "google-first-party"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /^(market\.keyword|market\.serp|keyword\.)/i.test(field),
    policy: {
      id: "keyword",
      family: "keyword",
      description: "Keyword/SERP measurements are volatile and must preserve query/location/device/time scope.",
      mutable: true,
      defaultFreshnessHours: 14 * DAY,
      conflictPolicy: "LATEST_MEASURED_WINS",
      customerVisibility: "VISIBLE",
      preferredProvenance: ["external-dataset", "google-first-party", "first-party-measured", "direct-observation"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /competitor/i.test(field),
    policy: {
      id: "competitor",
      family: "competitor",
      description: "Competitor membership is evidence-backed and market/time scoped; category overlap alone is insufficient.",
      mutable: true,
      defaultFreshnessHours: 30 * DAY,
      conflictPolicy: "KEEP_CONFLICT_VISIBLE",
      customerVisibility: "VISIBLE",
      preferredProvenance: ["direct-observation", "external-dataset", "google-first-party"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /^(authority\.|backlink\.)/i.test(field),
    policy: {
      id: "authority",
      family: "authority",
      description: "Authority/backlink evidence must distinguish candidates, targets and verified placements.",
      mutable: true,
      defaultFreshnessHours: 30 * DAY,
      conflictPolicy: "LATEST_MEASURED_WINS",
      customerVisibility: "VISIBLE",
      preferredProvenance: ["external-dataset", "direct-observation", "first-party-measured"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /^strategy\./i.test(field),
    policy: {
      id: "strategy",
      family: "strategy",
      description: "Strategy is a deterministic/inference projection, not direct business truth.",
      mutable: true,
      defaultFreshnessHours: 7 * DAY,
      conflictPolicy: "KEEP_CONFLICT_VISIBLE",
      customerVisibility: "SUMMARY_ONLY",
      preferredProvenance: ["calculated", "direct-observation"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /^execution\./i.test(field),
    policy: {
      id: "execution",
      family: "execution",
      description: "Execution state is operational history and should be resolved from receipts/events, not AI summaries.",
      mutable: true,
      defaultFreshnessHours: null,
      conflictPolicy: "KEEP_CONFLICT_VISIBLE",
      customerVisibility: "SUMMARY_ONLY",
      preferredProvenance: ["direct-observation", "first-party-measured", "calculated"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /^verification\./i.test(field),
    policy: {
      id: "verification",
      family: "verification",
      description: "Verification receipts are historical proof and do not expire, though their target may later change.",
      mutable: false,
      defaultFreshnessHours: null,
      conflictPolicy: "KEEP_CONFLICT_VISIBLE",
      customerVisibility: "SUMMARY_ONLY",
      preferredProvenance: ["direct-observation", "first-party-measured"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /^(experiment\.|action\.businessOutcome|outcome\.)/i.test(field),
    policy: {
      id: "outcome",
      family: "outcome",
      description: "Outcome observations are dated historical measurements; association is not automatically causality.",
      mutable: false,
      defaultFreshnessHours: null,
      conflictPolicy: "KEEP_CONFLICT_VISIBLE",
      customerVisibility: "VISIBLE",
      preferredProvenance: ["first-party-measured", "google-first-party", "direct-observation", "calculated"],
      aiInferenceCanResolveFact: false,
    },
  },
  {
    test: (field) => /^ai\.|\.ai\./i.test(field),
    policy: {
      id: "ai-inference",
      family: "ai-inference",
      description: "AI output may explain or hypothesize but cannot resolve canonical observed/measured facts.",
      mutable: true,
      defaultFreshnessHours: 24,
      conflictPolicy: "KEEP_CONFLICT_VISIBLE",
      customerVisibility: "SUMMARY_ONLY",
      preferredProvenance: ["ai-inference"],
      aiInferenceCanResolveFact: false,
    },
  },
];

export const GENERIC_EVIDENCE_FIELD_POLICY: EvidenceFieldPolicy = Object.freeze({
  id: "generic",
  family: "generic",
  description: "Unclassified evidence remains canonical but requires explicit field semantics before automation relies on freshness.",
  mutable: true,
  defaultFreshnessHours: null,
  conflictPolicy: "KEEP_CONFLICT_VISIBLE",
  customerVisibility: "SUMMARY_ONLY",
  preferredProvenance: ["direct-observation", "google-first-party", "first-party-measured", "external-dataset", "owner-reported", "calculated"],
  aiInferenceCanResolveFact: false,
});

export function evidenceFieldPolicy(field: string): EvidenceFieldPolicy {
  const normalized = String(field || "").trim();
  return POLICIES.find((entry) => entry.test(normalized))?.policy || GENERIC_EVIDENCE_FIELD_POLICY;
}

export function evaluateEvidenceFreshness(input: { field: string; observedAt: string; now?: number }): {
  state: EvidenceFreshnessState;
  policy: EvidenceFieldPolicy;
  ageHours: number | null;
  expiresAt: string | null;
} {
  const policy = evidenceFieldPolicy(input.field);
  const observed = Date.parse(input.observedAt);
  const now = input.now ?? Date.now();
  if (!Number.isFinite(observed) || !Number.isFinite(now) || observed > now) {
    return { state: "INVALID_TIME", policy, ageHours: null, expiresAt: null };
  }
  const ageHours = Math.max(0, (now - observed) / 3_600_000);
  if (policy.defaultFreshnessHours === null) {
    return { state: "NO_EXPIRY", policy, ageHours, expiresAt: null };
  }
  const expiresAt = new Date(observed + policy.defaultFreshnessHours * 3_600_000).toISOString();
  return {
    state: ageHours <= policy.defaultFreshnessHours ? "FRESH" : "STALE",
    policy,
    ageHours,
    expiresAt,
  };
}

export function evidenceFieldRegistrySummary(fields: string[]) {
  const unique = [...new Set(fields.map((field) => String(field || "").trim()).filter(Boolean))];
  const families = new Map<string, number>();
  let generic = 0;
  for (const field of unique) {
    const policy = evidenceFieldPolicy(field);
    families.set(policy.family, (families.get(policy.family) || 0) + 1);
    if (policy.family === "generic") generic += 1;
  }
  return {
    fieldCount: unique.length,
    classifiedCount: unique.length - generic,
    unclassifiedCount: generic,
    families: Object.fromEntries([...families.entries()].sort(([a], [b]) => a.localeCompare(b))),
    boundary: "Registry classification describes freshness/conflict semantics. It does not promote AI output to observed/measured truth and does not silently delete stale evidence.",
  };
}
