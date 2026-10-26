import { and, desc, eq, gte, inArray, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  activityEvents,
  agencyOrderPortals,
  agencyOrderQualificationRuns,
  agencyOrderRequests,
  agencyServiceCatalogItems,
  businessLifecycleProfiles,
  businesses,
  growthActions,
  strategyCompilerRuns,
  workspaceBranding,
} from "@/db/schema";
import {
  assertRequestPermission,
  permissionsForRole,
} from "./access";
import {
  AGENCY_ORDER_BOUNDARY,
  AGENCY_ORDER_PRIVACY_NOTICE,
  AGENCY_ORDER_VERSION,
  matchAgencyOrderCandidates,
  normalizeAgencyOrderIntake,
  normalizeAgencyOrderPortalInput,
  normalizeAgencyServiceEligibility,
  qualifyAgencyOrder,
  stableAgencyOrderJson,
  type AgencyOrderQualificationService,
  type NormalizedAgencyOrderIntake,
} from "./agency-order-contract";
import {
  createAgencyProposal,
  markBusinessAsProspect,
} from "./agency-sales-pipeline";
import { createBusiness, ensureWorkspaceIdentity } from "./product-data";
import { randomBase64Url, sha256Hex } from "./public-api-contract";
import { actorFromRequest } from "./runtime";
import { enqueueWebhookEventFromActivity } from "./webhook-delivery";
import {clientServiceEstimate} from './client-service-estimate';

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;

function cleanText(value: unknown, limit: number) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}

function cleanIds(value: unknown, maximum: number) {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(value.map((item) => cleanText(item, 160)).filter(Boolean)),
  )
    .sort()
    .slice(0, maximum + 1);
}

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

async function emitOrderActivity(input: {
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

function portalSummary(row: typeof agencyOrderPortals.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    headline: row.headline,
    introduction: row.introduction,
    catalogItemIds: jsonList(row.catalogItemIdsJson).map(String),
    defaultCountry: row.defaultCountry,
    validUntil: row.validUntil,
    activatedAt: row.activatedAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function catalogOrderSummary(
  row: typeof agencyServiceCatalogItems.$inferSelect,
) {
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
    eligibility: normalizeAgencyServiceEligibility(
      jsonRecord(row.eligibilityJson),
    ),
  };
}

function qualificationSummary(
  row: typeof agencyOrderQualificationRuns.$inferSelect | null | undefined,
) {
  return row
    ? {
        id: row.id,
        engineVersion: row.engineVersion,
        outcome: row.outcome,
        serviceResults: jsonList(row.serviceResultsJson),
        recommendedServiceIds: jsonList(
          row.recommendedServiceIdsJson,
        ).map(String),
        missingPrerequisites: jsonList(
          row.missingPrerequisitesJson,
        ).map(String),
        proposalReady: row.proposalReady,
        qualificationHash: row.qualificationHash,
        boundary: row.boundary,
        createdAt: row.createdAt,
      }
    : null;
}

function requestSummary(
  row: typeof agencyOrderRequests.$inferSelect,
  qualification?: typeof agencyOrderQualificationRuns.$inferSelect | null,
) {
  const snapshot = jsonRecord(row.intakeSnapshotJson);
  const intake =
    snapshot.intake && typeof snapshot.intake === "object"
      ? (snapshot.intake as Record<string, unknown>)
      : {};
  return {
    id: row.id,
    portalId: row.portalId,
    publicReference: row.publicReference,
    status: row.status,
    linkedBusinessId: row.linkedBusinessId,
    proposalId: row.proposalId,
    contactName: row.contactName,
    contactEmail: row.contactEmail,
    contactPhone: row.contactPhone,
    businessName: row.businessName,
    category: row.category,
    city: row.city,
    country: row.country,
    website: row.website,
    goal: row.goal,
    goalDetail: String(intake.goalDetail || ""),
    budgetAmount: row.budgetAmount,
    budgetCurrency: row.budgetCurrency,
    budgetCadence: row.budgetCadence,
    autonomyPreference: row.autonomyPreference,
    desiredStart: String(intake.desiredStart || "exploring"),
    capacityNote: String(intake.capacityNote || ""),
    selectedServiceIds: jsonList(row.selectedServiceIdsJson).map(String),
    clientPlan: snapshot.clientPlan && typeof snapshot.clientPlan==='object' ? snapshot.clientPlan as {snapshotId:string;selection:{runtime:string;modules:string[];solutionIds?:string[];providerChoices?:Record<string,string>};estimate:{totals:Array<{currency:string;cadence:string;amount:number;from:boolean;quoted:number}>}} : null,
    intakeHash: row.intakeHash,
    consentVersion: row.consentVersion,
    submittedAt: row.submittedAt,
    linkedAt: row.linkedAt,
    linkedBy: row.linkedBy,
    proposalAt: row.proposalAt,
    closedAt: row.closedAt,
    qualification: qualificationSummary(qualification),
  };
}

async function portalForWorkspace(portalId: string, workspaceId: string) {
  const portal = await getDb().query.agencyOrderPortals.findFirst({
    where: and(
      eq(agencyOrderPortals.id, portalId),
      eq(agencyOrderPortals.workspaceId, workspaceId),
    ),
  });
  if (!portal) throw new Error("Order portal was not found in this workspace.");
  return portal;
}

async function requestForWorkspace(requestId: string, workspaceId: string) {
  const order = await getDb().query.agencyOrderRequests.findFirst({
    where: and(
      eq(agencyOrderRequests.id, requestId),
      eq(agencyOrderRequests.workspaceId, workspaceId),
    ),
  });
  if (!order) throw new Error("Order request was not found in this workspace.");
  return order;
}

async function unrestrictedOrderAccess(request: Request) {
  const access = await assertRequestPermission(request, "approve");
  if (access.businessIds !== null) {
    throw new Error(
      "Workspace-wide order intake requires unrestricted owner or admin scope.",
    );
  }
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  return { access, workspace };
}

export async function getAgencyOrderState(request: Request) {
  await ensureRuntimeSchema();
  const access = await assertRequestPermission(request, "read");
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const canManageWorkspaceOrders =
    permissionsForRole(access.role).canApprove && access.businessIds === null;
  const requestRowsPromise = canManageWorkspaceOrders
    ? getDb()
        .select()
        .from(agencyOrderRequests)
        .where(eq(agencyOrderRequests.workspaceId, workspace.id))
        .orderBy(desc(agencyOrderRequests.updatedAt))
        .limit(200)
    : access.businessIds === null
      ? getDb()
          .select()
          .from(agencyOrderRequests)
          .where(
            and(
              eq(agencyOrderRequests.workspaceId, workspace.id),
              isNotNull(agencyOrderRequests.linkedBusinessId),
            ),
          )
          .orderBy(desc(agencyOrderRequests.updatedAt))
          .limit(200)
      : access.businessIds.length
        ? getDb()
            .select()
            .from(agencyOrderRequests)
            .where(
              and(
                eq(agencyOrderRequests.workspaceId, workspace.id),
                inArray(
                  agencyOrderRequests.linkedBusinessId,
                  access.businessIds,
                ),
              ),
            )
            .orderBy(desc(agencyOrderRequests.updatedAt))
            .limit(200)
        : Promise.resolve(
            [] as Array<typeof agencyOrderRequests.$inferSelect>,
          );
  const [portalRows, requestRows, catalogRows, businessRows] = await Promise.all([
    canManageWorkspaceOrders
      ? getDb()
          .select()
          .from(agencyOrderPortals)
          .where(eq(agencyOrderPortals.workspaceId, workspace.id))
          .orderBy(desc(agencyOrderPortals.updatedAt))
          .limit(50)
      : Promise.resolve([]),
    requestRowsPromise,
    canManageWorkspaceOrders
      ? getDb()
          .select()
          .from(agencyServiceCatalogItems)
          .where(eq(agencyServiceCatalogItems.workspaceId, workspace.id))
          .orderBy(desc(agencyServiceCatalogItems.updatedAt))
      : Promise.resolve([]),
    getDb()
      .select()
      .from(businesses)
      .where(eq(businesses.workspaceId, workspace.id)),
  ]);
  const visibleBusinessIds =
    access.businessIds === null ? null : new Set(access.businessIds);
  const visibleRequests = requestRows.filter(
    (order) =>
      canManageWorkspaceOrders ||
      (order.linkedBusinessId &&
        (visibleBusinessIds === null ||
          visibleBusinessIds.has(order.linkedBusinessId))),
  );
  const qualificationIds = visibleRequests
    .map((order) => order.qualificationRunId)
    .filter((value): value is string => Boolean(value));
  const qualificationRows = qualificationIds.length
    ? await getDb()
        .select()
        .from(agencyOrderQualificationRuns)
        .where(inArray(agencyOrderQualificationRuns.id, qualificationIds))
    : [];
  const visibleBusinesses =
    visibleBusinessIds === null
      ? businessRows
      : businessRows.filter((business) => visibleBusinessIds.has(business.id));
  const orders = visibleRequests.map((order) => ({
    ...requestSummary(
      order,
      qualificationRows.find(
        (qualification) => qualification.id === order.qualificationRunId,
      ),
    ),
    candidates: order.linkedBusinessId
      ? []
      : matchAgencyOrderCandidates(
          {
            businessName: order.businessName,
            city: order.city,
            country: order.country,
            website: order.website,
          },
          visibleBusinesses,
        ),
  }));
  return {
    engineVersion: AGENCY_ORDER_VERSION,
    generatedAt: now(),
    canManageWorkspaceOrders,
    summary: {
      activePortals: portalRows.filter((portal) => portal.status === "active")
        .length,
      unlinkedRequests: orders.filter(
        (order) => !order.linkedBusinessId && order.status !== "closed",
      ).length,
      needsReview: orders.filter((order) =>
        ["manual-review", "partial-fit", "not-fit", "reviewing"].includes(
          order.status,
        ),
      ).length,
      proposalReady: orders.filter(
        (order) => order.qualification?.proposalReady,
      ).length,
      proposalDrafts: orders.filter((order) => order.status === "proposal-draft")
        .length,
    },
    portals: portalRows.map(portalSummary),
    catalog: catalogRows.map(catalogOrderSummary),
    businesses: visibleBusinesses.map((business) => ({
      id: business.id,
      name: business.name,
      category: business.category,
      city: business.city,
      country: business.country,
      website: business.website,
    })),
    orders,
    boundary: AGENCY_ORDER_BOUNDARY,
  };
}

export async function saveAgencyOrderPortal(
  request: Request,
  input: {
    portalId?: unknown;
    name?: unknown;
    headline?: unknown;
    introduction?: unknown;
    catalogItemIds?: unknown;
    defaultCountry?: unknown;
    validDays?: unknown;
  },
) {
  const { workspace } = await unrestrictedOrderAccess(request);
  const normalized = normalizeAgencyOrderPortalInput(input);
  const catalogRows = await getDb()
    .select()
    .from(agencyServiceCatalogItems)
    .where(
      and(
        eq(agencyServiceCatalogItems.workspaceId, workspace.id),
        eq(agencyServiceCatalogItems.status, "active"),
        inArray(
          agencyServiceCatalogItems.id,
          normalized.catalogItemIds,
        ),
      ),
    );
  if (
    catalogRows.length !== normalized.catalogItemIds.length ||
    catalogRows.some(
      (row) =>
        !normalizeAgencyServiceEligibility(jsonRecord(row.eligibilityJson))
          .orderable,
    )
  ) {
    throw new Error(
      "Every portal service must be active and explicitly available for public ordering.",
    );
  }
  const portalId = cleanText(input.portalId, 160);
  const existing = portalId
    ? await portalForWorkspace(portalId, workspace.id)
    : null;
  const savedPortalId = existing?.id || id("order_portal");
  const timestamp = now();
  const actor = actorFromRequest(request);
  const validUntil = new Date(
    Date.now() + normalized.validDays * 86_400_000,
  ).toISOString();
  if (existing) {
    await getDb()
      .update(agencyOrderPortals)
      .set({
        name: normalized.name,
        headline: normalized.headline,
        introduction: normalized.introduction,
        catalogItemIdsJson: JSON.stringify(normalized.catalogItemIds),
        defaultCountry: normalized.defaultCountry,
        validUntil,
        updatedBy: actor,
        updatedAt: timestamp,
      })
      .where(eq(agencyOrderPortals.id, existing.id));
  } else {
    await getDb().insert(agencyOrderPortals).values({
      id: savedPortalId,
      workspaceId: workspace.id,
      name: normalized.name,
      status: "draft",
      headline: normalized.headline,
      introduction: normalized.introduction,
      catalogItemIdsJson: JSON.stringify(normalized.catalogItemIds),
      defaultCountry: normalized.defaultCountry,
      validUntil,
      createdBy: actor,
      updatedBy: actor,
      updatedAt: timestamp,
    });
  }
  await emitOrderActivity({
    workspaceId: workspace.id,
    actor,
    action: "agency-order-portal-updated",
    detail: `${existing ? "Updated" : "Created"} client order portal ${normalized.name}. No public link, business, proposal, payment or execution was created automatically.`,
  });
  const saved = await getDb().query.agencyOrderPortals.findFirst({
    where: and(
      eq(agencyOrderPortals.workspaceId, workspace.id),
      eq(agencyOrderPortals.id, savedPortalId),
    ),
  });
  if (!saved) throw new Error("Order portal could not be persisted.");
  return portalSummary(saved);
}

export async function issueAgencyOrderPortal(
  request: Request,
  portalIdValue: unknown,
) {
  const { workspace } = await unrestrictedOrderAccess(request);
  const portal = await portalForWorkspace(
    cleanText(portalIdValue, 160),
    workspace.id,
  );
  if (portal.status === "revoked") {
    throw new Error("A revoked order portal cannot be reactivated. Create a new portal.");
  }
  if (new Date(portal.validUntil).getTime() <= Date.now()) {
    throw new Error("Save the portal again to establish a new validity window.");
  }
  const token = randomBase64Url(48);
  const actor = actorFromRequest(request);
  const timestamp = now();
  const updated = await getDb()
    .update(agencyOrderPortals)
    .set({
      status: "active",
      shareTokenHash: await sha256Hex(token),
      activatedAt: timestamp,
      updatedBy: actor,
      updatedAt: timestamp,
    })
    .where(
      and(
        eq(agencyOrderPortals.id, portal.id),
        eq(agencyOrderPortals.status, portal.status),
      ),
    )
    .returning();
  if (!updated.length) {
    throw new Error("Order portal changed before its link was created.");
  }
  await emitOrderActivity({
    workspaceId: workspace.id,
    actor,
    action:
      portal.status === "active"
        ? "agency-order-portal-link-rotated"
        : "agency-order-portal-activated",
    detail: `${portal.name} received a ${portal.status === "active" ? "replacement " : ""}revocable hash-only intake link. Growth OS sent no message and granted no authority.`,
  });
  return {
    token,
    expiresAt: portal.validUntil,
    portal: portalSummary(updated[0]),
  };
}

export async function revokeAgencyOrderPortal(
  request: Request,
  portalIdValue: unknown,
) {
  const { workspace } = await unrestrictedOrderAccess(request);
  const portal = await portalForWorkspace(
    cleanText(portalIdValue, 160),
    workspace.id,
  );
  if (portal.status === "revoked") return { revoked: true, duplicate: true };
  const timestamp = now();
  const actor = actorFromRequest(request);
  await getDb()
    .update(agencyOrderPortals)
    .set({
      status: "revoked",
      shareTokenHash: null,
      revokedAt: timestamp,
      updatedBy: actor,
      updatedAt: timestamp,
    })
    .where(eq(agencyOrderPortals.id, portal.id));
  await emitOrderActivity({
    workspaceId: workspace.id,
    actor,
    action: "agency-order-portal-revoked",
    detail: `${portal.name} was revoked. Existing intake receipts remain auditable; the public token no longer resolves.`,
  });
  return { revoked: true, duplicate: false };
}

export async function getPublicAgencyOrderPortal(tokenValue: string) {
  await ensureRuntimeSchema();
  const token = cleanText(tokenValue, 500);
  if (!token) return null;
  const portal = await getDb().query.agencyOrderPortals.findFirst({
    where: eq(agencyOrderPortals.shareTokenHash, await sha256Hex(token)),
  });
  if (
    !portal ||
    portal.status !== "active" ||
    new Date(portal.validUntil).getTime() <= Date.now()
  ) {
    return null;
  }
  const catalogItemIds = jsonList(portal.catalogItemIdsJson).map(String);
  const [catalogRows, branding] = await Promise.all([
    catalogItemIds.length
      ? getDb()
          .select()
          .from(agencyServiceCatalogItems)
          .where(
            and(
              eq(agencyServiceCatalogItems.workspaceId, portal.workspaceId),
              eq(agencyServiceCatalogItems.status, "active"),
              inArray(agencyServiceCatalogItems.id, catalogItemIds),
            ),
          )
      : Promise.resolve([]),
    getDb().query.workspaceBranding.findFirst({
      where: eq(workspaceBranding.workspaceId, portal.workspaceId),
    }),
  ]);
  const catalog = catalogRows
    .map(catalogOrderSummary)
    .filter((service) => service.eligibility.orderable)
    .sort(
      (left, right) =>
        catalogItemIds.indexOf(left.id) - catalogItemIds.indexOf(right.id),
    );
  if (!catalog.length) return null;
  return {
    portal: portalSummary(portal),
    services: catalog.map((service) => ({
      id: service.id,
      name: service.name,
      description: service.description,
      currency: service.currency,
      priceType: service.priceType,
      amount: service.amount,
      billingCadence: service.billingCadence,
      deliverables: service.deliverables,
    })),
    branding: branding || {
      brandName: "Growth OS Studio",
      accentColor: "#D47751",
      logoUrl: "",
    },
    privacyNotice: AGENCY_ORDER_PRIVACY_NOTICE,
    boundary: AGENCY_ORDER_BOUNDARY,
  };
}

function serviceSnapshotFromPublic(
  service: ReturnType<typeof catalogOrderSummary>,
): AgencyOrderQualificationService {
  return {
    id: service.id,
    name: service.name,
    currency: service.currency,
    priceType: ["fixed", "from"].includes(service.priceType)
      ? (service.priceType as "fixed" | "from")
      : "custom",
    amount: service.amount,
    billingCadence:
      service.billingCadence === "monthly" ? "monthly" : "one-time",
    eligibility: service.eligibility,
  };
}

async function persistQualification(
  order: typeof agencyOrderRequests.$inferSelect,
  actor: string,
) {
  const snapshot = jsonRecord(order.intakeSnapshotJson);
  const intake = snapshot.intake as NormalizedAgencyOrderIntake | undefined;
  const serviceSnapshot = Array.isArray(snapshot.services)
    ? (snapshot.services as AgencyOrderQualificationService[])
    : [];
  if (!intake || !serviceSnapshot.length) {
    throw new Error("Order intake snapshot is incomplete and cannot be qualified.");
  }
  let compilerId = "";
  let actionIds: string[] = [];
  if (order.linkedBusinessId) {
    const compiler = await getDb().query.strategyCompilerRuns.findFirst({
      where: eq(strategyCompilerRuns.businessId, order.linkedBusinessId),
      orderBy: [desc(strategyCompilerRuns.updatedAt)],
    });
    compilerId = compiler?.id || "";
    if (compiler) {
      actionIds = (
        await getDb()
          .select({ id: growthActions.id })
          .from(growthActions)
          .where(eq(growthActions.compilerRunId, compiler.id))
      )
        .map((row) => row.id)
        .sort();
    }
  }
  const inputHash = await sha256Hex(
    stableAgencyOrderJson({
      intakeHash: order.intakeHash,
      linkedBusinessId: order.linkedBusinessId || "",
      compilerId,
      actionIds,
      serviceSnapshot,
    }),
  );
  const existing = await getDb().query.agencyOrderQualificationRuns.findFirst({
    where: and(
      eq(agencyOrderQualificationRuns.orderRequestId, order.id),
      eq(agencyOrderQualificationRuns.inputHash, inputHash),
    ),
  });
  if (existing) {
    if (order.qualificationRunId !== existing.id) {
      await getDb()
        .update(agencyOrderRequests)
        .set({ qualificationRunId: existing.id, updatedAt: now() })
        .where(eq(agencyOrderRequests.id, order.id));
    }
    return { qualification: qualificationSummary(existing), duplicate: true };
  }
  const result = qualifyAgencyOrder({
    intake,
    services: serviceSnapshot,
    linkedBusinessId: order.linkedBusinessId || "",
    currentActionCount: actionIds.length,
  });
  const qualificationHash = await sha256Hex(stableAgencyOrderJson(result));
  const qualificationId = id("order_qualification");
  const timestamp = now();
  await getDb().insert(agencyOrderQualificationRuns).values({
    id: qualificationId,
    workspaceId: order.workspaceId,
    orderRequestId: order.id,
    businessId: order.linkedBusinessId,
    engineVersion: AGENCY_ORDER_VERSION,
    inputHash,
    outcome: result.outcome,
    serviceResultsJson: JSON.stringify(result.serviceResults),
    recommendedServiceIdsJson: JSON.stringify(result.recommendedServiceIds),
    missingPrerequisitesJson: JSON.stringify(result.missingPrerequisites),
    proposalReady: result.proposalReady,
    qualificationHash,
    boundary: result.boundary,
    createdBy: actor,
  });
  await getDb()
    .update(agencyOrderRequests)
    .set({
      qualificationRunId: qualificationId,
      status: ["proposal-draft", "closed"].includes(order.status)
        ? order.status
        : result.outcome,
      updatedAt: timestamp,
    })
    .where(eq(agencyOrderRequests.id, order.id));
  await emitOrderActivity({
    workspaceId: order.workspaceId,
    businessId: order.linkedBusinessId,
    actor,
    action: "agency-order-qualified",
    detail: `${order.publicReference} received deterministic ${result.outcome} qualification ${qualificationHash}. Proposal readiness is ${result.proposalReady ? "true" : "false"}; no price, proposal, payment or execution was invented.`,
  });
  const persisted = await getDb().query.agencyOrderQualificationRuns.findFirst({
    where: eq(agencyOrderQualificationRuns.id, qualificationId),
  });
  return {
    qualification: qualificationSummary(persisted),
    duplicate: false,
  };
}

export async function submitPublicAgencyOrder(
  tokenValue: string,
  input: Record<string, unknown>,
  clientPlan?: {businessId:string;snapshotId:string;selection:unknown;solutionScope?:unknown;estimate:ReturnType<typeof clientServiceEstimate>},
  welcomePlan?: Record<string,unknown>,
) {
  const shared = await getPublicAgencyOrderPortal(tokenValue);
  if (!shared) throw new Error("This order portal is unavailable or expired.");
  const normalized = normalizeAgencyOrderIntake(
    input,
    shared.services.map((service) => service.id),
  );
  const portal = await getDb().query.agencyOrderPortals.findFirst({
    where: eq(agencyOrderPortals.id, shared.portal.id),
  });
  if (
    !portal ||
    portal.status !== "active" ||
    new Date(portal.validUntil).getTime() <= Date.now()
  ) {
    throw new Error("This order portal is unavailable or expired.");
  }
  const serviceIds = new Set(normalized.selectedServiceIds);
  if(clientPlan){
    const target=await getDb().query.businesses.findFirst({where:and(eq(businesses.id,clientPlan.businessId),eq(businesses.workspaceId,portal.workspaceId))});
    if(!target)throw Error('The client plan business no longer belongs to this workspace.');
  }
  const catalogRows = await getDb()
    .select()
    .from(agencyServiceCatalogItems)
    .where(
      and(
        eq(agencyServiceCatalogItems.workspaceId, portal.workspaceId),
        eq(agencyServiceCatalogItems.status, "active"),
        inArray(
          agencyServiceCatalogItems.id,
          normalized.selectedServiceIds,
        ),
      ),
    );
  const services = catalogRows
    .map(catalogOrderSummary)
    .filter(
      (service) =>
        serviceIds.has(service.id) && service.eligibility.orderable,
    )
    .map(serviceSnapshotFromPublic);
  if (services.length !== normalized.selectedServiceIds.length) {
    throw new Error("One or more selected services are no longer available.");
  }
  if(welcomePlan){const cart=welcomePlan.cart as Array<{serviceId:string;name:string;amount:number|null;currency:string;cadence:string}>;if(!Array.isArray(cart)||cart.length!==services.length||services.some(row=>!cart.some(item=>item.serviceId===row.id&&item.name===row.name&&item.amount===row.amount&&item.currency===row.currency&&item.cadence===row.billingCadence)))throw Error('Starting prices changed during confirmation. Reload and review the current estimate.');}
  if(clientPlan&&stableAgencyOrderJson(clientServiceEstimate(catalogRows.map(catalogOrderSummary),normalized.selectedServiceIds))!==stableAgencyOrderJson(clientPlan.estimate))throw Error('The service catalog changed during confirmation. Reload and review the current estimate.');
  const snapshot = {
    schemaVersion: 1,
    engineVersion: AGENCY_ORDER_VERSION,
    portal: {
      id: portal.id,
      name: portal.name,
      headline: portal.headline,
    },
    intake: normalized,
    services,
    boundary: AGENCY_ORDER_BOUNDARY,
    privacyNotice: AGENCY_ORDER_PRIVACY_NOTICE,
    ...(clientPlan?{clientPlan}:{}),
    ...(welcomePlan?{welcomePlan}:{}),
  };
  const intakeHash = await sha256Hex(stableAgencyOrderJson(snapshot));
  const requestHash = await sha256Hex(
    stableAgencyOrderJson({
      portalId: portal.id,
      idempotencyKey: normalized.idempotencyKey,
      intakeHash,
    }),
  );
  const existing = await getDb().query.agencyOrderRequests.findFirst({
    where: and(
      eq(agencyOrderRequests.portalId, portal.id),
      eq(agencyOrderRequests.idempotencyKey, normalized.idempotencyKey),
    ),
  });
  if (existing) {
    if (existing.requestHash !== requestHash) {
      throw new Error(
        "This order submission key is already bound to different intake data.",
      );
    }
    return {
      duplicate: true,
      reference: existing.publicReference,
      status: "received",
      boundary: AGENCY_ORDER_BOUNDARY,
    };
  }
  const recentPortalRequests = await getDb()
    .select({ contactEmail: agencyOrderRequests.contactEmail })
    .from(agencyOrderRequests)
    .where(
      and(
        eq(agencyOrderRequests.portalId, portal.id),
        gte(
          agencyOrderRequests.submittedAt,
          new Date(Date.now() - 3_600_000).toISOString(),
        ),
      ),
    )
    .limit(101);
  if (
    recentPortalRequests.length >= 100 ||
    recentPortalRequests.filter(
      (request) => request.contactEmail === normalized.contactEmail,
    ).length >= 5
  ) {
    throw new Error(
      "This intake portal has received too many recent requests. Try again later.",
    );
  }
  const timestamp = now();
  const orderId = id("order_request");
  const publicReference = `REQ-${timestamp.slice(0, 4)}-${orderId
    .slice(-8)
    .toUpperCase()}`;
  try {
    const insertOrder=getDb().insert(agencyOrderRequests).values({
      id: orderId,
      workspaceId: portal.workspaceId,
      portalId: portal.id,
      publicReference,
      idempotencyKey: normalized.idempotencyKey,
      requestHash,
      status: "new",
      ...(clientPlan?{linkedBusinessId:clientPlan.businessId,source:'client-plan',linkedAt:timestamp,linkedBy:'operator-issued-client-plan'}:{}),
      ...(welcomePlan?{source:'welcome-intake'}:{}),
      contactName: normalized.contactName,
      contactEmail: normalized.contactEmail,
      contactPhone: normalized.contactPhone,
      businessName: normalized.businessName,
      category: normalized.category,
      city: normalized.city,
      country: normalized.country,
      website: normalized.website,
      goal: normalized.goal,
      budgetAmount: normalized.budgetAmount,
      budgetCurrency: normalized.budgetCurrency,
      budgetCadence: normalized.budgetCadence,
      autonomyPreference: normalized.autonomyPreference,
      selectedServiceIdsJson: JSON.stringify(
        normalized.selectedServiceIds,
      ),
      intakeSnapshotJson: JSON.stringify(snapshot),
      intakeHash,
      consentVersion: normalized.consentVersion,
      submittedAt: timestamp,
      updatedAt: timestamp,
    });
    if(clientPlan||welcomePlan)await getDb().batch([insertOrder,getDb().insert(activityEvents).values({id:'client-plan-order:'+orderId,workspaceId:portal.workspaceId,businessId:clientPlan?.businessId||null,actor:'client-plan-visitor',action:'agency-order-received',detail:`${publicReference} received with saved plan ${clientPlan?.snapshotId||'welcome intake'}. Review the selected services and contact the requester. No payment or deployment was authorized.`,createdAt:timestamp})]);
    else await insertOrder;
  } catch (error) {
    const concurrent = await getDb().query.agencyOrderRequests.findFirst({
      where: and(
        eq(agencyOrderRequests.portalId, portal.id),
        eq(agencyOrderRequests.idempotencyKey, normalized.idempotencyKey),
      ),
    });
    if (concurrent?.requestHash === requestHash) {
      return {
        duplicate: true,
        reference: concurrent.publicReference,
        status: "received",
        boundary: AGENCY_ORDER_BOUNDARY,
      };
    }
    throw error;
  }
  if(!clientPlan&&!welcomePlan)await emitOrderActivity({
    workspaceId: portal.workspaceId,
    actor: "public-order-portal",
    action: "agency-order-received",
    detail: `${publicReference} was received through a consented public order portal as immutable intake ${intakeHash}. It is not a contract, business match, payment, proposal or execution instruction.`,
  });
  const order = await getDb().query.agencyOrderRequests.findFirst({
    where: eq(agencyOrderRequests.id, orderId),
  });
  if (!order) throw new Error("Order request could not be persisted.");
  // A received client request and its inbox event are already durable. A
  // downstream qualification failure must not disguise that as a failed order.
  // Staff can rerun qualification from the order center.
  let qualification = 'complete';
  try { await persistQualification(order, "deterministic-order-engine"); }
  catch(error) { if(!clientPlan&&!welcomePlan)throw error; qualification = 'pending-review'; }
  return {
    duplicate: false,
    reference: publicReference,
    status: "received",
    qualification,
    boundary: AGENCY_ORDER_BOUNDARY,
  };
}

export async function rerunAgencyOrderQualification(
  request: Request,
  orderRequestIdValue: unknown,
) {
  const orderRequestId = cleanText(orderRequestIdValue, 160);
  const access = await assertRequestPermission(request, "approve");
  if (access.businessIds !== null && !orderRequestId) {
    throw new Error("Order request is required.");
  }
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const order = await requestForWorkspace(orderRequestId, workspace.id);
  if (order.linkedBusinessId) {
    await assertRequestPermission(request, "approve", order.linkedBusinessId);
  } else if (access.businessIds !== null) {
    throw new Error("Unlinked order requests require unrestricted workspace scope.");
  }
  return persistQualification(order, actorFromRequest(request));
}

async function linkOrder(
  request: Request,
  order: typeof agencyOrderRequests.$inferSelect,
  businessId: string,
) {
  await assertRequestPermission(request, "approve", businessId);
  const business = await getDb().query.businesses.findFirst({
    where: and(
      eq(businesses.id, businessId),
      eq(businesses.workspaceId, order.workspaceId),
    ),
  });
  if (!business) throw new Error("Business was not found in this workspace.");
  if (order.linkedBusinessId && order.linkedBusinessId !== businessId) {
    throw new Error(
      "This order is already linked. Re-linking requires a dedicated correction workflow.",
    );
  }
  if (order.linkedBusinessId === businessId) {
    return {
      businessId,
      qualification: await persistQualification(
        order,
        actorFromRequest(request),
      ),
      duplicate: true,
    };
  }
  const actor = actorFromRequest(request);
  const timestamp = now();
  await getDb()
    .update(agencyOrderRequests)
    .set({
      linkedBusinessId: businessId,
      status: "reviewing",
      linkedAt: timestamp,
      linkedBy: actor,
      updatedAt: timestamp,
    })
    .where(eq(agencyOrderRequests.id, order.id));
  const lifecycle = await getDb().query.businessLifecycleProfiles.findFirst({
    where: eq(businessLifecycleProfiles.businessId, businessId),
  });
  if (!lifecycle || lifecycle.mode === "unclassified") {
    await markBusinessAsProspect(request, {
      businessId,
      stage: "qualified",
      contactName: order.contactName,
      contactEmail: order.contactEmail,
      nextAction: "Review client order qualification and compile current opportunities",
    });
  }
  await emitOrderActivity({
    workspaceId: order.workspaceId,
    businessId,
    actor,
    action: "agency-order-linked",
    detail: `${order.publicReference} was explicitly linked to existing Business Digital Twin ${businessId}. Intake fields did not overwrite canonical business evidence or permissions.`,
  });
  const linked = await getDb().query.agencyOrderRequests.findFirst({
    where: eq(agencyOrderRequests.id, order.id),
  });
  if (!linked) throw new Error("Linked order could not be reloaded.");
  const qualification = await persistQualification(linked, actor);
  return { businessId, qualification };
}

export async function linkAgencyOrderToBusiness(
  request: Request,
  input: { orderRequestId?: unknown; businessId?: unknown },
) {
  const businessId = cleanText(input.businessId, 160);
  const access = await assertRequestPermission(request, "approve", businessId);
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const order = await requestForWorkspace(
    cleanText(input.orderRequestId, 160),
    workspace.id,
  );
  return linkOrder(request, order, businessId);
}

export async function createProspectFromAgencyOrder(
  request: Request,
  orderRequestIdValue: unknown,
) {
  const { access, workspace } = await unrestrictedOrderAccess(request);
  const order = await requestForWorkspace(
    cleanText(orderRequestIdValue, 160),
    workspace.id,
  );
  if (order.linkedBusinessId) {
    throw new Error("This order request is already linked to a business.");
  }
  const businessRows = await getDb()
    .select()
    .from(businesses)
    .where(eq(businesses.workspaceId, workspace.id));
  const candidates = matchAgencyOrderCandidates(
    {
      businessName: order.businessName,
      city: order.city,
      country: order.country,
      website: order.website,
    },
    businessRows,
  );
  if (candidates.some((candidate) => candidate.score >= 90)) {
    throw new Error(
      "A deterministic existing-business candidate was found. Link it explicitly instead of creating a duplicate Digital Twin.",
    );
  }
  const actor = actorFromRequest(request);
  const businessId = await createBusiness(access.ownerEmail, actor, {
    name: order.businessName,
    category: order.category,
    city: order.city,
    country: order.country,
    website: order.website,
    primaryGoal: order.goal,
  });
  await emitOrderActivity({
    workspaceId: workspace.id,
    businessId,
    actor,
    action: "agency-order-prospect-created",
    detail: `${order.publicReference} was explicitly converted into canonical prospect ${businessId}. Public intake remains unverified context and did not become evidence, policy or execution authority.`,
  });
  return linkOrder(request, order, businessId);
}

export async function closeAgencyOrderRequest(
  request: Request,
  orderRequestIdValue: unknown,
) {
  const access = await assertRequestPermission(request, "approve");
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const order = await requestForWorkspace(
    cleanText(orderRequestIdValue, 160),
    workspace.id,
  );
  if (order.linkedBusinessId) {
    await assertRequestPermission(request, "approve", order.linkedBusinessId);
  } else if (access.businessIds !== null) {
    throw new Error("Unlinked order requests require unrestricted workspace scope.");
  }
  if (order.status === "closed") return { closed: true, duplicate: true };
  const timestamp = now();
  const actor = actorFromRequest(request);
  await getDb()
    .update(agencyOrderRequests)
    .set({ status: "closed", closedAt: timestamp, updatedAt: timestamp })
    .where(eq(agencyOrderRequests.id, order.id));
  await emitOrderActivity({
    workspaceId: workspace.id,
    businessId: order.linkedBusinessId,
    actor,
    action: "agency-order-closed",
    detail: `${order.publicReference} was closed without altering its immutable intake or any business execution state.`,
  });
  return { closed: true, duplicate: false };
}

export async function compileAgencyOrderProposal(
  request: Request,
  input: {
    orderRequestId?: unknown;
    catalogItemIds?: unknown;
    opportunityIds?: unknown;
    title?: unknown;
    validDays?: unknown;
  },
) {
  const access = await assertRequestPermission(request, "approve");
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const order = await requestForWorkspace(
    cleanText(input.orderRequestId, 160),
    workspace.id,
  );
  if (!order.linkedBusinessId) {
    throw new Error("Link this order to one canonical Business Digital Twin first.");
  }
  if (order.proposalId) {
    throw new Error(
      "This order already has a compiled proposal. Manage that immutable draft in the proposal ledger.",
    );
  }
  await assertRequestPermission(request, "approve", order.linkedBusinessId);
  if (order.status === "closed") throw new Error("A closed order cannot compile a proposal.");
  const qualification = order.qualificationRunId
    ? await getDb().query.agencyOrderQualificationRuns.findFirst({
        where: and(
          eq(agencyOrderQualificationRuns.id, order.qualificationRunId),
          eq(agencyOrderQualificationRuns.orderRequestId, order.id),
        ),
      })
    : null;
  if (!qualification?.proposalReady) {
    throw new Error(
      "Re-run qualification after the Digital Twin has current evidence-backed actions.",
    );
  }
  const recommended = new Set(
    jsonList(qualification.recommendedServiceIdsJson).map(String),
  );
  const catalogItemIds = cleanIds(input.catalogItemIds, 12);
  const opportunityIds = cleanIds(input.opportunityIds, 8);
  if (
    !catalogItemIds.length ||
    catalogItemIds.length > 12 ||
    catalogItemIds.some((serviceId) => !recommended.has(serviceId))
  ) {
    throw new Error("Select only services recommended by the locked qualification receipt.");
  }
  if (!opportunityIds.length || opportunityIds.length > 8) {
    throw new Error("Select between 1 and 8 current evidence-backed opportunities.");
  }
  const selectionHash = await sha256Hex(
    stableAgencyOrderJson({
      orderId: order.id,
      qualificationHash: qualification.qualificationHash,
      catalogItemIds,
      opportunityIds,
    }),
  );
  const result = await createAgencyProposal(request, {
    businessId: order.linkedBusinessId,
    catalogItemIds,
    opportunityIds,
    title:
      cleanText(input.title, 220) || `${order.businessName} growth proposal`,
    clientName: order.contactName,
    clientEmail: order.contactEmail,
    validDays: input.validDays,
    idempotencyKey: `order-proposal:${order.id}:${selectionHash.slice(0, 24)}`,
  });
  const proposal = result.proposal as { id?: unknown; proposalNumber?: unknown };
  const proposalId = cleanText(proposal.id, 160);
  if (!proposalId) throw new Error("Proposal compiler returned no durable proposal ID.");
  const timestamp = now();
  await getDb()
    .update(agencyOrderRequests)
    .set({
      status: "proposal-draft",
      proposalId,
      proposalAt: timestamp,
      updatedAt: timestamp,
    })
    .where(eq(agencyOrderRequests.id, order.id));
  await emitOrderActivity({
    workspaceId: workspace.id,
    businessId: order.linkedBusinessId,
    actor: actorFromRequest(request),
    action: "agency-order-proposal-compiled",
    detail: `${order.publicReference} compiled immutable proposal ${cleanText(proposal.proposalNumber, 160) || proposalId} through the existing evidence boundary. It remains a draft and grants no payment or execution authority.`,
  });
  return result;
}
