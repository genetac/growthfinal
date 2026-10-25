import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import {
  businesses,
  evidenceClaims,
  growthActions,
  growthOpportunities,
  businessOutcomeReceipts,
  metrics,
  scans,
  strategyCompilerRuns,
} from "@/db/schema";
import {
  createBusiness,
  decideCurrentActionApproval,
  dispatchExecutionWorkflow,
  enqueueCurrentActionWorkflow,
  runProductAction,
  listBusinessOutcomeReceipts,
  recordBusinessOutcomeReceipt,
  resourceAllocationWorkspace,
  runResourceAllocationScenario,
} from "./product-data";
import { loadProgramGrowthActionState } from "./program-growth-action-state";
import {
  PublicApiError,
  assertPublicApiBusinessAccess,
  type PublicApiPrincipal,
} from "./public-api-runtime";

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function limitValue(value: string | null, fallback = 50) {
  const parsed = Number(value || fallback);
  return Math.max(1, Math.min(100, Number.isFinite(parsed) ? Math.floor(parsed) : fallback));
}

function businessView(row: typeof businesses.$inferSelect) {
  return {
    id: row.id,
    object: "business",
    name: row.name,
    category: row.category,
    city: row.city,
    country: row.country,
    website: row.website || null,
    phone: row.phone || null,
    address: row.address || null,
    primary_goal: row.primaryGoal,
    status: row.status,
    scores: {
      visibility: row.visibilityScore,
      website: row.websiteScore,
      local: row.localScore,
      authority: row.authorityScore,
    },
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

function scanView(row: typeof scans.$inferSelect) {
  return {
    id: row.id,
    object: "scan",
    business_id: row.businessId,
    status: row.status,
    evidence_state: row.evidenceState,
    source: row.source,
    summary: row.summary,
    score_states: parseJson(row.scoreStatesJson, {}),
    evidence_hash: row.evidenceHash,
    baseline_scan_id: row.baselineScanId || null,
    coverage_percent: row.coveragePercent,
    confidence: row.confidence,
    revision: row.revision,
    scores: {
      visibility: row.visibilityScore,
      website: row.websiteScore,
      local: row.localScore,
      authority: row.authorityScore,
    },
    provider_cost: row.providerCost,
    created_at: row.createdAt,
  };
}

function opportunityView(row: typeof growthOpportunities.$inferSelect) {
  return {
    id: row.id,
    object: "opportunity",
    business_id: row.businessId,
    compiler_run_id: row.compilerRunId,
    rule_id: row.ruleId,
    category: row.category,
    title: row.title,
    objective: row.objective,
    problem: row.problem,
    reason: row.reason,
    evidence_claim_ids: parseJson<string[]>(row.evidenceClaimIdsJson, []),
    evidence_providers: parseJson<string[]>(row.evidenceProvidersJson, []),
    components: parseJson(row.componentsJson, {}),
    component_coverage_percent: row.componentCoveragePercent,
    opportunity_score: row.opportunityScore,
    execution_modifier: row.executionModifier,
    priority_score: row.priorityScore,
    expected_value: parseJson(row.expectedValueJson, {}),
    status: row.status,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

function actionView(row: typeof growthActions.$inferSelect) {
  return {
    id: row.id,
    object: "growth_action",
    business_id: row.businessId,
    opportunity_id: row.opportunityId,
    compiler_run_id: row.compilerRunId,
    action_type: row.actionType,
    target: row.target || null,
    objective: row.objective,
    reason: row.reason,
    evidence_claim_ids: parseJson<string[]>(row.evidenceClaimIdsJson, []),
    expected_value: parseJson(row.expectedValueJson, {}),
    confidence: row.confidence,
    risk: row.risk,
    effort: row.effort,
    dependencies: parseJson<string[]>(row.dependenciesJson, []),
    reversible: row.reversible,
    rollback: parseJson(row.rollbackJson, {}),
    approval_policy: row.approvalPolicy,
    execution_connector: row.executionConnector,
    implementation: parseJson(row.implementationJson, {}),
    cost: parseJson(row.costJson, {}),
    verification_plan: parseJson(row.verificationPlanJson, {}),
    measurement_plan: parseJson(row.measurementPlanJson, {}),
    status: row.status,
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  };
}

async function businessRow(
  principal: PublicApiPrincipal,
  businessId: string,
) {
  assertPublicApiBusinessAccess(principal, businessId);
  const row = await getDb().query.businesses.findFirst({
    where: and(
      eq(businesses.id, businessId),
      eq(businesses.workspaceId, principal.workspaceId),
    ),
  });
  if (!row) {
    throw new PublicApiError(
      404,
      "business_not_found",
      "Business was not found in this API credential's workspace.",
    );
  }
  return row;
}

export async function listPublicBusinesses(
  principal: PublicApiPrincipal,
  url: URL,
) {
  const db = getDb();
  const limit = limitValue(url.searchParams.get("limit"));
  const rows = principal.businessIds === null
    ? await db
        .select()
        .from(businesses)
        .where(eq(businesses.workspaceId, principal.workspaceId))
        .orderBy(desc(businesses.updatedAt))
        .limit(limit)
    : principal.businessIds.length
      ? await db
          .select()
          .from(businesses)
          .where(
            and(
              eq(businesses.workspaceId, principal.workspaceId),
              inArray(businesses.id, principal.businessIds),
            ),
          )
          .orderBy(desc(businesses.updatedAt))
          .limit(limit)
      : [];
  return { items: rows.map(businessView), has_more: rows.length === limit };
}

export async function getPublicBusiness(
  principal: PublicApiPrincipal,
  businessId: string,
) {
  return businessView(await businessRow(principal, businessId));
}

export async function createPublicBusiness(
  principal: PublicApiPrincipal,
  body: Record<string, unknown>,
) {
  const required = ["name", "category", "city"] as const;
  for (const field of required) {
    if (!String(body[field] || "").trim()) {
      throw new PublicApiError(
        422,
        "validation_error",
        `${field} is required.`,
      );
    }
  }
  const businessId = await createBusiness(
    principal.ownerEmail,
    `api-key:${principal.credentialId}`,
    {
      name: String(body.name),
      category: String(body.category),
      city: String(body.city),
      country: String(body.country || "Lithuania"),
      website: String(body.website || ""),
      phone: String(body.phone || ""),
      address: String(body.address || ""),
      primaryGoal: String(
        body.primary_goal || "Increase qualified local enquiries",
      ),
    },
  );
  return businessView(await businessRow(principal, businessId));
}

export async function startPublicScan(
  principal: PublicApiPrincipal,
  businessId: string,
) {
  await businessRow(principal, businessId);
  await runProductAction(
    principal.ownerEmail,
    `api-key:${principal.credentialId}`,
    "run-scan",
    businessId,
  );
  const row = await getDb().query.scans.findFirst({
    where: eq(scans.businessId, businessId),
    orderBy: [desc(scans.createdAt)],
  });
  if (!row) throw new Error("The scan completed without a durable scan record.");
  return scanView(row);
}

export async function getPublicScan(
  principal: PublicApiPrincipal,
  scanId: string,
) {
  const row = await getDb().query.scans.findFirst({
    where: eq(scans.id, scanId),
  });
  if (!row) {
    throw new PublicApiError(404, "scan_not_found", "Scan was not found.");
  }
  await businessRow(principal, row.businessId);
  return scanView(row);
}

export async function listPublicEvidence(
  principal: PublicApiPrincipal,
  businessId: string,
  url: URL,
) {
  await businessRow(principal, businessId);
  const limit = limitValue(url.searchParams.get("limit"), 100);
  const rows = await getDb()
    .select()
    .from(evidenceClaims)
    .where(
      and(
        eq(evidenceClaims.workspaceId, principal.workspaceId),
        eq(evidenceClaims.businessId, businessId),
      ),
    )
    .orderBy(desc(evidenceClaims.observedAt))
    .limit(limit);
  return {
    items: rows.map((row) => ({
      id: row.id,
      object: "evidence_claim",
      business_id: row.businessId,
      scan_id: row.scanId || null,
      field: row.field,
      value: parseJson(row.valueJson, null),
      value_text: row.valueText || null,
      provenance: row.provenance,
      quality_state: row.qualityState,
      provider: row.provider,
      source_url: row.sourceUrl || null,
      observed_at: row.observedAt,
      confidence: row.confidence,
      confidence_components: parseJson(row.confidenceComponentsJson, {}),
      evidence_ids: parseJson<string[]>(row.evidenceIdsJson, []),
      scope: parseJson(row.scopeJson, {}),
      payload_hash: row.payloadHash,
      note: row.note || null,
    })),
    has_more: rows.length === limit,
  };
}

export async function listPublicOpportunities(
  principal: PublicApiPrincipal,
  businessId: string,
  url: URL,
) {
  await businessRow(principal, businessId);
  const limit = limitValue(url.searchParams.get("limit"));
  const rows = await getDb()
    .select()
    .from(growthOpportunities)
    .where(
      and(
        eq(growthOpportunities.workspaceId, principal.workspaceId),
        eq(growthOpportunities.businessId, businessId),
      ),
    )
    .orderBy(desc(growthOpportunities.priorityScore))
    .limit(limit);
  return { items: rows.map(opportunityView), has_more: rows.length === limit };
}

export async function listPublicActions(
  principal: PublicApiPrincipal,
  businessId: string,
  url: URL,
) {
  await businessRow(principal, businessId);
  const limit = limitValue(url.searchParams.get("limit"));
  const rows = await getDb()
    .select()
    .from(growthActions)
    .where(
      and(
        eq(growthActions.workspaceId, principal.workspaceId),
        eq(growthActions.businessId, businessId),
      ),
    )
    .orderBy(desc(growthActions.updatedAt))
    .limit(limit);
  return { items: rows.map(actionView), has_more: rows.length === limit };
}

async function currentActionRow(
  principal: PublicApiPrincipal,
  actionId: string,
) {
  const action = await getDb().query.growthActions.findFirst({
    where: and(
      eq(growthActions.id, actionId),
      eq(growthActions.workspaceId, principal.workspaceId),
    ),
  });
  if (!action) {
    throw new PublicApiError(404, "action_not_found", "Growth Action was not found.");
  }
  await businessRow(principal, action.businessId);
  const programState = await loadProgramGrowthActionState({
    workspaceId: principal.workspaceId,
    businessId: action.businessId,
  });
  if (programState.bundle) {
    const currentProgramActionId = programState.state === "compiled"
      ? programState.bridge?.current?.actionId || ""
      : "";
    if (!currentProgramActionId || currentProgramActionId !== action.id) {
      throw new PublicApiError(
        409,
        "stale_action",
        "An active Growth Program allows approval/execution only for the exact current Program-scoped GrowthAction with a matching compilation receipt.",
      );
    }
  } else {
    const run = await getDb().query.strategyCompilerRuns.findFirst({
      where: eq(strategyCompilerRuns.businessId, action.businessId),
      orderBy: [desc(strategyCompilerRuns.updatedAt)],
    });
    if (!run || run.nextBestActionId !== action.id) {
      throw new PublicApiError(
        409,
        "stale_action",
        "Only the current locked Next Best Action can be approved or executed.",
      );
    }
  }
  return action;
}

export async function businessIdForPublicActionReference(actionId: string) {
  const action = await getDb().query.growthActions.findFirst({
    where: eq(growthActions.id, actionId),
  });
  return action?.businessId || "";
}

export async function approvePublicAction(
  principal: PublicApiPrincipal,
  actionId: string,
  body: Record<string, unknown>,
) {
  const action = await currentActionRow(principal, actionId);
  const result = await decideCurrentActionApproval(
    principal.ownerEmail,
    `api-key:${principal.credentialId}`,
    action.businessId,
    "approved",
    String(body.note || "Approved through signed Growth OS API request."),
  );
  return {
    action: actionView(action),
    approval: result.approval,
    policy_decision: result.decision,
  };
}

export async function executePublicAction(
  principal: PublicApiPrincipal,
  actionId: string,
  body: Record<string, unknown>,
) {
  const action = await currentActionRow(principal, actionId);
  const workflowInput =
    body.workflow_input &&
    typeof body.workflow_input === "object" &&
    !Array.isArray(body.workflow_input)
      ? (body.workflow_input as Record<string, unknown>)
      : {};
  const queued = await enqueueCurrentActionWorkflow(
    principal.ownerEmail,
    `api-key:${principal.credentialId}`,
    action.businessId,
    workflowInput,
  );
  if (queued.workflow.state !== "queued") {
    return {
      action: actionView(action),
      workflow: queued.workflow,
      dispatched: false,
      duplicate: queued.duplicate,
      boundary:
        "The governed workflow requires human input or reconciliation. The API did not bypass policy, connector or approval gates.",
    };
  }
  const dispatch = await dispatchExecutionWorkflow(
    principal.ownerEmail,
    `api-key:${principal.credentialId}`,
    action.businessId,
    queued.workflow.id,
  );
  return {
    action: actionView(action),
    workflow: dispatch.workflow,
    dispatch: dispatch.dispatch,
    dispatched: true,
    duplicate: queued.duplicate || dispatch.duplicate,
    boundary:
      "Execution uses the immutable authorization snapshot and durable orchestrator. Independent verification remains required.",
  };
}

export async function listPublicMetrics(
  principal: PublicApiPrincipal,
  businessId: string,
  url: URL,
) {
  await businessRow(principal, businessId);
  const limit = limitValue(url.searchParams.get("limit"), 100);
  const rows = await getDb()
    .select()
    .from(metrics)
    .where(eq(metrics.businessId, businessId))
    .orderBy(desc(metrics.capturedAt))
    .limit(limit);
  return {
    items: rows.map((row) => ({
      id: row.id,
      object: "metric",
      business_id: row.businessId,
      metric: row.metric,
      value: row.value,
      evidence_state: row.evidenceState,
      captured_at: row.capturedAt,
    })),
    has_more: rows.length === limit,
  };
}


function publicOutcomeView(row: typeof businessOutcomeReceipts.$inferSelect) {
  let metadata: Record<string, unknown> = {};
  try { metadata = JSON.parse(row.metadataJson || "{}") as Record<string, unknown>; } catch { metadata = {}; }
  return {
    id: row.id,
    object: "business_outcome_receipt",
    business_id: row.businessId,
    event_type: row.eventType,
    status: row.status,
    quantity: row.quantity,
    amount: row.amount,
    currency: row.currency,
    source_type: row.sourceType,
    source_system: row.sourceSystem,
    provenance: row.provenance,
    service: row.service || null,
    channel: row.channel || null,
    association: row.association,
    related_action_id: row.relatedActionId || null,
    related_experiment_id: row.relatedExperimentId || null,
    metadata,
    occurred_at: row.occurredAt,
    recorded_at: row.recordedAt,
    voided_at: row.voidedAt || null,
    boundary: "Outcome receipts prove a first-party/owner operational event was recorded; they do not establish causal attribution to a Growth Action.",
  };
}

export async function listPublicOutcomes(
  principal: PublicApiPrincipal,
  businessId: string,
  url: URL,
) {
  await businessRow(principal, businessId);
  const limit = limitValue(url.searchParams.get("limit"), 100);
  const includeVoided = url.searchParams.get("include_voided") === "true";
  const projection = await listBusinessOutcomeReceipts(principal.ownerEmail, businessId, { limit, includeVoided });
  return {
    items: projection.items.map((item) => ({
      id: item.id,
      object: "business_outcome_receipt",
      business_id: item.businessId,
      event_type: item.eventType,
      status: item.status,
      quantity: item.quantity,
      amount: item.amount,
      currency: item.currency,
      source_type: item.sourceType,
      source_system: item.sourceSystem,
      provenance: item.provenance,
      service: item.service || null,
      channel: item.channel || null,
      association: item.association,
      related_action_id: item.relatedActionId || null,
      related_experiment_id: item.relatedExperimentId || null,
      occurred_at: item.occurredAt,
      recorded_at: item.recordedAt,
    })),
    summary_30d: projection.summary30d,
    lifetime: projection.lifetime,
    has_more: projection.items.length === limit,
  };
}

export async function createPublicOutcome(
  principal: PublicApiPrincipal,
  body: Record<string, unknown>,
) {
  const businessId = String(body.business_id || "").trim();
  if (!businessId) throw new PublicApiError(422, "validation_error", "business_id is required.");
  await businessRow(principal, businessId);
  const receipt = body.receipt && typeof body.receipt === "object" && !Array.isArray(body.receipt)
    ? body.receipt as Record<string, unknown>
    : body;
  const result = await recordBusinessOutcomeReceipt(
    principal.ownerEmail,
    `api-key:${principal.credentialId}`,
    businessId,
    {
      eventType: String(receipt.event_type || receipt.eventType || "") as never,
      occurredAt: String(receipt.occurred_at || receipt.occurredAt || ""),
      quantity: Number(receipt.quantity || 1),
      amount: receipt.amount === null || receipt.amount === undefined || receipt.amount === "" ? null : Number(receipt.amount),
      currency: String(receipt.currency || "EUR"),
      sourceType: "public-api",
      sourceSystem: String(receipt.source_system || receipt.sourceSystem || "signed-public-api"),
      sourceEventId: String(receipt.source_event_id || receipt.sourceEventId || ""),
      idempotencyKey: String(receipt.source_event_id || receipt.sourceEventId || ""),
      journeyReference: String(receipt.journey_reference || receipt.journeyReference || ""),
      subjectReference: String(receipt.subject_reference || receipt.subjectReference || ""),
      service: String(receipt.service || ""),
      channel: String(receipt.channel || ""),
      relatedActionId: String(receipt.related_action_id || receipt.relatedActionId || ""),
      relatedExperimentId: String(receipt.related_experiment_id || receipt.relatedExperimentId || ""),
      association: String(receipt.association || "unattributed") as never,
      note: String(receipt.note || ""),
      metadata: receipt.metadata && typeof receipt.metadata === "object" && !Array.isArray(receipt.metadata) ? receipt.metadata as Record<string, unknown> : {},
    },
    { sourceType: "public-api", sourceSystem: String(receipt.source_system || receipt.sourceSystem || "signed-public-api"), provenance: "first-party-measured" },
  );
  const row = await getDb().query.businessOutcomeReceipts.findFirst({ where: eq(businessOutcomeReceipts.id, result.receipt.id) });
  if (!row) throw new Error("Outcome receipt could not be reloaded after recording.");
  return publicOutcomeView(row);
}


export async function listPublicResourceAllocationScenarios(
  principal: PublicApiPrincipal,
  businessId: string,
) {
  await businessRow(principal, businessId);
  const data = await resourceAllocationWorkspace(principal.ownerEmail, businessId);
  return {
    business_id: businessId,
    strategy_compiler_run: data.strategyCompilerRun,
    candidates: data.candidates,
    verified_action_ids: data.verifiedActionIds,
    economics: data.economics,
    outcomes_30d: data.outcomes30d,
    history: data.history,
    boundary: data.boundary,
  };
}

export async function createPublicResourceAllocationScenario(
  principal: PublicApiPrincipal,
  body: Record<string, unknown>,
) {
  const businessId = String(body.business_id || "").trim();
  if (!businessId) throw new PublicApiError(400, "business_id_required", "business_id is required.");
  await businessRow(principal, businessId);
  const scenario = body.scenario && typeof body.scenario === "object" && !Array.isArray(body.scenario)
    ? body.scenario as Record<string, unknown>
    : body;
  const result = await runResourceAllocationScenario(principal.ownerEmail, `api:${principal.credentialId}`, businessId, scenario);
  return { business_id: businessId, ...result };
}
