import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  activityEvents,
  agencyProposalResponses,
  agencyProposals,
  agencyServiceCatalogItems,
  businessLifecycleProfiles,
  businesses,
  evidenceClaims,
  growthActions,
  growthOpportunities,
  hostedMobileProspects,
  strategyCompilerRuns,
  workspaceBranding,
} from "@/db/schema";
import {
  assertRequestPermission,
  permissionsForRole,
} from "./access";
import {
  AGENCY_PROPOSAL_BOUNDARY,
  AGENCY_SALES_VERSION,
  BUSINESS_LIFECYCLE_MODES,
  BUSINESS_LIFECYCLE_STAGES,
  DEFAULT_AGENCY_PROPOSAL_TERMS,
  aggregateAgencyExpectedValue,
  assertAgencyProposalTransition,
  assertLifecycleTransition,
  compileAgencyProposalPricing,
  normalizeAgencyServiceCatalogInput,
  resolveProposalEvidenceAccess,
  stableAgencyProposalJson,
  type AgencyProposalStatus,
  type AgencyServiceLine,
  type BusinessLifecycleMode,
  type BusinessLifecycleStage,
  type ProposalEvidenceClaim,
} from "./agency-sales-contract";
import {
  hashLockedObject,
  lockedActionContractFromRow,
} from "./ai-strategy-augmentation";
import { ensureWorkspaceIdentity, recordHostedProspectActivity } from "./product-data";
import { randomBase64Url, sha256Hex } from "./public-api-contract";
import { actorFromRequest } from "./runtime";
import { enqueueWebhookEventFromActivity } from "./webhook-delivery";

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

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

function cleanText(value: unknown, limit: number) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function cleanEmail(value: unknown) {
  const email = cleanText(value, 254).toLowerCase();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Enter a valid proposal contact email or leave it empty.");
  }
  return email;
}

function cleanIds(value: unknown, maximum: number) {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(value.map((item) => cleanText(item, 160)).filter(Boolean)),
  )
    .sort()
    .slice(0, maximum + 1);
}

function cleanIdempotencyKey(value: unknown) {
  const key = cleanText(value, 200);
  if (!/^[A-Za-z0-9:_-]{8,200}$/.test(key)) {
    throw new Error(
      "Provide an 8–200 character idempotency key using letters, numbers, colon, underscore or hyphen.",
    );
  }
  return key;
}

async function emitSalesActivity(input: {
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

async function workspaceAndBusiness(request: Request, businessId: string) {
  const access = await assertRequestPermission(request, "read", businessId);
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const business = await getDb().query.businesses.findFirst({
    where: and(
      eq(businesses.id, businessId),
      eq(businesses.workspaceId, workspace.id),
    ),
  });
  if (!business) throw new Error("Business was not found in this workspace.");
  return { access, workspace, business };
}

function lifecycleSummary(
  row: typeof businessLifecycleProfiles.$inferSelect | null | undefined,
) {
  return row
    ? {
        id: row.id,
        businessId: row.businessId,
        mode: BUSINESS_LIFECYCLE_MODES.includes(
          row.mode as BusinessLifecycleMode,
        )
          ? (row.mode as BusinessLifecycleMode)
          : "unclassified",
        stage: BUSINESS_LIFECYCLE_STAGES.includes(
          row.stage as BusinessLifecycleStage,
        )
          ? (row.stage as BusinessLifecycleStage)
          : "new",
        evidenceBoundary: row.evidenceBoundary,
        contactName: row.contactName,
        contactEmail: row.contactEmail,
        assignedTo: row.assignedTo,
        nextAction: row.nextAction,
        nextActionAt: row.nextActionAt,
        convertedAt: row.convertedAt,
        convertedBy: row.convertedBy,
        updatedAt: row.updatedAt,
      }
    : {
        id: null,
        businessId: "",
        mode: "unclassified" as const,
        stage: "new" as const,
        evidenceBoundary: "public-only",
        contactName: "",
        contactEmail: "",
        assignedTo: "",
        nextAction: "",
        nextActionAt: null,
        convertedAt: null,
        convertedBy: "",
        updatedAt: null,
      };
}

function catalogSummary(row: typeof agencyServiceCatalogItems.$inferSelect) {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    status: row.status,
    currency: row.currency,
    priceType: row.priceType,
    amount: row.amount,
    billingCadence: row.billingCadence,
    deliverables: jsonList(row.deliverablesJson).map(String),
    eligibility: jsonRecord(row.eligibilityJson),
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function effectiveProposalStatus(row: typeof agencyProposals.$inferSelect) {
  if (
    row.status === "sent" &&
    Math.min(
      new Date(row.validUntil).getTime(),
      row.shareExpiresAt
        ? new Date(row.shareExpiresAt).getTime()
        : Number.POSITIVE_INFINITY,
    ) <= Date.now()
  ) {
    return "expired";
  }
  return row.status;
}

function proposalSummary(
  row: typeof agencyProposals.$inferSelect,
  businessName = "",
  response?: typeof agencyProposalResponses.$inferSelect | null,
) {
  return {
    id: row.id,
    businessId: row.businessId,
    businessName,
    proposalNumber: row.proposalNumber,
    status: row.status,
    effectiveStatus: effectiveProposalStatus(row),
    audienceMode: row.audienceMode,
    evidenceBoundary: row.evidenceBoundary,
    title: row.title,
    clientName: row.clientName,
    clientEmail: row.clientEmail,
    currency: row.currency,
    serviceLines: jsonList(row.serviceLinesJson),
    opportunityLines: jsonList(row.opportunityLinesJson),
    evidenceSnapshot: jsonList(row.evidenceSnapshotJson),
    pricing: jsonRecord(row.pricingJson),
    expectedValue: jsonRecord(row.expectedValueJson),
    snapshotHash: row.snapshotHash,
    terms: row.terms,
    validUntil: row.validUntil,
    shareExpiresAt: row.shareExpiresAt,
    sentAt: row.sentAt,
    acceptedAt: row.acceptedAt,
    declinedAt: row.declinedAt,
    withdrawnAt: row.withdrawnAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    response: response
      ? {
          decision: response.decision,
          reviewerName: response.reviewerName,
          reviewerEmail: response.reviewerEmail,
          note: response.note,
          proposalSnapshotHash: response.proposalSnapshotHash,
          createdAt: response.createdAt,
        }
      : null,
  };
}

async function upsertLifecycle(input: {
  workspaceId: string;
  businessId: string;
  mode: BusinessLifecycleMode;
  stage: BusinessLifecycleStage;
  evidenceBoundary: string;
  contactName?: string;
  contactEmail?: string;
  assignedTo?: string;
  nextAction?: string;
  nextActionAt?: string | null;
  source: string;
  convertedAt?: string | null;
  convertedBy?: string;
}) {
  const timestamp = now();
  const current = await getDb().query.businessLifecycleProfiles.findFirst({
    where: eq(businessLifecycleProfiles.businessId, input.businessId),
  });
  await getDb()
    .insert(businessLifecycleProfiles)
    .values({
      id: current?.id || id("lifecycle"),
      workspaceId: input.workspaceId,
      businessId: input.businessId,
      mode: input.mode,
      stage: input.stage,
      evidenceBoundary: input.evidenceBoundary,
      contactName: input.contactName ?? current?.contactName ?? "",
      contactEmail: input.contactEmail ?? current?.contactEmail ?? "",
      assignedTo: input.assignedTo ?? current?.assignedTo ?? "",
      nextAction: input.nextAction ?? current?.nextAction ?? "",
      nextActionAt: input.nextActionAt ?? current?.nextActionAt ?? null,
      source: input.source,
      convertedAt: input.convertedAt ?? current?.convertedAt ?? null,
      convertedBy: input.convertedBy ?? current?.convertedBy ?? "",
      updatedAt: timestamp,
    })
    .onConflictDoUpdate({
      target: businessLifecycleProfiles.businessId,
      set: {
        mode: input.mode,
        stage: input.stage,
        evidenceBoundary: input.evidenceBoundary,
        contactName: input.contactName ?? current?.contactName ?? "",
        contactEmail: input.contactEmail ?? current?.contactEmail ?? "",
        assignedTo: input.assignedTo ?? current?.assignedTo ?? "",
        nextAction: input.nextAction ?? current?.nextAction ?? "",
        nextActionAt: input.nextActionAt ?? current?.nextActionAt ?? null,
        source: input.source,
        convertedAt: input.convertedAt ?? current?.convertedAt ?? null,
        convertedBy: input.convertedBy ?? current?.convertedBy ?? "",
        updatedAt: timestamp,
      },
    });
  return getDb().query.businessLifecycleProfiles.findFirst({
    where: eq(businessLifecycleProfiles.businessId, input.businessId),
  });
}

export async function getAgencySalesState(request: Request) {
  await ensureRuntimeSchema();
  const access = await assertRequestPermission(request, "read");
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const allBusinesses = await getDb()
    .select()
    .from(businesses)
    .where(eq(businesses.workspaceId, workspace.id))
    .orderBy(desc(businesses.updatedAt));
  const businessRows =
    access.businessIds === null
      ? allBusinesses
      : allBusinesses.filter((business) =>
          access.businessIds!.includes(business.id),
        );
  const businessIds = businessRows.map((business) => business.id);
  const [lifecycleRows, proposalRows, catalogRows] = await Promise.all([
    businessIds.length
      ? getDb()
          .select()
          .from(businessLifecycleProfiles)
          .where(inArray(businessLifecycleProfiles.businessId, businessIds))
      : Promise.resolve([]),
    businessIds.length
      ? getDb()
          .select()
          .from(agencyProposals)
          .where(inArray(agencyProposals.businessId, businessIds))
          .orderBy(desc(agencyProposals.updatedAt))
          .limit(100)
      : Promise.resolve([]),
    permissionsForRole(access.role).canApprove && access.businessIds === null
      ? getDb()
          .select()
          .from(agencyServiceCatalogItems)
          .where(eq(agencyServiceCatalogItems.workspaceId, workspace.id))
          .orderBy(desc(agencyServiceCatalogItems.updatedAt))
      : Promise.resolve([]),
  ]);
  const proposalIds = proposalRows.map((proposal) => proposal.id);
  const responses = proposalIds.length
    ? await getDb()
        .select()
        .from(agencyProposalResponses)
        .where(inArray(agencyProposalResponses.proposalId, proposalIds))
    : [];
  const names = new Map(
    businessRows.map((business) => [business.id, business.name]),
  );
  const lifecycles = new Map(
    lifecycleRows.map((row) => [row.businessId, row]),
  );
  const serializedProposals = proposalRows.map((proposal) =>
    proposalSummary(
      proposal,
      names.get(proposal.businessId) || "Removed business",
      responses.find((response) => response.proposalId === proposal.id),
    ),
  );
  return {
    engineVersion: AGENCY_SALES_VERSION,
    generatedAt: now(),
    workspace: {
      id: workspace.id,
      name: workspace.name,
      role: access.role,
      businessScope: access.businessIds === null ? "all" : access.businessIds,
    },
    summary: {
      unclassified: businessRows.filter(
        (business) =>
          (lifecycles.get(business.id)?.mode || "unclassified") ===
          "unclassified",
      ).length,
      prospects: businessRows.filter(
        (business) => lifecycles.get(business.id)?.mode === "prospect",
      ).length,
      managedClients: businessRows.filter(
        (business) => lifecycles.get(business.id)?.mode === "managed-client",
      ).length,
      draftProposals: serializedProposals.filter(
        (proposal) => proposal.effectiveStatus === "draft",
      ).length,
      sentProposals: serializedProposals.filter(
        (proposal) => proposal.effectiveStatus === "sent",
      ).length,
      acceptedProposals: serializedProposals.filter(
        (proposal) => proposal.effectiveStatus === "accepted",
      ).length,
    },
    lifecycles: businessRows.map((business) => ({
      business: {
        id: business.id,
        name: business.name,
        category: business.category,
        city: business.city,
      },
      ...lifecycleSummary(lifecycles.get(business.id)),
    })),
    catalog: catalogRows.map(catalogSummary),
    proposals: serializedProposals,
    boundary: AGENCY_PROPOSAL_BOUNDARY,
  };
}

export async function markBusinessAsProspect(
  request: Request,
  input: {
    businessId?: unknown;
    stage?: unknown;
    contactName?: unknown;
    contactEmail?: unknown;
    assignedTo?: unknown;
    nextAction?: unknown;
    nextActionAt?: unknown;
  },
) {
  const businessId = cleanText(input.businessId, 160);
  await assertRequestPermission(request, "operate", businessId);
  const { workspace, business } = await workspaceAndBusiness(
    request,
    businessId,
  );
  const current = await getDb().query.businessLifecycleProfiles.findFirst({
    where: eq(businessLifecycleProfiles.businessId, business.id),
  });
  const currentMode = (current?.mode || "unclassified") as BusinessLifecycleMode;
  assertLifecycleTransition(currentMode, "prospect");
  const requestedStage = String(input.stage || "new") as BusinessLifecycleStage;
  const stage = ["new", "qualified", "lost"].includes(requestedStage)
    ? requestedStage
    : "new";
  const actor = actorFromRequest(request);
  const lifecycle = await upsertLifecycle({
    workspaceId: workspace.id,
    businessId: business.id,
    mode: "prospect",
    stage,
    evidenceBoundary: "public-only",
    contactName: cleanText(input.contactName, 160),
    contactEmail: cleanEmail(input.contactEmail),
    assignedTo: cleanText(input.assignedTo, 160),
    nextAction: cleanText(input.nextAction, 500),
    nextActionAt: cleanText(input.nextActionAt, 40) || null,
    source: "operator-prospect-classification",
  });
  await emitSalesActivity({
    workspaceId: workspace.id,
    businessId: business.id,
    actor,
    action: "business-marked-prospect",
    detail: `${business.name} is now an explicit public-evidence prospect. The canonical business ID and all existing evidence/history were retained.`,
  });
  return lifecycleSummary(lifecycle);
}

export async function saveAgencyServiceCatalogItem(
  request: Request,
  input: {
    itemId?: unknown;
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
  },
) {
  const access = await assertRequestPermission(request, "approve");
  if (access.businessIds !== null) {
    throw new Error(
      "Workspace-wide service pricing requires unrestricted owner or admin scope.",
    );
  }
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const normalized = normalizeAgencyServiceCatalogInput(input);
  const itemId = cleanText(input.itemId, 160);
  const existing = itemId
    ? await getDb().query.agencyServiceCatalogItems.findFirst({
        where: and(
          eq(agencyServiceCatalogItems.id, itemId),
          eq(agencyServiceCatalogItems.workspaceId, workspace.id),
        ),
      })
    : null;
  if (itemId && !existing) {
    throw new Error("Catalog service was not found in this workspace.");
  }
  const timestamp = now();
  const actor = actorFromRequest(request);
  const values = {
    workspaceId: workspace.id,
    code: normalized.code,
    name: normalized.name,
    description: normalized.description,
    status: normalized.status,
    currency: normalized.currency,
    priceType: normalized.priceType,
    amount: normalized.amount,
    billingCadence: normalized.billingCadence,
    deliverablesJson: JSON.stringify(normalized.deliverables),
    eligibilityJson: JSON.stringify(normalized.eligibility),
    updatedAt: timestamp,
  };
  if (existing) {
    await getDb()
      .update(agencyServiceCatalogItems)
      .set(values)
      .where(eq(agencyServiceCatalogItems.id, existing.id));
  } else {
    await getDb()
      .insert(agencyServiceCatalogItems)
      .values({
        id: id("service"),
        ...values,
        createdBy: actor,
      });
  }
  await emitSalesActivity({
    workspaceId: workspace.id,
    actor,
    action: "agency-service-catalog-updated",
    detail: `${existing ? "Updated" : "Created"} explicit catalog service ${normalized.name}. No business proposal or execution was created.`,
  });
  const saved = await getDb().query.agencyServiceCatalogItems.findFirst({
    where: and(
      eq(agencyServiceCatalogItems.workspaceId, workspace.id),
      eq(agencyServiceCatalogItems.code, normalized.code),
    ),
  });
  if (!saved) throw new Error("Catalog service could not be persisted.");
  return catalogSummary(saved);
}

async function loadEvidenceClosure(
  businessId: string,
  rootIds: string[],
) {
  const rows = new Map<string, typeof evidenceClaims.$inferSelect>();
  let wanted = Array.from(new Set(rootIds));
  for (let depth = 0; depth < 10 && wanted.length; depth += 1) {
    const fetched = await getDb()
      .select()
      .from(evidenceClaims)
      .where(
        and(
          eq(evidenceClaims.businessId, businessId),
          inArray(evidenceClaims.id, wanted),
        ),
      );
    for (const row of fetched) rows.set(row.id, row);
    wanted = Array.from(
      new Set(
        fetched
          .flatMap((row) => jsonList(row.evidenceIdsJson).map(String))
          .filter((claimId) => !rows.has(claimId)),
      ),
    );
  }
  return Array.from(rows.values());
}

function compactEvidenceValue(row: typeof evidenceClaims.$inferSelect) {
  if (row.valueText) return row.valueText.slice(0, 1_000);
  try {
    const value = JSON.parse(row.valueJson);
    const encoded = JSON.stringify(value);
    return encoded.length <= 1_500 ? value : `${encoded.slice(0, 1_497)}…`;
  } catch {
    return row.valueJson.slice(0, 1_000);
  }
}

export async function createAgencyProposal(
  request: Request,
  input: {
    businessId?: unknown;
    catalogItemIds?: unknown;
    opportunityIds?: unknown;
    title?: unknown;
    clientName?: unknown;
    clientEmail?: unknown;
    terms?: unknown;
    validDays?: unknown;
    idempotencyKey?: unknown;
  },
) {
  const businessId = cleanText(input.businessId, 160);
  await assertRequestPermission(request, "approve", businessId);
  const { workspace, business } = await workspaceAndBusiness(
    request,
    businessId,
  );
  const lifecycle = await getDb().query.businessLifecycleProfiles.findFirst({
    where: eq(businessLifecycleProfiles.businessId, business.id),
  });
  const mode = (lifecycle?.mode || "unclassified") as BusinessLifecycleMode;
  if (mode === "unclassified") {
    throw new Error(
      "Classify this business as a prospect or managed client before compiling a proposal.",
    );
  }
  const audience = mode === "managed-client" ? "managed-client" : "prospect";
  const catalogItemIds = cleanIds(input.catalogItemIds, 12);
  const opportunityIds = cleanIds(input.opportunityIds, 8);
  if (!catalogItemIds.length || catalogItemIds.length > 12) {
    throw new Error("Select between 1 and 12 active catalog services.");
  }
  if (!opportunityIds.length || opportunityIds.length > 8) {
    throw new Error("Select between 1 and 8 current evidence-backed opportunities.");
  }
  const [catalogRows, compiler] = await Promise.all([
    getDb()
      .select()
      .from(agencyServiceCatalogItems)
      .where(
        and(
          eq(agencyServiceCatalogItems.workspaceId, workspace.id),
          eq(agencyServiceCatalogItems.status, "active"),
          inArray(agencyServiceCatalogItems.id, catalogItemIds),
        ),
      ),
    getDb().query.strategyCompilerRuns.findFirst({
      where: eq(strategyCompilerRuns.businessId, business.id),
      orderBy: [desc(strategyCompilerRuns.updatedAt)],
    }),
  ]);
  if (catalogRows.length !== catalogItemIds.length) {
    throw new Error("One or more catalog services are unavailable or inactive.");
  }
  if (!compiler) {
    throw new Error("Compile current opportunities before creating a proposal.");
  }
  const [opportunityRows, actionRows] = await Promise.all([
    getDb()
      .select()
      .from(growthOpportunities)
      .where(
        and(
          eq(growthOpportunities.compilerRunId, compiler.id),
          inArray(growthOpportunities.id, opportunityIds),
        ),
      ),
    getDb()
      .select()
      .from(growthActions)
      .where(eq(growthActions.compilerRunId, compiler.id)),
  ]);
  if (opportunityRows.length !== opportunityIds.length) {
    throw new Error(
      "Every proposal opportunity must belong to the latest Strategy Compiler run.",
    );
  }
  const actions = opportunityRows.map((opportunity) => {
    const action = actionRows.find(
      (candidate) => candidate.opportunityId === opportunity.id,
    );
    if (!action) {
      throw new Error(
        `Opportunity ${opportunity.id} has no current Growth Action contract.`,
      );
    }
    return { opportunity, action };
  });
  const rootEvidenceIds = Array.from(
    new Set(
      actions.flatMap(({ action }) =>
        jsonList(action.evidenceClaimIdsJson).map(String),
      ),
    ),
  );
  if (!rootEvidenceIds.length) {
    throw new Error("Selected actions have no canonical evidence claims.");
  }
  const evidenceRows = await loadEvidenceClosure(business.id, rootEvidenceIds);
  const access = resolveProposalEvidenceAccess({
    audience,
    rootEvidenceIds,
    claims: evidenceRows.map(
      (row): ProposalEvidenceClaim => ({
        id: row.id,
        provenance: row.provenance,
        provider: row.provider,
        qualityState: row.qualityState,
        evidenceIds: jsonList(row.evidenceIdsJson).map(String),
      }),
    ),
  });
  if (!access.eligible) {
    const reasons = Array.from(
      new Set(access.blockedEvidence.map((item) => item.reason)),
    );
    throw new Error(
      audience === "prospect"
        ? `Prospect proposal blocked: every selected action must be supported only by public evidence (${reasons.join(", ")}).`
        : `Proposal evidence boundary failed (${reasons.join(", ")}).`,
    );
  }
  const serviceLines: AgencyServiceLine[] = catalogItemIds.map((itemId) => {
    const row = catalogRows.find((item) => item.id === itemId)!;
    return {
      catalogItemId: row.id,
      code: row.code,
      name: row.name,
      description: row.description,
      currency: row.currency,
      priceType: ["fixed", "from"].includes(row.priceType)
        ? (row.priceType as "fixed" | "from")
        : "custom",
      amount: row.amount,
      billingCadence:
        row.billingCadence === "monthly" ? "monthly" : "one-time",
      deliverables: jsonList(row.deliverablesJson).map(String),
    };
  });
  const pricing = compileAgencyProposalPricing(serviceLines);
  const opportunityLines = await Promise.all(
    actions.map(async ({ opportunity, action }) => ({
      opportunityId: opportunity.id,
      title: opportunity.title,
      objective: opportunity.objective,
      reason: opportunity.reason,
      priorityScore: opportunity.priorityScore,
      evidenceCoveragePercent: opportunity.componentCoveragePercent,
      actionId: action.id,
      actionContractHash: await hashLockedObject(
        lockedActionContractFromRow(action),
      ),
      actionType: action.actionType,
      confidence: action.confidence,
      risk: action.risk,
      effort: action.effort,
      evidenceClaimIds: jsonList(action.evidenceClaimIdsJson).map(String),
      expectedValue: jsonRecord(action.expectedValueJson),
    })),
  );
  const allowed = new Set(access.allowedEvidenceIds);
  const evidenceSnapshot = evidenceRows
    .filter((row) => allowed.has(row.id))
    .sort((left, right) => left.id.localeCompare(right.id))
    .map((row) => ({
      id: row.id,
      field: row.field,
      value: compactEvidenceValue(row),
      provenance: row.provenance,
      qualityState: row.qualityState,
      provider: row.provider,
      sourceUrl: row.sourceUrl,
      observedAt: row.observedAt,
      confidence: row.confidence,
      evidenceIds: jsonList(row.evidenceIdsJson).map(String),
    }));
  const validDays = [7, 14, 30, 60, 90].includes(Number(input.validDays))
    ? Number(input.validDays)
    : 14;
  const validUntil = new Date(
    Date.now() + validDays * 86_400_000,
  ).toISOString();
  const title =
    cleanText(input.title, 220) || `${business.name} growth proposal`;
  const clientName =
    cleanText(input.clientName, 160) || lifecycle?.contactName || "";
  const clientEmail = cleanEmail(input.clientEmail || lifecycle?.contactEmail);
  const terms =
    cleanText(input.terms, 4_000) || DEFAULT_AGENCY_PROPOSAL_TERMS;
  const expectedValue = aggregateAgencyExpectedValue(
    opportunityLines.map((line) => line.expectedValue),
  );
  const snapshot = {
    schemaVersion: 1,
    engineVersion: AGENCY_SALES_VERSION,
    business: {
      id: business.id,
      name: business.name,
      category: business.category,
      city: business.city,
      country: business.country,
    },
    audience,
    evidenceBoundary:
      audience === "prospect"
        ? "prospect-public-only"
        : "managed-client-authorized-enriched",
    title,
    client: { name: clientName, email: clientEmail },
    serviceLines,
    opportunityLines,
    evidenceSnapshot,
    pricing,
    expectedValue,
    terms,
    validUntil,
    boundary: AGENCY_PROPOSAL_BOUNDARY,
  };
  const snapshotHash = await sha256Hex(stableAgencyProposalJson(snapshot));
  const idempotencyKey = cleanIdempotencyKey(input.idempotencyKey);
  const requestHash = await sha256Hex(
    stableAgencyProposalJson({
      businessId,
      catalogItemIds,
      opportunityIds,
      title,
      clientName,
      clientEmail,
      terms,
      validDays,
      snapshotHash,
    }),
  );
  const existing = await getDb().query.agencyProposals.findFirst({
    where: and(
      eq(agencyProposals.workspaceId, workspace.id),
      eq(agencyProposals.idempotencyKey, idempotencyKey),
    ),
  });
  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new Error(
        "This proposal idempotency key is already bound to a different immutable proposal snapshot.",
      );
    }
    return { proposal: proposalSummary(existing, business.name), duplicate: true };
  }
  const timestamp = now();
  const actor = actorFromRequest(request);
  const proposalId = id("proposal");
  const proposalNumber = `PROP-${timestamp.slice(0, 4)}-${proposalId
    .slice(-8)
    .toUpperCase()}`;
  await getDb().insert(agencyProposals).values({
    id: proposalId,
    workspaceId: workspace.id,
    businessId: business.id,
    proposalNumber,
    idempotencyKey,
    requestHash,
    status: "draft",
    audienceMode: audience,
    evidenceBoundary: snapshot.evidenceBoundary,
    title,
    clientName,
    clientEmail,
    currency: pricing.currency,
    serviceLinesJson: JSON.stringify(serviceLines),
    opportunityLinesJson: JSON.stringify(opportunityLines),
    evidenceSnapshotJson: JSON.stringify(evidenceSnapshot),
    pricingJson: JSON.stringify(pricing),
    expectedValueJson: JSON.stringify(expectedValue),
    snapshotHash,
    terms,
    validUntil,
    createdBy: actor,
    updatedBy: actor,
    updatedAt: timestamp,
  });
  if (mode === "prospect") {
    await upsertLifecycle({
      workspaceId: workspace.id,
      businessId: business.id,
      mode: "prospect",
      stage: "proposal-draft",
      evidenceBoundary: "public-only",
      source: "agency-proposal-created",
    });
  }
  await emitSalesActivity({
    workspaceId: workspace.id,
    businessId: business.id,
    actor,
    action: "agency-proposal-created",
    detail: `${proposalNumber} created from ${opportunityLines.length} current evidence-backed action(s) and ${serviceLines.length} explicit catalog service(s). It remains a draft and grants no execution permission.`,
  });
  const proposal = await getDb().query.agencyProposals.findFirst({
    where: eq(agencyProposals.id, proposalId),
  });
  if (!proposal) throw new Error("Proposal could not be persisted.");
  return { proposal: proposalSummary(proposal, business.name), duplicate: false };
}

async function proposalForRequest(request: Request, proposalId: string) {
  const proposal = await getDb().query.agencyProposals.findFirst({
    where: eq(agencyProposals.id, proposalId),
  });
  if (!proposal) throw new Error("Proposal was not found.");
  await assertRequestPermission(request, "approve", proposal.businessId);
  const { workspace, business } = await workspaceAndBusiness(
    request,
    proposal.businessId,
  );
  if (proposal.workspaceId !== workspace.id) {
    throw new Error("Proposal is outside this workspace.");
  }
  return { proposal, workspace, business };
}

export async function issueAgencyProposal(
  request: Request,
  proposalIdValue: unknown,
) {
  const proposalId = cleanText(proposalIdValue, 160);
  const { proposal, workspace, business } = await proposalForRequest(
    request,
    proposalId,
  );
  if (!['draft', 'sent'].includes(proposal.status)) {
    throw new Error("Only a draft or currently sent proposal can receive a new review link.");
  }
  if (proposal.status === "draft") {
    assertAgencyProposalTransition(
      proposal.status as AgencyProposalStatus,
      "sent",
    );
  }
  if (new Date(proposal.validUntil).getTime() <= Date.now()) {
    throw new Error("Proposal validity window has already expired.");
  }
  const token = randomBase64Url(48);
  const timestamp = now();
  const actor = actorFromRequest(request);
  const updated = await getDb()
    .update(agencyProposals)
    .set({
      status: "sent",
      shareTokenHash: await sha256Hex(token),
      shareExpiresAt: proposal.validUntil,
      sentAt: timestamp,
      updatedBy: actor,
      updatedAt: timestamp,
    })
    .where(
      and(
        eq(agencyProposals.id, proposal.id),
        eq(agencyProposals.status, proposal.status),
      ),
    )
    .returning();
  if (!updated.length) throw new Error("Proposal changed before its link was created.");
  const lifecycle = await getDb().query.businessLifecycleProfiles.findFirst({
    where: eq(businessLifecycleProfiles.businessId, business.id),
  });
  if (lifecycle?.mode === "prospect") {
    await upsertLifecycle({
      workspaceId: workspace.id,
      businessId: business.id,
      mode: "prospect",
      stage: "proposal-sent",
      evidenceBoundary: "public-only",
      source: "agency-proposal-sent",
    });
  }
  await emitSalesActivity({
    workspaceId: workspace.id,
    businessId: business.id,
    actor,
    action:
      proposal.status === "sent"
        ? "agency-proposal-link-rotated"
        : "agency-proposal-sent",
    detail: `${proposal.proposalNumber} received a ${proposal.status === "sent" ? "replacement " : ""}revocable hash-only review token. No email, payment, approval or execution was performed.`,
  });
  return {
    token,
    expiresAt: proposal.validUntil,
    proposal: proposalSummary(updated[0], business.name),
  };
}

export async function withdrawAgencyProposal(
  request: Request,
  proposalIdValue: unknown,
) {
  const { proposal, workspace, business } = await proposalForRequest(
    request,
    cleanText(proposalIdValue, 160),
  );
  assertAgencyProposalTransition(
    proposal.status as AgencyProposalStatus,
    "withdrawn",
  );
  const timestamp = now();
  const actor = actorFromRequest(request);
  await getDb()
    .update(agencyProposals)
    .set({
      status: "withdrawn",
      shareTokenHash: null,
      shareExpiresAt: null,
      withdrawnAt: timestamp,
      updatedBy: actor,
      updatedAt: timestamp,
    })
    .where(eq(agencyProposals.id, proposal.id));
  await emitSalesActivity({
    workspaceId: workspace.id,
    businessId: business.id,
    actor,
    action: "agency-proposal-withdrawn",
    detail: `${proposal.proposalNumber} was withdrawn and its review token revoked.`,
  });
  return { withdrawn: true };
}

export async function convertProspectToManagedClient(
  request: Request,
  input: {
    businessId?: unknown;
    proposalId?: unknown;
    confirmationNote?: unknown;
  },
) {
  const businessId = cleanText(input.businessId, 160);
  await assertRequestPermission(request, "approve", businessId);
  const { workspace, business } = await workspaceAndBusiness(
    request,
    businessId,
  );
  const lifecycle = await getDb().query.businessLifecycleProfiles.findFirst({
    where: eq(businessLifecycleProfiles.businessId, business.id),
  });
  const currentMode = (lifecycle?.mode || "unclassified") as BusinessLifecycleMode;
  assertLifecycleTransition(currentMode, "managed-client");
  const proposalId = cleanText(input.proposalId, 160);
  const confirmationNote = cleanText(input.confirmationNote, 1_000);
  const acceptedProposal = proposalId
    ? await getDb().query.agencyProposals.findFirst({
        where: and(
          eq(agencyProposals.id, proposalId),
          eq(agencyProposals.workspaceId, workspace.id),
          eq(agencyProposals.businessId, business.id),
          eq(agencyProposals.status, "accepted"),
        ),
      })
    : null;
  if (!acceptedProposal && confirmationNote.length < 12) {
    throw new Error(
      "Convert with an accepted proposal or record an explicit onboarding confirmation note of at least 12 characters.",
    );
  }
  const timestamp = now();
  const actor = actorFromRequest(request);
  const updated = await upsertLifecycle({
    workspaceId: workspace.id,
    businessId: business.id,
    mode: "managed-client",
    stage: "active",
    evidenceBoundary: "authorized-enriched",
    source: acceptedProposal
      ? `accepted-proposal:${acceptedProposal.id}`
      : "operator-confirmation",
    convertedAt: timestamp,
    convertedBy: actor,
  });
  await emitSalesActivity({
    workspaceId: workspace.id,
    businessId: business.id,
    actor,
    action: "prospect-converted-to-managed-client",
    detail: `${business.name} converted in place to managed client. Business ID ${business.id}, evidence, opportunities and history were retained; no connector, policy or workflow permission changed.`,
  });
  const hostedRows = await getDb().select().from(hostedMobileProspects).where(
    and(
      eq(hostedMobileProspects.workspaceId, workspace.id),
      eq(hostedMobileProspects.businessId, business.id),
    ),
  );
  for (const hosted of hostedRows) {
    await getDb().update(hostedMobileProspects).set({
      stage: "won",
      outcome: "Converted to managed client",
      nextAction: "Begin managed-client onboarding and connect first-party data",
      followUpAt: null,
      workflowUpdatedAt: timestamp,
      updatedAt: timestamp,
    }).where(eq(hostedMobileProspects.id, hosted.id));
    await recordHostedProspectActivity({
      workspaceId: workspace.id,
      prospectId: hosted.id,
      businessId: business.id,
      idempotencyKey: `prospect-converted:${business.id}:${acceptedProposal?.id || "operator"}`,
      activityType: "prospect-converted",
      outcome: "managed-client",
      note: "Prospect converted in place to managed client; the same Business Digital Twin, evidence and history were retained.",
      payload: { proposalId: acceptedProposal?.id || null },
      actor,
      occurredAt: timestamp,
    });
  }
  return lifecycleSummary(updated);
}

export async function getSharedAgencyProposal(tokenValue: string) {
  await ensureRuntimeSchema();
  const token = cleanText(tokenValue, 500);
  if (!token) return null;
  const proposal = await getDb().query.agencyProposals.findFirst({
    where: eq(agencyProposals.shareTokenHash, await sha256Hex(token)),
  });
  if (
    !proposal ||
    !["sent", "accepted", "declined"].includes(proposal.status) ||
    !proposal.shareExpiresAt ||
    new Date(proposal.shareExpiresAt).getTime() <= Date.now() ||
    new Date(proposal.validUntil).getTime() <= Date.now()
  ) {
    return null;
  }
  const [business, branding, response] = await Promise.all([
    getDb().query.businesses.findFirst({
      where: and(
        eq(businesses.id, proposal.businessId),
        eq(businesses.workspaceId, proposal.workspaceId),
      ),
    }),
    getDb().query.workspaceBranding.findFirst({
      where: eq(workspaceBranding.workspaceId, proposal.workspaceId),
    }),
    getDb().query.agencyProposalResponses.findFirst({
      where: eq(agencyProposalResponses.proposalId, proposal.id),
    }),
  ]);
  if (!business) return null;
  return {
    proposal: proposalSummary(proposal, business.name, response),
    business: {
      id: business.id,
      name: business.name,
      category: business.category,
      city: business.city,
      country: business.country,
    },
    branding: branding || {
      brandName: "Growth OS Studio",
      accentColor: "#D47751",
      logoUrl: "",
    },
    boundary: AGENCY_PROPOSAL_BOUNDARY,
  };
}

export async function submitAgencyProposalResponse(input: {
  token?: unknown;
  decision?: unknown;
  reviewerName?: unknown;
  reviewerEmail?: unknown;
  note?: unknown;
}) {
  const token = cleanText(input.token, 500);
  const shared = await getSharedAgencyProposal(token);
  if (!shared) throw new Error("This proposal link is unavailable or expired.");
  const decision = String(input.decision || "");
  if (!['accepted', 'declined'].includes(decision)) {
    throw new Error("Choose accept or decline.");
  }
  const reviewerName = cleanText(input.reviewerName, 160);
  if (!reviewerName) throw new Error("Reviewer name is required.");
  const reviewerEmail = cleanEmail(input.reviewerEmail);
  const note = cleanText(input.note, 2_000);
  const proposal = await getDb().query.agencyProposals.findFirst({
    where: eq(agencyProposals.id, shared.proposal.id),
  });
  if (!proposal) throw new Error("Proposal is unavailable.");
  const existing = await getDb().query.agencyProposalResponses.findFirst({
    where: eq(agencyProposalResponses.proposalId, proposal.id),
  });
  if (existing) {
    if (
      existing.decision === decision &&
      existing.reviewerName === reviewerName &&
      existing.reviewerEmail === reviewerEmail
    ) {
      return { duplicate: true, proposal: shared.proposal };
    }
    throw new Error("This exact proposal has already received a response.");
  }
  assertAgencyProposalTransition(
    proposal.status as AgencyProposalStatus,
    decision as AgencyProposalStatus,
  );
  const timestamp = now();
  const response = {
    id: id("proposal_response"),
    proposalId: proposal.id,
    workspaceId: proposal.workspaceId,
    businessId: proposal.businessId,
    decision,
    proposalSnapshotHash: proposal.snapshotHash,
    reviewerName,
    reviewerEmail,
    note,
    source: "shared-proposal",
  };
  const tokenHash = await sha256Hex(token);
  const transitioned = await getDb()
    .update(agencyProposals)
    .set({
      status: decision,
      acceptedAt: decision === "accepted" ? timestamp : null,
      declinedAt: decision === "declined" ? timestamp : null,
      updatedBy: reviewerEmail || reviewerName,
      updatedAt: timestamp,
    })
    .where(
      and(
        eq(agencyProposals.id, proposal.id),
        eq(agencyProposals.status, "sent"),
        eq(agencyProposals.shareTokenHash, tokenHash),
        eq(agencyProposals.snapshotHash, proposal.snapshotHash),
      ),
    )
    .returning({ id: agencyProposals.id });
  if (!transitioned.length) {
    const concurrent =
      await getDb().query.agencyProposalResponses.findFirst({
        where: eq(agencyProposalResponses.proposalId, proposal.id),
      });
    if (
      concurrent?.decision === decision &&
      concurrent.reviewerName === reviewerName &&
      concurrent.reviewerEmail === reviewerEmail
    ) {
      return { duplicate: true, proposal: shared.proposal };
    }
    throw new Error(
      "Proposal changed, expired, or its review link was replaced before the response was recorded.",
    );
  }
  try {
    await getDb().insert(agencyProposalResponses).values(response);
  } catch (error) {
    const concurrent =
      await getDb().query.agencyProposalResponses.findFirst({
        where: eq(agencyProposalResponses.proposalId, proposal.id),
      });
    if (
      concurrent?.decision === decision &&
      concurrent.reviewerName === reviewerName &&
      concurrent.reviewerEmail === reviewerEmail
    ) {
      return { duplicate: true, proposal: shared.proposal };
    }
    await getDb()
      .update(agencyProposals)
      .set({
        status: "sent",
        acceptedAt: null,
        declinedAt: null,
        updatedBy: proposal.updatedBy,
        updatedAt: now(),
      })
      .where(
        and(
          eq(agencyProposals.id, proposal.id),
          eq(agencyProposals.status, decision),
          eq(agencyProposals.updatedAt, timestamp),
        ),
      );
    throw error;
  }
  const lifecycle = await getDb().query.businessLifecycleProfiles.findFirst({
    where: eq(businessLifecycleProfiles.businessId, proposal.businessId),
  });
  if (lifecycle?.mode === "prospect") {
    await upsertLifecycle({
      workspaceId: proposal.workspaceId,
      businessId: proposal.businessId,
      mode: "prospect",
      stage:
        decision === "accepted" ? "proposal-accepted" : "proposal-declined",
      evidenceBoundary: "public-only",
      source: `agency-proposal-${decision}`,
    });
  }
  const hostedRows = await getDb().select().from(hostedMobileProspects).where(
    and(
      eq(hostedMobileProspects.workspaceId, proposal.workspaceId),
      eq(hostedMobileProspects.businessId, proposal.businessId),
    ),
  );
  for (const hosted of hostedRows) {
    await getDb().update(hostedMobileProspects).set({
      stage: decision === "accepted" ? "proposal-accepted" : "proposal-declined",
      outcome: decision === "accepted" ? "Proposal accepted" : "Proposal declined",
      nextAction: decision === "accepted"
        ? "Convert accepted prospect to managed client"
        : "Review decline note and decide whether to close or revise scope",
      followUpAt: null,
      workflowUpdatedAt: timestamp,
      updatedAt: timestamp,
    }).where(eq(hostedMobileProspects.id, hosted.id));
    await recordHostedProspectActivity({
      workspaceId: proposal.workspaceId,
      prospectId: hosted.id,
      businessId: proposal.businessId,
      idempotencyKey: `proposal-response:${proposal.id}:${decision}`,
      activityType: `proposal-${decision}`,
      outcome: decision,
      note: `${proposal.proposalNumber} was ${decision} by ${reviewerName}. Commercial response is recorded separately from payment and execution authorization.`,
      payload: { proposalId: proposal.id, proposalSnapshotHash: proposal.snapshotHash, reviewerEmail },
      actor: reviewerEmail || reviewerName,
      occurredAt: timestamp,
    });
  }
  await emitSalesActivity({
    workspaceId: proposal.workspaceId,
    businessId: proposal.businessId,
    actor: reviewerEmail || reviewerName,
    action: `agency-proposal-${decision}`,
    detail: `${proposal.proposalNumber} was ${decision} against immutable snapshot ${proposal.snapshotHash}. This response does not authorize payment or Growth Action execution.`,
  });
  const updated = await getDb().query.agencyProposals.findFirst({
    where: eq(agencyProposals.id, proposal.id),
  });
  return {
    duplicate: false,
    proposal: updated
      ? proposalSummary(updated, shared.business.name, {
          ...response,
          createdAt: timestamp,
        })
      : shared.proposal,
  };
}
