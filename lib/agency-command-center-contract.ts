export const AGENCY_GOD_MODE_VERSION = "9.63" as const;

export const AGENCY_BATCH_OPERATIONS = [
  "compile-next-actions",
  "evaluate-policies",
  "run-due-monitoring",
  "queue-authorized-actions",
] as const;

export type AgencyBatchOperation =
  (typeof AGENCY_BATCH_OPERATIONS)[number];

export const AGENCY_BATCH_OPERATION_CATALOG: Record<
  AgencyBatchOperation,
  {
    label: string;
    description: string;
    permission: "operate" | "approve";
    executionBoundary: string;
  }
> = {
  "compile-next-actions": {
    label: "Compile Next Best Actions",
    description:
      "Rebuild deterministic opportunities and one current Next Best Action from each business's existing canonical evidence.",
    permission: "operate",
    executionBoundary: "Strategy compilation only; no approval or execution.",
  },
  "evaluate-policies": {
    label: "Evaluate policies",
    description:
      "Re-run deterministic authorization gates against each current action without changing approvals or executing connectors.",
    permission: "operate",
    executionBoundary: "Authorization evaluation only; no approval or execution.",
  },
  "run-due-monitoring": {
    label: "Run due monitoring",
    description:
      "Run only monitoring profiles whose durable next-run time is due. Paid external monitoring remains disabled by the monitoring contract.",
    permission: "operate",
    executionBoundary:
      "Observation and change detection only; no Growth Action execution.",
  },
  "queue-authorized-actions": {
    label: "Queue authorized actions",
    description:
      "Create durable workflows only for exact current actions that already have a valid stored authorization decision.",
    permission: "approve",
    executionBoundary:
      "Queue only; connector dispatch and independent verification remain separate operations.",
  },
};

export const AGENCY_PORTFOLIO_FILTERS = [
  "all",
  "high-value",
  "quick-win",
  "needs-approval",
  "ready-to-queue",
  "auto-running",
  "critical-regression",
  "failed",
  "website-missing",
  "gbp-disconnected",
  "no-measurement",
  "client-blocked",
  "prospect",
  "managed-client",
  "unclassified",
  "proposal-accepted",
] as const;

export type AgencyPortfolioFilter =
  (typeof AGENCY_PORTFOLIO_FILTERS)[number];

export type AgencyExpectedValue = {
  low: number | null;
  high: number | null;
  currency: string;
  basis: string;
};

export type AgencyHealth = {
  score: number | null;
  measuredDimensions: number;
  totalDimensions: 4;
  coveragePercent: number;
  components: {
    visibility: number | null;
    website: number | null;
    local: number | null;
    authority: number | null;
  };
};

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.max(minimum, Math.min(maximum, value));

const finiteOrNull = (value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export function calculateAgencyHealth(input: {
  hasBaseline: boolean;
  visibility?: unknown;
  website?: unknown;
  local?: unknown;
  authority?: unknown;
  evidenceCoveragePercent?: unknown;
}): AgencyHealth {
  const componentEntries = {
    visibility: input.hasBaseline ? finiteOrNull(input.visibility) : null,
    website: input.hasBaseline ? finiteOrNull(input.website) : null,
    local: input.hasBaseline ? finiteOrNull(input.local) : null,
    authority: input.hasBaseline ? finiteOrNull(input.authority) : null,
  };
  const values = Object.values(componentEntries)
    .filter((value): value is number => value !== null)
    .map((value) => clamp(value, 0, 100));
  const score = values.length
    ? Math.round(
        (values.reduce((total, value) => total + value, 0) / values.length) *
          10,
      ) / 10
    : null;
  const evidenceCoverage = finiteOrNull(input.evidenceCoveragePercent);
  return {
    score,
    measuredDimensions: values.length,
    totalDimensions: 4,
    coveragePercent:
      evidenceCoverage === null
        ? Math.round((values.length / 4) * 100)
        : Math.round(clamp(evidenceCoverage, 0, 100) * 10) / 10,
    components: componentEntries,
  };
}

export function normalizeAgencyExpectedValue(
  value: unknown,
): AgencyExpectedValue {
  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  const low = finiteOrNull(record.low);
  const high = finiteOrNull(record.high);
  return {
    low: low === null ? null : Math.max(0, low),
    high: high === null ? null : Math.max(0, high),
    currency: String(record.currency || "EUR").trim().toUpperCase().slice(0, 8),
    basis: String(record.basis || "not-modeled").trim().slice(0, 500),
  };
}

export function buildAgencyPortfolioFlags(input: {
  expectedValue: AgencyExpectedValue;
  priorityScore: number | null;
  confidence: number | null;
  risk: number | null;
  effort: number | null;
  policyDecision: string;
  workflowState: string;
  workflowAuthorizationDecision?: string;
  verificationStatus: string;
  criticalRegressionCount: number;
  hasWebsite: boolean;
  gbpConnected: boolean;
  hasMeasurement: boolean;
  actionBlocked: boolean;
  waitingReason: string;
  lifecycleMode?: string;
  lifecycleStage?: string;
}) {
  const flags = new Set<Exclude<AgencyPortfolioFilter, "all">>();
  const priority = finiteOrNull(input.priorityScore);
  const confidence = finiteOrNull(input.confidence);
  const risk = finiteOrNull(input.risk);
  const effort = finiteOrNull(input.effort);

  if ((input.expectedValue.high ?? 0) >= 1_000) flags.add("high-value");
  if (
    priority !== null &&
    priority >= 60 &&
    confidence !== null &&
    confidence >= 75 &&
    risk !== null &&
    risk <= 0.2 &&
    effort !== null &&
    effort <= 0.35
  ) {
    flags.add("quick-win");
  }
  if (input.policyDecision === "approval-required") {
    flags.add("needs-approval");
  }
  if (
    ["eligible-after-approval", "automatic-eligible"].includes(
      input.policyDecision,
    ) &&
    !["queued", "running", "waiting-human"].includes(input.workflowState)
  ) {
    flags.add("ready-to-queue");
  }
  if (
    input.workflowState === "running" &&
    input.workflowAuthorizationDecision === "automatic-eligible"
  ) {
    flags.add("auto-running");
  }
  if (
    input.criticalRegressionCount > 0 ||
    ["failed", "regressed"].includes(input.verificationStatus)
  ) {
    flags.add("critical-regression");
  }
  if (
    ["failed", "dead-letter"].includes(input.workflowState) ||
    input.verificationStatus === "failed"
  ) {
    flags.add("failed");
  }
  if (!input.hasWebsite) flags.add("website-missing");
  if (!input.gbpConnected) flags.add("gbp-disconnected");
  if (!input.hasMeasurement) flags.add("no-measurement");
  if (
    input.actionBlocked ||
    input.policyDecision === "blocked" ||
    input.workflowState === "waiting-human" ||
    Boolean(input.waitingReason)
  ) {
    flags.add("client-blocked");
  }
  if (input.lifecycleMode === "prospect") flags.add("prospect");
  if (input.lifecycleMode === "managed-client") flags.add("managed-client");
  if (!input.lifecycleMode || input.lifecycleMode === "unclassified") {
    flags.add("unclassified");
  }
  if (input.lifecycleStage === "proposal-accepted") {
    flags.add("proposal-accepted");
  }
  return Array.from(flags);
}

export function agencyBatchRetryDelaySeconds(attemptNumber: number) {
  return [60, 300][Math.max(0, Math.min(1, attemptNumber - 1))];
}

export function compareAgencyMarketplaceRows(
  left: {
    priorityScore: number;
    expectedValue: AgencyExpectedValue;
    businessName: string;
  },
  right: {
    priorityScore: number;
    expectedValue: AgencyExpectedValue;
    businessName: string;
  },
) {
  return (
    right.priorityScore - left.priorityScore ||
    (right.expectedValue.high ?? -1) - (left.expectedValue.high ?? -1) ||
    left.businessName.localeCompare(right.businessName)
  );
}
