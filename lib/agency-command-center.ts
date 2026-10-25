import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  activityEvents,
  agencyAttentionStates,
  agencyBatchItems,
  agencyBatches,
  agencyOrderRequests,
  agencyProposals,
  businessEconomicsProfiles,
  businessLifecycleProfiles,
  businesses,
  executionWorkflows,
  growthActions,
  growthOpportunities,
  growthPolicies,
  hostedMobileProspects,
  metrics,
  monitoringProfiles,
  monitoringRuns,
  policyAuthorizationRuns,
  providerConnections,
  providerMeasurements,
  scans,
  strategyCompilerRuns,
  verificationReceipts,
  workspaces,
} from "@/db/schema";
import {
  assertRequestPermission,
  workspaceAccessFromRequest,
} from "./access";
import {
  agencyAttentionKey,
  agencyAttentionPriority,
  agencyAttentionSeverity,
  compareAgencyAttentionItems,
  isAgencyAttentionDue,
  isAgencyAttentionSnoozed,
  AGENCY_ATTENTION_ENGINE_VERSION,
  type AgencyAttentionItem,
  type AgencyAttentionKind,
} from "./agency-attention-queue";
import {
  AGENCY_BATCH_OPERATIONS,
  AGENCY_BATCH_OPERATION_CATALOG,
  AGENCY_GOD_MODE_VERSION,
  AGENCY_PORTFOLIO_FILTERS,
  agencyBatchRetryDelaySeconds,
  buildAgencyPortfolioFlags,
  calculateAgencyHealth,
  compareAgencyMarketplaceRows,
  normalizeAgencyExpectedValue,
  type AgencyBatchOperation,
  type AgencyPortfolioFilter,
} from "./agency-command-center-contract";
import {
  compileNextBestAction,
  enqueueCurrentActionWorkflow,
  ensureWorkspaceIdentity,
  evaluateCurrentActionPolicy,
  runBusinessMonitoringCycleIfDue,
} from "./product-data";
import { sha256Hex } from "./public-api-contract";
import { actorFromRequest } from "./runtime";
import { enqueueWebhookEventFromActivity } from "./webhook-delivery";
import {
  hashLockedObject,
  lockedActionContractFromRow,
} from "./ai-strategy-augmentation";

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
const terminalBatchStatuses = new Set([
  "completed",
  "completed-with-errors",
  "cancelled",
]);
const activeWorkflowStates = new Set(["queued", "running", "waiting-human"]);

function jsonRecord(value: string | null | undefined) {
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function jsonList(value: string | null | undefined) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function latestByBusiness<T extends { businessId: string }>(rows: T[]) {
  const output = new Map<string, T>();
  for (const row of rows) {
    if (!output.has(row.businessId)) output.set(row.businessId, row);
  }
  return output;
}

function serializeBatchItem(
  row: typeof agencyBatchItems.$inferSelect,
  businessName = "",
) {
  return {
    id: row.id,
    batchId: row.batchId,
    businessId: row.businessId,
    businessName,
    operation: row.operation,
    status: row.status,
    attemptCount: row.attemptCount,
    maxAttempts: row.maxAttempts,
    nextAttemptAt: row.nextAttemptAt,
    result: jsonRecord(row.resultJson),
    lastError: row.lastError,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function serializeBatch(
  row: typeof agencyBatches.$inferSelect,
  items: Array<ReturnType<typeof serializeBatchItem>> = [],
) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    operation: row.operation as AgencyBatchOperation,
    operationLabel:
      AGENCY_BATCH_OPERATION_CATALOG[row.operation as AgencyBatchOperation]
        ?.label || row.operation,
    status: row.status,
    itemCount: row.itemCount,
    succeededCount: row.succeededCount,
    skippedCount: row.skippedCount,
    failedCount: row.failedCount,
    cancelledCount: row.cancelledCount,
    requestedBy: row.requestedBy,
    note: row.note,
    completedAt: row.completedAt,
    cancelledAt: row.cancelledAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    items,
  };
}

async function emitAgencyActivity(input: {
  workspaceId: string;
  businessId?: string | null;
  actor: string;
  action: string;
  detail: string;
}) {
  await getDb().insert(activityEvents).values({
    id: id("evt"),
    workspaceId: input.workspaceId,
    businessId: input.businessId || null,
    actor: input.actor,
    action: input.action,
    detail: input.detail.slice(0, 1_000),
  });
  await enqueueWebhookEventFromActivity(input).catch(() => undefined);
}

async function workspaceBusinessesForRequest(request: Request) {
  const access = await assertRequestPermission(request, "read");
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const rows = await getDb()
    .select()
    .from(businesses)
    .where(eq(businesses.workspaceId, workspace.id))
    .orderBy(desc(businesses.updatedAt));
  const allowed =
    access.businessIds === null ? rows : rows.filter((row) => access.businessIds!.includes(row.id));
  return { access, workspace, businesses: allowed };
}

export async function getAgencyCommandCenter(request: Request) {
  await ensureRuntimeSchema();
  const { access, workspace, businesses: businessRows } =
    await workspaceBusinessesForRequest(request);
  const businessIds = businessRows.map((business) => business.id);
  const scoped = <T>(query: Promise<T[]>) =>
    businessIds.length ? query : Promise.resolve([] as T[]);
  const [
    compilerRows,
    policyRows,
    authorizationRows,
    workflowRows,
    receiptRows,
    monitoringProfileRows,
    monitoringRunRows,
    connectionRows,
    scanRows,
    metricRows,
    providerMeasurementRows,
    economicsRows,
    lifecycleRows,
    proposalRows,
    batchRows,
  ] = await Promise.all([
    scoped(
      getDb()
        .select()
        .from(strategyCompilerRuns)
        .where(inArray(strategyCompilerRuns.businessId, businessIds))
        .orderBy(desc(strategyCompilerRuns.updatedAt)),
    ),
    scoped(
      getDb()
        .select()
        .from(growthPolicies)
        .where(inArray(growthPolicies.businessId, businessIds))
        .orderBy(desc(growthPolicies.updatedAt)),
    ),
    scoped(
      getDb()
        .select()
        .from(policyAuthorizationRuns)
        .where(inArray(policyAuthorizationRuns.businessId, businessIds))
        .orderBy(desc(policyAuthorizationRuns.updatedAt)),
    ),
    scoped(
      getDb()
        .select()
        .from(executionWorkflows)
        .where(inArray(executionWorkflows.businessId, businessIds))
        .orderBy(desc(executionWorkflows.updatedAt)),
    ),
    scoped(
      getDb()
        .select()
        .from(verificationReceipts)
        .where(inArray(verificationReceipts.businessId, businessIds))
        .orderBy(desc(verificationReceipts.updatedAt)),
    ),
    scoped(
      getDb()
        .select()
        .from(monitoringProfiles)
        .where(inArray(monitoringProfiles.businessId, businessIds))
        .orderBy(desc(monitoringProfiles.updatedAt)),
    ),
    scoped(
      getDb()
        .select()
        .from(monitoringRuns)
        .where(inArray(monitoringRuns.businessId, businessIds))
        .orderBy(desc(monitoringRuns.updatedAt)),
    ),
    scoped(
      getDb()
        .select({
          businessId: providerConnections.businessId,
          providerId: providerConnections.providerId,
          status: providerConnections.status,
          updatedAt: providerConnections.updatedAt,
        })
        .from(providerConnections)
        .where(inArray(providerConnections.businessId, businessIds))
        .orderBy(desc(providerConnections.updatedAt)),
    ),
    scoped(
      getDb()
        .select()
        .from(scans)
        .where(inArray(scans.businessId, businessIds))
        .orderBy(desc(scans.createdAt)),
    ),
    scoped(
      getDb()
        .select({ businessId: metrics.businessId })
        .from(metrics)
        .where(inArray(metrics.businessId, businessIds)),
    ),
    scoped(
      getDb()
        .select({ businessId: providerMeasurements.businessId })
        .from(providerMeasurements)
        .where(inArray(providerMeasurements.businessId, businessIds)),
    ),
    scoped(
      getDb()
        .select()
        .from(businessEconomicsProfiles)
        .where(inArray(businessEconomicsProfiles.businessId, businessIds))
        .orderBy(desc(businessEconomicsProfiles.updatedAt)),
    ),
    scoped(
      getDb()
        .select()
        .from(businessLifecycleProfiles)
        .where(inArray(businessLifecycleProfiles.businessId, businessIds))
        .orderBy(desc(businessLifecycleProfiles.updatedAt)),
    ),
    scoped(
      getDb()
        .select()
        .from(agencyProposals)
        .where(inArray(agencyProposals.businessId, businessIds))
        .orderBy(desc(agencyProposals.updatedAt)),
    ),
    getDb()
      .select()
      .from(agencyBatches)
      .where(eq(agencyBatches.workspaceId, workspace.id))
      .orderBy(desc(agencyBatches.updatedAt))
      .limit(20),
  ]);

  const [hostedProspectRowsRaw, orderRequestRowsRaw, attentionStateRows] = await Promise.all([
    getDb()
      .select()
      .from(hostedMobileProspects)
      .where(eq(hostedMobileProspects.workspaceId, workspace.id))
      .orderBy(desc(hostedMobileProspects.updatedAt)),
    getDb()
      .select()
      .from(agencyOrderRequests)
      .where(eq(agencyOrderRequests.workspaceId, workspace.id))
      .orderBy(desc(agencyOrderRequests.updatedAt)),
    getDb()
      .select()
      .from(agencyAttentionStates)
      .where(eq(agencyAttentionStates.workspaceId, workspace.id))
      .orderBy(desc(agencyAttentionStates.updatedAt)),
  ]);

  const currentCompiler = latestByBusiness(compilerRows);
  const currentRunIds = Array.from(currentCompiler.values())
    .map((row) => row.id)
    .filter(Boolean);
  const [opportunityRows, actionRows] = currentRunIds.length
    ? await Promise.all([
        getDb()
          .select()
          .from(growthOpportunities)
          .where(inArray(growthOpportunities.compilerRunId, currentRunIds)),
        getDb()
          .select()
          .from(growthActions)
          .where(inArray(growthActions.compilerRunId, currentRunIds)),
      ])
    : [[], []];

  const businessNames = new Map(
    businessRows.map((business) => [business.id, business.name]),
  );
  const allowedBusinessIds = new Set(businessIds);
  const hostedProspectRows =
    access.businessIds === null
      ? hostedProspectRowsRaw
      : hostedProspectRowsRaw.filter(
          (row) => Boolean(row.businessId) && allowedBusinessIds.has(String(row.businessId)),
        );
  const orderRequestRows =
    access.businessIds === null
      ? orderRequestRowsRaw
      : orderRequestRowsRaw.filter(
          (row) => Boolean(row.linkedBusinessId) && allowedBusinessIds.has(String(row.linkedBusinessId)),
        );
  const attentionStateByKey = new Map(
    attentionStateRows.map((row) => [row.attentionKey, row]),
  );
  const visibleBatchRows =
    access.businessIds === null
      ? batchRows
      : batchRows.filter((batch) =>
          jsonList(batch.requestedBusinessIdsJson)
            .map(String)
            .every((businessId) => allowedBusinessIds.has(businessId)),
        );
  const batchIds = visibleBatchRows.map((batch) => batch.id);
  const batchItemRows = batchIds.length
    ? await getDb()
        .select()
        .from(agencyBatchItems)
        .where(inArray(agencyBatchItems.batchId, batchIds))
        .orderBy(asc(agencyBatchItems.createdAt))
    : [];
  const itemsByBatch = new Map<
    string,
    Array<ReturnType<typeof serializeBatchItem>>
  >();
  for (const item of batchItemRows) {
    const list = itemsByBatch.get(item.batchId) || [];
    list.push(serializeBatchItem(item, businessNames.get(item.businessId) || "Removed business"));
    itemsByBatch.set(item.batchId, list);
  }

  const currentPolicy = latestByBusiness(policyRows);
  const currentScan = latestByBusiness(scanRows);
  const currentMonitoringProfile = latestByBusiness(monitoringProfileRows);
  const currentMonitoringRun = latestByBusiness(monitoringRunRows);
  const currentEconomics = latestByBusiness(economicsRows);
  const currentLifecycle = latestByBusiness(lifecycleRows);
  const currentProposal = latestByBusiness(proposalRows);
  const measuredBusinesses = new Set(
    [...metricRows, ...providerMeasurementRows].map((row) => row.businessId),
  );
  const actionsById = new Map(actionRows.map((action) => [action.id, action]));
  const actionsByOpportunity = new Map(
    actionRows.map((action) => [action.opportunityId, action]),
  );
  const opportunitiesById = new Map(
    opportunityRows.map((opportunity) => [opportunity.id, opportunity]),
  );
  const actionContractHashes = new Map(
    await Promise.all(
      actionRows.map(async (action) => [
        action.id,
        await hashLockedObject(lockedActionContractFromRow(action)),
      ] as const),
    ),
  );

  const authorizationFor = (
    businessId: string,
    actionId: string,
    actionContractHash: string,
  ) =>
    authorizationRows.find(
      (row) =>
        row.businessId === businessId &&
        row.actionId === actionId &&
        row.actionContractHash === actionContractHash,
    ) || null;
  const workflowFor = (
    businessId: string,
    actionId: string,
    actionContractHash: string,
  ) =>
    workflowRows.find(
      (row) =>
        row.businessId === businessId &&
        row.actionId === actionId &&
        row.actionContractHash === actionContractHash,
    ) || null;

  const portfolio = businessRows.map((business) => {
    const compiler = currentCompiler.get(business.id) || null;
    const action = compiler?.nextBestActionId
      ? actionsById.get(compiler.nextBestActionId) || null
      : null;
    const opportunity = action
      ? opportunitiesById.get(action.opportunityId) || null
      : null;
    const policy = currentPolicy.get(business.id) || null;
    const actionContractHash = action
      ? actionContractHashes.get(action.id) || ""
      : "";
    const authorization = action
      ? authorizationFor(business.id, action.id, actionContractHash)
      : null;
    const workflow = action
      ? workflowFor(business.id, action.id, actionContractHash)
      : null;
    const receipt = workflow
      ? receiptRows.find((row) => row.workflowId === workflow.id) || null
      : null;
    const profile = currentMonitoringProfile.get(business.id) || null;
    const monitoring = currentMonitoringRun.get(business.id) || null;
    const scan = currentScan.get(business.id) || null;
    const economics = currentEconomics.get(business.id) || null;
    const lifecycle = currentLifecycle.get(business.id) || null;
    const proposal = currentProposal.get(business.id) || null;
    const expectedValue = normalizeAgencyExpectedValue(
      jsonRecord(action?.expectedValueJson || opportunity?.expectedValueJson),
    );
    const workflowAuthorization = jsonRecord(
      workflow?.authorizationSnapshotJson,
    );
    const gbpConnection = connectionRows.find(
      (row) =>
        row.businessId === business.id && row.providerId === "business-profile",
    );
    const dependencies = jsonList(action?.dependenciesJson);
    const flags = buildAgencyPortfolioFlags({
      expectedValue,
      priorityScore: opportunity?.priorityScore ?? null,
      confidence: action?.confidence ?? null,
      risk: action?.risk ?? null,
      effort: action?.effort ?? null,
      policyDecision: authorization?.decision || "not-evaluated",
      workflowState: workflow?.state || "not-queued",
      workflowAuthorizationDecision: String(workflowAuthorization.decision || ""),
      verificationStatus: receipt?.status || "not-requested",
      criticalRegressionCount: monitoring?.criticalCount || 0,
      hasWebsite: Boolean(business.website),
      gbpConnected: gbpConnection?.status === "connected",
      hasMeasurement: measuredBusinesses.has(business.id),
      actionBlocked: action?.status === "blocked" || dependencies.length > 0,
      waitingReason: workflow?.waitingReason || "",
      lifecycleMode: lifecycle?.mode || "unclassified",
      lifecycleStage: lifecycle?.stage || "new",
    });
    return {
      business: {
        id: business.id,
        name: business.name,
        category: business.category,
        city: business.city,
        country: business.country,
        website: business.website,
        status: business.status,
        updatedAt: business.updatedAt,
      },
      growthHealth: calculateAgencyHealth({
        hasBaseline: Boolean(scan),
        visibility: scan?.visibilityScore,
        website: scan?.websiteScore,
        local: scan?.localScore,
        authority: scan?.authorityScore,
        evidenceCoveragePercent: scan?.coveragePercent,
      }),
      opportunityScore: opportunity?.priorityScore ?? null,
      nextBestAction: action
        ? {
            id: action.id,
            opportunityId: action.opportunityId,
            title: opportunity?.title || action.objective,
            actionType: action.actionType,
            objective: action.objective,
            target: action.target,
            status: action.status,
            priorityScore: opportunity?.priorityScore ?? null,
            confidence: action.confidence,
            risk: action.risk,
            effort: action.effort,
            dependencies: dependencies.map(String),
            expectedValue,
          }
        : null,
      economics: {
        modeled: Boolean(economics),
        currency: economics?.currency || expectedValue.currency,
        provenance: economics?.provenance || "not-collected",
      },
      lifecycle: {
        mode: lifecycle?.mode || "unclassified",
        stage: lifecycle?.stage || "new",
        evidenceBoundary: lifecycle?.evidenceBoundary || "public-only",
        contactName: lifecycle?.contactName || "",
        nextAction: lifecycle?.nextAction || "",
        nextActionAt: lifecycle?.nextActionAt || null,
        convertedAt: lifecycle?.convertedAt || null,
      },
      proposal: proposal
        ? {
            id: proposal.id,
            proposalNumber: proposal.proposalNumber,
            status: proposal.status,
            validUntil: proposal.validUntil,
            snapshotHash: proposal.snapshotHash,
            updatedAt: proposal.updatedAt,
          }
        : null,
      autonomy: {
        level: policy?.autonomyLevel ?? null,
        decision: authorization?.decision || "not-evaluated",
        decisionAt: authorization?.updatedAt || null,
      },
      workflow: workflow
        ? {
            id: workflow.id,
            state: workflow.state,
            waitingReason: workflow.waitingReason,
            attemptCount: workflow.attemptCount,
            lastError: workflow.lastError,
            updatedAt: workflow.updatedAt,
          }
        : null,
      verification: receipt
        ? {
            id: receipt.id,
            status: receipt.status,
            checkedAt: receipt.checkedAt,
            updatedAt: receipt.updatedAt,
          }
        : null,
      monitoring: {
        enabled: profile?.enabled ?? false,
        nextRunAt: profile?.nextRunAt || null,
        lastRunAt: profile?.lastRunAt || null,
        latestStatus: monitoring?.status || "not-run",
        criticalCount: monitoring?.criticalCount || 0,
        regressionCount: monitoring?.regressionCount || 0,
      },
      connections: {
        googleBusinessProfile: gbpConnection?.status || "disconnected",
      },
      flags,
    };
  });

  portfolio.sort((left, right) => {
    const priority = (right.opportunityScore ?? -1) - (left.opportunityScore ?? -1);
    return priority || left.business.name.localeCompare(right.business.name);
  });

  const marketplace = opportunityRows
    .map((opportunity) => {
      const action = actionsByOpportunity.get(opportunity.id) || null;
      const compiler = currentCompiler.get(opportunity.businessId) || null;
      const expectedValue = normalizeAgencyExpectedValue(
        jsonRecord(opportunity.expectedValueJson),
      );
      return {
        id: opportunity.id,
        businessId: opportunity.businessId,
        businessName: businessNames.get(opportunity.businessId) || "Unknown business",
        category: opportunity.category,
        title: opportunity.title,
        objective: opportunity.objective,
        status: opportunity.status,
        priorityScore: opportunity.priorityScore,
        opportunityScore: opportunity.opportunityScore,
        evidenceCoveragePercent: opportunity.componentCoveragePercent,
        expectedValue,
        action: action
          ? {
              id: action.id,
              actionType: action.actionType,
              confidence: action.confidence,
              risk: action.risk,
              effort: action.effort,
              status: action.status,
            }
          : null,
        isNextBest: compiler?.nextBestOpportunityId === opportunity.id,
      };
    })
    .sort(compareAgencyMarketplaceRows);

  const addressableValueByCurrency: Record<
    string,
    { low: number; high: number; knownBusinesses: number }
  > = {};
  for (const item of portfolio) {
    const value = item.nextBestAction?.expectedValue;
    if (!value || (value.low === null && value.high === null)) continue;
    const current = addressableValueByCurrency[value.currency] || {
      low: 0,
      high: 0,
      knownBusinesses: 0,
    };
    current.low += value.low || 0;
    current.high += value.high || 0;
    current.knownBusinesses += 1;
    addressableValueByCurrency[value.currency] = current;
  }
  const filterCounts = Object.fromEntries(
    AGENCY_PORTFOLIO_FILTERS.map((filter) => [
      filter,
      filter === "all"
        ? portfolio.length
        : portfolio.filter((item) => item.flags.includes(filter)).length,
    ]),
  ) as Record<AgencyPortfolioFilter, number>;

  const generatedAt = now();
  const attentionItems: AgencyAttentionItem[] = [];
  const addAttention = (input: Omit<AgencyAttentionItem, "key" | "severity" | "priority" | "overdue" | "snoozedUntil" | "snoozeNote"> & { kind: AgencyAttentionKind; opportunityScore?: number | null }) => {
    const key = agencyAttentionKey(input.kind, input.sourceType, input.sourceId);
    const state = attentionStateByKey.get(key) || null;
    const snoozedUntil = state?.snoozedUntil || null;
    attentionItems.push({
      ...input,
      key,
      severity: agencyAttentionSeverity(input.kind),
      priority: agencyAttentionPriority({
        kind: input.kind,
        dueAt: input.dueAt,
        nowIso: generatedAt,
        opportunityScore: input.opportunityScore ?? null,
      }),
      overdue: isAgencyAttentionDue(input.dueAt, generatedAt),
      snoozedUntil,
      snoozeNote: state?.note || "",
    });
  };

  for (const item of portfolio) {
    const businessId = item.business.id;
    const businessName = item.business.name;
    const workflowState = item.workflow?.state || "";
    const verificationStatus = item.verification?.status || "";
    if (["failed", "dead-letter"].includes(workflowState)) {
      addAttention({
        kind: "workflow-failed",
        sourceType: "workflow",
        sourceId: `${item.workflow!.id}:${item.workflow!.updatedAt}`,
        businessId,
        businessName,
        prospectId: "",
        orderRequestId: "",
        title: `Execution ${workflowState}`,
        reason: item.workflow?.lastError || item.workflow?.waitingReason || "A durable execution workflow requires operator intervention.",
        suggestedAction: item.workflow?.waitingReason ? "Reconcile the external state, then resume or cancel the workflow." : "Inspect the failure receipt and retry only under the existing immutable authorization snapshot.",
        requiredPermission: "approve",
        dueAt: item.workflow?.updatedAt || null,
        sourceUpdatedAt: item.workflow?.updatedAt || item.business.updatedAt,
        target: "business",
      });
    } else if (["failed", "regressed"].includes(verificationStatus)) {
      addAttention({
        kind: "verification-failed",
        sourceType: "verification",
        sourceId: `${item.verification!.id}:${item.verification!.updatedAt}`,
        businessId,
        businessName,
        prospectId: "",
        orderRequestId: "",
        title: `Verification ${verificationStatus}`,
        reason: "The executed change did not produce a verified postcondition or later regressed.",
        suggestedAction: "Inspect the verification receipt before retrying, rolling back, or compiling a replacement action.",
        requiredPermission: "operate",
        dueAt: item.verification?.updatedAt || null,
        sourceUpdatedAt: item.verification?.updatedAt || item.business.updatedAt,
        target: "business",
      });
    }

    if (item.monitoring.criticalCount > 0 || item.monitoring.regressionCount > 0) {
      addAttention({
        kind: "monitoring-critical",
        sourceType: "monitoring",
        sourceId: `${businessId}:${item.monitoring.lastRunAt || item.monitoring.latestStatus}`,
        businessId,
        businessName,
        prospectId: "",
        orderRequestId: "",
        title: item.monitoring.criticalCount > 0 ? "Critical monitoring change" : "Business regression detected",
        reason: `${item.monitoring.criticalCount} critical and ${item.monitoring.regressionCount} regression signal(s) were recorded in the latest monitoring state.`,
        suggestedAction: "Review the changed evidence and the recompiled Next Best Action before intervening.",
        requiredPermission: "operate",
        dueAt: item.monitoring.lastRunAt || null,
        sourceUpdatedAt: item.monitoring.lastRunAt || item.business.updatedAt,
        target: "business",
      });
    }

    if (item.lifecycle.mode !== "managed-client" && (item.lifecycle.stage === "proposal-accepted" || item.proposal?.status === "accepted")) {
      addAttention({
        kind: "proposal-accepted",
        sourceType: "proposal",
        sourceId: item.proposal?.id || `${businessId}:accepted`,
        businessId,
        businessName,
        prospectId: "",
        orderRequestId: "",
        title: "Proposal accepted",
        reason: "The commercial proposal was accepted, but acceptance does not itself convert the prospect or authorize execution.",
        suggestedAction: item.lifecycle.mode === "managed-client" ? "Open the managed-client launch path and continue onboarding." : "Explicitly convert this prospect to a Managed Client, then begin governed onboarding.",
        requiredPermission: "approve",
        dueAt: item.proposal?.updatedAt || item.lifecycle.nextActionAt || null,
        sourceUpdatedAt: item.proposal?.updatedAt || item.business.updatedAt,
        target: "business",
      });
    }

    if (item.autonomy.decision === "approval-required") {
      addAttention({
        kind: "approval-required",
        sourceType: "business",
        sourceId: item.nextBestAction?.id || businessId,
        businessId,
        businessName,
        prospectId: "",
        orderRequestId: "",
        title: "Growth Action needs approval",
        reason: item.nextBestAction?.title || "The current deterministic action cannot execute until a human approves its exact immutable contract.",
        suggestedAction: "Review evidence, risk, expected value and connector contract; approve only the exact current action if acceptable.",
        requiredPermission: "approve",
        dueAt: item.lifecycle.nextActionAt || null,
        sourceUpdatedAt: item.autonomy.decisionAt || item.business.updatedAt,
        target: "business",
        opportunityScore: item.opportunityScore,
      });
    } else if (item.flags.includes("ready-to-queue")) {
      addAttention({
        kind: "ready-to-queue",
        sourceType: "business",
        sourceId: item.nextBestAction?.id || businessId,
        businessId,
        businessName,
        prospectId: "",
        orderRequestId: "",
        title: "Authorized action ready to queue",
        reason: item.nextBestAction?.title || "The current action has a valid authorization decision and is not yet queued.",
        suggestedAction: "Queue the durable workflow; connector execution and independent verification remain separate stages.",
        requiredPermission: "approve",
        dueAt: item.lifecycle.nextActionAt || null,
        sourceUpdatedAt: item.autonomy.decisionAt || item.business.updatedAt,
        target: "business",
        opportunityScore: item.opportunityScore,
      });
    }

    if ((item.nextBestAction?.status === "blocked" || item.autonomy.decision === "blocked" || workflowState === "waiting-human" || Boolean(item.workflow?.waitingReason)) && !["failed", "dead-letter"].includes(workflowState) && item.autonomy.decision !== "approval-required") {
      addAttention({
        kind: "client-blocked",
        sourceType: "business",
        sourceId: item.workflow?.id ? `${item.workflow.id}:${item.workflow.updatedAt}` : (item.nextBestAction?.id || businessId),
        businessId,
        businessName,
        prospectId: "",
        orderRequestId: "",
        title: "Business is waiting / blocked",
        reason: item.workflow?.waitingReason || "The current action is blocked by a dependency, policy rule, or required operator input.",
        suggestedAction: "Resolve the explicit blocker; do not bypass the underlying dependency or policy gate.",
        requiredPermission: "operate",
        dueAt: item.lifecycle.nextActionAt || null,
        sourceUpdatedAt: item.workflow?.updatedAt || item.business.updatedAt,
        target: "business",
      });
    }
  }

  const activeProspectStages = new Set(["new", "contacted", "follow-up", "proposal-draft", "proposal-sent"]);
  for (const prospect of hostedProspectRows) {
    if (prospect.doNotContact || ["won", "lost", "proposal-declined"].includes(prospect.stage)) continue;
    const linkedPortfolio = prospect.businessId ? portfolio.find((item) => item.business.id === prospect.businessId) : null;
    if (prospect.stage === "proposal-accepted" && linkedPortfolio?.lifecycle.stage !== "proposal-accepted") {
      addAttention({
        kind: "proposal-accepted",
        sourceType: "prospect",
        sourceId: prospect.id,
        businessId: prospect.businessId || "",
        businessName: prospect.name,
        prospectId: prospect.id,
        orderRequestId: "",
        title: "Accepted prospect ready to convert",
        reason: "The hosted prospect records an accepted proposal but still requires an explicit Managed Client conversion.",
        suggestedAction: "Open the phone prospect pipeline and convert the accepted prospect without creating a duplicate business.",
        requiredPermission: "approve",
        dueAt: prospect.followUpAt || prospect.updatedAt,
        sourceUpdatedAt: prospect.updatedAt,
        target: "prospect-queue",
      });
      continue;
    }
    if (activeProspectStages.has(prospect.stage) && prospect.followUpAt && isAgencyAttentionDue(prospect.followUpAt, generatedAt)) {
      addAttention({
        kind: "prospect-follow-up",
        sourceType: "prospect",
        sourceId: prospect.id,
        businessId: prospect.businessId || "",
        businessName: prospect.name,
        prospectId: prospect.id,
        orderRequestId: "",
        title: prospect.stage === "proposal-sent" ? "Proposal follow-up due" : "Prospect follow-up due",
        reason: prospect.nextAction || `The prospect follow-up became due at ${prospect.followUpAt}.`,
        suggestedAction: "Open the phone prospect queue, review the last outreach receipt, then contact or reschedule deliberately.",
        requiredPermission: "operate",
        dueAt: prospect.followUpAt,
        sourceUpdatedAt: prospect.updatedAt,
        target: "prospect-queue",
      });
      continue;
    }
    if (prospect.stage === "new" && !prospect.lastOutreachIntentAt && (prospect.opportunityScore || 0) >= 70) {
      addAttention({
        kind: "new-high-value-prospect",
        sourceType: "prospect",
        sourceId: prospect.id,
        businessId: prospect.businessId || "",
        businessName: prospect.name,
        prospectId: prospect.id,
        orderRequestId: "",
        title: "High-opportunity prospect not contacted",
        reason: `Scout opportunity score ${Math.round(prospect.opportunityScore || 0)}/100 with no recorded outreach intent.`,
        suggestedAction: "Review source-linked contacts and evidence-backed outreach copy, then choose one deliberate contact channel.",
        requiredPermission: "operate",
        dueAt: null,
        sourceUpdatedAt: prospect.updatedAt,
        target: "prospect-queue",
        opportunityScore: prospect.opportunityScore,
      });
    }
  }

  for (const order of orderRequestRows) {
    if (!["new", "reviewing", "received"].includes(order.status)) continue;
    addAttention({
      kind: "order-intake",
      sourceType: "order",
      sourceId: order.id,
      businessId: order.linkedBusinessId || "",
      businessName: order.businessName,
      prospectId: "",
      orderRequestId: order.id,
      title: order.linkedBusinessId ? "Client order needs qualification" : "New client order needs review",
      reason: `${order.publicReference} · ${order.goal || "growth request"}${order.linkedBusinessId ? " · Digital Twin linked" : " · not linked to a Digital Twin"}.`,
      suggestedAction: order.linkedBusinessId ? "Run deterministic service qualification and compile the proposal when prerequisites are complete." : "Review the intake and explicitly link the correct Digital Twin or create a new prospect; public intake never matches itself.",
      requiredPermission: "approve",
      dueAt: order.submittedAt,
      sourceUpdatedAt: order.updatedAt,
      target: "order-center",
    });
  }

  attentionItems.sort(compareAgencyAttentionItems);
  const activeAttention = attentionItems.filter((item) => !isAgencyAttentionSnoozed(item.snoozedUntil, generatedAt));
  const snoozedAttention = attentionItems.filter((item) => isAgencyAttentionSnoozed(item.snoozedUntil, generatedAt));
  const attentionSummary = {
    active: activeAttention.length,
    critical: activeAttention.filter((item) => item.severity === "critical").length,
    high: activeAttention.filter((item) => item.severity === "high").length,
    overdue: activeAttention.filter((item) => item.overdue).length,
    sales: activeAttention.filter((item) => ["proposal-accepted", "order-intake", "prospect-follow-up", "new-high-value-prospect"].includes(item.kind)).length,
    delivery: activeAttention.filter((item) => ["approval-required", "ready-to-queue", "client-blocked"].includes(item.kind)).length,
    failures: activeAttention.filter((item) => ["workflow-failed", "verification-failed", "monitoring-critical"].includes(item.kind)).length,
    snoozed: snoozedAttention.length,
  };

  return {
    engineVersion: AGENCY_GOD_MODE_VERSION,
    generatedAt,
    workspace: {
      id: workspace.id,
      name: workspace.name,
      role: access.role,
      memberEmail: access.memberEmail,
      businessScope: access.businessIds === null ? "all" : access.businessIds,
    },
    summary: {
      businessCount: portfolio.length,
      opportunityCount: marketplace.length,
      needsApproval: filterCounts["needs-approval"],
      readyToQueue: filterCounts["ready-to-queue"],
      activeWorkflows: portfolio.filter((item) =>
        activeWorkflowStates.has(item.workflow?.state || ""),
      ).length,
      failures: filterCounts.failed,
      prospects: filterCounts.prospect,
      managedClients: filterCounts["managed-client"],
      unclassifiedBusinesses: filterCounts.unclassified,
      acceptedProposals: filterCounts["proposal-accepted"],
      knownValueBusinessCount: Object.values(addressableValueByCurrency).reduce(
        (total, value) => total + value.knownBusinesses,
        0,
      ),
      addressableValueByCurrency,
    },
    filterCounts,
    portfolio,
    marketplace,
    attention: {
      engineVersion: AGENCY_ATTENTION_ENGINE_VERSION,
      summary: attentionSummary,
      items: activeAttention,
      snoozed: snoozedAttention,
      next: activeAttention[0] || null,
      boundary: "Attention items are deterministic projections of canonical prospect, proposal, order, policy, workflow, verification and monitoring state. Snooze hides an unresolved item temporarily but never changes, approves, retries, executes or resolves the underlying source.",
    },
    batches: visibleBatchRows.map((batch) =>
      serializeBatch(batch, itemsByBatch.get(batch.id) || []),
    ),
    batchOperations: AGENCY_BATCH_OPERATION_CATALOG,
    scoutConvergence: {
      version: "rc30-v1",
      operatorScopes: ["self", "agency"],
      activeScope: "workspace-agency",
      registeredBusinessCount: portfolio.length,
      concurrentGoogleTabs: 1,
      interBusinessCooldownSec: 120,
      maxActiveScoutJobs: 25,
      maxDailyGoogleQueries: 100,
      rawEvidenceSharing: false,
      derivedDossierDelivery: true,
      boundary: "Scout agency mode is a scope/scheduler layer above the same canonical per-business research jobs. Raw browser evidence never crosses business scope; derived dossiers/reports may be delivered to the registered client. One global Google worker is shared across all clients.",
    },
    boundary:
      "Agency God Mode v9.42 is a workspace-scoped projection, durable batch coordinator, explicit sales pipeline and governed order-intake surface. Public intake never matches a Digital Twin by itself; the command center never changes business access scope, invents economic value, treats proposal acceptance as execution permission, mass-approves actions, dispatches connectors, or treats workflow completion as independent verification.",
  };
}

function cleanAttentionKey(value: unknown) {
  const key = String(value || "").trim();
  if (!key || key.length > 420 || !key.startsWith(`${AGENCY_ATTENTION_ENGINE_VERSION}:`)) {
    throw new Error("Choose a current Agency Attention item.");
  }
  return key;
}

function cleanAttentionNote(value: unknown) {
  return String(value || "").trim().slice(0, 500);
}

export async function snoozeAgencyAttention(
  request: Request,
  input: { attentionKey?: unknown; snoozedUntil?: unknown; note?: unknown },
) {
  await ensureRuntimeSchema();
  const attentionKey = cleanAttentionKey(input.attentionKey);
  const state = await getAgencyCommandCenter(request);
  const item = [...state.attention.items, ...state.attention.snoozed].find(
    (entry) => entry.key === attentionKey,
  );
  if (!item) throw new Error("This attention item is resolved or outside your accessible scope.");
  const permission = item.requiredPermission === "approve" ? "approve" : "operate";
  const access = item.businessId
    ? await assertRequestPermission(request, permission, item.businessId)
    : await assertRequestPermission(request, permission);
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const snoozedUntil = String(input.snoozedUntil || "").trim();
  const untilMs = Date.parse(snoozedUntil);
  const nowMs = Date.now();
  if (!Number.isFinite(untilMs) || untilMs <= nowMs || untilMs > nowMs + 30 * 86_400_000) {
    throw new Error("Choose a snooze time between now and 30 days from now.");
  }
  const note = cleanAttentionNote(input.note);
  const actor = actorFromRequest(request);
  const timestamp = now();
  const existing = await getDb().query.agencyAttentionStates.findFirst({
    where: and(
      eq(agencyAttentionStates.workspaceId, workspace.id),
      eq(agencyAttentionStates.attentionKey, attentionKey),
    ),
  });
  if (existing) {
    await getDb().update(agencyAttentionStates).set({
      state: "snoozed",
      snoozedUntil: new Date(untilMs).toISOString(),
      note,
      updatedBy: actor,
      updatedAt: timestamp,
    }).where(eq(agencyAttentionStates.id, existing.id));
  } else {
    await getDb().insert(agencyAttentionStates).values({
      id: id("agency_attention"),
      workspaceId: workspace.id,
      attentionKey,
      state: "snoozed",
      snoozedUntil: new Date(untilMs).toISOString(),
      note,
      updatedBy: actor,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
  }
  await getDb().insert(activityEvents).values({
    id: id("activity"),
    workspaceId: workspace.id,
    businessId: item.businessId || null,
    actor,
    action: "agency-attention-snoozed",
    detail: `${item.title} snoozed until ${new Date(untilMs).toISOString()}${note ? ` · ${note}` : ""}`,
    createdAt: timestamp,
  });
  return { attentionKey, snoozedUntil: new Date(untilMs).toISOString(), note };
}

export async function unsnoozeAgencyAttention(
  request: Request,
  input: { attentionKey?: unknown; note?: unknown },
) {
  await ensureRuntimeSchema();
  const attentionKey = cleanAttentionKey(input.attentionKey);
  const state = await getAgencyCommandCenter(request);
  const item = [...state.attention.items, ...state.attention.snoozed].find(
    (entry) => entry.key === attentionKey,
  );
  if (!item) throw new Error("This attention item is resolved or outside your accessible scope.");
  const access = item.businessId
    ? await assertRequestPermission(request, "operate", item.businessId)
    : await assertRequestPermission(request, "operate");
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const actor = actorFromRequest(request);
  const timestamp = now();
  const existing = await getDb().query.agencyAttentionStates.findFirst({
    where: and(
      eq(agencyAttentionStates.workspaceId, workspace.id),
      eq(agencyAttentionStates.attentionKey, attentionKey),
    ),
  });
  if (existing) {
    await getDb().update(agencyAttentionStates).set({
      state: "active",
      snoozedUntil: null,
      note: cleanAttentionNote(input.note),
      updatedBy: actor,
      updatedAt: timestamp,
    }).where(eq(agencyAttentionStates.id, existing.id));
  }
  await getDb().insert(activityEvents).values({
    id: id("activity"),
    workspaceId: workspace.id,
    businessId: item.businessId || null,
    actor,
    action: "agency-attention-unsnoozed",
    detail: `${item.title} returned to the active Agency Attention queue. The underlying source state was not changed.`,
    createdAt: timestamp,
  });
  return { attentionKey, active: true };
}

function cleanBatchBusinessIds(value: unknown) {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .map((item) => String(item || "").trim())
        .filter(Boolean),
    ),
  ).sort();
}

function cleanIdempotencyKey(value: unknown) {
  const key = String(value || "").trim();
  if (!/^[A-Za-z0-9:_-]{8,200}$/.test(key)) {
    throw new Error(
      "Provide an 8–200 character batch idempotency key using letters, numbers, colon, underscore or hyphen.",
    );
  }
  return key;
}

async function assertBatchPermission(
  request: Request,
  operation: AgencyBatchOperation,
  businessIds: string[],
) {
  const permission = AGENCY_BATCH_OPERATION_CATALOG[operation].permission;
  for (const businessId of businessIds) {
    await assertRequestPermission(request, permission, businessId);
  }
  return workspaceAccessFromRequest(request);
}

export async function createAgencyBatch(
  request: Request,
  input: {
    operation?: unknown;
    businessIds?: unknown;
    idempotencyKey?: unknown;
  },
) {
  await ensureRuntimeSchema();
  const operation = String(input.operation || "") as AgencyBatchOperation;
  if (!AGENCY_BATCH_OPERATIONS.includes(operation)) {
    throw new Error("Choose a supported Agency God Mode batch operation.");
  }
  const businessIds = cleanBatchBusinessIds(input.businessIds);
  if (!businessIds.length || businessIds.length > 100) {
    throw new Error("Choose between 1 and 100 accessible businesses.");
  }
  const access = await assertBatchPermission(request, operation, businessIds);
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const available = await getDb()
    .select({ id: businesses.id })
    .from(businesses)
    .where(
      and(
        eq(businesses.workspaceId, workspace.id),
        inArray(businesses.id, businessIds),
      ),
    );
  if (available.length !== businessIds.length) {
    throw new Error("One or more businesses are outside this workspace.");
  }
  const idempotencyKey = cleanIdempotencyKey(input.idempotencyKey);
  const requestHash = await sha256Hex(
    JSON.stringify({ version: AGENCY_GOD_MODE_VERSION, operation, businessIds }),
  );
  const existing = await getDb().query.agencyBatches.findFirst({
    where: and(
      eq(agencyBatches.workspaceId, workspace.id),
      eq(agencyBatches.idempotencyKey, idempotencyKey),
    ),
  });
  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new Error(
        "This batch idempotency key is already bound to a different operation or business set.",
      );
    }
    return { batch: serializeBatch(existing), duplicate: true };
  }
  const timestamp = now();
  const batchId = id("agency_batch");
  const batch = {
    id: batchId,
    workspaceId: workspace.id,
    operation,
    idempotencyKey,
    requestHash,
    requestedBusinessIdsJson: JSON.stringify(businessIds),
    status: "queued",
    itemCount: businessIds.length,
    succeededCount: 0,
    skippedCount: 0,
    failedCount: 0,
    cancelledCount: 0,
    requestedBy: actorFromRequest(request),
    note: AGENCY_BATCH_OPERATION_CATALOG[operation].executionBoundary,
    completedAt: null,
    cancelledAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const items = businessIds.map((businessId) => ({
    id: id("agency_item"),
    batchId,
    workspaceId: workspace.id,
    businessId,
    operation,
    idempotencyKey: `${batchId}:${businessId}:${operation}`,
    status: "queued",
    attemptCount: 0,
    maxAttempts: 3,
    nextAttemptAt: timestamp,
    leaseToken: "",
    leaseExpiresAt: null,
    resultJson: "{}",
    lastError: "",
    completedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  }));
  await getDb().batch([
    getDb().insert(agencyBatches).values(batch),
    getDb().insert(agencyBatchItems).values(items),
  ]);
  await emitAgencyActivity({
    workspaceId: workspace.id,
    actor: batch.requestedBy,
    action: "agency-batch-created",
    detail: `${AGENCY_BATCH_OPERATION_CATALOG[operation].label} queued for ${businessIds.length} business(es). ${AGENCY_BATCH_OPERATION_CATALOG[operation].executionBoundary}`,
  });
  return { batch: serializeBatch(batch), duplicate: false };
}

async function refreshAgencyBatchSummary(batchId: string) {
  const db = getDb();
  const [batch, items] = await Promise.all([
    db.query.agencyBatches.findFirst({ where: eq(agencyBatches.id, batchId) }),
    db
      .select()
      .from(agencyBatchItems)
      .where(eq(agencyBatchItems.batchId, batchId)),
  ]);
  if (!batch) return null;
  const counts = {
    succeeded: items.filter((item) => item.status === "succeeded").length,
    skipped: items.filter((item) => item.status === "skipped").length,
    failed: items.filter((item) => item.status === "failed").length,
    cancelled: items.filter((item) => item.status === "cancelled").length,
    running: items.filter((item) => item.status === "running").length,
  };
  const finished =
    counts.succeeded + counts.skipped + counts.failed + counts.cancelled;
  const terminal = finished === items.length && items.length > 0;
  const status = terminal
    ? counts.failed
      ? "completed-with-errors"
      : counts.cancelled === items.length
        ? "cancelled"
        : "completed"
    : counts.running
      ? "running"
      : "queued";
  const timestamp = now();
  await db
    .update(agencyBatches)
    .set({
      status,
      succeededCount: counts.succeeded,
      skippedCount: counts.skipped,
      failedCount: counts.failed,
      cancelledCount: counts.cancelled,
      completedAt: terminal ? batch.completedAt || timestamp : null,
      note: terminal
        ? `${finished}/${items.length} item(s) reached a durable terminal state; ${counts.failed} failed, ${counts.skipped} skipped and ${counts.cancelled} cancelled.`
        : `${finished}/${items.length} item(s) complete; ${counts.running} running.`,
      updatedAt: timestamp,
    })
    .where(eq(agencyBatches.id, batch.id));
  if (terminal && !terminalBatchStatuses.has(batch.status)) {
    await emitAgencyActivity({
      workspaceId: batch.workspaceId,
      actor: batch.requestedBy,
      action:
        counts.failed > 0 ? "agency-batch-completed-with-errors" : "agency-batch-completed",
      detail: `Agency batch ${batch.id} finished: ${counts.succeeded} succeeded, ${counts.skipped} skipped, ${counts.failed} failed and ${counts.cancelled} cancelled.`,
    });
  }
  const updated = await db.query.agencyBatches.findFirst({
    where: eq(agencyBatches.id, batch.id),
  });
  return updated || batch;
}

async function recoverExpiredAgencyBatchLeases(options: {
  workspaceId?: string;
  batchId?: string;
}) {
  const timestamp = now();
  const expired = await getDb()
    .select()
    .from(agencyBatchItems)
    .where(
      and(
        eq(agencyBatchItems.status, "running"),
        lte(agencyBatchItems.leaseExpiresAt, timestamp),
        ...(options.workspaceId
          ? [eq(agencyBatchItems.workspaceId, options.workspaceId)]
          : []),
        ...(options.batchId
          ? [eq(agencyBatchItems.batchId, options.batchId)]
          : []),
      ),
    );
  for (const item of expired) {
    const exhausted = item.attemptCount >= item.maxAttempts;
    await getDb()
      .update(agencyBatchItems)
      .set({
        status: exhausted ? "failed" : "queued",
        nextAttemptAt: exhausted ? null : timestamp,
        leaseToken: "",
        leaseExpiresAt: null,
        lastError: "The worker lease expired before a durable result was recorded.",
        completedAt: exhausted ? timestamp : null,
        updatedAt: timestamp,
      })
      .where(
        and(
          eq(agencyBatchItems.id, item.id),
          eq(agencyBatchItems.status, "running"),
        ),
      );
    await refreshAgencyBatchSummary(item.batchId);
  }
}

async function runAgencyBatchItem(row: typeof agencyBatchItems.$inferSelect) {
  const [workspace, business] = await Promise.all([
    getDb().query.workspaces.findFirst({
      where: eq(workspaces.id, row.workspaceId),
    }),
    getDb().query.businesses.findFirst({
      where: and(
        eq(businesses.id, row.businessId),
        eq(businesses.workspaceId, row.workspaceId),
      ),
    }),
  ]);
  if (!workspace || !business) {
    return {
      status: "skipped" as const,
      result: { reason: "workspace-or-business-removed" },
    };
  }
  const actor = `agency-god-mode:${row.batchId}`;
  if (row.operation === "compile-next-actions") {
    const result = await compileNextBestAction(
      workspace.ownerEmail,
      actor,
      business.id,
    );
    return {
      status: "succeeded" as const,
      result: {
        runId: result.bundle.runId,
        opportunityCount: result.bundle.opportunities.length,
        nextBestActionId: result.bundle.nextBestAction?.id || null,
      },
    };
  }
  if (row.operation === "evaluate-policies") {
    const result = await evaluateCurrentActionPolicy(
      workspace.ownerEmail,
      actor,
      business.id,
    );
    return {
      status: "succeeded" as const,
      result: {
        runId: result.decision.runId,
        decision: result.decision.state,
        actionId: result.decision.actionId,
      },
    };
  }
  if (row.operation === "run-due-monitoring") {
    const result = await runBusinessMonitoringCycleIfDue(
      workspace.ownerEmail,
      actor,
      business.id,
    );
    if (result.skipped) {
      return {
        status: "skipped" as const,
        result: {
          reason: result.reason,
          nextRunAt: result.nextRunAt || null,
        },
      };
    }
    return {
      status: "succeeded" as const,
      result: {
        runId: result.result?.run?.id || null,
        status: result.result?.run?.status || "completed",
        changeCount: result.result?.run?.changeCount || 0,
      },
    };
  }
  if (row.operation === "queue-authorized-actions") {
    const result = await enqueueCurrentActionWorkflow(
      workspace.ownerEmail,
      actor,
      business.id,
    );
    return {
      status: "succeeded" as const,
      result: {
        workflowId: result.workflow.id,
        workflowState: result.workflow.state,
        duplicate: result.duplicate,
        executionDispatched: false,
      },
    };
  }
  throw new Error("The persisted Agency God Mode operation is unsupported.");
}

export async function processAgencyBatchQueue(
  options: {
    workspaceId?: string;
    batchId?: string;
    limit?: number;
  } = {},
) {
  await ensureRuntimeSchema();
  await recoverExpiredAgencyBatchLeases(options);
  const timestamp = now();
  const due = await getDb()
    .select({ id: agencyBatchItems.id })
    .from(agencyBatchItems)
    .where(
      and(
        eq(agencyBatchItems.status, "queued"),
        or(
          isNull(agencyBatchItems.nextAttemptAt),
          lte(agencyBatchItems.nextAttemptAt, timestamp),
        ),
        ...(options.workspaceId
          ? [eq(agencyBatchItems.workspaceId, options.workspaceId)]
          : []),
        ...(options.batchId
          ? [eq(agencyBatchItems.batchId, options.batchId)]
          : []),
      ),
    )
    .orderBy(asc(agencyBatchItems.createdAt))
    .limit(Math.max(1, Math.min(25, Math.floor(options.limit || 10))));
  const results = [];
  for (const dueItem of due) {
    const leaseToken = id("agency_lease");
    const claimedAt = now();
    const [claimed] = await getDb()
      .update(agencyBatchItems)
      .set({
        status: "running",
        attemptCount: sql<number>`${agencyBatchItems.attemptCount} + 1`,
        leaseToken,
        leaseExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
        updatedAt: claimedAt,
      })
      .where(
        and(
          eq(agencyBatchItems.id, dueItem.id),
          eq(agencyBatchItems.status, "queued"),
        ),
      )
      .returning();
    if (!claimed) continue;
    await refreshAgencyBatchSummary(claimed.batchId);
    try {
      const outcome = await runAgencyBatchItem(claimed);
      const completedAt = now();
      await getDb()
        .update(agencyBatchItems)
        .set({
          status: outcome.status,
          resultJson: JSON.stringify(outcome.result),
          lastError: "",
          nextAttemptAt: null,
          leaseToken: "",
          leaseExpiresAt: null,
          completedAt,
          updatedAt: completedAt,
        })
        .where(
          and(
            eq(agencyBatchItems.id, claimed.id),
            eq(agencyBatchItems.leaseToken, leaseToken),
          ),
        );
      results.push({ id: claimed.id, status: outcome.status });
    } catch (error) {
      const failedAt = now();
      const message =
        error instanceof Error ? error.message : "Agency batch item failed.";
      const exhausted = claimed.attemptCount >= claimed.maxAttempts;
      await getDb()
        .update(agencyBatchItems)
        .set({
          status: exhausted ? "failed" : "queued",
          nextAttemptAt: exhausted
            ? null
            : new Date(
                Date.now() +
                  agencyBatchRetryDelaySeconds(claimed.attemptCount) * 1_000,
              ).toISOString(),
          leaseToken: "",
          leaseExpiresAt: null,
          lastError: message.slice(0, 1_000),
          completedAt: exhausted ? failedAt : null,
          updatedAt: failedAt,
        })
        .where(
          and(
            eq(agencyBatchItems.id, claimed.id),
            eq(agencyBatchItems.leaseToken, leaseToken),
          ),
        );
      if (exhausted) {
        await emitAgencyActivity({
          workspaceId: claimed.workspaceId,
          businessId: claimed.businessId,
          actor: `agency-god-mode:${claimed.batchId}`,
          action: "agency-batch-item-failed",
          detail: `Agency batch item ${claimed.id} exhausted ${claimed.maxAttempts} attempts: ${message}`,
        });
      }
      results.push({
        id: claimed.id,
        status: exhausted ? "failed" : "retrying",
      });
    }
    await refreshAgencyBatchSummary(claimed.batchId);
  }
  return {
    checked: due.length,
    processed: results.length,
    results,
  };
}

async function batchAndItemsForRequest(request: Request, batchId: string) {
  const batch = await getDb().query.agencyBatches.findFirst({
    where: eq(agencyBatches.id, batchId),
  });
  if (!batch) throw new Error("Agency batch was not found.");
  const items = await getDb()
    .select()
    .from(agencyBatchItems)
    .where(eq(agencyBatchItems.batchId, batch.id));
  const operation = batch.operation as AgencyBatchOperation;
  if (!AGENCY_BATCH_OPERATIONS.includes(operation)) {
    throw new Error("The stored Agency God Mode operation is unsupported.");
  }
  await assertBatchPermission(
    request,
    operation,
    items.map((item) => item.businessId),
  );
  const access = await workspaceAccessFromRequest(request);
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  if (batch.workspaceId !== workspace.id) {
    throw new Error("Agency batch is outside this workspace.");
  }
  return { batch, items, workspace };
}

export async function processAgencyBatchForRequest(
  request: Request,
  batchId: string,
  limit = 10,
) {
  const { workspace } = await batchAndItemsForRequest(request, batchId);
  return processAgencyBatchQueue({
    workspaceId: workspace.id,
    batchId,
    limit,
  });
}

export async function cancelAgencyBatch(request: Request, batchId: string) {
  const { batch } = await batchAndItemsForRequest(request, batchId);
  if (terminalBatchStatuses.has(batch.status)) return { cancelled: false };
  const timestamp = now();
  await getDb()
    .update(agencyBatchItems)
    .set({
      status: "cancelled",
      nextAttemptAt: null,
      leaseToken: "",
      leaseExpiresAt: null,
      completedAt: timestamp,
      updatedAt: timestamp,
    })
    .where(
      and(
        eq(agencyBatchItems.batchId, batch.id),
        eq(agencyBatchItems.status, "queued"),
      ),
    );
  await getDb()
    .update(agencyBatches)
    .set({ cancelledAt: timestamp, updatedAt: timestamp })
    .where(eq(agencyBatches.id, batch.id));
  await refreshAgencyBatchSummary(batch.id);
  return { cancelled: true };
}

export async function retryAgencyBatch(request: Request, batchId: string) {
  const { batch } = await batchAndItemsForRequest(request, batchId);
  const timestamp = now();
  const reset = await getDb()
    .update(agencyBatchItems)
    .set({
      status: "queued",
      attemptCount: 0,
      nextAttemptAt: timestamp,
      leaseToken: "",
      leaseExpiresAt: null,
      lastError: "",
      completedAt: null,
      updatedAt: timestamp,
    })
    .where(
      and(
        eq(agencyBatchItems.batchId, batch.id),
        eq(agencyBatchItems.status, "failed"),
      ),
    )
    .returning({ id: agencyBatchItems.id });
  await getDb()
    .update(agencyBatches)
    .set({
      status: reset.length ? "queued" : batch.status,
      completedAt: reset.length ? null : batch.completedAt,
      cancelledAt: null,
      updatedAt: timestamp,
    })
    .where(eq(agencyBatches.id, batch.id));
  await refreshAgencyBatchSummary(batch.id);
  return { retried: reset.length };
}
