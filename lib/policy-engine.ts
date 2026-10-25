import type { CanonicalEvidenceInput } from "./canonical-evidence";

export const POLICY_ENGINE_VERSION = "9.30" as const;
export const POLICY_EXECUTION_BOUNDARY =
  "v9.30 evaluates authorization only. It cannot execute, publish, deploy, send, approve a connector operation, or roll back an external change. Capability readiness and AI suggestions never authorize themselves; the policy engine itself never executes. v9.31 consumes a stored immutable authorization decision in a separate durable workflow orchestrator, while independent postcondition verification remains a later phase.";

export type AutonomyLevel = 0 | 1 | 2 | 3 | 4 | 5;
export type PolicyAuthorizationState =
  | "blocked"
  | "manual-only"
  | "approval-required"
  | "eligible-after-approval"
  | "automatic-eligible";
export type PolicyGateState = "pass" | "fail" | "unknown" | "not-applicable";

export type GrowthPolicyProfile = {
  schemaVersion: 1;
  autonomyLevel: AutonomyLevel;
  maxMonthlySpend: number | null;
  currency: string;
  maxRiskForAutomaticExecution: number;
  minConfidenceForAutomaticExecution: number;
  requireReversibleForAutomaticExecution: boolean;
  externalEffectsRequireApproval: boolean;
  unknownCostBlocksAutomaticExecution: boolean;
  forbiddenActionTypes: string[];
  protectedTargets: string[];
  updatedBy: string;
  updatedAt: string;
};

export type PolicyActionContract = {
  id: string;
  businessId: string;
  actionType: string;
  target: string;
  objective: string;
  reason: string;
  confidence: number;
  risk: number;
  reversible: boolean;
  approvalPolicy: string;
  executionConnector: string;
  status: string;
  cost: { amount: number | null; currency: string; providerCost: number | null };
};

export type PolicyConnectorMatch = {
  actionId: string;
  actionType: string;
  connectorId: string;
  connectorLabel: string;
  capabilityIds: string[];
  state: string;
  blockers: string[];
  reason: string;
};

export type PolicyBudgetLedger = {
  periodStart: string;
  periodEnd: string;
  currency: string;
  committedAmount: number;
  commitmentCount: number;
  unknownCommitmentCount: number;
  basis: "durable-workflow-action-cost-reservations";
};

export type PolicyApproval = {
  id: string;
  decision: "approved" | "revoked";
  actionId: string;
  actionContractHash: string;
  actor: string;
  note: string;
  updatedAt: string;
} | null;

export type PolicyGate = {
  id: string;
  label: string;
  state: PolicyGateState;
  hardBlock: boolean;
  note: string;
};

export type PolicyAuthorizationDecision = {
  schemaVersion: 1;
  engineVersion: typeof POLICY_ENGINE_VERSION;
  runId: string;
  generatedAt: string;
  businessId: string;
  policyId: string;
  autonomyLevel: AutonomyLevel;
  autonomyLabel: string;
  actionId: string;
  actionType: string;
  actionContractHash: string;
  connectorRunId: string;
  connectorId: string;
  connectorLabel: string;
  connectorMatchState: string;
  approvalId: string;
  approvalStatus: "none" | "approved" | "revoked";
  state: PolicyAuthorizationState;
  futureAutomaticEligibility: boolean;
  frameworkExecutionEnabled: false;
  gates: PolicyGate[];
  blockers: string[];
  reasons: string[];
  boundary: string;
};

export const AUTONOMY_LABELS: Record<AutonomyLevel, string> = {
  0: "Observe",
  1: "Advisor",
  2: "Copilot",
  3: "Approval Autopilot",
  4: "Safe Autopilot",
  5: "Managed Autopilot",
};

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));

const uniqueText = (values: unknown) =>
  Array.from(
    new Set(
      (Array.isArray(values) ? values : [])
        .map((value) => String(value || "").trim())
        .filter(Boolean),
    ),
  );

export function defaultGrowthPolicyProfile(input?: {
  updatedBy?: string;
  updatedAt?: string;
}): GrowthPolicyProfile {
  return {
    schemaVersion: 1,
    autonomyLevel: 2,
    maxMonthlySpend: null,
    currency: "EUR",
    maxRiskForAutomaticExecution: 0.15,
    minConfidenceForAutomaticExecution: 90,
    requireReversibleForAutomaticExecution: true,
    externalEffectsRequireApproval: true,
    unknownCostBlocksAutomaticExecution: true,
    forbiddenActionTypes: [],
    protectedTargets: [],
    updatedBy: input?.updatedBy || "system-default",
    updatedAt: input?.updatedAt || new Date().toISOString(),
  };
}

export function normalizeGrowthPolicyProfile(
  input: Partial<GrowthPolicyProfile> | null | undefined,
  context?: { updatedBy?: string; updatedAt?: string },
): GrowthPolicyProfile {
  const fallback = defaultGrowthPolicyProfile(context);
  const rawLevel = Number(input?.autonomyLevel ?? fallback.autonomyLevel);
  const autonomyLevel = clamp(Math.round(rawLevel), 0, 5) as AutonomyLevel;
  const rawSpend = input?.maxMonthlySpend;
  const maxMonthlySpend =
    rawSpend === null || rawSpend === undefined || String(rawSpend).trim() === ""
      ? null
      : Math.max(0, Number(rawSpend));
  return {
    schemaVersion: 1,
    autonomyLevel,
    maxMonthlySpend: Number.isFinite(maxMonthlySpend as number) ? maxMonthlySpend : null,
    currency: String(input?.currency || fallback.currency).trim().toUpperCase() || "EUR",
    maxRiskForAutomaticExecution: clamp(
      Number(input?.maxRiskForAutomaticExecution ?? fallback.maxRiskForAutomaticExecution),
      0,
      1,
    ),
    minConfidenceForAutomaticExecution: clamp(
      Number(input?.minConfidenceForAutomaticExecution ?? fallback.minConfidenceForAutomaticExecution),
      0,
      100,
    ),
    requireReversibleForAutomaticExecution:
      input?.requireReversibleForAutomaticExecution ?? fallback.requireReversibleForAutomaticExecution,
    externalEffectsRequireApproval:
      input?.externalEffectsRequireApproval ?? fallback.externalEffectsRequireApproval,
    unknownCostBlocksAutomaticExecution:
      input?.unknownCostBlocksAutomaticExecution ?? fallback.unknownCostBlocksAutomaticExecution,
    forbiddenActionTypes: uniqueText(input?.forbiddenActionTypes),
    protectedTargets: uniqueText(input?.protectedTargets),
    updatedBy: context?.updatedBy || input?.updatedBy || fallback.updatedBy,
    updatedAt: context?.updatedAt || input?.updatedAt || fallback.updatedAt,
  };
}

function actionPatternMatches(actionType: string, rule: string) {
  const action = actionType.trim().toLowerCase();
  const pattern = rule.trim().toLowerCase();
  if (!pattern) return false;
  if (pattern.endsWith(".*")) return action.startsWith(pattern.slice(0, -1));
  if (pattern.endsWith("*")) return action.startsWith(pattern.slice(0, -1));
  return action === pattern;
}

function normalizeTarget(value: string) {
  const text = String(value || "").trim();
  if (!text) return "";
  try {
    const url = new URL(text);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";
    return `${url.hostname.toLowerCase().replace(/^www\./, "")}${pathname}${url.search}`;
  } catch {
    return text.toLowerCase().replace(/\s+/g, " ");
  }
}

function targetPatternMatches(target: string, rule: string) {
  const normalizedTarget = normalizeTarget(target);
  const normalizedRule = normalizeTarget(rule.replace(/\*$/, ""));
  if (!normalizedTarget || !normalizedRule) return false;
  return rule.trim().endsWith("*")
    ? normalizedTarget.startsWith(normalizedRule)
    : normalizedTarget === normalizedRule;
}

const gate = (
  id: string,
  label: string,
  state: PolicyGateState,
  note: string,
  hardBlock = false,
): PolicyGate => ({ id, label, state, hardBlock, note });

function rankedConnectorMatch(
  matches: PolicyConnectorMatch[],
  requiredConnectorId = "",
) {
  const rank: Record<string, number> = {
    ready: 0,
    partial: 1,
    "manual-only": 2,
    "not-configured": 3,
    unsupported: 4,
  };
  const normalizedRequired = requiredConnectorId === "manual"
    ? "manual-operator"
    : requiredConnectorId;
  const eligible = normalizedRequired
    ? matches.filter((item) => item.connectorId === normalizedRequired)
    : matches;
  return [...eligible].sort(
    (a, b) =>
      (rank[a.state] ?? 99) - (rank[b.state] ?? 99) ||
      a.connectorId.localeCompare(b.connectorId),
  )[0] || null;
}

export function evaluatePolicyAuthorization(input: {
  businessId: string;
  policyId: string;
  policy: GrowthPolicyProfile;
  action: PolicyActionContract | null;
  actionContractHash: string;
  connectorRunId: string;
  connectorStaleForCurrentAction: boolean;
  connectorMatches: PolicyConnectorMatch[];
  approval: PolicyApproval;
  budgetLedger?: PolicyBudgetLedger | null;
  generatedAt?: string;
  runId?: string;
}): PolicyAuthorizationDecision {
  const generatedAt = input.generatedAt || new Date().toISOString();
  const runId = input.runId || `policy_${crypto.randomUUID()}`;
  const action = input.action;
  const declaredConnectorId = String(action?.executionConnector || "");
  const requiredConnectorId = ["", "manual", "manual-operator"].includes(
    declaredConnectorId,
  )
    ? ""
    : declaredConnectorId;
  const selectedMatch = rankedConnectorMatch(
    input.connectorMatches,
    requiredConnectorId,
  );
  const policy = input.policy;
  const gates: PolicyGate[] = [];
  const blockers: string[] = [];
  const reasons: string[] = [];

  if (!action) {
    gates.push(gate("action", "Current canonical action", "fail", "No current canonical Next Best Action exists.", true));
    blockers.push("Compile a current evidence-ready Next Best Action before evaluating authorization.");
    return {
      schemaVersion: 1,
      engineVersion: POLICY_ENGINE_VERSION,
      runId,
      generatedAt,
      businessId: input.businessId,
      policyId: input.policyId,
      autonomyLevel: policy.autonomyLevel,
      autonomyLabel: AUTONOMY_LABELS[policy.autonomyLevel],
      actionId: "",
      actionType: "",
      actionContractHash: "",
      connectorRunId: input.connectorRunId,
      connectorId: "",
      connectorLabel: "",
      connectorMatchState: "",
      approvalId: "",
      approvalStatus: "none",
      state: "blocked",
      futureAutomaticEligibility: false,
      frameworkExecutionEnabled: false,
      gates,
      blockers,
      reasons,
      boundary: POLICY_EXECUTION_BOUNDARY,
    };
  }

  gates.push(gate("action", "Current canonical action", "pass", `Action ${action.id} is the current policy evaluation target.`));

  const connectorLockSatisfied = Boolean(
    selectedMatch &&
      (!requiredConnectorId || selectedMatch.connectorId === requiredConnectorId),
  );
  const directConnectorLocked = Boolean(
    requiredConnectorId && requiredConnectorId !== "manual-operator",
  );
  const lockedConnectorReady = Boolean(
    connectorLockSatisfied && selectedMatch?.state === "ready",
  );
  gates.push(
    gate(
      "connector-lock",
      "Locked execution connector",
      directConnectorLocked
        ? lockedConnectorReady
          ? "pass"
          : "fail"
        : connectorLockSatisfied
          ? "pass"
          : "unknown",
      lockedConnectorReady
        ? `The policy evaluation is restricted to ready connector ${selectedMatch?.connectorId} from the protected GrowthAction contract.`
        : directConnectorLocked
          ? `The protected GrowthAction requires ready connector ${requiredConnectorId}, but its current exact-action state is ${selectedMatch?.state || "missing"}.`
          : "The action uses a manual connector boundary.",
      directConnectorLocked && !lockedConnectorReady,
    ),
  );
  if (directConnectorLocked && !lockedConnectorReady) {
    blockers.push(
      `The ready connector locked by the GrowthAction (${requiredConnectorId}) is unavailable; policy will not substitute another connector or manual handoff.`,
    );
  }

  const actionForbidden = policy.forbiddenActionTypes.some((rule) => actionPatternMatches(action.actionType, rule));
  gates.push(
    gate(
      "forbidden-action",
      "Forbidden action types",
      actionForbidden ? "fail" : "pass",
      actionForbidden
        ? `Action type ${action.actionType} matches a forbidden policy rule.`
        : "The action type is not forbidden by the current business policy.",
      actionForbidden,
    ),
  );
  if (actionForbidden) blockers.push(`Policy forbids action type ${action.actionType}.`);

  const targetProtected = policy.protectedTargets.some((rule) => targetPatternMatches(action.target, rule));
  gates.push(
    gate(
      "protected-target",
      "Protected targets",
      targetProtected ? "fail" : "pass",
      targetProtected
        ? `Action target ${action.target || "(empty)"} matches a protected policy target.`
        : "The action target is not protected by the current business policy.",
      targetProtected,
    ),
  );
  if (targetProtected) blockers.push(`Policy protects target ${action.target || "(empty target)"}.`);

  if (!input.connectorRunId) {
    gates.push(gate("connector-freshness", "Fresh connector discovery", "fail", "No canonical connector discovery run exists for the current action.", true));
    blockers.push("Refresh connector capabilities before authorization.");
  } else if (input.connectorStaleForCurrentAction) {
    gates.push(gate("connector-freshness", "Fresh connector discovery", "fail", "The connector run belongs to an older Next Best Action.", true));
    blockers.push("Refresh connector capabilities because strategy changed after the last connector discovery.");
  } else {
    gates.push(gate("connector-freshness", "Fresh connector discovery", "pass", `Connector run ${input.connectorRunId} is scoped to the current action.`));
  }

  if (!selectedMatch) {
    gates.push(gate("connector-match", "Connector capability match", "fail", "No connector match exists for the current action.", false));
    blockers.push("No connector capability match exists; manual implementation remains the only safe path.");
  } else {
    gates.push(
      gate(
        "connector-match",
        "Connector capability match",
        selectedMatch.state === "ready" ? "pass" : selectedMatch.state === "manual-only" || selectedMatch.state === "partial" ? "unknown" : "fail",
        `${selectedMatch.connectorLabel}: ${selectedMatch.state}. ${selectedMatch.reason}`,
        false,
      ),
    );
  }

  const approvalValid = Boolean(
    input.approval &&
      input.approval.decision === "approved" &&
      input.approval.actionId === action.id &&
      input.approval.actionContractHash === input.actionContractHash,
  );
  const approvalStatus: "none" | "approved" | "revoked" = input.approval
    ? input.approval.decision === "approved" && approvalValid
      ? "approved"
      : "revoked"
    : "none";
  const explicitHumanApprovalRequired = /human-approval|required|approval/i.test(action.approvalPolicy);
  const selectedExternalEffect = selectedMatch?.state === "ready" && selectedMatch.connectorId !== "manual-operator";
  const policyHumanApprovalRequired = Boolean(
    explicitHumanApprovalRequired || (policy.externalEffectsRequireApproval && selectedExternalEffect),
  );
  gates.push(
    gate(
      "approval",
      "Human approval",
      policyHumanApprovalRequired ? (approvalValid ? "pass" : "fail") : "not-applicable",
      policyHumanApprovalRequired
        ? approvalValid
          ? `Approval ${input.approval?.id} is bound to the current protected action hash.`
          : `Current action/policy requires owner/admin approval; no valid approval is bound to action hash ${input.actionContractHash.slice(0, 12)}…`
        : "Neither the protected action contract nor current policy requires approval for this action.",
      false,
    ),
  );

  gates.push(
    gate(
      "confidence",
      "Automatic confidence threshold",
      action.confidence >= policy.minConfidenceForAutomaticExecution ? "pass" : "fail",
      `Action confidence ${action.confidence.toFixed(1)}%; automatic threshold ${policy.minConfidenceForAutomaticExecution.toFixed(1)}%.`,
      false,
    ),
  );
  gates.push(
    gate(
      "risk",
      "Automatic risk threshold",
      action.risk <= policy.maxRiskForAutomaticExecution ? "pass" : "fail",
      `Action risk ${(action.risk * 100).toFixed(1)}%; automatic maximum ${(policy.maxRiskForAutomaticExecution * 100).toFixed(1)}%.`,
      false,
    ),
  );
  gates.push(
    gate(
      "reversible",
      "Automatic reversibility",
      policy.requireReversibleForAutomaticExecution ? (action.reversible ? "pass" : "fail") : "not-applicable",
      policy.requireReversibleForAutomaticExecution
        ? action.reversible
          ? "Action is marked reversible by the protected GrowthAction contract."
          : "Policy requires reversibility for future automatic execution, but this action is not marked reversible."
        : "Current policy does not require reversibility for future automatic eligibility.",
      false,
    ),
  );

  const costKnown = action.cost.amount !== null && Number.isFinite(action.cost.amount);
  if (policy.maxMonthlySpend === null) {
    gates.push(gate("budget", "Automatic budget gate", "not-applicable", "No monthly automatic-execution budget ceiling is configured."));
  } else if (!costKnown) {
    gates.push(
      gate(
        "budget",
        "Automatic budget gate",
        policy.unknownCostBlocksAutomaticExecution ? "unknown" : "not-applicable",
        policy.unknownCostBlocksAutomaticExecution
          ? "Action-specific execution cost is unknown, so automatic eligibility cannot be proven against the configured monthly budget."
          : "Action cost is unknown, but current policy does not use unknown cost as an automatic-eligibility blocker.",
        false,
      ),
    );
  } else if (action.cost.currency !== policy.currency) {
    gates.push(
      gate(
        "budget",
        "Automatic budget gate",
        "unknown",
        `Action cost currency ${action.cost.currency} does not match policy currency ${policy.currency}. Growth OS will not invent an FX conversion for authorization.`,
        false,
      ),
    );
  } else if (!input.budgetLedger) {
    gates.push(
      gate(
        "budget",
        "Automatic budget gate",
        "unknown",
        "A monthly ceiling is configured, but the durable month-to-date execution commitment ledger was not supplied to this authorization evaluation.",
        false,
      ),
    );
  } else if (input.budgetLedger.currency !== policy.currency) {
    gates.push(
      gate(
        "budget",
        "Automatic budget gate",
        "unknown",
        `Execution commitment ledger currency ${input.budgetLedger.currency} does not match policy currency ${policy.currency}; no implicit conversion is allowed.`,
        false,
      ),
    );
  } else if (input.budgetLedger.unknownCommitmentCount > 0) {
    gates.push(
      gate(
        "budget",
        "Automatic budget gate",
        "unknown",
        `${input.budgetLedger.unknownCommitmentCount} active/current-month workflow commitment(s) have unknown or non-comparable cost. Automatic budget eligibility cannot be proven safely.`,
        false,
      ),
    );
  } else {
    const projected = input.budgetLedger.committedAmount + (action.cost.amount as number);
    const within = projected <= policy.maxMonthlySpend;
    gates.push(
      gate(
        "budget",
        "Automatic budget gate",
        within ? "pass" : "fail",
        `UTC calendar-month execution commitments are ${input.budgetLedger.committedAmount.toFixed(2)} ${policy.currency} across ${input.budgetLedger.commitmentCount} durable workflow(s). Adding current action cost ${Number(action.cost.amount).toFixed(2)} ${policy.currency} produces ${projected.toFixed(2)} ${policy.currency}, ${within ? "within" : "above"} the configured ${policy.maxMonthlySpend.toFixed(2)} ${policy.currency} ceiling. This is a conservative commitment ledger, not a claim of reconciled accounting spend.`,
        !within,
      ),
    );
    if (!within) blockers.push("Current-month committed execution cost plus this action exceeds the configured policy ceiling.");
  }

  const hardBlocked = gates.some((item) => item.hardBlock && item.state === "fail");
  const readyConnector = selectedMatch?.state === "ready";
  const manualFallback = selectedMatch?.state === "manual-only" || selectedMatch?.state === "partial" || !readyConnector;
  const automaticGateIds = ["confidence", "risk", "reversible", "budget"];
  const automaticGates = gates.filter((item) => automaticGateIds.includes(item.id));
  const automaticSafetyPass = automaticGates.every((item) => item.state === "pass" || item.state === "not-applicable");
  const actionAllowsAutomatic = !explicitHumanApprovalRequired;

  let state: PolicyAuthorizationState;
  let futureAutomaticEligibility = false;

  if (hardBlocked) {
    state = "blocked";
  } else if (policy.autonomyLevel === 0) {
    state = "blocked";
    reasons.push("Autonomy level 0 (Observe) permits evidence and policy evaluation only.");
  } else if (manualFallback || policy.autonomyLevel <= 2) {
    state = "manual-only";
    reasons.push(
      manualFallback
        ? "No direct ready connector can perform the exact action; human implementation remains required."
        : `Autonomy level ${policy.autonomyLevel} (${AUTONOMY_LABELS[policy.autonomyLevel]}) does not permit connector-side action progression.`,
    );
  } else if (policyHumanApprovalRequired && !approvalValid) {
    state = "approval-required";
    reasons.push("The action or policy requires a current owner/admin approval bound to the protected action hash.");
  } else if (policyHumanApprovalRequired && approvalValid) {
    state = "eligible-after-approval";
    reasons.push("The required action-scoped approval is valid; execution is still disabled by the v9.30 framework boundary.");
  } else if (policy.autonomyLevel >= 4 && readyConnector && actionAllowsAutomatic && automaticSafetyPass) {
    state = "automatic-eligible";
    futureAutomaticEligibility = true;
    reasons.push("All current future-automatic safety gates pass and the protected action contract does not require human approval. v9.30 still cannot execute it.");
  } else if (readyConnector) {
    state = "approval-required";
    reasons.push("A direct connector capability exists, but automatic eligibility is not proven under the current autonomy/safety gates.");
  } else {
    state = "manual-only";
  }

  if (!selectedMatch) reasons.push("No connector match was selected.");
  if (selectedMatch?.blockers?.length) blockers.push(...selectedMatch.blockers);
  if (state === "automatic-eligible") {
    blockers.push("Canonical connector execution remains disabled in v9.30 even when policy marks an action future-automatic-eligible.");
  }

  return {
    schemaVersion: 1,
    engineVersion: POLICY_ENGINE_VERSION,
    runId,
    generatedAt,
    businessId: input.businessId,
    policyId: input.policyId,
    autonomyLevel: policy.autonomyLevel,
    autonomyLabel: AUTONOMY_LABELS[policy.autonomyLevel],
    actionId: action.id,
    actionType: action.actionType,
    actionContractHash: input.actionContractHash,
    connectorRunId: input.connectorRunId,
    connectorId: selectedMatch?.connectorId || "",
    connectorLabel: selectedMatch?.connectorLabel || "",
    connectorMatchState: selectedMatch?.state || "",
    approvalId: approvalValid ? input.approval?.id || "" : "",
    approvalStatus,
    state,
    futureAutomaticEligibility,
    frameworkExecutionEnabled: false,
    gates,
    blockers: Array.from(new Set(blockers.filter(Boolean))),
    reasons: Array.from(new Set(reasons.filter(Boolean))),
    boundary: POLICY_EXECUTION_BOUNDARY,
  };
}

export function policyEvidenceClaims(input: {
  policyId: string;
  policy: GrowthPolicyProfile;
  decision: PolicyAuthorizationDecision;
  approval?: PolicyApproval;
  profileProvenance?: "owner-reported" | "calculated";
}): CanonicalEvidenceInput[] {
  const claims: CanonicalEvidenceInput[] = [
    {
      field: "policy.profile",
      value: { policyId: input.policyId, ...input.policy },
      provenance: input.profileProvenance || "owner-reported",
      qualityState: "supported",
      provider: input.profileProvenance === "calculated" ? "growth-os-policy-default" : "growth-os-policy-config",
      observedAt: input.policy.updatedAt,
      scope: { policyId: input.policyId, businessId: input.decision.businessId },
      note: input.profileProvenance === "calculated"
        ? "Growth OS safe default policy used because no owner/admin policy profile has been saved yet."
        : "Workspace owner/admin policy configuration. This is an authorization preference, not a measured business fact.",
    },
    {
      field: "policy.authorization",
      value: input.decision,
      provenance: "calculated",
      qualityState: "supported",
      provider: "growth-os-policy-engine",
      observedAt: input.decision.generatedAt,
      scope: {
        runId: input.decision.runId,
        actionId: input.decision.actionId,
        policyId: input.policyId,
      },
      note: input.decision.boundary,
    },
    {
      field: "policy.authorization.run",
      value: {
        runId: input.decision.runId,
        engineVersion: input.decision.engineVersion,
        actionId: input.decision.actionId,
        actionType: input.decision.actionType,
        state: input.decision.state,
        autonomyLevel: input.decision.autonomyLevel,
        connectorId: input.decision.connectorId,
        approvalStatus: input.decision.approvalStatus,
        futureAutomaticEligibility: input.decision.futureAutomaticEligibility,
        frameworkExecutionEnabled: false,
        boundary: input.decision.boundary,
      },
      provenance: "calculated",
      qualityState: "supported",
      provider: "growth-os-policy-engine",
      observedAt: input.decision.generatedAt,
      scope: { runId: input.decision.runId, actionId: input.decision.actionId },
      note: input.decision.boundary,
    },
  ];
  if (input.approval) {
    claims.push({
      field: "policy.action.approval",
      value: input.approval,
      provenance: "owner-reported",
      qualityState: "supported",
      provider: "growth-os-policy-approval",
      observedAt: input.approval.updatedAt,
      scope: {
        actionId: input.approval.actionId,
        approvalId: input.approval.id,
        actionContractHash: input.approval.actionContractHash,
      },
      note: "Owner/admin action approval is bound to the protected GrowthAction contract hash and does not itself execute the connector.",
    });
  }
  return claims;
}
