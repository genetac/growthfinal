import { normalizeAgencyServiceEligibility } from "./agency-order-contract.ts";

export const AGENCY_SALES_VERSION = "9.41" as const;

export const BUSINESS_LIFECYCLE_MODES = [
  "unclassified",
  "prospect",
  "managed-client",
] as const;
export type BusinessLifecycleMode =
  (typeof BUSINESS_LIFECYCLE_MODES)[number];

export const BUSINESS_LIFECYCLE_STAGES = [
  "new",
  "qualified",
  "proposal-draft",
  "proposal-sent",
  "proposal-accepted",
  "proposal-declined",
  "won",
  "lost",
  "active",
] as const;
export type BusinessLifecycleStage =
  (typeof BUSINESS_LIFECYCLE_STAGES)[number];

export const AGENCY_PROPOSAL_STATUSES = [
  "draft",
  "sent",
  "accepted",
  "declined",
  "withdrawn",
] as const;
export type AgencyProposalStatus =
  (typeof AGENCY_PROPOSAL_STATUSES)[number];

export type AgencyProposalAudience = "prospect" | "managed-client";

export type AgencyServiceLine = {
  catalogItemId: string;
  code: string;
  name: string;
  description: string;
  currency: string;
  priceType: "fixed" | "from" | "custom";
  amount: number | null;
  billingCadence: "one-time" | "monthly";
  deliverables: string[];
};

export type ProposalEvidenceClaim = {
  id: string;
  provenance: string;
  provider: string;
  qualityState: string;
  evidenceIds: string[];
};

export const AGENCY_PROPOSAL_BOUNDARY =
  "A proposal is an immutable commercial snapshot. Acceptance records commercial intent only: it never approves a Growth Action, changes autonomy, queues a workflow, dispatches a connector, or authorizes payment.";

export const DEFAULT_AGENCY_PROPOSAL_TERMS =
  "This proposal describes a suggested scope from the evidence listed below. Work starts only after any required service agreement, payment arrangement, access grant and Growth OS action approvals are completed separately. Expected-value ranges are scenarios, not guarantees.";

const text = (value: unknown, limit: number) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);

const uniqueText = (value: unknown, limit = 20) => {
  const values = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/\r?\n/)
      : [];
  return Array.from(
    new Set(values.map((item) => text(item, 240)).filter(Boolean)),
  ).slice(0, limit);
};

const finite = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export function normalizeAgencyServiceCatalogInput(value: {
  code?: unknown;
  name?: unknown;
  description?: unknown;
  status?: unknown;
  currency?: unknown;
  priceType?: unknown;
  amount?: unknown;
  billingCadence?: unknown;
  deliverables?: unknown;
  eligibility?: unknown;
}) {
  const name = text(value.name, 160);
  if (!name) throw new Error("Service name is required.");
  const slug = text(value.code, 80)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") ||
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 64);
  if (!slug) throw new Error("Service code could not be derived from its name.");
  const currency = text(value.currency, 3).toUpperCase() || "EUR";
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Error("Service currency must be a three-letter ISO code.");
  }
  const priceType = ["fixed", "from", "custom"].includes(
    String(value.priceType),
  )
    ? (String(value.priceType) as "fixed" | "from" | "custom")
    : "custom";
  const rawAmount = finite(value.amount);
  const amount =
    priceType === "custom" || rawAmount === null
      ? null
      : Math.round(Math.max(0, rawAmount) * 100) / 100;
  if (priceType !== "custom" && amount === null) {
    throw new Error("Fixed and from-pricing services require an explicit amount.");
  }
  return {
    code: `service.${slug}`.slice(0, 80),
    name,
    description: text(value.description, 1_000),
    status: value.status === "inactive" ? "inactive" : "active",
    currency,
    priceType,
    amount,
    billingCadence:
      value.billingCadence === "monthly" ? "monthly" : "one-time",
    deliverables: uniqueText(value.deliverables),
    eligibility: normalizeAgencyServiceEligibility(value.eligibility),
  } as const;
}

export function assertLifecycleTransition(
  current: BusinessLifecycleMode,
  next: BusinessLifecycleMode,
) {
  if (!BUSINESS_LIFECYCLE_MODES.includes(current)) {
    throw new Error("The stored business lifecycle mode is unsupported.");
  }
  if (!BUSINESS_LIFECYCLE_MODES.includes(next)) {
    throw new Error("Choose a supported business lifecycle mode.");
  }
  if (current === "managed-client" && next !== "managed-client") {
    throw new Error(
      "A managed client cannot be silently downgraded. Archive or offboard it through a dedicated governed workflow.",
    );
  }
  if (current === "prospect" && next === "unclassified") {
    throw new Error("A prospect cannot be reset to unclassified.");
  }
  return true;
}

const blockedQualityStates = new Set(["unknown", "unsupported", "inferred"]);
const publicProvenance = new Set(["direct-observation", "external-dataset"]);
const managedProvenance = new Set([
  ...publicProvenance,
  "owner-reported",
  "first-party-measured",
  "google-first-party",
]);

export function resolveProposalEvidenceAccess(input: {
  audience: AgencyProposalAudience;
  rootEvidenceIds: string[];
  claims: ProposalEvidenceClaim[];
}) {
  const claims = new Map(input.claims.map((claim) => [claim.id, claim]));
  const allowed = new Set<string>();
  const blocked = new Map<string, string>();
  const visiting = new Set<string>();

  const visit = (claimId: string): boolean => {
    if (allowed.has(claimId)) return true;
    if (blocked.has(claimId)) return false;
    if (visiting.has(claimId)) {
      blocked.set(claimId, "cyclic-evidence-dependency");
      return false;
    }
    const claim = claims.get(claimId);
    if (!claim) {
      blocked.set(claimId, "evidence-unavailable");
      return false;
    }
    if (blockedQualityStates.has(claim.qualityState)) {
      blocked.set(claimId, `quality-${claim.qualityState}`);
      return false;
    }
    if (claim.provenance === "ai-inference") {
      blocked.set(claimId, "ai-inference-is-not-proposal-evidence");
      return false;
    }
    visiting.add(claimId);
    if (claim.provenance === "calculated") {
      if (!claim.evidenceIds.length) {
        blocked.set(claimId, "calculation-has-no-source-evidence");
        visiting.delete(claimId);
        return false;
      }
      if (!claim.evidenceIds.every(visit)) {
        if (!blocked.has(claimId)) {
          blocked.set(claimId, "calculation-depends-on-blocked-evidence");
        }
        visiting.delete(claimId);
        return false;
      }
    } else {
      const permitted =
        input.audience === "prospect" ? publicProvenance : managedProvenance;
      if (!permitted.has(claim.provenance)) {
        blocked.set(
          claimId,
          input.audience === "prospect"
            ? "prospect-proposals-require-public-evidence"
            : "unsupported-evidence-provenance",
        );
        visiting.delete(claimId);
        return false;
      }
    }
    visiting.delete(claimId);
    allowed.add(claimId);
    return true;
  };

  const roots = Array.from(new Set(input.rootEvidenceIds.filter(Boolean)));
  const eligible = roots.every(visit);
  return {
    eligible,
    allowedEvidenceIds: Array.from(allowed).sort(),
    blockedEvidence: Array.from(blocked, ([id, reason]) => ({ id, reason })),
  };
}

export function compileAgencyProposalPricing(lines: AgencyServiceLine[]) {
  if (!lines.length) throw new Error("Select at least one catalog service.");
  const currencies = Array.from(new Set(lines.map((line) => line.currency)));
  if (currencies.length !== 1) {
    throw new Error(
      "One proposal cannot combine service prices in different currencies.",
    );
  }
  const summarize = (cadence: AgencyServiceLine["billingCadence"]) => {
    const selected = lines.filter((line) => line.billingCadence === cadence);
    const fixed = selected.filter(
      (line) => line.priceType === "fixed" && line.amount !== null,
    );
    const from = selected.filter(
      (line) => line.priceType === "from" && line.amount !== null,
    );
    const minimum = [...fixed, ...from].reduce(
      (total, line) => total + Number(line.amount || 0),
      0,
    );
    const exact =
      selected.length && !from.length && !selected.some((line) => line.priceType === "custom")
        ? minimum
        : null;
    return {
      lineCount: selected.length,
      minimum: Math.round(minimum * 100) / 100,
      exact,
      hasFromPricing: from.length > 0,
      hasCustomPricing: selected.some((line) => line.priceType === "custom"),
    };
  };
  return {
    currency: currencies[0],
    oneTime: summarize("one-time"),
    monthly: summarize("monthly"),
    taxIncluded: null,
    boundary:
      "Catalog prices are explicit agency inputs. Tax, discounts, payment status and expected business value are not inferred.",
  };
}

export function aggregateAgencyExpectedValue(
  values: Array<Record<string, unknown>>,
) {
  const result: Record<
    string,
    { low: number; high: number; knownRanges: number; basis: string }
  > = {};
  for (const value of values) {
    const low = finite(value.low);
    const high = finite(value.high);
    if (low === null && high === null) continue;
    const currency = text(value.currency, 3).toUpperCase() || "EUR";
    if (!/^[A-Z]{3}$/.test(currency)) continue;
    const current = result[currency] || {
      low: 0,
      high: 0,
      knownRanges: 0,
      basis: "selected-action-scenarios-not-guarantees",
    };
    current.low += Math.max(0, low || 0);
    current.high += Math.max(0, high ?? low ?? 0);
    current.knownRanges += 1;
    result[currency] = current;
  }
  return result;
}

export function assertAgencyProposalTransition(
  current: AgencyProposalStatus,
  next: AgencyProposalStatus,
) {
  const allowed: Record<AgencyProposalStatus, AgencyProposalStatus[]> = {
    draft: ["sent", "withdrawn"],
    sent: ["accepted", "declined", "withdrawn"],
    accepted: [],
    declined: [],
    withdrawn: [],
  };
  if (!allowed[current]?.includes(next)) {
    throw new Error(`Proposal cannot transition from ${current} to ${next}.`);
  }
  return true;
}

export function stableAgencyProposalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableAgencyProposalJson(item)).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map(
        (key) =>
          `${JSON.stringify(key)}:${stableAgencyProposalJson(record[key])}`,
      )
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}
