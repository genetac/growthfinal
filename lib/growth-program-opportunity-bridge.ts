import type { StrategyCompilerBundle } from "./opportunity-compiler";
import { compileDynamicExecutionWindows } from "./growth-program-execution-windows.ts";
import type {
  CampaignWorkstream,
  DynamicProgramExecutionPlan,
  GrowthMetricKey,
  GrowthProgramBundle,
  ProgramCommitment,
  ProgramObservedOpportunitySignal,
  ProgramOpportunityBinding,
  ProgramOpportunityBridge,
  ProgramOpportunityCategory,
  ProgramOpportunitySourceItem,
  ProgramOpportunitySourceSnapshot,
} from "./types";

const DAY_MS = 86_400_000;
const DEFAULT_STALE_AFTER_DAYS = 35;
const MIN_ALIGNMENT_SCORE = 60;

const CATEGORY_WORKSTREAMS: Readonly<Record<ProgramOpportunityCategory, readonly CampaignWorkstream[]>> = Object.freeze({
  seo: ["technical", "content", "website", "measurement"],
  performance: ["technical", "website"],
  local: ["local", "technical"],
  schema: ["technical", "website"],
  conversion: ["website", "content", "local", "measurement"],
  authority: ["authority"],
  economics: ["measurement", "foundation"],
  operations: ["foundation", "measurement", "website"],
  retention: ["local", "content", "measurement"],
});

const CATEGORY_METRICS: Readonly<Record<ProgramOpportunityCategory, readonly GrowthMetricKey[]>> = Object.freeze({
  seo: ["organic_clicks", "search_impressions", "search_ctr", "average_position", "indexed_pages"],
  performance: ["lcp_ms", "inp_ms", "cls", "form_submits", "bookings"],
  local: ["gbp_calls", "gbp_website_clicks", "gbp_direction_requests", "local_pack_visibility", "calls", "bookings"],
  schema: ["indexed_pages", "organic_clicks"],
  conversion: ["qualified_leads", "bookings", "calls", "form_submits", "sales", "revenue", "gross_profit"],
  authority: ["verified_thematic_backlinks", "qualified_referring_domains", "branded_mentions"],
  economics: ["sales", "revenue", "gross_profit", "qualified_leads", "bookings"],
  operations: ["qualified_leads", "bookings", "calls", "sales", "revenue", "gross_profit"],
  retention: ["bookings", "sales", "revenue", "gross_profit", "branded_mentions"],
});

const ACTION_WORKSTREAM_HINTS: ReadonlyArray<{ prefix: string; workstreams: readonly CampaignWorkstream[] }> = Object.freeze([
  { prefix: "website.release.", workstreams: ["website"] },
  { prefix: "website.technical.", workstreams: ["technical"] },
  { prefix: "website.performance.", workstreams: ["technical"] },
  { prefix: "website.page.add-canonical", workstreams: ["technical"] },
  { prefix: "website.page.fix-h1", workstreams: ["technical", "content"] },
  { prefix: "website.page.update-meta", workstreams: ["technical", "content"] },
  { prefix: "website.page.optimize-search-intent", workstreams: ["content", "website"] },
  { prefix: "website.entity.", workstreams: ["local", "technical"] },
  { prefix: "website.domain.", workstreams: ["foundation", "website"] },
  { prefix: "website.site.", workstreams: ["website"] },
  { prefix: "website.conversion.", workstreams: ["website"] },
  { prefix: "search.snippet.", workstreams: ["content", "website"] },
  { prefix: "search.ctr.", workstreams: ["content", "website"] },
  { prefix: "search.visibility.", workstreams: ["content", "measurement"] },
  { prefix: "growth.demand.", workstreams: ["content", "website"] },
  { prefix: "operations.capacity.", workstreams: ["foundation", "measurement"] },
  { prefix: "operations.lead-handling.", workstreams: ["foundation", "measurement", "website"] },
  { prefix: "sales.process.", workstreams: ["foundation", "measurement", "website"] },
  { prefix: "retention.", workstreams: ["local", "content", "measurement"] },
]);

function parseJsonArray<T>(value: string | null | undefined): T[] {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed as T[] : [];
  } catch {
    return [];
  }
}

function clamp100(value: number) {
  return Math.round(Math.max(0, Math.min(100, Number(value) || 0)) * 10) / 10;
}

function unique(values: string[]) {
  return [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))];
}

function priorityRank(priority: ProgramCommitment["priority"]) {
  return priority === "P0" ? 3 : priority === "P1" ? 2 : 1;
}

function actionHintWorkstreams(actionType: string): readonly CampaignWorkstream[] {
  return ACTION_WORKSTREAM_HINTS.find((item) => actionType.startsWith(item.prefix))?.workstreams || [];
}

function alignmentForCommitment(commitment: ProgramCommitment, opportunity: ProgramOpportunitySourceItem) {
  if (commitment.state === "completed" || commitment.state === "cancelled") {
    return { score: 0, reasons: ["Completed/cancelled commitments are not reprioritized by current opportunities."] };
  }

  const actionHints = actionHintWorkstreams(opportunity.actionType);
  const categoryWorkstreams = CATEGORY_WORKSTREAMS[opportunity.category] || [];
  const metricFamily = CATEGORY_METRICS[opportunity.category] || [];
  const commitmentMetrics = parseJsonArray<GrowthMetricKey>(commitment.successMetricKeysJson);
  const exactActionWorkstream = actionHints.includes(commitment.workstream);
  const categoryWorkstream = categoryWorkstreams.includes(commitment.workstream);
  const metricOverlap = commitmentMetrics.filter((metric) => metricFamily.includes(metric));

  let score = 0;
  const reasons: string[] = [];
  if (exactActionWorkstream) {
    score += 65;
    reasons.push(`Action family ${opportunity.actionType} explicitly maps to the ${commitment.workstream} workstream.`);
  } else if (categoryWorkstream) {
    score += 45;
    reasons.push(`Opportunity category ${opportunity.category} is compatible with the ${commitment.workstream} workstream.`);
  }
  if (metricOverlap.length) {
    score += 35;
    reasons.push(`Opportunity category and commitment share outcome/diagnostic metric family: ${metricOverlap.join(", ")}.`);
  }

  return { score: clamp100(score), reasons };
}

function chooseBinding(bundle: GrowthProgramBundle, opportunity: ProgramOpportunitySourceItem): ProgramOpportunityBinding | null {
  const candidates = bundle.commitments
    .map((commitment) => ({ commitment, ...alignmentForCommitment(commitment, opportunity) }))
    .filter((candidate) => candidate.score >= MIN_ALIGNMENT_SCORE)
    .sort((a, b) =>
      b.score - a.score
      || priorityRank(b.commitment.priority) - priorityRank(a.commitment.priority)
      || Number(b.commitment.required) - Number(a.commitment.required)
      || a.commitment.id.localeCompare(b.commitment.id));

  const selected = candidates[0];
  if (!selected) return null;
  return {
    opportunityId: opportunity.opportunityId,
    opportunityTitle: opportunity.title,
    opportunityCategory: opportunity.category,
    opportunityPriorityScore: clamp100(opportunity.priorityScore),
    actionType: opportunity.actionType,
    actionStatus: opportunity.actionStatus,
    evidenceClaimIds: unique(opportunity.evidenceClaimIds),
    commitmentId: selected.commitment.id,
    commitmentTitle: selected.commitment.title,
    commitmentWorkstream: selected.commitment.workstream,
    alignmentScore: selected.score,
    isNextBest: opportunity.isNextBest,
    reasons: selected.reasons,
  };
}

function signalsFromBindings(bindings: ProgramOpportunityBinding[], observedAt: string): ProgramObservedOpportunitySignal[] {
  const grouped = new Map<string, ProgramOpportunityBinding[]>();
  for (const binding of bindings) {
    const list = grouped.get(binding.commitmentId) || [];
    list.push(binding);
    grouped.set(binding.commitmentId, list);
  }
  return [...grouped.entries()].map(([commitmentId, items]) => {
    const sorted = [...items].sort((a, b) => b.opportunityPriorityScore - a.opportunityPriorityScore || b.alignmentScore - a.alignmentScore || a.opportunityId.localeCompare(b.opportunityId));
    const top = sorted[0];
    return {
      commitmentId,
      score: clamp100(top.opportunityPriorityScore),
      evidenceClaimIds: unique(sorted.flatMap((item) => item.evidenceClaimIds)),
      observedAt,
      source: "deterministic-program-opportunity-bridge-v1",
      rationale: `${sorted.length} canonical evidence-backed opportunity/opportunities align to this approved commitment. Highest current opportunity: ${top.opportunityTitle} (${top.opportunityPriorityScore}). This is a planning signal, not a ranking, revenue or causal forecast.`,
    };
  });
}

export function programOpportunitySourceFromStrategyCompiler(bundle: StrategyCompilerBundle): ProgramOpportunitySourceSnapshot {
  return {
    schemaVersion: 1,
    runId: bundle.runId,
    businessId: bundle.businessId,
    generatedAt: bundle.generatedAt,
    nextBestOpportunityId: bundle.nextBestOpportunityId,
    boundary: bundle.boundary,
    opportunities: bundle.opportunities.map((opportunity) => ({
      opportunityId: opportunity.id,
      ruleId: opportunity.ruleId,
      category: opportunity.category,
      title: opportunity.title,
      objective: opportunity.objective,
      priorityScore: clamp100(opportunity.priorityScore),
      opportunityScore: clamp100(opportunity.opportunityScore),
      evidenceClaimIds: unique(opportunity.evidenceClaimIds),
      expectedValue: opportunity.expectedValue,
      actionType: opportunity.action.actionType,
      actionTarget: opportunity.action.target,
      actionStatus: opportunity.action.status,
      isNextBest: opportunity.id === bundle.nextBestOpportunityId,
    })),
  };
}

export function compileProgramOpportunityBridge(input: {
  bundle: GrowthProgramBundle;
  opportunitySource?: ProgramOpportunitySourceSnapshot | null;
  now?: string;
  staleAfterDays?: number;
}): ProgramOpportunityBridge {
  const nowIso = input.now || new Date().toISOString();
  const now = Date.parse(nowIso);
  if (!Number.isFinite(now)) throw new Error(`Invalid Program ↔ Opportunity bridge timestamp: ${nowIso}`);
  const staleAfterDays = Math.max(1, Math.round(input.staleAfterDays || DEFAULT_STALE_AFTER_DAYS));
  const source = input.opportunitySource || null;

  if (!source) {
    return {
      schemaVersion: 1,
      programId: input.bundle.program.id,
      businessId: input.bundle.program.businessId,
      compilerRunId: null,
      compilerGeneratedAt: null,
      bridgeGeneratedAt: nowIso,
      freshness: "missing",
      staleAfterDays,
      bindings: [],
      unscopedOpportunities: [],
      observedSignals: [],
      nextBest: null,
      summary: { sourceOpportunityCount: 0, boundOpportunityCount: 0, unscopedOpportunityCount: 0, signaledCommitmentCount: 0 },
      rules: {
        canonicalOpportunityEvidenceOnly: true,
        aiCannotTriggerOpportunity: true,
        approvedProgramScopeImmutable: true,
        unscopedOpportunityDoesNotCreateCommitment: true,
        staleOpportunityDoesNotReprioritize: true,
        businessOutcomePriorityRemainsPrimary: true,
        directExecutionForbidden: true,
      },
      boundary: "No canonical Strategy Compiler run is available. Growth Program ordering remains program/constraint/outcome-driven; Growth OS will not invent opportunity signals.",
    };
  }

  if (source.businessId !== input.bundle.program.businessId) {
    throw new Error("Program ↔ Opportunity bridge rejected a Strategy Compiler run from a different business.");
  }
  const generatedAt = Date.parse(source.generatedAt);
  if (!Number.isFinite(generatedAt)) throw new Error("Program ↔ Opportunity bridge requires a valid Strategy Compiler generatedAt timestamp.");
  if (generatedAt > now) throw new Error("Program ↔ Opportunity bridge rejects future-dated Strategy Compiler state.");

  for (const opportunity of source.opportunities) {
    if (!opportunity.evidenceClaimIds.length) {
      throw new Error(`Canonical opportunity ${opportunity.opportunityId} has no evidence claim references.`);
    }
    if (!Number.isFinite(opportunity.priorityScore) || opportunity.priorityScore < 0 || opportunity.priorityScore > 100) {
      throw new Error(`Canonical opportunity ${opportunity.opportunityId} has an invalid priority score.`);
    }
  }

  const freshness = now - generatedAt > staleAfterDays * DAY_MS ? "stale" : "fresh";
  const bindings: ProgramOpportunityBinding[] = [];
  const unscopedOpportunities: ProgramOpportunityBridge["unscopedOpportunities"] = [];

  for (const opportunity of source.opportunities) {
    const binding = chooseBinding(input.bundle, opportunity);
    if (binding) bindings.push(binding);
    else unscopedOpportunities.push({
      opportunityId: opportunity.opportunityId,
      title: opportunity.title,
      category: opportunity.category,
      priorityScore: clamp100(opportunity.priorityScore),
      actionType: opportunity.actionType,
      actionStatus: opportunity.actionStatus,
      evidenceClaimIds: unique(opportunity.evidenceClaimIds),
      isNextBest: opportunity.isNextBest,
      reason: "Canonical opportunity is evidence-backed but does not safely align to an existing approved Growth Program commitment. It remains visible as a scope-expansion candidate and cannot create or rewrite program scope automatically.",
    });
  }

  const observedSignals = freshness === "fresh" ? signalsFromBindings(bindings, source.generatedAt) : [];
  const nextSource = source.nextBestOpportunityId ? source.opportunities.find((item) => item.opportunityId === source.nextBestOpportunityId) || null : null;
  const nextBinding = nextSource ? bindings.find((item) => item.opportunityId === nextSource.opportunityId) || null : null;
  const nextBest = nextSource ? {
    opportunityId: nextSource.opportunityId,
    title: nextSource.title,
    priorityScore: nextSource.priorityScore,
    actionStatus: nextSource.actionStatus,
    commitmentId: nextBinding?.commitmentId || null,
    commitmentTitle: nextBinding?.commitmentTitle || null,
    scopeState: nextBinding ? "in-program" as const : "outside-program" as const,
  } : null;

  const bridge: ProgramOpportunityBridge = {
    schemaVersion: 1,
    programId: input.bundle.program.id,
    businessId: input.bundle.program.businessId,
    compilerRunId: source.runId,
    compilerGeneratedAt: source.generatedAt,
    bridgeGeneratedAt: nowIso,
    freshness,
    staleAfterDays,
    bindings,
    unscopedOpportunities,
    observedSignals,
    nextBest,
    summary: {
      sourceOpportunityCount: source.opportunities.length,
      boundOpportunityCount: bindings.length,
      unscopedOpportunityCount: unscopedOpportunities.length,
      signaledCommitmentCount: observedSignals.length,
    },
    rules: {
      canonicalOpportunityEvidenceOnly: true,
      aiCannotTriggerOpportunity: true,
      approvedProgramScopeImmutable: true,
      unscopedOpportunityDoesNotCreateCommitment: true,
      staleOpportunityDoesNotReprioritize: true,
      businessOutcomePriorityRemainsPrimary: true,
      directExecutionForbidden: true,
    },
    boundary: freshness === "fresh"
      ? "Deterministic bridge only. Canonical evidence-backed Growth Opportunities may contribute a bounded planning signal to already-approved Growth Program commitments. They do not create scope, bypass constraints, become business outcomes, or execute actions."
      : `The latest canonical Strategy Compiler run is older than ${staleAfterDays} days. It remains visible for context but contributes no execution-window reprioritization until canonical evidence is recompiled.`,
  };
  assertProgramOpportunityBridgeSafety(bridge);
  return bridge;
}

export function compileOpportunityAwareProgramPlan(input: {
  bundle: GrowthProgramBundle;
  opportunitySource?: ProgramOpportunitySourceSnapshot | null;
  now?: string;
  staleAfterDays?: number;
}): { bridge: ProgramOpportunityBridge; executionPlan: DynamicProgramExecutionPlan } {
  const now = input.now || new Date().toISOString();
  const bridge = compileProgramOpportunityBridge({ ...input, now });
  const executionPlan = compileDynamicExecutionWindows({
    bundle: input.bundle,
    now,
    observedOpportunitySignals: bridge.observedSignals,
  });
  return { bridge, executionPlan };
}

export function assertProgramOpportunityBridgeSafety(bridge: ProgramOpportunityBridge) {
  if (!bridge.rules.canonicalOpportunityEvidenceOnly || !bridge.rules.aiCannotTriggerOpportunity) throw new Error("Program opportunity bridge must remain canonical-evidence-only and AI cannot trigger opportunities.");
  if (!bridge.rules.approvedProgramScopeImmutable || !bridge.rules.unscopedOpportunityDoesNotCreateCommitment) throw new Error("Program opportunity bridge cannot rewrite approved scope.");
  if (!bridge.rules.staleOpportunityDoesNotReprioritize || !bridge.rules.businessOutcomePriorityRemainsPrimary) throw new Error("Program opportunity bridge must keep stale signals inert and company outcomes primary.");
  if (!bridge.rules.directExecutionForbidden) throw new Error("Program opportunity bridge cannot execute external actions.");
  if (bridge.freshness !== "fresh" && bridge.observedSignals.length) throw new Error("Stale/missing opportunity state cannot reprioritize the Growth Program.");
  for (const signal of bridge.observedSignals) {
    if (!signal.evidenceClaimIds.length) throw new Error(`Opportunity signal ${signal.commitmentId} lacks evidence references.`);
  }
  const boundIds = new Set(bridge.bindings.map((binding) => binding.opportunityId));
  if (bridge.unscopedOpportunities.some((item) => boundIds.has(item.opportunityId))) throw new Error("An opportunity cannot be both bound and unscoped.");
  return true;
}
