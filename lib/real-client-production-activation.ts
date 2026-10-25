import type {
  GrowthMetricKey,
  RealClientProductionActivation,
  RealClientProductionActivationGate,
  RealClientProductionActivationInput,
  RealClientProductionActivationStatus,
} from "./types";
import { realClientPrimaryOutcomeEventTypes } from "./real-client-closed-loop-certification.ts";

export const REAL_CLIENT_PRODUCTION_ACTIVATION_VERSION = "1.0" as const;
export const REAL_CLIENT_PRODUCTION_ACTIVATION_BOUNDARY =
  "Phase 9 is a production activation harness, not an execution engine. Arming locks one real managed client, one approved Growth Program, one fresh evidence/strategy state and one exact Phase 6 GrowthAction compilation to the currently certified production release. It never approves an action, authorizes Policy, starts a workflow, performs an external mutation, fabricates verification or outcome evidence, or treats SEO/GEO diagnostics as business outcomes.";

const encoder = new TextEncoder();
const hex = (buffer: ArrayBuffer) => Array.from(new Uint8Array(buffer)).map((byte) => byte.toString(16).padStart(2, "0")).join("");

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().filter((key) => record[key] !== undefined).map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`).join(",")}}`;
}

async function sha256(value: unknown) {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(stableJson(value))));
}

function gate(input: Omit<RealClientProductionActivationGate, "schemaVersion">): RealClientProductionActivationGate {
  return { schemaVersion: 1, ...input };
}

function ageDays(value: string | null | undefined, now: string) {
  const observed = Date.parse(String(value || ""));
  const current = Date.parse(now);
  if (!Number.isFinite(observed) || !Number.isFinite(current)) return null;
  return Math.max(0, (current - observed) / 86_400_000);
}

function isManualConnector(value: string) {
  return !value || /^(manual|manual-operator|none|human|internal|growth-os-managed-site)$/i.test(value.trim());
}

function statusFromGates(gates: RealClientProductionActivationGate[]): Exclude<RealClientProductionActivationStatus, "live" | "certified" | "drifted"> {
  const required = gates.filter((item) => item.required);
  if (required.some((item) => item.state === "failed")) return "failed";
  if (required.some((item) => item.state === "blocked")) return "blocked";
  if (required.some((item) => item.state === "waiting")) return "preparing";
  return "ready-to-arm";
}

function activationCriticalSnapshot(input: RealClientProductionActivationInput, primaryOutcomeEventTypes: string[]) {
  return {
    workspaceId: input.workspaceId,
    businessId: input.client.businessId,
    releaseVersion: input.production.releaseVersion,
    productionCertificationRunId: input.production.certificationRunId,
    program: input.program ? {
      programId: input.program.programId,
      status: input.program.status,
      authoritativeSourceCount: input.program.authoritativeSourceCount,
      unhashedAuthoritativeSourceCount: input.program.unhashedAuthoritativeSourceCount,
      sourceIds: [...input.program.sourceIds].sort(),
      primaryMetricKeys: [...input.primaryMetricKeys].sort(),
    } : null,
    evidence: {
      latestClaimIds: [...input.evidence.latestClaimIds].sort(),
      latestObservedAt: input.evidence.latestObservedAt,
    },
    strategy: input.strategy ? {
      compilerRunId: input.strategy.compilerRunId,
      opportunityId: input.strategy.opportunityId,
      actionId: input.strategy.actionId,
      createdAt: input.strategy.createdAt,
    } : null,
    programAction: input.programAction ? {
      compilationId: input.programAction.compilationId,
      commitmentId: input.programAction.commitmentId,
      opportunityId: input.programAction.opportunityId,
      compilerRunId: input.programAction.compilerRunId,
      actionId: input.programAction.actionId,
      actionContractHash: input.programAction.actionContractHash,
      executionWindow: input.programAction.executionWindow,
      requiredConnector: input.programAction.requiredConnector,
    } : null,
    policy: input.policy,
    mobile: { activeBusinessId: input.mobile.activeBusinessId },
    primaryOutcomeEventTypes: [...primaryOutcomeEventTypes].sort(),
    connector: {
      requiredConnector: input.connector.requiredConnector,
      providerId: input.connector.providerId,
      ready: input.connector.ready,
      status: input.connector.status,
    },
  };
}

export async function compileRealClientProductionActivation(input: RealClientProductionActivationInput): Promise<RealClientProductionActivation> {
  const staleAfterDays = Math.max(1, Number(input.staleAfterDays || 35));
  const primaryOutcomeEventTypes = realClientPrimaryOutcomeEventTypes(input.primaryMetricKeys);
  const evidenceAge = ageDays(input.evidence.latestObservedAt, input.compiledAt);
  const strategyAge = ageDays(input.strategy?.createdAt, input.compiledAt);
  const manualConnector = isManualConnector(input.connector.requiredConnector || input.programAction?.requiredConnector || "");
  const actionTraceMatches = Boolean(input.strategy && input.programAction
    && input.strategy.compilerRunId === input.programAction.compilerRunId
    && input.strategy.opportunityId === input.programAction.opportunityId
    && input.strategy.actionId === input.programAction.actionId);

  const gates: RealClientProductionActivationGate[] = [
    gate({
      key: "production-runtime",
      label: "Certified production runtime",
      required: true,
      state: input.production.passiveStatus === "blocked" || input.production.blockedChecks.length ? "blocked"
        : ["passed", "passed-with-warnings"].includes(input.production.certificationStatus) ? "passed" : "waiting",
      detail: input.production.passiveStatus === "blocked" || input.production.blockedChecks.length
        ? `Production runtime is blocked: ${input.production.blockedChecks.join(", ") || "passive launch checks failed"}.`
        : ["passed", "passed-with-warnings"].includes(input.production.certificationStatus)
          ? `Release ${input.production.releaseVersion} has a completed live infrastructure certification (${input.production.certificationStatus}).`
          : "Run and complete the live production certification probe before arming a real client.",
      evidenceIds: input.production.certificationRunId ? [input.production.certificationRunId] : [],
      observedAt: input.production.certificationCompletedAt,
    }),
    gate({
      key: "real-client",
      label: "Real managed client",
      required: true,
      state: input.client.isDemo ? "blocked" : input.client.lifecycleMode === "managed-client" ? "passed" : "blocked",
      detail: input.client.isDemo ? "Demo businesses cannot be armed for production live-client certification." : input.client.lifecycleMode === "managed-client" ? "The business is explicitly in managed-client lifecycle mode." : "Convert the business to managed-client lifecycle mode first.",
      evidenceIds: input.client.lifecycleRecordId ? [input.client.lifecycleRecordId] : [],
      observedAt: input.client.lifecycleUpdatedAt,
    }),
    gate({
      key: "mobile-business",
      label: "Phone active-business lock",
      required: true,
      state: input.mobile.activeBusinessId === input.client.businessId ? "passed" : "blocked",
      detail: input.mobile.activeBusinessId === input.client.businessId ? "Mobile Operator is pinned to the same business that will be armed." : "Select this exact managed business as the Mobile Operator active business before arming.",
      evidenceIds: input.mobile.activeBusinessId ? [input.mobile.activeBusinessId] : [],
      observedAt: input.mobile.updatedAt,
    }),
    gate({
      key: "program",
      label: "Active Growth Program",
      required: true,
      state: input.program?.status === "active" ? "passed" : "blocked",
      detail: input.program?.status === "active" ? `Growth Program ${input.program.programId} is active.` : "An active persisted Growth Program is required before live activation.",
      evidenceIds: input.program ? [input.program.programId] : [],
      observedAt: input.program?.updatedAt || null,
    }),
    gate({
      key: "source-provenance",
      label: "Approved source provenance",
      required: true,
      state: !input.program ? "blocked" : input.program.authoritativeSourceCount < 1 || input.program.unhashedAuthoritativeSourceCount > 0 ? "blocked" : "passed",
      detail: !input.program ? "Program source provenance cannot be checked without a Program." : input.program.authoritativeSourceCount < 1 ? "At least one contractual/client-approved/operator-approved Program source is required." : input.program.unhashedAuthoritativeSourceCount > 0 ? `${input.program.unhashedAuthoritativeSourceCount} authoritative Program source(s) are missing a deterministic hash.` : `${input.program.authoritativeSourceCount} authoritative Program source(s) are hash-bound.`,
      evidenceIds: input.program?.sourceIds || [],
      observedAt: input.program?.updatedAt || null,
    }),
    gate({
      key: "evidence-freshness",
      label: "Fresh canonical evidence baseline",
      required: true,
      state: input.evidence.totalClaims < 1 ? "blocked" : evidenceAge === null ? "blocked" : evidenceAge > staleAfterDays ? "blocked" : "passed",
      detail: input.evidence.totalClaims < 1 ? "No canonical business evidence is available." : evidenceAge === null ? "The latest canonical evidence timestamp is invalid or missing." : evidenceAge > staleAfterDays ? `Latest canonical evidence is ${evidenceAge.toFixed(1)} days old; refresh it before live activation.` : `${input.evidence.totalClaims} canonical claim(s) exist; latest evidence is ${evidenceAge.toFixed(1)} day(s) old.`,
      evidenceIds: input.evidence.latestClaimIds,
      observedAt: input.evidence.latestObservedAt,
    }),
    gate({
      key: "strategy",
      label: "Fresh evidence-informed decision",
      required: true,
      state: !input.strategy ? "waiting" : strategyAge === null ? "blocked" : strategyAge > staleAfterDays ? "blocked" : "passed",
      detail: !input.strategy ? "Compile the current evidence into a canonical opportunity and Next Best Action." : strategyAge === null ? "Strategy Compiler creation time is invalid." : strategyAge > staleAfterDays ? `Current Strategy Compiler decision is ${strategyAge.toFixed(1)} days old; recompile from current evidence.` : `Strategy run ${input.strategy.compilerRunId} is fresh and selected opportunity ${input.strategy.opportunityId}.`,
      evidenceIds: input.strategy ? [input.strategy.compilerRunId, input.strategy.opportunityId, input.strategy.actionId] : [],
      observedAt: input.strategy?.createdAt || null,
    }),
    gate({
      key: "program-action",
      label: "Exact Program-bound GrowthAction",
      required: true,
      state: !input.programAction ? "waiting" : input.programAction.state !== "compiled" ? (input.programAction.state === "ready-to-compile" ? "waiting" : "blocked") : !actionTraceMatches ? "failed" : input.programAction.executionWindow !== "now" ? "blocked" : "passed",
      detail: !input.programAction ? "Compile the current Program-scoped canonical GrowthAction first." : input.programAction.state === "ready-to-compile" ? "The exact current GrowthAction is eligible but has not yet been hash-locked by Phase 6." : input.programAction.state !== "compiled" ? (input.programAction.blocker || `Program action state is ${input.programAction.state}.`) : !actionTraceMatches ? "The Program action receipt no longer matches the current Strategy Compiler run/opportunity/action identity." : input.programAction.executionWindow !== "now" ? `The exact action is in '${input.programAction.executionWindow}', not the current 'now' execution window.` : `Compilation ${input.programAction.compilationId} locks action ${input.programAction.actionId} (${input.programAction.actionContractHash.slice(0, 12)}…).`,
      evidenceIds: input.programAction ? [input.programAction.compilationId, input.programAction.actionId, input.programAction.actionContractHash] : [],
      observedAt: input.programAction?.compiledAt || null,
    }),
    gate({
      key: "connector",
      label: "Exact execution connector readiness",
      required: true,
      state: manualConnector ? "passed" : input.connector.ready ? "passed" : "blocked",
      detail: manualConnector ? "The exact GrowthAction uses a governed manual/internal execution path; no external connector credential is required for activation." : input.connector.ready ? `${input.connector.requiredConnector} is connected for the selected business.` : `${input.connector.requiredConnector || "Required connector"} is not ready for the selected exact GrowthAction${input.connector.detail ? `: ${input.connector.detail}` : "."}`,
      evidenceIds: input.connector.connectionId ? [input.connector.connectionId] : [],
      observedAt: input.connector.updatedAt,
    }),
    gate({
      key: "policy",
      label: "Persisted autonomy / risk policy",
      required: true,
      state: input.policy.exists ? "passed" : "blocked",
      detail: input.policy.exists ? `Growth Policy exists at autonomy level ${input.policy.autonomyLevel}; arming still grants no execution authority.` : "Persist the client's Policy/autonomy/budget boundaries before live activation.",
      evidenceIds: input.policy.policyId ? [input.policy.policyId] : [],
      observedAt: input.policy.updatedAt,
    }),
    gate({
      key: "outcome-capture",
      label: "Primary business-outcome capture path",
      required: true,
      state: primaryOutcomeEventTypes.length ? "passed" : "blocked",
      detail: primaryOutcomeEventTypes.length ? `Primary business metrics map to durable outcome events: ${primaryOutcomeEventTypes.join(", ")}. Owner-reported outcomes remain distinguishable from first-party measured outcomes.` : "The Program primary metrics contain no supported business-outcome event. SEO/GEO diagnostics cannot be used to close the live loop.",
      evidenceIds: primaryOutcomeEventTypes,
      observedAt: input.compiledAt,
    }),
    gate({
      key: "phase8-certifier",
      label: "Closed-loop certifier available",
      required: true,
      state: input.closedLoop.status === "failed" ? "failed" : "passed",
      detail: input.closedLoop.status === "failed" ? "The existing Phase 8 trace is internally inconsistent and must be remediated before activation." : `Phase 8 certifier is available; current closed-loop status is ${input.closedLoop.status}.`,
      evidenceIds: input.closedLoop.traceHash ? [input.closedLoop.traceHash] : [],
      observedAt: input.closedLoop.compiledAt,
    }),
  ];

  const criticalSnapshot = activationCriticalSnapshot(input, primaryOutcomeEventTypes);
  const activationHash = await sha256(criticalSnapshot);
  const preflightStatus = statusFromGates(gates);
  const sessionContextMatches = Boolean(input.latestSession
    && input.latestSession.businessId === input.client.businessId
    && input.latestSession.programId === (input.program?.programId || "")
    && input.latestSession.releaseVersion === input.production.releaseVersion);
  const sessionMatches = Boolean(sessionContextMatches && input.latestSession?.activationHash === activationHash);

  let status: RealClientProductionActivationStatus = preflightStatus;
  if (input.latestSession) {
    if (input.closedLoop.status === "loop-closed" && sessionContextMatches) status = "certified";
    else if (!sessionMatches) status = "drifted";
    else if (preflightStatus === "failed") status = "failed";
    else if (preflightStatus === "blocked") status = "blocked";
    else status = "live";
  }

  const required = gates.filter((item) => item.required);
  const requiredPassed = required.filter((item) => item.state === "passed").length;
  const next = required.find((item) => item.state !== "passed") || null;
  const progressPercent = required.length ? Math.round((requiredPassed / required.length) * 100) : 0;

  return {
    schemaVersion: 1,
    engineVersion: REAL_CLIENT_PRODUCTION_ACTIVATION_VERSION,
    workspaceId: input.workspaceId,
    businessId: input.client.businessId,
    programId: input.program?.programId || "",
    releaseVersion: input.production.releaseVersion,
    status,
    preflightStatus,
    activationHash,
    requiredPassed,
    requiredTotal: required.length,
    progressPercent,
    nextGateKey: next?.key || null,
    nextGateLabel: next?.label || null,
    primaryMetricKeys: input.primaryMetricKeys,
    primaryOutcomeEventTypes,
    gates,
    latestSession: input.latestSession,
    closedLoopStatus: input.closedLoop.status,
    compiledAt: input.compiledAt,
    staleAfterDays,
    rules: {
      productionCertificationRequired: true,
      realManagedClientRequired: true,
      phoneBusinessMustMatch: true,
      approvedHashedProgramRequired: true,
      freshCanonicalEvidenceRequired: true,
      freshStrategyRequired: true,
      exactPhase6CompilationRequired: true,
      exactConnectorReadinessRequired: true,
      policyRequiredButNotGrantedByActivation: true,
      primaryBusinessOutcomePathRequired: true,
      seoDiagnosticsCannotCloseActivation: true,
      activationCannotApproveOrExecute: true,
      activationDriftRequiresRearm: true,
    },
    boundary: REAL_CLIENT_PRODUCTION_ACTIVATION_BOUNDARY,
  };
}

export function assertRealClientProductionActivationSafety(value: RealClientProductionActivation) {
  if (!value.rules.productionCertificationRequired || !value.rules.exactPhase6CompilationRequired || !value.rules.activationCannotApproveOrExecute) throw new Error("Phase 9 activation safety rules are incomplete.");
  if (!value.rules.seoDiagnosticsCannotCloseActivation || !value.rules.policyRequiredButNotGrantedByActivation) throw new Error("Phase 9 business-outcome / Policy boundary is incomplete.");
  if (value.status === "certified" && value.closedLoopStatus !== "loop-closed") throw new Error("Production activation cannot become certified before Phase 8 closes the real-client loop.");
  if (value.status === "live" && !value.latestSession) throw new Error("A live production client must have an immutable activation session.");
  return value;
}
