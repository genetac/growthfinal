import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  businessLifecycleProfiles,
  businesses,
  growthOpportunities,
  hostedMobileProspects,
  strategyCompilerRuns,
} from "@/db/schema";
import { assertRequestPermission, permissionsForRole } from "./access";
import {
  convertProspectToManagedClient,
  createAgencyProposal,
  getAgencySalesState,
  issueAgencyProposal,
  markBusinessAsProspect,
} from "./agency-sales-pipeline";
import { normalizeAgencyServiceEligibility } from "./agency-order-contract";
import {
  compileNextBestAction,
  createBusiness,
  ensureWorkspaceIdentity,
  importExtensionResult,
  recordHostedProspectActivity,
} from "./product-data";
import { sendHostedProspectEmail } from "./hosted-prospect-email";
import { actorFromRequest } from "./runtime";
import { sha256Hex } from "./public-api-contract";

const now = () => new Date().toISOString();

const cleanText = (value: unknown, max = 500) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";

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


async function prospectForRequest(request: Request, prospectIdValue: unknown) {
  const prospectId = cleanText(prospectIdValue, 240);
  if (!prospectId) throw new Error("A hosted prospect ID is required.");
  const access = await assertRequestPermission(request, "read");
  const workspace = await ensureWorkspaceIdentity(access.ownerEmail);
  const prospect = await getDb().query.hostedMobileProspects.findFirst({
    where: and(
      eq(hostedMobileProspects.workspaceId, workspace.id),
      eq(hostedMobileProspects.id, prospectId),
    ),
  });
  if (!prospect) throw new Error("Hosted prospect was not found in this workspace.");
  if (prospect.businessId) {
    await assertRequestPermission(request, "read", prospect.businessId);
  } else if (access.businessIds !== null) {
    throw new Error(
      "A business-scoped team member cannot materialize an unlinked hosted prospect.",
    );
  }
  return { access, workspace, prospect };
}

function serviceFit(
  service: {
    id: string;
    status: string;
    eligibility: Record<string, unknown>;
    currency: string;
    priceType: string;
    amount: number | null;
    billingCadence: string;
  },
  prospect: typeof hostedMobileProspects.$inferSelect,
  business?: typeof businesses.$inferSelect | null,
) {
  const eligibility = normalizeAgencyServiceEligibility(service.eligibility);
  const blockers: string[] = [];
  let score = 0;
  const country = cleanText(business?.country || prospect.country, 120).toLowerCase();
  const category = cleanText(business?.category, 160).toLowerCase();
  const website = cleanText(business?.website || prospect.websiteUrl, 1600);
  if (service.status !== "active") blockers.push("inactive");
  if (
    eligibility.countries.length &&
    !eligibility.countries.some((value) => cleanText(value, 120).toLowerCase() === country)
  ) blockers.push("country");
  else if (eligibility.countries.length) score += 3;
  if (eligibility.websiteState === "present" && !website) blockers.push("website-required");
  if (eligibility.websiteState === "missing" && website) blockers.push("website-must-be-missing");
  if (eligibility.websiteState !== "any") score += 1;
  if (eligibility.categories.length && category) {
    const exact = eligibility.categories.some((value) => cleanText(value, 160).toLowerCase() === category);
    if (exact) score += 4;
  }
  if (service.priceType !== "custom" && service.amount !== null) score += 2;
  if (eligibility.orderable) score += 1;
  return { eligible: blockers.length === 0, blockers, score };
}

async function currentOpportunityState(businessId: string) {
  const compiler = await getDb().query.strategyCompilerRuns.findFirst({
    where: eq(strategyCompilerRuns.businessId, businessId),
    orderBy: [desc(strategyCompilerRuns.updatedAt)],
  });
  if (!compiler) return { compiler: null, opportunities: [] as Array<Record<string, unknown>> };
  const rows = await getDb()
    .select()
    .from(growthOpportunities)
    .where(eq(growthOpportunities.compilerRunId, compiler.id))
    .orderBy(desc(growthOpportunities.priorityScore));
  return {
    compiler: {
      id: compiler.id,
      opportunityCount: compiler.opportunityCount,
      nextBestOpportunityId: compiler.nextBestOpportunityId,
      nextBestActionId: compiler.nextBestActionId,
      missingEvidence: jsonList(compiler.missingEvidenceJson),
      boundary: compiler.boundary,
      updatedAt: compiler.updatedAt,
    },
    opportunities: rows.slice(0, 12).map((row) => ({
      id: row.id,
      title: row.title,
      objective: row.objective,
      reason: row.reason,
      category: row.category,
      priorityScore: row.priorityScore,
      opportunityScore: row.opportunityScore,
      componentCoveragePercent: row.componentCoveragePercent,
      expectedValue: jsonRecord(row.expectedValueJson),
      status: row.status,
      isNextBest: row.id === compiler.nextBestOpportunityId,
    })),
  };
}

export async function getHostedProspectSalesCloseState(
  request: Request,
  prospectIdValue: unknown,
) {
  const { access, workspace, prospect } = await prospectForRequest(request, prospectIdValue);
  const snapshot = jsonRecord(prospect.snapshotJson);
  const importLead = snapshot.importLead && typeof snapshot.importLead === "object" && !Array.isArray(snapshot.importLead)
    ? (snapshot.importLead as Record<string, unknown>)
    : null;
  const business = prospect.businessId
    ? await getDb().query.businesses.findFirst({
        where: and(
          eq(businesses.workspaceId, workspace.id),
          eq(businesses.id, prospect.businessId),
        ),
      })
    : null;
  const [sales, opportunityState] = await Promise.all([
    getAgencySalesState(request),
    business ? currentOpportunityState(business.id) : Promise.resolve({ compiler: null, opportunities: [] }),
  ]);
  const catalog = (sales.catalog || []).map((service) => {
    const fit = serviceFit(
      {
        id: String(service.id),
        status: String(service.status),
        eligibility: (service.eligibility || {}) as Record<string, unknown>,
        currency: String(service.currency),
        priceType: String(service.priceType),
        amount: typeof service.amount === "number" ? service.amount : null,
        billingCadence: String(service.billingCadence),
      },
      prospect,
      business,
    );
    return { ...service, recommendation: fit };
  });
  const recommendedCatalog = catalog
    .filter((service) => service.recommendation.eligible)
    .sort((a, b) => b.recommendation.score - a.recommendation.score || String(a.name).localeCompare(String(b.name)));
  const proposals = (sales.proposals || []).filter((proposal) => proposal.businessId === business?.id);
  const latestProposal = proposals[0] || null;
  return {
    engineVersion: "0.52.0",
    workspaceId: workspace.id,
    prospectId: prospect.id,
    business: business
      ? {
          id: business.id,
          name: business.name,
          category: business.category,
          city: business.city,
          country: business.country,
          website: business.website,
          phone: business.phone,
          address: business.address,
        }
      : null,
    materialization: {
      linked: Boolean(business),
      detailedScoutEvidenceAvailable: Boolean(importLead),
      sourceRunId: prospect.sourceRunId,
      note: business
        ? "This hosted prospect is linked to the canonical Business Digital Twin."
        : importLead
          ? "The retained Scout evidence packet can materialize this prospect without rescanning."
          : "Resync this prospect from Scout v0.50+ before one-tap proposal materialization; only the compact v0.49 snapshot is retained.",
    },
    lifecycle: business
      ? sales.lifecycles.find((item) => item.business.id === business.id) || null
      : null,
    catalog,
    recommendedCatalogItemIds: recommendedCatalog.slice(0, 1).map((service) => service.id),
    compiler: opportunityState.compiler,
    opportunities: opportunityState.opportunities,
    recommendedOpportunityIds: opportunityState.opportunities.slice(0, 3).map((item) => String(item.id)),
    latestProposal,
    proposals,
    canApprove: permissionsForRole(access.role).canApprove,
    boundary:
      "Hosted mobile close uses the existing immutable Agency Proposal compiler. Public Scout evidence may justify commercial scope, but proposal acceptance never authorizes payment or Growth Action execution.",
  };
}

export async function materializeHostedProspect(
  request: Request,
  prospectIdValue: unknown,
) {
  const { access, workspace, prospect } = await prospectForRequest(request, prospectIdValue);
  await assertRequestPermission(request, "operate", prospect.businessId || "");
  const actor = actorFromRequest(request);
  let businessId = prospect.businessId || "";
  let importedEvidence = false;
  if (!businessId) {
    if (access.businessIds !== null) {
      throw new Error("Only an unrestricted workspace operator can create a new Business Digital Twin from a hosted prospect.");
    }
    const snapshot = jsonRecord(prospect.snapshotJson);
    const importLead = snapshot.importLead && typeof snapshot.importLead === "object" && !Array.isArray(snapshot.importLead)
      ? (snapshot.importLead as Record<string, unknown>)
      : null;
    if (importLead) {
      businessId = await importExtensionResult(access.ownerEmail, actor, {
        lead: importLead,
        category: cleanText(importLead.category, 160) || "Local business",
        city: cleanText(importLead.city, 160) || prospect.city || "Target market",
        country: cleanText(importLead.country, 120) || prospect.country || "Lithuania",
      });
      importedEvidence = true;
    } else {
      businessId = await createBusiness(access.ownerEmail, actor, {
        name: prospect.name,
        category: "Local business",
        city: prospect.city || "Target market",
        country: prospect.country || "Lithuania",
        website: prospect.websiteUrl,
        phone: prospect.contactPhone,
        address: prospect.address,
        primaryGoal: "Increase qualified local enquiries",
      });
    }
    const timestamp = now();
    await getDb().update(hostedMobileProspects).set({
      businessId,
      workflowUpdatedAt: timestamp,
      updatedAt: timestamp,
    }).where(eq(hostedMobileProspects.id, prospect.id));
  }

  const lifecycle = await getDb().query.businessLifecycleProfiles.findFirst({
    where: eq(businessLifecycleProfiles.businessId, businessId),
  });
  if (!lifecycle || lifecycle.mode === "unclassified") {
    await markBusinessAsProspect(request, {
      businessId,
      stage: "qualified",
      contactEmail: prospect.contactEmail,
      assignedTo: prospect.owner,
      nextAction: "Review current opportunities and prepare evidence-backed proposal",
    });
  }

  // The compiler is deterministic and uses only canonical evidence. Re-running it
  // here makes the mobile proposal use the current action graph rather than stale
  // Scout issue text.
  await compileNextBestAction(access.ownerEmail, actor, businessId);
  await recordHostedProspectActivity({
    workspaceId: workspace.id,
    prospectId: prospect.id,
    businessId,
    idempotencyKey: `mobile-materialize:${prospect.id}:${businessId}`,
    activityType: "prospect-materialized",
    outcome: importedEvidence ? "scout-evidence-imported" : "business-linked",
    note: importedEvidence
      ? "Hosted prospect materialized into the canonical Business Digital Twin using the retained Scout evidence packet; no rescan was required."
      : "Hosted prospect linked to a canonical Business Digital Twin. Detailed public evidence was not available in the retained snapshot.",
    payload: { sourceRunId: prospect.sourceRunId, importedEvidence },
    actor,
    occurredAt: now(),
  });
  return getHostedProspectSalesCloseState(request, prospect.id);
}

export async function prepareHostedProspectProposal(
  request: Request,
  input: {
    prospectId?: unknown;
    catalogItemIds?: unknown;
    opportunityIds?: unknown;
    title?: unknown;
    validDays?: unknown;
  },
) {
  const prospectId = cleanText(input.prospectId, 240);
  let state = await materializeHostedProspect(request, prospectId);
  if (!state.business) throw new Error("Prospect could not be linked to a canonical business.");
  if (!state.compiler || !state.opportunities.length) {
    throw new Error(
      state.materialization.detailedScoutEvidenceAvailable
        ? "No evidence-ready Growth Opportunity exists yet. Review the imported evidence or capture missing evidence before preparing a proposal."
        : "Detailed Scout evidence is unavailable. Resync this prospect from Scout v0.50+ and try again.",
    );
  }
  const requestedCatalog = Array.isArray(input.catalogItemIds)
    ? input.catalogItemIds.map(String).filter(Boolean).slice(0, 12)
    : [];
  const requestedOpportunities = Array.isArray(input.opportunityIds)
    ? input.opportunityIds.map(String).filter(Boolean).slice(0, 8)
    : [];
  const catalogItemIds = requestedCatalog.length
    ? requestedCatalog
    : state.recommendedCatalogItemIds;
  const opportunityIds = requestedOpportunities.length
    ? requestedOpportunities
    : state.recommendedOpportunityIds;
  if (!catalogItemIds.length) {
    throw new Error("Create or select at least one active agency service before preparing this proposal.");
  }
  if (!opportunityIds.length) {
    throw new Error("No current evidence-backed opportunity is available for this proposal.");
  }
  const selectionHash = await sha256Hex(
    JSON.stringify({
      prospectId,
      compilerId: state.compiler.id,
      catalogItemIds: [...catalogItemIds].sort(),
      opportunityIds: [...opportunityIds].sort(),
      title: cleanText(input.title, 220),
    }),
  );
  const currentProspect = (await prospectForRequest(request, prospectId)).prospect;
  const result = await createAgencyProposal(request, {
    businessId: state.business.id,
    catalogItemIds,
    opportunityIds,
    title: cleanText(input.title, 220) || `${state.business.name} growth proposal`,
    clientEmail: currentProspect.contactEmail || undefined,
    validDays: Number(input.validDays) || 14,
    idempotencyKey: `mobile-proposal:${prospectId}:${selectionHash.slice(0, 32)}`,
  });
  const proposal = result.proposal as { id: string; proposalNumber: string };
  const timestamp = now();
  await getDb().update(hostedMobileProspects).set({
    stage: "proposal-draft",
    nextAction: "Review proposal and create/send its client review link",
    followUpAt: null,
    workflowUpdatedAt: timestamp,
    updatedAt: timestamp,
  }).where(eq(hostedMobileProspects.id, prospectId));
  await recordHostedProspectActivity({
    workspaceId: state.workspaceId,
    prospectId,
    businessId: state.business.id,
    idempotencyKey: `mobile-proposal-draft:${proposal.id}`,
    activityType: "proposal-draft-created",
    outcome: result.duplicate ? "existing-immutable-draft" : "immutable-draft-created",
    note: `${proposal.proposalNumber} was compiled from the canonical evidence/action graph. It remains a draft and grants no execution authority.`,
    payload: { proposalId: proposal.id, catalogItemIds, opportunityIds },
    actor: actorFromRequest(request),
    occurredAt: timestamp,
  });
  state = await getHostedProspectSalesCloseState(request, prospectId);
  return { duplicate: result.duplicate, proposal: state.latestProposal, state };
}

export async function issueHostedProspectProposalLink(
  request: Request,
  input: { prospectId?: unknown; proposalId?: unknown },
) {
  const prospectId = cleanText(input.prospectId, 240);
  const { prospect, workspace } = await prospectForRequest(request, prospectId);
  if (!prospect.businessId) throw new Error("Materialize this prospect before issuing a proposal link.");
  await assertRequestPermission(request, "approve", prospect.businessId);
  const result = await issueAgencyProposal(request, input.proposalId);
  const reviewUrl = new URL(`/proposal/${encodeURIComponent(result.token)}`, request.url).toString();
  const timestamp = now();
  await getDb().update(hostedMobileProspects).set({
    nextAction: "Send the new proposal review link to the prospect",
    workflowUpdatedAt: timestamp,
    updatedAt: timestamp,
  }).where(eq(hostedMobileProspects.id, prospect.id));
  await recordHostedProspectActivity({
    workspaceId: workspace.id,
    prospectId: prospect.id,
    businessId: prospect.businessId,
    idempotencyKey: `mobile-proposal-link:${String(result.proposal.id)}:${timestamp}`,
    activityType: "proposal-link-issued",
    outcome: "review-link-created",
    note: "A revocable proposal review link was created. Creating the link does not prove that it was delivered to the prospect.",
    payload: { proposalId: result.proposal.id, expiresAt: result.expiresAt },
    actor: actorFromRequest(request),
    occurredAt: timestamp,
  });
  return { reviewUrl, expiresAt: result.expiresAt, proposal: result.proposal };
}

export async function sendHostedProspectProposalEmail(
  request: Request,
  input: {
    prospectId?: unknown;
    proposalId?: unknown;
    recipientEmail?: unknown;
    subject?: unknown;
    body?: unknown;
    idempotencyKey?: unknown;
    followUpDays?: unknown;
  },
) {
  const prospectId = cleanText(input.prospectId, 240);
  const { prospect, workspace } = await prospectForRequest(request, prospectId);
  if (!prospect.businessId) throw new Error("Materialize this prospect before sending a proposal.");
  await assertRequestPermission(request, "approve", prospect.businessId);
  if (prospect.doNotContact) throw new Error("This prospect is marked Do not contact.");
  const issued = await issueAgencyProposal(request, input.proposalId);
  const reviewUrl = new URL(`/proposal/${encodeURIComponent(issued.token)}`, request.url).toString();
  const reviewedBody = typeof input.body === "string" ? input.body.trim().slice(0, 14_000) : "";
  const body = reviewedBody
    ? reviewedBody.includes("{proposalUrl}")
      ? reviewedBody.replaceAll("{proposalUrl}", reviewUrl)
      : `${reviewedBody}\n\nReview proposal: ${reviewUrl}`
    : `Hello,\n\nI prepared an evidence-backed proposal for ${prospect.name}. You can review the exact scope, supporting evidence and terms here:\n\n${reviewUrl}\n\nThe link lets you accept or decline this proposal snapshot. It does not authorize payment or implementation.\n\nBest regards`;
  const subject = cleanText(input.subject, 220) || `${prospect.name} — growth proposal`;
  const delivery = await sendHostedProspectEmail(request, {
    prospectId,
    recipientEmail: input.recipientEmail,
    subject,
    body,
    idempotencyKey: input.idempotencyKey,
    followUpDays: input.followUpDays,
  });
  const timestamp = now();
  await getDb().update(hostedMobileProspects).set({
    stage: "proposal-sent",
    outcome: "Proposal review link sent via Gmail",
    nextAction: "Follow up on proposal response",
    workflowUpdatedAt: timestamp,
    updatedAt: timestamp,
  }).where(eq(hostedMobileProspects.id, prospect.id));
  await recordHostedProspectActivity({
    workspaceId: workspace.id,
    prospectId: prospect.id,
    businessId: prospect.businessId,
    idempotencyKey: `mobile-proposal-email:${String(issued.proposal.id)}:${String(input.idempotencyKey || "")}`,
    activityType: "proposal-email-accepted",
    channel: "email",
    outcome: "gmail-accepted",
    note: "Gmail accepted an email containing the current proposal review link. Delivery, reading and proposal response remain separate states.",
    payload: {
      proposalId: issued.proposal.id,
      proposalNumber: issued.proposal.proposalNumber,
      expiresAt: issued.expiresAt,
      providerMessageId: delivery.delivery?.providerMessageId || "",
    },
    actor: actorFromRequest(request),
    occurredAt: timestamp,
  });
  return { reviewUrl, proposal: issued.proposal, delivery, state: await getHostedProspectSalesCloseState(request, prospectId) };
}

export async function convertHostedProspectToManagedClient(
  request: Request,
  input: { prospectId?: unknown; proposalId?: unknown },
) {
  const prospectId = cleanText(input.prospectId, 240);
  const { prospect } = await prospectForRequest(request, prospectId);
  if (!prospect.businessId) throw new Error("This hosted prospect has no canonical business yet.");
  const result = await convertProspectToManagedClient(request, {
    businessId: prospect.businessId,
    proposalId: input.proposalId,
  });
  return { lifecycle: result, state: await getHostedProspectSalesCloseState(request, prospectId) };
}
