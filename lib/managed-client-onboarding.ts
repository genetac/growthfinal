import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import {
  businessDigitalTwins,
  businessEconomicsProfiles,
  businessLifecycleProfiles,
  businesses,
  evidenceClaims,
  executionWorkflows,
  growthActions,
  growthPolicies,
  policyActionApprovals,
  providerConnections,
  strategyCompilerRuns,
} from "@/db/schema";
import { assertRequestPermission } from "./access";
import { ensureWorkspaceIdentity } from "./product-data";
import { ownerFromRequest } from "./runtime";

function jsonRecord(value: string | null | undefined) {
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch { return {}; }
}

export type ManagedClientOnboardingState = Awaited<ReturnType<typeof managedClientOnboardingState>>;

export async function managedClientOnboardingState(request: Request, businessIdValue: unknown) {
  const businessId = String(businessIdValue || "").trim();
  if (!businessId) throw new Error("Choose a managed business.");
  await assertRequestPermission(request, "read", businessId);
  const ownerEmail = await ownerFromRequest(request);
  const workspace = await ensureWorkspaceIdentity(ownerEmail);
  const db = getDb();
  const business = await db.query.businesses.findFirst({ where: and(eq(businesses.id, businessId), eq(businesses.workspaceId, workspace.id)) });
  if (!business) throw new Error("Managed business was not found in this workspace.");

  const [lifecycle, twin, economics, policy, compiler, providers, evidenceRows] = await Promise.all([
    db.query.businessLifecycleProfiles.findFirst({ where: eq(businessLifecycleProfiles.businessId, businessId) }),
    db.query.businessDigitalTwins.findFirst({ where: eq(businessDigitalTwins.businessId, businessId) }),
    db.query.businessEconomicsProfiles.findFirst({ where: eq(businessEconomicsProfiles.businessId, businessId) }),
    db.query.growthPolicies.findFirst({ where: eq(growthPolicies.businessId, businessId) }),
    db.query.strategyCompilerRuns.findFirst({ where: eq(strategyCompilerRuns.businessId, businessId), orderBy: [desc(strategyCompilerRuns.updatedAt)] }),
    db.select().from(providerConnections).where(eq(providerConnections.businessId, businessId)),
    db.select({ id: evidenceClaims.id, provenance: evidenceClaims.provenance }).from(evidenceClaims).where(eq(evidenceClaims.businessId, businessId)),
  ]);

  const nextAction = compiler?.nextBestActionId
    ? await db.query.growthActions.findFirst({ where: eq(growthActions.id, compiler.nextBestActionId) })
    : null;
  const approval = nextAction
    ? await db.query.policyActionApprovals.findFirst({ where: and(eq(policyActionApprovals.businessId, businessId), eq(policyActionApprovals.actionId, nextAction.id)), orderBy: [desc(policyActionApprovals.updatedAt)] })
    : null;
  const workflow = nextAction
    ? await db.query.executionWorkflows.findFirst({ where: and(eq(executionWorkflows.businessId, businessId), eq(executionWorkflows.actionId, nextAction.id)), orderBy: [desc(executionWorkflows.updatedAt)] })
    : null;

  const economicsProfile = economics ? jsonRecord(economics.profileJson) : {};
  const commercialFields = [
    economicsProfile.growthObjective,
    economicsProfile.grossProfitPerSale,
    economicsProfile.averageTransactionValue,
    economicsProfile.leadToSaleRate,
    economicsProfile.bookingCloseRate,
    economicsProfile.phoneCallCloseRate,
    economicsProfile.currentWeeklyLeads,
    economicsProfile.weeklyLeadCapacity,
    economicsProfile.monthlyMarketingBudget,
  ].filter((value) => value !== null && value !== undefined && value !== "");
  const economicsReady = Boolean(economics && economicsProfile.growthObjective && commercialFields.length >= 3);
  const gsc = providers.find((row) => row.providerId === "search-console") || null;
  const gbp = providers.find((row) => row.providerId === "business-profile") || null;
  const ga4 = providers.find((row) => row.providerId === "ga4") || null;
  const wordpress = providers.find((row) => row.providerId === "wordpress") || null;
  const gscConnected = gsc?.status === "connected" && Boolean(gsc.externalLocationName);
  const gbpConnected = gbp?.status === "connected" && Boolean(gbp.externalLocationName);
  const ga4Connected = ga4?.status === "connected" && Boolean(ga4.externalLocationName);
  const firstPartyConnected = gscConnected || gbpConnected || ga4Connected;
  const firstPartyEvidenceCount = evidenceRows.filter((row) => row.provenance === "google-first-party" || row.provenance === "first-party-measured").length;
  const converted = lifecycle?.mode === "managed-client";
  const evidenceReady = Boolean(twin && evidenceRows.length > 0);
  const strategyReady = Boolean(compiler && compiler.opportunityCount > 0 && compiler.nextBestActionId);
  const policyReady = Boolean(policy);
  const actionApproved = approval?.decision === "approved";
  const workflowReady = Boolean(workflow && !["cancelled", "dead-letter"].includes(workflow.state));

  const steps = [
    { id: "client", title: "Managed client", detail: converted ? "Prospect converted in place; the same Business ID and Digital Twin are retained." : "Convert the accepted prospect into a managed client before onboarding private business data.", complete: converted },
    { id: "baseline", title: "Evidence baseline", detail: evidenceReady ? `${evidenceRows.length} canonical evidence claim(s) retained in the client Digital Twin.` : "Import or capture the first canonical evidence baseline.", complete: evidenceReady },
    { id: "connections", title: "First-party measurement", detail: firstPartyConnected ? `${[gscConnected ? "Search Console" : "", ga4Connected ? "GA4" : "", gbpConnected ? "Business Profile" : ""].filter(Boolean).join(" + ")} connected.${firstPartyEvidenceCount ? ` ${firstPartyEvidenceCount} first-party claim(s) observed.` : " Sync measurements next."}` : "Connect Search Console, GA4 and/or Google Business Profile using the client's authorized Google account.", complete: firstPartyConnected },
    { id: "economics", title: "Economics + capacity", detail: economicsReady ? "Owner-reported growth objective and enough commercial inputs exist to value opportunities conservatively." : "Capture the owner's growth objective plus commercial value/conversion or capacity inputs. Unknown values may remain unknown.", complete: economicsReady },
    { id: "strategy", title: "Next Best Action", detail: strategyReady ? `${compiler?.opportunityCount || 0} opportunity(ies) compiled; one canonical Next Best Action is selected.` : "Compile opportunities from the current evidence, constraints and economics.", complete: strategyReady },
    { id: "policy", title: "Autonomy policy", detail: policyReady ? `Autonomy level ${policy?.autonomyLevel}; deterministic execution gates are persisted.` : "Choose the client's autonomy/budget/risk policy before execution.", complete: policyReady },
    { id: "approval", title: "First action approval", detail: actionApproved ? `Current action approved${workflowReady ? " and a durable workflow exists" : ""}.` : "Review and explicitly approve the current action contract. Acceptance of a sales proposal is not execution permission.", complete: actionApproved },
  ];
  const completed = steps.filter((step) => step.complete).length;
  const next = steps.find((step) => !step.complete) || null;

  return {
    engineVersion: "0.52.0",
    workspaceId: workspace.id,
    business: { id: business.id, name: business.name, website: business.website, category: business.category, city: business.city, country: business.country },
    lifecycle: lifecycle ? { mode: lifecycle.mode, stage: lifecycle.stage, convertedAt: lifecycle.convertedAt } : null,
    progress: { completed, total: steps.length, percent: Math.round((completed / steps.length) * 100), complete: completed === steps.length, nextStepId: next?.id || null },
    steps,
    connections: {
      searchConsole: gsc ? { status: gsc.status, property: gsc.externalLocationName, label: gsc.externalLocationLabel, lastError: gsc.lastError } : null,
      businessProfile: gbp ? { status: gbp.status, location: gbp.externalLocationName, label: gbp.externalLocationLabel, lastError: gbp.lastError } : null,
      googleAnalytics: ga4 ? { status: ga4.status, property: ga4.externalLocationName, label: ga4.externalLocationLabel, lastError: ga4.lastError } : null,
      wordpress: wordpress ? { status: wordpress.status, site: wordpress.externalLocationName, label: wordpress.externalLocationLabel, lastError: wordpress.lastError } : null,
    },
    economics: economics ? { currency: economics.currency, profile: economicsProfile, updatedAt: economics.updatedAt, ready: economicsReady } : null,
    strategy: compiler ? { id: compiler.id, opportunityCount: compiler.opportunityCount, nextBestActionId: compiler.nextBestActionId, nextBestOpportunityId: compiler.nextBestOpportunityId, missingEvidence: (() => { try { const value = JSON.parse(compiler.missingEvidenceJson || "[]"); return Array.isArray(value) ? value : []; } catch { return []; } })(), updatedAt: compiler.updatedAt } : null,
    nextAction: nextAction ? { id: nextAction.id, actionType: nextAction.actionType, objective: nextAction.objective, reason: nextAction.reason, confidence: nextAction.confidence, risk: nextAction.risk, status: nextAction.status } : null,
    policy: policy ? { autonomyLevel: policy.autonomyLevel, currency: policy.currency, maxMonthlySpend: policy.maxMonthlySpend, updatedAt: policy.updatedAt } : null,
    approval: approval ? { decision: approval.decision, actor: approval.actor, updatedAt: approval.updatedAt } : null,
    workflow: workflow ? { id: workflow.id, state: workflow.state, connectorId: workflow.connectorId, updatedAt: workflow.updatedAt } : null,
    evidence: { totalClaims: evidenceRows.length, firstPartyClaims: firstPartyEvidenceCount, hasDigitalTwin: Boolean(twin) },
    boundary: "Onboarding completion is derived from durable records. Missing measurements remain missing; proposal acceptance does not authorize Growth Action execution.",
  };
}
