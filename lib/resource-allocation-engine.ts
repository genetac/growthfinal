export const RESOURCE_ALLOCATION_VERSION = "9.55" as const;
export const RESOURCE_ALLOCATION_BOUNDARY =
  "v9.55 allocates already-compiled Growth Actions under explicit operator resource constraints. It does not invent action cost, effort-hours, revenue, or causality. Unknown constrained inputs cause DEFER, explicit operator exclusions cause IGNORE, and quantified economic scenarios remain action-specific because summing them can double-count the same addressable demand.";

export type AllocationGoal =
  | "balanced"
  | "near-term-leads"
  | "bookings"
  | "profitability"
  | "visibility"
  | "conversion"
  | "technical"
  | "retention";

export type AllocationDecision = "ACT" | "DEFER" | "IGNORE";

export type AllocationActionOverride = {
  costAmount?: number | null;
  costCurrency?: string;
  effortHours?: number | null;
  ignore?: boolean;
  ignoreReason?: string;
};

export type AllocationScenarioInput = {
  goal: AllocationGoal;
  goalNote?: string;
  horizonDays: number;
  budgetAmount: number | null;
  budgetCurrency: string;
  availableHours: number | null;
  maxActions: number | null;
  overrides: Record<string, AllocationActionOverride>;
};

export type AllocationCandidate = {
  actionId: string;
  opportunityId: string;
  title: string;
  category: string;
  actionType: string;
  objective: string;
  priorityScore: number;
  confidence: number;
  risk: number;
  effort: number;
  urgency: number | null;
  expectedValue: {
    low: number | null;
    high: number | null;
    currency: string;
    period: string;
    scenarioKind: string;
    basis: string;
  };
  cost: {
    amount: number | null;
    currency: string;
    providerCost: number | null;
    basis: string;
  };
  dependencies: string[];
  status: string;
  verified: boolean;
};

export type AllocationContext = {
  currentWeeklyLeads: number | null;
  weeklyLeadCapacity: number | null;
  leadToSaleRate30d: number | null;
  targetLeadToSaleRate: number | null;
};

export type AllocationDecisionRow = {
  actionId: string;
  opportunityId: string;
  title: string;
  actionType: string;
  category: string;
  decision: AllocationDecision;
  reason: string;
  utilityScore: number;
  goalFit: number;
  horizonFit: number;
  capacityFit: number;
  priorityScore: number;
  confidence: number;
  risk: number;
  costAmount: number | null;
  costCurrency: string;
  effortHours: number | null;
  expectedValue: AllocationCandidate["expectedValue"];
  dependencies: string[];
};

export type AllocationScenarioResult = {
  schemaVersion: "1.0";
  engineVersion: typeof RESOURCE_ALLOCATION_VERSION;
  scenarioHash: string;
  input: AllocationScenarioInput;
  decisions: AllocationDecisionRow[];
  act: AllocationDecisionRow[];
  defer: AllocationDecisionRow[];
  ignore: AllocationDecisionRow[];
  completedActionIds: string[];
  totals: {
    actionCount: number;
    budgetUsed: number | null;
    budgetRemaining: number | null;
    budgetCurrency: string;
    hoursUsed: number | null;
    hoursRemaining: number | null;
    quantifiedSelectedCount: number;
    quantifiedDeferredCount: number;
  };
  doNothing: {
    statement: string;
    unresolvedQuantifiedActionScenarios: Array<{
      actionId: string;
      title: string;
      low: number | null;
      high: number | null;
      currency: string;
      period: string;
      basis: string;
    }>;
  };
  boundary: string;
};

const GOAL_CATEGORY_WEIGHT: Record<AllocationGoal, Record<string, number>> = {
  balanced: {},
  "near-term-leads": { conversion: 1.22, local: 1.18, operations: 1.14, seo: 1.02, authority: 0.82, retention: 0.9 },
  bookings: { conversion: 1.28, local: 1.18, operations: 1.16, retention: 1.06, seo: 0.98, authority: 0.78 },
  profitability: { economics: 1.25, conversion: 1.2, operations: 1.12, retention: 1.12, local: 1.0, seo: 0.95 },
  visibility: { seo: 1.24, local: 1.22, authority: 1.16, schema: 1.08, conversion: 0.9, operations: 0.88 },
  conversion: { conversion: 1.3, operations: 1.18, performance: 1.12, schema: 1.04, authority: 0.82 },
  technical: { performance: 1.28, schema: 1.2, seo: 1.12, operations: 1.08, authority: 0.82 },
  retention: { retention: 1.3, operations: 1.12, conversion: 1.08, authority: 0.9, seo: 0.9 },
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}
function round(value: number, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}
function normalizedCurrency(value: string) {
  return String(value || "EUR").trim().toUpperCase().slice(0, 8) || "EUR";
}
function finiteNonNegative(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}
function goalFit(goal: AllocationGoal, category: string) {
  return GOAL_CATEGORY_WEIGHT[goal]?.[category] || 1;
}
function horizonFit(category: string, days: number) {
  const horizon = Math.max(1, Math.floor(days || 30));
  if (horizon <= 30) {
    if (["conversion", "operations", "local", "performance"].includes(category)) return 1.12;
    if (category === "authority") return 0.72;
    if (category === "seo") return 0.88;
  }
  if (horizon <= 60) {
    if (["conversion", "local", "performance", "seo"].includes(category)) return 1.06;
    if (category === "authority") return 0.88;
  }
  if (horizon >= 120 && ["seo", "authority", "retention"].includes(category)) return 1.08;
  return 1;
}
function capacityFit(candidate: AllocationCandidate, context: AllocationContext) {
  const current = finiteNonNegative(context.currentWeeklyLeads);
  const capacity = finiteNonNegative(context.weeklyLeadCapacity);
  if (current === null || capacity === null || capacity <= 0) return 1;
  const saturation = current / capacity;
  if (saturation < 0.85) return 1;
  if (["seo", "local", "authority"].includes(candidate.category)) return saturation >= 1 ? 0.55 : 0.72;
  if (["conversion", "operations", "economics", "retention"].includes(candidate.category)) return 1.08;
  return 0.92;
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function normalizeAllocationScenarioInput(input: Partial<AllocationScenarioInput>): AllocationScenarioInput {
  const allowed: AllocationGoal[] = ["balanced", "near-term-leads", "bookings", "profitability", "visibility", "conversion", "technical", "retention"];
  const goal = allowed.includes(input.goal as AllocationGoal) ? input.goal as AllocationGoal : "balanced";
  const rawOverrides = input.overrides && typeof input.overrides === "object" ? input.overrides : {};
  const overrides: Record<string, AllocationActionOverride> = {};
  for (const [actionId, value] of Object.entries(rawOverrides).slice(0, 100)) {
    const item = value && typeof value === "object" ? value : {};
    overrides[String(actionId).slice(0, 160)] = {
      costAmount: finiteNonNegative((item as AllocationActionOverride).costAmount),
      costCurrency: normalizedCurrency((item as AllocationActionOverride).costCurrency || input.budgetCurrency || "EUR"),
      effortHours: finiteNonNegative((item as AllocationActionOverride).effortHours),
      ignore: Boolean((item as AllocationActionOverride).ignore),
      ignoreReason: String((item as AllocationActionOverride).ignoreReason || "").trim().slice(0, 500),
    };
  }
  const budget = finiteNonNegative(input.budgetAmount);
  const hours = finiteNonNegative(input.availableHours);
  const maxActionsRaw = finiteNonNegative(input.maxActions);
  return {
    goal,
    goalNote: String(input.goalNote || "").trim().slice(0, 1_000),
    horizonDays: Math.max(1, Math.min(365, Math.round(Number(input.horizonDays || 30)))),
    budgetAmount: budget,
    budgetCurrency: normalizedCurrency(input.budgetCurrency || "EUR"),
    availableHours: hours,
    maxActions: maxActionsRaw === null ? null : Math.max(1, Math.min(50, Math.round(maxActionsRaw))),
    overrides,
  };
}

type Prepared = AllocationCandidate & {
  effectiveCost: number | null;
  effectiveCurrency: string;
  effectiveHours: number | null;
  goalFit: number;
  horizonFit: number;
  capacityFit: number;
  utility: number;
  hardDeferReason: string;
};

function prepareCandidates(input: AllocationScenarioInput, candidates: AllocationCandidate[], context: AllocationContext): Prepared[] {
  const maxEvByCurrency = new Map<string, number>();
  for (const item of candidates) {
    const high = finiteNonNegative(item.expectedValue.high);
    if (high === null || high <= 0) continue;
    const currency = normalizedCurrency(item.expectedValue.currency);
    maxEvByCurrency.set(currency, Math.max(maxEvByCurrency.get(currency) || 0, high));
  }
  return candidates.map((item) => {
    const override = input.overrides[item.actionId] || {};
    const overrideCost = finiteNonNegative(override.costAmount);
    const storedCost = finiteNonNegative(item.cost.amount);
    const effectiveCost = overrideCost !== null ? overrideCost : storedCost;
    const effectiveCurrency = normalizedCurrency(overrideCost !== null ? override.costCurrency || input.budgetCurrency : item.cost.currency || input.budgetCurrency);
    const effectiveHours = finiteNonNegative(override.effortHours);
    const gf = goalFit(input.goal, item.category);
    const hf = horizonFit(item.category, input.horizonDays);
    const cf = capacityFit(item, context);
    const evHigh = finiteNonNegative(item.expectedValue.high);
    const evMax = maxEvByCurrency.get(normalizedCurrency(item.expectedValue.currency)) || 0;
    const evNorm = evHigh !== null && evMax > 0 ? clamp(evHigh / evMax, 0, 1) : 0;
    const utility = round((item.priorityScore * gf * hf * cf * 0.85) + (100 * evNorm * 0.15), 4);
    let hardDeferReason = "";
    if (item.status === "blocked") hardDeferReason = "The canonical Growth Action is blocked.";
    else if (input.budgetAmount !== null && effectiveCost === null) hardDeferReason = "Budget scenario requires a known action cost or a scenario-local cost estimate.";
    else if (input.budgetAmount !== null && effectiveCurrency !== input.budgetCurrency) hardDeferReason = `Cost currency ${effectiveCurrency} cannot be compared with scenario currency ${input.budgetCurrency}; Growth OS does not invent FX.`;
    else if (input.availableHours !== null && effectiveHours === null) hardDeferReason = "Time-constrained scenario requires an explicit scenario-local effort-hours estimate.";
    return { ...item, effectiveCost, effectiveCurrency, effectiveHours, goalFit: gf, horizonFit: hf, capacityFit: cf, utility, hardDeferReason };
  });
}

function dependencyClosure(actionId: string, byId: Map<string, Prepared>, completed: Set<string>, seen = new Set<string>()): { ids: string[]; error: string } {
  if (completed.has(actionId)) return { ids: [], error: "" };
  if (seen.has(actionId)) return { ids: [], error: `Dependency cycle detected at ${actionId}.` };
  const item = byId.get(actionId);
  if (!item) return { ids: [], error: `Required dependency ${actionId} is not present in the current compiler run and is not verified complete.` };
  seen.add(actionId);
  const ids: string[] = [];
  for (const dep of item.dependencies) {
    if (completed.has(dep)) continue;
    const nested = dependencyClosure(dep, byId, completed, new Set(seen));
    if (nested.error) return nested;
    ids.push(...nested.ids);
  }
  ids.push(actionId);
  return { ids: [...new Set(ids)], error: "" };
}

type State = { selected: Set<string>; utility: number; cost: number; hours: number; };

function stateSignature(state: State) { return [...state.selected].sort().join("|"); }

export async function compileResourceAllocationScenario(input: {
  scenario: Partial<AllocationScenarioInput>;
  candidates: AllocationCandidate[];
  completedActionIds?: string[];
  context?: Partial<AllocationContext>;
}): Promise<AllocationScenarioResult> {
  const scenario = normalizeAllocationScenarioInput(input.scenario);
  const completed = new Set((input.completedActionIds || []).map(String));
  const context: AllocationContext = {
    currentWeeklyLeads: finiteNonNegative(input.context?.currentWeeklyLeads),
    weeklyLeadCapacity: finiteNonNegative(input.context?.weeklyLeadCapacity),
    leadToSaleRate30d: finiteNonNegative(input.context?.leadToSaleRate30d),
    targetLeadToSaleRate: finiteNonNegative(input.context?.targetLeadToSaleRate),
  };
  const candidates = prepareCandidates(scenario, input.candidates.filter((item) => !item.verified && !completed.has(item.actionId)), context);
  const byId = new Map(candidates.map((item) => [item.actionId, item]));
  const ignored = new Map<string, string>();
  const forcedDeferred = new Map<string, string>();
  for (const item of candidates) {
    const override = scenario.overrides[item.actionId] || {};
    if (override.ignore) ignored.set(item.actionId, override.ignoreReason || "Explicitly ignored by the operator for this scenario.");
    else if (item.hardDeferReason) forcedDeferred.set(item.actionId, item.hardDeferReason);
  }
  for (const item of candidates) {
    if (ignored.has(item.actionId) || forcedDeferred.has(item.actionId)) continue;
    const closure = dependencyClosure(item.actionId, byId, completed);
    if (closure.error) forcedDeferred.set(item.actionId, closure.error);
    else {
      const blockedDep = closure.ids.find((id) => ignored.has(id) || forcedDeferred.has(id));
      if (blockedDep) forcedDeferred.set(item.actionId, `Dependency ${blockedDep} is not eligible in this scenario.`);
    }
  }

  const eligible = candidates
    .filter((item) => !ignored.has(item.actionId) && !forcedDeferred.has(item.actionId))
    .sort((a, b) => b.utility - a.utility || b.priorityScore - a.priorityScore || a.actionId.localeCompare(b.actionId));

  let beam: State[] = [{ selected: new Set(), utility: 0, cost: 0, hours: 0 }];
  for (const item of eligible.slice(0, 40)) {
    const next: State[] = [...beam];
    for (const state of beam) {
      const closure = dependencyClosure(item.actionId, byId, completed);
      if (closure.error) continue;
      const addIds = closure.ids.filter((id) => !state.selected.has(id));
      if (!addIds.length) continue;
      const addItems = addIds.map((id) => byId.get(id)).filter((value): value is Prepared => Boolean(value));
      if (addItems.some((candidate) => ignored.has(candidate.actionId) || forcedDeferred.has(candidate.actionId))) continue;
      const newCount = state.selected.size + addItems.length;
      if (scenario.maxActions !== null && newCount > scenario.maxActions) continue;
      const addCost = addItems.reduce((sum, candidate) => sum + (candidate.effectiveCost || 0), 0);
      const addHours = addItems.reduce((sum, candidate) => sum + (candidate.effectiveHours || 0), 0);
      if (scenario.budgetAmount !== null && state.cost + addCost > scenario.budgetAmount + 1e-9) continue;
      if (scenario.availableHours !== null && state.hours + addHours > scenario.availableHours + 1e-9) continue;
      const selected = new Set(state.selected);
      addIds.forEach((id) => selected.add(id));
      next.push({ selected, utility: state.utility + addItems.reduce((sum, candidate) => sum + candidate.utility, 0), cost: state.cost + addCost, hours: state.hours + addHours });
    }
    const dedup = new Map<string, State>();
    for (const state of next) {
      const key = stateSignature(state);
      const prior = dedup.get(key);
      if (!prior || state.utility > prior.utility) dedup.set(key, state);
    }
    beam = [...dedup.values()]
      .sort((a, b) => b.utility - a.utility || a.cost - b.cost || a.hours - b.hours || stateSignature(a).localeCompare(stateSignature(b)))
      .slice(0, 256);
  }
  const best = beam[0] || { selected: new Set<string>(), utility: 0, cost: 0, hours: 0 };

  const decisions: AllocationDecisionRow[] = candidates.map((item) => {
    const isIgnored = ignored.has(item.actionId);
    const isAct = best.selected.has(item.actionId);
    const decision: AllocationDecision = isIgnored ? "IGNORE" : isAct ? "ACT" : "DEFER";
    let reason = "Not selected within the current resource envelope; retain for a later cycle.";
    if (isIgnored) reason = ignored.get(item.actionId) || "Explicit operator exclusion.";
    else if (isAct) reason = "Selected by deterministic portfolio allocation under the current goal, horizon, dependencies and resource limits.";
    else if (forcedDeferred.has(item.actionId)) reason = forcedDeferred.get(item.actionId)!;
    else if (scenario.maxActions !== null && best.selected.size >= scenario.maxActions) reason = "Deferred because the scenario action-count ceiling is already filled by higher-utility dependency-safe actions.";
    else if (scenario.budgetAmount !== null && item.effectiveCost !== null && best.cost + item.effectiveCost > scenario.budgetAmount + 1e-9) reason = "Deferred because it does not fit the remaining scenario budget after higher-utility selections.";
    else if (scenario.availableHours !== null && item.effectiveHours !== null && best.hours + item.effectiveHours > scenario.availableHours + 1e-9) reason = "Deferred because it does not fit the remaining scenario hours after higher-utility selections.";
    return {
      actionId: item.actionId,
      opportunityId: item.opportunityId,
      title: item.title,
      actionType: item.actionType,
      category: item.category,
      decision,
      reason,
      utilityScore: round(item.utility, 2),
      goalFit: round(item.goalFit, 3),
      horizonFit: round(item.horizonFit, 3),
      capacityFit: round(item.capacityFit, 3),
      priorityScore: round(item.priorityScore, 1),
      confidence: round(item.confidence, 3),
      risk: round(item.risk, 3),
      costAmount: item.effectiveCost,
      costCurrency: item.effectiveCurrency,
      effortHours: item.effectiveHours,
      expectedValue: item.expectedValue,
      dependencies: item.dependencies,
    };
  }).sort((a, b) => {
    const rank = { ACT: 0, DEFER: 1, IGNORE: 2 } as const;
    return rank[a.decision] - rank[b.decision] || b.utilityScore - a.utilityScore || a.actionId.localeCompare(b.actionId);
  });

  const act = decisions.filter((item) => item.decision === "ACT");
  const defer = decisions.filter((item) => item.decision === "DEFER");
  const ignore = decisions.filter((item) => item.decision === "IGNORE");
  const unresolvedQuantified = decisions
    .filter((item) => item.decision !== "IGNORE" && finiteNonNegative(item.expectedValue.high) !== null && Number(item.expectedValue.high) > 0)
    .map((item) => ({ actionId: item.actionId, title: item.title, low: item.expectedValue.low, high: item.expectedValue.high, currency: item.expectedValue.currency, period: item.expectedValue.period, basis: item.expectedValue.basis }));
  const statement = unresolvedQuantified.length
    ? `Growth OS does not forecast a loss from inaction. If no action is taken, the current measured state remains monitored and ${unresolvedQuantified.length} quantified action-specific addressable scenario(s) remain unresolved. These scenarios are shown separately because summing them could double-count the same demand.`
    : "Growth OS does not forecast a loss from inaction. If no action is taken, the current measured state remains monitored; no action-specific economic scenario is sufficiently quantified to attach a monetary amount.";
  const hashInput = { scenario, selected: [...best.selected].sort(), candidates: candidates.map((item) => ({ actionId: item.actionId, priorityScore: item.priorityScore, expectedValue: item.expectedValue, cost: item.effectiveCost, currency: item.effectiveCurrency, hours: item.effectiveHours, deps: item.dependencies })) };
  const scenarioHash = await sha256(stableJson(hashInput));
  return {
    schemaVersion: "1.0",
    engineVersion: RESOURCE_ALLOCATION_VERSION,
    scenarioHash,
    input: scenario,
    decisions,
    act,
    defer,
    ignore,
    completedActionIds: [...completed].sort(),
    totals: {
      actionCount: act.length,
      budgetUsed: scenario.budgetAmount === null ? null : round(best.cost),
      budgetRemaining: scenario.budgetAmount === null ? null : round(Math.max(0, scenario.budgetAmount - best.cost)),
      budgetCurrency: scenario.budgetCurrency,
      hoursUsed: scenario.availableHours === null ? null : round(best.hours),
      hoursRemaining: scenario.availableHours === null ? null : round(Math.max(0, scenario.availableHours - best.hours)),
      quantifiedSelectedCount: act.filter((item) => finiteNonNegative(item.expectedValue.high) !== null && Number(item.expectedValue.high) > 0).length,
      quantifiedDeferredCount: defer.filter((item) => finiteNonNegative(item.expectedValue.high) !== null && Number(item.expectedValue.high) > 0).length,
    },
    doNothing: { statement, unresolvedQuantifiedActionScenarios: unresolvedQuantified },
    boundary: RESOURCE_ALLOCATION_BOUNDARY,
  };
}
