import type { Business } from "./types";
import type { CanonicalEvidenceInput, ResolvedEvidenceFact } from "./canonical-evidence";
import type {
  ActionCostContract,
  ActionMeasurementPlan,
  LockedActionImplementation,
} from "./closed-loop-action";

export type OpportunityCategory = "seo" | "performance" | "local" | "schema" | "conversion" | "authority" | "economics" | "operations" | "retention";

export type OpportunityEconomicScenario = {
  low: number | null;
  high: number | null;
  currency: string;
  basis: string;
  period: "monthly-equivalent" | "unknown";
  formula: string;
  scenarioKind: "addressable-target-gap" | "unquantified";
};

export type OpportunityComponentSet = {
  revenuePotential: number | null;
  conversionImpact: number | null;
  demandGap: number | null;
  competitiveGap: number | null;
  urgency: number | null;
  evidenceConfidence: number;
  ease: number;
  risk: number;
};

export type CompiledOpportunity = {
  id: string;
  ruleId: string;
  category: OpportunityCategory;
  title: string;
  objective: string;
  problem: string;
  reason: string;
  evidenceClaimIds: string[];
  evidenceProviders: string[];
  components: OpportunityComponentSet;
  componentCoveragePercent: number;
  opportunityScore: number;
  executionModifier: number;
  priorityScore: number;
  expectedValue: OpportunityEconomicScenario;
  action: {
    id: string;
    actionType: string;
    target: string;
    objective: string;
    reason: string;
    evidenceClaimIds: string[];
    confidence: number;
    risk: number;
    effort: number;
    dependencies: string[];
    reversible: boolean;
    rollback: Record<string, unknown>;
    approvalPolicy: string;
    executionConnector: string;
    implementation: LockedActionImplementation;
    cost: ActionCostContract;
    verificationPlan: Record<string, unknown>;
    measurementPlan: ActionMeasurementPlan | Record<string, unknown>;
    idempotencyKey: string;
    status: "ready" | "blocked";
  };
  source: {
    compiler: "deterministic-opportunity-v3";
    policyVersion: "9.43";
    trigger: string;
    economicBoundary: string;
  };
};

export type StrategyCompilerBundle = {
  schemaVersion: "1.0";
  runId: string;
  businessId: string;
  generatedAt: string;
  opportunities: CompiledOpportunity[];
  nextBestAction: CompiledOpportunity["action"] | null;
  nextBestOpportunityId: string | null;
  evidenceClaimIds: string[];
  missingEvidence: string[];
  boundary: string;
  legacyBoundary: string;
};

type Candidate = Omit<CompiledOpportunity, "id" | "action" | "componentCoveragePercent" | "opportunityScore" | "executionModifier" | "priorityScore"> & {
  ruleOrder: number;
  action: Omit<CompiledOpportunity["action"], "id" | "confidence" | "risk" | "effort" | "evidenceClaimIds" | "idempotencyKey" | "status"> & {
    blocked?: boolean;
  };
};

const DIMENSION_WEIGHTS = Object.freeze({
  revenuePotential: 0.30,
  conversionImpact: 0.20,
  demandGap: 0.15,
  competitiveGap: 0.15,
  urgency: 0.10,
  evidenceConfidence: 0.10,
});

function clamp01(value: number) {
  return Math.max(0, Math.min(1, Number(value) || 0));
}
function clamp100(value: number) {
  return Math.round(Math.max(0, Math.min(100, Number(value) || 0)) * 10) / 10;
}
function text(value: unknown) { return String(value ?? "").trim(); }
function unique(values: Array<string | null | undefined>) { return [...new Set(values.map((item) => text(item)).filter(Boolean))]; }
function valueObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function latestFacts(resolved: Record<string, ResolvedEvidenceFact>, field: string) {
  return Object.values(resolved)
    .filter((item) => item.field === field)
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
}
function latestFact(resolved: Record<string, ResolvedEvidenceFact>, field: string) { return latestFacts(resolved, field)[0] || null; }
function factValueRecord(fact: ResolvedEvidenceFact | null | undefined) {
  return valueObject(fact?.value);
}
function factForValueId(
  resolved: Record<string, ResolvedEvidenceFact>,
  field: string,
  valueKey: string,
  id: string,
) {
  return latestFacts(resolved, field).find(
    (item) => text(factValueRecord(item)[valueKey]) === id,
  ) || null;
}
function matchingFact(resolved: Record<string, ResolvedEvidenceFact>, field: string, scope: Record<string, unknown>) {
  const target = JSON.stringify(Object.keys(scope).sort().reduce((out, key) => ({ ...out, [key]: scope[key] }), {}));
  return latestFacts(resolved, field).find((item) => {
    const picked = Object.keys(scope).sort().reduce((out, key) => ({ ...out, [key]: item.scope[key] }), {} as Record<string, unknown>);
    return JSON.stringify(picked) === target;
  }) || null;
}
function numericFact(resolved: Record<string, ResolvedEvidenceFact>, field: string) {
  const fact = latestFact(resolved, field);
  if (!fact) return null;
  const number = Number(fact.value);
  return Number.isFinite(number) ? { fact, value: number } : null;
}
function checkStatus(fact: ResolvedEvidenceFact | null) {
  return text(valueObject(fact?.value).status).toLowerCase();
}
function evidenceIds(...facts: Array<ResolvedEvidenceFact | null | undefined>) {
  return unique(facts.flatMap((fact) => {
    if (!fact) return [];
    const nested = valueObject(fact.value).evidenceClaimIds;
    return [fact.claimId, ...(Array.isArray(nested) ? nested.map(String) : [])];
  }));
}
function evidenceProviders(...facts: Array<ResolvedEvidenceFact | null | undefined>) { return unique(facts.map((fact) => fact?.provider)); }
function averageConfidence(...facts: Array<ResolvedEvidenceFact | null | undefined>) {
  const values = facts.filter(Boolean).map((fact) => Number(fact!.confidence)).filter(Number.isFinite);
  return values.length ? clamp01(values.reduce((sum, value) => sum + value, 0) / values.length / 100) : 0;
}
function gapFromStage(stageFact: ResolvedEvidenceFact | null) {
  const score = Number(valueObject(stageFact?.value).score);
  return Number.isFinite(score) ? clamp01(1 - score / 100) : null;
}
function effortToEase(effort: number) { return clamp01(1 - effort); }

function roundMoney(value: number) {
  return Math.round(Math.max(0, value) * 100) / 100;
}

function periodDays(scope: Record<string, unknown>) {
  const start = Date.parse(text(scope.periodStart));
  const end = Date.parse(text(scope.periodEnd));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return Math.max(1, Math.round((end - start) / 86_400_000) + 1);
}

function queryCtrGrossProfitScenario(input: {
  impressions: ResolvedEvidenceFact;
  currentCtr: number;
  targetCtr: number;
  visitorToLead: { fact: ResolvedEvidenceFact; value: number } | null;
  leadToSale: { fact: ResolvedEvidenceFact; value: number } | null;
  grossProfitPerSale: { fact: ResolvedEvidenceFact; value: number } | null;
  currency: string;
}): { scenario: OpportunityEconomicScenario | null; facts: ResolvedEvidenceFact[] } {
  const facts = [input.visitorToLead?.fact, input.leadToSale?.fact, input.grossProfitPerSale?.fact]
    .filter((fact): fact is ResolvedEvidenceFact => Boolean(fact));
  if (!input.visitorToLead || !input.leadToSale || !input.grossProfitPerSale) {
    return { scenario: null, facts };
  }
  const days = periodDays(input.impressions.scope);
  if (!days || input.targetCtr <= input.currentCtr) return { scenario: null, facts };
  const additionalClicksAtTarget = Number(input.impressions.value) * (input.targetCtr - input.currentCtr);
  if (!Number.isFinite(additionalClicksAtTarget) || additionalClicksAtTarget <= 0) return { scenario: null, facts };
  const periodGrossProfit =
    additionalClicksAtTarget *
    input.visitorToLead.value *
    input.leadToSale.value *
    input.grossProfitPerSale.value;
  const monthlyEquivalent = periodGrossProfit * (30.4375 / days);
  if (!Number.isFinite(monthlyEquivalent) || monthlyEquivalent <= 0) return { scenario: null, facts };
  const high = roundMoney(monthlyEquivalent);
  return {
    facts,
    scenario: {
      low: 0,
      high,
      currency: input.currency,
      period: "monthly-equivalent",
      scenarioKind: "addressable-target-gap",
      formula: "impressions × (targetCTR − currentCTR) × visitorToLeadRate × leadToSaleRate × grossProfitPerSale × (30.4375 ÷ observedPeriodDays)",
      basis: `Addressable gross-profit scenario: ${input.currency} 0–${high.toLocaleString()} monthly-equivalent if the explicit CTR target is reached while the owner-reported funnel rates and gross profit per sale remain as supplied. Zero represents no attributable improvement. This is not a forecast or causal claim.`,
    },
  };
}

function applyRevenuePotentialFromEconomicScenarios(candidates: Candidate[]) {
  const quantified = candidates
    .map((item) => Number(item.expectedValue.high))
    .filter((value) => Number.isFinite(value) && value > 0);
  if (!quantified.length) return;
  const reference = Math.max(...quantified);
  if (!(reference > 0)) return;
  for (const item of candidates) {
    const high = Number(item.expectedValue.high);
    if (!Number.isFinite(high) || high <= 0) continue;
    item.components.revenuePotential = clamp01(high / reference);
  }
}

export function calculateEvidenceWeightedOpportunity(components: OpportunityComponentSet) {
  let weighted = 0;
  let availableWeight = 0;
  for (const [key, weight] of Object.entries(DIMENSION_WEIGHTS) as Array<[keyof typeof DIMENSION_WEIGHTS, number]>) {
    const raw = components[key];
    if (raw === null || raw === undefined || !Number.isFinite(Number(raw))) continue;
    weighted += weight * clamp01(Number(raw));
    availableWeight += weight;
  }
  const opportunity = availableWeight > 0 ? weighted / availableWeight : 0;
  const executionModifier = (0.55 + 0.45 * clamp01(components.ease)) * (1 - 0.50 * clamp01(components.risk));
  return {
    componentCoveragePercent: clamp100(availableWeight * 100),
    opportunityScore: clamp100(opportunity * 100),
    executionModifier: Math.round(executionModifier * 1000) / 1000,
    priorityScore: clamp100(opportunity * executionModifier * 100),
  };
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function stableId(prefix: string, value: unknown) {
  const body = JSON.stringify(value, Object.keys(value as Record<string, unknown>).sort());
  return `${prefix}_${(await sha256(body)).slice(0, 24)}`;
}

function candidate(input: {
  ruleOrder: number;
  ruleId: string;
  category: OpportunityCategory;
  title: string;
  objective: string;
  problem: string;
  reason: string;
  facts: Array<ResolvedEvidenceFact | null | undefined>;
  revenuePotential?: number | null;
  conversionImpact?: number | null;
  demandGap?: number | null;
  competitiveGap?: number | null;
  urgency: number;
  effort: number;
  risk: number;
  actionType: string;
  target: string;
  dependencies?: string[];
  reversible?: boolean;
  rollback?: Record<string, unknown>;
  approvalPolicy?: string;
  executionConnector?: string;
  implementation?: LockedActionImplementation;
  cost?: ActionCostContract;
  verificationPlan: Record<string, unknown>;
  measurementPlan?: ActionMeasurementPlan | Record<string, unknown>;
  blocked?: boolean;
  trigger: string;
  currency?: string;
  expectedValue?: OpportunityEconomicScenario;
}): Candidate {
  const confidence = averageConfidence(...input.facts);
  const rollback = input.rollback || {};
  const reversible = Boolean(input.reversible && Object.keys(rollback).length);
  return {
    ruleOrder: input.ruleOrder,
    ruleId: input.ruleId,
    category: input.category,
    title: input.title,
    objective: input.objective,
    problem: input.problem,
    reason: input.reason,
    evidenceClaimIds: evidenceIds(...input.facts),
    evidenceProviders: evidenceProviders(...input.facts),
    components: {
      revenuePotential: input.revenuePotential ?? null,
      conversionImpact: input.conversionImpact ?? null,
      demandGap: input.demandGap ?? null,
      competitiveGap: input.competitiveGap ?? null,
      urgency: clamp01(input.urgency),
      evidenceConfidence: confidence,
      ease: effortToEase(input.effort),
      risk: clamp01(input.risk),
    },
    expectedValue: input.expectedValue || {
      low: null,
      high: null,
      currency: input.currency || "EUR",
      period: "unknown",
      formula: "",
      scenarioKind: "unquantified",
      basis: "Not quantified. Growth OS does not attribute general economic headroom to a specific action without action-specific measured inputs and an explicit business target.",
    },
    action: {
      actionType: input.actionType,
      target: input.target,
      objective: input.objective,
      reason: input.reason,
      dependencies: input.dependencies || [],
      reversible,
      rollback,
      approvalPolicy: input.approvalPolicy || "human-approval-required-v9.27",
      executionConnector: input.executionConnector || "manual-operator",
      implementation: input.implementation || {
        schemaVersion: 1,
        kind: "manual-handoff",
      },
      cost: input.cost || {
        amount: null,
        currency: input.currency || "EUR",
        providerCost: null,
        basis: "Action-specific execution cost has not been established.",
      },
      verificationPlan: input.verificationPlan,
      measurementPlan: input.measurementPlan || {},
      blocked: input.blocked,
    },
    source: {
      compiler: "deterministic-opportunity-v3",
      policyVersion: "9.43",
      trigger: input.trigger,
      economicBoundary: "Priority components are deterministic rule/context signals. RevenuePotential is populated only from action-specific commercial scenarios built from measured evidence plus explicit owner economics/targets. Missing dimensions are excluded and weights are renormalized; no missing value is replaced with zero, an industry average or AI estimate.",
    },
  };
}

export async function compileDeterministicOpportunities(input: {
  business: Business;
  resolved: Record<string, ResolvedEvidenceFact>;
  generatedAt?: string;
}): Promise<StrategyCompilerBundle> {
  const generatedAt = input.generatedAt || new Date().toISOString();
  const resolved = input.resolved;
  const candidates: Candidate[] = [];
  const currency = text(latestFact(resolved, "economics.currency")?.value) || "EUR";

  const workflowFacts = latestFacts(resolved, "execution.workflow");
  const verificationFacts = latestFacts(resolved, "verification.receipt");
  const managedReleaseFacts = latestFacts(resolved, "managed-site.release.state");
  for (const workflowFact of workflowFacts) {
    const workflow = factValueRecord(workflowFact);
    if (text(workflow.actionType) !== "website.release.activate") continue;
    const workflowId = text(workflow.id || workflow.workflowId);
    const sourceActionId = text(workflow.actionId);
    const workflowState = text(workflow.state);
    if (!workflowId || !sourceActionId || workflowState === "rolled-back") continue;
    const actionSnapshot = valueObject(workflow.actionSnapshot);
    const sourceImplementation = valueObject(actionSnapshot.implementation);
    const rollbackContract = valueObject(actionSnapshot.rollback);
    const sourceReleaseId = text(sourceImplementation.releaseId);
    const targetReleaseId = text(rollbackContract.targetReleaseId);
    if (
      !Boolean(actionSnapshot.reversible) ||
      sourceImplementation.kind !== "managed-site-release-activation" ||
      text(rollbackContract.actionType) !== "website.release.rollback" ||
      text(rollbackContract.connectorId) !== "growth-os-managed-site" ||
      !sourceReleaseId ||
      !targetReleaseId ||
      sourceReleaseId === targetReleaseId
    ) {
      continue;
    }
    const completedRollback = managedReleaseFacts.some((fact) => {
      const release = factValueRecord(fact);
      return (
        text(release.status) === "active" &&
        text(release.rollbackOfReleaseId) === sourceReleaseId
      );
    });
    if (completedRollback) continue;

    const explicitRequest = workflowState === "rollback-requested";
    const failedReceipt = verificationFacts.find((fact) => {
      const receipt = factValueRecord(fact);
      if (
        text(receipt.workflowId) !== workflowId ||
        text(receipt.actionId) !== sourceActionId ||
        text(receipt.status) !== "failed"
      ) {
        return false;
      }
      const observed = valueObject(receipt.observedPostcondition);
      const observedSite = valueObject(observed.site);
      return text(observedSite.activeReleaseId) === sourceReleaseId;
    }) || null;
    if (!explicitRequest && !failedReceipt) continue;

    const sourceReleaseFact = factForValueId(
      resolved,
      "managed-site.release.state",
      "releaseId",
      sourceReleaseId,
    );
    const targetReleaseFact = factForValueId(
      resolved,
      "managed-site.release.state",
      "releaseId",
      targetReleaseId,
    );
    const sourceRelease = factValueRecord(sourceReleaseFact);
    const targetRelease = factValueRecord(targetReleaseFact);
    if (
      !sourceReleaseFact ||
      !targetReleaseFact ||
      text(sourceRelease.releaseId) !== sourceReleaseId ||
      text(targetRelease.releaseId) !== targetReleaseId ||
      text(sourceRelease.status) !== "active" ||
      !text(sourceRelease.managedSiteId) ||
      text(sourceRelease.managedSiteId) !== text(targetRelease.managedSiteId) ||
      !text(targetRelease.websiteRevisionId)
    ) {
      continue;
    }
    const triggerFact = explicitRequest ? workflowFact : failedReceipt;
    const triggerKind = explicitRequest
      ? "explicit-operator-intent"
      : "failed-independent-verification";
    const publicPath =
      text(sourceRelease.publicPath) ||
      text(targetRelease.publicPath) ||
      input.business.website ||
      input.business.name;
    candidates.push(candidate({
      ruleOrder: 1,
      ruleId: `managed-site.rollback:${workflowId}:${triggerKind}`,
      category: "operations",
      title: "Restore the previously active immutable website release",
      objective: "restore-the-exact-locked-managed-site-artifact",
      problem: explicitRequest
        ? `An owner/admin explicitly requested rollback of managed-site release ${sourceReleaseId}.`
        : `Independent verification failed after activation of managed-site release ${sourceReleaseId}, while the fresh observation still showed that exact release active.`,
      reason: "Rollback is compiled as a separate protected action so its source workflow, deployed release, restore target, connector, approval and verifier cannot be substituted by the executor or caller.",
      facts: [triggerFact, workflowFact, sourceReleaseFact, targetReleaseFact],
      urgency: 1,
      effort: 0.02,
      risk: 0.06,
      actionType: "website.release.rollback",
      target: publicPath,
      dependencies: [
        explicitRequest
          ? `execution.workflow:${workflowId}:rollback-requested`
          : `verification.receipt:${text(factValueRecord(failedReceipt).id || factValueRecord(failedReceipt).receiptId)}:failed`,
        `managed-site.release:${sourceReleaseId}:active`,
        `managed-site.release:${targetReleaseId}:restore-target`,
      ],
      reversible: false,
      rollback: {},
      approvalPolicy: "human-approval-required-v9.35",
      executionConnector: "growth-os-managed-site",
      implementation: {
        schemaVersion: 1,
        kind: "managed-site-release-rollback",
        sourceWorkflowId: workflowId,
        sourceActionId,
        sourceActionContractHash: text(workflow.actionContractHash),
        sourceReleaseId,
        targetReleaseId,
        targetWebsiteRevisionId: text(targetRelease.websiteRevisionId),
        trigger: triggerKind,
        verificationReceiptId: text(
          factValueRecord(failedReceipt).id ||
          factValueRecord(failedReceipt).receiptId,
        ),
        expectedPrecondition: "source release remains active or exact rollback is already applied idempotently",
      },
      cost: {
        amount: 0,
        currency,
        providerCost: 0,
        basis: "Growth OS restores an existing immutable managed-site artifact and invokes no metered external provider.",
      },
      verificationPlan: {
        method: "verify-managed-site-release-rollback",
        sourceWorkflowId: workflowId,
        sourceActionId,
        sourceReleaseId,
        targetReleaseId,
        targetWebsiteRevisionId: text(targetRelease.websiteRevisionId),
        immediate: "fresh managed-site state must point to a new active release using the exact target artifact, with rollback lineage equal to the locked source release",
        success: "active release uses target artifact; rollback_of_release_id equals sourceReleaseId; restored revision is deployed; source workflow lineage matches",
        delayed: "not applicable to a safety rollback",
        causality: "rollback verification proves restoration state only and makes no business-outcome claim",
      },
      measurementPlan: {},
      trigger: explicitRequest
        ? "execution.workflow = rollback-requested with an exact protected rollback contract"
        : "verification.receipt = failed AND fresh observed activeReleaseId equals the protected source release",
      currency,
    }));
    break;
  }

  const approvedManagedRelease = latestFacts(resolved, "managed-site.release.state")
    .find((item) => text(valueObject(item.value).status) === "approved") || null;
  if (approvedManagedRelease) {
    const release = valueObject(approvedManagedRelease.value);
    const releaseId = text(release.releaseId);
    const previousActiveReleaseId = text(release.previousActiveReleaseId);
    const publicPath = text(release.publicPath) || input.business.website || input.business.name;
    const rollback = previousActiveReleaseId
      ? {
          schemaVersion: 1,
          strategy: "restore-immutable-managed-site-release",
          connectorId: "growth-os-managed-site",
          actionType: "website.release.rollback",
          targetReleaseId: previousActiveReleaseId,
        }
      : {};
    candidates.push(candidate({
      ruleOrder: 5,
      ruleId: "managed-site.activate-approved-release",
      category: "operations",
      title: "Activate the approved immutable website release",
      objective: "deploy-an-exact-owner-approved-managed-site-release",
      problem: `Managed-site release ${Number(release.releaseNumber) || ""} is approved but is not the active public release.`,
      reason: "The exact immutable release has already passed managed-site checks and human review. Activation is now a bounded, idempotent connector action rather than a generic website-edit instruction.",
      facts: [approvedManagedRelease],
      urgency: 0.96,
      effort: 0.02,
      risk: previousActiveReleaseId ? 0.04 : 0.12,
      actionType: "website.release.activate",
      target: publicPath,
      dependencies: [`managed-site.release:${releaseId}:approved`],
      reversible: Boolean(previousActiveReleaseId),
      rollback,
      approvalPolicy: "human-approval-required-v9.34",
      executionConnector: "growth-os-managed-site",
      implementation: {
        schemaVersion: 1,
        kind: "managed-site-release-activation",
        releaseId,
        managedSiteId: text(release.managedSiteId),
        websiteRevisionId: text(release.websiteRevisionId),
        releaseNumber: Number(release.releaseNumber) || 0,
        expectedPrecondition: "approved",
        previousActiveReleaseId,
      },
      cost: {
        amount: 0,
        currency,
        providerCost: 0,
        basis: "Growth OS managed-site release activation uses an existing immutable artifact and does not invoke a metered external provider.",
      },
      verificationPlan: {
        method: "verify-managed-site-release-activation",
        releaseId,
        immediate: "fresh managed-site state must point to the exact release; release=active and revision=deployed",
        success: "active_release_id equals the locked releaseId and its immutable revision is deployed",
        delayed: "compare equal 14-day consented first-party analytics windows after implementation verification",
        causality: "report metric movement observed after activation; do not claim the release caused it without a controlled experiment",
      },
      measurementPlan: {
        schemaVersion: 1,
        method: "privacy-analytics-window-comparison",
        metricNames: ["page_view", "cta_click", "form_submit"],
        primaryMetric: "cta_click",
        baselineWindowDays: 14,
        outcomeWindowDays: 14,
        minimumObservedEvents: 1,
        source: "growth-os-consent-first-party-analytics",
        causality: "Metric movement is observed-after evidence only; no causal claim is permitted from this before/after window comparison.",
      },
      trigger: "managed-site.release.state = approved for an exact immutable release",
      currency,
    }));
  }

  const domain = latestFact(resolved, "identity.domain");
  const suggestion = latestFact(resolved, "identity.domainSuggestion");
  const domainStatus = latestFact(resolved, "identity.domainStatus");
  if (!domain && suggestion) {
    candidates.push(candidate({
      ruleOrder: 10, ruleId: "website.verify-suggested-domain", category: "seo",
      title: "Verify the likely company website", objective: "establish-a-confirmed-owned-web-property",
      problem: `Google produced a likely company website (${text(suggestion.value)}), but ownership is not verified.`,
      reason: "A suggested domain must not be treated as an owned website until the business confirms or Growth OS verifies the relationship.",
      facts: [suggestion, domainStatus], urgency: 0.75, effort: 0.12, risk: 0.08,
      actionType: "website.domain.verify", target: text(suggestion.value), reversible: true,
      verificationPlan: { method: "confirm-domain-ownership-and-rerun-acquisition", success: "identity.domain is supported/verified; identity.domainSuggestion is no longer used as ownership proof" },
      trigger: "identity.domain missing + identity.domainSuggestion observed", currency,
    }));
  } else if (!domain && text(domainStatus?.value) === "missing") {
    candidates.push(candidate({
      ruleOrder: 11, ruleId: "website.establish-owned-site", category: "conversion",
      title: "Establish an owned business website", objective: "create-an-owned-search-and-conversion-surface",
      problem: "The acquisition evidence explicitly records that no owned website was declared or found in the bounded website check.",
      reason: "Without a confirmed owned site, website SEO, structured entity control, first-party conversion paths and Search Console ownership cannot be established.",
      facts: [domainStatus], urgency: 0.95, effort: 0.65, risk: 0.20,
      actionType: "website.site.create", target: input.business.name, reversible: true,
      verificationPlan: { method: "publish-and-run-surgical-website-evidence", success: "HTTP 2xx, canonical owned domain, indexability observed, identity.domain confirmed" },
      trigger: "identity.domainStatus = missing", currency,
    }));
  }

  const technicalRules = [
    { field: "website.check.http-success", ruleId: "website.http", title: "Restore successful website delivery", urgency: 1, effort: 0.35, risk: 0.20, actionType: "website.technical.restore-http" },
    { field: "website.check.indexable", ruleId: "website.indexability", title: "Restore page indexability", urgency: 1, effort: 0.25, risk: 0.18, actionType: "website.technical.fix-indexability" },
    { field: "website.check.canonical-present", ruleId: "website.canonical", title: "Add the missing canonical declaration", urgency: 0.72, effort: 0.12, risk: 0.08, actionType: "website.page.add-canonical" },
    { field: "website.check.single-h1", ruleId: "website.h1", title: "Correct the page H1 structure", urgency: 0.58, effort: 0.12, risk: 0.08, actionType: "website.page.fix-h1" },
    { field: "website.check.meta-description-present", ruleId: "website.meta", title: "Add the missing meta description", urgency: 0.50, effort: 0.10, risk: 0.05, actionType: "website.page.update-meta" },
    { field: "website.check.mobile-viewport", ruleId: "website.mobile-viewport", title: "Restore the mobile viewport declaration", urgency: 0.78, effort: 0.08, risk: 0.06, actionType: "website.technical.fix-viewport" },
  ];
  for (const rule of technicalRules) {
    for (const fact of latestFacts(resolved, rule.field).filter((item) => checkStatus(item) === "fail")) {
      const url = text(fact.scope.url) || text(latestFact(resolved, "website.finalUrl")?.value) || input.business.website;
      candidates.push(candidate({
        ruleOrder: 20 + technicalRules.indexOf(rule), ruleId: rule.ruleId, category: "seo",
        title: rule.title, objective: "remove-a-deterministic-website-blocker",
        problem: `${rule.field} is FAIL for ${url || "the observed page"}.`,
        reason: "This opportunity exists because a deterministic website rule failed on directly observed evidence; no AI judgement created the trigger.",
        facts: [fact], urgency: rule.urgency, effort: rule.effort, risk: rule.risk,
        actionType: rule.actionType, target: url || input.business.name, reversible: true,
        verificationPlan: { method: "rerun-surgical-website-evidence", rule: rule.field, success: "status = pass for the same scoped page" },
        trigger: `${rule.field} = fail`, currency,
      }));
    }
  }

  const entityRun = latestFact(resolved, "entity.consistency.run");
  const entityRunId = text(entityRun?.scope.runId);
  const entityIssues = Object.values(resolved)
    .filter((item) => item.field.startsWith("entity.consistency.") && item.field !== "entity.consistency.run")
    .filter((item) => !entityRunId || text(item.scope.runId) === entityRunId)
    .filter((item) => ["MISMATCH", "MISSING"].includes(text(valueObject(item.value).status).toUpperCase()));
  if (entityIssues.length) {
    const mismatch = entityIssues.filter((item) => text(valueObject(item.value).status).toUpperCase() === "MISMATCH").length;
    candidates.push(candidate({
      ruleOrder: 40, ruleId: "entity.resolve-consistency", category: "local",
      title: "Resolve business identity inconsistencies", objective: "align-maps-website-and-structured-identity",
      problem: `${entityIssues.length} deterministic entity comparison(s) are unresolved (${mismatch} mismatch, ${entityIssues.length - mismatch} missing).`,
      reason: "Maps, visible website identity and JSON-LD should not publish conflicting business facts. Each comparison retains its source claim IDs.",
      facts: [entityRun, ...entityIssues], urgency: mismatch ? 0.86 : 0.68, effort: 0.28, risk: 0.12,
      actionType: "website.entity.align", target: input.business.website || input.business.name, reversible: true,
      verificationPlan: { method: "rerun-entity-consistency", success: "target comparisons become MATCH or remain explicitly UNKNOWN; no unresolved MISMATCH for changed fields" },
      trigger: "latest entity consistency run contains MISMATCH/MISSING", currency,
    }));
  }

  const cwvFacts = latestFacts(resolved, "performance.field.coreWebVitals");
  const cwv = cwvFacts.find((item) => valueObject(item.value).passes === false) || null;
  if (cwv) {
    candidates.push(candidate({
      ruleOrder: 50, ruleId: "performance.core-web-vitals", category: "performance",
      title: "Fix failing real-user Core Web Vitals", objective: "improve-real-user-page-experience",
      problem: "The latest eligible CrUX field record has a complete LCP/INP/CLS assessment and does not pass all three good thresholds.",
      reason: "This trigger uses CrUX p75 field evidence only. Lighthouse TBT is not substituted for INP.",
      facts: [cwv], urgency: 0.74, effort: 0.55, risk: 0.20,
      actionType: "website.performance.optimize-cwv", target: text(cwv.scope.identifier) || input.business.website, reversible: true,
      verificationPlan: { method: "rerun-performance-evidence", immediate: "verify lab regression did not worsen", delayed: "observe a later eligible CrUX collection period; do not claim causality from a same-day lab change" },
      trigger: "performance.field.coreWebVitals.passes = false", currency,
    }));
  }

  const primaryConstraint = latestFact(resolved, "constraint.run");
  const primary = valueObject(primaryConstraint?.value).primaryBottleneck;
  const primaryObject = valueObject(primary);
  if (text(primaryObject.id)) {
    const stageId = text(primaryObject.id);
    const stageFact = latestFacts(resolved, `constraint.stage.${stageId}`)[0] || null;
    const map: Record<string, { title: string; objective: string; actionType: string; category: OpportunityCategory; effort: number; risk: number }> = {
      demand: { title: "Increase qualified demand into available capacity", objective: "increase-qualified-demand", actionType: "growth.demand.expand", category: "seo", effort: 0.50, risk: 0.18 },
      visibility: { title: "Close the measured organic visibility gap", objective: "improve-organic-visibility", actionType: "search.visibility.improve", category: "seo", effort: 0.45, risk: 0.14 },
      ctr: { title: "Close the measured organic CTR gap", objective: "improve-organic-ctr", actionType: "search.ctr.improve", category: "conversion", effort: 0.22, risk: 0.08 },
      conversion: { title: "Improve visitor-to-lead conversion", objective: "improve-website-conversion", actionType: "website.conversion.improve", category: "conversion", effort: 0.40, risk: 0.16 },
      "lead-handling": { title: "Improve lead handling against the declared target", objective: "improve-lead-handling", actionType: "operations.lead-handling.improve", category: "operations", effort: 0.38, risk: 0.16 },
      sales: { title: "Improve lead-to-sale performance", objective: "improve-sales-conversion", actionType: "sales.process.improve", category: "conversion", effort: 0.45, risk: 0.20 },
      capacity: { title: "Protect capacity before increasing lead volume", objective: "protect-capacity-and-lead-quality", actionType: "operations.capacity.protect", category: "operations", effort: 0.35, risk: 0.10 },
      retention: { title: "Improve repeat-purchase retention", objective: "improve-retention", actionType: "retention.improve", category: "retention", effort: 0.45, risk: 0.16 },
    };
    const config = map[stageId];
    if (config && stageFact) {
      candidates.push(candidate({
        ruleOrder: 60, ruleId: `constraint.${stageId}`, category: config.category,
        title: config.title, objective: config.objective,
        problem: `${text(primaryObject.label) || stageId} is the lowest sufficiently evidenced constraint stage at ${Number(primaryObject.score).toFixed(1)}/100.`,
        reason: "The constraint engine names a primary bottleneck only when at least 3 of 8 stages are sufficiently evidenced. This is target/headroom comparison, not a causal diagnosis.",
        facts: [primaryConstraint, stageFact], demandGap: gapFromStage(stageFact), urgency: clamp01(gapFromStage(stageFact) ?? 0.5), effort: config.effort, risk: config.risk,
        actionType: config.actionType, target: stageId, reversible: true,
        verificationPlan: { method: "refresh-first-party-business-metrics-and-recalculate-constraints", success: "stage score improves against the same explicit target/headroom definition", causality: "report improvement observed after action; do not claim causality without experiment design" },
        trigger: `constraint.run.primaryBottleneck = ${stageId}`, currency,
      }));
    }
  }

  const ownerTargetPosition = numericFact(resolved, "economics.target.organicAveragePosition");
  const ownerTargetCtr = numericFact(resolved, "economics.target.organicCtr");
  const visitorToLead = numericFact(resolved, "economics.visitorToLeadRate");
  const leadToSale = numericFact(resolved, "economics.leadToSaleRate");
  const grossProfitPerSale = numericFact(resolved, "economics.grossProfitPerSale");
  const queryPageImpressions = latestFacts(resolved, "search.queryPage.impressions")
    .filter((item) => Number(item.value) > 0)
    .sort((a, b) => Number(b.value) - Number(a.value));

  if (ownerTargetPosition) {
    let added = 0;
    for (const impressions of queryPageImpressions) {
      if (added >= 3) break;
      const position = matchingFact(resolved, "search.queryPage.averagePosition", impressions.scope);
      const current = Number(position?.value);
      if (!position || !Number.isFinite(current) || current <= ownerTargetPosition.value) continue;
      const query = text(impressions.scope.query);
      const page = text(impressions.scope.page);
      const gap = clamp01(1 - ownerTargetPosition.value / current);
      candidates.push(candidate({
        ruleOrder: 70 + added, ruleId: `search.query-position:${query}:${page}`, category: "seo",
        title: `Improve visibility for “${query}”`, objective: "close-observed-query-position-gap",
        problem: `Search Console observed ${Number(impressions.value).toLocaleString()} impression(s) for this query/page in the stored period at average position ${current.toFixed(1)}, below the explicit target ${ownerTargetPosition.value.toFixed(1)}.`,
        reason: "This opportunity uses Google first-party query/page evidence plus the explicit business target. Absence from a bounded detail set is never treated as zero.",
        facts: [impressions, position, ownerTargetPosition.fact], demandGap: gap, urgency: Math.max(0.45, gap), effort: 0.35, risk: 0.10,
        actionType: "website.page.optimize-search-intent", target: page,
        verificationPlan: { method: "rerun-search-console-after-defined-window", query, page, success: "observe later average position against the same explicit target", causality: "do not claim the page edit caused movement without experiment controls" },
        trigger: "GSC query/page impressions > 0 AND averagePosition worse than owner target", currency,
      }));
      added += 1;
    }
  }

  if (ownerTargetCtr) {
    let added = 0;
    for (const impressions of queryPageImpressions) {
      if (added >= 3) break;
      const ctr = matchingFact(resolved, "search.queryPage.ctr", impressions.scope);
      const current = Number(ctr?.value);
      if (!ctr || !Number.isFinite(current) || current >= ownerTargetCtr.value) continue;
      const query = text(impressions.scope.query);
      const page = text(impressions.scope.page);
      const gap = clamp01(1 - current / ownerTargetCtr.value);
      const economicScenario = queryCtrGrossProfitScenario({
        impressions,
        currentCtr: current,
        targetCtr: ownerTargetCtr.value,
        visitorToLead,
        leadToSale,
        grossProfitPerSale,
        currency,
      });
      candidates.push(candidate({
        ruleOrder: 80 + added, ruleId: `search.query-ctr:${query}:${page}`, category: "conversion",
        title: `Improve organic CTR for “${query}”`, objective: "close-observed-query-ctr-gap",
        problem: `Search Console observed ${Number(impressions.value).toLocaleString()} impression(s) for this query/page with CTR ${(current * 100).toFixed(2)}%, below the explicit ${(ownerTargetCtr.value * 100).toFixed(2)}% target.`,
        reason: economicScenario.scenario
          ? "The trigger is Google first-party query/page CTR compared with the owner-defined target. The commercial scenario uses only this measured impression/CTR gap plus owner-reported visitor→lead, lead→sale and gross-profit inputs; no generic CTR or revenue benchmark is inserted."
          : "The trigger is Google first-party query/page CTR compared with the owner-defined target; no generic CTR benchmark is inserted. Commercial value remains unknown until visitor→lead, lead→sale and gross-profit-per-sale inputs are supplied.",
        facts: [impressions, ctr, ownerTargetCtr.fact, ...economicScenario.facts], conversionImpact: gap, urgency: Math.max(0.45, gap), effort: 0.18, risk: 0.06,
        expectedValue: economicScenario.scenario || undefined,
        actionType: "search.snippet.optimize", target: page,
        verificationPlan: { method: "rerun-search-console-after-defined-window", query, page, success: "compare later CTR to the same explicit target with impressions retained", causality: "report association after deployment, not causal uplift, unless experiment design supports it" },
        measurementPlan: {
          schemaVersion: 1,
          method: "search-console-query-page-window-comparison",
          metricNames: ["search.queryPage.ctr", "search.queryPage.clicks", "search.queryPage.impressions"],
          primaryMetric: "search.queryPage.ctr",
          baselineWindowDays: periodDays(impressions.scope) || 28,
          outcomeWindowDays: periodDays(impressions.scope) || 28,
          minimumObservedEvents: Math.max(1, Math.round(Number(impressions.value))),
          source: "google-search-console",
          causality: "Observed-after comparison only. A causal claim requires a separately locked experiment design.",
        },
        trigger: "GSC query/page impressions > 0 AND CTR below owner target", currency,
      }));
      added += 1;
    }
  }

  applyRevenuePotentialFromEconomicScenarios(candidates);

  const compiled: Array<CompiledOpportunity & { ruleOrder: number }> = [];
  for (const item of candidates) {
    if (!item.evidenceClaimIds.length || item.components.evidenceConfidence <= 0) continue;
    const score = calculateEvidenceWeightedOpportunity(item.components);
    const signature = { businessId: input.business.id, ruleId: item.ruleId, target: item.action.target, evidenceClaimIds: [...item.evidenceClaimIds].sort() };
    const opportunityId = await stableId("opp", signature);
    const actionId = await stableId("act", { opportunityId, actionType: item.action.actionType, target: item.action.target });
    compiled.push({
      ...item,
      ...score,
      id: opportunityId,
      ruleOrder: item.ruleOrder,
      action: {
        ...item.action,
        id: actionId,
        evidenceClaimIds: item.evidenceClaimIds,
        confidence: clamp100(item.components.evidenceConfidence * 100),
        risk: clamp01(item.components.risk),
        effort: clamp01(1 - item.components.ease),
        idempotencyKey: `${input.business.id}:${item.action.actionType}:${item.action.target}:${opportunityId}`,
        status: item.action.blocked ? "blocked" : "ready",
      },
    });
  }

  compiled.sort((a, b) => b.priorityScore - a.priorityScore || b.components.evidenceConfidence - a.components.evidenceConfidence || a.components.risk - b.components.risk || a.ruleOrder - b.ruleOrder || a.id.localeCompare(b.id));
  const opportunities = compiled.map(({ ruleOrder: _ruleOrder, ...item }) => item);
  const next = opportunities.find((item) => item.action.status === "ready" && item.components.evidenceConfidence >= 0.60) || null;
  const allEvidenceIds = unique(opportunities.flatMap((item) => item.evidenceClaimIds));
  const missingEvidence: string[] = [];
  if (!next) {
    if (!domain && !domainStatus) missingEvidence.push("Fresh acquisition evidence stating whether an owned website is confirmed, suggested or missing.");
    if (domain && !latestFact(resolved, "website.check.http-success")) missingEvidence.push("Surgical website evidence for the confirmed domain.");
    if (!latestFact(resolved, "constraint.run")) missingEvidence.push("Business economics + constraint run; unknown commercial inputs may remain blank.");
    if (!latestFact(resolved, "search.console.property")) missingEvidence.push("Owner-authorized Search Console evidence if query/page visibility or CTR should be prioritized.");
    if (domain && !latestFact(resolved, "entity.consistency.run")) missingEvidence.push("Deterministic entity-consistency run for Maps ↔ website ↔ JSON-LD.");
    if (domain && !latestFact(resolved, "performance.lab.status") && !latestFact(resolved, "performance.field.status")) missingEvidence.push("Performance evidence only if performance is a decision candidate; missing CrUX must remain unknown.");
    if (!missingEvidence.length) missingEvidence.push("More canonical evidence is required before any current rule can produce a confidence-qualified action.");
  }
  const runId = await stableId("strategy_run", { businessId: input.business.id, evidenceClaimIds: [...allEvidenceIds].sort(), opportunityIds: opportunities.map((item) => item.id).sort(), missingEvidence });

  return {
    schemaVersion: "1.0",
    runId,
    businessId: input.business.id,
    generatedAt,
    opportunities,
    nextBestAction: next?.action || null,
    nextBestOpportunityId: next?.id || null,
    evidenceClaimIds: allEvidenceIds,
    missingEvidence,
    boundary: "Deterministic v9.43 compiler. An opportunity exists only because an explicit rule matched canonical evidence. AI is not a trigger. Missing score dimensions are excluded and the published component coverage shows what was actually available. RevenuePotential is populated only when an action-specific commercial scenario can be calculated from measured evidence, explicit owner targets and owner-reported economics; the scenario remains non-causal and non-guaranteed.",
    legacyBoundary: "Legacy findings/tasks/strategy/campaign rows remain for compatibility but are not the canonical authority for Next Best Action.",
  };
}

export function strategyCompilerClaims(bundle: StrategyCompilerBundle): CanonicalEvidenceInput[] {
  const claims: CanonicalEvidenceInput[] = bundle.opportunities.map((item) => ({
    field: "strategy.opportunity",
    value: {
      id: item.id,
      ruleId: item.ruleId,
      category: item.category,
      title: item.title,
      objective: item.objective,
      problem: item.problem,
      reason: item.reason,
      evidenceProviders: item.evidenceProviders,
      components: item.components,
      componentCoveragePercent: item.componentCoveragePercent,
      opportunityScore: item.opportunityScore,
      executionModifier: item.executionModifier,
      priorityScore: item.priorityScore,
      expectedValue: item.expectedValue,
      action: item.action,
      source: item.source,
    },
    provenance: "calculated",
    qualityState: "supported",
    provider: "growth-os-strategy-compiler",
    observedAt: bundle.generatedAt,
    evidenceIds: item.evidenceClaimIds,
    scope: { runId: bundle.runId, opportunityId: item.id, ruleId: item.ruleId },
    confidenceComponents: { coverage: item.componentCoveragePercent / 100, agreement: 1, entityMatch: 1, recency: 1 },
    note: item.source.economicBoundary,
  }));
  claims.push({
    field: "strategy.nextBestAction",
    value: bundle.nextBestAction ? {
      opportunityId: bundle.nextBestOpportunityId,
      action: bundle.nextBestAction,
      boundary: bundle.boundary,
    } : { opportunityId: null, action: null, boundary: bundle.boundary },
    provenance: "calculated",
    qualityState: bundle.nextBestAction ? "supported" : "unknown",
    provider: "growth-os-strategy-compiler",
    observedAt: bundle.generatedAt,
    evidenceIds: bundle.nextBestAction?.evidenceClaimIds || bundle.evidenceClaimIds,
    scope: { runId: bundle.runId },
    note: bundle.boundary,
  });
  claims.push({
    field: "strategy.compiler.run",
    value: {
      schemaVersion: bundle.schemaVersion,
      opportunityCount: bundle.opportunities.length,
      nextBestOpportunityId: bundle.nextBestOpportunityId,
      nextBestActionId: bundle.nextBestAction?.id || null,
      boundary: bundle.boundary,
      legacyBoundary: bundle.legacyBoundary,
      missingEvidence: bundle.missingEvidence,
    },
    provenance: "calculated",
    qualityState: "supported",
    provider: "growth-os-strategy-compiler",
    observedAt: bundle.generatedAt,
    evidenceIds: bundle.evidenceClaimIds,
    scope: { runId: bundle.runId },
    note: bundle.boundary,
  });
  return claims;
}
