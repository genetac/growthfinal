import { d1ObservationArchive } from "./market-observations";
import {copyLegacyScanEvidence} from "./scan-storage-compatibility";
import {fetchPublicWebsite} from "./public-web-fetch";
import { reserveOperation, releaseOperation } from "./operation-reservations";
import { scopedPlanningBusiness } from "./research-market";
import { resolveWorkspaceIntegrationValues, integrationReadiness } from "./integration-settings";
import { resolveResearchProviderCredentials } from "./research-provider-credentials";
import { researchWebsite } from "./business-link-classification";
import { discoveryIdentityKey, normalizeDiscoveryObservation, readDiscoveryObservation, sameBusinessLocation } from "./discovery-identity";
import { observationOfBusiness, persistDiscoveryCandidates } from "./discovery-persistence";
import { env } from "cloudflare:workers";
import { and, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  activityEvents,
  engineOutbox,
  aiStrategyAugmentationRuns,
  authorityFollowUps,
  authorityPlacements,
  authorityProspects,
  authorityTargets,
  businessProfileReviews,
  businessDigitalTwins,
  businessEconomicsProfiles,
  businessOutcomeReceipts,
  businessOutcomeReceiptEvents,
  businesses,
  campaignApprovals,
  campaignAssets,
  campaignExecutions,
  campaignPlans,
  campaignTasks,
  contentItems,
  contentRevisions,
  dossierFeedback,
  dossierShares,
  deliveryJobs,
  evidenceClaims,
  executionAttempts,
  executionEvents,
  executionOutbox,
  executionWorkflows,
  experimentObservations,
  outcomeLearningRecords,
  outcomeLearningSettings,
  outcomePatternStatistics,
  playbookRecommendations,
  verificationAttempts,
  verificationReceipts,
  findings,
  growthActions,
  growthExperiments,
  growthOpportunities,
  growthPolicies,
  hostedMobileProspectActivities,
  hostedMobileProspects,
  managedSiteReleases,
  managedSites,
  metrics,
  monitoringChangeEvents,
  monitoringProfiles,
  monitoringRuns,
  continuousAutopilotRuns,
  orchestrationDispatches,
  outreachDrafts,
  privacyAnalyticsEvents,
  resourceAllocationScenarios,
  providerConnectionChecks,
  providerConnections,
  providerMeasurements,
  providerOauthStates,
  policyActionApprovals,
  policyAuthorizationRuns,
  scans,
  siteStudioAssets,
  siteStudioMenuItems,
  siteStudioProfiles,
  strategies,
  strategyCompilerRuns,
  subscriptions,
  tasks,
  usageEvents,
  websiteRevisions,
  webhookDeliveries,
  webhookDeliveryAttempts,
  workflowIngressEvents,
  workspaceBranding,
  workspaceMembers,
  workspaces,
} from "@/db/schema";
import { assertRequestPermission, scopeWorkspaceSnapshot } from "./access";
import {
  primaryAIConnectionSummary,
  resolvePrimaryAIConnection,
  runPrimaryAIText,
} from "./ai-provider-connections";
import { getAIRouterSummary, runAITaskText } from "./ai-task-router";
import { createD1ContentIntelligenceRepositories } from "./content-intelligence/d1-repositories";
import { generateEngineBacklinkOutreachArtifact } from "./content-intelligence/outreach-engine-bridge";
import { recordArtifactOutcome } from "./content-intelligence/outcome-learning";
import { compileCampaignTasks } from "./campaign-compiler";
import { acquisitionEvidenceClaims, publicDiscoveryEvidenceClaims } from "./acquisition-evidence";
import { canonicalEvidenceForBusiness, buildEvidenceClaimRows, persistEvidenceClaims, rebuildBusinessDigitalTwin } from "./canonical-evidence";
import { persistScanCompletion } from "./scan-completion";
import { loadCanonicalBusinessEvidenceSnapshot } from "./canonical-business-engine";
import { buildCanonicalDossierProjection } from "./canonical-dossier-projection";
import { analysisArtifactSummary, latestAnalysisByType, listAnalysisArtifacts } from "./versioned-analysis-artifacts";
import {
  BUSINESS_OUTCOME_BOUNDARY,
  businessOutcomeReceiptEvidenceClaims,
  businessOutcomeReceiptHash,
  businessOutcomeSummaryEvidenceClaims,
  normalizeBusinessOutcomeReceipt,
  summarizeBusinessOutcomeReceipts,
  type BusinessOutcomeReceiptInput,
  type BusinessOutcomeReceiptView,
} from "./business-outcome-receipts";
import { websiteEvidenceClaims } from "./website-evidence";
import { searchConsoleEvidenceClaims } from "./search-console-evidence";
import { googleAnalyticsEvidenceClaims, syncGoogleAnalyticsMeasurements } from "./google-analytics-measurements";
import { googleBusinessProfilePerformanceEvidenceClaims, syncGoogleBusinessProfilePerformance } from "./google-business-profile-performance";
import { providerEvidenceClaims } from "./provider-canonical-evidence";
import { buildEntityConsistencyForBusiness, entityConsistencyClaims } from "./entity-consistency-evidence";
import {
  ownerEconomicsClaims,
  ownerEconomicsProfileForBusiness,
  saveOwnerEconomicsProfile,
  type OwnerEconomicsInput,
} from "./business-economics";
import { calculateEconomicsAndConstraints, economicsConstraintClaims } from "./constraint-engine";
import { compileDeterministicOpportunities, strategyCompilerClaims } from "./opportunity-compiler";
import {
  compileResourceAllocationScenario,
  RESOURCE_ALLOCATION_BOUNDARY,
  type AllocationCandidate,
  type AllocationScenarioInput,
  type AllocationScenarioResult,
} from "./resource-allocation-engine";
import { connectorCapabilityClaims, discoverConnectorCapabilities } from "./connector-framework";
import {
  defaultGrowthPolicyProfile,
  evaluatePolicyAuthorization,
  normalizeGrowthPolicyProfile,
  policyEvidenceClaims,
  type GrowthPolicyProfile,
  type PolicyApproval,
  type PolicyBudgetLedger,
  type PolicyConnectorMatch,
} from "./policy-engine";
import {
  assertWorkflowTransition,
  createWorkflowBlueprint,
  failedStateForAttempt,
  stateAfterLeaseExpiry,
  workflowEvidenceClaims,
  type AuthorizationSnapshot,
  type ExecutionWorkflowState,
  type WorkflowEvent,
} from "./workflow-orchestrator";
import { resolveExecutionAdapterPlan } from "./execution-adapters";
import { executeLockedWordPressMutation, type LockedWordPressMutation } from "./wordpress-managed";
import {
  CLOUDFLARE_ORCHESTRATION_BOUNDARY,
  classifyDispatchOutcome,
  createExecutionDispatchEnvelope,
  orchestrationBindingHealth,
  orchestrationDispatchEvidenceClaims,
  validateExecutionDispatchEnvelope,
  verifyExecutionDispatchFingerprint,
  type ExecutionDispatchMode,
  type ExecutionDispatchStatus,
} from "./cloudflare-orchestration";
import {
  createVerificationBlueprint,
  evaluateVerificationChecks,
  verificationEvidenceClaims,
  type VerificationReceiptStatus,
} from "./verification-engine";
import { observeVerificationPostcondition } from "./verification-observers";
import {
  deriveLockedExecutionInput,
  evaluateManagedRollbackReadiness,
  evaluateOutcomeMeasurement,
  managedSiteReleaseStateClaim,
  scheduleOutcomeMeasurement,
} from "./closed-loop-action";
import {
  buildExperimentObservation,
  createExperimentBlueprint,
  evaluateExperiment,
  experimentEvidenceClaims,
  EXPERIMENT_ENGINE_BOUNDARY,
  type ExperimentAggregation,
  type ExperimentBlueprint,
  type ExperimentDecisionRule,
  type ExperimentGoalDirection,
  type ExperimentObservation,
} from "./experiment-engine";
import {
  aggregateOutcomePatterns,
  compileOutcomeBackedPlaybook,
  createOutcomeLearningRecord,
  outcomeLearningEvidenceClaims,
  stableOutcomeJson,
  OUTCOME_LEARNING_BOUNDARY,
  OUTCOME_LEARNING_VERSION,
  OUTCOME_PATTERN_PRIVACY,
  type LearningAggregation,
  type LearningGoalDirection,
  type LearningOutcome,
  type OutcomeLearningRecord,
  type OutcomePatternStatistic,
} from "./outcome-learning-engine";
import {
  buildMonitoringSnapshot,
  compareMonitoringSnapshots,
  defaultMonitoringProfile,
  monitoringEvidenceClaims,
  monitoringProfileEvidenceClaim,
  normalizeMonitoringProfile,
  type MonitoringProfile,
  type MonitoringSnapshot,
  type MonitoringChange,
} from "./monitoring-engine";
import {
  compileMarketMemory,
  marketMemoryEvidenceClaim,
  MARKET_MEMORY_BOUNDARY,
  MARKET_MEMORY_VERSION,
  normalizeMarketDimension,
} from "./market-memory-engine";
import {
  CONTINUOUS_AUTOPILOT_BOUNDARY,
  CONTINUOUS_AUTOPILOT_VERSION,
  continuousAutopilotEvidenceClaim,
  executionDispositionFromPolicy,
  planContinuousAutopilot,
} from "./continuous-autopilot";
import { loadProgramGrowthActionState } from "./program-growth-action-state";
import {
  markProgramCommitmentAwaitingVerificationForWorkflow,
  reconcileProgramVerificationFromWorkflow,
  reconcileProgramVerificationMeasurement,
} from "./program-verification-state";

import {
  buildEvidenceLockedStrategyPacket,
  buildStrategyAugmentationRun,
  evidenceItemFromRow,
  hashLockedObject,
  lockedActionContractFromRow,
  strategistSystemPrompt,
  strategistUserPrompt,
  parseStrategistAugmentation,
  strategyAugmentationClaims,
} from "./ai-strategy-augmentation";
import {
  collectCanonicalPerformanceEvidence,
  performanceEvidenceClaims,
} from "./performance-evidence";
import {
  buildLocalProductionDraft,
  evaluateProductionDraft,
  parseProductionResponse,
  generatePrimaryAIProductionDraft,
  generateOpenAIProductionDraft,
  productionSchemaRecommendation,
  renderProductionHtml,
} from "./content-production";
import {
  currentUsagePeriodStart,
  meteredLimitFor,
  normalizedPlan,
  personalModeFor,
  planLimitError,
  PLAN_CATALOG,
} from "./entitlements";
import {
  beginGoogleBusinessProfileAuthorization,
  completeGoogleBusinessProfileAuthorization,
  disconnectGoogleBusinessProfile,
  listGoogleBusinessProfileLocations,
  observeGoogleBusinessProfileLocationState,
  providerConnectionSummaries,
  resolveGoogleBusinessProfileCredential,
  selectGoogleBusinessProfileLocation,
} from "./google-business-profile-connections";
import {
  beginGoogleSearchConsoleAuthorization,
  completeGoogleSearchConsoleAuthorization,
  disconnectGoogleSearchConsole,
  listGoogleSearchConsoleProperties,
  resolveGoogleSearchConsoleCredential,
  selectGoogleSearchConsoleProperty,
} from "./google-search-console-connections";
import {
  beginGoogleAnalyticsAuthorization,
  completeGoogleAnalyticsAuthorization,
  disconnectGoogleAnalytics,
  listGoogleAnalyticsProperties,
  resolveGoogleAnalyticsCredential,
  selectGoogleAnalyticsProperty,
} from "./google-analytics-connections";
import {
  collectResearch,
  collectSurgicalWebsiteEvidence,
  integrationStates,
  publishGoogleBusinessProfilePost,
  publishGoogleBusinessProfileReviewReply,
  publishWordPressDraft,
  syncGoogleBusinessProfileReviews,
  syncSearchConsoleMeasurements,
  testProviderConnection,
} from "./providers";
import { buildSiteArtifact, publishHtml } from "./site-renderer";
import { prepareSiteStudioComposition } from "./site-studio";
import { extensionReleaseReadiness } from "./release-readiness";
import { runtimeValue } from "./runtime";
import {
  enqueueWebhookEvent,
  enqueueWebhookEventFromActivity,
} from "./webhook-delivery";
import { runProviderEvidenceBlueprint } from "./provider-orchestration";
import type {
  Business,
  BusinessCompanyResearch,
  BusinessRegistryCandidate,
  BusinessResearchFact,
  BusinessResearchSource,
  CampaignAsset,
  CampaignTaskAction,
  CampaignPlan,
  ContentQualityCheck,
  DossierFeedback,
  DossierSharePermission,
  DossierShareSummary,
  ManagedReleaseCheck,
  NinetyDayCampaign,
  ProviderConnectionCheck,
  ProviderEvidenceBundle,
  ProductAction,
  ScanIntake,
  ScanEvidenceBundle,
  SearchEvidenceObservation,
  SearchEvidenceWorkspace,
  DiscoveredBusinessContact,
  WebsitePageEvidence,
  LithuanianRegistryEvidence,
  Strategy,
  UsageMeter,
  WorkspaceSnapshot,
  AuthorityTarget,
} from "./types";

const id = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
const now = () => new Date().toISOString();
const due = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString();

async function sha256(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function log(
  workspaceId: string,
  businessId: string | null,
  actor: string,
  action: string,
  detail: string,
) {
  await getDb().insert(activityEvents).values({
    id: id("evt"),
    workspaceId,
    businessId,
    actor,
    action,
    detail,
  });
  await enqueueWebhookEventFromActivity({
    workspaceId,
    businessId,
    actor,
    action,
    detail,
  }).catch(() => null);
}

async function purgeLegacyDemoData(workspaceId: string) {
  const db = getDb();
  const demoRows = await db
    .select({ id: businesses.id })
    .from(businesses)
    .where(
      and(
        eq(businesses.workspaceId, workspaceId),
        eq(businesses.isDemo, true),
      ),
    );
  const demoIds = demoRows.map((row) => row.id);
  if (!demoIds.length) return;
  const demoWebhookDeliveries = await db
    .select({ id: webhookDeliveries.id })
    .from(webhookDeliveries)
    .where(inArray(webhookDeliveries.businessId, demoIds));
  if (demoWebhookDeliveries.length) {
    await db
      .delete(webhookDeliveryAttempts)
      .where(
        inArray(
          webhookDeliveryAttempts.deliveryId,
          demoWebhookDeliveries.map((row) => row.id),
        ),
      );
    await db
      .delete(webhookDeliveries)
      .where(inArray(webhookDeliveries.id, demoWebhookDeliveries.map((row) => row.id)));
  }
  await db.delete(playbookRecommendations).where(inArray(playbookRecommendations.businessId, demoIds));
  await db.delete(outcomeLearningRecords).where(inArray(outcomeLearningRecords.businessId, demoIds));
  await db.delete(experimentObservations).where(inArray(experimentObservations.businessId, demoIds));
  await db.delete(growthExperiments).where(inArray(growthExperiments.businessId, demoIds));
  await db.delete(verificationAttempts).where(inArray(verificationAttempts.businessId, demoIds));
  await db.delete(verificationReceipts).where(inArray(verificationReceipts.businessId, demoIds));
  await db.delete(executionOutbox).where(inArray(executionOutbox.businessId, demoIds));
  await db.delete(executionEvents).where(inArray(executionEvents.businessId, demoIds));
  await db.delete(executionAttempts).where(inArray(executionAttempts.businessId, demoIds));
  await db.delete(orchestrationDispatches).where(inArray(orchestrationDispatches.businessId, demoIds));
  await db.delete(executionWorkflows).where(inArray(executionWorkflows.businessId, demoIds));
  await db.delete(policyAuthorizationRuns).where(inArray(policyAuthorizationRuns.businessId, demoIds));
  await db.delete(policyActionApprovals).where(inArray(policyActionApprovals.businessId, demoIds));
  await db.delete(growthPolicies).where(inArray(growthPolicies.businessId, demoIds));
  await db.delete(aiStrategyAugmentationRuns).where(inArray(aiStrategyAugmentationRuns.businessId, demoIds));
  await db.delete(growthActions).where(inArray(growthActions.businessId, demoIds));
  await db.delete(growthOpportunities).where(inArray(growthOpportunities.businessId, demoIds));
  await db.delete(strategyCompilerRuns).where(inArray(strategyCompilerRuns.businessId, demoIds));
  await db.delete(monitoringChangeEvents).where(inArray(monitoringChangeEvents.businessId, demoIds));
  await db.delete(monitoringRuns).where(inArray(monitoringRuns.businessId, demoIds));
  await db.delete(monitoringProfiles).where(inArray(monitoringProfiles.businessId, demoIds));
  await db.delete(evidenceClaims).where(inArray(evidenceClaims.businessId, demoIds));
  await db.delete(businessDigitalTwins).where(inArray(businessDigitalTwins.businessId, demoIds));
  await db.delete(businessEconomicsProfiles).where(inArray(businessEconomicsProfiles.businessId, demoIds));
  await db.delete(metrics).where(inArray(metrics.businessId, demoIds));
  await db
    .delete(providerMeasurements)
    .where(inArray(providerMeasurements.businessId, demoIds));
  await db
    .delete(providerConnectionChecks)
    .where(inArray(providerConnectionChecks.businessId, demoIds));
  await db
    .delete(providerOauthStates)
    .where(inArray(providerOauthStates.businessId, demoIds));
  await db
    .delete(providerConnections)
    .where(inArray(providerConnections.businessId, demoIds));
  await db
    .delete(deliveryJobs)
    .where(inArray(deliveryJobs.businessId, demoIds));
  await db
    .delete(businessProfileReviews)
    .where(inArray(businessProfileReviews.businessId, demoIds));
  await db
    .delete(outreachDrafts)
    .where(inArray(outreachDrafts.businessId, demoIds));
  await db
    .delete(authorityFollowUps)
    .where(inArray(authorityFollowUps.businessId, demoIds));
  await db
    .delete(authorityPlacements)
    .where(inArray(authorityPlacements.businessId, demoIds));
  await db
    .delete(authorityTargets)
    .where(inArray(authorityTargets.businessId, demoIds));
  await db
    .delete(usageEvents)
    .where(inArray(usageEvents.businessId, demoIds));
  await db
    .delete(privacyAnalyticsEvents)
    .where(inArray(privacyAnalyticsEvents.businessId, demoIds));
  await db.delete(findings).where(inArray(findings.businessId, demoIds));
  await db.delete(tasks).where(inArray(tasks.businessId, demoIds));
  await db.delete(strategies).where(inArray(strategies.businessId, demoIds));
  await db
    .delete(managedSiteReleases)
    .where(inArray(managedSiteReleases.businessId, demoIds));
  await db
    .delete(managedSites)
    .where(inArray(managedSites.businessId, demoIds));
  await db
    .delete(websiteRevisions)
    .where(inArray(websiteRevisions.businessId, demoIds));
  await db
    .delete(contentRevisions)
    .where(inArray(contentRevisions.businessId, demoIds));
  await db
    .delete(contentItems)
    .where(inArray(contentItems.businessId, demoIds));
  await db
    .delete(authorityProspects)
    .where(inArray(authorityProspects.businessId, demoIds));
  await db
    .delete(campaignAssets)
    .where(inArray(campaignAssets.businessId, demoIds));
  await db
    .delete(campaignApprovals)
    .where(inArray(campaignApprovals.businessId, demoIds));
  await db
    .delete(campaignExecutions)
    .where(inArray(campaignExecutions.businessId, demoIds));
  await db
    .delete(campaignTasks)
    .where(inArray(campaignTasks.businessId, demoIds));
  await db
    .delete(campaignPlans)
    .where(inArray(campaignPlans.businessId, demoIds));
  await db.delete(scans).where(inArray(scans.businessId, demoIds));
  await db
    .delete(dossierFeedback)
    .where(inArray(dossierFeedback.businessId, demoIds));
  await db
    .delete(dossierShares)
    .where(inArray(dossierShares.businessId, demoIds));
  await db
    .delete(siteStudioMenuItems)
    .where(inArray(siteStudioMenuItems.businessId, demoIds));
  await db
    .delete(siteStudioAssets)
    .where(inArray(siteStudioAssets.businessId, demoIds));
  await db
    .delete(siteStudioProfiles)
    .where(inArray(siteStudioProfiles.businessId, demoIds));
  // Sealed activity events are append-only (migration 0081); only unsealed demo events are removed.
  await db
    .delete(activityEvents)
    .where(and(inArray(activityEvents.businessId, demoIds), sql`${activityEvents.id} NOT IN (SELECT event_id FROM activity_event_chain)`));
  await db.delete(businesses).where(inArray(businesses.id, demoIds));
}

async function ensureWorkspace(ownerEmail: string) {
  await ensureRuntimeSchema();
  const db = getDb();
  let workspace = await db.query.workspaces.findFirst({
    where: eq(workspaces.ownerEmail, ownerEmail),
  });
  if (!workspace) {
    const timestamp = now();
    const workspaceId = id("ws");
    await db.insert(workspaces).values({
      id: workspaceId,
      ownerEmail,
      name: "Growth OS Studio",
      plan: "trial",
      scanCredits: 20,
      updatedAt: timestamp,
    });
    workspace = await db.query.workspaces.findFirst({
      where: eq(workspaces.id, workspaceId),
    });
  }
  if (!workspace) throw new Error("Workspace could not be initialized.");
  await purgeLegacyDemoData(workspace.id);
  await db
    .insert(workspaceBranding)
    .values({
      workspaceId: workspace.id,
      brandName: workspace.name,
      accentColor: "#D47751",
      logoUrl: "",
      updatedAt: now(),
    })
    .onConflictDoNothing();
  const timestamp = now();
  await db
    .insert(workspaceMembers)
    .values({
      id: id("member"),
      workspaceId: workspace.id,
      email: ownerEmail,
      role: "owner",
      businessScopeJson: '["*"]',
      status: "active",
      invitedBy: ownerEmail,
      joinedAt: timestamp,
      updatedAt: timestamp,
    })
    .onConflictDoUpdate({
      target: [workspaceMembers.workspaceId, workspaceMembers.email],
      set: {
        role: "owner",
        businessScopeJson: '["*"]',
        status: "active",
        updatedAt: timestamp,
      },
    });
  return workspace;
}

export async function ensureWorkspaceIdentity(ownerEmail: string) {
  const workspace = await ensureWorkspace(ownerEmail);
  return {
    id: workspace.id,
    ownerEmail: workspace.ownerEmail,
    name: workspace.name,
  };
}

async function entitlementFor(
  ownerEmail: string,
  workspace: typeof workspaces.$inferSelect,
) {
  const db = getDb();
  const periodStart = currentUsagePeriodStart();
  const personalMode = personalModeFor(ownerEmail);
  const plan = personalMode ? "personal" : normalizedPlan(workspace.plan);
  const [eventRows, businessRows] = await Promise.all([
    db
      .select()
      .from(usageEvents)
      .where(
        and(
          eq(usageEvents.workspaceId, workspace.id),
          gte(usageEvents.createdAt, periodStart),
        ),
      ),
    db
      .select({ id: businesses.id })
      .from(businesses)
      .where(and(eq(businesses.workspaceId, workspace.id),ne(businesses.status,"pending-approval"))),
  ]);
  const totalFor = (meter: UsageMeter) =>
    eventRows
      .filter((event) => event.meter === meter)
      .reduce((sum, event) => sum + event.quantity, 0);
  return {
    plan,
    personalMode,
    periodStart,
    limits: PLAN_CATALOG[plan].limits,
    used: {
      businesses: businessRows.length,
      scans: totalFor("scan"),
      campaigns: totalFor("campaign"),
      shares: totalFor("share"),
      deliveries: totalFor("delivery"),
      outreach: totalFor("outreach"),
    },
  } as const;
}

export async function assertWorkspaceEntitlement(
  ownerEmail: string,
  meter: UsageMeter,
  quantity = 1,
) {
  const workspace = await ensureWorkspace(ownerEmail);
  const entitlement = await entitlementFor(ownerEmail, workspace);
  const key = meteredLimitFor(meter);
  if (!key) return { workspace, entitlement };
  const limit = entitlement.limits[key];
  if (limit !== null && entitlement.used[key] + quantity > limit) {
    throw new Error(planLimitError(entitlement.plan, key, limit));
  }
  return { workspace, entitlement };
}

async function recordUsage(input: {
  workspaceId: string;
  businessId?: string | null;
  meter: UsageMeter;
  referenceId: string;
  source: string;
  quantity?: number;
  unitCost?: number;
  metadata?: Record<string, unknown>;
}) {
  if (!input.referenceId.trim()) {
    throw new Error("Usage events require a stable operation reference.");
  }
  const quantity = Math.max(1, Math.round(input.quantity || 1));
  const unitCost = Math.max(0, input.unitCost || 0);
  await getDb()
    .insert(usageEvents)
    .values({
      id: id("usage"),
      workspaceId: input.workspaceId,
      businessId: input.businessId || null,
      meter: input.meter,
      quantity,
      unitCost,
      totalCost: quantity * unitCost,
      source: input.source.slice(0, 160),
      referenceId: input.referenceId.slice(0, 220),
      metadataJson: JSON.stringify(input.metadata || {}),
    })
    .onConflictDoNothing({
      target: [
        usageEvents.workspaceId,
        usageEvents.meter,
        usageEvents.referenceId,
      ],
    });
}

export async function updateWorkspaceBranding(
  ownerEmail: string,
  actor: string,
  input: { brandName?: string; accentColor?: string; logoUrl?: string },
) {
  const workspace = await ensureWorkspace(ownerEmail);
  const brandName = input.brandName?.trim() || workspace.name;
  const accentColor = /^#[0-9a-f]{6}$/i.test(input.accentColor || "")
    ? String(input.accentColor).toUpperCase()
    : "#D47751";
  const logoUrl =
    input.logoUrl && /^https:\/\//i.test(input.logoUrl)
      ? input.logoUrl.trim()
      : "";
  await getDb()
    .insert(workspaceBranding)
    .values({
      workspaceId: workspace.id,
      brandName,
      accentColor,
      logoUrl,
      updatedAt: now(),
    })
    .onConflictDoUpdate({
      target: workspaceBranding.workspaceId,
      set: { brandName, accentColor, logoUrl, updatedAt: now() },
    });
  await log(
    workspace.id,
    null,
    actor,
    "branding-updated",
    "Updated client-facing dossier branding.",
  );
}

export async function createBusiness(
  ownerEmail: string,
  actor: string,
  input: {
    name: string;
    category: string;
    city: string;
    country: string;
    website?: string;
    phone?: string;
    address?: string;
    primaryGoal?: string;
    placeId?: string;
    mapsUrl?: string;
  },
) {
  if (!input.name?.trim() || !input.category?.trim() || !input.city?.trim()) {
    throw new Error("Name, category and city are required.");
  }
  const workspace = await ensureWorkspace(ownerEmail);
  const db = getDb();
  const existingRows = await db
    .select()
    .from(businesses)
    .where(eq(businesses.workspaceId, workspace.id));
  const normalizedWebsite = input.website?.trim().replace(/\/+$/, "") || "";
  const observation = normalizeDiscoveryObservation({ ...input });
  const identityKey = discoveryIdentityKey(observation);
  const existing = existingRows.find(item => (identityKey && item.identityKey === identityKey) || sameBusinessLocation(observationOfBusiness(item), observation));
  if (existing) {
    const identityEdited = ["name", "city", "country", "address"].some(key => {
      const field = key as "name" | "city" | "country" | "address";
      return input[field]?.trim() && input[field]?.trim() !== existing[field];
    });
    if (identityEdited) await (await import("./research-requests")).invalidateBusinessResearch(workspace.id, existing.id, actor);
    await db
      .update(businesses)
      .set({
        status: identityEdited ? "pending-approval" : existing.status,
        name: input.name.trim(),
        category: input.category.trim(),
        city: input.city.trim(),
        country: input.country?.trim() || existing.country || "Lithuania",
        website: normalizedWebsite || existing.website,
        phone: input.phone?.trim() || existing.phone,
        address: input.address?.trim() || existing.address,
        primaryGoal:
          input.primaryGoal?.trim() || existing.primaryGoal,
        identityKey: existing.identityKey || identityKey,
        // Updating an owner record does not re-observe or erase its Maps source.
        discoveryJson: readDiscoveryObservation(existing.discoveryJson).observedAt ? existing.discoveryJson : JSON.stringify(observation),
        updatedAt: now(),
      })
      .where(eq(businesses.id, existing.id));
    await log(
      workspace.id,
      existing.id,
      actor,
      "business-updated",
      `Updated ${input.name.trim()} from guided scan intake.`,
    );
    return existing.id;
  }
  await assertWorkspaceEntitlement(ownerEmail, "business");
  const businessId = id("biz");
  const timestamp = now();
  await db.insert(businesses).values({
    id: businessId,
    workspaceId: workspace.id,
    identityKey,
    status: "pending-approval",
    discoveryJson: JSON.stringify(observation),
    name: input.name.trim(),
    category: input.category.trim(),
    city: input.city.trim(),
    country: input.country?.trim() || "Lithuania",
    website: input.website?.trim() || "",
    phone: input.phone?.trim() || "",
    address: input.address?.trim() || "",
    primaryGoal:
      input.primaryGoal?.trim() || "Increase qualified local enquiries",
    updatedAt: timestamp,
  });
  await log(
    workspace.id,
    businessId,
    actor,
    "business-created",
    `Added ${input.name.trim()} to the workspace.`,
  );
  await recordUsage({
    workspaceId: workspace.id,
    businessId,
    meter: "business",
    referenceId: businessId,
    source: "business-created",
  });
  return businessId;
}

// Maps/business discovery runs in the Scout extension and used to keep its
// results only in chrome.storage.local, so the system never listed observed
// businesses for approval. The queue below persists every observed candidate
// as a `pending-approval` business row: visible to the operator, absent from
// dossiers until an explicit approve decision.

export async function listPendingBusinessCandidates(ownerEmail: string) {
  const workspace = await ensureWorkspace(ownerEmail);
  const workflow = await import("./research-requests");
  await workflow.ensureResearchRequestSchema();
  const rejected = await env.DB.prepare("SELECT DISTINCT c.business_id FROM research_candidates c WHERE c.decision='rejected' AND NOT EXISTS(SELECT 1 FROM research_candidates p WHERE p.business_id=c.business_id AND p.decision='pending')").all<{ business_id: string }>();
  const rejectedIds = new Set(rejected.results.map(row => row.business_id));
  const db = getDb();
  const rows = await db
    .select({
      id: businesses.id,
      name: businesses.name,
      category: businesses.category,
      city: businesses.city,
      country: businesses.country,
      website: businesses.website,
      phone: businesses.phone,
      address: businesses.address,
      discoveredAt: businesses.updatedAt,
      discoveryJson: businesses.discoveryJson,
    })
    .from(businesses)
    .where(
      and(
        eq(businesses.workspaceId, workspace.id),
        eq(businesses.status, "pending-approval"),
      ),
    )
    .orderBy(desc(businesses.updatedAt));
  return rows.filter(row => !rejectedIds.has(row.id)).map(({ discoveryJson, ...row }) => ({ ...row, ...readDiscoveryObservation(discoveryJson), id: row.id }));
}

export async function upsertPendingBusinessCandidates(
  ownerEmail: string,
  actor: string,
  market: { category?: string; city?: string; country?: string },
  candidates: Array<Record<string, unknown>>,
) {
  const workspace = await ensureWorkspace(ownerEmail);
  const db = getDb();
  const result = await persistDiscoveryCandidates(db, workspace.id, market, candidates);
  return { ...result, pending: await listPendingBusinessCandidates(ownerEmail) };
}

export async function decidePendingBusinessCandidate(ownerEmail: string, actor: string, businessId: string, decision: "approve" | "reject") {
  const workspace = await ensureWorkspace(ownerEmail);
  const candidate = await getDb().query.businesses.findFirst({ where: and(eq(businesses.id, businessId), eq(businesses.workspaceId, workspace.id)) });
  if (!candidate) throw new Error("Candidate not found in this workspace.");
  const workflow = await import("./research-requests");
  const requestId = "candidate_" + businessId;
  let request = (await workflow.researchSnapshot(ownerEmail)).find(row => row.id === requestId);
  if (!request) {
    await workflow.createResearchRequest(ownerEmail, actor, { id: requestId, business: candidate.name });
    await workflow.captureResearchCandidates(ownerEmail, actor, requestId, [{ ...candidate, ...readDiscoveryObservation(candidate.discoveryJson) }]);
  }
  const current = (await workflow.researchSnapshot(ownerEmail, requestId))[0];
  if (decision === "approve") {
    if (current.identity_state !== 'confirmed') await workflow.selectResearchCandidate(ownerEmail, actor, requestId, businessId);
    await workflow.confirmResearchIdentity(ownerEmail, actor, requestId, businessId, Number(current.revision));
  }
  else await workflow.rejectResearchIdentity(ownerEmail, actor, requestId, businessId);
  request = (await workflow.researchSnapshot(ownerEmail, requestId))[0];
  return { pending: await listPendingBusinessCandidates(ownerEmail), request, jobId: (request.jobs[0] as Record<string, unknown> | undefined)?.id, requestId };
}

const recordValue = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const textValue = (value: unknown, limit = 500) =>
  typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, limit)
    : "";

const cleanRekvizitaiCompanyName = (value: unknown) =>
  textValue(value, 180)
    .replace(/&(?:quot|apos|ldquo|rdquo|bdquo|laquo|raquo|#0*34|#0*39);/gi, " ")
    .replace(/["“”„‟«»‹›'’‘`‛❛❜❝❞]+/g, " ")
    .replace(/[,:;|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const scoreValue = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number)
    ? Math.max(0, Math.min(100, Math.round(number)))
    : null;
};

const finiteNumber = (...values: unknown[]) => {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return null;
};

const durationMetricMs = (...values: unknown[]) => {
  for (const value of values) {
    const direct = finiteNumber(value);
    if (direct !== null) return direct;
    if (typeof value !== "string") continue;
    const match = value.trim().match(/^(-?\d+(?:\.\d+)?)\s*(ms|s)?$/i);
    if (!match) continue;
    const numeric = Number(match[1]);
    if (!Number.isFinite(numeric)) continue;
    return String(match[2] || "ms").toLowerCase() === "s"
      ? numeric * 1_000
      : numeric;
  }
  return null;
};

const textList = (value: unknown, limit = 10) =>
  Array.isArray(value)
    ? value
        .map((item) => textValue(item, 600))
        .filter(Boolean)
        .slice(0, limit)
    : [];

const safePublicUrl = (value: unknown) => {
  const raw = textValue(value, 2_000);
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    return ["http:", "https:"].includes(parsed.protocol)
      ? parsed.toString()
      : "";
  } catch {
    return "";
  }
};

const extensionPageRole = (value: string): WebsitePageEvidence["role"] => {
  let path = "";
  try {
    path = new URL(value).pathname.toLowerCase();
  } catch {
    return "other";
  }
  if (!path || path === "/") return "home";
  if (/kontakt|contact|susisiek|rekvizit/.test(path)) return "contact";
  if (/apie|about|company|komanda|team/.test(path)) return "about";
  if (/paslaug|service|produkt|menu|meniu|offer/.test(path)) return "service";
  if (/location|vietov|filial|adres/.test(path)) return "location";
  return "other";
};

function extensionResearchFact(value: unknown): BusinessResearchFact | null {
  const fact = recordValue(value);
  const sourceUrl = safePublicUrl(fact.sourceUrl);
  const field = textValue(fact.field, 80);
  const factValue = textValue(fact.value, 320);
  const score = Math.max(0, Math.min(100, Math.round(Number(fact.identityScore || fact.confidence || 0) || 0)));
  if (!field || !factValue || !sourceUrl) return null;
  return {
    field,
    value: factValue,
    role: textValue(fact.role, 100),
    confidence: Math.max(0, Math.min(100, Math.round(Number(fact.confidence || score) || 0))),
    identityScore: score,
    confidenceBand: score >= 80 ? "confirmed" : score >= 60 ? "probable" : "weak",
    sourceType: textValue(fact.sourceType, 80) || "web",
    sourceTitle: textValue(fact.sourceTitle, 260),
    sourceUrl,
    observedAt: Number.isFinite(Number(fact.observedAt)) ? Number(fact.observedAt) : null,
  };
}

function extensionCompanyResearch(value: unknown): BusinessCompanyResearch | undefined {
  const raw = recordValue(value);
  const rawStatus = textValue(raw.status, 40);
  const allowedStatuses: BusinessCompanyResearch["status"][] = [
    "not-run",
    "researching",
    "review-ready",
    "complete",
    "partial",
    "unavailable",
  ];
  if (!rawStatus || !allowedStatuses.includes(rawStatus as BusinessCompanyResearch["status"])) {
    return undefined;
  }
  const normalizeFactList = (input: unknown) =>
    (Array.isArray(input) ? input : [])
      .map(extensionResearchFact)
      .filter((fact): fact is BusinessResearchFact => Boolean(fact))
      .slice(0, 50);
  const rawSuggestions = recordValue(raw.suggestions);
  const sourceRows: BusinessResearchSource[] = (Array.isArray(raw.sources) ? raw.sources : [])
    .map((value) => recordValue(value))
    .map((source) => {
      const url = safePublicUrl(source.url);
      if (!url) return null;
      const score = Math.max(0, Math.min(100, Math.round(Number(source.identityScore || 0) || 0)));
      const readStatus = textValue(source.readStatus, 40);
      const matchState = textValue(source.matchState, 40);
      return {
        id: textValue(source.id, 180),
        queryId: textValue(source.queryId, 100),
        query: textValue(source.query, 500),
        page: Math.max(1, Math.round(Number(source.page || 1) || 1)),
        rank: Math.max(0, Math.round(Number(source.rank || 0) || 0)),
        title: textValue(source.title, 260),
        url,
        domain: textValue(source.domain, 180),
        snippet: textValue(source.snippet, 700),
        sourceType: textValue(source.sourceType, 80) || "web",
        identityScore: score,
        confidenceBand: score >= 80 ? "confirmed" : score >= 60 ? "probable" : "weak",
        matchState: ["exact-name", "alias-locality", "address", "phone", "domain", "unverified"].includes(matchState)
          ? (matchState as BusinessResearchSource["matchState"])
          : "unverified",
        matchBasis: textValue(source.matchBasis, 320),
        sharedNameTokens: (Array.isArray(source.sharedNameTokens) ? source.sharedNameTokens : [])
          .map((value) => textValue(value, 60))
          .filter(Boolean)
          .slice(0, 8),
        registryMatchRole: (["selected", "alternate", "candidate"].includes(textValue(source.registryMatchRole, 40))
          ? textValue(source.registryMatchRole, 40)
          : "") as BusinessResearchSource["registryMatchRole"],
        observedAddress: textValue(source.observedAddress, 320),
        observedCity: textValue(source.observedCity, 120),
        addressMatchScore: Math.max(0, Math.min(40, Math.round(Number(source.addressMatchScore || 0) || 0))),
        sameAddress: source.sameAddress === true,
        readStatus: ["observed", "snippet-only", "unavailable", "blocked"].includes(readStatus)
          ? (readStatus as BusinessResearchSource["readStatus"])
          : "snippet-only",
        capturedAt: Number.isFinite(Number(source.capturedAt)) ? Number(source.capturedAt) : null,
      } satisfies BusinessResearchSource;
    })
    .filter((source): source is BusinessResearchSource => Boolean(source))
    .slice(0, 40);
  const websiteRaw = recordValue(raw.websiteCheck);
  const websiteUrl = safePublicUrl(websiteRaw.url);
  const finalWebsiteUrl = safePublicUrl(websiteRaw.finalUrl);
  const websiteActionLinks = (value: unknown) => (Array.isArray(value) ? value : [])
    .map((entry) => recordValue(entry))
    .map((entry) => ({
      url: safePublicUrl(entry.url),
      label: textValue(entry.label, 160),
    }))
    .filter((entry) => Boolean(entry.url))
    .slice(0, 12);
  const gapRaw = recordValue(raw.gapAnalysis);
  const gapRows = (Array.isArray(gapRaw.missing) ? gapRaw.missing : [])
    .map((value) => recordValue(value))
    .map((gap) => {
      const severity = textValue(gap.severity, 40);
      return {
        id: textValue(gap.id, 100),
        label: textValue(gap.label, 180),
        detail: textValue(gap.detail, 500),
        offer: textValue(gap.offer, 500),
        severity: (["high", "medium", "opportunity"].includes(severity)
          ? severity
          : "opportunity") as "high" | "medium" | "opportunity",
      };
    })
    .filter((gap) => Boolean(gap.id && gap.label))
    .slice(0, 16);
  const summaryRaw = recordValue(raw.summary);
  const registryCandidate = (value: unknown): BusinessRegistryCandidate | null => {
    const candidate = recordValue(value);
    const url = safePublicUrl(candidate.url);
    if (!url) return null;
    const readStatus = textValue(candidate.readStatus, 40);
    return {
      title: textValue(candidate.title, 260),
      legalName: textValue(candidate.legalName, 260),
      url,
      address: textValue(candidate.address, 320),
      city: textValue(candidate.city, 120),
      companyCode: textValue(candidate.companyCode, 40),
      identityScore: Math.max(0, Math.min(100, Math.round(Number(candidate.identityScore || 0) || 0))),
      addressMatchScore: Math.max(0, Math.min(40, Math.round(Number(candidate.addressMatchScore || 0) || 0))),
      sameAddress: candidate.sameAddress === true,
      otherCity: candidate.otherCity === true,
      matchState: textValue(candidate.matchState, 60),
      matchBasis: textValue(candidate.matchBasis, 320),
      readStatus: (["observed", "snippet-only", "unavailable", "blocked"].includes(readStatus)
        ? readStatus
        : "snippet-only") as "observed" | "snippet-only" | "unavailable" | "blocked",
    };
  };
  const registrySelection = registryCandidate(raw.registrySelection);
  const registryAlternatives = (Array.isArray(raw.registryAlternatives) ? raw.registryAlternatives : [])
    .map(registryCandidate)
    .filter((candidate): candidate is BusinessRegistryCandidate => Boolean(candidate))
    .slice(0, 8);
  const queryRows = (Array.isArray(raw.queries) ? raw.queries : [])
    .map((value) => recordValue(value))
    .map((query) => ({
      id: textValue(query.id, 100),
      intent: textValue(query.intent, 100),
      queryGroup: (["registry", "public-web", "social"].includes(textValue(query.queryGroup, 40))
        ? textValue(query.queryGroup, 40)
        : "") as "registry" | "public-web" | "social" | "",
      query: textValue(query.query, 500),
      maxPages: Math.max(1, Math.min(3, Math.round(Number(query.maxPages || 1) || 1))),
      maxResults: Math.max(1, Math.min(10, Math.round(Number(query.maxResults || 4) || 4))),
      deferred: query.deferred === true,
      pagesRead: Math.max(0, Math.min(3, Math.round(Number(query.pagesRead || 0) || 0))),
    }))
    .filter((query) => Boolean(query.id && query.query));
  return {
    version: textValue(raw.version, 40) || "9.17.2",
    scanIntegrationVersion: textValue(raw.scanIntegrationVersion, 80) || null,
    registryAttempted: raw.registryAttempted === true,
    status: rawStatus as BusinessCompanyResearch["status"],
    startedAt: Number.isFinite(Number(raw.startedAt)) ? Number(raw.startedAt) : null,
    completedAt: Number.isFinite(Number(raw.completedAt)) ? Number(raw.completedAt) : null,
    identityLockedAt: Number.isFinite(Number(raw.identityLockedAt)) ? Number(raw.identityLockedAt) : null,
    identityScore: Number.isFinite(Number(raw.identityScore))
      ? Math.max(0, Math.min(100, Math.round(Number(raw.identityScore))))
      : null,
    websiteCheck: websiteUrl || finalWebsiteUrl
      ? {
          url: websiteUrl,
          status: textValue(websiteRaw.status, 40),
          identityScore: Number.isFinite(Number(websiteRaw.identityScore))
            ? Math.max(0, Math.min(100, Math.round(Number(websiteRaw.identityScore))))
            : null,
          finalUrl: finalWebsiteUrl,
          title: textValue(websiteRaw.title, 260),
          hoursObserved: websiteRaw.hoursObserved === true,
          openingHours: textList(websiteRaw.openingHours, 20),
          onlineOrderingObserved: websiteRaw.onlineOrderingObserved === true,
          orderLinks: websiteActionLinks(websiteRaw.orderLinks),
          reservationObserved: websiteRaw.reservationObserved === true,
          reservationLinks: websiteActionLinks(websiteRaw.reservationLinks),
          error: textValue(websiteRaw.error, 500),
        }
      : null,
    queries: queryRows,
    sources: sourceRows,
    registrySelection,
    registryAlternatives,
    gapAnalysis: Object.keys(gapRaw).length
      ? {
          version: textValue(gapRaw.version, 40),
          summary: textValue(gapRaw.summary, 800),
          missing: gapRows,
          observed: textList(gapRaw.observed, 24),
        }
      : null,
    suggestions: {
      legalName: extensionResearchFact(rawSuggestions.legalName),
      companyCode: extensionResearchFact(rawSuggestions.companyCode),
      vatCode: extensionResearchFact(rawSuggestions.vatCode),
      registeredAddress: extensionResearchFact(rawSuggestions.registeredAddress),
      ownershipSummary: extensionResearchFact(rawSuggestions.ownershipSummary),
      website: extensionResearchFact(rawSuggestions.website),
      emails: normalizeFactList(rawSuggestions.emails),
      phones: normalizeFactList(rawSuggestions.phones),
      addresses: normalizeFactList(rawSuggestions.addresses),
      managers: normalizeFactList(rawSuggestions.managers),
      directors: normalizeFactList(rawSuggestions.directors),
      founders: normalizeFactList(rawSuggestions.founders),
      owners: normalizeFactList(rawSuggestions.owners),
      openingHours: normalizeFactList(rawSuggestions.openingHours),
      socialProfiles: normalizeFactList(rawSuggestions.socialProfiles),
    },
    summary: Object.keys(summaryRaw).length
      ? {
          googlePagesRead: Math.max(0, Math.round(Number(summaryRaw.googlePagesRead || 0) || 0)),
          resultsObserved: Math.max(0, Math.round(Number(summaryRaw.resultsObserved || 0) || 0)),
          sourcesRead: Math.max(0, Math.round(Number(summaryRaw.sourcesRead || 0) || 0)),
          confirmedSources: Math.max(0, Math.round(Number(summaryRaw.confirmedSources || 0) || 0)),
          probableSources: Math.max(0, Math.round(Number(summaryRaw.probableSources || 0) || 0)),
          rejectedSources: Math.max(0, Math.round(Number(summaryRaw.rejectedSources || 0) || 0)),
          note: textValue(summaryRaw.note, 800),
        }
      : null,
    error: textValue(raw.error, 500) || null,
  };
}

function extensionMapsProfileEvidence(
  lead: Record<string, unknown>,
  evidenceTime: string,
) {
  const scanMeta = recordValue(lead.scanMeta);
  const nested = recordValue(lead.mapsEvidence);
  const nestedScan = recordValue(scanMeta.mapsEvidence);
  const observations = [
    ...(Array.isArray(nested.observations) ? nested.observations : []),
    ...(Array.isArray(nestedScan.observations) ? nestedScan.observations : []),
    ...(Array.isArray(scanMeta.browserObservations) ? scanMeta.browserObservations : []),
    ...(Array.isArray(lead.mapsBrowserObservations) ? lead.mapsBrowserObservations : []),
  ].map((value) => recordValue(value));

  const observedValue = (field: string) =>
    observations
      .filter((row) => textValue(row.field, 80).toLowerCase() === field.toLowerCase())
      .map((row) => textValue(row.value, 2_000))
      .find(Boolean) || "";
  const finiteMetric = (...values: unknown[]) => {
    for (const value of values) {
      const number = Number(String(value ?? "").replace(",", "."));
      if (Number.isFinite(number)) return number;
    }
    return null;
  };
  const reviewAudit = recordValue(lead.reviewAudit);
  const sourceUrl =
    safePublicUrl(lead.mapsUrl) ||
    safePublicUrl(nested.sourceUrl || nested.mapsUrl) ||
    safePublicUrl(nestedScan.sourceUrl || nestedScan.mapsUrl);
  const mapsWebsite =
    safePublicUrl(lead.mapsWebsite) ||
    safePublicUrl(nested.mapsWebsite) ||
    safePublicUrl(nestedScan.mapsWebsite) ||
    safePublicUrl(observedValue("mapsWebsite"));
  const suggestedWebsite = safePublicUrl(lead.suggestedWebsite);
  const profile = {
    source: "google-maps" as const,
    sourceUrl,
    name:
      textValue(lead.name, 180) ||
      textValue(nested.name, 180) ||
      textValue(nestedScan.name, 180) ||
      observedValue("name"),
    category:
      textValue(lead.category, 160) ||
      textValue(nested.category, 160) ||
      textValue(nestedScan.category, 160) ||
      observedValue("category"),
    address:
      textValue(lead.address, 260) ||
      textValue(nested.address, 260) ||
      textValue(nestedScan.address, 260) ||
      observedValue("address"),
    phone:
      textValue(lead.phone, 80) ||
      textValue(nested.phone, 80) ||
      textValue(nestedScan.phone, 80) ||
      observedValue("phone"),
    hours:
      textValue(lead.hours, 2_000) ||
      textValue(nested.hours, 2_000) ||
      textValue(nestedScan.hours, 2_000) ||
      observedValue("hours"),
    mapsWebsite,
    suggestedWebsite,
    rating: finiteMetric(
      lead.rating,
      reviewAudit.rating,
      nested.rating,
      nestedScan.rating,
      observedValue("rating"),
    ),
    reviewCount: finiteMetric(
      lead.reviewCount,
      reviewAudit.count,
      nested.reviewCount,
      nestedScan.reviewCount,
      observedValue("reviewCount"),
    ),
    evidenceState: "observed" as const,
    observedAt:
      textValue(nested.capturedAt) ||
      textValue(nestedScan.capturedAt) ||
      evidenceTime,
  };
  const hasObservedFact = Boolean(
    profile.name ||
      profile.address ||
      profile.phone ||
      profile.hours ||
      profile.mapsWebsite ||
      profile.rating !== null ||
      profile.reviewCount !== null,
  );
  return hasObservedFact ? profile : undefined;
}

function extensionEvidenceBundle(input: {
  lead: Record<string, unknown>;
  seoAudit: Record<string, unknown>;
  pageSpeed: Record<string, unknown>;
  country: string;
  city: string;
  businessName: string;
  website: string;
  evidenceTime: string;
  baselineScanId: string;
}): ScanEvidenceBundle {
  const raw = recordValue(input.seoAudit.raw);
  const companyResearch = extensionCompanyResearch(input.lead.companyResearch);
  const mapsProfile = extensionMapsProfileEvidence(input.lead, input.evidenceTime);
  const crawlRows = Array.isArray(raw.pageCrawl)
    ? raw.pageCrawl
    : Array.isArray(input.seoAudit.pages)
      ? input.seoAudit.pages
      : [];
  const pages: WebsitePageEvidence[] = crawlRows
    .map((value) => recordValue(value))
    .map((page) => {
      const finalUrl = safePublicUrl(page.finalUrl || page.url);
      const requestedUrl = safePublicUrl(page.requestedUrl) || finalUrl;
      if (!finalUrl) return null;
      const status = Number(page.httpStatus || 200);
      return {
        requestedUrl,
        finalUrl,
        role: extensionPageRole(finalUrl),
        httpStatus: Number.isFinite(status) ? status : 200,
        title: textValue(page.title, 500),
        h1: textValue(page.h1, 500),
        metaDescription: textValue(page.metaDescription, 1_000),
        canonical: safePublicUrl(page.canonical),
        cms: textValue(page.cms, 120) || textValue(raw.cms, 120) || "Not detected",
        schemaTypes: textList(page.schemaTypes, 24),
        siteName: textValue(page.siteName, 500),
        visibleAddresses: textList(page.visibleAddresses, 12),
        visibleOpeningHours: textList(page.visibleOpeningHours, 12),
        socialProfileLinks: textList(page.socialProfileLinks, 24).map((value) => safePublicUrl(value)).filter(Boolean),
        structuredEntities: Array.isArray(page.structuredEntities)
          ? page.structuredEntities
              .map((value) => recordValue(value))
              .map((entity, index) => ({
                types: textList(entity.types, 16),
                name: textValue(entity.name, 500),
                telephone: textValue(entity.telephone, 120),
                address: textValue(entity.address, 600),
                url: safePublicUrl(entity.url),
                sameAs: textList(entity.sameAs, 24).map((value) => safePublicUrl(value)).filter(Boolean),
                openingHours: textList(entity.openingHours, 24),
                latitude: Number.isFinite(Number(entity.latitude)) ? Number(entity.latitude) : null,
                longitude: Number.isFinite(Number(entity.longitude)) ? Number(entity.longitude) : null,
                description: textValue(entity.description, 2_000),
                sourcePath: textValue(entity.sourcePath, 180) || `$legacy[${index}]`,
              }))
              .slice(0, 30)
          : [],
        indexability: ["indexable", "noindex"].includes(textValue(page.indexability))
          ? (textValue(page.indexability) as "indexable" | "noindex")
          : "unknown",
        htmlLang: textValue(page.htmlLang, 80),
        metaRobots: textValue(page.metaRobots, 500),
        h1Count: Math.max(0, Math.round(Number(page.h1Count || (textValue(page.h1) ? 1 : 0)) || 0)),
        h2Count: Math.max(0, Math.round(Number(page.h2Count || 0) || 0)),
        internalLinkCount: Math.max(0, Math.round(Number(page.internalLinkCount || 0) || 0)),
        externalLinkCount: Math.max(0, Math.round(Number(page.externalLinkCount || 0) || 0)),
        imageCount: Math.max(0, Math.round(Number(page.imageCount || 0) || 0)),
        missingAltImageCount: Math.max(0, Math.round(Number(page.missingAltImageCount || 0) || 0)),
        formCount: Math.max(0, Math.round(Number(page.formCount || 0) || 0)),
        telLinkCount: Math.max(0, Math.round(Number(page.telLinkCount || 0) || 0)),
        mailtoLinkCount: Math.max(0, Math.round(Number(page.mailtoLinkCount || 0) || 0)),
        bookingLinkCount: Math.max(0, Math.round(Number(page.bookingLinkCount || 0) || 0)),
        orderingLinkCount: Math.max(0, Math.round(Number(page.orderingLinkCount || 0) || 0)),
        wordCount: Math.max(0, Math.round(Number(page.wordCount || 0) || 0)),
        mobileViewport: page.mobileViewport === true,
        observedAt: textValue(page.observedAt) || input.evidenceTime,
      } satisfies WebsitePageEvidence;
    })
    .filter((page): page is WebsitePageEvidence => Boolean(page))
    .slice(0, 5);
  if (!pages.length && input.website) {
    pages.push({
      requestedUrl: input.website,
      finalUrl: safePublicUrl(input.seoAudit.url) || input.website,
      role: "home",
      httpStatus: input.seoAudit.unavailable ? 0 : 200,
      title: textValue(raw.title, 500),
      h1: textValue(raw.h1, 500),
      metaDescription: textValue(raw.metaDescription, 1_000),
      canonical: safePublicUrl(raw.canonical),
      cms: textValue(raw.cms, 120) || "Not detected",
      schemaTypes: textList(raw.schemaTypes, 24),
      siteName: textValue(raw.siteName, 500),
      visibleAddresses: textList(raw.visibleAddresses, 12),
      visibleOpeningHours: textList(raw.visibleOpeningHours, 12),
      socialProfileLinks: textList(raw.socialProfileLinks, 24).map((value) => safePublicUrl(value)).filter(Boolean),
      structuredEntities: [],
      indexability: raw.hasNoindex === true ? "noindex" : "unknown",
      htmlLang: textValue(raw.htmlLang, 80),
      metaRobots: textValue(raw.metaRobots, 500),
      h1Count: Math.max(0, Math.round(Number(raw.h1Count || (textValue(raw.h1) ? 1 : 0)) || 0)),
      h2Count: Math.max(0, Math.round(Number(raw.h2Count || 0) || 0)),
      internalLinkCount: Math.max(0, Math.round(Number(raw.internalLinkCount || 0) || 0)),
      externalLinkCount: Math.max(0, Math.round(Number(raw.externalLinkCount || 0) || 0)),
      imageCount: Math.max(0, Math.round(Number(raw.imageCount || 0) || 0)),
      missingAltImageCount: Math.max(0, Math.round(Number(raw.missingAltImageCount || 0) || 0)),
      formCount: Math.max(0, Math.round(Number(raw.formCount || 0) || 0)),
      telLinkCount: Math.max(0, Math.round(Number(raw.telLinkCount || 0) || 0)),
      mailtoLinkCount: Math.max(0, Math.round(Number(raw.mailtoLinkCount || 0) || 0)),
      bookingLinkCount: Math.max(0, Math.round(Number(raw.bookingLinkCount || 0) || 0)),
      orderingLinkCount: Math.max(0, Math.round(Number(raw.orderingLinkCount || 0) || 0)),
      wordCount: Math.max(0, Math.round(Number(raw.wordCount || 0) || 0)),
      mobileViewport: raw.mobileViewport === true,
      observedAt: input.evidenceTime,
    });
  }
  const rawContacts = [
    ...(Array.isArray(raw.contacts) ? raw.contacts : []),
    ...(Array.isArray(input.seoAudit.contacts) ? input.seoAudit.contacts : []),
  ];
  const contacts: DiscoveredBusinessContact[] = rawContacts
    .map((value) => recordValue(value))
    .map((contact) => {
      const kind = textValue(contact.kind).toLowerCase();
      const value = textValue(contact.value, 254);
      const sourceUrl = safePublicUrl(contact.sourceUrl);
      if (!["email", "phone"].includes(kind) || !value || !sourceUrl) return null;
      const scope = ["general-business", "named-person", "unknown"].includes(
        textValue(contact.scope),
      )
        ? (textValue(contact.scope) as DiscoveredBusinessContact["scope"])
        : "unknown";
      return {
        kind: kind as "email" | "phone",
        value,
        label: textValue(contact.label, 160) || "Public contact observed by Scout",
        scope,
        sourceUrl,
        evidenceState: "observed",
        observedAt: textValue(contact.observedAt) || input.evidenceTime,
      } satisfies DiscoveredBusinessContact;
    })
    .filter((contact): contact is DiscoveredBusinessContact => Boolean(contact));
  for (const fact of companyResearch?.suggestions.emails || []) {
    if (fact.identityScore < 60 || !fact.sourceUrl) continue;
    if (contacts.some((contact) => contact.kind === "email" && contact.value.toLowerCase() === fact.value.toLowerCase())) continue;
    contacts.push({
      kind: "email",
      value: fact.value,
      label: `Public email suggested by ${fact.sourceType || "company research"}`,
      scope: "general-business",
      sourceUrl: fact.sourceUrl,
      evidenceState: "observed",
      observedAt: fact.observedAt ? new Date(fact.observedAt).toISOString() : input.evidenceTime,
    });
  }
  for (const fact of companyResearch?.suggestions.phones || []) {
    if (fact.identityScore < 60 || !fact.sourceUrl) continue;
    const digits = fact.value.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) continue;
    if (contacts.some((contact) => contact.kind === "phone" && contact.value.replace(/\D/g, "") === digits)) continue;
    contacts.push({
      kind: "phone",
      value: fact.value,
      label: fact.role || `Public business phone observed by ${fact.sourceType || "company research"}`,
      scope: "general-business",
      sourceUrl: fact.sourceUrl,
      evidenceState: "observed",
      observedAt: fact.observedAt ? new Date(fact.observedAt).toISOString() : input.evidenceTime,
    });
  }
  const registrySource = recordValue(input.lead.registryEvidence);
  const lithuanian = /^(?:lithuania|lietuva|lt)$/i.test(input.country);
  const searchUrl = lithuanian
    ? `https://www.google.com/search?q=${encodeURIComponent(
        [cleanRekvizitaiCompanyName(input.businessName), "rekvizitai", input.city]
          .filter(Boolean)
          .join(" "),
      )}`
    : "";
  const registry: LithuanianRegistryEvidence = {
    eligible: lithuanian,
    provider: "rekvizitai",
    mode: lithuanian ? "public-lookup" : "not-applicable",
    status: lithuanian ? "licensed-connector-required" : "not-applicable",
    searchUrl,
    sourceUrl: lithuanian ? "https://rekvizitai.vz.lt/en/" : "",
    legalName:
      textValue(registrySource.legalName, 240) ||
      textValue(companyResearch?.suggestions.legalName?.value, 240),
    companyCode:
      textValue(registrySource.companyCode, 80) ||
      textValue(companyResearch?.suggestions.companyCode?.value, 80),
    managerName:
      textValue(registrySource.managerName, 180) ||
      textValue(
        companyResearch?.suggestions.managers?.[0]?.value ||
          companyResearch?.suggestions.directors?.[0]?.value,
        180,
      ),
    managerTitle:
      textValue(registrySource.managerTitle, 120) ||
      textValue(
        companyResearch?.suggestions.managers?.[0]?.role ||
          companyResearch?.suggestions.directors?.[0]?.role,
        120,
      ),
    contacts: contacts.filter((contact) => /rekvizitai(?:\.vz)?\.lt/i.test(contact.sourceUrl)),
    evidenceState: "not-measured",
    retrievedAt: input.evidenceTime,
    confirmedBy: "",
    complianceNote: lithuanian
      ? companyResearch
        ? "Scout observed public company-research sources for the Maps-locked business. Roles are preserved exactly as observed, weak identity matches are not promoted, general phone/email/address facts are not relabelled as a person's direct contact, and no access control was bypassed. Use management personal data only with a documented GDPR lawful basis."
        : "Scout prepared a public Rekvizitai lookup. Automatic fields require an operator-licensed connector or operator confirmation; no directory access control was bypassed and no personal contact was inferred."
      : "Rekvizitai enrichment is restricted to businesses in Lithuania.",
  };
  if (registry.managerName || registry.companyCode || registry.legalName || companyResearch?.suggestions.registeredAddress || registry.contacts.length) {
    registry.status = "observed";
    registry.mode = textValue(registrySource.legalName || registrySource.companyCode || registrySource.managerName)
      ? "licensed-connector"
      : "public-lookup";
    registry.evidenceState = "observed";
    registry.sourceUrl =
      safePublicUrl(registrySource.sourceUrl) ||
      companyResearch?.suggestions.legalName?.sourceUrl ||
      companyResearch?.suggestions.companyCode?.sourceUrl ||
      companyResearch?.suggestions.registeredAddress?.sourceUrl ||
      companyResearch?.suggestions.managers?.[0]?.sourceUrl ||
      companyResearch?.suggestions.directors?.[0]?.sourceUrl ||
      registry.sourceUrl;
  }
  const available = [
    ["five-page website crawl", pages.length > 0],
    ["technical preflight", Boolean(input.seoAudit.url && !input.seoAudit.unavailable)],
    ["public business contacts", contacts.length > 0],
    ["mobile PageSpeed", Number.isFinite(Number(input.pageSpeed.mobileScore))],
    ["Google Maps business profile", Boolean(mapsProfile)],
    ["Google Business Profile", Boolean(input.lead.gbpAudit)],
    ["Maps review evidence", Boolean(input.lead.reviewAudit)],
    ["local SERP", Boolean(input.lead.localSeoAudit)],
    [
      "company identity research",
      Boolean(companyResearch && ["review-ready", "complete", "partial"].includes(companyResearch.status)),
    ],
    ["Lithuanian registry record", registry.status === "observed"],
  ] as const;
  const availableDimensions = available.filter(([, yes]) => yes).map(([label]) => label);
  const missingDimensions = available.filter(([, yes]) => !yes).map(([label]) => label);
  const percent = Math.round((availableDimensions.length / available.length) * 100);
  const confidence = percent >= 70 ? "high" : percent >= 35 ? "medium" : "low";
  return {
    schemaVersion: "2.0",
    generatedAt: input.evidenceTime,
    requestedUrl: input.website,
    finalUrl: pages[0]?.finalUrl || input.website,
    redirectChain: [],
    pages,
    contacts,
    linkChecks: { checkedCount: 0, maximumCount: 12, results: [] },
    preflight: {
      cms: pages[0]?.cms || textValue(raw.cms, 120) || "Not detected",
      https: /^https:/i.test(pages[0]?.finalUrl || input.website),
      canonical: pages[0]?.canonical || safePublicUrl(raw.canonical),
      robotsStatus: "unavailable",
      sitemapStatus: "unavailable",
      renderedDomRequired: false,
      checkedPageCount: pages.length,
      maxPageCount: 5,
    },
    registry,
    companyResearch,
    mapsProfile,
    coverage: {
      percent,
      confidence,
      availableDimensions,
      missingDimensions,
      provisional: missingDimensions.length > 0,
    },
    validation: {
      state: input.baselineScanId ? "rescanned" : "baseline",
      baselineScanId: input.baselineScanId,
      changedDimensions: [],
      unchangedDimensions: [],
    },
  };
}

export async function importExtensionResult(
  ownerEmail: string,
  actor: string,
  input: {
    lead?: Record<string, unknown>;
    category?: string;
    city?: string;
    country?: string;
  },
) {
  const { workspace: meteredWorkspace } = await assertWorkspaceEntitlement(
    ownerEmail,
    "scan",
  );
  const lead = recordValue(input.lead);
  await (await import("./research-requests")).ensureResearchRequestSchema();
  // A Scout-local approval flag is not server authorization. An imported
  // observation must match a persisted explicitly confirmed location.
  const approvedRows = await env.DB.prepare("SELECT b.* FROM businesses b JOIN research_requests r ON r.selected_business_id=b.id WHERE r.workspace_id=? AND r.identity_state='confirmed'").bind(meteredWorkspace.id).all<Record<string, unknown>>();
  if (!approvedRows.results.some(row => sameBusinessLocation(normalizeDiscoveryObservation(lead), normalizeDiscoveryObservation({ ...row, mapsUrl: readDiscoveryObservation(String(row.discovery_json || '{}')).mapsUrl, placeId: readDiscoveryObservation(String(row.discovery_json || '{}')).placeId })))) {
    throw new Error("Capture and explicitly confirm this business in the shared Research workspace before importing research. Scout-local approval does not authorize server research.");
  }
  const seoAudit = recordValue(lead.seoAudit);
  const pageSpeed = recordValue(lead.pageSpeed);
  const gbpAudit = recordValue(lead.gbpAudit);
  const reviewAudit = recordValue(lead.reviewAudit);
  const localSeoAudit = recordValue(lead.localSeoAudit);
  const competitorData = recordValue(lead.competitorData);
  const publicDiscovery = recordValue(lead.publicDiscovery);
  const scanMeta = recordValue(lead.scanMeta);
  const clientVisibilityReview = recordValue(lead.clientVisibilityReview);
  const importedAiFinalReview = recordValue(clientVisibilityReview.aiFinalReview);
  const importedMapsProfile = extensionMapsProfileEvidence(lead, now());
  const name = textValue(lead.name, 180) || textValue(importedMapsProfile?.name, 180);
  if (!name) throw new Error("The extension result has no captured business name.");
  const website =
    safePublicUrl(lead.mapsWebsite) ||
    safePublicUrl(lead.suggestedWebsite) ||
    safePublicUrl(importedMapsProfile?.mapsWebsite) ||
    safePublicUrl(importedMapsProfile?.suggestedWebsite);
  const category =
    textValue(lead.category, 160) ||
    textValue(input.category, 160) ||
    "Local business";
  const city = textValue(input.city, 120) || "Target market";
  const country = textValue(input.country, 120) || "Lithuania";
  const businessId = await createBusiness(ownerEmail, actor, {
    name,
    category,
    city,
    country,
    placeId: textValue(lead.placeId, 300),
    mapsUrl: textValue(lead.mapsUrl, 1000),
    website,
    phone: textValue(lead.phone, 80) || textValue(importedMapsProfile?.phone, 80),
    address: textValue(lead.address, 260) || textValue(importedMapsProfile?.address, 260),
    primaryGoal: "Grow qualified local visibility and enquiries",
  });
  const { workspace } = await businessFor(ownerEmail, businessId);
  const db = getDb();
  const previousScan = await db.query.scans.findFirst({
    where: eq(scans.businessId, businessId),
    orderBy: [desc(scans.createdAt)],
  });
  const scanId = id("scan");
  const websiteScore = scoreValue(seoAudit.score);
  const pageSpeedScore = scoreValue(pageSpeed.mobileScore);
  const pageSpeedMetrics = recordValue(pageSpeed.metrics);
  const lcpMetric = recordValue(pageSpeedMetrics.lcp);
  const tbtMetric = recordValue(pageSpeedMetrics.tbt);
  const clsMetric = recordValue(pageSpeedMetrics.cls);
  const fcpMetric = recordValue(pageSpeedMetrics.fcp);
  const speedIndexMetric = recordValue(pageSpeedMetrics.speedIndex);
  const lcpMs = durationMetricMs(
    pageSpeed.lcpNumericMs,
    pageSpeed.lcpNumericValue,
    lcpMetric.numericValue,
    lcpMetric.value,
    pageSpeed.lcp,
  );
  const tbtMs = durationMetricMs(
    pageSpeed.tbtNumericMs,
    pageSpeed.tbtNumericValue,
    tbtMetric.numericValue,
    tbtMetric.value,
    pageSpeed.tbt,
  );
  const clsValue = finiteNumber(
    pageSpeed.clsNumericValue,
    clsMetric.numericValue,
    clsMetric.value,
    pageSpeed.cls,
  );
  const fcpMs = durationMetricMs(
    pageSpeed.fcpNumericMs,
    fcpMetric.numericValue,
    fcpMetric.value,
    pageSpeed.fcp,
  );
  const speedIndexMs = durationMetricMs(
    pageSpeed.speedIndexNumericMs,
    speedIndexMetric.numericValue,
    speedIndexMetric.value,
    pageSpeed.si,
  );
  const localResearchAvailable =
    recordValue(localSeoAudit.research).evidenceAvailable === true ||
    textValue(localSeoAudit.status).toLowerCase() === "complete";
  const visibilityScore = localResearchAvailable
    ? scoreValue(localSeoAudit.score)
    : null;
  const gbpRaw = Number(gbpAudit.score);
  const localScore =
    Number.isFinite(gbpRaw) && gbpRaw >= 0 && gbpRaw <= 5
      ? Math.round(gbpRaw * 20)
      : null;
  const publicCompetitors = Array.isArray(publicDiscovery.competitorCandidates)
    ? publicDiscovery.competitorCandidates.slice(0, 20)
    : [];
  const competitors = publicCompetitors.length
    ? publicCompetitors
    : Array.isArray(competitorData.competitors)
      ? competitorData.competitors.slice(0, 20)
      : [];
  const capturedAt = Number(scanMeta.capturedAt);
  const evidenceTime = Number.isFinite(capturedAt)
    ? new Date(capturedAt).toISOString()
    : now();
  const availableLabels = [
    websiteScore !== null ? "on-page checklist" : "",
    pageSpeedScore !== null ? "mobile PageSpeed" : "",
    localScore !== null ? "Maps profile checklist" : "",
    visibilityScore !== null ? "local search research" : "",
    scoreValue(reviewAudit.rating) !== null ? "Maps rating" : "",
  ].filter(Boolean);
  const evidenceBundle = extensionEvidenceBundle({
    lead,
    seoAudit,
    pageSpeed,
    country,
    city,
    businessName: name,
    website,
    evidenceTime,
    baselineScanId: previousScan?.id || "",
  });
  const evidenceJson = JSON.stringify(evidenceBundle);
  await db.insert(scans).values({
    id: scanId,
    businessId,
    status: "complete",
    evidenceState: "observed",
    source: "Growth OS Chrome extension",
    summary: availableLabels.length
      ? `Imported real extension evidence captured ${evidenceTime}: ${availableLabels.join(", ")}. Unavailable layers remain not measured.`
      : `Imported the observed Google Maps identity captured ${evidenceTime}; no numeric provider result was available.`,
    scoreStatesJson: JSON.stringify({
      visibility:
        visibilityScore !== null ? "measured" : "not-measured",
      website:
        websiteScore !== null
          ? "calculated"
          : pageSpeedScore !== null
            ? "measured"
            : "not-measured",
      local: localScore !== null ? "observed" : "not-measured",
      authority: "not-measured",
    }),
    competitorsJson: JSON.stringify(competitors),
    evidenceJson,
    evidenceHash: await sha256(evidenceJson),
    baselineScanId: previousScan?.id || "",
    coveragePercent: evidenceBundle.coverage.percent,
    confidence: evidenceBundle.coverage.confidence,
    revision: (previousScan?.revision || 0) + 1,
    visibilityScore: visibilityScore ?? 0,
    websiteScore: websiteScore ?? pageSpeedScore ?? 0,
    localScore: localScore ?? 0,
    authorityScore: 0,
    providerCost: 0,
  });
  const importedCanonicalClaims = [
    ...acquisitionEvidenceClaims(evidenceBundle),
    ...websiteEvidenceClaims(evidenceBundle),
    ...publicDiscoveryEvidenceClaims(publicDiscovery, evidenceTime),
  ];
  await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId,
    scanId,
    claims: importedCanonicalClaims,
  });
  await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId,
    business: {
      name,
      website,
      phone: textValue(lead.phone, 80) || textValue(importedMapsProfile?.phone, 80),
      address: textValue(lead.address, 260) || textValue(importedMapsProfile?.address, 260),
      category,
    },
  });

  await db
    .update(businesses)
    .set({
      status: "scanned",
      visibilityScore: visibilityScore ?? 0,
      websiteScore: websiteScore ?? pageSpeedScore ?? 0,
      localScore: localScore ?? 0,
      authorityScore: 0,
      updatedAt: now(),
    })
    .where(eq(businesses.id, businessId));

  const metricRows: Array<typeof metrics.$inferInsert> = [];
  if (visibilityScore !== null) {
    metricRows.push({
      id: id("metric"),
      businessId,
      metric: "visibility",
      value: visibilityScore,
      evidenceState: "measured",
      capturedAt: evidenceTime,
    });
  }
  if (websiteScore !== null) {
    metricRows.push({
      id: id("metric"),
      businessId,
      metric: "website",
      value: websiteScore,
      evidenceState: "calculated",
      capturedAt: evidenceTime,
    });
  } else if (pageSpeedScore !== null) {
    metricRows.push({
      id: id("metric"),
      businessId,
      metric: "website",
      value: pageSpeedScore,
      evidenceState: "measured",
      capturedAt: evidenceTime,
    });
  }
  if (pageSpeedScore !== null) {
    metricRows.push({
      id: id("metric"),
      businessId,
      metric: "mobile-performance",
      value: pageSpeedScore,
      evidenceState: "measured",
      capturedAt: evidenceTime,
    });
  }
  for (const [metric, value] of [
    ["lcp_ms", lcpMs],
    ["tbt_ms", tbtMs],
    ["cls", clsValue],
    ["fcp_ms", fcpMs],
    ["speed_index_ms", speedIndexMs],
  ] as const) {
    if (value === null) continue;
    metricRows.push({
      id: id("metric"),
      businessId,
      metric,
      value,
      evidenceState: "measured",
      capturedAt: evidenceTime,
    });
  }
  if (localScore !== null) {
    metricRows.push({
      id: id("metric"),
      businessId,
      metric: "local",
      value: localScore,
      evidenceState: "calculated",
      capturedAt: evidenceTime,
    });
  }
  const mapsRating = Number(reviewAudit.rating);
  if (Number.isFinite(mapsRating) && mapsRating >= 0 && mapsRating <= 5) {
    metricRows.push({
      id: id("metric"),
      businessId,
      metric: "maps-rating",
      value: mapsRating,
      evidenceState: "observed",
      capturedAt: evidenceTime,
    });
  }
  if (metricRows.length) await db.insert(metrics).values(metricRows);

  const issueGroups = [
    {
      pillar: "Website",
      values: [
        ...textList(seoAudit.issues, 8),
        ...textList(seoAudit.opportunities, 5),
      ],
      source: safePublicUrl(seoAudit.url) || website || "Extension on-page audit",
    },
    {
      pillar: "Mobile performance",
      values: textList(pageSpeed.issues, 8),
      source: safePublicUrl(pageSpeed.url) || "Google PageSpeed",
    },
    {
      pillar: "Google Business Profile",
      values: textList(gbpAudit.missingFields, 8).map(
        (field) => `Missing or unverified profile field: ${field}`,
      ),
      source: safePublicUrl(lead.mapsUrl) || "Google Maps browser observation",
    },
    {
      pillar: "Local search",
      values: textList(localSeoAudit.issues, 8),
      source: "Extension local-search research",
    },
  ];
  const issueRows = issueGroups.flatMap((group) =>
    group.values.map((detail, index) => ({
      id: id("finding"),
      businessId,
      scanId,
      pillar: group.pillar,
      severity: index < 2 ? "high" : "medium",
      title: detail.slice(0, 150),
      detail,
      evidenceState: "observed" as const,
      source: group.source,
    })),
  );
  if (issueRows.length) await db.insert(findings).values(issueRows.slice(0, 24));

  const existingTasks = await db
    .select()
    .from(tasks)
    .where(eq(tasks.businessId, businessId));
  const newTasks = issueRows
    .slice(0, 10)
    .filter(
      (finding) =>
        !existingTasks.some(
          (task) =>
            task.title.toLowerCase() === finding.title.toLowerCase(),
        ),
    )
    .map((finding, index) => ({
      id: id("task"),
      businessId,
      title: finding.title,
      rationale: `Resolve the captured ${finding.pillar.toLowerCase()} evidence before publishing or claiming improvement.`,
      priority: index < 3 ? "P0" : index < 7 ? "P1" : "P2",
      dueAt: due(Math.min(30, 2 + index * 3)),
    }));
  if (newTasks.length) await db.insert(tasks).values(newTasks);
  await log(
    workspace.id,
    businessId,
    actor,
    "extension-scan-imported",
    `Imported observed evidence for ${name} from the Chrome scanner.`,
  );
  if (textValue(importedAiFinalReview.status, 80).toLowerCase() === "complete") {
    const reviewContent = recordValue(importedAiFinalReview.content || importedAiFinalReview.result);
    const headline = textValue(reviewContent.headline, 240);
    const executiveSummary = textValue(reviewContent.executiveSummary, 900);
    const priorityActions = Array.isArray(reviewContent.priorityActions)
      ? reviewContent.priorityActions.slice(0, 6).map((row) => textValue(recordValue(row).title || recordValue(row).action || row, 260)).filter(Boolean)
      : [];
    await log(
      workspace.id,
      businessId,
      actor,
      "extension-ai-review-imported-v10d",
      JSON.stringify({
        kind: "non-authoritative-ai-review",
        headline,
        executiveSummary,
        priorityActions,
        rule: "Imported AI synthesis is analysis-only. It is not canonical evidence and cannot increase evidence confidence or authorize execution.",
      }).slice(0, 2200),
    );
  }
  await recordUsage({
    workspaceId: meteredWorkspace.id,
    businessId,
    meter: "scan",
    referenceId: scanId,
    source: "chrome-extension-import",
  });
  return businessId;
}

export async function runScanIntake(_ownerEmail: string, _actor: string, input: ScanIntake): Promise<string> {
  if (input.mode === "website") {
    if (!input.website?.trim()) throw new Error("Website URL is required.");
    throw new Error("Confirm the exact business identity in the shared Research workspace before starting research. Website-only audits do not require Scout.");
  }
  throw new Error("Maps collection uses the optional browser engine. Capture and confirm the candidate in the shared Research workspace.");
}

async function businessFor(ownerEmail: string, businessId: string) {
  const workspace = await ensureWorkspace(ownerEmail);
  const business = await getDb().query.businesses.findFirst({
    where: eq(businesses.id, businessId),
  });
  if (!business || business.workspaceId !== workspace.id) {
    throw new Error("Business not found in this workspace.");
  }
  return { workspace, business: business as Business };
}

export async function runScan(
  ownerEmail: string,
  actor: string,
  businessId: string,
  options: { scanId?: string; publicOnly?: boolean; mapsProfile?: import("./types").MapsProfileEvidence; jobGuard?: { jobId: string; leaseToken: string } } = {},
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  if (business.status === "pending-approval") throw new Error("Confirm the exact business identity before starting research.");
  await copyLegacyScanEvidence(workspace.id,businessId);
  const db = getDb();
  if(options.scanId) {
    const existing=await db.query.scans.findFirst({where:eq(scans.id,options.scanId)});
    if(existing) {if(existing.businessId!==businessId)throw Error("Scan operation belongs to another business.");await resumeScanDerivation(ownerEmail,businessId,existing.id);return;}
  }
  const {entitlement}=await assertWorkspaceEntitlement(ownerEmail, "scan");
  const scanId=options.scanId||id("scan");
  const reservation=await reserveOperation({workspaceId:workspace.id,businessId,meter:'scan',operationKey:scanId,limit:entitlement.limits.scans,ttlMs:600000});
  try {
  const previousScan = await db.query.scans.findFirst({
    where: eq(scans.businessId, businessId),
    orderBy: [desc(scans.createdAt)],
  });
  // Legacy records may still contain a delivery/directory URL in the website field.
  // Preserve the observed link in discovery evidence, but never audit that platform as the client site.
  const researchTarget = { ...await scopedPlanningBusiness(ownerEmail,business), website: researchWebsite(business.website) };
  const research = await collectResearch(researchTarget, { publicOnly: options.publicOnly, mapsProfile: options.mapsProfile });
  if (!research.hasEvidence) {
    throw new Error(`${research.summary} No substitute scores were generated.`);
  }
  const timestamp = now();
  const changedDimensions: string[] = [];
  const unchangedDimensions: string[] = [];
  if (previousScan) {
    for (const [dimension, value] of Object.entries(research.scores)) {
      const previousValue = previousScan[
        `${dimension}Score` as
          | "visibilityScore"
          | "websiteScore"
          | "localScore"
          | "authorityScore"
      ];
      const currentState = research.scoreStates[
        dimension as keyof typeof research.scoreStates
      ];
      if (currentState === "not-measured") continue;
      if (Number(previousValue) === Number(value)) unchangedDimensions.push(dimension);
      else changedDimensions.push(dimension);
    }
  }
  research.websiteEvidence.validation = {
    state: previousScan ? "rescanned" : "baseline",
    baselineScanId: previousScan?.id || "",
    changedDimensions,
    unchangedDimensions,
  };
  const evidenceJson = JSON.stringify(research.websiteEvidence);
  const scanValues = {
    id: scanId,
    businessId,
    status: "complete",
    evidenceState: research.evidenceState,
    source: research.source,
    summary: research.summary,
    scoreStatesJson: JSON.stringify(research.scoreStates),
    competitorsJson: JSON.stringify(research.competitors),
    evidenceJson,
    evidenceHash: await sha256(evidenceJson),
    baselineScanId: previousScan?.id || "",
    coveragePercent: research.coverage.percent,
    confidence: research.coverage.confidence,
    revision: (previousScan?.revision || 0) + 1,
    visibilityScore: research.scores.visibility,
    websiteScore: research.scores.website,
    localScore: research.scores.local,
    authorityScore: research.scores.authority,
    providerCost: research.cost,
  };
  const scanCanonicalClaims = [
    ...acquisitionEvidenceClaims(research.websiteEvidence),
    ...websiteEvidenceClaims(research.websiteEvidence),
    ...performanceEvidenceClaims({
      lab: research.performanceEvidence,
      field: research.fieldPerformanceEvidence,
    }),
  ];
  const claimRows = await buildEvidenceClaimRows({
    workspaceId: workspace.id,
    businessId,
    scanId,
    claims: scanCanonicalClaims,
  });
  const measuredFindings: Array<typeof findings.$inferInsert> = [];
  if (research.scoreStates.visibility !== "not-measured") {
    measuredFindings.push({
      id: id("finding"),
      businessId,
      scanId,
      pillar: "Search visibility",
      severity: research.scores.visibility < 55 ? "high" : "medium",
      title:
        research.scores.visibility < 55
          ? "Local discovery has meaningful headroom"
          : "Visibility base is established",
      detail: research.competitors.length
        ? `Measured competitors include ${research.competitors.slice(0, 3).join(", ")}. Build the approved page cluster before broad content production.`
        : "The live search response did not place this domain in the measured result window.",
      evidenceState: research.scoreStates.visibility,
      source: research.source,
    });
  }
  if (research.scoreStates.website !== "not-measured") {
    measuredFindings.push({
      id: id("finding"),
      businessId,
      scanId,
      pillar: "Website",
      severity: research.scores.website < 60 ? "high" : "medium",
      title:
        research.scores.website < 60
          ? "Mobile performance needs repair"
          : "Mobile performance has a usable base",
      detail:
        research.scoreStates.website === "measured"
          ? `Use the measured PageSpeed result to prioritize the next technical revision: LCP ${research.performanceEvidence?.metrics.lcp.displayValue || "unavailable"}, TBT ${research.performanceEvidence?.metrics.tbt.displayValue || "unavailable"}, CLS ${research.performanceEvidence?.metrics.cls.displayValue || "unavailable"}. Conversion quality still requires human review.`
          : "Use the Growth OS public-site checklist to repair missing crawl, metadata, schema and mobile foundations. This calculated readiness value is not traffic or conversion analytics.",
      evidenceState: research.scoreStates.website,
      source: research.source,
    });
  }
  if (research.websiteEvidence.pages.length) {
    measuredFindings.push({
      id: id("finding"),
      businessId,
      scanId,
      pillar: "Inspection preflight",
      severity: research.websiteEvidence.preflight.renderedDomRequired
        ? "high"
        : "medium",
      title: research.websiteEvidence.preflight.renderedDomRequired
        ? "Rendered DOM verification is required before implementation"
        : `${research.websiteEvidence.pages.length}-page implementation preflight completed`,
      detail: `Growth OS followed the public home, contact, about, service or location paths up to the five-page limit. CMS: ${research.websiteEvidence.preflight.cms}. Final URL: ${research.websiteEvidence.finalUrl}. HTTPS: ${research.websiteEvidence.preflight.https ? "observed" : "not observed"}. Robots: ${research.websiteEvidence.preflight.robotsStatus}. Sitemap: ${research.websiteEvidence.preflight.sitemapStatus}.`,
      evidenceState: "observed",
      source: research.websiteEvidence.finalUrl,
    });
  }
  if (
    research.websiteEvidence.pages.length &&
    !research.websiteEvidence.contacts.some((contact) => contact.kind === "email")
  ) {
    measuredFindings.push({
      id: id("finding"),
      businessId,
      scanId,
      pillar: "Contact path",
      severity: "medium",
      title: "No public business email was observed in the inspected pages",
      detail:
        "Growth OS checked up to five same-origin public pages and did not observe a visible or mailto business email. This is not proof that no email exists; inspect rendered or protected contact flows before adding one.",
      evidenceState: "observed",
      source: research.websiteEvidence.finalUrl,
    });
  }
  // One atomic D1 batch: scan row, evidence claims, findings and business
  // status commit together or not at all. Previously a mid-pipeline failure
  // left a lying status='complete' scan with zero evidence and an unscanned
  // business (BLOCKER 1, live-proven on workerd D1 2026-10-14).
  await persistScanCompletion(getDb(), {
    settlement:{workspaceId:workspace.id,source:research.source,cost:research.cost,reservationId:reservation.id,leaseToken:reservation.token,derivation:{research,actor,timestamp}},
    jobGuard: options.jobGuard,
    scan: scanValues,
    claimRows,
    findingRows: measuredFindings,
    businessUpdate: {
      businessId,
      status: "scanned",
      visibilityScore: research.scores.visibility,
      websiteScore: research.scores.website,
      localScore: research.scores.local,
      authorityScore: research.scores.authority,
      updatedAt: timestamp,
    },
  });
  await resumeScanDerivation(ownerEmail,businessId,scanId);
  } catch(error) { await releaseOperation(reservation); throw error; }

}

/** Repairable projection, never another crawl or usage charge. */
export async function resumeScanDerivation(ownerEmail:string,businessId:string,scanId:string) {
  const {workspace,business}=await businessFor(ownerEmail,businessId),db=getDb();
  const timestamp=now(),token=crypto.randomUUID();
  const pending=await env.DB.prepare(`UPDATE engine_outbox SET state='running',lease_token=?,next_attempt_at=?,updated_at=? WHERE id=? AND workspace_id=? AND business_id=? AND state IN ('pending','running') AND attempts<5 AND next_attempt_at<=? RETURNING payload_json,attempts`)
    .bind(token,new Date(Date.now()+300000).toISOString(),timestamp,`scan-derived:${scanId}`,workspace.id,businessId,timestamp).first<{payload_json:string;attempts:number}>();
  if(!pending)return;
  try {
    const payload=JSON.parse(pending.payload_json) as {research:Awaited<ReturnType<typeof collectResearch>>;actor:string;timestamp:string};
    if(!payload.research)throw Error('Scan projection payload is unavailable.');
    await deriveScanCompletion(db,workspace,business,scanId,payload.research,payload.actor,payload.timestamp);
    await db.update(engineOutbox).set({state:'complete',attempts:pending.attempts+1,lastError:'',updatedAt:now()}).where(and(eq(engineOutbox.id,`scan-derived:${scanId}`),eq(engineOutbox.leaseToken,token)));
  }catch(error){
    const attempts=pending.attempts+1;
    await db.update(engineOutbox).set({state:attempts>=5?'failed':'pending',attempts,lastError:error instanceof Error?error.message.slice(0,500):'Projection failed',nextAttemptAt:new Date(Date.now()+Math.min(600000,5000*2**(attempts-1))).toISOString(),updatedAt:now()}).where(and(eq(engineOutbox.id,`scan-derived:${scanId}`),eq(engineOutbox.leaseToken,token)));throw error;
  }
}
/** Explicit repair of saved evidence: no new collection or usage charge. */
export async function retryScanProjection(ownerEmail:string,actor:string,businessId:string,scanId:string) {
  const {workspace}=await businessFor(ownerEmail,businessId),at=now();
  const reset=await env.DB.prepare("UPDATE engine_outbox SET state='pending',attempts=0,last_error='',next_attempt_at=?,updated_at=? WHERE id=? AND workspace_id=? AND business_id=? AND kind='scan-derived' AND state='failed'")
    .bind(at,at,`scan-derived:${scanId}`,workspace.id,businessId).run();
  if(!reset.meta?.changes)throw Error('This saved projection is not awaiting manual repair. Refresh the dossier.');
  await getDb().insert(activityEvents).values({id:id('projection-retry'),workspaceId:workspace.id,businessId,actor,action:'scan-projection-retry',detail:`Explicit repair of saved scan ${scanId}; no collection or scan charge.`});
  await resumeScanDerivation(ownerEmail,businessId,scanId);
  return {status:'projection-repaired'};
}
async function deriveScanCompletion(db:ReturnType<typeof getDb>,workspace:typeof workspaces.$inferSelect,business:Business,scanId:string,research:Awaited<ReturnType<typeof collectResearch>>,actor:string,timestamp:string) {
  const businessId=business.id;
  // Idempotent twin refresh derives from the committed evidence; kept outside
  // the batch because it interleaves reads with its own writes.
  await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId,
    business: {
      name: business.name,
      website: business.website,
      phone: business.phone,
      address: business.address,
      category: business.category,
    },
  });
  const existingTasks = await db
    .select()
    .from(tasks)
    .where(eq(tasks.businessId, businessId));
  const commandQueue = [
    {
      title: "Approve the market position and target query",
      rationale:
        "One approved growth thesis keeps the website, content and local profile aligned.",
      priority: "P0",
      dueAt: due(2),
    },
    ...(research.scoreStates.website !== "not-measured"
      ? [
          {
            title: "Repair the highest-impact measured website gap",
            rationale:
              "Use the live PageSpeed evidence to choose the first technical repair before producing more pages.",
            priority: "P1",
            dueAt: due(4),
          },
        ]
      : [
          {
            title: "Connect website performance evidence",
            rationale:
              "Run PageSpeed successfully before creating performance implementation claims.",
            priority: "P1",
            dueAt: due(4),
          },
        ]),
    ...(research.scoreStates.visibility !== "not-measured"
      ? [
          {
            title: "Build the measured local intent page cluster",
            rationale:
              "Connect the core service, location proof, FAQs and conversion path to the live search query.",
            priority: "P1",
            dueAt: due(7),
          },
        ]
      : [
          {
            title: "Connect live SERP evidence",
            rationale:
              "Validate public search observations and keyword hypotheses. Optional provider datasets add measured rankings and demand; AI suggestions alone are not measurements.",
            priority: "P1",
            dueAt: due(7),
          },
        ]),
    {
      title: "Connect authority evidence before link planning",
      rationale:
        "Backlink quantity and quality remain unavailable until a provider returns them; do not substitute generic prospect claims.",
      priority: "P2",
      dueAt: due(12),
    },
    ...(research.websiteEvidence.preflight.renderedDomRequired
      ? [
          {
            title: "Complete the rendered DOM and CMS preflight",
            rationale:
              "The public HTML appears app-rendered. Inspect the rendered page and actual CMS before creating platform-specific instructions.",
            priority: "P0",
            dueAt: due(2),
          },
        ]
      : []),
    ...(!research.websiteEvidence.contacts.some(
      (contact) => contact.kind === "email",
    )
      ? [
          {
            title: "Verify the public business email route",
            rationale:
              "No email was observed in the five-page public crawl. Inspect rendered contact flows, then add only an owner-approved general business address if needed.",
            priority: "P1",
            dueAt: due(5),
          },
        ]
      : []),
    ...(research.websiteEvidence.registry.eligible
      ? [
          {
            title:
              research.websiteEvidence.registry.status === "observed"
                ? "Confirm the licensed Lithuanian registry evidence"
                : "Open and confirm the Rekvizitai company record",
            rationale:
              research.websiteEvidence.registry.status === "observed"
                ? "Verify the legal name, company code, manager and public business contacts against the retained licensed source before outreach."
                : "Growth OS prepared a Lithuania-only Rekvizitai lookup. Confirm the exact public company page manually or connect the licensed XML/API gateway; do not infer personal contact details.",
            priority: "P1",
            dueAt: due(3),
          },
        ]
      : []),
    {
      title: "Re-scan after implementation and verify the evidence diff",
      rationale:
        "Implementation is not verification. Capture a new versioned scan, compare it with this baseline, and leave unavailable metrics unavailable.",
      priority: "P1",
      dueAt: due(14),
    },
  ];
  const unseenCommands = commandQueue.filter(
    (command) =>
      !existingTasks.some((task) => task.title === command.title),
  );
  if (unseenCommands.length) {
    await db.insert(tasks).values(
      unseenCommands.map((command) => ({
        id: `scan_task_${businessId}_${command.title.replace(/[^a-z0-9]/gi,"_")}`,
        businessId,
        ...command,
      })),
    ).onConflictDoNothing();
  }
  for (const [metric, value] of Object.entries(research.scores)) {
    const evidenceState =
      research.scoreStates[
        metric as keyof typeof research.scoreStates
      ];
    if (evidenceState === "not-measured") continue;
    await db.insert(metrics).values({
      id: `scan_metric_${scanId}_${metric}`,
      businessId,
      metric,
      value,
      evidenceState,
      capturedAt: timestamp,
    }).onConflictDoNothing();
  }
  if (research.performanceEvidence) {
    const performance = research.performanceEvidence;
    const detailedMetrics = [
      ["mobile_pagespeed", performance.mobileScore],
      ["lcp_ms", performance.metrics.lcp.value],
      ["tbt_ms", performance.metrics.tbt.value],
      ["cls", performance.metrics.cls.value],
      ["fcp_ms", performance.metrics.fcp?.value],
      ["speed_index_ms", performance.metrics.speedIndex?.value],
    ] as const;
    for (const [metric, value] of detailedMetrics) {
      const numericValue = Number(value);
      if (!Number.isFinite(numericValue)) continue;
      await db.insert(metrics).values({
        id: `scan_metric_${scanId}_${metric}`,
        businessId,
        metric,
        value: numericValue,
        evidenceState: "measured",
        capturedAt: performance.measuredAt,
      }).onConflictDoNothing();
    }
  }
  await db.insert(activityEvents).values({id:`scan-completed:${scanId}`,workspaceId:workspace.id,businessId,actor,action:'scan-completed',detail:`Completed a ${research.evidenceState} scan using ${research.source}.`}).onConflictDoNothing();
}
export async function processDueScanProjections(limit=5) {
  const rows=await env.DB.prepare(`SELECT o.id,o.business_id,w.owner_email FROM engine_outbox o JOIN workspaces w ON w.id=o.workspace_id WHERE o.kind='scan-derived' AND o.state IN ('pending','running') AND o.attempts<5 AND o.next_attempt_at<=? ORDER BY o.next_attempt_at LIMIT ?`).bind(now(),Math.min(20,Math.max(1,limit))).all<{id:string;business_id:string;owner_email:string}>();
  for(const row of rows.results||[]){try{await resumeScanDerivation(row.owner_email,row.business_id,row.id.slice('scan-derived:'.length));}catch{/* Failure and backoff are already persisted; another business must still advance. */}}
}

const providerDimensionLabels: Record<string, string> = {
  serp: "local SERP",
  keywords: "keyword demand",
  "backlink-summary": "authority / backlink index",
  anchors: "anchor-text profile",
  "referring-domains": "referring domains",
  "backlink-competitors": "backlink competitors",
  "link-gap": "link gap",
  "top-linked-pages": "top linked pages",
  "new-lost-backlinks": "new / lost backlink movement",
  "on-page": "external OnPage verification",
};

function providerMetricUnit(metric: string) {
  if (/position/i.test(metric)) return "position";
  if (/cost|usd/i.test(metric)) return "usd";
  if (/ratio|ctr|competition/i.test(metric)) return "ratio";
  if (/rank|score/i.test(metric)) return "score";
  return "count";
}

function providerDatasetMetricName(datasetId: string, metric: string) {
  return `${datasetId}_${metric}`
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^a-z0-9]+/gi, "_")
    .replace(/^_|_$/g, "")
    .toLowerCase()
    .slice(0, 100);
}

export async function syncSurgicalWebsiteEvidence(
  ownerEmail: string,
  actor: string,
  input: { businessId: string },
) {
  const { workspace, business } = await businessFor(ownerEmail, input.businessId);
  const website = researchWebsite(business.website);
  if (!website) {
    throw new Error("No business website is available to observe. Confirm or add the real website first.");
  }
  const audit = await collectSurgicalWebsiteEvidence(website);
  if (!audit) throw new Error("The website observer returned no public HTML evidence.");
  const generatedAt = audit.evidence.generatedAt;
  const emptyRegistry: LithuanianRegistryEvidence = {
    eligible: false,
    provider: "rekvizitai",
    mode: "not-applicable",
    status: "not-applicable",
    searchUrl: "",
    sourceUrl: "",
    legalName: "",
    companyCode: "",
    managerName: "",
    managerTitle: "",
    contacts: [],
    evidenceState: "not-measured",
    retrievedAt: generatedAt,
    confirmedBy: "",
    complianceNote: "Website-only observation; registry evidence was not requested.",
  };
  const bundle: ScanEvidenceBundle = {
    ...audit.evidence,
    registry: emptyRegistry,
    coverage: {
      percent: Math.round((audit.evidence.preflight.checkedPageCount / Math.max(1, audit.evidence.preflight.maxPageCount)) * 100),
      confidence: audit.evidence.preflight.checkedPageCount >= 4 ? "high" : audit.evidence.preflight.checkedPageCount >= 2 ? "medium" : "low",
      availableDimensions: ["surgical website evidence"],
      missingDimensions: [],
      provisional: audit.evidence.preflight.checkedPageCount < audit.evidence.preflight.maxPageCount,
    },
    validation: {
      state: "baseline",
      baselineScanId: "",
      changedDimensions: [],
      unchangedDimensions: [],
    },
  };
  const scanId = `website_${id("evidence")}`;
  const claims = websiteEvidenceClaims(bundle);
  await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId: business.id,
    scanId,
    claims,
  });
  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId: business.id,
    business: {
      name: business.name,
      website: business.website,
      phone: business.phone,
      address: business.address,
      category: business.category,
    },
  });
  await log(workspace.id, business.id, actor, "website.evidence.observed", `Observed ${audit.evidence.preflight.checkedPageCount} public page(s) and persisted ${claims.length} canonical evidence claims.`);
  return {
    scanId,
    audit,
    claimCount: claims.length,
    twin,
  };
}

export async function syncEntityConsistencyEvidence(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const generatedAt = now();
  let websiteScanId = "";
  let websiteClaimCount = 0;
  let websitePagesObserved = 0;

  // Reuse the existing surgical website observer so entity comparison is based
  // on a fresh direct observation rather than a second crawler implementation.
  if (business.website) {
    const audit = await collectSurgicalWebsiteEvidence(business.website);
    if (audit) {
      websiteScanId = `entity-website:${businessId}:${generatedAt}`;
      websitePagesObserved = audit.evidence.preflight.checkedPageCount;
      const emptyRegistry: LithuanianRegistryEvidence = {
        eligible: false,
        provider: "rekvizitai",
        mode: "not-applicable",
        status: "not-applicable",
        searchUrl: "",
        sourceUrl: "",
        legalName: "",
        companyCode: "",
        managerName: "",
        managerTitle: "",
        contacts: [],
        evidenceState: "not-measured",
        retrievedAt: generatedAt,
        confirmedBy: "",
        complianceNote: "Entity-consistency refresh; registry evidence was not requested.",
      };
      const websiteBundle: ScanEvidenceBundle = {
        ...audit.evidence,
        registry: emptyRegistry,
        coverage: {
          percent: Math.round((audit.evidence.preflight.checkedPageCount / Math.max(1, audit.evidence.preflight.maxPageCount)) * 100),
          confidence: audit.evidence.preflight.checkedPageCount >= 4 ? "high" : audit.evidence.preflight.checkedPageCount >= 2 ? "medium" : "low",
          availableDimensions: ["entity website observation"],
          missingDimensions: [],
          provisional: audit.evidence.preflight.checkedPageCount < audit.evidence.preflight.maxPageCount,
        },
        validation: {
          state: "baseline",
          baselineScanId: "",
          changedDimensions: [],
          unchangedDimensions: [],
        },
      };
      const websiteClaims = websiteEvidenceClaims(websiteBundle);
      const persistedWebsite = await persistEvidenceClaims({
        workspaceId: workspace.id,
        businessId,
        scanId: websiteScanId,
        claims: websiteClaims,
      });
      websiteClaimCount = persistedWebsite.length;
    }
  }

  const runId = `entity-consistency:${businessId}:${generatedAt}`;
  const bundle = await buildEntityConsistencyForBusiness({
    businessId,
    runId,
    websiteScanId: websiteScanId || undefined,
    generatedAt,
  });
  const claims = entityConsistencyClaims(bundle);
  const persisted = await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId,
    scanId: runId,
    claims,
  });
  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId,
    business: {
      name: business.name,
      website: business.website,
      phone: business.phone,
      address: business.address,
      category: business.category,
    },
  });
  await log(
    workspace.id,
    businessId,
    actor,
    "entity-consistency-synced",
    `Deterministic entity consistency synchronized: ${bundle.counts.MATCH} match, ${bundle.counts.MISMATCH} mismatch, ${bundle.counts.MISSING} missing, ${bundle.counts.UNKNOWN} unknown. ${websitePagesObserved} website page(s) refreshed; ${websiteClaimCount} website claims and ${persisted.length} comparison claims persisted.`,
  );
  return {
    bundle,
    websiteRefresh: { scanId: websiteScanId, pagesObserved: websitePagesObserved, claimCount: websiteClaimCount },
    canonicalEvidence: {
      runId,
      claimCount: persisted.length,
      twinSchemaVersion: twin.schemaVersion,
    },
  };
}

export async function getCanonicalBusinessEvidence(
  ownerEmail: string,
  businessId: string,
) {
  await businessFor(ownerEmail, businessId);
  return canonicalEvidenceForBusiness(businessId);
}

export async function syncProviderEvidenceBlueprint(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    profile?: ProviderEvidenceBundle["profile"];
    budgetLimitUsd?: number;
    /** Ask the providers again even when the scan archive holds a fresh answer. */
    forceFresh?: boolean;
  },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  await assertWorkspaceEntitlement(ownerEmail, "provider");
  const db = getDb();
  const latestScan = await db.query.scans.findFirst({
    where: eq(scans.businessId, business.id),
    orderBy: [desc(scans.createdAt)],
  });
  if (!latestScan) {
    throw new Error(
      "Run or import the business scan before spending provider credits. The blueprint must attach to a versioned evidence baseline.",
    );
  }

  let evidenceBundle: ScanEvidenceBundle;
  try {
    evidenceBundle = JSON.parse(latestScan.evidenceJson) as ScanEvidenceBundle;
  } catch {
    throw new Error(
      "The latest scan evidence is unreadable. Run a new scan before spending provider credits.",
    );
  }
  if (evidenceBundle.schemaVersion !== "2.0" || !evidenceBundle.coverage) {
    throw new Error(
      "The latest scan uses an older evidence contract. Run a new scan before spending provider credits.",
    );
  }

  const result = await runProviderEvidenceBlueprint(await scopedPlanningBusiness(ownerEmail,business), {
    profile: input.profile,
    budgetLimitUsd: input.budgetLimitUsd,
    credentials: resolveResearchProviderCredentials(await resolveWorkspaceIntegrationValues(workspace.id)),
    archive: d1ObservationArchive({ workspaceId: workspace.id, businessId: business.id, runId: `blueprint:${business.id}:${crypto.randomUUID()}`, forceFresh: input.forceFresh === true }),
  });
  const canonicalProviderClaims = providerEvidenceClaims(result.bundle);
  const persistedProviderClaims = await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId: business.id,
    scanId: latestScan.id,
    claims: canonicalProviderClaims,
  });
  const canonicalTwin = await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId: business.id,
    business: {
      name: business.name,
      website: business.website,
      phone: business.phone,
      address: business.address,
      category: business.category,
    },
  });

  const allDimensions = new Set([
    ...evidenceBundle.coverage.availableDimensions,
    ...evidenceBundle.coverage.missingDimensions,
    ...Object.values(providerDimensionLabels),
  ]);
  const availableDimensions = new Set(
    evidenceBundle.coverage.availableDimensions,
  );
  for (const dataset of result.bundle.datasets) {
    const dimension = providerDimensionLabels[dataset.id];
    if (!dimension) continue;
    if (dataset.status === "measured") availableDimensions.add(dimension);
    else availableDimensions.delete(dimension);
  }
  const missingDimensions = [...allDimensions].filter(
    (dimension) => !availableDimensions.has(dimension),
  );
  const enrichmentCoverage={measured:result.bundle.measuredDatasetIds.length,requested:result.bundle.datasetOrder.length,percent:Math.round(result.bundle.measuredDatasetIds.length/Math.max(1,result.bundle.datasetOrder.length)*100)};
  const publicProfile=evidenceBundle.coverage.profileId==='public-research-v1';
  const coveragePercent = publicProfile?evidenceBundle.coverage.percent:allDimensions.size?Math.round(availableDimensions.size/allDimensions.size*100):0;
  const confidence=publicProfile?evidenceBundle.coverage.confidence:coveragePercent>=70?'high':coveragePercent>=35?'medium':'low';
  evidenceBundle.providerEvidence=result.bundle;
  evidenceBundle.coverage=publicProfile?{...evidenceBundle.coverage,enrichment:enrichmentCoverage}:{percent:coveragePercent,confidence,profileId:'enrichment-v1',availableDimensions:[...availableDimensions],missingDimensions,provisional:missingDimensions.length>0,enrichment:enrichmentCoverage};

  let scoreStates: Record<string, string> = {};
  try {
    scoreStates = JSON.parse(latestScan.scoreStatesJson) as Record<string, string>;
  } catch {
    scoreStates = {};
  }
  if (result.visibility !== null) scoreStates.visibility = "calculated";
  if (result.authority !== null) scoreStates.authority = "calculated";

  const serpDataset = result.bundle.datasets.find(
    (dataset) => dataset.id === "serp" && dataset.status === "measured",
  );
  const competitorRows = serpDataset
    ? serpDataset.rows
        .filter(
          (row) =>
            String(row.domain || "") &&
            !String(row.domain || "").endsWith(result.bundle.targetDomain),
        )
        .slice(0, 12)
        .map((row) => ({
          name: String(row.domain || row.title || "Organic competitor"),
          domain: String(row.domain || ""),
          url: String(row.url || ""),
          position: Number(row.position) || "Observed result",
          evidenceState: "measured",
          query: serpDataset.query,
          sourceUrl: serpDataset.endpoint,
          observedAt: serpDataset.capturedAt,
        }))
    : [];
  const evidenceJson = JSON.stringify(evidenceBundle);
  const measuredProviders = [
    ...new Set(
      result.bundle.datasets
        .filter((dataset) => dataset.status === "measured")
        .map((dataset) => dataset.providerLabel),
    ),
  ];
  const sourceSuffix = measuredProviders.length
    ? ` + ${measuredProviders.join(" + ")} provider blueprint`
    : " + provider blueprint attempted";
  const blueprintSummary = `${result.bundle.measuredDatasetIds.length}/${result.bundle.datasetOrder.length} external datasets measured in ${result.bundle.profile} mode. Provider-reported API cost: $${result.bundle.totalCostUsd.toFixed(4)} under a pre-request $${result.bundle.budgetLimitUsd.toFixed(2)} guard. ${persistedProviderClaims.length} scoped canonical external-dataset claims persisted; Digital Twin schema ${canonicalTwin.schemaVersion} rebuilt. Missing datasets remain unavailable.`;

  await db
    .update(scans)
    .set({
      evidenceJson,
      evidenceHash: await sha256(evidenceJson),
      source: `${latestScan.source}${sourceSuffix}`.slice(0, 900),
      summary: `${latestScan.summary} ${blueprintSummary}`.slice(0, 4_000),
      scoreStatesJson: JSON.stringify(scoreStates),
      competitorsJson: competitorRows.length
        ? JSON.stringify(competitorRows)
        : latestScan.competitorsJson,
      coveragePercent,
      confidence,
      visibilityScore:
        result.visibility === null
          ? latestScan.visibilityScore
          : result.visibility,
      authorityScore:
        result.authority === null ? latestScan.authorityScore : result.authority,
      providerCost: latestScan.providerCost + result.bundle.totalCostUsd,
    })
    .where(eq(scans.id, latestScan.id));
  await db
    .update(businesses)
    .set({
      visibilityScore:
        result.visibility === null
          ? business.visibilityScore
          : result.visibility,
      authorityScore:
        result.authority === null ? business.authorityScore : result.authority,
      updatedAt: now(),
    })
    .where(eq(businesses.id, business.id));

  for (const [metric, value] of [
    ["visibility", result.visibility],
    ["authority", result.authority],
  ] as const) {
    if (value === null) continue;
    await db.insert(metrics).values({
      id: id("metric"),
      businessId: business.id,
      metric,
      value,
      evidenceState: "calculated",
      capturedAt: result.bundle.generatedAt,
    });
  }

  for (const dataset of result.bundle.datasets) {
    if (dataset.status !== "measured") continue;
    const period = dataset.capturedAt.slice(0, 10);
    for (const [rawMetric, rawValue] of Object.entries(dataset.metrics)) {
      if (typeof rawValue !== "number" || !Number.isFinite(rawValue)) continue;
      const metric = providerDatasetMetricName(dataset.id, rawMetric);
      await db
        .insert(providerMeasurements)
        .values({
          id: id("provider_metric"),
          workspaceId: workspace.id,
          businessId: business.id,
          providerId: dataset.providerId,
          metric,
          value: rawValue,
          unit: providerMetricUnit(metric),
          periodStart: period,
          periodEnd: period,
          evidenceState: "measured",
          source: dataset.source,
          metadataJson: JSON.stringify({
            datasetId: dataset.id,
            endpoint: dataset.endpoint,
            taskId: dataset.taskId,
            target: dataset.target,
            query: dataset.query,
            location: dataset.location,
            language: dataset.language,
            device: dataset.device,
            freshUntil: dataset.freshUntil,
            rows: dataset.rows,
            note: dataset.note,
          }),
          capturedAt: dataset.capturedAt,
        })
        .onConflictDoUpdate({
          target: [
            providerMeasurements.businessId,
            providerMeasurements.providerId,
            providerMeasurements.metric,
            providerMeasurements.periodStart,
            providerMeasurements.periodEnd,
          ],
          set: {
            value: rawValue,
            unit: providerMetricUnit(metric),
            evidenceState: "measured",
            source: dataset.source,
            metadataJson: JSON.stringify({
              datasetId: dataset.id,
              endpoint: dataset.endpoint,
              taskId: dataset.taskId,
              target: dataset.target,
              query: dataset.query,
              location: dataset.location,
              language: dataset.language,
              device: dataset.device,
              freshUntil: dataset.freshUntil,
              rows: dataset.rows,
              note: dataset.note,
            }),
            capturedAt: dataset.capturedAt,
          },
        });
    }
  }

  const existingTasks = await db
    .select({ title: tasks.title })
    .from(tasks)
    .where(eq(tasks.businessId, business.id));
  const existingTitles = new Set(existingTasks.map((task) => task.title));
  const providerCommands = [
    ...(result.bundle.measuredDatasetIds.includes("keywords")
      ? [
          {
            title: "Map measured keyword evidence to one approved page cluster",
            rationale:
              "Use provider-supplied demand and position rows only as prioritization evidence; verify intent and assign one useful destination before drafting content.",
            priority: "P1",
            dueAt: due(5),
          },
        ]
      : []),
    ...(result.bundle.measuredDatasetIds.includes("link-gap")
      ? [
          {
            title: "Qualify the first measured link-gap candidates manually",
            rationale:
              "Check topical relevance, editorial quality, contact path and link policy before drafting outreach. A candidate is not a placement.",
            priority: "P1",
            dueAt: due(7),
          },
        ]
      : []),
    ...(result.bundle.measuredDatasetIds.includes("new-lost-backlinks")
      ? [
          {
            title: "Schedule the 30-day backlink evidence recheck",
            rationale:
              "Compare the next provider snapshot with this locked baseline before claiming authority growth or link recovery.",
            priority: "P2",
            dueAt: due(30),
          },
        ]
      : []),
  ].filter((command) => !existingTitles.has(command.title));
  if (providerCommands.length) {
    await db.insert(tasks).values(
      providerCommands.map((command) => ({
        id: id("task"),
        businessId: business.id,
        ...command,
      })),
    );
  }

  await log(
    workspace.id,
    business.id,
    actor,
    "provider-blueprint-completed",
    blueprintSummary,
  );
  await recordUsage({
    workspaceId: workspace.id,
    businessId: business.id,
    meter: "provider",
    referenceId: `provider-blueprint:${latestScan.id}:${result.bundle.generatedAt}`,
    source: measuredProviders.join(" + ") || "provider-blueprint",
    unitCost: result.bundle.totalCostUsd,
    metadata: {
      profile: result.bundle.profile,
      requestCount: result.bundle.requestCount,
      measuredDatasetIds: result.bundle.measuredDatasetIds,
      missingDatasetIds: result.bundle.missingDatasetIds,
      budgetLimitUsd: result.bundle.budgetLimitUsd,
    },
  });
  return result.bundle;
}

export async function confirmLithuanianRegistryEvidence(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    sourceUrl?: string;
    legalName?: string;
    companyCode?: string;
    managerName?: string;
    managerTitle?: string;
    publicPhone?: string;
    publicEmail?: string;
  },
) {
  const { workspace, business } = await businessFor(ownerEmail, input.businessId);
  if (!/^(?:lithuania|lietuva|lt)$/i.test(business.country.trim())) {
    throw new Error("Rekvizitai confirmation is available only for Lithuania.");
  }
  const sourceUrl = safePublicUrl(input.sourceUrl);
  if (!sourceUrl) throw new Error("Paste the exact public Rekvizitai company URL.");
  const source = new URL(sourceUrl);
  if (
    source.protocol !== "https:" ||
    !(
      source.hostname === "rekvizitai.vz.lt" ||
      source.hostname.endsWith(".rekvizitai.vz.lt")
    )
  ) {
    throw new Error("Registry evidence must link to an HTTPS Rekvizitai page.");
  }
  const legalName = textValue(input.legalName, 240);
  const companyCode = textValue(input.companyCode, 80);
  const managerName = textValue(input.managerName, 180);
  const managerTitle = textValue(input.managerTitle, 120);
  const publicPhone = textValue(input.publicPhone, 80);
  const publicEmail = textValue(input.publicEmail, 254).toLowerCase();
  if (!legalName && !companyCode && !managerName) {
    throw new Error(
      "Confirm at least the legal name, company code, or manager shown on the source page.",
    );
  }
  if (
    publicEmail &&
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(
      publicEmail,
    )
  ) {
    throw new Error("The public business email format is invalid.");
  }
  if (publicPhone && publicPhone.replace(/\D/g, "").length < 7) {
    throw new Error("The public business phone format is invalid.");
  }
  const db = getDb();
  const scan = await db.query.scans.findFirst({
    where: eq(scans.businessId, business.id),
    orderBy: [desc(scans.createdAt)],
  });
  if (!scan) throw new Error("Run the business scan before confirming registry evidence.");
  let evidence: ScanEvidenceBundle;
  try {
    evidence = JSON.parse(scan.evidenceJson) as ScanEvidenceBundle;
  } catch {
    throw new Error("The latest scan has no readable versioned evidence bundle.");
  }
  const confirmedAt = now();
  const contacts: DiscoveredBusinessContact[] = [
    ...(evidence.registry?.contacts || []),
    ...(publicPhone
      ? [
          {
            kind: "phone" as const,
            value: publicPhone,
            label: "Operator-confirmed public registry business phone",
            scope: "general-business" as const,
            sourceUrl,
            evidenceState: "observed" as const,
            observedAt: confirmedAt,
          },
        ]
      : []),
    ...(publicEmail
      ? [
          {
            kind: "email" as const,
            value: publicEmail,
            label: "Operator-confirmed public registry business email",
            scope: "general-business" as const,
            sourceUrl,
            evidenceState: "observed" as const,
            observedAt: confirmedAt,
          },
        ]
      : []),
  ].filter(
    (contact, index, all) =>
      all.findIndex(
        (candidate) =>
          candidate.kind === contact.kind &&
          candidate.value.toLowerCase() === contact.value.toLowerCase(),
      ) === index,
  );
  evidence.registry = {
    eligible: true,
    provider: "rekvizitai",
    mode: "public-lookup",
    status: "operator-confirmed",
    searchUrl:
      evidence.registry?.searchUrl ||
      `https://www.google.com/search?q=${encodeURIComponent(
        [cleanRekvizitaiCompanyName(business.name), "rekvizitai", business.city]
          .filter(Boolean)
          .join(" "),
      )}`,
    sourceUrl,
    legalName,
    companyCode,
    managerName,
    managerTitle: managerTitle || (managerName ? "Manager / director" : ""),
    contacts,
    evidenceState: "observed",
    retrievedAt: confirmedAt,
    confirmedBy: actor,
    complianceNote:
      "Operator-confirmed from the linked public Rekvizitai page. This record is evidence for manual business outreach only; it is not permission for bulk redistribution, automated calls, or automated email sending.",
  };
  const available = new Set(evidence.coverage.availableDimensions || []);
  const missing = new Set(evidence.coverage.missingDimensions || []);
  available.add("Lithuanian registry record");
  missing.delete("Lithuanian registry record");
  const denominator = available.size + missing.size || 1;
  const coveragePercent = Math.round((available.size / denominator) * 100);
  const confidence =
    coveragePercent >= 70 ? "high" : coveragePercent >= 35 ? "medium" : "low";
  evidence.coverage = {
    ...evidence.coverage,
    percent: coveragePercent,
    confidence,
    availableDimensions: [...available],
    missingDimensions: [...missing],
    provisional: missing.size > 0,
  };
  const evidenceJson = JSON.stringify(evidence);
  await db
    .update(scans)
    .set({
      evidenceJson,
      evidenceHash: await sha256(evidenceJson),
      coveragePercent,
      confidence,
    })
    .where(eq(scans.id, scan.id));
  await log(
    workspace.id,
    business.id,
    actor,
    "registry-evidence-confirmed",
    "Confirmed source-linked Lithuania company evidence. No call or message was sent.",
  );
}

export async function saveSearchEvidenceWorkspace(
  ownerEmail: string,
  actor: string,
  businessId: string,
  workspace: SearchEvidenceWorkspace,
) {
  const { workspace: ownerWorkspace, business } = await businessFor(
    ownerEmail,
    businessId,
  );
  const db = getDb();
  const scan = await db.query.scans.findFirst({
    where: eq(scans.businessId, business.id),
    orderBy: [desc(scans.createdAt)],
  });
  if (!scan) throw new Error("Run the business scan before building search evidence.");
  let evidence: ScanEvidenceBundle;
  try {
    evidence = JSON.parse(scan.evidenceJson) as ScanEvidenceBundle;
  } catch {
    throw new Error("The latest scan has no readable versioned evidence bundle.");
  }
  const previousByQuery = new Map(
    (evidence.searchEvidence?.queries || []).map((query) => [
      query.query.toLocaleLowerCase(),
      query.observations || [],
    ]),
  );
  workspace.queries = workspace.queries.map((query) => ({
    ...query,
    observations: previousByQuery.get(query.query.toLocaleLowerCase()) || [],
  }));
  const observedCount = workspace.queries.reduce(
    (total, query) => total + query.observations.length,
    0,
  );
  if (observedCount) workspace.status = "verified";
  evidence.searchEvidence = workspace;
  if (workspace.citations.length) {
    const available = new Set(evidence.coverage.availableDimensions || []);
    available.add("grounded competitor source context");
    evidence.coverage.availableDimensions = [...available];
  }
  const evidenceJson = JSON.stringify(evidence);
  await db
    .update(scans)
    .set({ evidenceJson, evidenceHash: await sha256(evidenceJson) })
    .where(eq(scans.id, scan.id));
  await log(
    ownerWorkspace.id,
    business.id,
    actor,
    "search-evidence-generated",
    workspace.generator === "operator-imported"
      ? `Imported one operator-reviewed Gemini App local-market report with ${workspace.citations.length} retained source links; target mention status applies only to that run.`
      : workspace.generator === "provider-grounded" ||
      workspace.generator === "gemini-grounded" ||
      workspace.generator === "evidence-bundle"
      ? `Created a ${workspace.providerLabel || "Gemini"} competitor brief from ${workspace.groundingProvider || "attributed search evidence"} with ${workspace.citations.length} cited sources; exact rankings remain unmeasured.`
      : `Prepared ${workspace.queries.length} manual Google and Maps verification searches; no ranking was inferred.`,
  );
}

export async function confirmSearchEvidenceObservation(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    queryId?: string;
    businessName?: string;
    resultUrl?: string;
    resultType?: string;
    positionLabel?: string;
    answerExcerpt?: string;
    sourceTitle?: string;
  },
) {
  const { workspace, business } = await businessFor(ownerEmail, input.businessId);
  const db = getDb();
  const scan = await db.query.scans.findFirst({
    where: eq(scans.businessId, business.id),
    orderBy: [desc(scans.createdAt)],
  });
  if (!scan) throw new Error("Run the business scan before recording search evidence.");
  let evidence: ScanEvidenceBundle;
  try {
    evidence = JSON.parse(scan.evidenceJson) as ScanEvidenceBundle;
  } catch {
    throw new Error("The latest scan has no readable versioned evidence bundle.");
  }
  const searchEvidence = evidence.searchEvidence;
  if (!searchEvidence) {
    throw new Error("Build the Search Evidence Lab before recording a result.");
  }
  const query = searchEvidence.queries.find(
    (item) => item.id === textValue(input.queryId, 100),
  );
  if (!query) throw new Error("Choose one exact prepared search query.");
  const businessName = textValue(input.businessName, 180);
  const resultUrl = safePublicUrl(input.resultUrl);
  const positionLabel = textValue(input.positionLabel, 100);
  const allowedTypes = new Set([
    "organic",
    "local-pack",
    "maps",
    "ai-overview",
    "other",
  ]);
  const resultType = allowedTypes.has(textValue(input.resultType, 40))
    ? (textValue(input.resultType, 40) as SearchEvidenceObservation["resultType"])
    : "other";
  if (!businessName || !resultUrl || !positionLabel) {
    throw new Error(
      "Business name, exact result URL, and visible position label are required.",
    );
  }
  const observedAt = now();
  const observation: SearchEvidenceObservation = {
    id: id("search_observation"),
    queryId: query.id,
    businessName,
    resultUrl,
    resultType,
    positionLabel,
    sourceUrl: query.googleSearchUrl,
    evidenceState: "observed",
    observedAt,
    observedBy: actor,
    answerExcerpt: textValue(input.answerExcerpt, 2_000),
    sourceTitle: textValue(input.sourceTitle, 240),
  };
  query.observations = [
    observation,
    ...(query.observations || []).filter(
      (item) =>
        !(
          item.resultUrl === observation.resultUrl &&
          item.positionLabel.toLowerCase() === observation.positionLabel.toLowerCase()
        ),
    ),
  ].slice(0, 20);
  searchEvidence.status = "verified";
  evidence.searchEvidence = searchEvidence;
  const evidenceJson = JSON.stringify(evidence);
  let competitors: unknown[] = [];
  try {
    const parsed = JSON.parse(scan.competitorsJson || "[]") as
      | unknown[]
      | { competitors?: unknown[] };
    competitors = Array.isArray(parsed) ? parsed : parsed.competitors || [];
  } catch {
    competitors = [];
  }
  const competitorRecord = {
    name: observation.businessName,
    position: observation.positionLabel,
    url: observation.resultUrl,
    evidenceState: observation.evidenceState,
    query: query.query,
    sourceUrl: observation.sourceUrl,
    observedAt: observation.observedAt,
    resultType: observation.resultType,
  };
  const normalizedCompetitors = [
    competitorRecord,
    ...competitors.filter((item) => {
      const row = recordValue(item);
      return !(
        textValue(row.url, 2_000) === observation.resultUrl &&
        textValue(row.query, 180).toLowerCase() === query.query.toLowerCase()
      );
    }),
  ].slice(0, 30);
  await db
    .update(scans)
    .set({
      evidenceJson,
      evidenceHash: await sha256(evidenceJson),
      competitorsJson: JSON.stringify(normalizedCompetitors),
    })
    .where(eq(scans.id, scan.id));
  await log(
    workspace.id,
    business.id,
    actor,
    "search-result-observed",
    `Recorded one operator-observed ${resultType} result for “${query.query}”. No ranking outside that exact observation was inferred.`,
  );
}

async function generateStrategy(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const latestScan = await getDb().query.scans.findFirst({
    where: eq(scans.businessId, businessId),
    orderBy: [desc(scans.createdAt)],
  });
  if (!latestScan) throw new Error("Run or import acquisition evidence before compiling a strategy.");
  const compiled = await compileNextBestAction(ownerEmail, actor, businessId);
  const next = compiled.bundle.opportunities.find((item) => item.id === compiled.bundle.nextBestOpportunityId) || null;
  await getDb().insert(strategies).values({
    id: id("strategy"),
    businessId,
    status: "draft",
    headline: next ? `Next Best Action · ${next.title}` : "No evidence-ready Next Best Action is proven yet",
    positioning: next
      ? `${business.name}: ${next.reason} This draft strategy is a compatibility projection of canonical compiler run ${compiled.bundle.runId}; AI did not create the trigger.`
      : `${business.name}: collect or refresh missing canonical evidence before approving implementation. No generic SEO roadmap is substituted.`,
    roadmapJson: JSON.stringify(compiled.bundle.opportunities.slice(0, 8).map((item, index) => ({
      order: index + 1,
      opportunityId: item.id,
      ruleId: item.ruleId,
      title: item.title,
      objective: item.objective,
      actionType: item.action.actionType,
      target: item.action.target,
      priorityScore: item.priorityScore,
      componentCoveragePercent: item.componentCoveragePercent,
      evidenceClaimIds: item.evidenceClaimIds,
      expectedValue: item.expectedValue,
      verificationPlan: item.action.verificationPlan,
      canonical: true,
    }))),
  });
  await log(
    workspace.id,
    businessId,
    actor,
    "strategy-generated",
    next
      ? `Generated a legacy strategy projection from canonical compiler run ${compiled.bundle.runId}. Next Best Action: ${next.title}.`
      : `Generated a legacy strategy projection showing that no evidence-ready Next Best Action is currently proven.`,
  );
}

async function approveStrategy(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace } = await businessFor(ownerEmail, businessId);
  const strategy = await getDb().query.strategies.findFirst({
    where: eq(strategies.businessId, businessId),
    orderBy: [desc(strategies.createdAt)],
  });
  if (!strategy) throw new Error("Generate a strategy first.");
  await getDb()
    .update(strategies)
    .set({ status: "approved", approvedAt: now() })
    .where(eq(strategies.id, strategy.id));
  await log(
    workspace.id,
    businessId,
    actor,
    "strategy-approved",
    "Approved the strategy for downstream generation.",
  );
}

export async function generateSiteRevision(
  ownerEmail: string,
  actor: string,
  businessId: string,
  options: {
    externalContent?: unknown;
    externalProviderLabel?: string;
  } = {},
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const db = getDb();
  const strategy = await db.query.strategies.findFirst({
    where: eq(strategies.businessId, businessId),
    orderBy: [desc(strategies.createdAt)],
  });
  if (!strategy || strategy.status !== "approved") {
    throw new Error("Approve the strategy before generating a site.");
  }
  const existing = await db
    .select()
    .from(websiteRevisions)
    .where(eq(websiteRevisions.businessId, businessId));
  const revisionId = id("site");
  const revision = existing.length + 1;
  const composition = await prepareSiteStudioComposition({
    ownerEmail,
    actor,
    business,
    strategy: strategy as Strategy,
    externalContent: options.externalContent,
    externalProviderLabel: options.externalProviderLabel,
  });
  const artifact = buildSiteArtifact(business, revisionId, composition);
  const artifactKey = `sites/${workspace.id}/${businessId}/${revisionId}`;
  if (!env.BUCKET) throw new Error("Site artifact storage is unavailable.");
  await Promise.all([
    ...Object.entries(artifact.files).map(([path, body]) =>
      env.BUCKET.put(`${artifactKey}/${path}`, body, {
        httpMetadata: {
          contentType: path.endsWith(".html")
            ? "text/html; charset=utf-8"
            : path.endsWith(".xml")
              ? "application/xml; charset=utf-8"
              : "text/plain; charset=utf-8",
        },
      }),
    ),
    ...composition.assets.map(async (asset) => {
      const source = await env.BUCKET.get(asset.artifactKey);
      if (!source) {
        throw new Error(`Uploaded website asset is unavailable: ${asset.fileName}.`);
      }
      await env.BUCKET.put(
        `${artifactKey}/${asset.publishPath}`,
        source.body,
        {
          httpMetadata: {
            contentType: asset.contentType,
            cacheControl: "public, max-age=31536000, immutable",
          },
        },
      );
    }),
  ]);
  await db.insert(websiteRevisions).values({
    id: revisionId,
    businessId,
    strategyId: strategy.id,
    revision,
    status: "draft",
    artifactKey,
    pageCount: artifact.pageCount,
    checksJson: JSON.stringify(artifact.checks),
    templateId: composition.template.id,
    generator: composition.generator,
    model: composition.model,
    briefJson: JSON.stringify(composition.brief),
    contentJson: JSON.stringify(composition.content),
    assetManifestJson: JSON.stringify(
      composition.assets.map((asset) => ({
        id: asset.id,
        kind: asset.kind,
        slot: asset.slot,
        path: asset.publishPath,
        contentType: asset.contentType,
        altText: asset.altText,
        rightsConfirmedBy: asset.rightsConfirmedBy,
        rightsConfirmedAt: asset.rightsConfirmedAt,
      })),
    ),
    designTokensJson: JSON.stringify(composition.designTokens),
  });
  await log(
    workspace.id,
    businessId,
    actor,
    "site-generated",
    `Generated ${composition.template.name} website revision ${revision} with ${artifact.pageCount} pages using ${composition.generator}; no public route changed.`,
  );
}

async function approveDeploy(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const revision = await getDb().query.websiteRevisions.findFirst({
    where: eq(websiteRevisions.businessId, businessId),
    orderBy: [desc(websiteRevisions.createdAt)],
  });
  if (!revision) throw new Error("Generate a site before deployment approval.");
  const release = await prepareManagedSiteRelease(ownerEmail, actor, {
    businessId,
    websiteRevisionId: revision.id,
  });
  await reviewManagedSiteRelease(
    ownerEmail,
    actor,
    businessId,
    release.id,
    "approve",
    "Owner used the compatible approval action and approved this exact revision.",
  );
  await activateManagedSiteRelease(
    ownerEmail,
    actor,
    businessId,
    release.id,
  );
}

const managedSiteFiles = [
  "index.html",
  "services.html",
  "about.html",
  "contact.html",
  "robots.txt",
  "sitemap.xml",
  "llms.txt",
] as const;

function siteSlug(name: string, businessId: string) {
  const base = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42) || "local-business";
  const suffix = businessId.replace(/[^a-z0-9]/gi, "").slice(-8).toLowerCase();
  return `${base}-${suffix || crypto.randomUUID().slice(0, 8)}`;
}

function releaseChecks(value: string): ManagedReleaseCheck[] {
  try {
    const parsed = JSON.parse(value) as ManagedReleaseCheck[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function ensureManagedSite(
  workspace: typeof workspaces.$inferSelect,
  business: Business,
) {
  const db = getDb();
  let site = await db.query.managedSites.findFirst({
    where: eq(managedSites.businessId, business.id),
  });
  if (!site) {
    const timestamp = now();
    const siteId = id("managed_site");
    await db.insert(managedSites).values({
      id: siteId,
      workspaceId: workspace.id,
      businessId: business.id,
      publicSlug: siteSlug(business.name, business.id),
      status: "draft",
      activeReleaseId: null,
      customDomain: "",
      customDomainStatus: "not_connected",
      updatedAt: timestamp,
    });
    site = await db.query.managedSites.findFirst({
      where: eq(managedSites.id, siteId),
    });
  }
  if (!site) throw new Error("Managed site could not be initialized.");
  return site;
}

async function persistManagedSiteReleaseState(input: {
  workspace: typeof workspaces.$inferSelect;
  business: Business;
  site: typeof managedSites.$inferSelect;
  release: typeof managedSiteReleases.$inferSelect;
  status: "prepared" | "approved" | "failed" | "active" | "superseded" | "rolled_back";
  observedAt: string;
  previousActiveReleaseId?: string | null;
  approvedBy?: string;
  approvedAt?: string | null;
  activatedAt?: string | null;
}) {
  const claims = await persistEvidenceClaims({
    workspaceId: input.workspace.id,
    businessId: input.business.id,
    scanId: `managed-site-release-state:${input.release.id}:${input.status}:${input.observedAt}`,
    claims: [
      managedSiteReleaseStateClaim(
        {
          releaseId: input.release.id,
          managedSiteId: input.site.id,
          websiteRevisionId: input.release.websiteRevisionId,
          releaseNumber: input.release.releaseNumber,
          status: input.status,
          publicPath: `/managed/${encodeURIComponent(input.site.publicSlug)}/`,
          previousActiveReleaseId: String(input.previousActiveReleaseId || ""),
          approvedBy: input.approvedBy ?? input.release.approvedBy,
          approvedAt: input.approvedAt ?? input.release.approvedAt,
          activatedAt: input.activatedAt ?? input.release.activatedAt,
          rollbackOfReleaseId: input.release.rollbackOfReleaseId || "",
        },
        input.observedAt,
      ),
    ],
  });
  await rebuildBusinessDigitalTwin({
    workspaceId: input.workspace.id,
    businessId: input.business.id,
    business: {
      name: input.business.name,
      website: input.business.website,
      phone: input.business.phone,
      address: input.business.address,
      category: input.business.category,
    },
  });
  return claims;
}

async function managedReleaseChecks(
  business: Business,
  revision: typeof websiteRevisions.$inferSelect,
) {
  const strategy = await getDb().query.strategies.findFirst({
    where: eq(strategies.id, revision.strategyId),
  });
  const objects = env.BUCKET
    ? await Promise.all(
        managedSiteFiles.map((path) =>
          env.BUCKET.get(`${revision.artifactKey}/${path}`),
        ),
      )
    : managedSiteFiles.map(() => null);
  const missing = managedSiteFiles.filter((_, index) => !objects[index]);
  const home = objects[0] ? await objects[0].text() : "";
  let sourceChecksPass = false;
  try {
    const sourceChecks = JSON.parse(revision.checksJson) as Array<{
      status?: string;
    }>;
    sourceChecksPass =
      Array.isArray(sourceChecks) &&
      sourceChecks.length > 0 &&
      sourceChecks.every((check) => check.status === "pass");
  } catch {
    sourceChecksPass = false;
  }
  const identityReady = Boolean(
    business.name.trim() &&
      business.category.trim() &&
      business.city.trim() &&
      business.country.trim(),
  );
  let assetManifest: Array<{
    contentType?: string;
    altText?: string;
    rightsConfirmedBy?: string;
    rightsConfirmedAt?: string;
  }> = [];
  try {
    const parsed = JSON.parse(revision.assetManifestJson || "[]") as unknown;
    assetManifest = Array.isArray(parsed) ? parsed : [];
  } catch {
    assetManifest = [];
  }
  const mediaReady = assetManifest.every(
    (asset) =>
      Boolean(asset.rightsConfirmedBy && asset.rightsConfirmedAt) &&
      (!String(asset.contentType || "").startsWith("image/") ||
        Boolean(String(asset.altText || "").trim())),
  );
  const templateContractReady = Boolean(
    revision.templateId &&
      revision.generator &&
      revision.briefJson &&
      revision.contentJson &&
      revision.designTokensJson,
  );
  return [
    {
      id: "approved-strategy",
      label: "Approved strategy",
      state: strategy?.status === "approved" ? "pass" : "blocked",
      detail:
        strategy?.status === "approved"
          ? "This immutable revision was generated from an approved strategy."
          : "Approve the exact strategy used by this revision before release.",
    },
    {
      id: "artifact-completeness",
      label: "Artifact completeness",
      state: missing.length === 0 ? "pass" : "blocked",
      detail:
        missing.length === 0
          ? `All ${managedSiteFiles.length} required pages and crawl assets exist in durable storage.`
          : `Missing release files: ${missing.join(", ")}.`,
    },
    {
      id: "source-validation",
      label: "Generator validation",
      state: sourceChecksPass ? "pass" : "blocked",
      detail: sourceChecksPass
        ? "The stored generator checks all passed for this exact artifact."
        : "One or more generator checks are missing or blocked.",
    },
    {
      id: "template-contract",
      label: "Structured template contract",
      state: templateContractReady ? "pass" : "blocked",
      detail: templateContractReady
        ? `${revision.templateId} stores its approved brief, structured content, constrained design tokens and generator provenance.`
        : "The exact template, structured brief, generated content and design-token provenance must be stored with this revision.",
    },
    {
      id: "media-rights-accessibility",
      label: "Media rights and accessibility",
      state: mediaReady ? "pass" : "blocked",
      detail: mediaReady
        ? `${assetManifest.length} copied media asset${assetManifest.length === 1 ? "" : "s"} have recorded usage permission and every image has alternative text.`
        : "Every copied asset needs recorded usage permission and every image needs useful alternative text.",
    },
    {
      id: "metadata-schema",
      label: "Metadata and entity schema",
      state:
        home.includes("application/ld+json") &&
        home.includes('name="description"')
          ? "pass"
          : "blocked",
      detail:
        "The release requires a meta description and supplied-fact LocalBusiness JSON-LD.",
    },
    {
      id: "preview-isolation",
      label: "Preview remains private to search",
      state: home.includes("noindex,nofollow") ? "pass" : "blocked",
      detail:
        "The revision preview stays noindex. Only the active stable route is transformed for indexing.",
    },
    {
      id: "business-identity",
      label: "Supplied business identity",
      state: identityReady ? "pass" : "blocked",
      detail: identityReady
        ? "Name, category and target market come from the business dossier."
        : "Business name, category, city and country are required.",
    },
    {
      id: "hosting-visibility",
      label: "Hosting visibility boundary",
      state: "manual",
      detail:
        "The managed route is ready, but a private workspace policy or unconnected domain can still prevent public visitors and indexing.",
    },
    {
      id: "human-approval",
      label: "Exact human release approval",
      state: "manual",
      detail:
        "Review the preview and supplied facts, then approve this exact immutable release before activation.",
    },
  ] satisfies ManagedReleaseCheck[];
}

export async function prepareManagedSiteRelease(
  ownerEmail: string,
  actor: string,
  input: { businessId: string; websiteRevisionId?: string },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const db = getDb();
  const revision = input.websiteRevisionId
    ? await db.query.websiteRevisions.findFirst({
        where: eq(websiteRevisions.id, input.websiteRevisionId),
      })
    : await db.query.websiteRevisions.findFirst({
        where: eq(websiteRevisions.businessId, business.id),
        orderBy: [desc(websiteRevisions.createdAt)],
      });
  if (!revision || revision.businessId !== business.id) {
    throw new Error("Choose a website revision from this business dossier.");
  }
  const site = await ensureManagedSite(workspace, business);
  const history = await db
    .select()
    .from(managedSiteReleases)
    .where(eq(managedSiteReleases.managedSiteId, site.id));
  const pending = history.find(
    (item) => item.status === "prepared" || item.status === "approved",
  );
  if (pending?.websiteRevisionId === revision.id) return pending;
  if (pending) {
    throw new Error(
      `Release ${pending.releaseNumber} must be approved, rejected or activated before preparing another.`,
    );
  }
  const active = history.find((item) => item.id === site.activeReleaseId);
  if (active?.websiteRevisionId === revision.id) {
    throw new Error(
      "This revision is already active. Generate a new immutable website revision first.",
    );
  }
  const releaseNumber =
    history.reduce((highest, item) => Math.max(highest, item.releaseNumber), 0) +
    1;
  const checks = await managedReleaseChecks(business, revision);
  const releaseId = id("site_release");
  const timestamp = now();
  await db.insert(managedSiteReleases).values({
    id: releaseId,
    managedSiteId: site.id,
    workspaceId: workspace.id,
    businessId: business.id,
    websiteRevisionId: revision.id,
    releaseNumber,
    status: "prepared",
    checksJson: JSON.stringify(checks),
    approvalNote: "",
    approvedBy: "",
    updatedAt: timestamp,
  });
  await log(
    workspace.id,
    business.id,
    actor,
    "managed-site-release-prepared",
    `Prepared immutable release ${releaseNumber} from website revision ${revision.revision}; no public route was changed.`,
  );
  const release = await db.query.managedSiteReleases.findFirst({
    where: eq(managedSiteReleases.id, releaseId),
  });
  if (!release) throw new Error("Managed release could not be prepared.");
  await persistManagedSiteReleaseState({
    workspace,
    business: business as Business,
    site,
    release,
    status: "prepared",
    observedAt: timestamp,
    previousActiveReleaseId: site.activeReleaseId,
  });
  return release;
}

export async function reviewManagedSiteRelease(
  ownerEmail: string,
  actor: string,
  businessId: string,
  releaseId: string,
  action: "approve" | "reject",
  note: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const db = getDb();
  const release = await db.query.managedSiteReleases.findFirst({
    where: eq(managedSiteReleases.id, releaseId),
  });
  if (!release || release.businessId !== business.id) {
    throw new Error("Managed release not found in this dossier.");
  }
  if (release.status === (action === "approve" ? "approved" : "failed") && release.approvedBy === actor && release.approvalNote === textValue(note, 1_000)) return;
  if (release.status !== "prepared") {
    throw new Error("Only a prepared release can be reviewed.");
  }
  const approvalNote = textValue(note, 1_000);
  if (!approvalNote) throw new Error("Add a short release review note.");
  const checks = releaseChecks(release.checksJson);
  const blocked = checks.filter((check) => check.state === "blocked");
  if (action === "approve" && blocked.length) {
    throw new Error(
      `Release approval is blocked: ${blocked.map((check) => check.label).join(", ")}.`,
    );
  }
  const timestamp = now();
  const site = await db.query.managedSites.findFirst({
    where: eq(managedSites.id, release.managedSiteId),
  });
  if (!site || site.workspaceId !== workspace.id) {
    throw new Error("Managed site not found in this workspace.");
  }
  const reviewed = await db
    .update(managedSiteReleases)
    .set({
      status: action === "approve" ? "approved" : "failed",
      approvalNote,
      approvedBy: actor,
      approvedAt: timestamp,
      updatedAt: timestamp,
    })
    .where(and(eq(managedSiteReleases.id, release.id), eq(managedSiteReleases.status, "prepared")))
    .returning({id:managedSiteReleases.id});
  if (!reviewed.length) throw new Error("Release changed during review. Refresh before retrying.");
  await log(
    workspace.id,
    business.id,
    actor,
    `managed-site-release-${action === "approve" ? "approved" : "rejected"}`,
    `${action === "approve" ? "Approved" : "Rejected"} immutable release ${release.releaseNumber}; the active public route was not changed.`,
  );
  const refreshed = await db.query.managedSiteReleases.findFirst({
    where: eq(managedSiteReleases.id, release.id),
  });
  if (refreshed) {
    await persistManagedSiteReleaseState({
      workspace,
      business: business as Business,
      site,
      release: refreshed,
      status: action === "approve" ? "approved" : "failed",
      observedAt: timestamp,
      previousActiveReleaseId: site.activeReleaseId,
      approvedBy: actor,
      approvedAt: timestamp,
    });
  }
}

export async function activateManagedSiteRelease(
  ownerEmail: string,
  actor: string,
  businessId: string,
  releaseId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const db = getDb();
  const release = await db.query.managedSiteReleases.findFirst({
    where: eq(managedSiteReleases.id, releaseId),
  });
  if (!release || release.businessId !== business.id) {
    throw new Error("Managed release not found in this dossier.");
  }
  const site = await db.query.managedSites.findFirst({
    where: eq(managedSites.id, release.managedSiteId),
  });
  if (!site || site.workspaceId !== workspace.id) {
    throw new Error("Managed site not found in this workspace.");
  }
  if (release.status === "active" && site.activeReleaseId === release.id) {
    await log(
      workspace.id,
      business.id,
      actor,
      "managed-site-release-activation-idempotent-replay",
      `Release ${release.releaseNumber} was already the active exact release; the retry returned the prior successful state without another route change.`,
    );
    return;
  }
  if (release.status !== "approved") {
    throw new Error("Approve this exact release before activation.");
  }
  const revision = await db.query.websiteRevisions.findFirst({
    where: eq(websiteRevisions.id, release.websiteRevisionId),
  });
  if (!revision) throw new Error("Release artifact no longer exists.");
  const currentChecks = await managedReleaseChecks(business, revision);
  const blocked = currentChecks.filter((check) => check.state === "blocked");
  if (blocked.length) {
    throw new Error(
      `Activation stopped by release checks: ${blocked.map((check) => check.label).join(", ")}.`,
    );
  }
  const timestamp = now();
  const previousActiveReleaseId = site.activeReleaseId;
  const activationStatements = [env.DB.prepare(`INSERT INTO research_commit_checks(id,allowed)
    VALUES(?,CASE WHEN EXISTS(SELECT 1 FROM managed_site_releases r JOIN managed_sites s ON s.id=r.managed_site_id WHERE r.id=? AND r.status='approved' AND s.id=? AND s.active_release_id=? AND s.workspace_id=?) THEN 1 ELSE NULL END)
    ON CONFLICT(id) DO UPDATE SET allowed=excluded.allowed`).bind('release:'+release.id,release.id,site.id,site.activeReleaseId,workspace.id)];
  if (site.activeReleaseId) {
    const active = await db.query.managedSiteReleases.findFirst({
      where: eq(managedSiteReleases.id, site.activeReleaseId),
    });
    if (active?.status === "active") {
      activationStatements.push(
        env.DB.prepare(
          "UPDATE managed_site_releases SET status = ?, updated_at = ? WHERE id = ?",
        ).bind("superseded", timestamp, active.id),
        env.DB.prepare(
          "UPDATE website_revisions SET status = ? WHERE id = ?",
        ).bind("superseded", active.websiteRevisionId),
      );
    }
  }
  activationStatements.push(
    env.DB.prepare(
      "UPDATE managed_site_releases SET status = ?, checks_json = ?, activated_at = ?, updated_at = ? WHERE id = ?",
    ).bind(
      "active",
      JSON.stringify(currentChecks),
      timestamp,
      timestamp,
      release.id,
    ),
    env.DB.prepare(
      "UPDATE managed_sites SET status = ?, active_release_id = ?, updated_at = ? WHERE id = ?",
    ).bind("live", release.id, timestamp, site.id),
    env.DB.prepare(
      "UPDATE website_revisions SET status = ?, deployed_at = ? WHERE id = ?",
    ).bind("deployed", timestamp, revision.id),
  );
  await env.DB.batch(activationStatements);
  await log(
    workspace.id,
    business.id,
    actor,
    "managed-site-release-activated",
    `Activated release ${release.releaseNumber} at the stable public route.`,
  );
  await persistManagedSiteReleaseState({
    workspace,
    business: business as Business,
    site: { ...site, activeReleaseId: release.id, status: "live", updatedAt: timestamp },
    release,
    status: "active",
    observedAt: timestamp,
    previousActiveReleaseId,
    activatedAt: timestamp,
  });
  if (previousActiveReleaseId) {
    const supersededRelease = await db.query.managedSiteReleases.findFirst({
      where: eq(managedSiteReleases.id, previousActiveReleaseId),
    });
    if (supersededRelease) {
      await persistManagedSiteReleaseState({
        workspace,
        business: business as Business,
        site: { ...site, activeReleaseId: release.id, status: "live", updatedAt: timestamp },
        release: supersededRelease,
        status: "superseded",
        observedAt: timestamp,
        previousActiveReleaseId,
      });
    }
  }
}

export async function rollbackManagedSiteRelease(
  ownerEmail: string,
  actor: string,
  businessId: string,
  targetReleaseId: string,
  expectedActiveReleaseId = "",
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const db = getDb();
  const target = await db.query.managedSiteReleases.findFirst({
    where: eq(managedSiteReleases.id, targetReleaseId),
  });
  if (!target || target.businessId !== business.id) {
    throw new Error("Rollback target not found in this dossier.");
  }
  const site = await db.query.managedSites.findFirst({
    where: eq(managedSites.id, target.managedSiteId),
  });
  if (!site || !site.activeReleaseId) {
    throw new Error("There is no active managed release to roll back.");
  }
  const history = await db
    .select()
    .from(managedSiteReleases)
    .where(eq(managedSiteReleases.managedSiteId, site.id));
  const activeRelease = history.find((item) => item.id === site.activeReleaseId) || null;
  if (expectedActiveReleaseId) {
    const readiness = evaluateManagedRollbackReadiness({
      implementation: {
        schemaVersion: 1,
        kind: "managed-site-release-rollback",
        sourceReleaseId: expectedActiveReleaseId,
        targetReleaseId: target.id,
      },
      activeReleaseId: site.activeReleaseId,
      releases: history.map((item) => ({
        id: item.id,
        websiteRevisionId: item.websiteRevisionId,
        rollbackOfReleaseId: item.rollbackOfReleaseId,
      })),
    });
    if (readiness.idempotentReplay && activeRelease) {
      await log(
        workspace.id,
        business.id,
        actor,
        "managed-site-release-rollback-idempotent-replay",
        `The exact rollback from release ${expectedActiveReleaseId} to target ${target.id} was already active as release ${activeRelease.releaseNumber}; no second release or route change was created.`,
      );
      return activeRelease;
    }
    if (!readiness.ready) {
      throw new Error(`Rollback precondition changed: ${readiness.blocker}`);
    }
  } else if (site.activeReleaseId === target.id) {
    throw new Error("That release is already active.");
  }
  const revision = await db.query.websiteRevisions.findFirst({
    where: eq(websiteRevisions.id, target.websiteRevisionId),
  });
  if (!revision) throw new Error("Rollback artifact no longer exists.");
  const checks = await managedReleaseChecks(business, revision);
  const blocked = checks.filter((check) => check.state === "blocked");
  if (blocked.length) {
    throw new Error(
      `Rollback stopped by release checks: ${blocked.map((check) => check.label).join(", ")}.`,
    );
  }
  const releaseNumber =
    history.reduce((highest, item) => Math.max(highest, item.releaseNumber), 0) +
    1;
  const timestamp = now();
  const rollbackId = id("site_release");
  const approvalNote = `Owner explicitly restored previously approved release ${target.releaseNumber}.`;
  await env.DB.batch([
    env.DB.prepare(
      "UPDATE managed_site_releases SET status = ?, updated_at = ? WHERE id = ?",
    ).bind("rolled_back", timestamp, site.activeReleaseId),
    env.DB.prepare(
      `INSERT INTO managed_site_releases (
        id, managed_site_id, workspace_id, business_id, website_revision_id,
        release_number, status, checks_json, approval_note, approved_by,
        approved_at, activated_at, rollback_of_release_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      rollbackId,
      site.id,
      workspace.id,
      business.id,
      revision.id,
      releaseNumber,
      "active",
      JSON.stringify(checks),
      approvalNote,
      actor,
      timestamp,
      timestamp,
      site.activeReleaseId,
      timestamp,
      timestamp,
    ),
    env.DB.prepare(
      "UPDATE managed_sites SET status = ?, active_release_id = ?, updated_at = ? WHERE id = ?",
    ).bind("live", rollbackId, timestamp, site.id),
    env.DB.prepare(
      "UPDATE website_revisions SET status = ? WHERE business_id = ?",
    ).bind("superseded", business.id),
    env.DB.prepare(
      "UPDATE website_revisions SET status = ?, deployed_at = ? WHERE id = ?",
    ).bind("deployed", timestamp, revision.id),
  ]);
  await log(
    workspace.id,
    business.id,
    actor,
    "managed-site-release-rolled-back",
    `Created release ${releaseNumber} by restoring the exact artifact from release ${target.releaseNumber}.`,
  );
  const [rolledBack, rollbackRelease] = await Promise.all([
    getDb().query.managedSiteReleases.findFirst({
      where: eq(managedSiteReleases.id, site.activeReleaseId),
    }),
    getDb().query.managedSiteReleases.findFirst({
      where: eq(managedSiteReleases.id, rollbackId),
    }),
  ]);
  if (rolledBack) {
    await persistManagedSiteReleaseState({
      workspace,
      business: business as Business,
      site,
      release: rolledBack,
      status: "rolled_back",
      observedAt: timestamp,
      previousActiveReleaseId: site.activeReleaseId,
    });
  }
  if (rollbackRelease) {
    await persistManagedSiteReleaseState({
      workspace,
      business: business as Business,
      site: { ...site, activeReleaseId: rollbackId, status: "live", updatedAt: timestamp },
      release: rollbackRelease,
      status: "active",
      observedAt: timestamp,
      previousActiveReleaseId: site.activeReleaseId,
      approvedBy: actor,
      approvedAt: timestamp,
      activatedAt: timestamp,
    });
  }
  if (!rollbackRelease) {
    throw new Error("Rollback release could not be reloaded after the route change.");
  }
  return rollbackRelease;
}

async function generateContent(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const truthBoundary =
    "Draft only. Verify every business claim, source any external fact and approve the final page before publishing.";
  await getDb().insert(contentItems).values([
    {
      id: id("content"),
      businessId,
      title: `How to choose a ${business.category.toLowerCase()} in ${business.city}`,
      contentType: "Decision guide",
      targetQuery: `${business.category} ${business.city}`,
      intent: "Commercial investigation",
      brief: JSON.stringify({
        pageRole: "Decision guide supporting the primary service page",
        answerSummary:
          "Open with an objective selection framework, then connect each criterion to verified local proof.",
        outline: [
          "Direct answer: five selection criteria",
          "Credentials, process and proof to verify",
          `Local fit and service-area questions for ${business.city}`,
          "Warning signs and limitations",
          "Decision checklist and next step",
        ],
        internalLinks: [
          "Primary service page",
          "Location and proof page",
          "Contact or booking page",
        ],
        faqQuestions: [
          `What should I ask a ${business.category.toLowerCase()}?`,
          "Which claims should I verify before booking?",
          "What affects price, timing and availability?",
        ],
        schemaRecommendation: ["Article", "WebPage", "BreadcrumbList"],
        proofSlots: [
          "Approved service process",
          "Verified credentials or policies",
          "Current local service-area fact",
        ],
        metaTitle: `How to choose a ${business.category.toLowerCase()} in ${business.city}`,
        metaDescription:
          "A practical, evidence-led selection guide with questions, proof checks and next steps.",
        callToAction: "Compare the checklist with the approved service offer.",
        publicationChecklist: [
          "Answer intent in the opening paragraph",
          "Link every external factual claim",
          "Add an accountable reviewer",
          "Confirm canonical, indexability and internal links",
        ],
        truthBoundary,
      }),
    },
    {
      id: id("content"),
      businessId,
      title: `${business.city} service-area questions answered`,
      contentType: "FAQ cluster",
      targetQuery: `${business.category} near me`,
      intent: "Local discovery",
      brief: JSON.stringify({
        pageRole: "AI-readable answer hub linked to service and conversion pages",
        answerSummary:
          "Give short standalone answers to real pre-enquiry questions without inventing prices, availability or outcomes.",
        outline: [
          "Service area and availability",
          "How the process works",
          "Pricing factors without modelled numbers",
          "Preparation and aftercare",
          "Contact, booking and response expectations",
        ],
        internalLinks: [
          "Primary service page",
          `${business.city} location and proof page`,
          "Contact or booking page",
        ],
        faqQuestions: [
          `Does the business serve all of ${business.city}?`,
          "What happens after an enquiry?",
          "Which facts or materials should a customer prepare?",
        ],
        schemaRecommendation: ["WebPage", "BreadcrumbList"],
        proofSlots: [
          "Approved service area",
          "Current process",
          "Current contact and availability facts",
        ],
        metaTitle: `${business.category} in ${business.city}: questions answered`,
        metaDescription:
          "Clear answers about service area, process, pricing factors and the next step.",
        callToAction: "Ask the next unanswered question or start an enquiry.",
        publicationChecklist: [
          "Keep every answer visible on the page",
          "Keep question/answer content visible; only add FAQPage markup where the business/page is eligible under current Google documentation",
          "Check phone, location and availability",
          "Verify internal links and consent-safe tracking",
        ],
        truthBoundary,
      }),
    },
  ]);
  await log(
    workspace.id,
    businessId,
    actor,
    "content-planned",
    "Created two answer-led content briefs.",
  );
}

async function generateAuthority(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const opportunities = [
    {
      opportunityType: "Local association",
      searchQuery: `${business.city} business association ${business.category}`,
      targetAsset: "Location and proof page",
      pitchAngle:
        "Apply only where membership is legitimate and the public profile can carry verified entity facts.",
    },
    {
      opportunityType: "Editorial contribution",
      searchQuery: `${business.city} local newspaper submit expert story`,
      targetAsset: "Decision guide",
      pitchAngle:
        "Offer useful local commentary from approved first-party expertise, not a link request.",
    },
    {
      opportunityType: "Professional directory",
      searchQuery: `${business.category} professional directory submit business`,
      targetAsset: "Primary service page",
      pitchAngle:
        "Create a truthful profile only when the directory is actively curated and relevant.",
    },
    {
      opportunityType: "Supplier or partner resource",
      searchQuery: `${business.category} supplier partner resource page`,
      targetAsset: "Useful process or preparation guide",
      pitchAngle:
        "Contribute a genuinely useful customer resource through a real commercial relationship.",
    },
    {
      opportunityType: "Community contribution",
      searchQuery: `${business.city} community sponsorship opportunities`,
      targetAsset: "Location and proof page",
      pitchAngle:
        "Support a relevant real community activity; treat any mention as a consequence, not a purchased link.",
    },
  ];
  await getDb().insert(authorityProspects).values(
    opportunities.map((opportunity) => ({
      id: id("prospect"),
      businessId,
      opportunityType: opportunity.opportunityType,
      name: opportunity.searchQuery,
      rationale: JSON.stringify({
        searchQuery: opportunity.searchQuery,
        searchUrl: `https://www.google.com/search?q=${encodeURIComponent(opportunity.searchQuery)}`,
        targetAsset: opportunity.targetAsset,
        pitchAngle: opportunity.pitchAngle,
        qualificationSteps: [
          "Choose a real site from the live search",
          "Check relevance, recent activity and editorial ownership",
          "Reject paid links, link farms and irrelevant mass directories",
          "Record a real contact and require approval before outreach",
        ],
        truthBoundary:
          "Live discovery path only. Growth OS has not claimed a prospect, contact, backlink or placement.",
      }),
      risk: "low",
    })),
  );
  await log(
    workspace.id,
    businessId,
    actor,
    "authority-planned",
    "Created a brand-safe authority opportunity plan.",
  );
}

async function refreshProgress(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace } = await businessFor(ownerEmail, businessId);
  const latest = await getDb().query.scans.findFirst({
    where: eq(scans.businessId, businessId),
    orderBy: [desc(scans.createdAt)],
  });
  if (!latest) {
    throw new Error("Run a live provider-backed scan before refreshing progress.");
  }
  const latestMetrics = await getDb()
    .select()
    .from(metrics)
    .where(eq(metrics.businessId, businessId))
    .orderBy(desc(metrics.capturedAt));
  for (const [metric, value] of [
    ["visibility", latest.visibilityScore],
    ["website", latest.websiteScore],
    ["local", latest.localScore],
    ["authority", latest.authorityScore],
  ] as const) {
    const evidenceState = latestMetrics.find(
      (item) => item.metric === metric,
    )?.evidenceState;
    if (!evidenceState || evidenceState === "not-measured") continue;
    await getDb().insert(metrics).values({
      id: id("metric"),
      businessId,
      metric,
      value,
      evidenceState,
    });
  }
  await log(
    workspace.id,
    businessId,
    actor,
    "progress-refreshed",
    "Captured a new evidence-labelled progress point.",
  );
}

async function completeTask(
  ownerEmail: string,
  actor: string,
  businessId: string,
  taskId?: string,
) {
  const { workspace } = await businessFor(ownerEmail, businessId);
  if (!taskId) throw new Error("Task id is required.");
  const task = await getDb().query.tasks.findFirst({
    where: eq(tasks.id, taskId),
  });
  if (!task || task.businessId !== businessId) throw new Error("Task not found.");
  await getDb()
    .update(tasks)
    .set({ status: task.status === "done" ? "open" : "done" })
    .where(eq(tasks.id, taskId));
  await log(
    workspace.id,
    businessId,
    actor,
    "task-updated",
    `${task.title} marked ${task.status === "done" ? "open" : "done"}.`,
  );
}

export async function saveCampaignPlan(
  ownerEmail: string,
  actor: string,
  businessId: string,
  model: string,
  plan: NinetyDayCampaign,
  evidence: Record<string, unknown>,
) {
  const { workspace } = await businessFor(ownerEmail, businessId);
  await assertWorkspaceEntitlement(ownerEmail, "campaign");
  const latestScan = await getDb().query.scans.findFirst({
    where: eq(scans.businessId, businessId),
    orderBy: [desc(scans.createdAt)],
  });
  if (!latestScan) {
    throw new Error("Run or import a real scan before compiling a campaign.");
  }
  const scanFindings = await getDb()
    .select()
    .from(findings)
    .where(eq(findings.businessId, businessId))
    .orderBy(desc(findings.createdAt));
  const campaignId = id("campaign");
  const timestamp = now();
  await getDb().insert(campaignPlans).values({
    id: campaignId,
    businessId,
    status: "draft",
    model: model.slice(0, 120),
    planJson: JSON.stringify(plan),
    evidenceJson: JSON.stringify(evidence),
    updatedAt: timestamp,
  });
  const compiledTasks = compileCampaignTasks({
    plan,
    scan: latestScan as WorkspaceSnapshot["scans"][number],
    findings: scanFindings as WorkspaceSnapshot["findings"],
    createId: () => id("campaign_task"),
  });
  const taskRows = compiledTasks.map((task) => ({
    ...task,
    campaignId,
    businessId,
    updatedAt: timestamp,
  }));
  // D1/SQLite limits bound variables per statement. Four 23-column rows stay
  // below the portable ceiling while preserving one compiled campaign.
  for (let index = 0; index < taskRows.length; index += 4) {
    await getDb()
      .insert(campaignTasks)
      .values(taskRows.slice(index, index + 4));
  }
  await log(
    workspace.id,
    businessId,
    actor,
    "90-day-campaign-generated",
    `Compiled a 90-day campaign with ${model} into ${compiledTasks.length} evidence-linked commands.`,
  );
  await recordUsage({
    workspaceId: workspace.id,
    businessId,
    meter: "campaign",
    referenceId: campaignId,
    source: model,
    metadata: { commandCount: compiledTasks.length },
  });
  return campaignId;
}

const jsonRecord = (value: unknown) => {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value !== "string") return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
};

const jsonIds = (value: string) => {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
};

async function refreshCampaignDependencies(campaignId: string) {
  const rows = await getDb()
    .select()
    .from(campaignTasks)
    .where(eq(campaignTasks.campaignId, campaignId));
  const completed = new Set(
    rows
      .filter((task) => task.state === "completed")
      .map((task) => task.id),
  );
  const timestamp = now();
  await Promise.all(
    rows
      .filter(
        (task) =>
          task.state === "blocked" &&
          task.approvalStatus !== "rejected" &&
          jsonIds(task.dependencyIdsJson).every((dependency) =>
            completed.has(dependency),
          ),
      )
      .map((task) =>
        getDb()
          .update(campaignTasks)
          .set({
            state:
              task.executionMode === "approval"
                ? "awaiting_approval"
                : "ready",
            approvalStatus:
              task.executionMode === "approval" ? "pending" : "not-required",
            blockingReason: "",
            updatedAt: timestamp,
          })
          .where(eq(campaignTasks.id, task.id)),
      ),
  );
  const refreshed = await getDb()
    .select()
    .from(campaignTasks)
    .where(eq(campaignTasks.campaignId, campaignId));
  const complete =
    refreshed.length > 0 &&
    refreshed.every((task) =>
      ["completed", "not_measured"].includes(task.state),
    );
  await getDb()
    .update(campaignPlans)
    .set({
      status: complete ? "completed" : "active",
      updatedAt: timestamp,
    })
    .where(eq(campaignPlans.id, campaignId));
}

async function executeLocalCampaignTask(
  business: Business,
  task: typeof campaignTasks.$inferSelect,
) {
  const action = jsonRecord(task.actionJson);
  const kind = textValue(action.kind, 80);
  if (kind === "page-brief") {
    const page = recordValue(action.page);
    const contentId = id("content");
    await getDb().insert(contentItems).values({
      id: contentId,
      businessId: business.id,
      title: textValue(page.title, 240) || task.title,
      contentType: `${textValue(page.pageType, 100) || "Page"} blueprint`,
      targetQuery: textValue(page.targetQuery, 240) || business.category,
      intent: textValue(page.searchIntent, 120) || "Search intent",
      status: "draft",
      brief: JSON.stringify({
        pageKey: textValue(page.key, 120),
        pageRole: textValue(page.jobToBeDone, 1_200),
        answerSummary:
          "Build the page around the target decision, give the useful answer before promotional detail and make every proof point traceable.",
        proofSlots: textList(page.proofNeeded, 16),
        schemaRecommendation: textList(page.schemaTypes, 12),
        internalLinks: textList(page.internalLinks, 16),
        callToAction: textValue(page.conversionAction, 500),
        publicationChecklist: [
          "Verify every business-specific claim",
          "Confirm the page satisfies its stated intent",
          "Use schema only for visible page content",
          "Resolve every internal link and canonical URL",
          "Test the conversion action and consent-safe analytics",
        ],
        truthBoundary:
          "Page blueprint only. It does not claim ranking potential, search volume or performance without provider evidence.",
      }),
    });
    return {
      artifactType: "page-blueprint",
      artifactId: contentId,
      message: "Created an evidence-gated page blueprint for human review.",
    };
  }
  if (kind === "content-brief") {
    const article = recordValue(action.article);
    const contentId = id("content");
    await getDb().insert(contentItems).values({
      id: contentId,
      businessId: business.id,
      title: textValue(article.title, 240) || task.title,
      contentType: textValue(article.articleType, 120) || "Article",
      targetQuery:
        textValue(article.targetQuery, 240) || business.category,
      intent: textValue(article.intent, 120) || "Informational",
      status: "draft",
      brief: JSON.stringify({
        pageRole:
          "Supporting answer page that strengthens the mapped service, proof and conversion journey.",
        answerSummary:
          "Answer the query directly, add verified experience or evidence, then guide the reader to the most relevant next step.",
        outline: textList(article.outline, 12),
        internalLinks: textList(article.internalLinks, 12),
        externalEvidenceNeeded: textList(
          article.externalEvidenceNeeded,
          12,
        ),
        imagePrompt: textValue(article.imagePrompt, 1_000),
        backlinkAngle: textValue(article.backlinkAngle, 1_000),
        faqQuestions: [
          `What should someone know before choosing ${business.category.toLowerCase()}?`,
          `Which facts matter most in ${business.city}?`,
          "What is the safest next step?",
        ],
        schemaRecommendation: ["Article", "BreadcrumbList"],
        proofSlots: [
          "Approved business experience",
          "Current source for time-sensitive facts",
          "Original image or demonstrable example",
        ],
        metaTitle: textValue(article.title, 60),
        metaDescription: `A useful, evidence-led answer about ${textValue(article.targetQuery, 120) || business.category}.`,
        callToAction: "Continue to the most relevant service or contact page.",
        publicationChecklist: [
          "Answer intent in the opening paragraph",
          "Verify claims and source external facts",
          "Add a responsible reviewer",
          "Check canonical, indexability, internal links and CTA tracking",
        ],
        truthBoundary:
          "Draft only. Verify every business claim and approve before publishing.",
      }),
    });
    return {
      artifactType: "content-draft",
      artifactId: contentId,
      message: "Created a structured article brief for human review.",
    };
  }
  if (kind === "local-post") {
    const post = recordValue(action.post);
    const contentId = id("content");
    await getDb().insert(contentItems).values({
      id: contentId,
      businessId: business.id,
      title: textValue(post.topic, 240) || task.title,
      contentType: "Google Business Profile post",
      targetQuery: `${business.category} ${business.city}`,
      intent: "Local engagement",
      status: "draft",
      brief: JSON.stringify({
        callToAction: textValue(post.callToAction, 500),
        evidenceNeeded: textValue(post.evidenceNeeded, 1_000),
        truthBoundary:
          "Draft only. Growth OS does not publish to Google without owner approval and a connected GBP account.",
      }),
    });
    return {
      artifactType: "local-post-draft",
      artifactId: contentId,
      message: "Created a local profile post draft for human review.",
    };
  }
  if (kind === "authority-brief") {
    const opportunity = recordValue(action.opportunity);
    const searchQuery =
      textValue(opportunity.searchQuery, 500) ||
      `${business.city} ${business.category} ${textValue(opportunity.opportunityType, 160) || "editorial opportunity"}`;
    const encodedSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`;
    const prospectId = id("prospect");
    await getDb().insert(authorityProspects).values({
      id: prospectId,
      businessId: business.id,
      opportunityType:
        textValue(opportunity.opportunityType, 180) ||
        "Authority opportunity",
      name:
        searchQuery || "Manual qualification required",
      rationale: JSON.stringify({
        searchQuery,
        searchUrl: encodedSearchUrl,
        qualificationSteps:
          textList(opportunity.qualificationChecklist, 12).length > 0
            ? textList(opportunity.qualificationChecklist, 12)
            : textList(opportunity.qualificationSteps, 12),
        pitchAngle: textValue(opportunity.pitchAngle, 1_000),
        targetAsset: textValue(opportunity.targetAsset, 500),
        truthBoundary:
          "Live discovery path only. No prospect, contact, backlink or placement was invented and no outreach was sent.",
      }),
      status: "research",
      risk: textValue(opportunity.risk, 40) || "review",
    });
    return {
      artifactType: "authority-research-brief",
      artifactId: prospectId,
      message:
        "Created prospect qualification criteria; no prospect or backlink was fabricated.",
    };
  }
  throw new Error(
    "This command needs a connected provider or guided browser action; Growth OS did not simulate it.",
  );
}

export async function runCampaignTaskAction(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    taskId: string;
    action: CampaignTaskAction;
    note?: string;
  },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const task = await getDb().query.campaignTasks.findFirst({
    where: eq(campaignTasks.id, input.taskId),
  });
  if (!task || task.businessId !== business.id) {
    throw new Error("Campaign command not found in this dossier.");
  }
  const timestamp = now();
  const note = textValue(input.note, 1_500);

  if (input.action === "approve" || input.action === "reject") {
    if (task.state !== "awaiting_approval") {
      throw new Error("This command is not waiting for approval.");
    }
    const approved = input.action === "approve";
    await getDb().insert(campaignApprovals).values({
      id: id("approval"),
      campaignTaskId: task.id,
      businessId: business.id,
      decision: approved ? "approved" : "rejected",
      note,
      actor,
    });
    await getDb()
      .update(campaignTasks)
      .set({
        state: approved ? "completed" : "blocked",
        approvalStatus: approved ? "approved" : "rejected",
        blockingReason: approved
          ? ""
          : note || "Rejected. Revise the draft before running it again.",
        completedAt: approved ? timestamp : null,
        updatedAt: timestamp,
      })
      .where(eq(campaignTasks.id, task.id));
  } else if (input.action === "complete") {
    if (!["ready", "verifying"].includes(task.state)) {
      throw new Error("Only a ready guided command can record completion.");
    }
    if (task.executionMode !== "guided") {
      throw new Error("Run the automatic command before approving its output.");
    }
    await getDb()
      .update(campaignTasks)
      .set({
        state: "completed",
        resultJson: JSON.stringify({
          verification: "operator-confirmed",
          note:
            note ||
            "Marked complete by the workspace operator; provider verification was not attached.",
          actor,
          completedAt: timestamp,
        }),
        completedAt: timestamp,
        updatedAt: timestamp,
      })
      .where(eq(campaignTasks.id, task.id));
  } else if (input.action === "reopen") {
    if (!["completed", "blocked", "failed"].includes(task.state)) {
      throw new Error("This command is already active.");
    }
    const hasOutput =
      Object.keys(jsonRecord(task.resultJson)).length > 0 &&
      task.executionMode === "automatic";
    await getDb()
      .update(campaignTasks)
      .set({
        state: hasOutput ? "awaiting_approval" : "ready",
        approvalStatus: hasOutput ? "pending" : "not-required",
        blockingReason: "",
        completedAt: null,
        updatedAt: timestamp,
      })
      .where(eq(campaignTasks.id, task.id));
  } else if (input.action === "run") {
    if (task.state !== "ready") {
      throw new Error("This command is not ready to run.");
    }
    if (task.executionMode !== "automatic") {
      throw new Error("This command uses a guided or approval workflow.");
    }
    const executionId = id("execution");
    await getDb().insert(campaignExecutions).values({
      id: executionId,
      campaignTaskId: task.id,
      businessId: business.id,
      status: "running",
      connector: task.connector,
      inputJson: task.actionJson,
      outputJson: "{}",
      error: "",
    });
    await getDb()
      .update(campaignTasks)
      .set({ state: "running", updatedAt: timestamp })
      .where(eq(campaignTasks.id, task.id));
    try {
      const output = await executeLocalCampaignTask(business, task);
      const completedAt = now();
      await getDb()
        .update(campaignExecutions)
        .set({
          status: "completed",
          outputJson: JSON.stringify(output),
          completedAt,
        })
        .where(eq(campaignExecutions.id, executionId));
      await getDb()
        .update(campaignTasks)
        .set({
          state: "awaiting_approval",
          approvalStatus: "pending",
          resultJson: JSON.stringify(output),
          updatedAt: completedAt,
        })
        .where(eq(campaignTasks.id, task.id));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Campaign execution failed.";
      const completedAt = now();
      await getDb()
        .update(campaignExecutions)
        .set({ status: "failed", error: message, completedAt })
        .where(eq(campaignExecutions.id, executionId));
      await getDb()
        .update(campaignTasks)
        .set({
          state: "failed",
          blockingReason: message,
          updatedAt: completedAt,
        })
        .where(eq(campaignTasks.id, task.id));
      throw error;
    }
  }

  await refreshCampaignDependencies(task.campaignId);
  await log(
    workspace.id,
    business.id,
    actor,
    `campaign-task-${input.action}`,
    `${task.title} · ${input.action}.`,
  );
}

export async function saveCampaignImage(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    campaignId: string;
    articleKey: string;
    altText: string;
    model: string;
    bytes: Uint8Array;
    contentType: string;
  },
) {
  const { workspace } = await businessFor(ownerEmail, input.businessId);
  const campaign = await getDb().query.campaignPlans.findFirst({
    where: eq(campaignPlans.id, input.campaignId),
  });
  if (!campaign || campaign.businessId !== input.businessId) {
    throw new Error("Campaign not found in this business dossier.");
  }
  if (!env.BUCKET) throw new Error("Generated asset storage is unavailable.");
  const assetId = id("asset");
  const extension = input.contentType === "image/jpeg" ? "jpg" : "png";
  const artifactKey = `campaign-assets/${workspace.id}/${input.businessId}/${assetId}.${extension}`;
  await env.BUCKET.put(artifactKey, input.bytes, {
    httpMetadata: { contentType: input.contentType },
  });
  await getDb().insert(campaignAssets).values({
    id: assetId,
    businessId: input.businessId,
    campaignId: input.campaignId,
    articleKey: textValue(input.articleKey, 160) || "article",
    artifactKey,
    altText: textValue(input.altText, 500),
    model: textValue(input.model, 120),
  });
  await recordUsage({
    workspaceId: workspace.id,
    businessId: input.businessId,
    meter: "image",
    referenceId: assetId,
    source: input.model,
  });
  await log(
    workspace.id,
    input.businessId,
    actor,
    "campaign-image-generated",
    `Generated an approval-gated article image with ${input.model}.`,
  );
  return assetId;
}

export async function getCampaignImage(
  ownerEmail: string,
  assetId: string,
) {
  const asset = await getDb().query.campaignAssets.findFirst({
    where: eq(campaignAssets.id, assetId),
  });
  if (!asset || !env.BUCKET) return null;
  await businessFor(ownerEmail, asset.businessId);
  const object = await env.BUCKET.get(asset.artifactKey);
  if (!object) return null;
  return {
    body: object.body,
    contentType: object.httpMetadata?.contentType || "image/png",
  };
}

async function persistProviderCheck(
  workspaceId: string,
  businessId: string | null,
  result: Awaited<ReturnType<typeof testProviderConnection>>,
) {
  const check: typeof providerConnectionChecks.$inferInsert = {
    id: id("connection"),
    workspaceId,
    businessId,
    providerId: result.providerId,
    status: result.status,
    message: result.message,
    capabilitiesJson: JSON.stringify(result.capabilities),
    evidenceState: result.evidenceState,
    latencyMs: result.latencyMs,
    checkedAt: now(),
  };
  await getDb().insert(providerConnectionChecks).values(check);
  return check;
}

export async function testWorkspaceConnection(
  ownerEmail: string,
  actor: string,
  providerId: string,
  businessId?: string,
) {
  const workspace = await ensureWorkspace(ownerEmail);
  let business: Business | undefined;
  if (businessId) {
    business = (await businessFor(ownerEmail, businessId)).business;
  }
  let businessProfileCredential:
    | { accessToken: string; locationName: string }
    | undefined;
  let searchConsoleCredential:
    | { accessToken: string; property?: string }
    | undefined;
  if (providerId === "business-profile" && business) {
    try {
      businessProfileCredential = (
        await resolveGoogleBusinessProfileCredential(workspace.id, business.id)
      ).credential;
    } catch {
      businessProfileCredential = undefined;
    }
  }
  if (providerId === "search-console" && business) {
    try {
      searchConsoleCredential = (
        await resolveGoogleSearchConsoleCredential(workspace.id, business.id)
      ).credential;
    } catch {
      searchConsoleCredential = undefined;
    }
  }
  const result = await testProviderConnection(
    providerId,
    business,
    businessProfileCredential,
    searchConsoleCredential,
    await resolveWorkspaceIntegrationValues(workspace.id),
  );
  const check = await persistProviderCheck(
    workspace.id,
    business?.id || null,
    result,
  );
  await recordUsage({
    workspaceId: workspace.id,
    businessId: business?.id || null,
    meter: "provider",
    referenceId: check.id,
    source: `connection-test:${providerId}`,
  });
  await log(
    workspace.id,
    business?.id || null,
    actor,
    "provider-connection-tested",
    `${providerId}: ${result.status}. ${result.message}`,
  );
  return result;
}

export async function startGoogleAnalyticsConnection(
  ownerEmail: string, actor: string, businessId: string, redirectUri: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const authorizationUrl = await beginGoogleAnalyticsAuthorization({ workspaceId: workspace.id, businessId: business.id, redirectUri, actor });
  await log(workspace.id, business.id, actor, "ga4-authorization-started", "Started a single-use Google OAuth consent flow for read-only GA4 access; no Analytics property was selected and no Google data was changed.");
  return authorizationUrl;
}

export async function finishGoogleAnalyticsConnection(ownerEmail: string, actor: string, state: string, code: string) {
  const result = await completeGoogleAnalyticsAuthorization({ ownerEmail, actor, state, code });
  const { workspace, business } = await businessFor(ownerEmail, result.businessId);
  await log(workspace.id, business.id, actor, "ga4-authorization-completed", "Stored encrypted read-only GA4 offline credentials. An operator must still choose the exact authorized Analytics property.");
  return result;
}

export async function getGoogleAnalyticsPropertyOptions(ownerEmail: string, businessId: string) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  return listGoogleAnalyticsProperties(workspace.id, business.id);
}

export async function chooseGoogleAnalyticsProperty(ownerEmail: string, actor: string, businessId: string, property: string) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const selected = await selectGoogleAnalyticsProperty({ workspaceId: workspace.id, businessId: business.id, property, actor });
  await log(workspace.id, business.id, actor, "ga4-property-selected", `Selected authorized GA4 property “${selected.displayName}” (${selected.property}). Growth OS has read-only access and made no Google changes.`);
  return selected;
}

export async function removeGoogleAnalyticsConnection(ownerEmail: string, actor: string, businessId: string) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const removed = await disconnectGoogleAnalytics({ workspaceId: workspace.id, businessId: business.id });
  await log(workspace.id, business.id, actor, "ga4-disconnected", removed ? "Removed this business’s stored GA4 tokens and selected property. No Google Analytics data was changed." : "No stored GA4 connection existed for this business.");
  return removed;
}

export async function startGoogleBusinessProfileConnection(
  ownerEmail: string,
  actor: string,
  businessId: string,
  redirectUri: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const authorizationUrl = await beginGoogleBusinessProfileAuthorization({
    workspaceId: workspace.id,
    businessId: business.id,
    redirectUri,
    actor,
  });
  await log(
    workspace.id,
    business.id,
    actor,
    "business-profile-authorization-started",
    "Started a single-use Google OAuth consent flow; no profile location was selected and no content was changed.",
  );
  return authorizationUrl;
}

export async function finishGoogleBusinessProfileConnection(
  ownerEmail: string,
  actor: string,
  state: string,
  code: string,
) {
  const result = await completeGoogleBusinessProfileAuthorization({
    ownerEmail,
    actor,
    state,
    code,
  });
  const { workspace, business } = await businessFor(
    ownerEmail,
    result.businessId,
  );
  await log(
    workspace.id,
    business.id,
    actor,
    "business-profile-authorization-completed",
    "Stored encrypted offline credentials. An operator must still choose the exact authorized profile location.",
  );
  return result;
}

export async function getGoogleBusinessProfileLocationOptions(
  ownerEmail: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  return listGoogleBusinessProfileLocations(workspace.id, business.id);
}

export async function chooseGoogleBusinessProfileLocation(
  ownerEmail: string,
  actor: string,
  businessId: string,
  locationName: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const selected = await selectGoogleBusinessProfileLocation({
    workspaceId: workspace.id,
    businessId: business.id,
    locationName,
    actor,
  });
  await log(
    workspace.id,
    business.id,
    actor,
    "business-profile-location-selected",
    `Selected the authorized profile location “${selected.title}”. No profile content was changed.`,
  );
  return selected;
}

export async function removeGoogleBusinessProfileConnection(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const removed = await disconnectGoogleBusinessProfile({
    workspaceId: workspace.id,
    businessId: business.id,
  });
  await log(
    workspace.id,
    business.id,
    actor,
    "business-profile-disconnected",
    removed
      ? "Removed this business’s stored Google tokens and selected location. No Google profile content was changed."
      : "No stored Google Business Profile connection existed for this business.",
  );
  return removed;
}

export async function startGoogleSearchConsoleConnection(
  ownerEmail: string, actor: string, businessId: string, redirectUri: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const authorizationUrl = await beginGoogleSearchConsoleAuthorization({
    workspaceId: workspace.id, businessId: business.id, redirectUri, actor,
  });
  await log(workspace.id, business.id, actor, "search-console-authorization-started",
    "Started a single-use Google OAuth consent flow for read-only Search Console access; no property was selected and no Google data was changed.");
  return authorizationUrl;
}

export async function finishGoogleSearchConsoleConnection(
  ownerEmail: string, actor: string, state: string, code: string,
) {
  const result = await completeGoogleSearchConsoleAuthorization({ ownerEmail, actor, state, code });
  const { workspace, business } = await businessFor(ownerEmail, result.businessId);
  await log(workspace.id, business.id, actor, "search-console-authorization-completed",
    "Stored encrypted read-only offline credentials. An operator must still choose the exact authorized Search Console property.");
  return result;
}

export async function getGoogleSearchConsolePropertyOptions(ownerEmail: string, businessId: string) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  return listGoogleSearchConsoleProperties(workspace.id, business.id);
}

export async function chooseGoogleSearchConsoleProperty(
  ownerEmail: string, actor: string, businessId: string, property: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const selected = await selectGoogleSearchConsoleProperty({
    workspaceId: workspace.id, businessId: business.id, property, actor,
  });
  await log(workspace.id, business.id, actor, "search-console-property-selected",
    `Selected authorized Search Console property “${selected.property}”. Growth OS has read-only access and made no Google changes.`);
  return selected;
}

export async function removeGoogleSearchConsoleConnection(
  ownerEmail: string, actor: string, businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const removed = await disconnectGoogleSearchConsole({ workspaceId: workspace.id, businessId: business.id });
  await log(workspace.id, business.id, actor, "search-console-disconnected",
    removed ? "Removed this business’s stored Search Console OAuth tokens and selected property." : "No stored Search Console connection existed for this business.");
  return removed;
}

export async function syncPerformanceEvidence(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const website=researchWebsite(business.website);
  if (!website) {
    throw new Error("Add or confirm the business website before measuring performance.");
  }
  const bundle = await collectCanonicalPerformanceEvidence({...business,website});
  const claims = performanceEvidenceClaims(bundle);
  const runId = `measurement:performance:${businessId}:${bundle.generatedAt}`;
  const persisted = await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId,
    scanId: runId,
    claims,
  });

  const capturedAt = bundle.generatedAt;
  const metricRows: Array<{
    metric: string;
    value: number;
    evidenceState: "measured";
  }> = [];
  if (bundle.lab) {
    metricRows.push(
      { metric: "mobile_pagespeed", value: bundle.lab.mobileScore, evidenceState: "measured" },
      { metric: "lcp_ms", value: bundle.lab.metrics.lcp.value, evidenceState: "measured" },
      { metric: "tbt_ms", value: bundle.lab.metrics.tbt.value, evidenceState: "measured" },
      { metric: "cls", value: bundle.lab.metrics.cls.value, evidenceState: "measured" },
    );
    if (bundle.lab.metrics.fcp) metricRows.push({ metric: "fcp_ms", value: bundle.lab.metrics.fcp.value, evidenceState: "measured" });
    if (bundle.lab.metrics.speedIndex) metricRows.push({ metric: "speed_index_ms", value: bundle.lab.metrics.speedIndex.value, evidenceState: "measured" });
  }
  const preferredField =
    bundle.field.url.status === "measured" ? bundle.field.url :
    bundle.field.origin.status === "measured" ? bundle.field.origin : null;
  if (preferredField?.metrics.lcp) metricRows.push({ metric: "crux_lcp_p75_ms", value: preferredField.metrics.lcp.p75, evidenceState: "measured" });
  if (preferredField?.metrics.inp) metricRows.push({ metric: "crux_inp_p75_ms", value: preferredField.metrics.inp.p75, evidenceState: "measured" });
  if (preferredField?.metrics.cls) metricRows.push({ metric: "crux_cls_p75", value: preferredField.metrics.cls.p75, evidenceState: "measured" });
  for (const row of metricRows) {
    await getDb().insert(metrics).values({
      id: id("metric"),
      businessId,
      metric: row.metric,
      value: row.value,
      evidenceState: row.evidenceState,
      capturedAt,
    });
  }

  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId,
    business: {
      name: business.name,
      website: business.website,
      phone: business.phone,
      address: business.address,
      category: business.category,
    },
  });
  await log(
    workspace.id,
    businessId,
    actor,
    "performance-evidence-synced",
    `Performance evidence synchronized: ${bundle.lab ? "Lighthouse lab measured" : "Lighthouse lab unavailable"}; CrUX URL ${bundle.field.url.status}; CrUX origin ${bundle.field.origin.status}. ${persisted.length} canonical claims persisted.`,
  );
  await recordUsage({
    workspaceId: workspace.id,
    businessId,
    meter: "provider",
    referenceId: runId,
    source: "canonical-performance-sync",
    metadata: {
      labMeasured: Boolean(bundle.lab),
      cruxUrlStatus: bundle.field.url.status,
      cruxOriginStatus: bundle.field.origin.status,
      canonicalClaimCount: persisted.length,
    },
  });
  return {
    bundle,
    canonicalEvidence: {
      runId,
      claimCount: persisted.length,
      twinSchemaVersion: twin.schemaVersion,
    },
  };
}

export async function saveBusinessEconomicsAndConstraints(
  ownerEmail: string,
  actor: string,
  businessId: string,
  profileInput: Partial<OwnerEconomicsInput>,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const profile = await saveOwnerEconomicsProfile({
    workspaceId: workspace.id,
    businessId,
    actor,
    profile: profileInput,
  });
  const ownerRunId = `economics:owner:${businessId}:${profile.updatedAt}`;
  const ownerClaims = ownerEconomicsClaims(profile);
  const persistedOwnerClaims = await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId,
    scanId: ownerRunId,
    claims: ownerClaims,
  });

  const canonical = await canonicalEvidenceForBusiness(businessId);
  const bundle = calculateEconomicsAndConstraints({
    resolved: canonical.resolved,
    generatedAt: new Date().toISOString(),
  });
  const calculatedRunId = `economics:constraints:${businessId}:${bundle.generatedAt}`;
  const calculatedClaims = economicsConstraintClaims(bundle);
  const persistedCalculatedClaims = await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId,
    scanId: calculatedRunId,
    claims: calculatedClaims,
  });
  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId,
    business: {
      name: business.name,
      website: business.website,
      phone: business.phone,
      address: business.address,
      category: business.category,
    },
  });
  await log(
    workspace.id,
    businessId,
    actor,
    "business-economics-updated",
    `Owner economics saved as owner-reported evidence. ${persistedOwnerClaims.length} input claims and ${persistedCalculatedClaims.length} calculated scenario/constraint claims persisted. Constraint coverage ${bundle.constraints.coveragePercent}%.`,
  );
  return {
    profile,
    bundle,
    canonicalEvidence: {
      ownerRunId,
      calculatedRunId,
      ownerClaimCount: persistedOwnerClaims.length,
      calculatedClaimCount: persistedCalculatedClaims.length,
      twinSchemaVersion: twin.schemaVersion,
    },
  };
}

export async function refreshBusinessConstraints(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const canonical = await canonicalEvidenceForBusiness(businessId);
  const bundle = calculateEconomicsAndConstraints({
    resolved: canonical.resolved,
    generatedAt: new Date().toISOString(),
  });
  const runId = `economics:constraints:${businessId}:${bundle.generatedAt}`;
  const claims = economicsConstraintClaims(bundle);
  const persisted = await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId,
    scanId: runId,
    claims,
  });
  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId,
    business: {
      name: business.name,
      website: business.website,
      phone: business.phone,
      address: business.address,
      category: business.category,
    },
  });
  await log(
    workspace.id,
    businessId,
    actor,
    "business-constraints-refreshed",
    `Constraint engine recalculated from existing canonical evidence. Coverage ${bundle.constraints.coveragePercent}% across ${bundle.constraints.sufficientlyEvidencedStages}/8 sufficiently evidenced stages.`,
  );
  return {
    bundle,
    canonicalEvidence: {
      runId,
      claimCount: persisted.length,
      twinSchemaVersion: twin.schemaVersion,
    },
  };
}

export async function compileNextBestAction(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  if (business.status === 'pending-approval') throw Error('Confirm the exact business identity before compiling an action plan.');
  const canonical = await canonicalEvidenceForBusiness(businessId);
  const bundle = await compileDeterministicOpportunities({
    business: business as Business,
    resolved: canonical.resolved,
    generatedAt: new Date().toISOString(),
  });
  const db = getDb();
  const timestamp = now();

  await db
    .insert(strategyCompilerRuns)
    .values({
      id: bundle.runId,
      workspaceId: workspace.id,
      businessId,
      schemaVersion: 1,
      opportunityCount: bundle.opportunities.length,
      nextBestOpportunityId: bundle.nextBestOpportunityId || "",
      nextBestActionId: bundle.nextBestAction?.id || "",
      evidenceClaimIdsJson: JSON.stringify(bundle.evidenceClaimIds),
      missingEvidenceJson: JSON.stringify(bundle.missingEvidence),
      boundary: bundle.boundary,
      compilerVersion: "9.27",
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    .onConflictDoUpdate({
      target: strategyCompilerRuns.id,
      set: {
        opportunityCount: bundle.opportunities.length,
        nextBestOpportunityId: bundle.nextBestOpportunityId || "",
        nextBestActionId: bundle.nextBestAction?.id || "",
        evidenceClaimIdsJson: JSON.stringify(bundle.evidenceClaimIds),
        missingEvidenceJson: JSON.stringify(bundle.missingEvidence),
        boundary: bundle.boundary,
        updatedAt: timestamp,
      },
    });

  for (const opportunity of bundle.opportunities) {
    await db
      .insert(growthOpportunities)
      .values({
        id: opportunity.id,
        workspaceId: workspace.id,
        businessId,
        compilerRunId: bundle.runId,
        ruleId: opportunity.ruleId,
        category: opportunity.category,
        title: opportunity.title,
        objective: opportunity.objective,
        problem: opportunity.problem,
        reason: opportunity.reason,
        evidenceClaimIdsJson: JSON.stringify(opportunity.evidenceClaimIds),
        evidenceProvidersJson: JSON.stringify(opportunity.evidenceProviders),
        componentsJson: JSON.stringify(opportunity.components),
        componentCoveragePercent: opportunity.componentCoveragePercent,
        opportunityScore: opportunity.opportunityScore,
        executionModifier: opportunity.executionModifier,
        priorityScore: opportunity.priorityScore,
        expectedValueJson: JSON.stringify(opportunity.expectedValue),
        status: opportunity.id === bundle.nextBestOpportunityId ? "prioritized" : "open",
        sourceJson: JSON.stringify(opportunity.source),
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .onConflictDoUpdate({
        target: growthOpportunities.id,
        set: {
          compilerRunId: bundle.runId,
          evidenceClaimIdsJson: JSON.stringify(opportunity.evidenceClaimIds),
          evidenceProvidersJson: JSON.stringify(opportunity.evidenceProviders),
          componentsJson: JSON.stringify(opportunity.components),
          componentCoveragePercent: opportunity.componentCoveragePercent,
          opportunityScore: opportunity.opportunityScore,
          executionModifier: opportunity.executionModifier,
          priorityScore: opportunity.priorityScore,
          expectedValueJson: JSON.stringify(opportunity.expectedValue),
          status: opportunity.id === bundle.nextBestOpportunityId ? "prioritized" : "open",
          sourceJson: JSON.stringify(opportunity.source),
          updatedAt: timestamp,
        },
      });

    const action = opportunity.action;
    await db
      .insert(growthActions)
      .values({
        id: action.id,
        workspaceId: workspace.id,
        businessId,
        opportunityId: opportunity.id,
        compilerRunId: bundle.runId,
        actionType: action.actionType,
        target: action.target,
        objective: action.objective,
        reason: action.reason,
        evidenceClaimIdsJson: JSON.stringify(action.evidenceClaimIds),
        expectedValueJson: JSON.stringify(opportunity.expectedValue),
        confidence: action.confidence,
        risk: action.risk,
        effort: action.effort,
        dependenciesJson: JSON.stringify(action.dependencies),
        reversible: action.reversible,
        rollbackJson: JSON.stringify(action.rollback),
        approvalPolicy: action.approvalPolicy,
        executionConnector: action.executionConnector,
        implementationJson: JSON.stringify(action.implementation),
        costJson: JSON.stringify(action.cost),
        verificationPlanJson: JSON.stringify(action.verificationPlan),
        measurementPlanJson: JSON.stringify(action.measurementPlan),
        idempotencyKey: action.idempotencyKey,
        status: action.status,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
      .onConflictDoUpdate({
        target: growthActions.id,
        set: {
          compilerRunId: bundle.runId,
          evidenceClaimIdsJson: JSON.stringify(action.evidenceClaimIds),
          expectedValueJson: JSON.stringify(opportunity.expectedValue),
          confidence: action.confidence,
          risk: action.risk,
          effort: action.effort,
          dependenciesJson: JSON.stringify(action.dependencies),
          reversible: action.reversible,
          rollbackJson: JSON.stringify(action.rollback),
          approvalPolicy: action.approvalPolicy,
          executionConnector: action.executionConnector,
          implementationJson: JSON.stringify(action.implementation),
          costJson: JSON.stringify(action.cost),
          verificationPlanJson: JSON.stringify(action.verificationPlan),
          measurementPlanJson: JSON.stringify(action.measurementPlan),
          status: action.status,
          updatedAt: timestamp,
        },
      });
  }

  const compilerClaims = strategyCompilerClaims(bundle);
  const persistedClaims = await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId,
    scanId: bundle.runId,
    claims: compilerClaims,
  });
  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId,
    business: {
      name: business.name,
      website: business.website,
      phone: business.phone,
      address: business.address,
      category: business.category,
    },
  });
  await log(
    workspace.id,
    businessId,
    actor,
    "next-best-action-compiled",
    bundle.nextBestAction
      ? `Deterministic compiler produced ${bundle.opportunities.length} evidence-linked opportunities. Next Best Action: ${bundle.nextBestAction.actionType} (${bundle.nextBestAction.confidence}% evidence confidence).`
      : `Deterministic compiler produced ${bundle.opportunities.length} opportunities but no action met the evidence gate for Next Best Action.`,
  );
  const memoryRefresh = await refreshMarketMemoryForBusiness(ownerEmail, actor, businessId);
  return {
    bundle,
    marketMemoryReadiness: memoryRefresh.memory.readiness,
    canonicalEvidence: {
      runId: bundle.runId,
      claimCount: persistedClaims.length + memoryRefresh.evidenceClaimCount,
      opportunityCount: bundle.opportunities.length,
      nextBestActionId: bundle.nextBestAction?.id || null,
      twinSchemaVersion: memoryRefresh.twinSchemaVersion || twin.schemaVersion,
    },
  };
}

export async function augmentNextBestActionWithAI(
  ownerEmail: string,
  actor: string,
  businessId: string,
  requestedActionId?: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const db = getDb();
  const latestRun = await db.query.strategyCompilerRuns.findFirst({
    where: eq(strategyCompilerRuns.businessId, businessId),
    orderBy: [desc(strategyCompilerRuns.updatedAt)],
  });
  const programActionState = await loadProgramGrowthActionState({ workspaceId: workspace.id, businessId });
  const programGated = Boolean(programActionState.bundle);
  const currentActionId = programGated
    ? (programActionState.bridge?.current?.actionId || "")
    : (latestRun?.nextBestActionId || "");
  if (!currentActionId || (programGated && programActionState.state !== "ready-to-compile" && programActionState.state !== "compiled")) {
    throw new Error(programGated
      ? (programActionState.blocker || "No current Program-scoped canonical GrowthAction is eligible for AI augmentation.")
      : "Compile an evidence-ready Next Best Action before asking AI to augment implementation.");
  }
  const actionId = requestedActionId || currentActionId;
  if (actionId !== currentActionId) {
    throw new Error(programGated
      ? "AI Strategist may augment only the exact canonical GrowthAction currently bound to approved Growth Program scope."
      : "v9.28 AI Strategist may augment only the current canonical Next Best Action. Recompile strategy before augmenting a stale action.");
  }
  const actionRow = await db.query.growthActions.findFirst({
    where: and(eq(growthActions.id, actionId), eq(growthActions.businessId, businessId)),
  });
  if (!actionRow) throw new Error("The canonical GrowthAction could not be loaded.");
  const opportunityRow = await db.query.growthOpportunities.findFirst({
    where: and(eq(growthOpportunities.id, actionRow.opportunityId), eq(growthOpportunities.businessId, businessId)),
  });
  if (!opportunityRow) throw new Error("The GrowthOpportunity behind this action could not be loaded.");
  const lockedAction = lockedActionContractFromRow(actionRow);
  if (lockedAction.status !== "ready") throw new Error("Only a ready canonical GrowthAction can be augmented.");
  const evidenceRows = lockedAction.evidenceClaimIds.length
    ? await db.query.evidenceClaims.findMany({ where: inArray(evidenceClaims.id, lockedAction.evidenceClaimIds) })
    : [];
  const packet = buildEvidenceLockedStrategyPacket({
    business: {
      id: business.id,
      name: business.name,
      category: business.category,
      city: business.city,
      country: business.country,
      primaryGoal: business.primaryGoal,
    },
    opportunity: {
      id: opportunityRow.id,
      ruleId: opportunityRow.ruleId,
      category: opportunityRow.category,
      title: opportunityRow.title,
      objective: opportunityRow.objective,
      problem: opportunityRow.problem,
      reason: opportunityRow.reason,
      priorityScore: opportunityRow.priorityScore,
      expectedValueJson: opportunityRow.expectedValueJson,
    },
    action: lockedAction,
    evidence: evidenceRows.map(evidenceItemFromRow),
  });
  const actionHashBefore = await hashLockedObject(lockedAction);
  const routed = await runAITaskText({
    workspaceId: workspace.id,
    businessId,
    taskClass: "reasoning",
    riskClass: "normal",
    system: strategistSystemPrompt(),
    prompt: strategistUserPrompt(packet),
    maxTokens: 10_000,
    validateText: (raw) => { parseStrategistAugmentation(raw, lockedAction.evidenceClaimIds); },
  });
  const rawOutput = routed.text;
  const run = await buildStrategyAugmentationRun({
    businessId,
    action: lockedAction,
    opportunityId: opportunityRow.id,
    packet,
    provider: routed.route.providerId,
    model: routed.route.model,
    rawOutput,
  });
  const actionAfter = await db.query.growthActions.findFirst({
    where: and(eq(growthActions.id, actionId), eq(growthActions.businessId, businessId)),
  });
  if (!actionAfter) throw new Error("The GrowthAction disappeared during AI augmentation.");
  const actionHashAfter = await hashLockedObject(lockedActionContractFromRow(actionAfter));
  if (actionHashBefore !== actionHashAfter || actionHashBefore !== run.actionContractHash) {
    throw new Error("Protected GrowthAction fields changed during AI augmentation; augmentation was rejected.");
  }
  const timestamp = now();
  await db.insert(aiStrategyAugmentationRuns).values({
    id: run.runId,
    workspaceId: workspace.id,
    businessId,
    actionId: run.actionId,
    opportunityId: run.opportunityId,
    role: run.role,
    provider: run.provider,
    model: run.model,
    promptVersion: run.promptVersion,
    evidencePacketHash: run.evidencePacketHash,
    actionContractHash: run.actionContractHash,
    evidenceClaimIdsJson: JSON.stringify(run.evidenceClaimIds),
    outputJson: JSON.stringify(run.augmentation),
    validationJson: JSON.stringify(run.validation),
    boundary: run.boundary,
    status: "completed",
    createdAt: timestamp,
    updatedAt: timestamp,
  }).onConflictDoUpdate({
    target: aiStrategyAugmentationRuns.id,
    set: {
      outputJson: JSON.stringify(run.augmentation),
      validationJson: JSON.stringify(run.validation),
      boundary: run.boundary,
      status: "completed",
      updatedAt: timestamp,
    },
  });
  const persistedClaims = await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId,
    scanId: run.runId,
    claims: strategyAugmentationClaims(run),
  });
  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId,
    business: {
      name: business.name,
      website: business.website,
      phone: business.phone,
      address: business.address,
      category: business.category,
    },
  });
  await log(
    workspace.id,
    businessId,
    actor,
    "ai-strategy-augmentation-completed",
    `AI Strategist ${routed.route.providerLabel} · ${routed.route.model} augmented ${actionRow.actionType} using ${run.evidenceClaimIds.length} locked evidence claim(s) after ${routed.attempts.length} router attempt(s). Protected GrowthAction fields remained unchanged; no execution occurred.`,
  );
  await recordUsage({
    workspaceId: workspace.id,
    businessId,
    meter: "provider",
    referenceId: run.runId,
    source: `ai-strategist:${routed.route.providerId}:${routed.route.model}`,
    metadata: { actionId: run.actionId, opportunityId: run.opportunityId, role: run.role, promptVersion: run.promptVersion },
  });
  return {
    run,
    canonicalEvidence: {
      claimCount: persistedClaims.length,
      actionId: run.actionId,
      opportunityId: run.opportunityId,
      twinSchemaVersion: twin.schemaVersion,
    },
  };
}

export async function refreshConnectorCapabilityFramework(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const bundle = await discoverConnectorCapabilities({
    workspaceId: workspace.id,
    business: {
      id: business.id,
      workspaceId: workspace.id,
      name: business.name,
      website: business.website,
    },
    generatedAt: now(),
  });
  const persistedClaims = await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId,
    scanId: bundle.runId,
    claims: connectorCapabilityClaims(bundle),
  });
  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId,
    business: {
      name: business.name,
      website: business.website,
      phone: business.phone,
      address: business.address,
      category: business.category,
    },
  });
  await log(
    workspace.id,
    businessId,
    actor,
    "connector-capabilities-refreshed",
    bundle.nextBestActionId
      ? `Connector framework v9.29 inspected ${bundle.connectors.length} connector environment(s) against ${bundle.nextBestActionType}. Direct ready matches: ${bundle.counts.directReadyMatches}; partial matches: ${bundle.counts.partialMatches}. Canonical connector execution remains disabled.`
      : `Connector framework v9.29 inspected ${bundle.connectors.length} connector environment(s). No canonical Next Best Action exists, so no action-specific execution match was claimed. Canonical connector execution remains disabled.`,
  );
  return {
    bundle,
    canonicalEvidence: {
      claimCount: persistedClaims.length,
      connectorCount: bundle.connectors.length,
      actionMatchCount: bundle.actionMatches.length,
      nextBestActionId: bundle.nextBestActionId || null,
      twinSchemaVersion: twin.schemaVersion,
    },
  };
}


function growthPolicyFromRow(row: typeof growthPolicies.$inferSelect | null | undefined): GrowthPolicyProfile | null {
  if (!row) return null;
  const list = (value: string) => {
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? parsed.map((item) => String(item || "").trim()).filter(Boolean) : [];
    } catch {
      return [];
    }
  };
  return normalizeGrowthPolicyProfile(
    {
      schemaVersion: 1,
      autonomyLevel: row.autonomyLevel as 0 | 1 | 2 | 3 | 4 | 5,
      maxMonthlySpend: row.maxMonthlySpend,
      currency: row.currency,
      maxRiskForAutomaticExecution: row.maxRiskForAutomaticExecution,
      minConfidenceForAutomaticExecution: row.minConfidenceForAutomaticExecution,
      requireReversibleForAutomaticExecution: row.requireReversibleForAutomaticExecution,
      externalEffectsRequireApproval: row.externalEffectsRequireApproval,
      unknownCostBlocksAutomaticExecution: row.unknownCostBlocksAutomaticExecution,
      forbiddenActionTypes: list(row.forbiddenActionTypesJson),
      protectedTargets: list(row.protectedTargetsJson),
      updatedBy: row.updatedBy,
      updatedAt: row.updatedAt,
    },
    { updatedBy: row.updatedBy, updatedAt: row.updatedAt },
  );
}

async function currentPolicyAuthorizationContext(businessId: string) {
  const db = getDb();
  const [policyRow, latestStrategyRun, canonical, businessRow] = await Promise.all([
    db.query.growthPolicies.findFirst({ where: eq(growthPolicies.businessId, businessId) }),
    db.query.strategyCompilerRuns.findFirst({
      where: eq(strategyCompilerRuns.businessId, businessId),
      orderBy: [desc(strategyCompilerRuns.updatedAt)],
    }),
    canonicalEvidenceForBusiness(businessId),
    db.query.businesses.findFirst({ where: eq(businesses.id, businessId) }),
  ]);

  const programActionState = businessRow
    ? await loadProgramGrowthActionState({ workspaceId: businessRow.workspaceId, businessId })
    : null;
  const programGated = Boolean(programActionState?.bundle);
  const selectedProgramActionId = programActionState?.state === "compiled"
    ? programActionState.bridge?.current?.actionId || ""
    : "";
  const selectedActionId = programGated
    ? selectedProgramActionId
    : (latestStrategyRun?.nextBestActionId || "");

  const actionRow = selectedActionId
    ? await db.query.growthActions.findFirst({
        where: and(
          eq(growthActions.businessId, businessId),
          eq(growthActions.id, selectedActionId),
        ),
      })
    : null;
  const lockedAction = actionRow ? lockedActionContractFromRow(actionRow) : null;
  const actionContractHash = lockedAction ? await hashLockedObject(lockedAction) : "";
  if (programGated && actionRow && programActionState?.latestReceipt) {
    if (programActionState.latestReceipt.actionContractHash !== actionContractHash) {
      throw new Error("Program → GrowthAction compilation receipt no longer matches the exact canonical GrowthAction contract. Recompile before Policy evaluation.");
    }
  }
  const approvalRow = actionRow && actionContractHash
    ? await db.query.policyActionApprovals.findFirst({
        where: and(
          eq(policyActionApprovals.businessId, businessId),
          eq(policyActionApprovals.actionId, actionRow.id),
          eq(policyActionApprovals.actionContractHash, actionContractHash),
        ),
        orderBy: [desc(policyActionApprovals.updatedAt)],
      })
    : null;
  const twin = (canonical.twin || {}) as {
    connectors?: {
      runId?: string;
      staleForCurrentAction?: boolean;
      actionMatches?: PolicyConnectorMatch[];
    };
  };
  return {
    policyRow,
    latestStrategyRun,
    actionRow,
    lockedAction,
    actionContractHash,
    approvalRow,
    canonical,
    connectors: twin.connectors || null,
    programActionState,
    programGated,
  };
}

async function currentMonthExecutionBudgetLedger(input: {
  businessId: string;
  currency: string;
  excludeActionId?: string;
}): Promise<PolicyBudgetLedger> {
  const current = new Date();
  const monthStart = new Date(
    Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 1),
  );
  const nextMonth = new Date(
    Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 1),
  );
  const rows = await getDb().query.executionWorkflows.findMany({
    where: and(
      eq(executionWorkflows.businessId, input.businessId),
      gte(executionWorkflows.createdAt, monthStart.toISOString()),
      lt(executionWorkflows.createdAt, nextMonth.toISOString()),
    ),
  });
  let committedAmount = 0;
  let commitmentCount = 0;
  let unknownCommitmentCount = 0;
  for (const row of rows) {
    if (input.excludeActionId && row.actionId === input.excludeActionId) continue;
    // A workflow cancelled before it started releases its reservation. Once started,
    // keep the locked action cost committed conservatively because actual accounting
    // reconciliation may still be external to Growth OS.
    if (row.state === "cancelled" && !row.startedAt) continue;
    const actionSnapshot = jsonRecord(row.actionSnapshotJson);
    const cost = jsonRecord(actionSnapshot.cost);
    const amount =
      cost.amount === null || cost.amount === undefined
        ? null
        : Number(cost.amount);
    const currency = String(cost.currency || "").trim().toUpperCase();
    if (
      amount === null ||
      !Number.isFinite(amount) ||
      amount < 0 ||
      !currency ||
      currency !== input.currency
    ) {
      unknownCommitmentCount += 1;
      continue;
    }
    committedAmount += amount;
    commitmentCount += 1;
  }
  return {
    periodStart: monthStart.toISOString(),
    periodEnd: nextMonth.toISOString(),
    currency: input.currency,
    committedAmount: Math.round(committedAmount * 100) / 100,
    commitmentCount,
    unknownCommitmentCount,
    basis: "durable-workflow-action-cost-reservations",
  };
}

async function evaluateAndPersistPolicyAuthorization(input: {
  workspaceId: string;
  business: Business;
  actor: string;
  profileOverride?: GrowthPolicyProfile;
}) {
  const db = getDb();
  const context = await currentPolicyAuthorizationContext(input.business.id);
  const savedProfile = growthPolicyFromRow(context.policyRow);
  const policy = input.profileOverride || savedProfile || defaultGrowthPolicyProfile({
    updatedBy: "system-default",
    updatedAt: now(),
  });
  const policyId = context.policyRow?.id || `policy:${input.business.id}`;
  const approval: PolicyApproval = context.approvalRow
    ? {
        id: context.approvalRow.id,
        decision: context.approvalRow.decision === "approved" ? "approved" : "revoked",
        actionId: context.approvalRow.actionId,
        actionContractHash: context.approvalRow.actionContractHash,
        actor: context.approvalRow.actor,
        note: context.approvalRow.note,
        updatedAt: context.approvalRow.updatedAt,
      }
    : null;
  const action = context.actionRow
    ? {
        id: context.actionRow.id,
        businessId: context.actionRow.businessId,
        actionType: context.actionRow.actionType,
        target: context.actionRow.target,
        objective: context.actionRow.objective,
        reason: context.actionRow.reason,
        confidence: context.actionRow.confidence,
        risk: context.actionRow.risk,
        reversible: context.actionRow.reversible,
        approvalPolicy: context.actionRow.approvalPolicy,
        executionConnector: context.actionRow.executionConnector,
        status: context.actionRow.status,
        cost: (() => {
          const stored = jsonRecord(context.actionRow.costJson);
          const amount = stored.amount === null || stored.amount === undefined
            ? null
            : Number(stored.amount);
          const providerCost = stored.providerCost === null || stored.providerCost === undefined
            ? null
            : Number(stored.providerCost);
          return {
            amount: amount !== null && Number.isFinite(amount) ? amount : null,
            currency: String(stored.currency || policy.currency),
            providerCost: providerCost !== null && Number.isFinite(providerCost) ? providerCost : null,
          };
        })(),
      }
    : null;
  const budgetLedger = await currentMonthExecutionBudgetLedger({
    businessId: input.business.id,
    currency: policy.currency,
    excludeActionId: action?.id,
  });
  const decision = evaluatePolicyAuthorization({
    businessId: input.business.id,
    policyId,
    policy,
    action,
    actionContractHash: context.actionContractHash,
    connectorRunId: String(context.connectors?.runId || ""),
    connectorStaleForCurrentAction: Boolean(context.connectors?.staleForCurrentAction),
    connectorMatches: Array.isArray(context.connectors?.actionMatches) ? context.connectors!.actionMatches! : [],
    approval,
    budgetLedger,
    generatedAt: now(),
  });
  if (context.programGated) {
    if (!context.actionRow) {
      decision.blockers.unshift(context.programActionState?.blocker || "An active Growth Program requires an exact current Program → GrowthAction compilation receipt before Policy evaluation.");
      decision.reasons.unshift("Phase 6 Program scope gate is authoritative for this business; an unscoped or merely prioritized Strategy Compiler action cannot bypass it.");
    } else if (context.programActionState?.latestReceipt) {
      decision.reasons.unshift(`Program → GrowthAction compilation receipt ${context.programActionState.latestReceipt.id} matches action hash ${context.actionContractHash.slice(0, 12)}….`);
    }
  }

  await db.insert(policyAuthorizationRuns).values({
    id: decision.runId,
    workspaceId: input.workspaceId,
    businessId: input.business.id,
    policyId,
    actionId: decision.actionId,
    actionContractHash: decision.actionContractHash,
    connectorRunId: decision.connectorRunId,
    connectorId: decision.connectorId,
    approvalId: decision.approvalId,
    decision: decision.state,
    autonomyLevel: decision.autonomyLevel,
    gatesJson: JSON.stringify(decision.gates),
    blockersJson: JSON.stringify(decision.blockers),
    reasonsJson: JSON.stringify(decision.reasons),
    futureAutomaticEligibility: decision.futureAutomaticEligibility,
    frameworkExecutionEnabled: false,
    boundary: decision.boundary,
    createdAt: decision.generatedAt,
    updatedAt: decision.generatedAt,
  });

  const claims = policyEvidenceClaims({
    policyId,
    policy,
    decision,
    approval,
    profileProvenance: savedProfile || input.profileOverride ? "owner-reported" : "calculated",
  });
  const persistedClaims = await persistEvidenceClaims({
    workspaceId: input.workspaceId,
    businessId: input.business.id,
    scanId: decision.runId,
    claims,
  });
  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: input.workspaceId,
    businessId: input.business.id,
    business: {
      name: input.business.name,
      website: input.business.website,
      phone: input.business.phone,
      address: input.business.address,
      category: input.business.category,
    },
  });
  return { policyId, policy, decision, approval, persistedClaims, twin };
}

export async function saveGrowthPolicy(
  ownerEmail: string,
  actor: string,
  businessId: string,
  input: Partial<GrowthPolicyProfile>,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const timestamp = now();
  const profile = normalizeGrowthPolicyProfile(input, { updatedBy: actor, updatedAt: timestamp });
  const policyId = `policy:${businessId}`;
  await getDb()
    .insert(growthPolicies)
    .values({
      id: policyId,
      workspaceId: workspace.id,
      businessId,
      schemaVersion: 1,
      autonomyLevel: profile.autonomyLevel,
      currency: profile.currency,
      maxMonthlySpend: profile.maxMonthlySpend,
      maxRiskForAutomaticExecution: profile.maxRiskForAutomaticExecution,
      minConfidenceForAutomaticExecution: profile.minConfidenceForAutomaticExecution,
      requireReversibleForAutomaticExecution: profile.requireReversibleForAutomaticExecution,
      externalEffectsRequireApproval: profile.externalEffectsRequireApproval,
      unknownCostBlocksAutomaticExecution: profile.unknownCostBlocksAutomaticExecution,
      forbiddenActionTypesJson: JSON.stringify(profile.forbiddenActionTypes),
      protectedTargetsJson: JSON.stringify(profile.protectedTargets),
      rulesJson: JSON.stringify({
        executionBoundary: "authorization-only-v9.30",
        approvalHashBound: true,
        connectorReadinessDoesNotAuthorize: true,
        aiCannotAuthorize: true,
      }),
      updatedBy: actor,
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    .onConflictDoUpdate({
      target: growthPolicies.businessId,
      set: {
        autonomyLevel: profile.autonomyLevel,
        currency: profile.currency,
        maxMonthlySpend: profile.maxMonthlySpend,
        maxRiskForAutomaticExecution: profile.maxRiskForAutomaticExecution,
        minConfidenceForAutomaticExecution: profile.minConfidenceForAutomaticExecution,
        requireReversibleForAutomaticExecution: profile.requireReversibleForAutomaticExecution,
        externalEffectsRequireApproval: profile.externalEffectsRequireApproval,
        unknownCostBlocksAutomaticExecution: profile.unknownCostBlocksAutomaticExecution,
        forbiddenActionTypesJson: JSON.stringify(profile.forbiddenActionTypes),
        protectedTargetsJson: JSON.stringify(profile.protectedTargets),
        updatedBy: actor,
        updatedAt: timestamp,
      },
    });
  const result = await evaluateAndPersistPolicyAuthorization({
    workspaceId: workspace.id,
    business: business as Business,
    actor,
    profileOverride: profile,
  });
  await log(
    workspace.id,
    businessId,
    actor,
    "growth-policy-saved",
    `Policy v9.30 saved at autonomy level ${profile.autonomyLevel}. Current authorization: ${result.decision.state}. Framework execution remains disabled.`,
  );
  return {
    policy: profile,
    decision: result.decision,
    canonicalEvidence: {
      claimCount: result.persistedClaims.length,
      twinSchemaVersion: result.twin.schemaVersion,
    },
  };
}

export async function evaluateCurrentActionPolicy(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const result = await evaluateAndPersistPolicyAuthorization({
    workspaceId: workspace.id,
    business: business as Business,
    actor,
  });
  await log(
    workspace.id,
    businessId,
    actor,
    "policy-authorization-evaluated",
    `Policy engine v9.30 evaluated the current action as ${result.decision.state}. Connector execution remains disabled.`,
  );
  return {
    policy: result.policy,
    decision: result.decision,
    canonicalEvidence: {
      claimCount: result.persistedClaims.length,
      twinSchemaVersion: result.twin.schemaVersion,
    },
  };
}

export async function decideCurrentActionApproval(
  ownerEmail: string,
  actor: string,
  businessId: string,
  decision: "approved" | "revoked",
  note = "",
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const context = await currentPolicyAuthorizationContext(businessId);
  if (!context.actionRow || !context.actionContractHash) {
    throw new Error(context.programGated ? (context.programActionState?.blocker || "Compile the current Program-scoped canonical GrowthAction before recording policy approval.") : "Compile a current canonical Next Best Action before recording policy approval.");
  }
  const policyId = context.policyRow?.id || `policy:${businessId}`;
  const approvalId = `approval:${businessId}:${context.actionRow.id}:${context.actionContractHash.slice(0, 20)}`;
  const timestamp = now();
  await getDb()
    .insert(policyActionApprovals)
    .values({
      id: approvalId,
      workspaceId: workspace.id,
      businessId,
      policyId,
      actionId: context.actionRow.id,
      actionContractHash: context.actionContractHash,
      decision,
      note: String(note || "").trim(),
      actor,
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    .onConflictDoUpdate({
      target: [
        policyActionApprovals.businessId,
        policyActionApprovals.actionId,
        policyActionApprovals.actionContractHash,
      ],
      set: { decision, note: String(note || "").trim(), actor, updatedAt: timestamp },
    });
  const result = await evaluateAndPersistPolicyAuthorization({
    workspaceId: workspace.id,
    business: business as Business,
    actor,
  });
  await log(
    workspace.id,
    businessId,
    actor,
    decision === "approved" ? "canonical-action-approved" : "canonical-action-approval-revoked",
    `${decision === "approved" ? "Approved" : "Revoked approval for"} action ${context.actionRow.id} bound to action hash ${context.actionContractHash.slice(0, 12)}…. Authorization is now ${result.decision.state}; execution remains disabled.`,
  );
  return {
    approval: result.approval,
    policy: result.policy,
    decision: result.decision,
    canonicalEvidence: {
      claimCount: result.persistedClaims.length,
      twinSchemaVersion: result.twin.schemaVersion,
    },
  };
}


function executionWorkflowView(row: typeof executionWorkflows.$inferSelect) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    actionId: row.actionId,
    actionType: row.actionType,
    actionContractHash: row.actionContractHash,
    actionSnapshot: jsonRecord(row.actionSnapshotJson),
    authorizationRunId: row.authorizationRunId,
    authorizationSnapshotHash: row.authorizationSnapshotHash,
    authorizationSnapshot: jsonRecord(row.authorizationSnapshotJson),
    connectorRunId: row.connectorRunId,
    connectorId: row.connectorId,
    idempotencyKey: row.idempotencyKey,
    correlationId: row.correlationId,
    state: row.state as ExecutionWorkflowState,
    desiredState: row.desiredState,
    retrySafety: row.retrySafety,
    attemptCount: row.attemptCount,
    maxAttempts: row.maxAttempts,
    leaseOwner: row.leaseOwner,
    leaseToken: row.leaseToken,
    leaseExpiresAt: row.leaseExpiresAt,
    nextAttemptAt: row.nextAttemptAt,
    waitingReason: row.waitingReason,
    reconciliationRequired: row.reconciliationRequired,
    lastError: row.lastError,
    input: jsonRecord(row.inputJson),
    result: jsonRecord(row.resultJson),
    rollback: jsonRecord(row.rollbackJson),
    deadLetterAt: row.deadLetterAt,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    cancelledAt: row.cancelledAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function cleanWorkflowInput(input: Record<string, unknown> | undefined) {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input || {})) {
    if (/token|secret|password|credential|api.?key/i.test(key)) {
      throw new Error(`Execution input cannot persist credential-like field “${key}”. Use the existing server-side connector credential store.`);
    }
    if (value === undefined) continue;
    output[key] = value;
  }
  return output;
}

function orchestrationDispatchView(row: typeof orchestrationDispatches.$inferSelect) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    workflowId: row.workflowId,
    actionId: row.actionId,
    actionContractHash: row.actionContractHash,
    authorizationSnapshotHash: row.authorizationSnapshotHash,
    nativeInstanceId: row.nativeInstanceId,
    coordinatorKey: row.coordinatorKey,
    dispatchFingerprint: row.dispatchFingerprint,
    idempotencyKey: row.idempotencyKey,
    expectedAttemptNumber: row.expectedAttemptNumber,
    mode: row.mode as ExecutionDispatchMode,
    status: row.status as ExecutionDispatchStatus,
    envelope: jsonRecord(row.envelopeJson),
    result: jsonRecord(row.resultJson),
    queueAttemptCount: row.queueAttemptCount,
    workflowInstanceId: row.workflowInstanceId,
    lastError: row.lastError,
    requestedBy: row.requestedBy,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    boundary: CLOUDFLARE_ORCHESTRATION_BOUNDARY,
  };
}

function currentOrchestrationHealth() {
  return orchestrationBindingHealth({
    queue: env.EXECUTION_QUEUE,
    workflow: env.GROWTH_ACTION_WORKFLOW,
    coordinator: env.BUSINESS_COORDINATOR,
  });
}

async function persistOrchestrationDispatchProjection(row: typeof orchestrationDispatches.$inferSelect) {
  const dispatch = orchestrationDispatchView(row);
  await persistEvidenceClaims({
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    scanId: `orchestration:${row.id}:${row.status}`,
    claims: orchestrationDispatchEvidenceClaims({ dispatch, observedAt: row.updatedAt }),
  });
  const business = await getDb().query.businesses.findFirst({ where: eq(businesses.id, row.businessId) });
  if (business) {
    await rebuildBusinessDigitalTwin({
      workspaceId: row.workspaceId,
      businessId: row.businessId,
      business: { name: business.name, website: business.website, phone: business.phone, address: business.address, category: business.category },
    });
  }
  return dispatch;
}

export async function getExecutionOrchestrationHealth(ownerEmail: string, businessId: string) {
  await businessFor(ownerEmail, businessId);
  return currentOrchestrationHealth();
}

export async function listOrchestrationDispatches(ownerEmail: string, businessId: string) {
  const { business } = await businessFor(ownerEmail, businessId);
  const rows = await getDb().select().from(orchestrationDispatches).where(eq(orchestrationDispatches.businessId, business.id)).orderBy(desc(orchestrationDispatches.updatedAt));
  return { health: currentOrchestrationHealth(), dispatches: rows.map(orchestrationDispatchView) };
}

async function resolveLockedOrchestrationDispatch(raw: unknown) {
  await ensureRuntimeSchema();
  const envelope = await verifyExecutionDispatchFingerprint(raw);
  const [dispatch, workflow] = await Promise.all([
    getDb().query.orchestrationDispatches.findFirst({ where: eq(orchestrationDispatches.id, envelope.dispatchId) }),
    getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, envelope.workflowId) }),
  ]);
  if (!dispatch) throw new Error("Execution dispatch is not present in the D1 audit ledger.");
  if (!workflow) throw new Error("Execution workflow is not present in the D1 audit ledger.");
  const exactDispatch =
    dispatch.workspaceId === envelope.workspaceId &&
    dispatch.businessId === envelope.businessId &&
    dispatch.workflowId === envelope.workflowId &&
    dispatch.actionId === envelope.actionId &&
    dispatch.actionContractHash === envelope.actionContractHash &&
    dispatch.authorizationSnapshotHash === envelope.authorizationSnapshotHash &&
    dispatch.nativeInstanceId === envelope.nativeInstanceId &&
    dispatch.coordinatorKey === envelope.coordinatorKey &&
    dispatch.dispatchFingerprint === envelope.dispatchFingerprint &&
    dispatch.idempotencyKey === envelope.dispatchIdempotencyKey &&
    dispatch.expectedAttemptNumber === envelope.expectedAttemptNumber;
  if (!exactDispatch) throw new Error("Execution dispatch no longer matches its immutable D1 ledger lock.");
  const exactWorkflow =
    workflow.workspaceId === envelope.workspaceId &&
    workflow.businessId === envelope.businessId &&
    workflow.actionId === envelope.actionId &&
    workflow.actionType === envelope.actionType &&
    workflow.actionContractHash === envelope.actionContractHash &&
    workflow.authorizationRunId === envelope.authorizationRunId &&
    workflow.authorizationSnapshotHash === envelope.authorizationSnapshotHash &&
    workflow.connectorId === envelope.connectorId &&
    workflow.correlationId === envelope.correlationId &&
    workflow.idempotencyKey === envelope.workflowIdempotencyKey;
  if (!exactWorkflow) throw new Error("Execution dispatch no longer matches the immutable D1 workflow/action/authorization lock.");
  const workspace = await getDb().query.workspaces.findFirst({ where: eq(workspaces.id, envelope.workspaceId) });
  if (!workspace) throw new Error("Execution dispatch workspace is unavailable.");
  return { envelope, dispatch, workflow, workspace };
}

export async function markOrchestrationDispatchStatus(
  raw: unknown,
  status: ExecutionDispatchStatus,
  input: {
    result?: Record<string, unknown>;
    error?: string;
    workflowInstanceId?: string;
    queueAttemptCount?: number;
  } = {},
) {
  const { envelope, dispatch } = await resolveLockedOrchestrationDispatch(raw);
  const timestamp = now();
  const terminal = ["waiting-human", "completed", "cancelled", "failed", "dead-letter", "duplicate"].includes(status);
  await getDb().update(orchestrationDispatches).set({
    mode: "cloudflare-native",
    status,
    resultJson: input.result ? JSON.stringify(input.result) : dispatch.resultJson,
    lastError: input.error === undefined ? dispatch.lastError : textValue(input.error, 4_000),
    workflowInstanceId: input.workflowInstanceId || dispatch.workflowInstanceId,
    queueAttemptCount: input.queueAttemptCount === undefined ? dispatch.queueAttemptCount : Math.max(dispatch.queueAttemptCount, input.queueAttemptCount),
    startedAt: dispatch.startedAt || (["coordinator-claimed", "workflow-started", "retrying"].includes(status) ? timestamp : null),
    completedAt: terminal ? timestamp : null,
    updatedAt: timestamp,
  }).where(and(eq(orchestrationDispatches.id, envelope.dispatchId), eq(orchestrationDispatches.dispatchFingerprint, envelope.dispatchFingerprint)));
  const refreshed = await getDb().query.orchestrationDispatches.findFirst({ where: eq(orchestrationDispatches.id, envelope.dispatchId) });
  if (!refreshed) throw new Error("Execution dispatch status could not be persisted.");
  if (dispatch.status !== status) {
    const workflow = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, envelope.workflowId) });
    const eventType: Partial<Record<ExecutionDispatchStatus, string>> = {
      queued: "workflow.orchestration_queued",
      "coordinator-claimed": "workflow.orchestration_claimed",
      "workflow-started": "workflow.orchestration_started",
      retrying: "workflow.orchestration_retrying",
      "waiting-human": "workflow.orchestration_waiting_human",
      completed: "workflow.orchestration_completed",
      cancelled: "workflow.orchestration_cancelled",
      failed: "workflow.orchestration_failed",
      "dead-letter": "workflow.orchestration_dead_lettered",
    };
    if (workflow && eventType[status]) {
      await appendExecutionWorkflowEvent({
        workflow,
        actor: `cloudflare-orchestration:${envelope.nativeInstanceId}`,
        eventType: eventType[status]!,
        fromState: workflow.state as ExecutionWorkflowState,
        toState: workflow.state as ExecutionWorkflowState,
        note: `Cloudflare orchestration dispatch ${envelope.dispatchId} is ${status}. This delivery-plane state does not replace D1 execution state or independent verification.`,
        payload: { dispatchId: envelope.dispatchId, nativeInstanceId: envelope.nativeInstanceId, coordinatorKey: envelope.coordinatorKey, status, error: input.error || "" },
      });
    }
  }
  return persistOrchestrationDispatchProjection(refreshed);
}

export async function executeOrchestrationDispatchAttempt(raw: unknown) {
  const resolved = await resolveLockedOrchestrationDispatch(raw);
  const actor = `cloudflare-workflow:${resolved.envelope.nativeInstanceId}`;
  let row = resolved.workflow;
  if (row.state === "running") {
    await recoverExpiredExecutionLeases(resolved.workspace.ownerEmail, actor, row.businessId);
    row = (await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, row.id) }))!;
  }
  if (row.state === "failed" && row.retrySafety === "safe-auto" && row.attemptCount < row.maxAttempts) {
    await resumeExecutionWorkflow(resolved.workspace.ownerEmail, actor, row.businessId, row.id, {
      note: `Cloudflare Workflow bounded retry ${row.attemptCount + 1}/${row.maxAttempts}; immutable dispatch ${resolved.envelope.dispatchId} preserved.`,
    });
    row = (await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, row.id) }))!;
  }
  let executionError = "";
  if (row.state === "queued") {
    try {
      await executeWorkflowOnce(resolved.workspace.ownerEmail, actor, row.businessId, row.id);
    } catch (error) {
      executionError = error instanceof Error ? error.message : "Native Workflow execution attempt failed.";
    }
    row = (await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, row.id) }))!;
  }
  if (!row) throw new Error("Execution workflow disappeared after its native attempt.");
  const outcome = row.state === "running"
    ? { status: "retrying" as const, retryable: true, terminal: false }
    : classifyDispatchOutcome({
        workflowState: row.state,
        retrySafety: row.retrySafety,
        attemptCount: row.attemptCount,
        maxAttempts: row.maxAttempts,
      });
  await markOrchestrationDispatchStatus(resolved.envelope, outcome.status, {
    result: {
      workflowId: row.id,
      workflowState: row.state,
      attemptCount: row.attemptCount,
      maxAttempts: row.maxAttempts,
      retrySafety: row.retrySafety,
      executionResult: jsonRecord(row.resultJson),
      verificationRequired: row.state === "succeeded",
    },
    error: executionError || row.lastError,
    workflowInstanceId: resolved.envelope.nativeInstanceId,
  });
  return {
    dispatchId: resolved.envelope.dispatchId,
    workflow: executionWorkflowView(row),
    status: outcome.status,
    retryable: outcome.retryable,
    terminal: outcome.terminal,
    error: executionError || row.lastError,
  };
}

async function nextExecutionEventSequence(workflowId: string) {
  const row = await env.DB.prepare(
    "SELECT COALESCE(MAX(sequence), 0) AS sequence FROM execution_events WHERE workflow_id = ?",
  ).bind(workflowId).first<{ sequence: number }>();
  return Number(row?.sequence || 0) + 1;
}

async function appendExecutionWorkflowEvent(input: {
  workflow: typeof executionWorkflows.$inferSelect;
  actor: string;
  eventType: string;
  fromState: ExecutionWorkflowState | "";
  toState: ExecutionWorkflowState;
  note: string;
  payload?: Record<string, unknown>;
}) {
  const sequence = await nextExecutionEventSequence(input.workflow.id);
  const timestamp = now();
  const event: WorkflowEvent = {
    workflowId: input.workflow.id,
    sequence,
    eventType: input.eventType,
    fromState: input.fromState,
    toState: input.toState,
    actor: input.actor || "system",
    note: input.note,
    payload: input.payload || {},
    createdAt: timestamp,
  };
  await getDb().insert(executionEvents).values({
    id: `workflow_event:${input.workflow.id}:${sequence}`,
    workflowId: input.workflow.id,
    workspaceId: input.workflow.workspaceId,
    businessId: input.workflow.businessId,
    sequence,
    eventType: input.eventType,
    fromState: input.fromState,
    toState: input.toState,
    actor: input.actor || "system",
    note: input.note,
    payloadJson: JSON.stringify(input.payload || {}),
    createdAt: timestamp,
  });
  await getDb()
    .insert(executionOutbox)
    .values({
      id: `workflow_outbox:${input.workflow.id}:${sequence}`,
      workflowId: input.workflow.id,
      workspaceId: input.workflow.workspaceId,
      businessId: input.workflow.businessId,
      eventType: input.eventType,
      idempotencyKey: `workflow:${input.workflow.id}:event:${sequence}`,
      payloadJson: JSON.stringify(event),
      status: "queued",
      attemptCount: 0,
      lastError: "",
      createdAt: timestamp,
      updatedAt: timestamp,
    })
    .onConflictDoNothing();
  const refreshed = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, input.workflow.id) });
  if (refreshed) {
    await persistEvidenceClaims({
      workspaceId: refreshed.workspaceId,
      businessId: refreshed.businessId,
      scanId: `workflow:${refreshed.id}:${sequence}`,
      claims: workflowEvidenceClaims({ workflow: executionWorkflowView(refreshed), event }),
    });
    const business = await getDb().query.businesses.findFirst({ where: eq(businesses.id, refreshed.businessId) });
    if (business) {
      await rebuildBusinessDigitalTwin({
        workspaceId: refreshed.workspaceId,
        businessId: refreshed.businessId,
        business: { name: business.name, website: business.website, phone: business.phone, address: business.address, category: business.category },
      });
    }
  }
  await enqueueWebhookEvent({
    workspaceId: input.workflow.workspaceId,
    businessId: input.workflow.businessId,
    eventType: input.eventType as Parameters<typeof enqueueWebhookEvent>[0]["eventType"],
    eventId: `workflow_event:${input.workflow.id}:${sequence}`,
    createdAt: timestamp,
    data: {
      workflow_id: input.workflow.id,
      action_id: input.workflow.actionId,
      sequence,
      from_state: input.fromState,
      to_state: input.toState,
      actor: input.actor || "system",
      note: input.note.slice(0, 1_000),
      payload: input.payload || {},
    },
  }).catch(() => null);
  return event;
}

async function currentExecutionWorkflowAuthorization(businessId: string) {
  const context = await currentPolicyAuthorizationContext(businessId);
  if (!context.actionRow || !context.actionContractHash) {
    throw new Error(context.programGated ? (context.programActionState?.blocker || "Compile the current Program-scoped canonical GrowthAction before creating an execution workflow.") : "Compile a current canonical Next Best Action before creating an execution workflow.");
  }
  const auth = await getDb().query.policyAuthorizationRuns.findFirst({
    where: and(
      eq(policyAuthorizationRuns.businessId, businessId),
      eq(policyAuthorizationRuns.actionId, context.actionRow.id),
      eq(policyAuthorizationRuns.actionContractHash, context.actionContractHash),
    ),
    orderBy: [desc(policyAuthorizationRuns.updatedAt)],
  });
  if (!auth) throw new Error("Evaluate v9.30 Policy + Autonomy for the current action before creating a workflow.");
  const connectorRunId = String(context.connectors?.runId || "");
  if (!connectorRunId || auth.connectorRunId !== connectorRunId || context.connectors?.staleForCurrentAction) {
    throw new Error("Policy/connector authorization is stale. Refresh connector capabilities and re-evaluate policy first.");
  }
  const authorization: AuthorizationSnapshot = {
    runId: auth.id,
    policyId: auth.policyId,
    decision: auth.decision,
    autonomyLevel: auth.autonomyLevel,
    actionId: auth.actionId,
    actionContractHash: auth.actionContractHash,
    connectorRunId: auth.connectorRunId,
    connectorId: auth.connectorId,
    approvalId: auth.approvalId,
    futureAutomaticEligibility: auth.futureAutomaticEligibility,
    gates: Array.isArray(JSON.parse(auth.gatesJson || "[]")) ? JSON.parse(auth.gatesJson || "[]") : [],
    blockers: Array.isArray(JSON.parse(auth.blockersJson || "[]")) ? JSON.parse(auth.blockersJson || "[]").map(String) : [],
    reasons: Array.isArray(JSON.parse(auth.reasonsJson || "[]")) ? JSON.parse(auth.reasonsJson || "[]").map(String) : [],
    createdAt: auth.createdAt,
  };
  const selectedMatch = Array.isArray(context.connectors?.actionMatches)
    ? auth.connectorId
      ? context.connectors!.actionMatches!.find((item) => item.connectorId === auth.connectorId) || null
      : context.connectors!.actionMatches![0] || null
    : null;
  return { ...context, auth, authorization, selectedMatch };
}

export async function enqueueCurrentActionWorkflow(
  ownerEmail: string,
  actor: string,
  businessId: string,
  rawInput: Record<string, unknown> = {},
) {
  const { workspace } = await businessFor(ownerEmail, businessId);
  const context = await currentExecutionWorkflowAuthorization(businessId);
  const action = context.actionRow!;
  const callerInput = cleanWorkflowInput(rawInput);
  const input = deriveLockedExecutionInput({
    actionType: action.actionType,
    implementation: jsonRecord(action.implementationJson),
    callerInput,
  });
  const authHash = await hashLockedObject(context.authorization);
  const selectedConnectorId = context.auth.connectorId || context.selectedMatch?.connectorId || "manual-operator";
  const plan = resolveExecutionAdapterPlan(selectedConnectorId, action.actionType, jsonRecord(action.implementationJson));
  const missingRefs = plan.requiredRefs.filter((key) => input[key] === undefined || input[key] === null || input[key] === "");
  const blueprint = createWorkflowBlueprint({
    businessId,
    actionId: action.id,
    actionType: action.actionType,
    actionIdempotencyKey: action.idempotencyKey,
    actionContractHash: context.actionContractHash,
    authorization: context.authorization,
    authorizationSnapshotHash: authHash,
    connectorMatchState: context.selectedMatch?.state || "manual-only",
    connectorId: selectedConnectorId,
    retrySafety: plan.retrySafety,
  });
  if (!plan.supported || missingRefs.length) {
    blueprint.initialState = "waiting-human";
    blueprint.connectorId = plan.supported ? selectedConnectorId : "manual-operator";
    blueprint.retrySafety = plan.supported ? plan.retrySafety : "manual";
    blueprint.maxAttempts = plan.retrySafety === "safe-auto" ? 3 : 1;
    blueprint.waitingReason = !plan.supported
      ? plan.reason
      : `Execution adapter requires durable reference(s): ${missingRefs.join(", ")}. Attach those references before resuming connector execution.`;
  }
  const existing = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.idempotencyKey, blueprint.idempotencyKey) });
  if (existing) return { workflow: executionWorkflowView(existing), duplicate: true };
  const timestamp = now();
  await getDb().insert(executionWorkflows).values({
    id: blueprint.workflowId,
    workspaceId: workspace.id,
    businessId,
    actionId: action.id,
    actionType: action.actionType,
    actionContractHash: context.actionContractHash,
    actionSnapshotJson: JSON.stringify(lockedActionContractFromRow(action)),
    authorizationRunId: context.auth.id,
    authorizationSnapshotHash: authHash,
    authorizationSnapshotJson: JSON.stringify(context.authorization),
    connectorRunId: context.auth.connectorRunId,
    connectorId: blueprint.connectorId,
    idempotencyKey: blueprint.idempotencyKey,
    correlationId: blueprint.correlationId,
    state: blueprint.initialState,
    desiredState: blueprint.initialState === "waiting-human" ? "waiting-human" : "running",
    retrySafety: blueprint.retrySafety,
    attemptCount: 0,
    maxAttempts: blueprint.maxAttempts,
    waitingReason: blueprint.waitingReason,
    reconciliationRequired: false,
    lastError: "",
    inputJson: JSON.stringify(input),
    resultJson: "{}",
    rollbackJson: JSON.stringify(jsonRecord(action.rollbackJson)),
    createdBy: actor,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  const row = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, blueprint.workflowId) });
  if (!row) throw new Error("Execution workflow could not be created.");
  await appendExecutionWorkflowEvent({
    workflow: row,
    actor,
    eventType: blueprint.initialState === "queued" ? "workflow.queued" : "workflow.waiting_human",
    fromState: "",
    toState: blueprint.initialState,
    note: blueprint.initialState === "queued"
      ? `Authorized workflow queued from immutable policy run ${context.auth.id}; policy will not be recomputed inside the executor.`
      : blueprint.waitingReason,
    payload: { actionContractHash: context.actionContractHash, authorizationRunId: context.auth.id, authorizationSnapshotHash: authHash, connectorRunId: context.auth.connectorRunId, connectorId: blueprint.connectorId, retrySafety: blueprint.retrySafety, adapterOperation: plan.operation },
  });
  await log(workspace.id, businessId, actor, "execution-workflow-created", `Created durable v9.31 workflow ${row.id} in ${row.state}. Authorization snapshot ${context.auth.id} is immutable for this workflow.`);
  return { workflow: executionWorkflowView(row), duplicate: false };
}

export async function dispatchExecutionWorkflow(
  ownerEmail: string,
  actor: string,
  businessId: string,
  workflowId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  await recoverExpiredExecutionLeases(ownerEmail, actor, businessId);
  const row = await getDb().query.executionWorkflows.findFirst({ where: and(eq(executionWorkflows.id, workflowId), eq(executionWorkflows.businessId, business.id)) });
  if (!row) throw new Error("Execution workflow not found in this dossier.");
  const latest = await getDb().query.orchestrationDispatches.findFirst({
    where: eq(orchestrationDispatches.workflowId, row.id),
    orderBy: [desc(orchestrationDispatches.updatedAt)],
  });
  if (row.state !== "queued") {
    if (latest) {
      return {
        dispatch: orchestrationDispatchView(latest),
        workflow: executionWorkflowView(row),
        health: currentOrchestrationHealth(),
        duplicate: true,
        note: `Workflow is already ${row.state}; the prior immutable dispatch was returned without another external execution.`,
      };
    }
    throw new Error(`Only a queued workflow can be dispatched; current state is ${row.state}.`);
  }
  const envelope = await createExecutionDispatchEnvelope({
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    workflowId: row.id,
    actionId: row.actionId,
    actionType: row.actionType,
    actionContractHash: row.actionContractHash,
    authorizationRunId: row.authorizationRunId,
    authorizationSnapshotHash: row.authorizationSnapshotHash,
    connectorId: row.connectorId,
    correlationId: row.correlationId,
    workflowIdempotencyKey: row.idempotencyKey,
    expectedAttemptNumber: row.attemptCount + 1,
    requestedBy: actor || ownerEmail,
  });
  const timestamp = now();
  await getDb().insert(orchestrationDispatches).values({
    id: envelope.dispatchId,
    workspaceId: envelope.workspaceId,
    businessId: envelope.businessId,
    workflowId: envelope.workflowId,
    actionId: envelope.actionId,
    actionContractHash: envelope.actionContractHash,
    authorizationSnapshotHash: envelope.authorizationSnapshotHash,
    nativeInstanceId: envelope.nativeInstanceId,
    coordinatorKey: envelope.coordinatorKey,
    dispatchFingerprint: envelope.dispatchFingerprint,
    idempotencyKey: envelope.dispatchIdempotencyKey,
    expectedAttemptNumber: envelope.expectedAttemptNumber,
    mode: currentOrchestrationHealth().mode,
    status: "created",
    envelopeJson: JSON.stringify(envelope),
    resultJson: "{}",
    queueAttemptCount: 0,
    workflowInstanceId: "",
    lastError: "",
    requestedBy: envelope.requestedBy,
    createdAt: timestamp,
    updatedAt: timestamp,
  }).onConflictDoNothing();
  let dispatch = await getDb().query.orchestrationDispatches.findFirst({ where: eq(orchestrationDispatches.id, envelope.dispatchId) });
  if (!dispatch) throw new Error("Execution dispatch could not be created.");
  if (dispatch.dispatchFingerprint !== envelope.dispatchFingerprint || dispatch.idempotencyKey !== envelope.dispatchIdempotencyKey) {
    throw new Error("Execution dispatch idempotency collision has a different immutable fingerprint.");
  }
  const activeDispatchStates = new Set(["queueing", "queued", "coordinator-claimed", "workflow-started", "retrying"]);
  if (activeDispatchStates.has(dispatch.status)) {
    return {
      dispatch: orchestrationDispatchView(dispatch),
      workflow: executionWorkflowView(row),
      health: currentOrchestrationHealth(),
      duplicate: true,
      note: "The same immutable dispatch is already active; no duplicate Queue message or connector call was created.",
    };
  }
  const storedEnvelope = validateExecutionDispatchEnvelope(jsonRecord(dispatch.envelopeJson));
  const health = currentOrchestrationHealth();
  if (health.nativeReady && env.EXECUTION_QUEUE) {
    await getDb().update(orchestrationDispatches).set({ mode: "cloudflare-native", status: "queueing", queueAttemptCount: dispatch.queueAttemptCount + 1, lastError: "", updatedAt: now() }).where(eq(orchestrationDispatches.id, dispatch.id));
    try {
      await env.EXECUTION_QUEUE.send(storedEnvelope, { contentType: "json" });
      await getDb().update(orchestrationDispatches).set({ status: "queued", resultJson: JSON.stringify({ queueAccepted: true }), updatedAt: now() }).where(eq(orchestrationDispatches.id, dispatch.id));
      dispatch = (await getDb().query.orchestrationDispatches.findFirst({ where: eq(orchestrationDispatches.id, dispatch.id) }))!;
      await persistOrchestrationDispatchProjection(dispatch);
      await appendExecutionWorkflowEvent({
        workflow: row,
        actor,
        eventType: "workflow.orchestration_queued",
        fromState: "queued",
        toState: "queued",
        note: `Immutable dispatch ${dispatch.id} accepted by the Cloudflare Queue delivery plane; connector execution has not yet been claimed.`,
        payload: { dispatchId: dispatch.id, nativeInstanceId: dispatch.nativeInstanceId, mode: dispatch.mode, coordinatorKey: dispatch.coordinatorKey },
      });
      await log(workspace.id, businessId, actor, "execution-orchestration-dispatched", `Cloudflare-native v9.36 dispatch ${dispatch.id} queued for business coordinator ${dispatch.coordinatorKey}.`);
      return { dispatch: orchestrationDispatchView(dispatch), workflow: executionWorkflowView(row), health, duplicate: false, note: "Cloudflare Queue accepted the immutable dispatch." };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Cloudflare Queue did not accept the execution dispatch.";
      await getDb().update(orchestrationDispatches).set({ status: "failed", lastError: textValue(message, 4_000), completedAt: now(), updatedAt: now() }).where(eq(orchestrationDispatches.id, dispatch.id));
      dispatch = (await getDb().query.orchestrationDispatches.findFirst({ where: eq(orchestrationDispatches.id, dispatch.id) }))!;
      await persistOrchestrationDispatchProjection(dispatch);
      throw new Error(`Native execution dispatch failed before connector execution: ${message}`);
    }
  }

  await getDb().update(orchestrationDispatches).set({
    mode: "d1-fallback",
    status: "workflow-started",
    startedAt: now(),
    lastError: "",
    resultJson: JSON.stringify({ bindingHealth: health, fallback: true }),
    updatedAt: now(),
  }).where(eq(orchestrationDispatches.id, dispatch.id));
  try {
    const workflow = await executeWorkflowOnce(ownerEmail, actor, businessId, workflowId);
    const outcome = classifyDispatchOutcome({
      workflowState: workflow?.state || "failed",
      retrySafety: workflow?.retrySafety || row.retrySafety,
      attemptCount: workflow?.attemptCount || row.attemptCount,
      maxAttempts: workflow?.maxAttempts || row.maxAttempts,
    });
    const fallbackStatus: ExecutionDispatchStatus = outcome.status === "retrying" ? "failed" : outcome.status;
    const completedAt = now();
    await getDb().update(orchestrationDispatches).set({
      status: fallbackStatus,
      resultJson: JSON.stringify({ workflow, bindingHealth: health, fallback: true, boundedNativeRetryUnavailable: outcome.retryable }),
      lastError: outcome.retryable ? "The safe retry remains operator-controlled because Cloudflare native bindings are unavailable." : "",
      completedAt,
      updatedAt: completedAt,
    }).where(eq(orchestrationDispatches.id, dispatch.id));
    dispatch = (await getDb().query.orchestrationDispatches.findFirst({ where: eq(orchestrationDispatches.id, dispatch.id) }))!;
    await persistOrchestrationDispatchProjection(dispatch);
    await log(workspace.id, businessId, actor, "execution-orchestration-fallback", `v9.36 explicitly used the existing D1 execution path for dispatch ${dispatch.id}; native Queue/Workflow/Coordinator binding set was incomplete.`);
    return { dispatch: orchestrationDispatchView(dispatch), workflow, health, duplicate: false, note: "D1 fallback executed one governed attempt; native resources were not claimed." };
  } catch (error) {
    const message = error instanceof Error ? error.message : "D1 fallback execution failed.";
    const completedAt = now();
    await getDb().update(orchestrationDispatches).set({ status: "failed", lastError: textValue(message, 4_000), completedAt, updatedAt: completedAt }).where(eq(orchestrationDispatches.id, dispatch.id));
    dispatch = (await getDb().query.orchestrationDispatches.findFirst({ where: eq(orchestrationDispatches.id, dispatch.id) }))!;
    await persistOrchestrationDispatchProjection(dispatch);
    throw error;
  }
}

export async function listExecutionWorkflows(ownerEmail: string, businessId: string) {
  const { business } = await businessFor(ownerEmail, businessId);
  await recoverExpiredExecutionLeases(ownerEmail, "workflow-recovery", business.id);
  const rows = await getDb().select().from(executionWorkflows).where(eq(executionWorkflows.businessId, business.id)).orderBy(desc(executionWorkflows.updatedAt));
  return rows.map(executionWorkflowView);
}

export async function recoverExpiredExecutionLeases(ownerEmail: string, actor: string, businessId: string) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const expired = await getDb().select().from(executionWorkflows).where(and(eq(executionWorkflows.businessId, business.id), eq(executionWorkflows.state, "running"), lt(executionWorkflows.leaseExpiresAt, now())));
  const recovered: string[] = [];
  for (const row of expired) {
    const recovery = stateAfterLeaseExpiry({ retrySafety: row.retrySafety as "safe-auto" | "reconcile-required" | "manual", attemptCount: row.attemptCount, maxAttempts: row.maxAttempts });
    assertWorkflowTransition("running", recovery.state);
    const timestamp = now();
    await getDb().update(executionWorkflows).set({
      state: recovery.state,
      waitingReason: recovery.state === "waiting-human" ? recovery.reason : "",
      reconciliationRequired: row.retrySafety === "reconcile-required",
      leaseOwner: "",
      leaseToken: "",
      leaseExpiresAt: null,
      lastError: recovery.reason,
      updatedAt: timestamp,
    }).where(and(eq(executionWorkflows.id, row.id), eq(executionWorkflows.leaseToken, row.leaseToken)));
    await getDb().update(executionAttempts).set({ status: "lease-expired", error: recovery.reason, completedAt: timestamp }).where(and(eq(executionAttempts.workflowId, row.id), eq(executionAttempts.leaseToken, row.leaseToken)));
    const refreshed = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, row.id) });
    if (refreshed) await appendExecutionWorkflowEvent({ workflow: refreshed, actor, eventType: "workflow.lease_expired", fromState: "running", toState: recovery.state, note: recovery.reason, payload: { retrySafety: row.retrySafety, attemptCount: row.attemptCount, maxAttempts: row.maxAttempts } });
    recovered.push(row.id);
  }
  if (recovered.length) await log(workspace.id, businessId, actor, "execution-workflow-lease-recovery", `Recovered ${recovered.length} expired workflow lease(s) without blindly repeating ambiguous external side effects.`);
  return recovered;
}

async function executeWorkflowAdapter(ownerEmail: string, actor: string, row: typeof executionWorkflows.$inferSelect) {
  const input = jsonRecord(row.inputJson);
  const actionSnapshot = jsonRecord(row.actionSnapshotJson);
  const implementation = recordValue(actionSnapshot.implementation);
  const plan = resolveExecutionAdapterPlan(row.connectorId, row.actionType, implementation);
  if (!plan.supported || plan.operation === "manual-handoff") {
    return { status: "waiting-human" as const, output: {}, note: plan.reason };
  }
  const missing = plan.requiredRefs.filter((key) => input[key] === undefined || input[key] === null || input[key] === "");
  if (missing.length) return { status: "waiting-human" as const, output: {}, note: `Missing execution reference(s): ${missing.join(", ")}.` };
  if (plan.operation === "managed-release-prepare") {
    const release = await prepareManagedSiteRelease(ownerEmail, actor, { businessId: row.businessId, websiteRevisionId: String(input.websiteRevisionId || "") });
    return { status: "succeeded" as const, output: { releaseId: release.id, releaseNumber: release.releaseNumber, status: release.status }, note: "Existing managed-site release preparation completed. No public route was changed." };
  }
  if (plan.operation === "managed-release-activate") {
    await activateManagedSiteRelease(ownerEmail, actor, row.businessId, String(input.releaseId || ""));
    return { status: "succeeded" as const, output: { releaseId: String(input.releaseId || ""), activated: true }, note: "Existing governed managed-site activation returned successfully. Independent verification is still required." };
  }
  if (plan.operation === "managed-release-rollback") {
    const rollbackRelease = await rollbackManagedSiteRelease(
      ownerEmail,
      actor,
      row.businessId,
      String(input.targetReleaseId || ""),
      String(input.sourceReleaseId || ""),
    );
    return {
      status: "succeeded" as const,
      output: {
        sourceWorkflowId: String(input.sourceWorkflowId || ""),
        sourceActionId: String(input.sourceActionId || ""),
        sourceReleaseId: String(input.sourceReleaseId || ""),
        targetReleaseId: String(input.targetReleaseId || ""),
        rollbackReleaseId: rollbackRelease.id,
        rollbackRequestedAndApplied: true,
      },
      note: "The exact governed managed-site rollback returned successfully or as an idempotent replay. Independent verification is still required before the source workflow becomes rolled-back.",
    };
  }
  if (plan.operation === "wordpress-draft-publish") {
    await runDeliveryAction(ownerEmail, actor, { businessId: row.businessId, deliveryJobId: String(input.deliveryJobId || ""), action: "publish-draft" });
    const job = await getDb().query.deliveryJobs.findFirst({ where: eq(deliveryJobs.id, String(input.deliveryJobId || "")) });
    return { status: "succeeded" as const, output: { deliveryJobId: job?.id || "", status: job?.status || "", targetUrl: job?.targetUrl || "", externalId: job?.externalId || "" }, note: "Existing approved private WordPress draft path returned successfully. This is execution state, not independent verification." };
  }
  if (plan.operation === "wordpress-content-mutate" || plan.operation === "wordpress-content-rollback") {
    const result = await executeLockedWordPressMutation({
      workspaceId: row.workspaceId,
      businessId: row.businessId,
      implementation: implementation as unknown as LockedWordPressMutation,
    });
    return {
      status: "succeeded" as const,
      output: result as unknown as Record<string, unknown>,
      note: result.idempotent
        ? "The exact approved WordPress postcondition was already present, so Growth OS returned the existing state without another write. Independent verification is still required."
        : plan.operation === "wordpress-content-rollback"
          ? "The governed WordPress restore mutation returned successfully. Independent verification is still required before the source workflow can be finalized rolled-back."
          : "The exact approved WordPress mutation returned successfully. Independent verification is still required; execution response/state reads are not treated as the verification receipt.",
    };
  }
  if (plan.operation === "gbp-post-publish") {
    await runGoogleBusinessProfilePostAction(ownerEmail, actor, { businessId: row.businessId, deliveryJobId: String(input.deliveryJobId || ""), action: "publish" });
    const job = await getDb().query.deliveryJobs.findFirst({ where: eq(deliveryJobs.id, String(input.deliveryJobId || "")) });
    return { status: "succeeded" as const, output: { deliveryJobId: job?.id || "", status: job?.status || "", targetUrl: job?.targetUrl || "", externalId: job?.externalId || "" }, note: "Existing approved Google Business Profile post path returned successfully. Independent verification is still required." };
  }
  if (plan.operation === "gbp-review-reply-publish") {
    await runGoogleBusinessProfileReviewReplyAction(ownerEmail, actor, { businessId: row.businessId, profileReviewId: String(input.profileReviewId || ""), action: "publish" });
    const review = await getDb().query.businessProfileReviews.findFirst({ where: eq(businessProfileReviews.id, String(input.profileReviewId || "")) });
    return { status: "succeeded" as const, output: { profileReviewId: review?.id || "", draftStatus: review?.draftStatus || "", publishedAt: review?.publishedAt || null }, note: "Existing exact approved GBP review-reply path returned successfully. Independent verification is still required." };
  }
  return { status: "waiting-human" as const, output: {}, note: "No executable adapter operation exists for this workflow." };
}

export async function executeWorkflowOnce(ownerEmail: string, actor: string, businessId: string, workflowId: string) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  await recoverExpiredExecutionLeases(ownerEmail, actor, businessId);
  const row = await getDb().query.executionWorkflows.findFirst({ where: and(eq(executionWorkflows.id, workflowId), eq(executionWorkflows.businessId, business.id)) });
  if (!row) throw new Error("Execution workflow not found in this dossier.");
  if (row.state !== "queued") throw new Error(`Only a queued workflow can execute; current state is ${row.state}.`);
  const action = await getDb().query.growthActions.findFirst({ where: eq(growthActions.id, row.actionId) });
  if (!action || action.businessId !== business.id) throw new Error("The protected GrowthAction no longer exists.");
  const currentActionHash = await hashLockedObject(lockedActionContractFromRow(action));
  if (currentActionHash !== row.actionContractHash) {
    await getDb().update(executionWorkflows).set({ state: "waiting-human", waitingReason: "Protected GrowthAction changed after workflow creation. Create a new authorization/workflow instead of executing this stale contract.", updatedAt: now() }).where(eq(executionWorkflows.id, row.id));
    const stale = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, row.id) });
    if (stale) await appendExecutionWorkflowEvent({ workflow: stale, actor, eventType: "workflow.waiting_human", fromState: "queued", toState: "waiting-human", note: stale.waitingReason, payload: { expectedActionHash: row.actionContractHash, currentActionHash } });
    throw new Error("GrowthAction contract changed after authorization. This workflow was moved to waiting-human and cannot execute.");
  }
  const leaseToken = `lease:${crypto.randomUUID()}`;
  const leaseExpiresAt = new Date(Date.now() + 120_000).toISOString();
  const attemptNumber = row.attemptCount + 1;
  assertWorkflowTransition("queued", "running");
  await getDb().update(executionWorkflows).set({ state: "running", attemptCount: attemptNumber, leaseOwner: actor, leaseToken, leaseExpiresAt, startedAt: row.startedAt || now(), waitingReason: "", lastError: "", updatedAt: now() }).where(and(eq(executionWorkflows.id, row.id), eq(executionWorkflows.state, "queued")));
  const claimed = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, row.id) });
  if (!claimed || claimed.leaseToken !== leaseToken || claimed.state !== "running") throw new Error("Another worker already claimed this workflow.");
  const inputHash = await hashLockedObject(jsonRecord(claimed.inputJson));
  await getDb().insert(executionAttempts).values({ id: `attempt:${claimed.id}:${attemptNumber}`, workflowId: claimed.id, workspaceId: workspace.id, businessId, attemptNumber, connectorId: claimed.connectorId, leaseToken, status: "running", inputHash, outputJson: "{}", error: "", startedAt: now(), createdAt: now() });
  await appendExecutionWorkflowEvent({ workflow: claimed, actor, eventType: "workflow.started", fromState: "queued", toState: "running", note: `Lease ${leaseToken.slice(0, 18)}… acquired for attempt ${attemptNumber}. The immutable authorization snapshot will not be recomputed.`, payload: { attemptNumber, leaseExpiresAt, authorizationRunId: claimed.authorizationRunId, authorizationSnapshotHash: claimed.authorizationSnapshotHash } });
  try {
    const result = await executeWorkflowAdapter(ownerEmail, actor, claimed);
    const completedAt = now();
    if (result.status === "waiting-human") {
      assertWorkflowTransition("running", "waiting-human");
      await getDb().update(executionWorkflows).set({ state: "waiting-human", waitingReason: result.note, leaseOwner: "", leaseToken: "", leaseExpiresAt: null, resultJson: JSON.stringify(result.output), updatedAt: completedAt }).where(and(eq(executionWorkflows.id, claimed.id), eq(executionWorkflows.leaseToken, leaseToken)));
      await getDb().update(executionAttempts).set({ status: "waiting-human", outputJson: JSON.stringify(result.output), completedAt }).where(and(eq(executionAttempts.workflowId, claimed.id), eq(executionAttempts.leaseToken, leaseToken)));
      const refreshed = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, claimed.id) });
      if (refreshed) await appendExecutionWorkflowEvent({ workflow: refreshed, actor, eventType: "workflow.waiting_human", fromState: "running", toState: "waiting-human", note: result.note, payload: result.output });
      return refreshed ? executionWorkflowView(refreshed) : null;
    }
    assertWorkflowTransition("running", "succeeded");
    await getDb().update(executionWorkflows).set({ state: "succeeded", resultJson: JSON.stringify(result.output), leaseOwner: "", leaseToken: "", leaseExpiresAt: null, completedAt, updatedAt: completedAt }).where(and(eq(executionWorkflows.id, claimed.id), eq(executionWorkflows.leaseToken, leaseToken)));
    await getDb().update(executionAttempts).set({ status: "succeeded", outputJson: JSON.stringify(result.output), completedAt }).where(and(eq(executionAttempts.workflowId, claimed.id), eq(executionAttempts.leaseToken, leaseToken)));
    const refreshed = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, claimed.id) });
    if (refreshed) await appendExecutionWorkflowEvent({ workflow: refreshed, actor, eventType: "workflow.succeeded", fromState: "running", toState: "succeeded", note: `${result.note} Workflow success is not independent verification.`, payload: result.output });
    try {
      await markProgramCommitmentAwaitingVerificationForWorkflow({ workspaceId: workspace.id, businessId, workflowId: claimed.id, actor });
    } catch {
      // Execution remains authoritative; Program verification state can be reconciled from the durable workflow later.
    }
    await log(workspace.id, businessId, actor, "execution-workflow-succeeded", `Workflow ${claimed.id} execution step returned successfully. Formal verification remains separate.`);
    return refreshed ? executionWorkflowView(refreshed) : null;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Workflow execution failed.";
    const plan = resolveExecutionAdapterPlan(claimed.connectorId, claimed.actionType, recordValue(jsonRecord(claimed.actionSnapshotJson).implementation));
    const timestamp = now();
    const nextState = plan.retrySafety === "reconcile-required"
      ? "waiting-human"
      : failedStateForAttempt({ retrySafety: plan.retrySafety, attemptCount: attemptNumber, maxAttempts: claimed.maxAttempts });
    assertWorkflowTransition("running", nextState);
    await getDb().update(executionWorkflows).set({
      state: nextState,
      waitingReason: nextState === "waiting-human" ? `Connector attempt failed with possible external side-effect ambiguity. Reconcile before retry. ${message}` : "",
      reconciliationRequired: plan.retrySafety === "reconcile-required",
      lastError: message,
      leaseOwner: "",
      leaseToken: "",
      leaseExpiresAt: null,
      deadLetterAt: nextState === "dead-letter" ? timestamp : null,
      updatedAt: timestamp,
    }).where(and(eq(executionWorkflows.id, claimed.id), eq(executionWorkflows.leaseToken, leaseToken)));
    await getDb().update(executionAttempts).set({ status: nextState, error: message, completedAt: timestamp }).where(and(eq(executionAttempts.workflowId, claimed.id), eq(executionAttempts.leaseToken, leaseToken)));
    const refreshed = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, claimed.id) });
    if (refreshed) await appendExecutionWorkflowEvent({ workflow: refreshed, actor, eventType: nextState === "dead-letter" ? "workflow.dead_lettered" : nextState === "waiting-human" ? "workflow.waiting_human" : "workflow.failed", fromState: "running", toState: nextState, note: refreshed.waitingReason || message, payload: { attemptNumber, retrySafety: plan.retrySafety, reconciliationRequired: plan.retrySafety === "reconcile-required" } });
    throw error;
  }
}

export async function updateExecutionWorkflowInput(ownerEmail: string, actor: string, businessId: string, workflowId: string, rawInput: Record<string, unknown>) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const row = await getDb().query.executionWorkflows.findFirst({ where: and(eq(executionWorkflows.id, workflowId), eq(executionWorkflows.businessId, business.id)) });
  if (!row) throw new Error("Execution workflow not found.");
  if (row.state !== "waiting-human") throw new Error("Execution references can only be attached while the workflow is waiting for a human.");
  const input = deriveLockedExecutionInput({
    actionType: row.actionType,
    implementation: recordValue(jsonRecord(row.actionSnapshotJson).implementation),
    callerInput: cleanWorkflowInput(rawInput),
  });
  const plan = resolveExecutionAdapterPlan(row.connectorId, row.actionType, recordValue(jsonRecord(row.actionSnapshotJson).implementation));
  const missing = plan.requiredRefs.filter((key) => input[key] === undefined || input[key] === null || input[key] === "");
  await getDb().update(executionWorkflows).set({ inputJson: JSON.stringify(input), waitingReason: missing.length ? `Still missing execution reference(s): ${missing.join(", ")}.` : row.waitingReason, updatedAt: now() }).where(eq(executionWorkflows.id, row.id));
  await log(workspace.id, businessId, actor, "execution-workflow-input-updated", `Updated non-secret durable execution references for workflow ${row.id}.`);
  return { workflow: executionWorkflowView((await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, row.id) }))!), missingRefs: missing };
}

export async function resumeExecutionWorkflow(ownerEmail: string, actor: string, businessId: string, workflowId: string, options: { reconciled?: boolean; note?: string } = {}) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const row = await getDb().query.executionWorkflows.findFirst({ where: and(eq(executionWorkflows.id, workflowId), eq(executionWorkflows.businessId, business.id)) });
  if (!row) throw new Error("Execution workflow not found.");
  if (!["waiting-human", "failed", "dead-letter"].includes(row.state)) throw new Error(`Workflow ${row.state} cannot be resumed.`);
  if (row.reconciliationRequired && !options.reconciled) throw new Error("Reconcile the external connector state and explicitly confirm reconciliation before retrying this workflow.");
  const plan = resolveExecutionAdapterPlan(row.connectorId, row.actionType, recordValue(jsonRecord(row.actionSnapshotJson).implementation));
  const input = jsonRecord(row.inputJson);
  const missing = plan.requiredRefs.filter((key) => input[key] === undefined || input[key] === null || input[key] === "");
  if (!plan.supported || plan.operation === "manual-handoff") throw new Error("This workflow is a manual handoff and cannot be resumed into connector execution. Complete it manually or cancel it.");
  if (missing.length) throw new Error(`Attach required execution reference(s) first: ${missing.join(", ")}.`);
  if (row.attemptCount >= row.maxAttempts && !options.reconciled) throw new Error("Workflow reached its maximum automatic attempts. Explicit reconciliation is required before reopening it.");
  const fromState = row.state as ExecutionWorkflowState;
  assertWorkflowTransition(fromState, "queued");
  await getDb().update(executionWorkflows).set({ state: "queued", desiredState: "running", reconciliationRequired: false, waitingReason: "", lastError: "", deadLetterAt: null, nextAttemptAt: now(), updatedAt: now() }).where(eq(executionWorkflows.id, row.id));
  const refreshed = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, row.id) });
  if (refreshed) await appendExecutionWorkflowEvent({ workflow: refreshed, actor, eventType: "workflow.queued", fromState, toState: "queued", note: options.note || (options.reconciled ? "Operator confirmed external reconciliation; the same idempotent workflow was re-queued." : "Workflow re-queued under its original immutable authorization snapshot."), payload: { reconciled: Boolean(options.reconciled) } });
  await log(workspace.id, businessId, actor, "execution-workflow-resumed", `Workflow ${row.id} resumed from ${fromState}; original authorization snapshot preserved.`);
  return refreshed ? executionWorkflowView(refreshed) : null;
}

export async function completeManualExecutionWorkflow(ownerEmail: string, actor: string, businessId: string, workflowId: string, note: string) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const row = await getDb().query.executionWorkflows.findFirst({ where: and(eq(executionWorkflows.id, workflowId), eq(executionWorkflows.businessId, business.id)) });
  if (!row) throw new Error("Execution workflow not found.");
  if (row.state !== "waiting-human") throw new Error("Only a waiting-human workflow can be marked manually executed.");
  const cleanNote = textValue(note, 1200);
  if (!cleanNote) throw new Error("Add an operator note describing what was actually performed.");
  assertWorkflowTransition("waiting-human", "succeeded");
  const completedAt = now();
  const result = { executionBasis: "operator-reported", note: cleanNote, actor, completedAt, verificationRequired: true };
  await getDb().update(executionWorkflows).set({ state: "succeeded", resultJson: JSON.stringify(result), waitingReason: "", completedAt, updatedAt: completedAt }).where(eq(executionWorkflows.id, row.id));
  const refreshed = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, row.id) });
  if (refreshed) await appendExecutionWorkflowEvent({ workflow: refreshed, actor, eventType: "workflow.succeeded", fromState: "waiting-human", toState: "succeeded", note: `${cleanNote} This is operator-reported execution only; independent verification is still required.`, payload: result });
  try {
    await markProgramCommitmentAwaitingVerificationForWorkflow({ workspaceId: workspace.id, businessId, workflowId: row.id, actor });
  } catch {
    // Manual execution remains recorded; Program verification state can be reconstructed later.
  }
  await log(workspace.id, businessId, actor, "execution-workflow-manual-complete", `Manual workflow ${row.id} marked executed by operator; verification remains outstanding.`);
  return refreshed ? executionWorkflowView(refreshed) : null;
}

export async function cancelExecutionWorkflow(ownerEmail: string, actor: string, businessId: string, workflowId: string, note = "") {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const row = await getDb().query.executionWorkflows.findFirst({ where: and(eq(executionWorkflows.id, workflowId), eq(executionWorkflows.businessId, business.id)) });
  if (!row) throw new Error("Execution workflow not found.");
  const fromState = row.state as ExecutionWorkflowState;
  if (["succeeded", "rollback-requested", "rolled-back", "cancelled"].includes(fromState)) throw new Error(`Workflow ${fromState} cannot be cancelled.`);
  assertWorkflowTransition(fromState, "cancelled");
  const timestamp = now();
  await getDb().update(executionWorkflows).set({ state: "cancelled", desiredState: "cancelled", leaseOwner: "", leaseToken: "", leaseExpiresAt: null, cancelledAt: timestamp, waitingReason: textValue(note, 1000), updatedAt: timestamp }).where(eq(executionWorkflows.id, row.id));
  const refreshed = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, row.id) });
  if (refreshed) await appendExecutionWorkflowEvent({ workflow: refreshed, actor, eventType: "workflow.cancelled", fromState, toState: "cancelled", note: textValue(note, 1000) || "Workflow cancelled by operator.", payload: {} });
  await log(workspace.id, businessId, actor, "execution-workflow-cancelled", `Workflow ${row.id} cancelled durably.`);
  return refreshed ? executionWorkflowView(refreshed) : null;
}

export async function requestExecutionWorkflowRollback(ownerEmail: string, actor: string, businessId: string, workflowId: string, note = "") {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const row = await getDb().query.executionWorkflows.findFirst({ where: and(eq(executionWorkflows.id, workflowId), eq(executionWorkflows.businessId, business.id)) });
  if (!row) throw new Error("Execution workflow not found.");
  if (row.state !== "succeeded") throw new Error("Rollback intent can only be recorded after an execution step reported success.");
  const action = await getDb().query.growthActions.findFirst({ where: eq(growthActions.id, row.actionId) });
  let actionSnapshot = jsonRecord(row.actionSnapshotJson);
  if (!Object.keys(actionSnapshot).length && action) {
    actionSnapshot = lockedActionContractFromRow(action) as unknown as Record<string, unknown>;
  }
  if (!Object.keys(actionSnapshot).length) throw new Error("The exact protected source action snapshot is unavailable.");
  if (await hashLockedObject(actionSnapshot) !== row.actionContractHash) {
    throw new Error("The stored source action snapshot no longer matches its immutable workflow hash.");
  }
  const implementation = recordValue(actionSnapshot.implementation);
  const rollbackContract = recordValue(actionSnapshot.rollback);
  if (!Boolean(actionSnapshot.reversible)) throw new Error("The protected GrowthAction is not marked reversible.");

  if (
    row.connectorId === "wordpress" &&
    implementation.kind === "wordpress-content-mutation" &&
    String(implementation.mode || "") === "update" &&
    String(rollbackContract.actionType || "") === "website.wordpress.rollback" &&
    String(rollbackContract.connectorId || "") === "wordpress"
  ) {
    const sourceResult = jsonRecord(row.resultJson);
    const resourceType = String(rollbackContract.resourceType || implementation.resourceType || "") === "post" ? "post" : "page";
    const resourceId = String(rollbackContract.resourceId || implementation.resourceId || sourceResult.externalId || "");
    const siteRoot = String(implementation.siteRoot || "");
    const expectedCurrentFingerprint = String(sourceResult.afterFingerprint || "");
    const restoreSnapshot = recordValue(rollbackContract.restoreSnapshot);
    if (!resourceId || !siteRoot || !expectedCurrentFingerprint || !Object.keys(restoreSnapshot).length) {
      throw new Error("The WordPress source workflow is missing its exact resource identity, post-write fingerprint or locked restore snapshot.");
    }
    assertWorkflowTransition("succeeded", "rollback-requested");
    const timestamp = now();
    const rollback = {
      requestedBy: actor,
      requestedAt: timestamp,
      note: textValue(note, 1200),
      originalActionRollback: rollbackContract,
      sourceResourceType: resourceType,
      sourceResourceId: resourceId,
      expectedCurrentFingerprint,
      executionResult: sourceResult,
      boundary: "Intent only. v9.47 creates a separate protected WordPress restore GrowthAction. It needs fresh connector discovery, deterministic policy authorization, hash-bound approval, execution and independent verification.",
    };
    await getDb().update(executionWorkflows).set({ state: "rollback-requested", desiredState: "rollback-requested", rollbackJson: JSON.stringify(rollback), updatedAt: timestamp }).where(eq(executionWorkflows.id, row.id));
    const refreshed = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, row.id) });
    if (refreshed) await appendExecutionWorkflowEvent({ workflow: refreshed, actor, eventType: "workflow.rollback_requested", fromState: "succeeded", toState: "rollback-requested", note: rollback.note || "WordPress rollback intent recorded. No restore has executed yet.", payload: rollback });

    const sourceAction = action || await getDb().query.growthActions.findFirst({ where: eq(growthActions.id, row.actionId) });
    if (!sourceAction) throw new Error("The source GrowthAction no longer exists.");
    const childIdempotencyKey = `wordpress-rollback:${row.id}:${row.actionContractHash}`;
    let child = await getDb().query.growthActions.findFirst({ where: eq(growthActions.idempotencyKey, childIdempotencyKey) });
    if (!child) {
      const digest = await hashLockedObject({ workflowId: row.id, actionHash: row.actionContractHash, resourceType, resourceId, expectedCurrentFingerprint });
      const childId = `act_wp_rollback_${digest.slice(0, 24)}`;
      const childImplementation = {
        schemaVersion: 1,
        kind: "wordpress-content-rollback",
        mode: "rollback",
        canonicalActionType: "website.wordpress.rollback",
        resourceType,
        resourceId,
        siteRoot,
        expectedCurrentFingerprint,
        payload: restoreSnapshot,
        preparedAt: timestamp,
        sourceWorkflowId: row.id,
      };
      const childVerificationPlan = {
        method: "wordpress-rest-exact",
        resourceType,
        resourceId,
        expectedFields: restoreSnapshot,
        publicCheck: String(restoreSnapshot.status || "") === "publish",
        success: "A fresh authenticated WordPress GET matches the exact locked pre-change snapshot; published content also returns a successful public HTTP response.",
        causality: "Rollback verification proves restored implementation state only; it does not erase or attribute later search/business outcomes.",
      };
      await getDb().insert(growthActions).values({
        id: childId,
        workspaceId: sourceAction.workspaceId,
        businessId: sourceAction.businessId,
        opportunityId: sourceAction.opportunityId,
        compilerRunId: sourceAction.compilerRunId,
        actionType: "website.wordpress.rollback",
        target: sourceAction.target,
        objective: "restore-exact-wordpress-prechange-snapshot",
        reason: `Operator requested rollback of source workflow ${row.id}. Growth OS will restore only the exact snapshot locked before that approved WordPress update.`,
        evidenceClaimIdsJson: sourceAction.evidenceClaimIdsJson,
        expectedValueJson: JSON.stringify({ low: 0, high: 0, currency: jsonRecord(sourceAction.costJson).currency || "EUR", period: "one-time", scenarioKind: "rollback", basis: "Rollback restores prior implementation state; no incremental economic uplift is claimed." }),
        confidence: sourceAction.confidence,
        risk: Math.min(0.2, Math.max(0.05, sourceAction.risk)),
        effort: 0.05,
        dependenciesJson: JSON.stringify([`execution.workflow:${row.id}:rollback-requested`]),
        reversible: false,
        rollbackJson: "{}",
        approvalPolicy: "human-approval-required-v9.46",
        executionConnector: "wordpress",
        implementationJson: JSON.stringify(childImplementation),
        costJson: JSON.stringify({ amount: 0, currency: jsonRecord(sourceAction.costJson).currency || "EUR", providerCost: 0, basis: "Restores an already captured WordPress snapshot through the connected REST API." }),
        verificationPlanJson: JSON.stringify(childVerificationPlan),
        measurementPlanJson: "{}",
        idempotencyKey: childIdempotencyKey,
        status: "ready",
        createdAt: timestamp,
        updatedAt: timestamp,
      });
      child = await getDb().query.growthActions.findFirst({ where: eq(growthActions.id, childId) });
    }
    if (!child) throw new Error("The protected WordPress rollback action could not be created.");
    await getDb().update(strategyCompilerRuns).set({ nextBestActionId: child.id, nextBestOpportunityId: child.opportunityId, updatedAt: timestamp }).where(eq(strategyCompilerRuns.id, sourceAction.compilerRunId));
    await log(workspace.id, businessId, actor, "execution-workflow-rollback-requested", `WordPress rollback intent recorded for workflow ${row.id}; protected child action ${child.id} is now the current action and still requires connector refresh, policy authorization and approval.`);
    return {
      workflow: refreshed ? executionWorkflowView(refreshed) : null,
      rollbackAction: { id: child.id, actionType: child.actionType, target: child.target, sourceWorkflowId: row.id, resourceType, resourceId, approvalPolicy: child.approvalPolicy, status: child.status },
      compilerError: "",
    };
  }

  if (
    row.actionType !== "website.release.activate" ||
    implementation.kind !== "managed-site-release-activation" ||
    String(rollbackContract.actionType || "") !== "website.release.rollback" ||
    String(rollbackContract.connectorId || "") !== "growth-os-managed-site" ||
    !String(implementation.releaseId || "") ||
    !String(rollbackContract.targetReleaseId || "")
  ) {
    throw new Error("v9.35 governed rollback currently supports only an exact managed-site activation contract with a locked restore target.");
  }
  assertWorkflowTransition("succeeded", "rollback-requested");
  const timestamp = now();
  const rollback = {
    requestedBy: actor,
    requestedAt: timestamp,
    note: textValue(note, 1200),
    originalActionRollback: rollbackContract,
    sourceReleaseId: String(implementation.releaseId || ""),
    targetReleaseId: String(rollbackContract.targetReleaseId || ""),
    executionResult: jsonRecord(row.resultJson),
    boundary: "Intent only. v9.35 compiles a separate protected rollback GrowthAction that needs its own connector discovery, deterministic authorization, hash-bound approval, execution and independent verification.",
  };
  await getDb().update(executionWorkflows).set({ state: "rollback-requested", desiredState: "rollback-requested", rollbackJson: JSON.stringify(rollback), updatedAt: timestamp }).where(eq(executionWorkflows.id, row.id));
  const refreshed = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, row.id) });
  if (refreshed) await appendExecutionWorkflowEvent({ workflow: refreshed, actor, eventType: "workflow.rollback_requested", fromState: "succeeded", toState: "rollback-requested", note: rollback.note || "Rollback intent recorded. No automatic rollback was executed; a separate protected rollback action must now be authorized.", payload: rollback });
  let rollbackAction: Record<string, unknown> | null = null;
  let compilerError = "";
  try {
    const compiled = await compileNextBestAction(ownerEmail, actor, businessId);
    const next = compiled.bundle.nextBestAction;
    if (
      next?.actionType === "website.release.rollback" &&
      String(recordValue(next.implementation).sourceWorkflowId || "") === row.id
    ) {
      rollbackAction = {
        id: next.id,
        actionType: next.actionType,
        target: next.target,
        sourceWorkflowId: row.id,
        sourceReleaseId: String(implementation.releaseId || ""),
        targetReleaseId: String(rollbackContract.targetReleaseId || ""),
        approvalPolicy: next.approvalPolicy,
        status: next.status,
      };
    }
  } catch (error) {
    compilerError = error instanceof Error ? error.message : "Rollback action compilation failed.";
  }
  await log(workspace.id, businessId, actor, "execution-workflow-rollback-requested", rollbackAction
    ? `Rollback intent recorded for workflow ${row.id}; no automatic rollback was executed. Separate protected action ${String(rollbackAction.id || "")} is ready for connector discovery and authorization.`
    : `Rollback intent recorded for workflow ${row.id}; no automatic rollback was executed.${compilerError ? ` Separate action compilation needs attention: ${compilerError}` : ""}`);
  return {
    workflow: refreshed ? executionWorkflowView(refreshed) : null,
    rollbackAction,
    compilerError,
  };
}

export async function heartbeatExecutionWorkflow(ownerEmail: string, actor: string, businessId: string, workflowId: string, leaseToken: string) {
  const { business } = await businessFor(ownerEmail, businessId);
  const row = await getDb().query.executionWorkflows.findFirst({ where: and(eq(executionWorkflows.id, workflowId), eq(executionWorkflows.businessId, business.id)) });
  if (!row || row.state !== "running" || !leaseToken || row.leaseToken !== leaseToken) throw new Error("Active workflow lease not found.");
  const leaseExpiresAt = new Date(Date.now() + 120_000).toISOString();
  await getDb().update(executionWorkflows).set({ leaseExpiresAt, leaseOwner: actor || row.leaseOwner, updatedAt: now() }).where(and(eq(executionWorkflows.id, row.id), eq(executionWorkflows.leaseToken, leaseToken)));
  return { workflowId: row.id, leaseExpiresAt };
}


function verificationReceiptView(row: typeof verificationReceipts.$inferSelect) {
  return {
    receiptKind: "growth-action-execution-receipt-v1" as const,
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    workflowId: row.workflowId,
    executionAttemptId: row.executionAttemptId,
    actionId: row.actionId,
    actionContractHash: row.actionContractHash,
    authorizationSnapshotHash: row.authorizationSnapshotHash,
    connectorId: row.connectorId,
    verifierType: row.verifierType,
    status: row.status as VerificationReceiptStatus,
    precondition: jsonRecord(row.preconditionJson),
    expectedPostcondition: jsonRecord(row.expectedPostconditionJson),
    observedPostcondition: jsonRecord(row.observedPostconditionJson),
    measurement: jsonRecord(row.measurementJson),
    checks: (() => { try { const value = JSON.parse(row.checksJson) as unknown; return Array.isArray(value) ? value : []; } catch { return []; } })(),
    evidenceClaimIds: jsonIds(row.evidenceClaimIdsJson),
    attemptCount: row.attemptCount,
    lastError: row.lastError,
    note: row.note,
    checkedAt: row.checkedAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listVerificationReceipts(ownerEmail: string, businessId: string) {
  const { business } = await businessFor(ownerEmail, businessId);
  const rows = await getDb().select().from(verificationReceipts).where(eq(verificationReceipts.businessId, business.id)).orderBy(desc(verificationReceipts.updatedAt));
  return rows.map(verificationReceiptView);
}

async function finalizeVerifiedRollbackSource(input: {
  actor: string;
  workspaceId: string;
  businessId: string;
  rollbackWorkflow: typeof executionWorkflows.$inferSelect;
  rollbackActionSnapshot: Record<string, unknown>;
  verificationReceiptId: string;
  rollbackReleaseId: string;
}) {
  if (input.rollbackWorkflow.actionType !== "website.release.rollback") return null;
  const implementation = recordValue(input.rollbackActionSnapshot.implementation);
  if (implementation.kind !== "managed-site-release-rollback") {
    throw new Error("Verified rollback action snapshot has no governed managed-site rollback implementation.");
  }
  const sourceWorkflowId = String(implementation.sourceWorkflowId || "");
  const sourceActionId = String(implementation.sourceActionId || "");
  const sourceActionContractHash = String(implementation.sourceActionContractHash || "");
  const sourceReleaseId = String(implementation.sourceReleaseId || "");
  const targetReleaseId = String(implementation.targetReleaseId || "");
  if (!sourceWorkflowId || !sourceActionId || !sourceReleaseId || !targetReleaseId) {
    throw new Error("Verified rollback action is missing its locked source workflow/action or source/target release identity.");
  }
  const sourceWorkflow = await getDb().query.executionWorkflows.findFirst({
    where: and(
      eq(executionWorkflows.id, sourceWorkflowId),
      eq(executionWorkflows.businessId, input.businessId),
    ),
  });
  if (!sourceWorkflow) throw new Error("The locked source activation workflow no longer exists in this dossier.");
  if (
    sourceWorkflow.actionId !== sourceActionId ||
    sourceWorkflow.actionType !== "website.release.activate" ||
    (sourceActionContractHash && sourceWorkflow.actionContractHash !== sourceActionContractHash)
  ) {
    throw new Error("The source workflow no longer matches the rollback action's immutable activation identity.");
  }
  const sourceSnapshot = jsonRecord(sourceWorkflow.actionSnapshotJson);
  if (!Object.keys(sourceSnapshot).length || await hashLockedObject(sourceSnapshot) !== sourceWorkflow.actionContractHash) {
    throw new Error("The source activation workflow snapshot is unavailable or no longer matches its immutable hash.");
  }
  const sourceImplementation = recordValue(sourceSnapshot.implementation);
  const sourceRollback = recordValue(sourceSnapshot.rollback);
  if (
    sourceImplementation.kind !== "managed-site-release-activation" ||
    String(sourceImplementation.releaseId || "") !== sourceReleaseId ||
    String(sourceRollback.actionType || "") !== "website.release.rollback" ||
    String(sourceRollback.connectorId || "") !== "growth-os-managed-site" ||
    String(sourceRollback.targetReleaseId || "") !== targetReleaseId
  ) {
    throw new Error("The source activation snapshot does not lock the same release and restore target verified by the rollback action.");
  }
  if (sourceWorkflow.state === "rolled-back") return executionWorkflowView(sourceWorkflow);
  const fromState = sourceWorkflow.state as ExecutionWorkflowState;
  if (!["succeeded", "rollback-requested"].includes(fromState)) {
    throw new Error(`Source workflow ${fromState} cannot be finalized as rolled-back.`);
  }
  assertWorkflowTransition(fromState, "rolled-back");
  const timestamp = now();
  const verifiedRollback = {
    ...jsonRecord(sourceWorkflow.rollbackJson),
    verifiedRollback: {
      rollbackWorkflowId: input.rollbackWorkflow.id,
      rollbackActionId: input.rollbackWorkflow.actionId,
      verificationReceiptId: input.verificationReceiptId,
      sourceReleaseId,
      targetReleaseId,
      rollbackReleaseId: input.rollbackReleaseId,
      verifiedAt: timestamp,
    },
  };
  await getDb().update(executionWorkflows).set({
    state: "rolled-back",
    desiredState: "rolled-back",
    rollbackJson: JSON.stringify(verifiedRollback),
    updatedAt: timestamp,
  }).where(and(eq(executionWorkflows.id, sourceWorkflow.id), eq(executionWorkflows.state, fromState)));
  const refreshed = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, sourceWorkflow.id) });
  if (!refreshed || refreshed.state !== "rolled-back") {
    throw new Error("Source workflow state changed while the verified rollback was being finalized.");
  }
  await appendExecutionWorkflowEvent({
    workflow: refreshed,
    actor: input.actor,
    eventType: "workflow.rolled_back",
    fromState,
    toState: "rolled-back",
    note: `Separate rollback workflow ${input.rollbackWorkflow.id} restored the exact target artifact and receipt ${input.verificationReceiptId} independently verified the postcondition.`,
    payload: verifiedRollback.verifiedRollback,
  });
  await log(input.workspaceId, input.businessId, input.actor, "execution-workflow-rolled-back", `Source activation workflow ${sourceWorkflow.id} became terminal ROLLED-BACK only after verified child workflow ${input.rollbackWorkflow.id}.`);
  return executionWorkflowView(refreshed);
}

async function finalizeVerifiedWordPressRollbackSource(input: {
  actor: string;
  workspaceId: string;
  businessId: string;
  rollbackWorkflow: typeof executionWorkflows.$inferSelect;
  rollbackActionSnapshot: Record<string, unknown>;
  verificationReceiptId: string;
}) {
  if (input.rollbackWorkflow.actionType !== "website.wordpress.rollback") return null;
  const implementation = recordValue(input.rollbackActionSnapshot.implementation);
  if (implementation.kind !== "wordpress-content-rollback") throw new Error("Verified WordPress rollback has no governed restore implementation.");
  const sourceWorkflowId = String(implementation.sourceWorkflowId || "");
  const resourceId = String(implementation.resourceId || "");
  const expectedCurrentFingerprint = String(implementation.expectedCurrentFingerprint || "");
  if (!sourceWorkflowId || !resourceId || !expectedCurrentFingerprint) throw new Error("Verified WordPress rollback is missing its source workflow/resource fingerprint identity.");
  const sourceWorkflow = await getDb().query.executionWorkflows.findFirst({ where: and(eq(executionWorkflows.id, sourceWorkflowId), eq(executionWorkflows.businessId, input.businessId)) });
  if (!sourceWorkflow) throw new Error("The source WordPress workflow no longer exists in this dossier.");
  const sourceSnapshot = jsonRecord(sourceWorkflow.actionSnapshotJson);
  if (!Object.keys(sourceSnapshot).length || await hashLockedObject(sourceSnapshot) !== sourceWorkflow.actionContractHash) throw new Error("The source WordPress workflow snapshot no longer matches its immutable contract hash.");
  const sourceImplementation = recordValue(sourceSnapshot.implementation);
  const sourceRollback = recordValue(sourceSnapshot.rollback);
  const sourceResult = jsonRecord(sourceWorkflow.resultJson);
  if (
    sourceWorkflow.connectorId !== "wordpress" ||
    sourceImplementation.kind !== "wordpress-content-mutation" ||
    String(sourceImplementation.mode || "") !== "update" ||
    String(sourceImplementation.resourceId || "") !== resourceId ||
    String(sourceResult.afterFingerprint || "") !== expectedCurrentFingerprint ||
    String(sourceRollback.actionType || "") !== "website.wordpress.rollback"
  ) throw new Error("The source WordPress workflow no longer matches the rollback action's locked resource/post-write state.");
  const expectedRestore = recordValue(sourceRollback.restoreSnapshot);
  const childRestore = recordValue(implementation.payload);
  if (await hashLockedObject(expectedRestore) !== await hashLockedObject(childRestore)) throw new Error("The verified rollback payload does not match the source action's immutable pre-change snapshot.");
  if (sourceWorkflow.state === "rolled-back") return executionWorkflowView(sourceWorkflow);
  const fromState = sourceWorkflow.state as ExecutionWorkflowState;
  if (!["succeeded", "rollback-requested"].includes(fromState)) throw new Error(`Source WordPress workflow ${fromState} cannot be finalized as rolled-back.`);
  assertWorkflowTransition(fromState, "rolled-back");
  const timestamp = now();
  const rollbackState = {
    ...jsonRecord(sourceWorkflow.rollbackJson),
    verifiedRollback: {
      rollbackWorkflowId: input.rollbackWorkflow.id,
      rollbackActionId: input.rollbackWorkflow.actionId,
      verificationReceiptId: input.verificationReceiptId,
      resourceId,
      verifiedAt: timestamp,
    },
  };
  await getDb().update(executionWorkflows).set({ state: "rolled-back", desiredState: "rolled-back", rollbackJson: JSON.stringify(rollbackState), updatedAt: timestamp }).where(and(eq(executionWorkflows.id, sourceWorkflow.id), eq(executionWorkflows.state, fromState)));
  const refreshed = await getDb().query.executionWorkflows.findFirst({ where: eq(executionWorkflows.id, sourceWorkflow.id) });
  if (!refreshed || refreshed.state !== "rolled-back") throw new Error("Source WordPress workflow changed while the verified rollback was being finalized.");
  await appendExecutionWorkflowEvent({ workflow: refreshed, actor: input.actor, eventType: "workflow.rolled_back", fromState, toState: "rolled-back", note: `Separate WordPress rollback workflow ${input.rollbackWorkflow.id} restored the exact locked pre-change snapshot; receipt ${input.verificationReceiptId} verified it independently.`, payload: rollbackState.verifiedRollback });
  await log(input.workspaceId, input.businessId, input.actor, "execution-workflow-rolled-back", `Source WordPress workflow ${sourceWorkflow.id} became terminal ROLLED-BACK only after verified child workflow ${input.rollbackWorkflow.id}.`);
  return executionWorkflowView(refreshed);
}

export async function verifyExecutionWorkflow(ownerEmail: string, actor: string, businessId: string, workflowId: string) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const workflow = await getDb().query.executionWorkflows.findFirst({ where: and(eq(executionWorkflows.id, workflowId), eq(executionWorkflows.businessId, business.id)) });
  if (!workflow) throw new Error("Execution workflow not found in this dossier.");
  if (workflow.state !== "succeeded") throw new Error("Only a workflow whose execution step succeeded can enter formal postcondition verification.");

  const currentAction = await getDb().query.growthActions.findFirst({ where: and(eq(growthActions.id, workflow.actionId), eq(growthActions.businessId, business.id)) });
  const storedSnapshot = jsonRecord(workflow.actionSnapshotJson);
  let actionSnapshot = storedSnapshot;
  if (!Object.keys(actionSnapshot).length) {
    if (!currentAction) throw new Error("The original protected GrowthAction snapshot is unavailable, so this legacy workflow cannot be verified safely.");
    const currentHash = await hashLockedObject(lockedActionContractFromRow(currentAction));
    if (currentHash !== workflow.actionContractHash) throw new Error("The legacy workflow has no stored action snapshot and the current GrowthAction hash changed. Verification is inconclusive until the exact original contract can be recovered.");
    actionSnapshot = lockedActionContractFromRow(currentAction) as unknown as Record<string, unknown>;
  }
  const snapshotHash = await hashLockedObject(actionSnapshot);
  if (snapshotHash !== workflow.actionContractHash) throw new Error("Stored workflow action snapshot does not match the immutable authorized action hash.");

  const verificationPlan = actionSnapshot.verificationPlan && typeof actionSnapshot.verificationPlan === "object" && !Array.isArray(actionSnapshot.verificationPlan)
    ? actionSnapshot.verificationPlan as Record<string, unknown>
    : {};
  const measurementPlan = actionSnapshot.measurementPlan && typeof actionSnapshot.measurementPlan === "object" && !Array.isArray(actionSnapshot.measurementPlan)
    ? actionSnapshot.measurementPlan as Record<string, unknown>
    : {};
  const blueprint = createVerificationBlueprint({
    businessId,
    workflowId: workflow.id,
    actionId: workflow.actionId,
    actionType: workflow.actionType,
    actionContractHash: workflow.actionContractHash,
    authorizationSnapshotHash: workflow.authorizationSnapshotHash,
    connectorId: workflow.connectorId,
    verificationPlan,
    measurementPlan,
  });
  const preconditionIds = Array.isArray(actionSnapshot.evidenceClaimIds) ? actionSnapshot.evidenceClaimIds.map(String).filter(Boolean) : [];
  const preconditionRows = preconditionIds.length
    ? await getDb().select().from(evidenceClaims).where(inArray(evidenceClaims.id, preconditionIds))
    : [];
  const precondition = {
    actionContractHash: workflow.actionContractHash,
    authorizationSnapshotHash: workflow.authorizationSnapshotHash,
    actionEvidence: preconditionRows.map((row) => ({ id: row.id, field: row.field, value: (() => { try { return JSON.parse(row.valueJson); } catch { return row.valueText; } })(), provenance: row.provenance, provider: row.provider, observedAt: row.observedAt, scope: jsonRecord(row.scopeJson) })),
    workflowCompletedAt: workflow.completedAt,
  };
  const latestExecutionAttempt = await getDb().query.executionAttempts.findFirst({
    where: and(eq(executionAttempts.workflowId, workflow.id), eq(executionAttempts.status, "succeeded")),
    orderBy: [desc(executionAttempts.attemptNumber)],
  });
  const existing = await getDb().query.verificationReceipts.findFirst({ where: eq(verificationReceipts.workflowId, workflow.id) });
  const timestamp = now();
  if (!existing) {
    await getDb().insert(verificationReceipts).values({
      id: blueprint.receiptId,
      workspaceId: workspace.id,
      businessId,
      workflowId: workflow.id,
      executionAttemptId: latestExecutionAttempt?.id || "",
      actionId: workflow.actionId,
      actionContractHash: workflow.actionContractHash,
      authorizationSnapshotHash: workflow.authorizationSnapshotHash,
      connectorId: workflow.connectorId,
      verifierType: blueprint.verifierType,
      status: "pending",
      preconditionJson: JSON.stringify(precondition),
      expectedPostconditionJson: JSON.stringify({ ...blueprint.expectedPostcondition, verificationPlan }),
      observedPostconditionJson: "{}",
      measurementJson: JSON.stringify({
        ...scheduleOutcomeMeasurement(
          blueprint.measurementPlan,
          workflow.completedAt || timestamp,
        ),
        boundary: "Outcome/measurement verification is separate from immediate implementation postcondition verification. No causal uplift is claimed by this receipt.",
      }),
      checksJson: "[]",
      evidenceClaimIdsJson: JSON.stringify(preconditionIds),
      attemptCount: 0,
      lastError: "",
      note: "Formal verification created; no result is accepted until an independent verifier observes the postcondition.",
      checkedAt: null,
      createdBy: actor,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    try {
      await appendExecutionWorkflowEvent({
        workflow,
        actor,
        eventType: "verification.requested",
        fromState: "succeeded",
        toState: "succeeded",
        note: `Formal receipt ${blueprint.receiptId} requested a fresh ${blueprint.verifierType} observation. Execution output is not accepted as proof.`,
        payload: { receiptId: blueprint.receiptId, verifierType: blueprint.verifierType },
      });
    } catch {
      // Receipt durability is primary; a missing event remains observable as an outbox/audit gap.
    }
  }
  const receiptBefore = await getDb().query.verificationReceipts.findFirst({ where: eq(verificationReceipts.workflowId, workflow.id) });
  if (!receiptBefore) throw new Error("Verification receipt could not be created.");
  const attemptNumber = receiptBefore.attemptCount + 1;
  const startedAt = now();
  try {
    const observation = await observeVerificationPostcondition({
      workspaceId: workspace.id,
      businessId,
      businessWebsite: business.website,
      workflow: { id: workflow.id, actionType: workflow.actionType, connectorId: workflow.connectorId, input: jsonRecord(workflow.inputJson), result: jsonRecord(workflow.resultJson), startedAt: workflow.startedAt, completedAt: workflow.completedAt },
      action: { target: String(actionSnapshot.target || ""), verificationPlan, implementation: recordValue(actionSnapshot.implementation) },
      verifierType: blueprint.verifierType,
    });
    const evaluation = evaluateVerificationChecks(observation.checks);
    const observationClaimRows = await persistEvidenceClaims({
      workspaceId: workspace.id,
      businessId,
      scanId: `verification-observation:${receiptBefore.id}:${attemptNumber}`,
      claims: [{
        field: "verification.observation",
        value: { verifierType: observation.verifierType, observation: observation.observation, checks: observation.checks, workflowId: workflow.id, actionId: workflow.actionId },
        provenance: observation.provenance,
        qualityState: evaluation.status === "verified" || evaluation.status === "failed" ? "verified" : "supported",
        provider: observation.provider,
        sourceUrl: observation.sourceUrl || "",
        observedAt: observation.observedAt,
        scope: { receiptId: receiptBefore.id, workflowId: workflow.id, actionId: workflow.actionId, attemptNumber, verifierType: observation.verifierType },
        evidenceIds: preconditionIds,
        note: observation.note,
      }],
    });
    const observationEvidenceIds = observationClaimRows.map((row) => row.id);
    const allEvidenceIds = Array.from(new Set([...preconditionIds, ...observationEvidenceIds]));
    const completedAt = now();
    const observationHash = await hashLockedObject({ observation: observation.observation, checks: observation.checks, observedAt: observation.observedAt });
    await getDb().insert(verificationAttempts).values({
      id: `verification-attempt:${receiptBefore.id}:${attemptNumber}`,
      receiptId: receiptBefore.id,
      workflowId: workflow.id,
      workspaceId: workspace.id,
      businessId,
      attemptNumber,
      verifierType: observation.verifierType,
      status: evaluation.status,
      observationHash,
      checksJson: JSON.stringify(observation.checks),
      observationJson: JSON.stringify(observation.observation),
      evidenceClaimIdsJson: JSON.stringify(observationEvidenceIds),
      error: "",
      startedAt,
      completedAt,
      createdAt: completedAt,
    });
    const measurement = { ...jsonRecord(receiptBefore.measurementJson), implementationPostconditionStatus: evaluation.status, checkedAt: completedAt };
    await getDb().update(verificationReceipts).set({
      executionAttemptId: latestExecutionAttempt?.id || receiptBefore.executionAttemptId,
      verifierType: observation.verifierType,
      status: evaluation.status,
      observedPostconditionJson: JSON.stringify(observation.observation),
      measurementJson: JSON.stringify(measurement),
      checksJson: JSON.stringify(observation.checks),
      evidenceClaimIdsJson: JSON.stringify(allEvidenceIds),
      attemptCount: attemptNumber,
      lastError: "",
      note: `${evaluation.note} ${observation.note}`,
      checkedAt: completedAt,
      updatedAt: completedAt,
    }).where(eq(verificationReceipts.id, receiptBefore.id));
    const updated = await getDb().query.verificationReceipts.findFirst({ where: eq(verificationReceipts.id, receiptBefore.id) });
    if (!updated) throw new Error("Verification receipt disappeared after update.");
    const attemptValue = { id: `verification-attempt:${receiptBefore.id}:${attemptNumber}`, receiptId: receiptBefore.id, workflowId: workflow.id, actionId: workflow.actionId, attemptNumber, verifierType: observation.verifierType, status: evaluation.status, checks: observation.checks, observationHash, observedAt: observation.observedAt, completedAt };
    const receiptValue = verificationReceiptView(updated) as unknown as Record<string, unknown>;
    await persistEvidenceClaims({ workspaceId: workspace.id, businessId, scanId: `verification-receipt:${receiptBefore.id}:${attemptNumber}`, claims: verificationEvidenceClaims({ receipt: receiptValue, attempt: attemptValue, sourceEvidenceIds: allEvidenceIds, observedAt: completedAt }) });
    let programVerification: Awaited<ReturnType<typeof reconcileProgramVerificationFromWorkflow>> | null = null;
    let programVerificationError = "";
    try {
      programVerification = await reconcileProgramVerificationFromWorkflow({ workspaceId: workspace.id, businessId, workflowId: workflow.id, actor });
    } catch (error) {
      programVerificationError = error instanceof Error ? error.message : "Program verification reconciliation failed.";
    }
    let sourceWorkflow: Record<string, unknown> | null = null;
    let sourceFinalizationError = "";
    if (evaluation.status === "verified" && ["website.release.rollback", "website.wordpress.rollback"].includes(workflow.actionType)) {
      try {
        sourceWorkflow = workflow.actionType === "website.wordpress.rollback"
          ? await finalizeVerifiedWordPressRollbackSource({
              actor,
              workspaceId: workspace.id,
              businessId,
              rollbackWorkflow: workflow,
              rollbackActionSnapshot: actionSnapshot,
              verificationReceiptId: updated.id,
            })
          : await finalizeVerifiedRollbackSource({
              actor,
              workspaceId: workspace.id,
              businessId,
              rollbackWorkflow: workflow,
              rollbackActionSnapshot: actionSnapshot,
              verificationReceiptId: updated.id,
              rollbackReleaseId: String(jsonRecord(workflow.resultJson).rollbackReleaseId || ""),
            });
      } catch (error) {
        sourceFinalizationError = error instanceof Error ? error.message : "The verified rollback source workflow could not be finalized.";
      }
    }
    let verificationEventError = "";
    try {
      await appendExecutionWorkflowEvent({
        workflow,
        actor,
        eventType: `verification.${evaluation.status}`,
        fromState: "succeeded",
        toState: "succeeded",
        note: `${evaluation.note} ${observation.note}`,
        payload: { receiptId: updated.id, verifierType: observation.verifierType, status: evaluation.status, attemptNumber },
      });
    } catch (error) {
      verificationEventError = error instanceof Error ? error.message : "Verification event emission failed.";
    }
    let followUpAction: Record<string, unknown> | null = null;
    let followUpCompilerError = "";
    const shouldCompileRollback = evaluation.status === "failed" && workflow.actionType === "website.release.activate";
    const shouldAdvanceAfterRollback = evaluation.status === "verified" && ["website.release.rollback", "website.wordpress.rollback"].includes(workflow.actionType) && !sourceFinalizationError;
    if (shouldCompileRollback || shouldAdvanceAfterRollback) {
      try {
        const compiled = await compileNextBestAction(ownerEmail, actor, businessId);
        const next = compiled.bundle.nextBestAction;
        followUpAction = next ? { id: next.id, actionType: next.actionType, target: next.target, status: next.status } : null;
      } catch (error) {
        followUpCompilerError = error instanceof Error ? error.message : "Follow-up action compilation failed.";
      }
    }
    const twin = await rebuildBusinessDigitalTwin({ workspaceId: workspace.id, businessId, business: { name: business.name, website: business.website, phone: business.phone, address: business.address, category: business.category } });
    await log(workspace.id, businessId, actor, `verification-${evaluation.status}`, `Verification receipt ${updated.id} is ${evaluation.status.toUpperCase()} after fresh ${observation.verifierType} observation. Workflow execution output was not used as independent proof.`);
    return {
      receipt: verificationReceiptView(updated),
      evaluation,
      sourceWorkflow,
      sourceFinalizationError,
      followUpAction,
      followUpCompilerError,
      verificationEventError,
      programVerification,
      programVerificationError,
      twinSchemaVersion: twin.schemaVersion,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Independent verification observation failed.";
    const completedAt = now();
    const inconclusiveChecks = [{ id: "verification-observation", label: "Independent postcondition observation completed", state: "unknown", required: true, expected: "fresh independent observation", observed: null, note: message }];
    await getDb().insert(verificationAttempts).values({
      id: `verification-attempt:${receiptBefore.id}:${attemptNumber}`,
      receiptId: receiptBefore.id,
      workflowId: workflow.id,
      workspaceId: workspace.id,
      businessId,
      attemptNumber,
      verifierType: blueprint.verifierType,
      status: "inconclusive",
      observationHash: "",
      checksJson: JSON.stringify(inconclusiveChecks),
      observationJson: "{}",
      evidenceClaimIdsJson: "[]",
      error: message,
      startedAt,
      completedAt,
      createdAt: completedAt,
    });
    await getDb().update(verificationReceipts).set({ status: "inconclusive", observedPostconditionJson: "{}", checksJson: JSON.stringify(inconclusiveChecks), attemptCount: attemptNumber, lastError: message, note: "Independent observation could not be completed. Execution success is not accepted as proof, so the receipt remains inconclusive.", checkedAt: completedAt, updatedAt: completedAt }).where(eq(verificationReceipts.id, receiptBefore.id));
    const updated = await getDb().query.verificationReceipts.findFirst({ where: eq(verificationReceipts.id, receiptBefore.id) });
    if (updated) {
      await persistEvidenceClaims({ workspaceId: workspace.id, businessId, scanId: `verification-receipt:${receiptBefore.id}:${attemptNumber}`, claims: verificationEvidenceClaims({ receipt: verificationReceiptView(updated) as unknown as Record<string, unknown>, attempt: { receiptId: receiptBefore.id, workflowId: workflow.id, actionId: workflow.actionId, attemptNumber, verifierType: blueprint.verifierType, status: "inconclusive", error: message, completedAt }, sourceEvidenceIds: preconditionIds, observedAt: completedAt }) });
      try {
        await reconcileProgramVerificationFromWorkflow({ workspaceId: workspace.id, businessId, workflowId: workflow.id, actor });
      } catch {
        // Source verification remains durable even if the Program projection needs a retry.
      }
      await rebuildBusinessDigitalTwin({ workspaceId: workspace.id, businessId, business: { name: business.name, website: business.website, phone: business.phone, address: business.address, category: business.category } });
    }
    try {
      await appendExecutionWorkflowEvent({ workflow, actor, eventType: "verification.inconclusive", fromState: "succeeded", toState: "succeeded", note: `Independent observation could not prove the postcondition: ${message}`, payload: { receiptId: receiptBefore.id, attemptNumber, error: message } });
    } catch {
      // The durable receipt remains the source of truth if event/outbox emission fails.
    }
    await log(workspace.id, businessId, actor, "verification-inconclusive", `Verification receipt ${receiptBefore.id} remained inconclusive because the independent observation failed: ${message}`);
    return { receipt: updated ? verificationReceiptView(updated) : null, evaluation: { status: "inconclusive", checks: inconclusiveChecks }, twinSchemaVersion: 0 };
  }
}

export async function measureVerificationReceipt(
  ownerEmail: string,
  actor: string,
  businessId: string,
  receiptId = "",
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const receipt = receiptId
    ? await getDb().query.verificationReceipts.findFirst({
        where: and(
          eq(verificationReceipts.id, receiptId),
          eq(verificationReceipts.businessId, business.id),
        ),
      })
    : await getDb().query.verificationReceipts.findFirst({
        where: eq(verificationReceipts.businessId, business.id),
        orderBy: [desc(verificationReceipts.updatedAt)],
      });
  if (!receipt) throw new Error("Verification receipt not found in this dossier.");
  if (receipt.status !== "verified") {
    throw new Error(
      "Verify every immediate implementation postcondition before measuring a later outcome window.",
    );
  }
  const scheduledMeasurement = jsonRecord(receipt.measurementJson);
  if (
    String(scheduledMeasurement.method || "") !==
    "privacy-analytics-window-comparison"
  ) {
    throw new Error("This execution receipt has no supported delayed measurement plan.");
  }
  const baselineWindow = recordValue(scheduledMeasurement.baselineWindow);
  const outcomeWindow = recordValue(scheduledMeasurement.outcomeWindow);
  const windowStart = String(baselineWindow.start || "");
  const windowEnd = String(outcomeWindow.end || "");
  if (!windowStart || !windowEnd) {
    throw new Error("The delayed measurement windows are not locked into this receipt.");
  }
  const rows = await getDb()
    .select({
      eventName: privacyAnalyticsEvents.eventName,
      occurredAt: privacyAnalyticsEvents.occurredAt,
    })
    .from(privacyAnalyticsEvents)
    .where(
      and(
        eq(privacyAnalyticsEvents.businessId, business.id),
        gte(privacyAnalyticsEvents.occurredAt, windowStart),
        lt(privacyAnalyticsEvents.occurredAt, windowEnd),
      ),
    );
  const observedAt = now();
  const measurement = evaluateOutcomeMeasurement({
    scheduledMeasurement,
    events: rows,
    observedAt,
  });
  await getDb()
    .update(verificationReceipts)
    .set({
      measurementJson: JSON.stringify(measurement),
      updatedAt: observedAt,
    })
    .where(eq(verificationReceipts.id, receipt.id));
  const updated = await getDb().query.verificationReceipts.findFirst({
    where: eq(verificationReceipts.id, receipt.id),
  });
  if (!updated) throw new Error("Execution receipt disappeared after measurement.");
  const receiptValue = verificationReceiptView(updated) as unknown as Record<
    string,
    unknown
  >;
  await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId: business.id,
    scanId: `verification-measurement:${receipt.id}:${observedAt}`,
    claims: verificationEvidenceClaims({
      receipt: receiptValue,
      sourceEvidenceIds: jsonIds(updated.evidenceClaimIdsJson),
      observedAt,
    }),
  });
  let programVerification: Awaited<ReturnType<typeof reconcileProgramVerificationMeasurement>> | null = null;
  let programVerificationError = "";
  try {
    programVerification = await reconcileProgramVerificationMeasurement({ workspaceId: workspace.id, businessId: business.id, verificationReceiptId: updated.id, actor });
  } catch (error) {
    programVerificationError = error instanceof Error ? error.message : "Program measurement reconciliation failed.";
  }
  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId: business.id,
    business: {
      name: business.name,
      website: business.website,
      phone: business.phone,
      address: business.address,
      category: business.category,
    },
  });
  const measurementEventType =
    measurement.status === "observed"
      ? "measurement.observed"
      : measurement.status === "insufficient-data"
        ? "measurement.insufficient_data"
        : "measurement.collecting";
  const workflow = await getDb().query.executionWorkflows.findFirst({
    where: and(
      eq(executionWorkflows.id, receipt.workflowId),
      eq(executionWorkflows.businessId, business.id),
    ),
  });
  if (workflow) {
    const workflowState = workflow.state as ExecutionWorkflowState;
    await appendExecutionWorkflowEvent({
      workflow,
      actor,
      eventType: measurementEventType,
      fromState: workflowState,
      toState: workflowState,
      note:
        measurement.status === "collecting"
          ? "The locked outcome window is still collecting; no early conclusion was emitted."
          : "The locked first-party outcome window was evaluated without a causal attribution claim.",
      payload: {
        receiptId: receipt.id,
        measurementStatus: measurement.status,
        observedAt,
        earliestMeasureAt: String(scheduledMeasurement.earliestMeasureAt || ""),
        direction:
          "direction" in measurement
            ? String(measurement.direction || "unknown")
            : "unknown",
      },
    });
  }
  await log(
    workspace.id,
    business.id,
    actor,
    `measurement-${String(measurement.status || "recorded")}`,
    measurement.status === "collecting"
      ? `Execution receipt ${receipt.id} remains in its defined collection window; no early result was reported.`
      : `Execution receipt ${receipt.id} recorded ${measurement.status}. Metric movement is observed-after evidence, not a causal claim.`,
  );
  return {
    receipt: verificationReceiptView(updated),
    measurement,
    programVerification,
    programVerificationError,
    twinSchemaVersion: twin.schemaVersion,
  };
}


function experimentObservationView(row: typeof experimentObservations.$inferSelect): ExperimentObservation & { evidenceClaimIds: string[]; createdAt: string } {
  return {
    schemaVersion: 1,
    engineVersion: "9.37",
    id: row.id,
    experimentId: row.experimentId,
    phase: row.phase as "baseline" | "outcome",
    source: "privacy-analytics",
    metricNames: jsonIds(row.metricNamesJson),
    primaryMetric: row.primaryMetric,
    sampleMetric: row.sampleMetric,
    aggregation: row.aggregation as ExperimentAggregation,
    window: { start: row.windowStart, end: row.windowEnd },
    metricValues: jsonRecord(row.metricValuesJson) as Record<string, number>,
    primaryValue: row.primaryValue,
    sampleSize: row.sampleSize,
    unit: row.unit as "events" | "ratio",
    observationHash: row.observationHash,
    observedAt: row.observedAt,
    boundary: EXPERIMENT_ENGINE_BOUNDARY,
    evidenceClaimIds: jsonIds(row.evidenceClaimIdsJson),
    createdAt: row.createdAt,
  };
}

function experimentBlueprintFromRow(row: typeof growthExperiments.$inferSelect): ExperimentBlueprint {
  return {
    schemaVersion: 1,
    engineVersion: "9.37",
    experimentId: row.id,
    idempotencyKey: row.idempotencyKey,
    experimentHash: row.experimentHash,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    workflowId: row.workflowId,
    actionId: row.actionId,
    verificationReceiptId: row.verificationReceiptId,
    actionContractHash: row.actionContractHash,
    authorizationSnapshotHash: row.authorizationSnapshotHash,
    hypothesis: row.hypothesis,
    metricSource: "privacy-analytics",
    metricNames: jsonIds(row.metricNamesJson),
    primaryMetric: row.primaryMetric,
    sampleMetric: row.sampleMetric,
    aggregation: row.aggregation as ExperimentAggregation,
    goalDirection: row.goalDirection as ExperimentGoalDirection,
    baselineWindow: { start: row.baselineWindowStart, end: row.baselineWindowEnd },
    outcomeWindow: { start: row.outcomeWindowStart, end: row.outcomeWindowEnd },
    decisionRule: jsonRecord(row.decisionRuleJson) as ExperimentDecisionRule,
    causalStrength: "observational-before-after",
    boundary: EXPERIMENT_ENGINE_BOUNDARY,
  };
}

function experimentView(
  row: typeof growthExperiments.$inferSelect,
  observations: Array<typeof experimentObservations.$inferSelect>,
) {
  const blueprint = experimentBlueprintFromRow(row);
  const baselineObservation = observations.find((item) => item.phase === "baseline");
  const outcomeObservation = observations.find((item) => item.phase === "outcome");
  return {
    ...blueprint,
    id: row.id,
    status: row.status,
    outcome: row.outcome,
    result: jsonRecord(row.resultJson),
    overlapWorkflowIds: jsonIds(row.overlapWorkflowIdsJson),
    baselineObservation: baselineObservation ? experimentObservationView(baselineObservation) : null,
    outcomeObservation: outcomeObservation ? experimentObservationView(outcomeObservation) : null,
    createdBy: row.createdBy,
    evaluatedAt: row.evaluatedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    boundary: EXPERIMENT_ENGINE_BOUNDARY,
  };
}

async function lockedExperimentBlueprint(row: typeof growthExperiments.$inferSelect) {
  const stored = experimentBlueprintFromRow(row);
  const rebuilt = await createExperimentBlueprint({
    workspaceId: stored.workspaceId,
    businessId: stored.businessId,
    workflowId: stored.workflowId,
    actionId: stored.actionId,
    verificationReceiptId: stored.verificationReceiptId,
    actionContractHash: stored.actionContractHash,
    authorizationSnapshotHash: stored.authorizationSnapshotHash,
    hypothesis: stored.hypothesis,
    metricNames: stored.metricNames,
    primaryMetric: stored.primaryMetric,
    sampleMetric: stored.sampleMetric,
    aggregation: stored.aggregation,
    goalDirection: stored.goalDirection,
    baselineWindow: stored.baselineWindow,
    outcomeWindow: stored.outcomeWindow,
    decisionRule: stored.decisionRule,
  });
  if (
    rebuilt.experimentId !== row.id ||
    rebuilt.experimentHash !== row.experimentHash ||
    rebuilt.idempotencyKey !== row.idempotencyKey
  ) {
    throw new Error("The stored experiment no longer matches its immutable v9.37 contract hash.");
  }
  return rebuilt;
}

async function collectLockedExperimentObservation(input: {
  experiment: ExperimentBlueprint;
  phase: "baseline" | "outcome";
  workspaceId: string;
  businessId: string;
  sourceEvidenceIds: string[];
  observedAt: string;
}) {
  const existing = await getDb().query.experimentObservations.findFirst({
    where: and(
      eq(experimentObservations.experimentId, input.experiment.experimentId),
      eq(experimentObservations.phase, input.phase),
    ),
  });
  if (existing) return existing;
  const window = input.phase === "baseline"
    ? input.experiment.baselineWindow
    : input.experiment.outcomeWindow;
  const rows = await getDb()
    .select({
      eventName: privacyAnalyticsEvents.eventName,
      occurredAt: privacyAnalyticsEvents.occurredAt,
    })
    .from(privacyAnalyticsEvents)
    .where(
      and(
        eq(privacyAnalyticsEvents.businessId, input.businessId),
        eq(privacyAnalyticsEvents.consentState, "granted"),
        inArray(privacyAnalyticsEvents.eventName, input.experiment.metricNames),
        gte(privacyAnalyticsEvents.occurredAt, window.start),
        lt(privacyAnalyticsEvents.occurredAt, window.end),
      ),
    );
  const observation = await buildExperimentObservation({
    experiment: input.experiment,
    phase: input.phase,
    events: rows,
    observedAt: input.observedAt,
  });
  await getDb().insert(experimentObservations).values({
    id: observation.id,
    experimentId: observation.experimentId,
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    phase: observation.phase,
    source: observation.source,
    metricNamesJson: JSON.stringify(observation.metricNames),
    primaryMetric: observation.primaryMetric,
    sampleMetric: observation.sampleMetric,
    aggregation: observation.aggregation,
    windowStart: observation.window.start,
    windowEnd: observation.window.end,
    metricValuesJson: JSON.stringify(observation.metricValues),
    primaryValue: observation.primaryValue,
    sampleSize: observation.sampleSize,
    unit: observation.unit,
    observationHash: observation.observationHash,
    evidenceClaimIdsJson: JSON.stringify(Array.from(new Set(input.sourceEvidenceIds))),
    observedAt: observation.observedAt,
    createdAt: input.observedAt,
  }).onConflictDoNothing();
  const locked = await getDb().query.experimentObservations.findFirst({
    where: and(
      eq(experimentObservations.experimentId, input.experiment.experimentId),
      eq(experimentObservations.phase, input.phase),
    ),
  });
  if (!locked) throw new Error(`The immutable ${input.phase} experiment observation could not be stored.`);
  return locked;
}

async function persistExperimentProjection(input: {
  workspaceId: string;
  businessId: string;
  row: typeof growthExperiments.$inferSelect;
  observations: Array<typeof experimentObservations.$inferSelect>;
  sourceEvidenceIds: string[];
  observedAt: string;
  business: Omit<typeof businesses.$inferSelect, "discoveryJson" | "identityKey">;
}) {
  const view = experimentView(input.row, input.observations);
  await persistEvidenceClaims({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    scanId: `experiment:${input.row.id}:${input.observedAt}`,
    claims: experimentEvidenceClaims({
      experiment: view as unknown as Record<string, unknown>,
      baselineObservation: view.baselineObservation as unknown as Record<string, unknown> | null,
      outcomeObservation: view.outcomeObservation as unknown as Record<string, unknown> | null,
      sourceEvidenceIds: input.sourceEvidenceIds,
      observedAt: input.observedAt,
    }),
  });
  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    business: {
      name: input.business.name,
      website: input.business.website,
      phone: input.business.phone,
      address: input.business.address,
      category: input.business.category,
    },
  });
  return { view, twin };
}

export async function listGrowthExperiments(ownerEmail: string, businessId: string) {
  const { business } = await businessFor(ownerEmail, businessId);
  const rows = await getDb().select().from(growthExperiments)
    .where(eq(growthExperiments.businessId, business.id))
    .orderBy(desc(growthExperiments.updatedAt));
  const observations = await getDb().select().from(experimentObservations)
    .where(eq(experimentObservations.businessId, business.id));
  return rows.map((row) => experimentView(
    row,
    observations.filter((item) => item.experimentId === row.id),
  ));
}

export async function createGrowthExperiment(
  ownerEmail: string,
  actor: string,
  businessId: string,
  input: {
    receiptId?: string;
    hypothesis?: string;
    sampleMetric?: string;
    aggregation?: ExperimentAggregation;
    goalDirection?: ExperimentGoalDirection;
    decisionRule?: ExperimentDecisionRule;
  },
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const receipt = await getDb().query.verificationReceipts.findFirst({
    where: input.receiptId
      ? and(
          eq(verificationReceipts.id, input.receiptId),
          eq(verificationReceipts.businessId, business.id),
        )
      : eq(verificationReceipts.businessId, business.id),
    orderBy: input.receiptId ? undefined : [desc(verificationReceipts.updatedAt)],
  });
  if (!receipt || receipt.status !== "verified") {
    throw new Error("A VERIFIED independent implementation receipt is required before an experiment can be locked.");
  }
  const workflow = await getDb().query.executionWorkflows.findFirst({
    where: and(
      eq(executionWorkflows.id, receipt.workflowId),
      eq(executionWorkflows.businessId, business.id),
    ),
  });
  if (!workflow || workflow.state !== "succeeded") {
    throw new Error("The verified receipt no longer belongs to a successful durable workflow.");
  }
  if (
    receipt.actionId !== workflow.actionId ||
    receipt.actionContractHash !== workflow.actionContractHash ||
    receipt.authorizationSnapshotHash !== workflow.authorizationSnapshotHash
  ) {
    throw new Error("The receipt, workflow, protected Growth Action and authorization snapshot do not match exactly.");
  }
  const measurement = jsonRecord(receipt.measurementJson);
  if (String(measurement.method || "") !== "privacy-analytics-window-comparison") {
    throw new Error("This verified action has no supported first-party measurement window for a v9.37 experiment.");
  }
  const metricNames = jsonIds(JSON.stringify(measurement.metricNames || []));
  const primaryMetric = String(measurement.primaryMetric || "").trim();
  const baselineWindow = recordValue(measurement.baselineWindow);
  const outcomeWindow = recordValue(measurement.outcomeWindow);
  if (!metricNames.includes(primaryMetric)) {
    throw new Error("The locked measurement plan has no valid primary metric.");
  }
  const blueprint = await createExperimentBlueprint({
    workspaceId: workspace.id,
    businessId: business.id,
    workflowId: workflow.id,
    actionId: workflow.actionId,
    verificationReceiptId: receipt.id,
    actionContractHash: workflow.actionContractHash,
    authorizationSnapshotHash: workflow.authorizationSnapshotHash,
    hypothesis: String(input.hypothesis || ""),
    metricNames,
    primaryMetric,
    sampleMetric: String(input.sampleMetric || ""),
    aggregation: input.aggregation || "rate",
    goalDirection: input.goalDirection || "increase",
    baselineWindow: {
      start: String(baselineWindow.start || ""),
      end: String(baselineWindow.end || ""),
    },
    outcomeWindow: {
      start: String(outcomeWindow.start || ""),
      end: String(outcomeWindow.end || ""),
    },
    decisionRule: input.decisionRule as ExperimentDecisionRule,
  });
  const timestamp = now();
  await getDb().insert(growthExperiments).values({
    id: blueprint.experimentId,
    workspaceId: workspace.id,
    businessId: business.id,
    workflowId: blueprint.workflowId,
    actionId: blueprint.actionId,
    verificationReceiptId: blueprint.verificationReceiptId,
    actionContractHash: blueprint.actionContractHash,
    authorizationSnapshotHash: blueprint.authorizationSnapshotHash,
    hypothesis: blueprint.hypothesis,
    metricSource: blueprint.metricSource,
    metricNamesJson: JSON.stringify(blueprint.metricNames),
    primaryMetric: blueprint.primaryMetric,
    sampleMetric: blueprint.sampleMetric,
    aggregation: blueprint.aggregation,
    goalDirection: blueprint.goalDirection,
    baselineWindowStart: blueprint.baselineWindow.start,
    baselineWindowEnd: blueprint.baselineWindow.end,
    outcomeWindowStart: blueprint.outcomeWindow.start,
    outcomeWindowEnd: blueprint.outcomeWindow.end,
    decisionRuleJson: JSON.stringify(blueprint.decisionRule),
    experimentHash: blueprint.experimentHash,
    idempotencyKey: blueprint.idempotencyKey,
    status: "collecting",
    outcome: "not-evaluated",
    resultJson: "{}",
    createdBy: actor,
    createdAt: timestamp,
    updatedAt: timestamp,
  }).onConflictDoNothing();
  const row = await getDb().query.growthExperiments.findFirst({
    where: eq(growthExperiments.idempotencyKey, blueprint.idempotencyKey),
  });
  if (!row) throw new Error("The immutable experiment contract could not be stored.");
  const lockedBlueprint = await lockedExperimentBlueprint(row);
  const sourceEvidenceIds = jsonIds(receipt.evidenceClaimIdsJson);
  const baseline = await collectLockedExperimentObservation({
    experiment: lockedBlueprint,
    phase: "baseline",
    workspaceId: workspace.id,
    businessId: business.id,
    sourceEvidenceIds,
    observedAt: timestamp,
  });
  await getDb().update(growthExperiments).set({
    baselineObservationId: baseline.id,
    updatedAt: timestamp,
  }).where(eq(growthExperiments.id, row.id));
  const updated = await getDb().query.growthExperiments.findFirst({
    where: eq(growthExperiments.id, row.id),
  });
  if (!updated) throw new Error("Experiment disappeared after baseline locking.");
  const observations = await getDb().select().from(experimentObservations)
    .where(eq(experimentObservations.experimentId, updated.id));
  const projection = await persistExperimentProjection({
    workspaceId: workspace.id,
    businessId: business.id,
    row: updated,
    observations,
    sourceEvidenceIds,
    observedAt: timestamp,
    business,
  });
  try {
    await appendExecutionWorkflowEvent({
      workflow,
      actor,
      eventType: "experiment.created",
      fromState: "succeeded",
      toState: "succeeded",
      note: "A formal observational experiment and separate immutable baseline observation were locked. No causal claim or early outcome was created.",
      payload: { experimentId: updated.id, baselineObservationId: baseline.id, outcomeWindowEnd: updated.outcomeWindowEnd },
    });
    await appendExecutionWorkflowEvent({
      workflow,
      actor,
      eventType: "experiment.baseline_locked",
      fromState: "succeeded",
      toState: "succeeded",
      note: "The aggregated first-party baseline is immutable; raw analytics events were not copied into the experiment record.",
      payload: { experimentId: updated.id, observationId: baseline.id, observationHash: baseline.observationHash },
    });
  } catch {
    // The D1 experiment/observation records remain authoritative if event emission fails.
  }
  await log(workspace.id, business.id, actor, "experiment-created", `Experiment ${updated.id} locked for verified workflow ${workflow.id}; baseline ${baseline.id} is immutable and the result remains collecting.`);
  return {
    experiment: projection.view,
    duplicate: row.createdAt !== timestamp,
    twinSchemaVersion: projection.twin.schemaVersion,
  };
}

export async function evaluateGrowthExperiment(
  ownerEmail: string,
  actor: string,
  businessId: string,
  experimentId = "",
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const row = await getDb().query.growthExperiments.findFirst({
    where: experimentId
      ? and(eq(growthExperiments.id, experimentId), eq(growthExperiments.businessId, business.id))
      : eq(growthExperiments.businessId, business.id),
    orderBy: experimentId ? undefined : [desc(growthExperiments.updatedAt)],
  });
  if (!row) throw new Error("Experiment not found in this business dossier.");
  const experiment = await lockedExperimentBlueprint(row);
  let observations = await getDb().select().from(experimentObservations)
    .where(eq(experimentObservations.experimentId, row.id));
  if (row.status === "evaluated") {
    let learning = null;
    try {
      learning = await recordOutcomeLearningFromExperiment(ownerEmail, actor, business.id, row.id);
    } catch {
      // A historical evaluated experiment remains valid even if its newer learning projection needs operator repair.
    }
    return { experiment: experimentView(row, observations), learning, duplicate: true, twinSchemaVersion: learning?.twinSchemaVersion || 15 };
  }
  const receipt = await getDb().query.verificationReceipts.findFirst({
    where: and(
      eq(verificationReceipts.id, row.verificationReceiptId),
      eq(verificationReceipts.businessId, business.id),
    ),
  });
  const workflow = await getDb().query.executionWorkflows.findFirst({
    where: and(eq(executionWorkflows.id, row.workflowId), eq(executionWorkflows.businessId, business.id)),
  });
  if (
    !receipt || receipt.status !== "verified" || !workflow ||
    receipt.actionId !== row.actionId ||
    receipt.actionContractHash !== row.actionContractHash ||
    receipt.authorizationSnapshotHash !== row.authorizationSnapshotHash
  ) {
    throw new Error("The experiment's exact verified receipt, workflow or immutable hashes are no longer valid.");
  }
  const sourceEvidenceIds = jsonIds(receipt.evidenceClaimIdsJson);
  const observedAt = now();
  let baselineRow = observations.find((item) => item.phase === "baseline") || null;
  if (!baselineRow) {
    baselineRow = await collectLockedExperimentObservation({
      experiment,
      phase: "baseline",
      workspaceId: workspace.id,
      businessId: business.id,
      sourceEvidenceIds,
      observedAt,
    });
  }
  let outcomeRow = observations.find((item) => item.phase === "outcome") || null;
  if (Date.parse(observedAt) >= Date.parse(experiment.outcomeWindow.end) && !outcomeRow) {
    outcomeRow = await collectLockedExperimentObservation({
      experiment,
      phase: "outcome",
      workspaceId: workspace.id,
      businessId: business.id,
      sourceEvidenceIds,
      observedAt,
    });
  }
  const workflowRows = await getDb().select({
    id: executionWorkflows.id,
    state: executionWorkflows.state,
    completedAt: executionWorkflows.completedAt,
  }).from(executionWorkflows).where(eq(executionWorkflows.businessId, business.id));
  const periodStart = Date.parse(experiment.baselineWindow.start);
  const periodEnd = Date.parse(experiment.outcomeWindow.end);
  const overlapWorkflowIds = workflowRows
    .filter((item) => item.id !== experiment.workflowId)
    .filter((item) => ["succeeded", "rollback-requested", "rolled-back"].includes(item.state))
    .filter((item) => {
      const completedAt = Date.parse(String(item.completedAt || ""));
      return Number.isFinite(completedAt) && completedAt >= periodStart && completedAt < periodEnd;
    })
    .map((item) => item.id)
    .sort();
  const evaluation = evaluateExperiment({
    experiment,
    baselineObservation: baselineRow ? experimentObservationView(baselineRow) : null,
    outcomeObservation: outcomeRow ? experimentObservationView(outcomeRow) : null,
    overlapWorkflowIds,
    observedAt,
  });
  await getDb().update(growthExperiments).set({
    baselineObservationId: baselineRow?.id || row.baselineObservationId,
    outcomeObservationId: outcomeRow?.id || row.outcomeObservationId,
    overlapWorkflowIdsJson: JSON.stringify(evaluation.overlapWorkflowIds),
    status: evaluation.status,
    outcome: evaluation.outcome,
    resultJson: JSON.stringify(evaluation),
    evaluatedAt: evaluation.status === "evaluated" ? observedAt : null,
    updatedAt: observedAt,
  }).where(eq(growthExperiments.id, row.id));
  const updated = await getDb().query.growthExperiments.findFirst({
    where: eq(growthExperiments.id, row.id),
  });
  if (!updated) throw new Error("Experiment disappeared after evaluation.");
  observations = await getDb().select().from(experimentObservations)
    .where(eq(experimentObservations.experimentId, row.id));
  const projection = await persistExperimentProjection({
    workspaceId: workspace.id,
    businessId: business.id,
    row: updated,
    observations,
    sourceEvidenceIds,
    observedAt,
    business,
  });
  const eventType = evaluation.status === "collecting"
    ? "experiment.collecting"
    : `experiment.${evaluation.outcome}`;
  try {
    if (evaluation.overlapWorkflowIds.length) {
      await appendExecutionWorkflowEvent({
        workflow,
        actor,
        eventType: "experiment.overlap_detected",
        fromState: workflow.state as ExecutionWorkflowState,
        toState: workflow.state as ExecutionWorkflowState,
        note: "Another completed intervention overlaps the locked comparison period, so naive single-action attribution is blocked.",
        payload: { experimentId: row.id, overlapWorkflowIds: evaluation.overlapWorkflowIds },
      });
    }
    await appendExecutionWorkflowEvent({
      workflow,
      actor,
      eventType,
      fromState: workflow.state as ExecutionWorkflowState,
      toState: workflow.state as ExecutionWorkflowState,
      note: evaluation.reasons.join(" "),
      payload: { experimentId: row.id, status: evaluation.status, outcome: evaluation.outcome, overlapWorkflowIds: evaluation.overlapWorkflowIds },
    });
    if (evaluation.status === "evaluated") {
      await appendExecutionWorkflowEvent({
        workflow,
        actor,
        eventType: "experiment.evaluated",
        fromState: workflow.state as ExecutionWorkflowState,
        toState: workflow.state as ExecutionWorkflowState,
        note: evaluation.attribution,
        payload: { experimentId: row.id, outcome: evaluation.outcome, observedAt },
      });
    }
  } catch {
    // The immutable experiment result remains authoritative if event emission fails.
  }
  await log(workspace.id, business.id, actor, `experiment-${evaluation.outcome}`, `Experiment ${row.id} is ${evaluation.status}; deterministic outcome ${evaluation.outcome}. ${evaluation.attribution}`);
  let learning = null;
  if (evaluation.status === "evaluated") {
    try {
      learning = await recordOutcomeLearningFromExperiment(ownerEmail, actor, business.id, row.id);
    } catch (error) {
      await log(
        workspace.id,
        business.id,
        actor,
        "outcome-learning-projection-failed",
        error instanceof Error ? error.message : "The experiment remained valid but the v9.38 learning projection failed.",
      );
    }
  }
  return {
    experiment: projection.view,
    evaluation,
    learning,
    twinSchemaVersion: learning?.twinSchemaVersion || projection.twin.schemaVersion,
  };
}

function outcomeLearningSettingsView(row: typeof outcomeLearningSettings.$inferSelect | null) {
  return {
    workspaceId: row?.workspaceId || "",
    contributeAnonymizedOutcomes: Boolean(row?.contributeAnonymizedOutcomes),
    updatedBy: row?.updatedBy || "",
    createdAt: row?.createdAt || null,
    updatedAt: row?.updatedAt || null,
    defaultPrivate: !row,
    boundary: "Outcome contribution is disabled by default. Disabling it removes this workspace from the next aggregate rebuild while private business records remain intact.",
  };
}

function outcomeLearningRecordView(row: typeof outcomeLearningRecords.$inferSelect): OutcomeLearningRecord {
  return {
    schemaVersion: 1,
    engineVersion: OUTCOME_LEARNING_VERSION,
    recordId: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    experimentId: row.experimentId,
    experimentHash: row.experimentHash,
    actionId: row.actionId,
    actionContractHash: row.actionContractHash,
    verificationReceiptId: row.verificationReceiptId,
    baselineObservationHash: row.baselineObservationHash,
    outcomeObservationHash: row.outcomeObservationHash,
    outcome: row.outcome as LearningOutcome,
    vertical: row.vertical,
    marketSizeBand: row.marketSizeBand as OutcomeLearningRecord["marketSizeBand"],
    startingStateBand: row.startingStateBand,
    actionType: row.actionType,
    primaryMetric: row.primaryMetric,
    aggregation: row.aggregation as LearningAggregation,
    goalDirection: row.goalDirection as LearningGoalDirection,
    timeHorizonBand: row.timeHorizonBand,
    confidenceBand: row.confidenceBand,
    baselineValue: row.baselineValue,
    outcomeValue: row.outcomeValue,
    absoluteDelta: row.absoluteDelta,
    relativeDelta: row.relativeDelta,
    baselineSampleSize: row.baselineSampleSize,
    outcomeSampleSize: row.outcomeSampleSize,
    minimumSamplePerWindow: row.minimumSamplePerWindow,
    timeHorizonDays: row.timeHorizonDays,
    observationVolumeBand: row.observationVolumeBand,
    learningHash: row.learningHash,
    idempotencyKey: row.idempotencyKey,
    attribution: row.attribution,
    boundary: row.boundary,
    recordedAt: row.recordedAt,
  };
}

async function lockedOutcomeLearningRecord(row: typeof outcomeLearningRecords.$inferSelect) {
  const view = outcomeLearningRecordView(row);
  const { learningHash, ...immutable } = view;
  const currentHash = await sha256(stableOutcomeJson(immutable));
  if (currentHash !== learningHash) {
    throw new Error("The stored Outcome Learning record no longer matches its immutable v9.38 hash.");
  }
  return view;
}

function outcomePatternStatisticView(row: typeof outcomePatternStatistics.$inferSelect): OutcomePatternStatistic {
  return {
    schemaVersion: 1,
    engineVersion: OUTCOME_LEARNING_VERSION,
    patternId: row.id,
    patternHash: row.patternHash,
    vertical: row.vertical,
    marketSizeBand: row.marketSizeBand as OutcomePatternStatistic["marketSizeBand"],
    startingStateBand: row.startingStateBand,
    actionType: row.actionType,
    primaryMetric: row.primaryMetric,
    aggregation: row.aggregation as LearningAggregation,
    goalDirection: row.goalDirection as LearningGoalDirection,
    timeHorizonBand: row.timeHorizonBand,
    confidenceBand: row.confidenceBand,
    sampleCount: row.sampleCount,
    distinctBusinessCount: row.distinctBusinessCount,
    distinctWorkspaceCount: row.distinctWorkspaceCount,
    winnerCount: row.winnerCount,
    neutralCount: row.neutralCount,
    regressionCount: row.regressionCount,
    inconclusiveCount: row.inconclusiveCount,
    conclusiveCount: row.conclusiveCount,
    directionalSampleCount: row.directionalSampleCount,
    observedWinnerRate: row.observedWinnerRate,
    regressionRate: row.regressionRate,
    neutralRate: row.neutralRate,
    inconclusiveRate: row.inconclusiveRate,
    directionalWinnerRate: row.directionalWinnerRate,
    wilsonLowerBound: row.wilsonLowerBound,
    wilsonUpperBound: row.wilsonUpperBound,
    meanAbsoluteDelta: row.meanAbsoluteDelta,
    medianAbsoluteDelta: row.medianAbsoluteDelta,
    meanRelativeDelta: row.meanRelativeDelta,
    medianRelativeDelta: row.medianRelativeDelta,
    eligible: row.eligible,
    eligibilityReasons: jsonIds(row.eligibilityReasonsJson),
    playbookScore: row.playbookScore,
    aggregatedAt: row.aggregatedAt,
    boundary: row.boundary,
  };
}

function playbookRecommendationView(row: typeof playbookRecommendations.$inferSelect) {
  const recommendation = jsonRecord(row.recommendationJson);
  return {
    ...recommendation,
    recommendationId: row.id,
    recommendationHash: row.recommendationHash,
    playbookId: row.playbookId,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    actionId: row.actionId,
    actionContractHash: row.actionContractHash,
    actionType: row.actionType,
    sourcePatternId: row.sourcePatternId,
    sourcePatternHash: row.sourcePatternHash,
    score: row.score,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function rebuildOutcomePatternProjection() {
  const db = getDb();
  const settings = await db.select().from(outcomeLearningSettings);
  const contributingWorkspaceIds = new Set(
    settings.filter((item) => item.contributeAnonymizedOutcomes).map((item) => item.workspaceId),
  );
  const recordRows = await db.select().from(outcomeLearningRecords);
  const optedInRecords: OutcomeLearningRecord[] = [];
  for (const row of recordRows) {
    if (!contributingWorkspaceIds.has(row.workspaceId)) continue;
    optedInRecords.push(await lockedOutcomeLearningRecord(row));
  }
  const timestamp = now();
  const patterns = await aggregateOutcomePatterns(optedInRecords, timestamp);
  const currentIds = new Set(patterns.map((pattern) => pattern.patternId));
  const existing = await db.select().from(outcomePatternStatistics);
  for (const pattern of patterns) {
    await db.insert(outcomePatternStatistics).values({
      id: pattern.patternId,
      patternHash: pattern.patternHash,
      vertical: pattern.vertical,
      marketSizeBand: pattern.marketSizeBand,
      startingStateBand: pattern.startingStateBand,
      actionType: pattern.actionType,
      primaryMetric: pattern.primaryMetric,
      aggregation: pattern.aggregation,
      goalDirection: pattern.goalDirection,
      timeHorizonBand: pattern.timeHorizonBand,
      confidenceBand: pattern.confidenceBand,
      sampleCount: pattern.sampleCount,
      distinctBusinessCount: pattern.distinctBusinessCount,
      distinctWorkspaceCount: pattern.distinctWorkspaceCount,
      winnerCount: pattern.winnerCount,
      neutralCount: pattern.neutralCount,
      regressionCount: pattern.regressionCount,
      inconclusiveCount: pattern.inconclusiveCount,
      conclusiveCount: pattern.conclusiveCount,
      directionalSampleCount: pattern.directionalSampleCount,
      observedWinnerRate: pattern.observedWinnerRate,
      regressionRate: pattern.regressionRate,
      neutralRate: pattern.neutralRate,
      inconclusiveRate: pattern.inconclusiveRate,
      directionalWinnerRate: pattern.directionalWinnerRate,
      wilsonLowerBound: pattern.wilsonLowerBound,
      wilsonUpperBound: pattern.wilsonUpperBound,
      meanAbsoluteDelta: pattern.meanAbsoluteDelta,
      medianAbsoluteDelta: pattern.medianAbsoluteDelta,
      meanRelativeDelta: pattern.meanRelativeDelta,
      medianRelativeDelta: pattern.medianRelativeDelta,
      eligible: pattern.eligible,
      eligibilityReasonsJson: JSON.stringify(pattern.eligibilityReasons),
      playbookScore: pattern.playbookScore,
      boundary: pattern.boundary,
      aggregatedAt: pattern.aggregatedAt,
      updatedAt: timestamp,
    }).onConflictDoUpdate({
      target: outcomePatternStatistics.id,
      set: {
        patternHash: pattern.patternHash,
        sampleCount: pattern.sampleCount,
        distinctBusinessCount: pattern.distinctBusinessCount,
        distinctWorkspaceCount: pattern.distinctWorkspaceCount,
        winnerCount: pattern.winnerCount,
        neutralCount: pattern.neutralCount,
        regressionCount: pattern.regressionCount,
        inconclusiveCount: pattern.inconclusiveCount,
        conclusiveCount: pattern.conclusiveCount,
        directionalSampleCount: pattern.directionalSampleCount,
        observedWinnerRate: pattern.observedWinnerRate,
        regressionRate: pattern.regressionRate,
        neutralRate: pattern.neutralRate,
        inconclusiveRate: pattern.inconclusiveRate,
        directionalWinnerRate: pattern.directionalWinnerRate,
        wilsonLowerBound: pattern.wilsonLowerBound,
        wilsonUpperBound: pattern.wilsonUpperBound,
        meanAbsoluteDelta: pattern.meanAbsoluteDelta,
        medianAbsoluteDelta: pattern.medianAbsoluteDelta,
        meanRelativeDelta: pattern.meanRelativeDelta,
        medianRelativeDelta: pattern.medianRelativeDelta,
        eligible: pattern.eligible,
        eligibilityReasonsJson: JSON.stringify(pattern.eligibilityReasons),
        playbookScore: pattern.playbookScore,
        boundary: pattern.boundary,
        aggregatedAt: pattern.aggregatedAt,
        updatedAt: timestamp,
      },
    });
  }
  for (const row of existing.filter((item) => !currentIds.has(item.id))) {
    await db.update(outcomePatternStatistics).set({
      sampleCount: 0,
      distinctBusinessCount: 0,
      distinctWorkspaceCount: 0,
      winnerCount: 0,
      neutralCount: 0,
      regressionCount: 0,
      inconclusiveCount: 0,
      conclusiveCount: 0,
      directionalSampleCount: 0,
      observedWinnerRate: 0,
      regressionRate: 0,
      neutralRate: 0,
      inconclusiveRate: 0,
      directionalWinnerRate: null,
      wilsonLowerBound: null,
      wilsonUpperBound: null,
      meanAbsoluteDelta: null,
      medianAbsoluteDelta: null,
      meanRelativeDelta: null,
      medianRelativeDelta: null,
      eligible: false,
      eligibilityReasonsJson: JSON.stringify(["No currently opted-in records support this pattern."]),
      playbookScore: 0,
      boundary: OUTCOME_LEARNING_BOUNDARY,
      aggregatedAt: timestamp,
      updatedAt: timestamp,
    }).where(eq(outcomePatternStatistics.id, row.id));
  }
  return patterns;
}

export async function getOutcomeLearningState(ownerEmail: string, businessId: string) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const setting = await getDb().query.outcomeLearningSettings.findFirst({
    where: eq(outcomeLearningSettings.workspaceId, workspace.id),
  });
  const rows = await getDb().select().from(outcomeLearningRecords)
    .where(eq(outcomeLearningRecords.businessId, business.id))
    .orderBy(desc(outcomeLearningRecords.recordedAt));
  const records: OutcomeLearningRecord[] = [];
  for (const row of rows) records.push(await lockedOutcomeLearningRecord(row));
  const allowedVerticals = new Set(records.map((item) => item.vertical));
  const patternRows = await getDb().select().from(outcomePatternStatistics)
    .where(eq(outcomePatternStatistics.eligible, true))
    .orderBy(desc(outcomePatternStatistics.playbookScore));
  const patterns = patternRows
    .map(outcomePatternStatisticView)
    .filter((item) => allowedVerticals.has(item.vertical));
  const recommendationRows = await getDb().select().from(playbookRecommendations)
    .where(eq(playbookRecommendations.businessId, business.id))
    .orderBy(desc(playbookRecommendations.updatedAt));
  return {
    engineVersion: OUTCOME_LEARNING_VERSION,
    policy: outcomeLearningSettingsView(setting || null),
    privateRecords: records,
    eligiblePatterns: patterns,
    recommendations: recommendationRows.map(playbookRecommendationView),
    privacyThresholds: OUTCOME_PATTERN_PRIVACY,
    boundary: OUTCOME_LEARNING_BOUNDARY,
  };
}

export async function getMarketMemoryState(ownerEmail: string, businessId: string) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const db = getDb();
  const [runRows, changeRows, learningRows, patternRows, latestRun] = await Promise.all([
    db.select().from(monitoringRuns).where(eq(monitoringRuns.businessId, business.id)).orderBy(desc(monitoringRuns.updatedAt)),
    db.select().from(monitoringChangeEvents).where(eq(monitoringChangeEvents.businessId, business.id)).orderBy(desc(monitoringChangeEvents.createdAt)),
    db.select().from(outcomeLearningRecords).where(eq(outcomeLearningRecords.businessId, business.id)).orderBy(desc(outcomeLearningRecords.recordedAt)),
    db.select().from(outcomePatternStatistics).where(eq(outcomePatternStatistics.eligible, true)).orderBy(desc(outcomePatternStatistics.playbookScore)),
    db.query.strategyCompilerRuns.findFirst({ where: eq(strategyCompilerRuns.businessId, business.id), orderBy: [desc(strategyCompilerRuns.updatedAt)] }),
  ]);
  const privateLearningRecords: OutcomeLearningRecord[] = [];
  for (const row of learningRows.slice(0, 20)) privateLearningRecords.push(await lockedOutcomeLearningRecord(row));
  const eligiblePatterns = patternRows
    .map(outcomePatternStatisticView)
    .filter((row) => normalizeMarketDimension(row.vertical) === normalizeMarketDimension(business.category));
  const currentAction = latestRun?.nextBestActionId
    ? await db.query.growthActions.findFirst({ where: and(eq(growthActions.id, latestRun.nextBestActionId), eq(growthActions.businessId, business.id)) })
    : null;
  const memory = compileMarketMemory({
    businessId: business.id,
    vertical: business.category,
    monitoringRuns: runRows.map((row) => ({
      id: row.id,
      previousRunId: row.previousRunId,
      status: row.status,
      changeCount: row.changeCount,
      regressionCount: row.regressionCount,
      recoveryCount: row.recoveryCount,
      completedAt: row.completedAt,
      updatedAt: row.updatedAt,
    })),
    monitoringChanges: changeRows.map((row) => ({
      id: row.id,
      runId: row.runId,
      source: row.source,
      field: row.field,
      changeType: row.changeType,
      severity: row.severity,
      invalidatesVerification: row.invalidatesVerification,
      requiresStrategyRecompile: row.requiresStrategyRecompile,
      createdAt: row.createdAt,
    })),
    privateLearningRecords,
    eligiblePatterns,
    currentAction: currentAction ? { id: currentAction.id, actionType: currentAction.actionType } : null,
  });
  return {
    engineVersion: MARKET_MEMORY_VERSION,
    memory,
    contributionPolicy: (await db.query.outcomeLearningSettings.findFirst({ where: eq(outcomeLearningSettings.workspaceId, workspace.id) }))?.contributeAnonymizedOutcomes === true
      ? "opted-in"
      : "private",
    boundary: MARKET_MEMORY_BOUNDARY,
  };
}

export async function refreshMarketMemoryForBusiness(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const state = await getMarketMemoryState(ownerEmail, businessId);
  const evidenceRows = await getDb().select().from(evidenceClaims)
    .where(eq(evidenceClaims.businessId, business.id))
    .orderBy(desc(evidenceClaims.observedAt));
  const sourceEvidenceIds = evidenceRows
    .filter((row) => row.field === "monitoring.run" || row.field === "monitoring.change" || row.field === "learning.record" || row.field === "playbook.recommendation")
    .slice(0, 120)
    .map((row) => row.id);
  const persisted = await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId: business.id,
    scanId: `market-memory:${state.memory.generatedAt}`,
    claims: [marketMemoryEvidenceClaim({ memory: state.memory, evidenceIds: sourceEvidenceIds })],
  });
  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId: business.id,
    business: { name: business.name, website: business.website, phone: business.phone, address: business.address, category: business.category },
  });
  await log(workspace.id, business.id, actor, "market.memory_refreshed", `Market Memory ${MARKET_MEMORY_VERSION} refreshed from ${state.memory.localHistory.runCount} private monitoring run(s), ${state.memory.privateLearning.recordCount} private verified learning record(s), and ${state.memory.categoryMemory.eligiblePatternCount} anonymity-qualified aggregate pattern(s).`);
  await enqueueWebhookEvent({
    workspaceId: workspace.id,
    businessId: business.id,
    eventType: "market.memory_refreshed",
    eventId: `market-memory-refreshed:${business.id}:${state.memory.generatedAt}`,
    createdAt: state.memory.generatedAt,
    data: {
      readiness: state.memory.readiness,
      monitoring_run_count: state.memory.localHistory.runCount,
      private_learning_record_count: state.memory.privateLearning.recordCount,
      eligible_aggregate_pattern_count: state.memory.categoryMemory.eligiblePatternCount,
      current_action_memory_status: state.memory.currentActionMemory.status,
    },
  }).catch(() => null);
  return {
    ...state,
    evidenceClaimCount: persisted.length,
    twinSchemaVersion: twin.schemaVersion,
  };
}

export async function saveOutcomeLearningPolicy(
  ownerEmail: string,
  actor: string,
  businessId: string,
  contributeAnonymizedOutcomes: boolean,
) {
  const { workspace } = await businessFor(ownerEmail, businessId);
  const timestamp = now();
  await getDb().insert(outcomeLearningSettings).values({
    workspaceId: workspace.id,
    contributeAnonymizedOutcomes: Boolean(contributeAnonymizedOutcomes),
    updatedBy: actor,
    createdAt: timestamp,
    updatedAt: timestamp,
  }).onConflictDoUpdate({
    target: outcomeLearningSettings.workspaceId,
    set: {
      contributeAnonymizedOutcomes: Boolean(contributeAnonymizedOutcomes),
      updatedBy: actor,
      updatedAt: timestamp,
    },
  });
  const patterns = await rebuildOutcomePatternProjection();
  await log(
    workspace.id,
    null,
    actor,
    contributeAnonymizedOutcomes ? "outcome.contribution_enabled" : "outcome.contribution_disabled",
    contributeAnonymizedOutcomes
      ? "Workspace explicitly opted into anonymized outcome aggregation. Raw events, business identity and private record ids are excluded from pattern statistics."
      : "Workspace opted out of anonymized outcome aggregation. Private records remain; the aggregate projection was rebuilt without this workspace.",
  );
  const setting = await getDb().query.outcomeLearningSettings.findFirst({
    where: eq(outcomeLearningSettings.workspaceId, workspace.id),
  });
  const memoryRefresh = await refreshMarketMemoryForBusiness(ownerEmail, actor, businessId);
  return {
    policy: outcomeLearningSettingsView(setting || null),
    eligiblePatternCount: patterns.filter((item) => item.eligible).length,
    marketMemoryReadiness: memoryRefresh.memory.readiness,
    boundary: OUTCOME_LEARNING_BOUNDARY,
  };
}

export async function recordOutcomeLearningFromExperiment(
  ownerEmail: string,
  actor: string,
  businessId: string,
  experimentId = "",
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const experimentRow = await getDb().query.growthExperiments.findFirst({
    where: experimentId
      ? and(eq(growthExperiments.id, experimentId), eq(growthExperiments.businessId, business.id))
      : and(eq(growthExperiments.businessId, business.id), eq(growthExperiments.status, "evaluated")),
    orderBy: experimentId ? undefined : [desc(growthExperiments.evaluatedAt)],
  });
  if (!experimentRow || experimentRow.status !== "evaluated") {
    throw new Error("A completed v9.37 experiment is required before Outcome Learning can record anything.");
  }
  const blueprint = await lockedExperimentBlueprint(experimentRow);
  const observationRows = await getDb().select().from(experimentObservations)
    .where(eq(experimentObservations.experimentId, experimentRow.id));
  const baselineRow = observationRows.find((item) => item.phase === "baseline");
  const outcomeRow = observationRows.find((item) => item.phase === "outcome");
  if (!baselineRow || !outcomeRow) throw new Error("Both immutable experiment observations are required for Outcome Learning.");
  const receipt = await getDb().query.verificationReceipts.findFirst({
    where: and(
      eq(verificationReceipts.id, experimentRow.verificationReceiptId),
      eq(verificationReceipts.businessId, business.id),
    ),
  });
  const actionRow = await getDb().query.growthActions.findFirst({
    where: and(eq(growthActions.id, experimentRow.actionId), eq(growthActions.businessId, business.id)),
  });
  if (!receipt || receipt.status !== "verified" || !actionRow) {
    throw new Error("The verified receipt and exact GrowthAction must still exist before a learning record can be created.");
  }
  const actionSnapshot = lockedActionContractFromRow(actionRow);
  const actionContractHash = await hashLockedObject(actionSnapshot);
  if (
    actionContractHash !== experimentRow.actionContractHash ||
    receipt.actionContractHash !== experimentRow.actionContractHash ||
    receipt.actionId !== experimentRow.actionId
  ) {
    throw new Error("Outcome Learning refused a mutated or mismatched action/receipt/experiment chain.");
  }
  const evaluation = jsonRecord(experimentRow.resultJson);
  const recordedAt = experimentRow.evaluatedAt || experimentRow.updatedAt;
  const record = await createOutcomeLearningRecord({
    workspaceId: workspace.id,
    businessId: business.id,
    vertical: business.category,
    marketSizeBand: "unknown",
    experiment: {
      experimentId: blueprint.experimentId,
      experimentHash: blueprint.experimentHash,
      verificationReceiptId: blueprint.verificationReceiptId,
      actionId: blueprint.actionId,
      actionContractHash: blueprint.actionContractHash,
      primaryMetric: blueprint.primaryMetric,
      aggregation: blueprint.aggregation,
      goalDirection: blueprint.goalDirection,
      outcomeWindow: blueprint.outcomeWindow,
      decisionRule: { minimumSamplePerWindow: blueprint.decisionRule.minimumSamplePerWindow },
    },
    evaluation: {
      status: String(evaluation.status || experimentRow.status),
      outcome: String(evaluation.outcome || experimentRow.outcome),
      baselineValue: typeof evaluation.baselineValue === "number" ? evaluation.baselineValue : null,
      outcomeValue: typeof evaluation.outcomeValue === "number" ? evaluation.outcomeValue : null,
      absoluteDelta: typeof evaluation.absoluteDelta === "number" ? evaluation.absoluteDelta : null,
      relativeDelta: typeof evaluation.relativeDelta === "number" ? evaluation.relativeDelta : null,
      baselineSampleSize: Number(evaluation.baselineSampleSize || baselineRow.sampleSize || 0),
      outcomeSampleSize: Number(evaluation.outcomeSampleSize || outcomeRow.sampleSize || 0),
      attribution: String(evaluation.attribution || "Observed after the verified action; causality is not claimed."),
    },
    action: {
      actionType: actionRow.actionType,
      confidence: actionRow.confidence,
    },
    baselineObservationHash: baselineRow.observationHash,
    outcomeObservationHash: outcomeRow.observationHash,
    recordedAt,
  });
  const existing = await getDb().query.outcomeLearningRecords.findFirst({
    where: eq(outcomeLearningRecords.experimentId, record.experimentId),
  });
  if (existing && existing.learningHash !== record.learningHash) {
    throw new Error("An immutable learning record already exists for this experiment with different bytes.");
  }
  await getDb().insert(outcomeLearningRecords).values({
    id: record.recordId,
    workspaceId: record.workspaceId,
    businessId: record.businessId,
    experimentId: record.experimentId,
    experimentHash: record.experimentHash,
    actionId: record.actionId,
    actionContractHash: record.actionContractHash,
    verificationReceiptId: record.verificationReceiptId,
    baselineObservationHash: record.baselineObservationHash,
    outcomeObservationHash: record.outcomeObservationHash,
    outcome: record.outcome,
    vertical: record.vertical,
    marketSizeBand: record.marketSizeBand,
    startingStateBand: record.startingStateBand,
    actionType: record.actionType,
    primaryMetric: record.primaryMetric,
    aggregation: record.aggregation,
    goalDirection: record.goalDirection,
    timeHorizonBand: record.timeHorizonBand,
    confidenceBand: record.confidenceBand,
    baselineValue: record.baselineValue,
    outcomeValue: record.outcomeValue,
    absoluteDelta: record.absoluteDelta,
    relativeDelta: record.relativeDelta,
    baselineSampleSize: record.baselineSampleSize,
    outcomeSampleSize: record.outcomeSampleSize,
    minimumSamplePerWindow: record.minimumSamplePerWindow,
    timeHorizonDays: record.timeHorizonDays,
    observationVolumeBand: record.observationVolumeBand,
    learningHash: record.learningHash,
    idempotencyKey: record.idempotencyKey,
    attribution: record.attribution,
    boundary: record.boundary,
    recordedAt: record.recordedAt,
    createdAt: record.recordedAt,
  }).onConflictDoNothing();
  const lockedRow = await getDb().query.outcomeLearningRecords.findFirst({
    where: eq(outcomeLearningRecords.experimentId, record.experimentId),
  });
  if (!lockedRow) throw new Error("The immutable Outcome Learning record could not be persisted.");
  const lockedRecord = await lockedOutcomeLearningRecord(lockedRow);
  const sourceEvidenceIds = Array.from(new Set([
    ...jsonIds(receipt.evidenceClaimIdsJson),
    ...jsonIds(actionRow.evidenceClaimIdsJson),
    ...jsonIds(baselineRow.evidenceClaimIdsJson),
    ...jsonIds(outcomeRow.evidenceClaimIdsJson),
  ])).sort();
  if (!existing) {
    await persistEvidenceClaims({
      workspaceId: workspace.id,
      businessId: business.id,
      scanId: `learning:${lockedRecord.recordId}:${lockedRecord.learningHash}`,
      claims: outcomeLearningEvidenceClaims({
        record: lockedRecord as unknown as Record<string, unknown>,
        observedAt: lockedRecord.recordedAt,
        evidenceIds: sourceEvidenceIds,
      }),
    });
    const workflow = await getDb().query.executionWorkflows.findFirst({
      where: and(eq(executionWorkflows.id, experimentRow.workflowId), eq(executionWorkflows.businessId, business.id)),
    });
    if (workflow) {
      try {
        await appendExecutionWorkflowEvent({
          workflow,
          actor,
          eventType: "outcome.learning_recorded",
          fromState: workflow.state as ExecutionWorkflowState,
          toState: workflow.state as ExecutionWorkflowState,
          note: "The evaluated experiment became an immutable private learning record. This event does not claim causality.",
          payload: {
            recordId: lockedRecord.recordId,
            experimentId: lockedRecord.experimentId,
            outcome: lockedRecord.outcome,
            learningHash: lockedRecord.learningHash,
          },
        });
      } catch {
        // The immutable D1 learning record remains authoritative if event projection fails.
      }
    }
    await log(workspace.id, business.id, actor, "outcome.learning_recorded", `Experiment ${lockedRecord.experimentId} became private learning record ${lockedRecord.recordId}; outcome ${lockedRecord.outcome}; no causal claim.`);
  }
  const setting = await getDb().query.outcomeLearningSettings.findFirst({
    where: eq(outcomeLearningSettings.workspaceId, workspace.id),
  });
  if (setting?.contributeAnonymizedOutcomes) await rebuildOutcomePatternProjection();
  const memoryRefresh = await refreshMarketMemoryForBusiness(ownerEmail, actor, business.id);
  return {
    record: lockedRecord,
    duplicate: Boolean(existing),
    contributionEnabled: Boolean(setting?.contributeAnonymizedOutcomes),
    twinSchemaVersion: memoryRefresh.twinSchemaVersion,
    marketMemoryReadiness: memoryRefresh.memory.readiness,
    boundary: OUTCOME_LEARNING_BOUNDARY,
  };
}

export async function compileOutcomeBackedPlaybookForBusiness(
  ownerEmail: string,
  actor: string,
  businessId: string,
  actionId = "",
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const latestRun = await getDb().query.strategyCompilerRuns.findFirst({
    where: eq(strategyCompilerRuns.businessId, business.id),
    orderBy: [desc(strategyCompilerRuns.updatedAt)],
  });
  const selectedActionId = actionId || latestRun?.nextBestActionId || "";
  if (!selectedActionId) throw new Error("Compile a current deterministic GrowthAction before requesting a playbook recommendation.");
  const actionRow = await getDb().query.growthActions.findFirst({
    where: and(eq(growthActions.id, selectedActionId), eq(growthActions.businessId, business.id)),
  });
  if (!actionRow) throw new Error("The selected GrowthAction is not available in this business dossier.");
  const actionSnapshot = lockedActionContractFromRow(actionRow);
  const actionContractHash = await hashLockedObject(actionSnapshot);
  const recordRows = await getDb().select().from(outcomeLearningRecords)
    .where(eq(outcomeLearningRecords.businessId, business.id))
    .orderBy(desc(outcomeLearningRecords.recordedAt));
  const contextRow = recordRows.find((item) => item.actionType === actionRow.actionType);
  if (!contextRow) {
    return {
      recommendation: null,
      reason: "No private completed experiment establishes a starting-state/metric context for this exact action type yet.",
      boundary: OUTCOME_LEARNING_BOUNDARY,
    };
  }
  const contextRecord = await lockedOutcomeLearningRecord(contextRow);
  const patternRows = await getDb().select().from(outcomePatternStatistics)
    .where(eq(outcomePatternStatistics.eligible, true));
  const recommendation = await compileOutcomeBackedPlaybook({
    businessId: business.id,
    action: {
      id: actionRow.id,
      actionContractHash,
      actionType: actionRow.actionType,
      objective: actionRow.objective,
      dependencies: jsonIds(actionRow.dependenciesJson),
      evidenceClaimIds: jsonIds(actionRow.evidenceClaimIdsJson),
      verificationPlan: jsonRecord(actionRow.verificationPlanJson),
    },
    context: {
      vertical: contextRecord.vertical,
      marketSizeBand: contextRecord.marketSizeBand,
      startingStateBand: contextRecord.startingStateBand,
      actionType: contextRecord.actionType,
      primaryMetric: contextRecord.primaryMetric,
      aggregation: contextRecord.aggregation,
      goalDirection: contextRecord.goalDirection,
      timeHorizonBand: contextRecord.timeHorizonBand,
      confidenceBand: contextRecord.confidenceBand,
    },
    patterns: patternRows.map(outcomePatternStatisticView),
    createdAt: now(),
  });
  if (!recommendation) {
    return {
      recommendation: null,
      reason: "No anonymity-eligible exact pattern passed the conservative regression and Wilson-lower-bound gates.",
      boundary: OUTCOME_LEARNING_BOUNDARY,
    };
  }
  await getDb().insert(playbookRecommendations).values({
    id: recommendation.recommendationId,
    workspaceId: workspace.id,
    businessId: business.id,
    actionId: recommendation.actionId,
    actionContractHash: recommendation.actionContractHash,
    actionType: recommendation.actionType,
    sourcePatternId: recommendation.sourcePatternId,
    sourcePatternHash: recommendation.sourcePatternHash,
    recommendationHash: recommendation.recommendationHash,
    playbookId: recommendation.playbookId,
    score: recommendation.score,
    status: recommendation.status,
    recommendationJson: JSON.stringify(recommendation),
    createdAt: recommendation.createdAt,
    updatedAt: recommendation.createdAt,
  }).onConflictDoNothing();
  const stored = await getDb().query.playbookRecommendations.findFirst({
    where: eq(playbookRecommendations.recommendationHash, recommendation.recommendationHash),
  });
  if (!stored) throw new Error("The outcome-backed playbook recommendation could not be stored.");
  const view = playbookRecommendationView(stored);
  await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId: business.id,
    scanId: `playbook:${stored.id}:${stored.recommendationHash}`,
    claims: outcomeLearningEvidenceClaims({
      recommendation: view,
      observedAt: stored.updatedAt,
      evidenceIds: Array.from(new Set([
        ...jsonIds(actionRow.evidenceClaimIdsJson),
        ...recommendation.requiredEvidenceIds,
      ])).sort(),
    }),
  });
  const workflow = await getDb().query.executionWorkflows.findFirst({
    where: and(eq(executionWorkflows.actionId, actionRow.id), eq(executionWorkflows.businessId, business.id)),
    orderBy: [desc(executionWorkflows.updatedAt)],
  });
  if (workflow) {
    try {
      await appendExecutionWorkflowEvent({
        workflow,
        actor,
        eventType: "playbook.recommendation_created",
        fromState: workflow.state as ExecutionWorkflowState,
        toState: workflow.state as ExecutionWorkflowState,
        note: "An anonymity-eligible observational pattern produced an advisory playbook. No policy or execution permission changed.",
        payload: {
          recommendationId: stored.id,
          sourcePatternId: stored.sourcePatternId,
          recommendationHash: stored.recommendationHash,
          score: stored.score,
        },
      });
    } catch {
      // The recommendation and evidence projection remain authoritative.
    }
  }
  await log(workspace.id, business.id, actor, "playbook.recommendation_created", `Outcome-backed advisory ${stored.id} matched pattern ${stored.sourcePatternId}; execution permissions were unchanged.`);
  const memoryRefresh = await refreshMarketMemoryForBusiness(ownerEmail, actor, business.id);
  return {
    recommendation: view,
    twinSchemaVersion: memoryRefresh.twinSchemaVersion,
    marketMemoryReadiness: memoryRefresh.memory.readiness,
    boundary: OUTCOME_LEARNING_BOUNDARY,
  };
}

export async function rebuildOutcomeLearningStatistics(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace } = await businessFor(ownerEmail, businessId);
  const patterns = await rebuildOutcomePatternProjection();
  const eligible = patterns.filter((item) => item.eligible);
  await log(workspace.id, null, actor, "outcome.pattern_projection_rebuilt", `Anonymized pattern projection rebuilt. ${eligible.length} pattern(s) met every privacy and directional evidence threshold.`);
  const memoryRefresh = await refreshMarketMemoryForBusiness(ownerEmail, actor, businessId);
  return {
    eligiblePatternCount: eligible.length,
    privacyThresholds: OUTCOME_PATTERN_PRIVACY,
    marketMemoryReadiness: memoryRefresh.memory.readiness,
    boundary: OUTCOME_LEARNING_BOUNDARY,
  };
}


function monitoringProfileView(row: typeof monitoringProfiles.$inferSelect | null) {
  if (!row) return null;
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    enabled: row.enabled,
    cadenceHours: row.cadenceHours,
    sources: (() => { try { return JSON.parse(row.sourcesJson) as string[]; } catch { return []; } })(),
    paidExternalEnabled: row.paidExternalEnabled,
    continuousAutopilotEnabled: row.continuousAutopilotEnabled,
    thresholds: jsonRecord(row.thresholdsJson),
    baselineRunId: row.baselineRunId,
    lastRunAt: row.lastRunAt,
    nextRunAt: row.nextRunAt,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function monitoringRunView(row: typeof monitoringRuns.$inferSelect) {
  return {
    ...row,
    sources: (() => { try { return JSON.parse(row.sourcesJson) as string[]; } catch { return []; } })(),
    refresh: jsonRecord(row.refreshJson),
    snapshot: jsonRecord(row.snapshotJson),
  };
}

function monitoringChangeView(row: typeof monitoringChangeEvents.$inferSelect) {
  const parseUnknown = (value: string) => { try { return JSON.parse(value) as unknown; } catch { return null; } };
  return {
    ...row,
    scope: jsonRecord(row.scopeJson),
    previousValue: parseUnknown(row.previousValueJson),
    currentValue: parseUnknown(row.currentValueJson),
  };
}

async function ensureBusinessMonitoringProfile(input: {
  workspaceId: string;
  businessId: string;
  actor: string;
}) {
  const existing = await getDb().query.monitoringProfiles.findFirst({ where: eq(monitoringProfiles.businessId, input.businessId) });
  if (existing) return existing;
  const profile = defaultMonitoringProfile();
  const timestamp = now();
  const row = {
    id: `monitoring-profile:${input.businessId}`,
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    enabled: profile.enabled,
    cadenceHours: profile.cadenceHours,
    sourcesJson: JSON.stringify(profile.sources),
    paidExternalEnabled: false,
    continuousAutopilotEnabled: profile.continuousAutopilotEnabled,
    thresholdsJson: JSON.stringify(profile.thresholds),
    baselineRunId: "",
    lastRunAt: null,
    nextRunAt: timestamp,
    updatedBy: input.actor,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await getDb().insert(monitoringProfiles).values(row).onConflictDoNothing();
  return (await getDb().query.monitoringProfiles.findFirst({ where: eq(monitoringProfiles.businessId, input.businessId) }))!;
}

function continuousAutopilotRunView(row: typeof continuousAutopilotRuns.$inferSelect) {
  return {
    ...row,
    steps: (() => { try { const value = JSON.parse(row.stepsJson); return Array.isArray(value) ? value : []; } catch { return []; } })(),
    boundary: CONTINUOUS_AUTOPILOT_BOUNDARY,
    engineVersion: CONTINUOUS_AUTOPILOT_VERSION,
  };
}

function monitoringChangeRowAsEngineChange(row: typeof monitoringChangeEvents.$inferSelect): MonitoringChange {
  const parse = (value: string) => { try { return JSON.parse(value) as unknown; } catch { return null; } };
  return {
    id: row.id,
    source: row.source as MonitoringChange["source"],
    pointKey: row.pointKey,
    field: row.field,
    scope: jsonRecord(row.scopeJson),
    changeType: row.changeType as MonitoringChange["changeType"],
    severity: row.severity as MonitoringChange["severity"],
    previousClaimId: row.previousClaimId,
    currentClaimId: row.currentClaimId,
    previousValue: parse(row.previousValueJson),
    currentValue: parse(row.currentValueJson),
    invalidatesVerification: row.invalidatesVerification,
    requiresStrategyRecompile: row.requiresStrategyRecompile,
    requiresPolicyReevaluation: row.requiresPolicyReevaluation,
    note: row.note,
  };
}

async function persistContinuousAutopilotRunEvidence(input: {
  workspaceId: string;
  business: Business;
  row: typeof continuousAutopilotRuns.$inferSelect;
  evidenceIds: string[];
}) {
  const view = continuousAutopilotRunView(input.row);
  await persistEvidenceClaims({
    workspaceId: input.workspaceId,
    businessId: input.business.id,
    scanId: input.row.id,
    claims: [continuousAutopilotEvidenceClaim({
      runId: input.row.id,
      monitoringRunId: input.row.monitoringRunId,
      status: input.row.status,
      decision: input.row.decision,
      priorNextBestActionId: input.row.priorNextBestActionId,
      currentNextBestActionId: input.row.currentNextBestActionId,
      strategyCompilerRunId: input.row.strategyCompilerRunId,
      connectorRunId: input.row.connectorRunId,
      policyRunId: input.row.policyRunId,
      policyDecision: input.row.policyDecision,
      executionDisposition: input.row.executionDisposition,
      workflowId: input.row.workflowId,
      dispatchId: input.row.dispatchId,
      steps: view.steps,
      note: input.row.note,
      observedAt: input.row.updatedAt,
      evidenceIds: input.evidenceIds,
    })],
  });
  return rebuildBusinessDigitalTwin({
    workspaceId: input.workspaceId,
    businessId: input.business.id,
    business: { name: input.business.name, website: input.business.website, phone: input.business.phone, address: input.business.address, category: input.business.category },
  });
}

export async function runContinuousAutopilotForMonitoringRun(
  ownerEmail: string,
  actor: string,
  businessId: string,
  monitoringRunId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const db = getDb();
  const monitoringRun = await db.query.monitoringRuns.findFirst({ where: and(eq(monitoringRuns.id, monitoringRunId), eq(monitoringRuns.businessId, businessId)) });
  if (!monitoringRun || monitoringRun.status !== "completed") throw new Error("Continuous Autopilot requires a completed monitoring run.");
  const existing = await db.query.continuousAutopilotRuns.findFirst({ where: eq(continuousAutopilotRuns.monitoringRunId, monitoringRunId) });
  if (existing) return { run: continuousAutopilotRunView(existing), duplicate: true };
  const profile = await ensureBusinessMonitoringProfile({ workspaceId: workspace.id, businessId, actor });
  const changes = (await db.select().from(monitoringChangeEvents).where(eq(monitoringChangeEvents.runId, monitoringRunId)).orderBy(desc(monitoringChangeEvents.createdAt))).map(monitoringChangeRowAsEngineChange);
  const plan = planContinuousAutopilot({ enabled: Boolean(profile.continuousAutopilotEnabled), changes });
  const priorStrategy = await db.query.strategyCompilerRuns.findFirst({ where: eq(strategyCompilerRuns.businessId, businessId), orderBy: [desc(strategyCompilerRuns.updatedAt)] });
  const autopilotId = `autopilot:${monitoringRunId}`;
  const timestamp = now();
  const steps: Array<Record<string, unknown>> = [{ step: "plan", status: "completed", decision: plan.decision, materialChangeCount: plan.materialChangeIds.length, at: timestamp }];
  await db.insert(continuousAutopilotRuns).values({
    id: autopilotId,
    workspaceId: workspace.id,
    businessId,
    monitoringRunId,
    status: "running",
    decision: plan.decision,
    priorNextBestActionId: priorStrategy?.nextBestActionId || "",
    currentNextBestActionId: priorStrategy?.nextBestActionId || "",
    strategyCompilerRunId: priorStrategy?.id || "",
    connectorRunId: "",
    policyRunId: "",
    policyDecision: "",
    executionDisposition: "not-requested",
    workflowId: "",
    dispatchId: "",
    stepsJson: JSON.stringify(steps),
    note: "Continuous Autopilot reaction started from persisted monitoring evidence.",
    createdBy: actor || "continuous-autopilot",
    createdAt: timestamp,
    updatedAt: timestamp,
  }).onConflictDoNothing();

  const finish = async (patch: Partial<typeof continuousAutopilotRuns.$inferInsert>, eventType: "autopilot.reacted" | "autopilot.approval_required" | "autopilot.dispatched" | "autopilot.blocked") => {
    const completedAt = now();
    await db.update(continuousAutopilotRuns).set({ ...patch, stepsJson: JSON.stringify(steps), updatedAt: completedAt }).where(eq(continuousAutopilotRuns.id, autopilotId));
    const row = await db.query.continuousAutopilotRuns.findFirst({ where: eq(continuousAutopilotRuns.id, autopilotId) });
    if (!row) throw new Error("Continuous Autopilot run could not be finalized.");
    const evidenceIds: string[] = Array.from(new Set<string>(changes.flatMap((change: MonitoringChange) => [change.previousClaimId, change.currentClaimId]).map(String).filter(Boolean)));
    const twin = await persistContinuousAutopilotRunEvidence({ workspaceId: workspace.id, business: business as Business, row, evidenceIds });
    await enqueueWebhookEvent({
      workspaceId: workspace.id,
      businessId,
      eventType,
      eventId: `${eventType}:${autopilotId}`,
      createdAt: completedAt,
      data: { autopilot_run_id: autopilotId, monitoring_run_id: monitoringRunId, decision: row.decision, policy_decision: row.policyDecision, execution_disposition: row.executionDisposition, workflow_id: row.workflowId, dispatch_id: row.dispatchId },
    }).catch(() => null);
    await log(workspace.id, businessId, actor, eventType, row.note);
    return { run: continuousAutopilotRunView(row), duplicate: false, twinSchemaVersion: twin.schemaVersion };
  };

  if (!profile.continuousAutopilotEnabled || plan.decision === "observe-only") {
    steps.push({ step: "react", status: "skipped", reason: "continuous-autopilot-disabled", at: now() });
    return finish({ status: "observed", executionDisposition: "not-requested", note: "Monitoring completed. Continuous Autopilot is disabled, so no strategy, policy or execution state was changed." }, "autopilot.reacted");
  }
  if (plan.decision === "no-material-change") {
    steps.push({ step: "react", status: "skipped", reason: "no-material-change", at: now() });
    return finish({ status: "no-op", executionDisposition: "not-requested", note: "Monitoring found no material change that requires strategy or policy reaction." }, "autopilot.reacted");
  }

  try {
    let strategyCompilerRunId = priorStrategy?.id || "";
    let currentNextBestActionId = priorStrategy?.nextBestActionId || "";
    if (plan.shouldRecompileStrategy) {
      const compiled = await compileNextBestAction(ownerEmail, actor, businessId);
      strategyCompilerRunId = compiled.bundle.runId;
      currentNextBestActionId = compiled.bundle.nextBestAction?.id || "";
      steps.push({ step: "strategy-recompile", status: "completed", compilerRunId: strategyCompilerRunId, nextBestActionId: currentNextBestActionId, at: now() });
    }

    let connectorRunId = "";
    if (plan.shouldRefreshConnectors || plan.shouldReevaluatePolicy) {
      const connectors = await refreshConnectorCapabilityFramework(ownerEmail, actor, businessId);
      connectorRunId = connectors.bundle.runId;
      steps.push({ step: "connector-refresh", status: "completed", connectorRunId, readyMatches: connectors.bundle.counts.directReadyMatches, at: now() });
    }

    let policyRunId = "";
    let policyDecision = "";
    let executionDisposition = "not-requested";
    let workflowId = "";
    let dispatchId = "";
    if (plan.shouldReevaluatePolicy) {
      const policy = await evaluateCurrentActionPolicy(ownerEmail, actor, businessId);
      policyRunId = policy.decision.runId;
      policyDecision = policy.decision.state;
      executionDisposition = executionDispositionFromPolicy({ policyDecision, approvalId: policy.decision.approvalId, autonomyLevel: policy.policy.autonomyLevel });
      steps.push({ step: "policy-evaluate", status: "completed", policyRunId, policyDecision, autonomyLevel: policy.policy.autonomyLevel, executionDisposition, at: now() });

      if (executionDisposition === "dispatch-approved" || executionDisposition === "dispatch-automatic") {
        const queued = await enqueueCurrentActionWorkflow(ownerEmail, actor, businessId, {});
        workflowId = queued.workflow.id;
        steps.push({ step: "workflow-create", status: queued.workflow.state === "queued" ? "completed" : "waiting", workflowId, workflowState: queued.workflow.state, at: now() });
        if (queued.workflow.state === "queued") {
          const dispatched = await dispatchExecutionWorkflow(ownerEmail, actor, businessId, workflowId);
          dispatchId = dispatched.dispatch.id;
          steps.push({ step: "workflow-dispatch", status: "completed", workflowId, dispatchId, dispatchStatus: dispatched.dispatch.status, at: now() });
          return finish({ status: "dispatched", currentNextBestActionId, strategyCompilerRunId, connectorRunId, policyRunId, policyDecision, executionDisposition, workflowId, dispatchId, note: `${executionDisposition === "dispatch-automatic" ? "Safe Autopilot" : "Previously approved action"} dispatched through the existing durable workflow. Verification remains independent and is not assumed complete.` }, "autopilot.dispatched");
        }
        executionDisposition = "manual-only";
      }
    }

    const status = executionDisposition === "await-approval" ? "awaiting-approval" : executionDisposition === "blocked" ? "blocked" : executionDisposition === "manual-only" ? "manual-only" : "planned";
    const eventType = executionDisposition === "await-approval" ? "autopilot.approval_required" : executionDisposition === "blocked" ? "autopilot.blocked" : "autopilot.reacted";
    return finish({ status, currentNextBestActionId, strategyCompilerRunId, connectorRunId, policyRunId, policyDecision, executionDisposition, workflowId, dispatchId, note: executionDisposition === "await-approval" ? "A material change produced a current action, but deterministic policy requires explicit approval before execution." : executionDisposition === "blocked" ? "A material change was processed, but deterministic policy blocked execution." : executionDisposition === "manual-only" ? "A material change was processed, but the current action cannot be safely executed automatically through a ready connector." : "Material monitoring drift was processed and the current plan was refreshed. No executable authorization was requested." }, eventType);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Continuous Autopilot reaction failed.";
    steps.push({ step: "failure", status: "failed", error: message.slice(0, 800), at: now() });
    return finish({ status: "failed", note: `Monitoring evidence remains valid, but Continuous Autopilot reaction failed without bypassing policy: ${message}`.slice(0, 1000) }, "autopilot.blocked");
  }
}

export async function getBusinessMonitoringState(ownerEmail: string, businessId: string) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const profileRow = await ensureBusinessMonitoringProfile({ workspaceId: workspace.id, businessId, actor: ownerEmail });
  const [runs, changes, autopilotRuns] = await Promise.all([
    getDb().select().from(monitoringRuns).where(eq(monitoringRuns.businessId, business.id)).orderBy(desc(monitoringRuns.updatedAt)),
    getDb().select().from(monitoringChangeEvents).where(eq(monitoringChangeEvents.businessId, business.id)).orderBy(desc(monitoringChangeEvents.createdAt)),
    getDb().select().from(continuousAutopilotRuns).where(eq(continuousAutopilotRuns.businessId, business.id)).orderBy(desc(continuousAutopilotRuns.updatedAt)),
  ]);
  return {
    profile: monitoringProfileView(profileRow),
    runs: runs.slice(0, 20).map(monitoringRunView),
    changes: changes.slice(0, 100).map(monitoringChangeView),
    autopilotRuns: autopilotRuns.slice(0, 20).map(continuousAutopilotRunView),
  };
}

export async function saveBusinessMonitoringProfile(
  ownerEmail: string,
  actor: string,
  businessId: string,
  profileInput: Partial<MonitoringProfile>,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const current = await ensureBusinessMonitoringProfile({ workspaceId: workspace.id, businessId, actor });
  const currentProfile = normalizeMonitoringProfile({
    enabled: current.enabled,
    cadenceHours: current.cadenceHours,
    sources: (() => { try { return JSON.parse(current.sourcesJson); } catch { return undefined; } })(),
    continuousAutopilotEnabled: current.continuousAutopilotEnabled,
    thresholds: jsonRecord(current.thresholdsJson) as MonitoringProfile["thresholds"],
  });
  const profile = normalizeMonitoringProfile({ ...currentProfile, ...profileInput, paidExternalEnabled: false });
  const timestamp = now();
  const nextRunAt = current.lastRunAt
    ? new Date(Date.parse(current.lastRunAt) + profile.cadenceHours * 3_600_000).toISOString()
    : timestamp;
  await getDb().update(monitoringProfiles).set({
    enabled: profile.enabled,
    cadenceHours: profile.cadenceHours,
    sourcesJson: JSON.stringify(profile.sources),
    paidExternalEnabled: false,
    continuousAutopilotEnabled: profile.continuousAutopilotEnabled,
    thresholdsJson: JSON.stringify(profile.thresholds),
    nextRunAt,
    updatedBy: actor,
    updatedAt: timestamp,
  }).where(eq(monitoringProfiles.id, current.id));
  const profileClaims = await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId,
    scanId: `monitoring-profile:${current.id}:${timestamp}`,
    claims: [monitoringProfileEvidenceClaim({ profileId: current.id, profile, nextRunAt, observedAt: timestamp, provenance: "owner-reported" })],
  });
  await rebuildBusinessDigitalTwin({ workspaceId: workspace.id, businessId, business: { name: business.name, website: business.website, phone: business.phone, address: business.address, category: business.category } });
  await log(workspace.id, business.id, actor, "monitoring-profile-updated", `Monitoring v9.57 profile updated: ${profile.sources.join(", ")} every ${profile.cadenceHours} hour(s). Continuous Autopilot is ${profile.continuousAutopilotEnabled ? "enabled" : "disabled"}; paid external provider refresh remains disabled. ${profileClaims.length} canonical profile claim persisted.`);
  const updated = await getDb().query.monitoringProfiles.findFirst({ where: eq(monitoringProfiles.id, current.id) });
  return monitoringProfileView(updated || current);
}

export async function runBusinessMonitoringCycleIfDue(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace } = await businessFor(ownerEmail, businessId);
  const profile = await ensureBusinessMonitoringProfile({ workspaceId: workspace.id, businessId, actor });
  if (!profile.enabled) return { due: false, skipped: true, reason: "monitoring-disabled", nextRunAt: profile.nextRunAt };
  if (profile.nextRunAt && Date.parse(profile.nextRunAt) > Date.now()) {
    return { due: false, skipped: true, reason: "not-due", nextRunAt: profile.nextRunAt };
  }
  return { due: true, skipped: false, result: await runBusinessMonitoringCycle(ownerEmail, actor, businessId) };
}

export async function runBusinessMonitoringCycle(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const profileRow = await ensureBusinessMonitoringProfile({ workspaceId: workspace.id, businessId, actor });
  const profile = normalizeMonitoringProfile({
    enabled: profileRow.enabled,
    cadenceHours: profileRow.cadenceHours,
    sources: (() => { try { return JSON.parse(profileRow.sourcesJson); } catch { return undefined; } })(),
    continuousAutopilotEnabled: profileRow.continuousAutopilotEnabled,
    thresholds: jsonRecord(profileRow.thresholdsJson) as MonitoringProfile["thresholds"],
  });
  if (!profile.enabled) throw new Error("Monitoring is disabled for this business. Enable the monitoring profile before running a cycle.");

  const startedAt = now();
  const runId = `monitoring:${businessId}:${crypto.randomUUID()}`;
  const activeRun = await getDb().query.monitoringRuns.findFirst({
    where: and(eq(monitoringRuns.businessId, businessId), eq(monitoringRuns.status, "running")),
    orderBy: [desc(monitoringRuns.startedAt)],
  });
  if (activeRun) {
    const activeStartedAt = Date.parse(activeRun.startedAt);
    const stale = !Number.isFinite(activeStartedAt) || Date.now() - activeStartedAt > 2 * 60 * 60 * 1000;
    if (!stale) {
      throw new Error(`Monitoring run ${activeRun.id} is already active for this business.`);
    }
    await getDb().update(monitoringRuns).set({
      status: "failed",
      note: "A stale monitoring run was closed before a replacement run acquired the business lock.",
      completedAt: startedAt,
      updatedAt: startedAt,
    }).where(eq(monitoringRuns.id, activeRun.id));
  }
  const previousRun = await getDb().query.monitoringRuns.findFirst({
    where: and(eq(monitoringRuns.businessId, businessId), eq(monitoringRuns.status, "completed")),
    orderBy: [desc(monitoringRuns.completedAt)],
  });
  let previousSnapshot: MonitoringSnapshot | null = null;
  if (previousRun?.snapshotJson) {
    try { previousSnapshot = JSON.parse(previousRun.snapshotJson) as MonitoringSnapshot; } catch { previousSnapshot = null; }
  }
  const refresh: Record<string, unknown> = {};
  const freshAfterBySource: Partial<Record<import("./monitoring-engine").MonitoringSource, string>> = {};
  let websiteScanId = "";

  try {
    await getDb().insert(monitoringRuns).values({
      id: runId,
      workspaceId: workspace.id,
      businessId,
      profileId: profileRow.id,
      status: "running",
      previousRunId: previousRun?.id || "",
      sourcesJson: JSON.stringify(profile.sources),
      refreshJson: "{}",
      snapshotHash: "",
      snapshotJson: "{}",
      pointCount: 0,
      changeCount: 0,
      regressionCount: 0,
      recoveryCount: 0,
      criticalCount: 0,
      highCount: 0,
      requiresStrategyRecompile: false,
      requiresPolicyReevaluation: false,
      verificationRegressed: false,
      note: "Monitoring refresh started. No drift conclusion exists until fresh source observations complete.",
      startedAt,
      completedAt: null,
      createdAt: startedAt,
      updatedAt: startedAt,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Monitoring lock acquisition failed.";
    if (/monitoring_run_active_business_idx|unique constraint/i.test(message)) {
      throw new Error("Another monitoring run acquired the business lock. Wait for it to finish before retrying.");
    }
    throw error;
  }

  try {

  const refreshSource = async (source: import("./monitoring-engine").MonitoringSource, work: () => Promise<Record<string, unknown>>) => {
    try {
      const result = await work();
      refresh[source] = { status: "ok", ...result };
      freshAfterBySource[source] = startedAt;
    } catch (error) {
      refresh[source] = { status: "error", error: error instanceof Error ? error.message : `Failed to refresh ${source}.` };
    }
  };

  if (profile.sources.includes("website")) {
    if (!business.website) refresh.website = { status: "skipped", reason: "No confirmed business website." };
    else await refreshSource("website", async () => {
      const result = await syncSurgicalWebsiteEvidence(ownerEmail, actor, { businessId });
      websiteScanId = result.scanId;
      return { scanId: result.scanId, claimCount: result.claimCount, pagesObserved: result.audit.evidence.preflight.checkedPageCount };
    });
  }

  if (profile.sources.includes("entity")) {
    if (!business.website) refresh.entity = { status: "skipped", reason: "No confirmed business website for website ↔ Maps ↔ schema entity comparison." };
    else if (websiteScanId) {
      await refreshSource("entity", async () => {
        const generatedAt = now();
        const entityRunId = `entity-consistency:${businessId}:${generatedAt}`;
        const bundle = await buildEntityConsistencyForBusiness({ businessId, runId: entityRunId, websiteScanId, generatedAt });
        const persisted = await persistEvidenceClaims({ workspaceId: workspace.id, businessId, scanId: entityRunId, claims: entityConsistencyClaims(bundle) });
        return { runId: entityRunId, claimCount: persisted.length, counts: bundle.counts, reusedWebsiteScanId: websiteScanId };
      });
    } else {
      await refreshSource("entity", async () => {
        const result = await syncEntityConsistencyEvidence(ownerEmail, actor, businessId);
        return { runId: result.canonicalEvidence.runId, claimCount: result.canonicalEvidence.claimCount, counts: result.bundle.counts };
      });
    }
  }

  if (profile.sources.includes("connectors")) {
    await refreshSource("connectors", async () => {
      const result = await refreshConnectorCapabilityFramework(ownerEmail, actor, businessId);
      return { runId: result.bundle.runId, connectorCount: result.bundle.connectors.length, actionMatchCount: result.bundle.actionMatches.length };
    });
  }

  if (profile.sources.includes("verification")) {
    const before = await canonicalEvidenceForBusiness(businessId);
    const twin = before.twin && typeof before.twin === "object" ? before.twin as Record<string, unknown> : {};
    const execution = twin.execution && typeof twin.execution === "object" && !Array.isArray(twin.execution) ? twin.execution as Record<string, unknown> : {};
    const workflowId = String(execution.workflowId || "");
    const state = String(execution.state || "");
    if (!workflowId || state !== "succeeded") {
      refresh.verification = { status: "skipped", reason: "No current successful workflow requires postcondition re-verification." };
    } else {
      await refreshSource("verification", async () => {
        const result = await verifyExecutionWorkflow(ownerEmail, actor, businessId, workflowId);
        return { workflowId, receiptId: result.receipt?.id || "", status: result.receipt?.status || "inconclusive", verifierType: result.receipt?.verifierType || "" };
      });
    }
  }

  if (profile.sources.includes("search-console")) {
    await refreshSource("search-console", async () => {
      const result = await syncWorkspaceMeasurements(ownerEmail, actor, "search-console", businessId);
      return { runId: result.canonicalEvidence.runId, claimCount: result.canonicalEvidence.claimCount, property: result.canonicalEvidence.property };
    });
  }

  if (profile.sources.includes("performance")) {
    if (!business.website) refresh.performance = { status: "skipped", reason: "No confirmed business website." };
    else await refreshSource("performance", async () => {
      const result = await syncPerformanceEvidence(ownerEmail, actor, businessId);
      return { runId: result.canonicalEvidence.runId, claimCount: result.canonicalEvidence.claimCount, cruxUrlStatus: result.bundle.field.url.status, cruxOriginStatus: result.bundle.field.origin.status };
    });
  }

  if (profile.sources.includes("business-profile")) {
    await refreshSource("business-profile", async () => {
      const [performanceResult, reviewResult, locationResult] = await Promise.all([
        syncWorkspaceMeasurements(ownerEmail, actor, "business-profile", businessId),
        syncWorkspaceGoogleBusinessProfileReviews(ownerEmail, actor, businessId),
        syncWorkspaceGoogleBusinessProfileLocationState(ownerEmail, actor, businessId),
      ]);
      return {
        performanceClaimCount: performanceResult.canonicalEvidence.claimCount,
        performanceMetricCount: performanceResult.measurements?.length || 0,
        reviewCount: reviewResult.totalReviewCount,
        averageRating: reviewResult.averageRating,
        locationName: locationResult.state.locationName,
      };
    });
  }

  if (profile.sources.includes("business-outcomes")) {
    await refreshSource("business-outcomes", async () => {
      const result = await refreshBusinessOutcomeMonitoringProjection(ownerEmail, actor, businessId);
      return {
        window: "30d",
        leadCount: Number((result.summary30d.counts as Record<string, number>)["lead.received"] || 0),
        saleCount: Number((result.summary30d.counts as Record<string, number>)["sale.recorded"] || 0),
        twinSchemaVersion: result.twinSchemaVersion,
      };
    });
  }

  const canonical = await canonicalEvidenceForBusiness(businessId);
  const preserveSources = profile.sources.filter((source) => recordValue(refresh[source]).status !== "ok");
  const snapshot = await buildMonitoringSnapshot({
    facts: Object.values(canonical.resolved),
    profile,
    generatedAt: now(),
    freshAfterBySource,
    previousSnapshot,
    preserveSources,
  });
  const changes = compareMonitoringSnapshots({ previous: previousSnapshot, current: snapshot, profile });
  const completedAt = now();
  const regressionCount = changes.filter((change) => change.changeType === "regression").length;
  const recoveryCount = changes.filter((change) => change.changeType === "recovery").length;
  const criticalCount = changes.filter((change) => change.severity === "critical").length;
  const highCount = changes.filter((change) => change.severity === "high").length;
  const requiresStrategyRecompile = changes.some((change) => change.requiresStrategyRecompile);
  const requiresPolicyReevaluation = changes.some((change) => change.requiresPolicyReevaluation);
  const verificationRegressed = changes.some((change) => change.invalidatesVerification);

  for (const change of changes) {
    await getDb().insert(monitoringChangeEvents).values({
      id: `${runId}:${await sha256(change.pointKey).then((value) => value.slice(0, 20))}`,
      runId,
      workspaceId: workspace.id,
      businessId,
      source: change.source,
      pointKey: change.pointKey,
      field: change.field,
      scopeJson: JSON.stringify(change.scope),
      changeType: change.changeType,
      severity: change.severity,
      previousClaimId: change.previousClaimId,
      currentClaimId: change.currentClaimId,
      previousValueJson: JSON.stringify(change.previousValue),
      currentValueJson: JSON.stringify(change.currentValue),
      invalidatesVerification: change.invalidatesVerification,
      requiresStrategyRecompile: change.requiresStrategyRecompile,
      requiresPolicyReevaluation: change.requiresPolicyReevaluation,
      note: change.note,
      createdAt: completedAt,
    }).onConflictDoNothing();
  }

  const note = previousRun
    ? `Compared ${snapshot.points.length} monitored evidence point(s) with run ${previousRun.id}: ${changes.length} change(s), ${regressionCount} regression(s), ${recoveryCount} recovery event(s).`
    : `Established the first monitoring baseline with ${snapshot.points.length} trusted evidence point(s). No historical change claim was made.`;
  await getDb().update(monitoringRuns).set({
    status: "completed",
    refreshJson: JSON.stringify(refresh),
    snapshotHash: snapshot.snapshotHash,
    snapshotJson: JSON.stringify(snapshot),
    pointCount: snapshot.points.length,
    changeCount: changes.length,
    regressionCount,
    recoveryCount,
    criticalCount,
    highCount,
    requiresStrategyRecompile,
    requiresPolicyReevaluation,
    verificationRegressed,
    note,
    completedAt,
    updatedAt: completedAt,
  }).where(eq(monitoringRuns.id, runId));

  const nextRunAt = new Date(Date.parse(completedAt) + profile.cadenceHours * 3_600_000).toISOString();
  await getDb().update(monitoringProfiles).set({
    baselineRunId: runId,
    lastRunAt: completedAt,
    nextRunAt,
    updatedBy: actor,
    updatedAt: completedAt,
  }).where(eq(monitoringProfiles.id, profileRow.id));

  const monitoringClaims = [
    monitoringProfileEvidenceClaim({ profileId: profileRow.id, profile, nextRunAt, observedAt: completedAt, provenance: "calculated" }),
    ...monitoringEvidenceClaims({
    runId,
    profileId: profileRow.id,
    previousRunId: previousRun?.id || "",
    snapshot,
    changes,
    refresh,
    profile,
    generatedAt: completedAt,
  }),
  ];
  const persisted = await persistEvidenceClaims({ workspaceId: workspace.id, businessId, scanId: runId, claims: monitoringClaims });
  await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId,
    business: { name: business.name, website: business.website, phone: business.phone, address: business.address, category: business.category },
  });
  await log(workspace.id, businessId, actor, "monitoring-cycle-completed", `${note} Paid external provider refresh was not performed by monitoring v9.57.`);
  await enqueueWebhookEvent({
    workspaceId: workspace.id,
    businessId,
    eventType: "monitoring.run_completed",
    eventId: `monitoring-run-completed:${runId}`,
    createdAt: completedAt,
    data: { monitoring_run_id: runId, change_count: changes.length, regression_count: regressionCount, recovery_count: recoveryCount, requires_strategy_recompile: requiresStrategyRecompile, requires_policy_reevaluation: requiresPolicyReevaluation },
  }).catch(() => null);
  for (const change of changes) {
    const eventType = change.changeType === "regression" ? "monitoring.regression_detected" : change.changeType === "recovery" ? "monitoring.recovery_detected" : "monitoring.change_detected";
    await enqueueWebhookEvent({
      workspaceId: workspace.id,
      businessId,
      eventType,
      eventId: `${eventType}:${change.id}`,
      createdAt: completedAt,
      data: { monitoring_run_id: runId, change_id: change.id, source: change.source, field: change.field, change_type: change.changeType, severity: change.severity, note: change.note },
    }).catch(() => null);
  }
  const autopilot = await runContinuousAutopilotForMonitoringRun(ownerEmail, actor, businessId, runId).catch((error) => ({
    error: error instanceof Error ? error.message : "Continuous Autopilot reaction could not be recorded.",
  }));
  const memoryRefresh = await refreshMarketMemoryForBusiness(ownerEmail, actor, businessId);
  return {
    run: monitoringRunView((await getDb().query.monitoringRuns.findFirst({ where: eq(monitoringRuns.id, runId) }))!),
    changes: changes.map((change) => ({ ...change })),
    refresh,
    autopilot,
    marketMemory: memoryRefresh.memory,
    canonicalEvidence: { claimCount: persisted.length + memoryRefresh.evidenceClaimCount, twinSchemaVersion: memoryRefresh.twinSchemaVersion },
  };
  } catch (error) {
    const failedAt = now();
    const message = error instanceof Error ? error.message : "Monitoring cycle failed.";
    await getDb().update(monitoringRuns).set({
      status: "failed",
      refreshJson: JSON.stringify(refresh),
      note: `Monitoring failed without producing a trusted comparison: ${message}`.slice(0, 1000),
      completedAt: failedAt,
      updatedAt: failedAt,
    }).where(eq(monitoringRuns.id, runId));
    await log(
      workspace.id,
      businessId,
      actor,
      "monitoring-cycle-failed",
      `Monitoring run ${runId} failed and was finalized: ${message}`.slice(0, 1000),
    ).catch(() => undefined);
    throw error;
  }
}

export async function processDueContinuousMonitoring(options: { limit?: number } = {}) {
  await ensureRuntimeSchema();
  const limit = Math.max(1, Math.min(20, Math.floor(Number(options.limit || 5))));
  const cutoff = new Date(Date.now() + 1).toISOString();
  const dueProfiles = await getDb()
    .select()
    .from(monitoringProfiles)
    .where(and(eq(monitoringProfiles.enabled, true), lt(monitoringProfiles.nextRunAt, cutoff)))
    .orderBy(monitoringProfiles.nextRunAt)
    .limit(limit);
  const results: Array<Record<string, unknown>> = [];
  for (const profile of dueProfiles) {
    try {
      const [workspace, business] = await Promise.all([
        getDb().query.workspaces.findFirst({ where: eq(workspaces.id, profile.workspaceId) }),
        getDb().query.businesses.findFirst({ where: eq(businesses.id, profile.businessId) }),
      ]);
      if (!workspace || !business || business.workspaceId !== workspace.id) {
        results.push({ businessId: profile.businessId, status: "skipped", reason: "workspace-or-business-missing" });
        continue;
      }
      const result = await runBusinessMonitoringCycleIfDue(workspace.ownerEmail, "continuous-autopilot-cron", business.id);
      results.push({ businessId: business.id, status: result.skipped ? "skipped" : "completed", result });
    } catch (error) {
      results.push({ businessId: profile.businessId, status: "failed", error: error instanceof Error ? error.message : "Scheduled monitoring failed." });
    }
  }
  return {
    checkedAt: now(),
    dueCount: dueProfiles.length,
    completedCount: results.filter((result) => result.status === "completed").length,
    failedCount: results.filter((result) => result.status === "failed").length,
    results,
  };
}

export async function listExecutionOutbox(ownerEmail: string, businessId: string) {
  const { business } = await businessFor(ownerEmail, businessId);
  const rows = await getDb().select().from(executionOutbox).where(eq(executionOutbox.businessId, business.id)).orderBy(desc(executionOutbox.createdAt));
  return rows.map((row) => ({ ...row, payload: jsonRecord(row.payloadJson) }));
}

export async function acknowledgeExecutionOutbox(ownerEmail: string, actor: string, businessId: string, ids: string[]) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const unique = Array.from(new Set(ids.map(String).filter(Boolean))).slice(0, 100);
  const timestamp = now();
  let acked = 0;
  for (const outboxId of unique) {
    const row = await getDb().query.executionOutbox.findFirst({ where: and(eq(executionOutbox.id, outboxId), eq(executionOutbox.businessId, business.id)) });
    if (!row || row.status === "acked") continue;
    await getDb().update(executionOutbox).set({ status: "acked", ackedAt: timestamp, updatedAt: timestamp }).where(eq(executionOutbox.id, row.id));
    acked += 1;
  }
  if (acked) await log(workspace.id, businessId, actor, "execution-outbox-acked", `Acknowledged ${acked} durable execution outbox event(s).`);
  return { acked };
}

const hostedProspectStages = new Set(["new", "contacted", "proposal-draft", "proposal-sent", "proposal-accepted", "proposal-declined", "won", "lost"]);
const hostedOutreachChannels = new Set(["call", "sms", "whatsapp", "email"]);

const safeHostedProspectEmail = (value: unknown) => {
  const email = textValue(value, 320).toLowerCase().replace(/^mailto:/i, "").split(/[?&#]/)[0];
  return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email)
    ? email
    : "";
};

const safeHostedProspectPhone = (value: unknown) => {
  const raw = textValue(value, 100).replace(/^tel:/i, "").split(/[?&#]/)[0];
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return "";
  if (/^\+/.test(raw)) return `+${digits}`;
  if (/^00/.test(raw)) return `+${digits.slice(2)}`;
  return raw;
};

const safeHostedProspectUrl = (value: unknown) => {
  const candidate = textValue(value, 1600);
  if (!candidate) return "";
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
};

const hostedIso = (value: unknown, fallback = now()) => {
  const raw = typeof value === "number" ? new Date(value).toISOString() : textValue(value, 80);
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : fallback;
};

const hostedJsonArray = (value: unknown, limit = 40) =>
  Array.isArray(value) ? value.slice(0, limit) : [];

const normalizedHostedProspectStage = (value: unknown) => {
  const stage = textValue(value, 40).toLowerCase();
  return hostedProspectStages.has(stage) ? stage : "new";
};

const hostedProspectPublicRow = (row: typeof hostedMobileProspects.$inferSelect) => {
  const parseArray = (value: string) => {
    try {
      const parsed = JSON.parse(value || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };
  return {
    id: row.id,
    businessId: row.businessId,
    scoutLeadId: row.scoutLeadId,
    sourceRunId: row.sourceRunId,
    name: row.name,
    address: row.address,
    city: row.city,
    country: row.country,
    mapsUrl: row.mapsUrl,
    websiteUrl: row.websiteUrl,
    contactEmail: row.contactEmail,
    contactPhone: row.contactPhone,
    contactProvenance: parseArray(row.contactProvenanceJson),
    opportunityScore: row.opportunityScore,
    opportunityReasons: parseArray(row.opportunityReasonsJson),
    outreachCopy: jsonRecord(row.outreachCopyJson),
    stage: row.stage,
    owner: row.owner,
    outcome: row.outcome,
    nextAction: row.nextAction,
    followUpAt: row.followUpAt,
    notes: row.notes,
    workflowUpdatedAt: row.workflowUpdatedAt,
    doNotContact: Boolean(row.doNotContact),
    doNotContactReason: row.doNotContactReason,
    doNotContactAt: row.doNotContactAt,
    lastOutreachIntentChannel: row.lastOutreachIntentChannel,
    lastOutreachIntentAt: row.lastOutreachIntentAt,
    snapshotHash: row.snapshotHash,
    sourceObservedAt: row.sourceObservedAt,
    sourceUpdatedAt: row.sourceUpdatedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
};

async function hostedProspectByLead(workspaceId: string, scoutLeadId: string) {
  return getDb().query.hostedMobileProspects.findFirst({
    where: and(
      eq(hostedMobileProspects.workspaceId, workspaceId),
      eq(hostedMobileProspects.scoutLeadId, scoutLeadId),
    ),
  });
}

export async function recordHostedProspectActivity(input: {
  workspaceId: string;
  prospectId: string;
  businessId?: string | null;
  sourceEventId?: string;
  idempotencyKey: string;
  activityType: string;
  channel?: string;
  outcome?: string;
  note?: string;
  payload?: Record<string, unknown>;
  actor?: string;
  occurredAt?: string;
}) {
  await getDb().insert(hostedMobileProspectActivities).values({
    id: id("mobile_prospect_activity"),
    workspaceId: input.workspaceId,
    prospectId: input.prospectId,
    businessId: input.businessId || null,
    sourceEventId: input.sourceEventId || "",
    idempotencyKey: input.idempotencyKey,
    activityType: textValue(input.activityType, 80) || "note",
    channel: hostedOutreachChannels.has(String(input.channel || "")) ? String(input.channel) : "",
    outcome: textValue(input.outcome, 120),
    note: textValue(input.note, 1200),
    payloadJson: JSON.stringify(input.payload || {}),
    actor: textValue(input.actor, 240) || "scout",
    occurredAt: hostedIso(input.occurredAt),
  }).onConflictDoNothing();
}

async function applyHostedProspectUpsert(input: {
  workspaceId: string;
  businessId?: string | null;
  eventId: string;
  idempotencyKey: string;
  observedAt: string;
  payload: Record<string, unknown>;
}) {
  const payload = input.payload;
  const prospect = recordValue(payload.prospect || payload.lead || payload);
  const workflow = recordValue(prospect.workflow || payload.workflow);
  const scoutLeadId = textValue(prospect.leadId || payload.leadId, 320);
  if (!scoutLeadId) throw new Error("hosted-prospect-missing-lead-id");
  const existing = await hostedProspectByLead(input.workspaceId, scoutLeadId);
  const sourceUpdatedAt = hostedIso(
    prospect.sourceUpdatedAt || prospect.updatedAt || payload.updatedAt || input.observedAt,
    input.observedAt,
  );
  const workflowUpdatedAt = hostedIso(
    workflow.updatedAt || prospect.workflowUpdatedAt || payload.workflowUpdatedAt || sourceUpdatedAt,
    sourceUpdatedAt,
  );
  const existingWorkflowTime = existing?.workflowUpdatedAt ? Date.parse(existing.workflowUpdatedAt) : 0;
  const incomingWorkflowTime = Date.parse(workflowUpdatedAt);
  const mayApplyWorkflow = !existing || !existingWorkflowTime || incomingWorkflowTime >= existingWorkflowTime;
  const contacts = hostedJsonArray(prospect.contacts || payload.contacts, 30)
    .map((entry) => recordValue(entry))
    .map((entry) => ({
      kind: ["phone", "email"].includes(textValue(entry.kind, 20)) ? textValue(entry.kind, 20) : "",
      value: textValue(entry.value, 320),
      label: textValue(entry.label, 180),
      scope: textValue(entry.scope, 80),
      sourceUrl: safeHostedProspectUrl(entry.sourceUrl),
      evidenceState: textValue(entry.evidenceState, 80),
    }))
    .filter((entry) => entry.kind && entry.value);
  const outreachCopy = recordValue(prospect.outreachCopy || payload.outreachCopy);
  const snapshot = recordValue(prospect.snapshot || payload.snapshot || prospect);
  const snapshotText = JSON.stringify(snapshot);
  const snapshotHash = textValue(prospect.snapshotHash || payload.snapshotHash, 128) || await sha256(snapshotText);
  const scoreRaw = Number(prospect.opportunityScore ?? payload.opportunityScore);
  const opportunityScore = Number.isFinite(scoreRaw) ? Math.max(0, Math.min(100, scoreRaw)) : null;
  const opportunityReasons = hostedJsonArray(prospect.opportunityReasons || payload.opportunityReasons, 12)
    .map((entry) => textValue(entry, 300))
    .filter(Boolean);
  const preferredEmail = safeHostedProspectEmail(
    prospect.contactEmail || workflow.contactEmail || payload.contactEmail,
  );
  const preferredPhone = safeHostedProspectPhone(
    prospect.contactPhone || workflow.contactPhone || payload.contactPhone,
  );
  const timestamp = now();
  const prospectId = existing?.id || id("mobile_prospect");
  const baseSet = {
    businessId: input.businessId || existing?.businessId || null,
    sourceRunId: textValue(prospect.sourceRunId || payload.runId, 240),
    name: textValue(prospect.name, 220) || existing?.name || "Business",
    address: textValue(prospect.address, 500),
    city: textValue(prospect.city, 160),
    country: textValue(prospect.country, 120),
    mapsUrl: safeHostedProspectUrl(prospect.mapsUrl),
    websiteUrl: safeHostedProspectUrl(prospect.websiteUrl || prospect.website),
    contactEmail: preferredEmail || existing?.contactEmail || "",
    contactPhone: preferredPhone || existing?.contactPhone || "",
    contactProvenanceJson: JSON.stringify(contacts),
    opportunityScore,
    opportunityReasonsJson: JSON.stringify(opportunityReasons),
    outreachCopyJson: JSON.stringify({
      language: textValue(outreachCopy.language, 20),
      subject: textValue(outreachCopy.subject, 240),
      emailBody: typeof outreachCopy.emailBody === "string" ? outreachCopy.emailBody.slice(0, 12000) : "",
      messageBody: typeof outreachCopy.messageBody === "string" ? outreachCopy.messageBody.slice(0, 4000) : "",
      callOpener: typeof outreachCopy.callOpener === "string" ? outreachCopy.callOpener.slice(0, 4000) : "",
    }),
    snapshotJson: snapshotText,
    snapshotHash,
    sourceObservedAt: hostedIso(prospect.sourceObservedAt || input.observedAt, input.observedAt),
    sourceUpdatedAt,
    updatedAt: timestamp,
  };
  const workflowSet = mayApplyWorkflow
    ? {
        stage: normalizedHostedProspectStage(workflow.stage || prospect.stage),
        owner: textValue(workflow.owner || prospect.owner, 220),
        outcome: textValue(workflow.outcome || prospect.outcome, 240),
        nextAction: textValue(workflow.nextAction || prospect.nextAction, 500),
        followUpAt: textValue(workflow.followUpAt || workflow.nextActionDate || prospect.followUpAt, 80) || null,
        notes: typeof (workflow.notes || prospect.notes) === "string"
          ? String(workflow.notes || prospect.notes).slice(0, 6000)
          : "",
        workflowUpdatedAt,
        doNotContact: Boolean(workflow.doNotContact || prospect.doNotContact),
        doNotContactReason: textValue(workflow.doNotContactReason || prospect.doNotContactReason, 240),
        doNotContactAt: workflow.doNotContact || prospect.doNotContact
          ? hostedIso(workflow.doNotContactAt || prospect.doNotContactAt || workflowUpdatedAt, workflowUpdatedAt)
          : null,
        lastOutreachIntentChannel: hostedOutreachChannels.has(String(workflow.lastOutreachIntentChannel || prospect.lastOutreachIntentChannel || ""))
          ? String(workflow.lastOutreachIntentChannel || prospect.lastOutreachIntentChannel)
          : "",
        lastOutreachIntentAt: workflow.lastOutreachIntentAt || prospect.lastOutreachIntentAt
          ? hostedIso(workflow.lastOutreachIntentAt || prospect.lastOutreachIntentAt, workflowUpdatedAt)
          : null,
      }
    : {};

  if (existing) {
    await getDb().update(hostedMobileProspects).set({ ...baseSet, ...workflowSet }).where(eq(hostedMobileProspects.id, existing.id));
  } else {
    await getDb().insert(hostedMobileProspects).values({
      id: prospectId,
      workspaceId: input.workspaceId,
      scoutLeadId,
      ...baseSet,
      stage: "new",
      owner: "",
      outcome: "",
      nextAction: "",
      followUpAt: null,
      notes: "",
      workflowUpdatedAt,
      doNotContact: false,
      doNotContactReason: "",
      doNotContactAt: null,
      lastOutreachIntentChannel: "",
      lastOutreachIntentAt: null,
      ...workflowSet,
    });
  }
  await recordHostedProspectActivity({
    workspaceId: input.workspaceId,
    prospectId,
    businessId: input.businessId,
    sourceEventId: input.eventId,
    idempotencyKey: input.idempotencyKey,
    activityType: existing ? "scout-sync" : "prospect-created",
    outcome: existing?.snapshotHash === snapshotHash ? "unchanged" : "snapshot-updated",
    note: existing ? "Scout prospect snapshot synchronized to the hosted pipeline." : "Scout prospect created in the hosted mobile pipeline.",
    payload: { scoutLeadId, snapshotHash, sourceUpdatedAt },
    actor: "scout",
    occurredAt: input.observedAt,
  });
  return prospectId;
}

async function applyHostedProspectActivityEvent(input: {
  workspaceId: string;
  businessId?: string | null;
  eventId: string;
  eventType: string;
  idempotencyKey: string;
  observedAt: string;
  payload: Record<string, unknown>;
}) {
  const scoutLeadId = textValue(input.payload.leadId, 320);
  if (!scoutLeadId) throw new Error("hosted-prospect-missing-lead-id");
  const prospect = await hostedProspectByLead(input.workspaceId, scoutLeadId);
  if (!prospect) throw new Error("hosted-prospect-not-synced");
  const timestamp = now();
  if (input.eventType === "scout.prospect.outreach_intent") {
    const channel = textValue(input.payload.channel, 40).toLowerCase();
    if (!hostedOutreachChannels.has(channel)) throw new Error("hosted-prospect-invalid-channel");
    if (prospect.doNotContact) throw new Error("hosted-prospect-do-not-contact");
    const occurredAt = hostedIso(input.payload.occurredAt || input.observedAt, input.observedAt);
    await getDb().update(hostedMobileProspects).set({
      lastOutreachIntentChannel: channel,
      lastOutreachIntentAt: occurredAt,
      workflowUpdatedAt: occurredAt,
      updatedAt: timestamp,
    }).where(eq(hostedMobileProspects.id, prospect.id));
    await recordHostedProspectActivity({
      workspaceId: input.workspaceId,
      prospectId: prospect.id,
      businessId: prospect.businessId,
      sourceEventId: input.eventId,
      idempotencyKey: input.idempotencyKey,
      activityType: "outreach-intent",
      channel,
      outcome: "composer-opened",
      note: textValue(input.payload.note, 1200) || `${channel} app/composer was opened; delivery or call completion is not confirmed.`,
      payload: input.payload,
      actor: "scout",
      occurredAt,
    });
    return;
  }
  if (input.eventType === "scout.prospect.suppression_changed") {
    const suppressed = Boolean(input.payload.suppressed);
    const occurredAt = hostedIso(input.payload.occurredAt || input.observedAt, input.observedAt);
    await getDb().update(hostedMobileProspects).set({
      doNotContact: suppressed,
      doNotContactReason: suppressed ? textValue(input.payload.reason, 240) || "operator" : "",
      doNotContactAt: suppressed ? occurredAt : null,
      workflowUpdatedAt: occurredAt,
      updatedAt: timestamp,
    }).where(eq(hostedMobileProspects.id, prospect.id));
    await recordHostedProspectActivity({
      workspaceId: input.workspaceId,
      prospectId: prospect.id,
      businessId: prospect.businessId,
      sourceEventId: input.eventId,
      idempotencyKey: input.idempotencyKey,
      activityType: "suppression",
      outcome: suppressed ? "do-not-contact" : "do-not-contact-cleared",
      note: suppressed ? "Prospect marked Do not contact." : "Do-not-contact suppression cleared.",
      payload: input.payload,
      actor: "scout",
      occurredAt,
    });
    return;
  }
  const workflow = recordValue(input.payload.workflow || input.payload);
  const occurredAt = hostedIso(workflow.updatedAt || input.payload.occurredAt || input.observedAt, input.observedAt);
  await getDb().update(hostedMobileProspects).set({
    stage: normalizedHostedProspectStage(workflow.stage || prospect.stage),
    owner: textValue(workflow.owner, 220) || prospect.owner,
    outcome: textValue(workflow.outcome, 240),
    nextAction: textValue(workflow.nextAction, 500),
    followUpAt: textValue(workflow.followUpAt || workflow.nextActionDate, 80) || null,
    notes: typeof workflow.notes === "string" ? workflow.notes.slice(0, 6000) : prospect.notes,
    contactEmail: safeHostedProspectEmail(workflow.contactEmail) || prospect.contactEmail,
    contactPhone: safeHostedProspectPhone(workflow.contactPhone) || prospect.contactPhone,
    workflowUpdatedAt: occurredAt,
    updatedAt: timestamp,
  }).where(eq(hostedMobileProspects.id, prospect.id));
  await recordHostedProspectActivity({
    workspaceId: input.workspaceId,
    prospectId: prospect.id,
    businessId: prospect.businessId,
    sourceEventId: input.eventId,
    idempotencyKey: input.idempotencyKey,
    activityType: "workflow-updated",
    outcome: normalizedHostedProspectStage(workflow.stage || prospect.stage),
    note: "Scout lead workflow synchronized to the hosted mobile pipeline.",
    payload: input.payload,
    actor: "scout",
    occurredAt,
  });
}

export async function listHostedMobileProspects(
  ownerEmail: string,
  options: { includeClosed?: boolean; includeSuppressed?: boolean; prospectId?: string } = {},
) {
  const workspace = await ensureWorkspace(ownerEmail);
  const rows = options.prospectId
    ? await getDb().select().from(hostedMobileProspects).where(and(
        eq(hostedMobileProspects.workspaceId, workspace.id),
        eq(hostedMobileProspects.id, options.prospectId),
      ))
    : await getDb().select().from(hostedMobileProspects).where(eq(hostedMobileProspects.workspaceId, workspace.id)).orderBy(desc(hostedMobileProspects.updatedAt));
  const activeStages = new Set(["new", "contacted", "proposal-draft", "proposal-sent", "proposal-accepted"]);
  const filtered = rows.filter((row) =>
    (options.includeClosed || activeStages.has(row.stage)) &&
    (options.includeSuppressed || !row.doNotContact)
  );
  const stageRank: Record<string, number> = { new: 0, contacted: 1, "proposal-draft": 2, "proposal-sent": 3, "proposal-accepted": 4, "proposal-declined": 5, won: 6, lost: 7 };
  filtered.sort((a, b) => {
    const followA = a.followUpAt ? Date.parse(a.followUpAt) : Number.POSITIVE_INFINITY;
    const followB = b.followUpAt ? Date.parse(b.followUpAt) : Number.POSITIVE_INFINITY;
    const overdueA = Number.isFinite(followA) && followA <= Date.now();
    const overdueB = Number.isFinite(followB) && followB <= Date.now();
    if (overdueA !== overdueB) return overdueA ? -1 : 1;
    const stageDelta = (stageRank[a.stage] ?? 9) - (stageRank[b.stage] ?? 9);
    if (stageDelta) return stageDelta;
    const scoreA = Number.isFinite(Number(a.opportunityScore)) ? Number(a.opportunityScore) : -1;
    const scoreB = Number.isFinite(Number(b.opportunityScore)) ? Number(b.opportunityScore) : -1;
    return scoreB - scoreA || Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
  });
  let activities: Array<typeof hostedMobileProspectActivities.$inferSelect> = [];
  if (options.prospectId && filtered[0]) {
    activities = await getDb().select().from(hostedMobileProspectActivities)
      .where(and(
        eq(hostedMobileProspectActivities.workspaceId, workspace.id),
        eq(hostedMobileProspectActivities.prospectId, filtered[0].id),
      ))
      .orderBy(desc(hostedMobileProspectActivities.occurredAt));
  }
  const allRows = options.prospectId ? rows : await getDb().select().from(hostedMobileProspects).where(eq(hostedMobileProspects.workspaceId, workspace.id));
  return {
    workspaceId: workspace.id,
    summary: {
      total: allRows.length,
      active: allRows.filter((row) => activeStages.has(row.stage) && !row.doNotContact).length,
      new: allRows.filter((row) => row.stage === "new" && !row.doNotContact).length,
      contacted: allRows.filter((row) => row.stage === "contacted" && !row.doNotContact).length,
      proposals: allRows.filter((row) => ["proposal-draft", "proposal-sent", "proposal-accepted"].includes(row.stage) && !row.doNotContact).length,
      won: allRows.filter((row) => row.stage === "won").length,
      suppressed: allRows.filter((row) => row.doNotContact).length,
      dueFollowUps: allRows.filter((row) => row.followUpAt && Date.parse(row.followUpAt) <= Date.now() && activeStages.has(row.stage) && !row.doNotContact).length,
    },
    prospects: filtered.map(hostedProspectPublicRow),
    activities: activities.slice(0, 50).map((activity) => ({
      id: activity.id,
      activityType: activity.activityType,
      channel: activity.channel,
      outcome: activity.outcome,
      note: activity.note,
      actor: activity.actor,
      occurredAt: activity.occurredAt,
    })),
  };
}

export async function updateHostedMobileProspect(
  ownerEmail: string,
  actor: string,
  prospectId: string,
  patch: Record<string, unknown>,
) {
  const workspace = await ensureWorkspace(ownerEmail);
  const prospect = await getDb().query.hostedMobileProspects.findFirst({
    where: and(
      eq(hostedMobileProspects.workspaceId, workspace.id),
      eq(hostedMobileProspects.id, prospectId),
    ),
  });
  if (!prospect) throw new Error("Hosted prospect was not found in this workspace.");
  const timestamp = now();
  const nextStage = patch.stage === undefined ? prospect.stage : normalizedHostedProspectStage(patch.stage);
  const nextSuppressed = patch.doNotContact === undefined ? Boolean(prospect.doNotContact) : Boolean(patch.doNotContact);
  const nextFollowUp = patch.followUpAt === undefined
    ? prospect.followUpAt
    : textValue(patch.followUpAt, 80)
      ? hostedIso(patch.followUpAt)
      : null;
  await getDb().update(hostedMobileProspects).set({
    stage: nextStage,
    owner: patch.owner === undefined ? prospect.owner : textValue(patch.owner, 220),
    outcome: patch.outcome === undefined ? prospect.outcome : textValue(patch.outcome, 240),
    nextAction: patch.nextAction === undefined ? prospect.nextAction : textValue(patch.nextAction, 500),
    followUpAt: nextFollowUp,
    notes: patch.notes === undefined ? prospect.notes : String(patch.notes || "").slice(0, 6000),
    contactEmail: patch.contactEmail === undefined ? prospect.contactEmail : safeHostedProspectEmail(patch.contactEmail),
    contactPhone: patch.contactPhone === undefined ? prospect.contactPhone : safeHostedProspectPhone(patch.contactPhone),
    doNotContact: nextSuppressed,
    doNotContactReason: nextSuppressed
      ? textValue(patch.doNotContactReason, 240) || prospect.doNotContactReason || "operator"
      : "",
    doNotContactAt: nextSuppressed ? prospect.doNotContactAt || timestamp : null,
    workflowUpdatedAt: timestamp,
    updatedAt: timestamp,
  }).where(eq(hostedMobileProspects.id, prospect.id));
  const changedFields = Object.keys(patch).slice(0, 20);
  await recordHostedProspectActivity({
    workspaceId: workspace.id,
    prospectId: prospect.id,
    businessId: prospect.businessId,
    idempotencyKey: `hosted-ui:${prospect.id}:${timestamp}`,
    activityType: nextSuppressed !== Boolean(prospect.doNotContact) ? "suppression" : "workflow-updated",
    outcome: nextSuppressed ? "do-not-contact" : nextStage,
    note: `Hosted prospect updated: ${changedFields.join(", ") || "workflow"}.`,
    payload: { changedFields },
    actor,
    occurredAt: timestamp,
  });
  await log(
    workspace.id,
    prospect.businessId,
    actor,
    "hosted-mobile-prospect-updated",
    `${prospect.name} prospect workflow updated from the hosted mobile pipeline.`,
  );
  const refreshed = await getDb().query.hostedMobileProspects.findFirst({ where: eq(hostedMobileProspects.id, prospect.id) });
  return refreshed ? hostedProspectPublicRow(refreshed) : null;
}

export async function recordHostedMobileOutreachIntent(
  ownerEmail: string,
  actor: string,
  prospectId: string,
  input: Record<string, unknown>,
) {
  const workspace = await ensureWorkspace(ownerEmail);
  const prospect = await getDb().query.hostedMobileProspects.findFirst({
    where: and(eq(hostedMobileProspects.workspaceId, workspace.id), eq(hostedMobileProspects.id, prospectId)),
  });
  if (!prospect) throw new Error("Hosted prospect was not found in this workspace.");
  if (prospect.doNotContact) throw new Error("This prospect is marked Do not contact.");
  const channel = textValue(input.channel, 40).toLowerCase();
  if (!hostedOutreachChannels.has(channel)) throw new Error("Unsupported outreach channel.");
  const timestamp = now();
  await getDb().update(hostedMobileProspects).set({
    lastOutreachIntentChannel: channel,
    lastOutreachIntentAt: timestamp,
    workflowUpdatedAt: timestamp,
    updatedAt: timestamp,
  }).where(eq(hostedMobileProspects.id, prospect.id));
  await recordHostedProspectActivity({
    workspaceId: workspace.id,
    prospectId: prospect.id,
    businessId: prospect.businessId,
    idempotencyKey: `hosted-intent:${prospect.id}:${channel}:${timestamp}`,
    activityType: "outreach-intent",
    channel,
    outcome: "composer-opened",
    note: `${channel} app/composer was opened from the hosted queue; delivery or call completion is not confirmed.`,
    payload: { recipient: textValue(input.recipient, 320) },
    actor,
    occurredAt: timestamp,
  });
  return { ok: true, prospectId: prospect.id, channel, occurredAt: timestamp };
}

export async function ingestScoutWorkflowEvents(ownerEmail: string, events: Array<Record<string, unknown>>) {
  const workspace = await ensureWorkspace(ownerEmail);
  const accepted: string[] = [];
  const rejected: Array<{ eventId: string; reason: string; retryable: boolean }> = [];
  const supportedEventTypes = new Set([
    "scout.scan.started",
    "scout.scan.completed",
    "scout.scan.failed",
    "scout.scan.heartbeat",
    "scout.evidence.observed",
    "scout.prospect.upsert",
    "scout.prospect.workflow_updated",
    "scout.prospect.outreach_intent",
    "scout.prospect.suppression_changed",
  ]);
  for (const raw of events.slice(0, 100)) {
    const eventId = textValue(raw.eventId, 240);
    const eventType = textValue(raw.eventType, 120);
    const idempotencyKey = textValue(raw.idempotencyKey, 400) || eventId;
    const schemaVersion = Number(raw.schemaVersion);
    const source = textValue(raw.source, 120);
    const observedAt = textValue(raw.observedAt || raw.createdAt, 80);
    const eventTime = Date.parse(observedAt);
    const rejectPoison = (reason: string) => {
      if (eventId) rejected.push({ eventId, reason, retryable: false });
    };
    const rejectProcessing = (reason: string, retryable = false) => {
      if (eventId) rejected.push({ eventId, reason, retryable });
    };
    if (!eventId || !/^scout_evt_[A-Za-z0-9-]+$/.test(eventId)) { rejectPoison("invalid-event-id"); continue; }
    if (!eventType || !supportedEventTypes.has(eventType)) { rejectPoison("unsupported-event-type"); continue; }
    if (!idempotencyKey) { rejectPoison("missing-idempotency-key"); continue; }
    if (schemaVersion !== 1) { rejectPoison("unsupported-schema-version"); continue; }
    if (!/^growth-os-scout-v\d+(?:\.\d+)?$/.test(source)) { rejectPoison("invalid-source"); continue; }
    if (!Number.isFinite(eventTime) || eventTime > Date.now() + 5 * 60 * 1000) { rejectPoison("invalid-observed-at"); continue; }
    const payload = recordValue(raw.payload);
    const businessId = textValue(raw.businessId, 240) || null;
    if (businessId) {
      try { await businessFor(ownerEmail, businessId); } catch { rejectPoison("business-not-in-workspace"); continue; }
    }
    const payloadText = JSON.stringify(payload);
    if (new TextEncoder().encode(payloadText).byteLength > 128 * 1024) { rejectPoison("payload-too-large"); continue; }
    const payloadHash = await sha256(payloadText);
    const correlationId = textValue(raw.correlationId, 240) || textValue(payload.runId, 240) || eventId;
    const prior = await getDb().query.workflowIngressEvents.findFirst({
      where: and(
        eq(workflowIngressEvents.workspaceId, workspace.id),
        eq(workflowIngressEvents.idempotencyKey, idempotencyKey),
      ),
    });
    if (prior) {
      accepted.push(eventId);
      continue;
    }
    if (eventType === "scout.prospect.upsert") {
      try {
        await applyHostedProspectUpsert({
          workspaceId: workspace.id,
          businessId,
          eventId,
          idempotencyKey,
          observedAt: hostedIso(observedAt),
          payload,
        });
      } catch (error) {
        rejectProcessing(error instanceof Error ? error.message : "hosted-prospect-sync-failed", false);
        continue;
      }
    } else if (eventType.startsWith("scout.prospect.")) {
      try {
        await applyHostedProspectActivityEvent({
          workspaceId: workspace.id,
          businessId,
          eventId,
          eventType,
          idempotencyKey,
          observedAt: hostedIso(observedAt),
          payload,
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : "hosted-prospect-event-failed";
        rejectProcessing(reason, reason === "hosted-prospect-not-synced");
        continue;
      }
    }
    const timestamp = now();
    await getDb().insert(workflowIngressEvents).values({
      id: eventId,
      workspaceId: workspace.id,
      businessId,
      source,
      eventType,
      idempotencyKey,
      payloadJson: JSON.stringify({
        schemaVersion,
        source,
        observedAt,
        correlationId,
        payloadHash,
        payload,
      }),
      receivedAt: timestamp,
      processedAt: timestamp,
      status: "processed",
      createdAt: timestamp,
    }).onConflictDoNothing();
    accepted.push(eventId);
    await log(
      workspace.id,
      businessId,
      ownerEmail,
      "scout-event-received",
      `${eventType} accepted with correlation ${correlationId} and payload hash ${payloadHash.slice(0, 16)}.`,
    );
  }
  return {
    accepted: Array.from(new Set(accepted)),
    rejected,
    ack: true,
  };
}

export async function syncWorkspaceMeasurements(
  ownerEmail: string,
  actor: string,
  providerId: string,
  businessId: string,
) {
  if (!['search-console', 'business-profile', 'ga4'].includes(providerId)) {
    throw new Error(
      'Measurement sync currently supports Search Console, GA4 and Google Business Profile Performance.',
    );
  }
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  try {
    const capturedAt = now();
    const result =
      providerId === 'search-console'
        ? await (async () => {
            const { credential } = await resolveGoogleSearchConsoleCredential(workspace.id, businessId);
            return syncSearchConsoleMeasurements(business, credential);
          })()
        : providerId === 'ga4'
          ? await (async () => {
              const { credential } = await resolveGoogleAnalyticsCredential(workspace.id, businessId);
              return syncGoogleAnalyticsMeasurements({ credential });
            })()
          : await (async () => {
              const { credential } = await resolveGoogleBusinessProfileCredential(workspace.id, businessId);
              return syncGoogleBusinessProfilePerformance({ credential });
            })();
    await persistProviderCheck(workspace.id, businessId, result.check);
    for (const measurement of result.measurements) {
      await getDb()
        .insert(providerMeasurements)
        .values({
          id: id('provider_metric'),
          workspaceId: workspace.id,
          businessId,
          providerId: measurement.providerId,
          metric: measurement.metric,
          value: measurement.value,
          unit: measurement.unit,
          periodStart: measurement.periodStart,
          periodEnd: measurement.periodEnd,
          evidenceState: measurement.evidenceState,
          source: measurement.source,
          metadataJson: JSON.stringify(measurement.metadata),
          capturedAt,
        })
        .onConflictDoUpdate({
          target: [
            providerMeasurements.businessId,
            providerMeasurements.providerId,
            providerMeasurements.metric,
            providerMeasurements.periodStart,
            providerMeasurements.periodEnd,
          ],
          set: {
            value: measurement.value,
            unit: measurement.unit,
            evidenceState: measurement.evidenceState,
            source: measurement.source,
            metadataJson: JSON.stringify(measurement.metadata),
            capturedAt,
          },
        });
    }

    let canonicalClaims;
    let canonicalRunId: string;
    let canonicalIdentity: { property?: string; location?: string };
    if (providerId === 'search-console') {
      const canonical = result.canonical as import('./providers').SearchConsoleCanonicalDataset;
      canonicalClaims = searchConsoleEvidenceClaims(canonical, capturedAt);
      canonicalRunId = `measurement:search-console:${businessId}:${canonical.periodStart}:${canonical.periodEnd}`;
      canonicalIdentity = { property: canonical.property };
    } else if (providerId === 'ga4') {
      const canonical = result.canonical as import('./google-analytics-measurements').GoogleAnalyticsCanonicalDataset;
      canonicalClaims = googleAnalyticsEvidenceClaims(canonical, capturedAt);
      canonicalRunId = `measurement:ga4:${businessId}:${canonical.periodStart}:${canonical.periodEnd}`;
      canonicalIdentity = { property: canonical.property };
    } else {
      const canonical = result.canonical as import('./google-business-profile-performance').GoogleBusinessProfilePerformanceDataset;
      canonicalClaims = googleBusinessProfilePerformanceEvidenceClaims(canonical, capturedAt);
      canonicalRunId = `measurement:business-profile-performance:${businessId}:${canonical.periodStart}:${canonical.periodEnd}`;
      canonicalIdentity = { location: canonical.location };
    }
    await persistEvidenceClaims({
      workspaceId: workspace.id,
      businessId,
      scanId: canonicalRunId,
      claims: canonicalClaims,
    });
    const twin = await rebuildBusinessDigitalTwin({
      workspaceId: workspace.id,
      businessId,
      business: {
        name: business.name,
        website: business.website,
        phone: business.phone,
        address: business.address,
        category: business.category,
      },
    });
    const evidenceLabel =
      providerId === 'search-console'
        ? 'Search Console'
        : providerId === 'ga4'
          ? 'Google Analytics 4'
          : 'Google Business Profile Performance';
    await log(
      workspace.id,
      businessId,
      actor,
      'provider-measurements-synced',
      `${result.check.message} ${canonicalClaims.length} scoped canonical ${evidenceLabel} claims were normalized into the Business Digital Twin.`,
    );
    const period = result.measurements[0];
    await recordUsage({
      workspaceId: workspace.id,
      businessId,
      meter: 'provider',
      referenceId: period
        ? `${providerId}:${businessId}:${period.periodStart}:${period.periodEnd}`
        : `${providerId}:${businessId}:${now()}`,
      source: 'measurement-sync',
      metadata: {
        measurementCount: result.measurements.length,
        canonicalClaimCount: canonicalClaims.length,
        ...(providerId === 'search-console' || providerId === 'ga4'
          ? { detailCoverage: result.canonical.coverage }
          : { metricCoverage: result.canonical.coverage }),
      },
    });
    return {
      ...result,
      canonicalEvidence: {
        providerId,
        claimCount: canonicalClaims.length,
        runId: canonicalRunId,
        periodStart: result.canonical.periodStart,
        periodEnd: result.canonical.periodEnd,
        coverage: result.canonical.coverage,
        ...canonicalIdentity,
        twinSchemaVersion: twin.schemaVersion,
      },
    };
  } catch (error) {
    const isSearchConsole = providerId === 'search-console';
    const isGa4 = providerId === 'ga4';
    const failed = {
      providerId,
      status: 'error' as const,
      message:
        error instanceof Error
          ? error.message
          : isSearchConsole
            ? 'Search Console measurement import failed.'
            : isGa4
              ? 'GA4 measurement import failed.'
              : 'Google Business Profile Performance measurement import failed.',
      capabilities: isSearchConsole
        ? ['Clicks','Impressions','CTR','Average position','Top queries']
        : isGa4
          ? ['Sessions','Active users','Key events','Landing-page detail']
          : [
            'Search/Maps impressions',
            'Call clicks',
            'Website clicks',
            'Direction requests',
            'Bookings',
            'Messages',
            'Food orders',
            'Menu clicks',
          ],
      evidenceState: 'not-measured' as const,
      latencyMs: 0,
    };
    await persistProviderCheck(workspace.id, businessId, failed);
    await log(
      workspace.id,
      businessId,
      actor,
      'provider-measurements-failed',
      failed.message,
    );
    throw error;
  }
}

export async function runProductAction(
  ownerEmail: string,
  actor: string,
  action: ProductAction,
  businessId: string,
  taskId?: string,
) {
  const actions: Record<
    ProductAction,
    () => Promise<void>
  > = {
    "run-scan": async () => {
      const { workspace, business } = await businessFor(ownerEmail, businessId);
      if (business.status === 'pending-approval') throw new Error('Confirm the exact business identity before starting research.');
      const workflow = await import('./research-requests');
      await workflow.ensureResearchRequestSchema();
      const request = await env.DB.prepare("SELECT id FROM research_requests WHERE workspace_id=? AND selected_business_id=? AND identity_state='confirmed' ORDER BY updated_at DESC LIMIT 1").bind(workspace.id, businessId).first<{ id: string }>();
      if (!request) throw new Error('Capture and explicitly confirm this business in the shared Research workspace before researching it. Existing records and dossiers remain available.');
      await workflow.processResearchJob(ownerEmail, request.id);
    },
    "generate-strategy": () =>
      generateStrategy(ownerEmail, actor, businessId),
    "approve-strategy": () => approveStrategy(ownerEmail, actor, businessId),
    "generate-site": () => generateSiteRevision(ownerEmail, actor, businessId),
    "approve-deploy": () => approveDeploy(ownerEmail, actor, businessId),
    "generate-content": () => generateContent(ownerEmail, actor, businessId),
    "generate-authority": () =>
      generateAuthority(ownerEmail, actor, businessId),
    "refresh-progress": () =>
      refreshProgress(ownerEmail, actor, businessId),
    "complete-task": () =>
      completeTask(ownerEmail, actor, businessId, taskId),
  };
  const execute = actions[action];
  if (!execute) throw new Error("Unsupported product action.");
  await execute();
}

export async function createContentRevision(
  ownerEmail: string,
  actor: string,
  input: { businessId: string; contentItemId: string },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const db = getDb();
  const item = await db.query.contentItems.findFirst({
    where: eq(contentItems.id, input.contentItemId),
  });
  if (!item || item.businessId !== business.id) {
    throw new Error("Content brief not found in this dossier.");
  }
  if (item.contentType === "Google Business Profile post") {
    throw new Error(
      "Local profile posts use their own approval workflow and cannot become an article revision.",
    );
  }
  const [existing, latestScan, scanFindings, approvedStrategy] =
    await Promise.all([
      db
        .select()
        .from(contentRevisions)
        .where(eq(contentRevisions.contentItemId, item.id)),
      db.query.scans.findFirst({
        where: eq(scans.businessId, business.id),
        orderBy: [desc(scans.createdAt)],
      }),
      db
        .select()
        .from(findings)
        .where(eq(findings.businessId, business.id))
        .orderBy(desc(findings.createdAt))
        .limit(20),
      db.query.strategies.findFirst({
        where: and(
          eq(strategies.businessId, business.id),
          eq(strategies.status, "approved"),
        ),
        orderBy: [desc(strategies.createdAt)],
      }),
    ]);
  const evidence = {
    business: {
      name: business.name,
      category: business.category,
      city: business.city,
      country: business.country,
      website: business.website,
      phone: business.phone,
      address: business.address,
      primaryGoal: business.primaryGoal,
    },
    content: {
      title: item.title,
      contentType: item.contentType,
      targetQuery: item.targetQuery,
      intent: item.intent,
      brief: item.brief,
    },
    approvedStrategy: approvedStrategy
      ? {
          headline: approvedStrategy.headline,
          positioning: approvedStrategy.positioning,
          approvedAt: approvedStrategy.approvedAt,
        }
      : null,
    latestScan: latestScan
      ? {
          id: latestScan.id,
          source: latestScan.source,
          evidenceState: latestScan.evidenceState,
          summary: latestScan.summary,
          capturedAt: latestScan.createdAt,
        }
      : null,
    findings: scanFindings.map((finding) => ({
      pillar: finding.pillar,
      title: finding.title,
      detail: finding.detail,
      evidenceState: finding.evidenceState,
      source: finding.source,
    })),
  };
  const aiRouter = await getAIRouterSummary(workspace.id);
  const routerAvailable = aiRouter.routes.some((route) =>
    route.enabled && route.status === "connected" && route.taskClasses.includes("copywriting")
  );
  const [primaryConnection, primarySummary] = routerAvailable
    ? [null, null] as const
    : await Promise.all([resolvePrimaryAIConnection(workspace.id), primaryAIConnectionSummary(workspace.id)]);
  if (!routerAvailable && primarySummary && !primaryConnection) {
    throw new Error("Verify the saved AI connection in Controls before generating AI content.");
  }
  const apiKey = routerAvailable || primaryConnection ? "" : runtimeValue("OPENAI_API_KEY");
  let routedContent: Awaited<ReturnType<typeof runAITaskText>> | null = null;
  const model = routerAvailable
    ? "Task router"
    : primaryConnection
      ? `${primaryConnection.providerLabel} · ${primaryConnection.model}`
      : apiKey
        ? runtimeValue("OPENAI_MODEL") || "gpt-5.6"
        : "Growth OS local production template";
  const generator = routerAvailable
    ? "ai-task-router"
    : primaryConnection
      ? primaryConnection.providerId
      : apiKey
        ? "openai-runtime-fallback"
        : "local-template";
  const document = routerAvailable
    ? await generatePrimaryAIProductionDraft({
        providerLabel: "Growth OS AI Router",
        evidence,
        generate: async (system, prompt, maxTokens) => {
          routedContent = await runAITaskText({
            workspaceId: workspace.id, businessId: business.id, taskClass: "copywriting",
            riskClass: "normal", system, prompt, maxTokens,
            validateText: (raw) => { parseProductionResponse(raw, evidence, "Growth OS AI Router"); },
          });
          return routedContent.text;
        },
      })
    : primaryConnection
      ? await generatePrimaryAIProductionDraft({
          providerLabel: primaryConnection.providerLabel, evidence,
          generate: (system, prompt, maxTokens) => runPrimaryAIText(primaryConnection, system, prompt, maxTokens),
        })
      : apiKey
        ? await generateOpenAIProductionDraft({
            apiKey, model: runtimeValue("OPENAI_MODEL") || "gpt-5.6",
            safetyIdentifier: (await sha256(ownerEmail)).slice(0, 64), evidence,
          })
        : buildLocalProductionDraft(evidence);
  const quality = evaluateProductionDraft(document, generator);
  const revisionId = id("content_revision");
  const revision = existing.length + 1;
  const timestamp = now();
  await db.insert(contentRevisions).values({
    id: revisionId,
    workspaceId: workspace.id,
    businessId: business.id,
    contentItemId: item.id,
    revision,
    status: "draft",
    generator,
    model,
    title: document.title,
    slug: document.slug,
    metaTitle: document.metaTitle,
    metaDescription: document.metaDescription,
    excerpt: document.excerpt,
    contentJson: JSON.stringify(document),
    contentHtml: renderProductionHtml(document),
    schemaJson: JSON.stringify(productionSchemaRecommendation(document)),
    claimsJson: JSON.stringify(document.claims),
    qualityJson: JSON.stringify(quality),
    approvalNote: "",
    approvedBy: "",
    approvedAt: null,
    updatedAt: timestamp,
  });
  await db
    .update(contentItems)
    .set({ status: "production-draft" })
    .where(eq(contentItems.id, item.id));
  await log(
    workspace.id,
    business.id,
    actor,
    "content-production-generated",
    `Generated production revision ${revision} with ${generator}; public publishing remains blocked.`,
  );
  if (apiKey) {
    await recordUsage({
      workspaceId: workspace.id,
      businessId: business.id,
      meter: "provider",
      referenceId: revisionId,
      source: `openai-content:${model}`,
      metadata: { contentItemId: item.id, revision },
    });
  }
  return revisionId;
}

export async function reviewContentRevision(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    contentRevisionId: string;
    action: "approve" | "reject";
    note?: string;
  },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const db = getDb();
  const revision = await db.query.contentRevisions.findFirst({
    where: eq(contentRevisions.id, input.contentRevisionId),
  });
  if (!revision || revision.businessId !== business.id) {
    throw new Error("Content revision not found in this dossier.");
  }
  if (input.action === "approve") {
    const quality = (() => {
      try {
        return JSON.parse(revision.qualityJson) as ContentQualityCheck[];
      } catch {
        return [];
      }
    })();
    if (!quality.length || quality.some((check) => check.state === "fail")) {
      throw new Error(
        "Resolve every failed production quality gate before approval.",
      );
    }
    const timestamp = now();
    await db
      .update(contentRevisions)
      .set({ status: "superseded", updatedAt: timestamp })
      .where(
        and(
          eq(contentRevisions.contentItemId, revision.contentItemId),
          eq(contentRevisions.status, "approved"),
        ),
      );
    await db
      .update(contentRevisions)
      .set({
        status: "approved",
        approvalNote:
          textValue(input.note, 1_500) ||
          "Owner reviewed the exact draft, proof gate and release checklist.",
        approvedBy: actor,
        approvedAt: timestamp,
        updatedAt: timestamp,
      })
      .where(eq(contentRevisions.id, revision.id));
    await db
      .update(contentItems)
      .set({ status: "production-approved" })
      .where(eq(contentItems.id, revision.contentItemId));
  } else {
    await db
      .update(contentRevisions)
      .set({
        status: "rejected",
        approvalNote:
          textValue(input.note, 1_500) || "Rejected for editorial revision.",
        approvedBy: actor,
        approvedAt: null,
        updatedAt: now(),
      })
      .where(eq(contentRevisions.id, revision.id));
    await db
      .update(contentItems)
      .set({ status: "production-draft" })
      .where(eq(contentItems.id, revision.contentItemId));
  }
  await log(
    workspace.id,
    business.id,
    actor,
    `content-production-${input.action}`,
    `${input.action} recorded for production revision ${revision.revision}.`,
  );
}

function wordpressDraftRequest(
  business: Business,
  item: typeof contentItems.$inferSelect,
  revision: typeof contentRevisions.$inferSelect,
) {
  return {
    title: revision.title,
    content: revision.contentHtml,
    excerpt: revision.excerpt,
    status: "draft" as const,
    sourceContentItemId: item.id,
    sourceContentRevisionId: revision.id,
    sourceContentRevision: revision.revision,
    targetQuery: item.targetQuery,
    metaTitle: revision.metaTitle,
    metaDescription: revision.metaDescription,
    schemaRecommendation: jsonRecord(revision.schemaJson),
    truthBoundary:
      "Private WordPress draft from an explicitly approved Growth OS production revision. Public release and final claim verification remain inside the editorial workflow.",
    businessName: business.name,
  };
}

export async function prepareWordPressDelivery(
  ownerEmail: string,
  actor: string,
  input: { businessId: string; contentItemId: string },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const item = await getDb().query.contentItems.findFirst({
    where: eq(contentItems.id, input.contentItemId),
  });
  if (!item || item.businessId !== business.id) {
    throw new Error("Content draft not found in this dossier.");
  }
  if (item.contentType === "Google Business Profile post") {
    throw new Error(
      "Google Business Profile posts cannot be sent to WordPress.",
    );
  }
  const revision = await getDb().query.contentRevisions.findFirst({
    where: and(
      eq(contentRevisions.contentItemId, item.id),
      eq(contentRevisions.status, "approved"),
    ),
    orderBy: [desc(contentRevisions.createdAt)],
  });
  if (!revision) {
    throw new Error(
      "Generate and approve a production revision before preparing WordPress delivery.",
    );
  }
  const request = wordpressDraftRequest(business, item, revision);
  const existing = await getDb().query.deliveryJobs.findFirst({
    where: and(
      eq(deliveryJobs.contentRevisionId, revision.id),
      eq(deliveryJobs.channel, "wordpress"),
    ),
  });
  const timestamp = now();
  if (existing) {
    if (existing.status === "draft_published") return existing.id;
    await getDb()
      .update(deliveryJobs)
      .set({
        status: "awaiting_approval",
        requestJson: JSON.stringify(request),
        responseJson: "{}",
        error: "",
        approvedBy: "",
        approvedAt: null,
        updatedAt: timestamp,
      })
      .where(eq(deliveryJobs.id, existing.id));
    await log(
      workspace.id,
      business.id,
      actor,
      "wordpress-draft-reprepared",
      `Rebuilt the private WordPress delivery request for ${item.title}.`,
    );
    return existing.id;
  }
  await assertWorkspaceEntitlement(ownerEmail, "delivery");
  const jobId = id("delivery");
  await getDb().insert(deliveryJobs).values({
    id: jobId,
    workspaceId: workspace.id,
    businessId: business.id,
    contentItemId: item.id,
    contentRevisionId: revision.id,
    channel: "wordpress",
    status: "awaiting_approval",
    requestJson: JSON.stringify(request),
    updatedAt: timestamp,
  });
  await recordUsage({
    workspaceId: workspace.id,
    businessId: business.id,
    meter: "delivery",
    referenceId: jobId,
    source: "wordpress-draft-prepared",
  });
  await log(
    workspace.id,
    business.id,
    actor,
    "wordpress-draft-prepared",
    `Prepared ${item.title} for approval; nothing was sent to WordPress.`,
  );
  return jobId;
}

export async function runDeliveryAction(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    deliveryJobId: string;
    action: "approve" | "reject" | "publish-draft";
  },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const job = await getDb().query.deliveryJobs.findFirst({
    where: eq(deliveryJobs.id, input.deliveryJobId),
  });
  if (!job || job.businessId !== business.id) {
    throw new Error("Delivery request not found in this dossier.");
  }
  const timestamp = now();
  if (input.action === "approve") {
    if (!['awaiting_approval', 'rejected'].includes(job.status)) {
      throw new Error("Only a waiting or rejected draft can be approved.");
    }
    await getDb()
      .update(deliveryJobs)
      .set({
        status: "approved",
        approvedBy: actor,
        approvedAt: timestamp,
        error: "",
        updatedAt: timestamp,
      })
      .where(eq(deliveryJobs.id, job.id));
  } else if (input.action === "reject") {
    if (!['awaiting_approval', 'approved', 'failed'].includes(job.status)) {
      throw new Error("This delivery request cannot be rejected now.");
    }
    await getDb()
      .update(deliveryJobs)
      .set({ status: "rejected", updatedAt: timestamp })
      .where(eq(deliveryJobs.id, job.id));
  } else {
    if (
      job.status !== "approved" &&
      !(job.status === "failed" && job.approvedAt)
    ) {
      throw new Error("Approve this exact WordPress draft before sending it.");
    }
    const request = jsonRecord(job.requestJson);
    const sourceContentRevisionId = textValue(
      request.sourceContentRevisionId,
      240,
    );
    const sourceRevision = sourceContentRevisionId
      ? await getDb().query.contentRevisions.findFirst({
          where: eq(contentRevisions.id, sourceContentRevisionId),
        })
      : null;
    if (
      !sourceRevision ||
      sourceRevision.businessId !== business.id ||
      sourceRevision.contentItemId !== job.contentItemId ||
      sourceRevision.id !== job.contentRevisionId ||
      sourceRevision.status !== "approved"
    ) {
      throw new Error(
        "Rebuild this request from the currently approved production revision before delivery.",
      );
    }
    const title = textValue(request.title, 240);
    const content =
      typeof request.content === "string" ? request.content : "";
    const excerpt = textValue(request.excerpt, 500);
    if (!title || !content) {
      throw new Error("The approved delivery request is incomplete.");
    }
    await getDb()
      .update(deliveryJobs)
      .set({ status: "publishing", error: "", updatedAt: timestamp })
      .where(eq(deliveryJobs.id, job.id));
    try {
      const result = await publishWordPressDraft({ title, content, excerpt });
      const completedAt = now();
      await getDb()
        .update(deliveryJobs)
        .set({
          status: "draft_published",
          targetUrl: result.link,
          externalId: result.id,
          responseJson: JSON.stringify(result),
          error: "",
          publishedAt: completedAt,
          updatedAt: completedAt,
        })
        .where(eq(deliveryJobs.id, job.id));
      await getDb()
        .update(contentItems)
        .set({ status: "wordpress-draft" })
        .where(eq(contentItems.id, job.contentItemId));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "WordPress delivery failed.";
      await getDb()
        .update(deliveryJobs)
        .set({ status: "failed", error: message, updatedAt: now() })
        .where(eq(deliveryJobs.id, job.id));
      throw error;
    }
  }
  await log(
    workspace.id,
    business.id,
    actor,
    `wordpress-delivery-${input.action}`,
    `${input.action} recorded for the private WordPress draft request.`,
  );
}

const profilePostActionTypes = new Set([
  "ACTION_TYPE_UNSPECIFIED",
  "BOOK",
  "ORDER",
  "SHOP",
  "LEARN_MORE",
  "SIGN_UP",
  "CALL",
]);

function cleanProfilePostSummary(value: unknown) {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\t ]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 1_500);
}

function profilePostActionUrl(value: unknown) {
  const url = safePublicUrl(value);
  if (!url) throw new Error("Enter a public HTTP(S) call-to-action URL.");
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".invalid") ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) ||
    host.includes(":") ||
    parsed.username ||
    parsed.password ||
    !host.includes(".")
  ) {
    throw new Error("Enter a real public website URL for the profile post.");
  }
  return parsed.toString();
}

export async function prepareGoogleBusinessProfilePost(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    contentItemId: string;
    summary: string;
    languageCode?: string;
    actionType?: string;
    actionUrl?: string;
  },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const item = await getDb().query.contentItems.findFirst({
    where: eq(contentItems.id, input.contentItemId),
  });
  if (
    !item ||
    item.businessId !== business.id ||
    item.contentType !== "Google Business Profile post"
  ) {
    throw new Error("Choose a Google Business Profile post from this dossier.");
  }
  const summary = cleanProfilePostSummary(input.summary);
  if (summary.length < 20) {
    throw new Error("Write at least 20 characters for the exact profile post.");
  }
  const languageCode = textValue(input.languageCode, 20) || "en";
  if (!/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(languageCode)) {
    throw new Error("Use a valid language code such as en, lt or en-GB.");
  }
  const actionType = textValue(input.actionType, 40) || "LEARN_MORE";
  if (!profilePostActionTypes.has(actionType)) {
    throw new Error("Choose a supported Google Business Profile action.");
  }
  const callToAction =
    actionType === "ACTION_TYPE_UNSPECIFIED"
      ? undefined
      : actionType === "CALL"
        ? { actionType: "CALL" as const }
        : {
            actionType: actionType as
              | "BOOK"
              | "ORDER"
              | "SHOP"
              | "LEARN_MORE"
              | "SIGN_UP",
            url: profilePostActionUrl(input.actionUrl || business.website),
          };
  const payload = {
    languageCode,
    summary,
    topicType: "STANDARD" as const,
    ...(callToAction ? { callToAction } : {}),
  };
  const sourceBriefHash = await sha256(item.brief);
  const payloadHash = await sha256(JSON.stringify(payload));
  const request = {
    payload,
    payloadHash,
    sourceBriefHash,
    sourceContentItemId: item.id,
    title: item.title,
    businessName: business.name,
    truthBoundary:
      "Exact Google Business Profile payload prepared for owner approval. Growth OS never publishes it during generation, preparation or approval.",
  };
  const existing = await getDb().query.deliveryJobs.findFirst({
    where: and(
      eq(deliveryJobs.contentItemId, item.id),
      eq(deliveryJobs.channel, "google-business-profile"),
    ),
    orderBy: [desc(deliveryJobs.createdAt)],
  });
  const timestamp = now();
  if (existing) {
    if (existing.status === "published") return existing.id;
    await getDb()
      .update(deliveryJobs)
      .set({
        status: "awaiting_approval",
        requestJson: JSON.stringify(request),
        responseJson: "{}",
        targetUrl: "",
        externalId: "",
        error: "",
        approvedBy: "",
        approvedAt: null,
        publishedAt: null,
        updatedAt: timestamp,
      })
      .where(eq(deliveryJobs.id, existing.id));
    await log(
      workspace.id,
      business.id,
      actor,
      "business-profile-post-reprepared",
      `Rebuilt the exact Google Business Profile payload for ${item.title}; nothing was published.`,
    );
    return existing.id;
  }
  await assertWorkspaceEntitlement(ownerEmail, "delivery");
  const jobId = id("delivery");
  await getDb().insert(deliveryJobs).values({
    id: jobId,
    workspaceId: workspace.id,
    businessId: business.id,
    contentItemId: item.id,
    contentRevisionId: null,
    channel: "google-business-profile",
    status: "awaiting_approval",
    requestJson: JSON.stringify(request),
    updatedAt: timestamp,
  });
  await recordUsage({
    workspaceId: workspace.id,
    businessId: business.id,
    meter: "delivery",
    referenceId: jobId,
    source: "business-profile-post-prepared",
  });
  await log(
    workspace.id,
    business.id,
    actor,
    "business-profile-post-prepared",
    `Prepared ${item.title} for exact-payload approval; nothing was published.`,
  );
  return jobId;
}

export async function runGoogleBusinessProfilePostAction(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    deliveryJobId: string;
    action: "approve" | "reject" | "publish";
  },
) {
  if (!["approve", "reject", "publish"].includes(input.action)) {
    throw new Error("Choose approve, reject or publish for this profile post.");
  }
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const job = await getDb().query.deliveryJobs.findFirst({
    where: eq(deliveryJobs.id, input.deliveryJobId),
  });
  if (
    !job ||
    job.businessId !== business.id ||
    job.channel !== "google-business-profile"
  ) {
    throw new Error("Google Business Profile delivery request not found.");
  }
  const timestamp = now();
  if (input.action === "approve") {
    if (!["awaiting_approval", "rejected"].includes(job.status)) {
      throw new Error("Only a waiting or rejected profile post can be approved.");
    }
    await getDb()
      .update(deliveryJobs)
      .set({
        status: "approved",
        approvedBy: actor,
        approvedAt: timestamp,
        error: "",
        updatedAt: timestamp,
      })
      .where(eq(deliveryJobs.id, job.id));
  } else if (input.action === "reject") {
    if (!["awaiting_approval", "approved", "failed"].includes(job.status)) {
      throw new Error("This profile post cannot be rejected now.");
    }
    await getDb()
      .update(deliveryJobs)
      .set({ status: "rejected", updatedAt: timestamp })
      .where(eq(deliveryJobs.id, job.id));
  } else {
    if (job.status !== "approved" && !(job.status === "failed" && job.approvedAt)) {
      throw new Error("Approve this exact profile post before publishing it.");
    }
    const request = jsonRecord(job.requestJson);
    const payloadRecord = recordValue(request.payload);
    const summary = cleanProfilePostSummary(payloadRecord.summary);
    const languageCode = textValue(payloadRecord.languageCode, 20);
    const topicType = textValue(payloadRecord.topicType, 20);
    const callToActionRecord = recordValue(payloadRecord.callToAction);
    const actionType = textValue(callToActionRecord.actionType, 40);
    if (!summary || !languageCode || topicType !== "STANDARD") {
      throw new Error("The approved profile-post payload is incomplete.");
    }
    const payload = {
      languageCode,
      summary,
      topicType: "STANDARD" as const,
      ...(actionType
        ? {
            callToAction: {
              actionType: actionType as
                | "ACTION_TYPE_UNSPECIFIED"
                | "BOOK"
                | "ORDER"
                | "SHOP"
                | "LEARN_MORE"
                | "SIGN_UP"
                | "CALL",
              ...(callToActionRecord.url
                ? { url: profilePostActionUrl(callToActionRecord.url) }
                : {}),
            },
          }
        : {}),
    };
    const currentItem = await getDb().query.contentItems.findFirst({
      where: eq(contentItems.id, job.contentItemId),
    });
    if (
      !currentItem ||
      currentItem.businessId !== business.id ||
      currentItem.contentType !== "Google Business Profile post" ||
      (await sha256(currentItem.brief)) !== textValue(request.sourceBriefHash, 100) ||
      (await sha256(JSON.stringify(payload))) !== textValue(request.payloadHash, 100)
    ) {
      throw new Error(
        "The source brief or exact payload changed. Rebuild and approve this profile post before publishing.",
      );
    }
    await getDb()
      .update(deliveryJobs)
      .set({ status: "publishing", error: "", updatedAt: timestamp })
      .where(eq(deliveryJobs.id, job.id));
    try {
      const { credential } = await resolveGoogleBusinessProfileCredential(
        workspace.id,
        business.id,
      );
      const result = await publishGoogleBusinessProfilePost(
        payload,
        credential,
      );
      const completedAt = now();
      await getDb()
        .update(deliveryJobs)
        .set({
          status: "published",
          targetUrl: result.searchUrl,
          externalId: result.name,
          responseJson: JSON.stringify(result),
          error: "",
          publishedAt: completedAt,
          updatedAt: completedAt,
        })
        .where(eq(deliveryJobs.id, job.id));
      await getDb()
        .update(contentItems)
        .set({ status: "profile-post-published" })
        .where(eq(contentItems.id, job.contentItemId));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Google Business Profile publishing failed.";
      await getDb()
        .update(deliveryJobs)
        .set({ status: "failed", error: message, updatedAt: now() })
        .where(eq(deliveryJobs.id, job.id));
      throw error;
    }
  }
  await log(
    workspace.id,
    business.id,
    actor,
    `business-profile-post-${input.action}`,
    `${input.action} recorded for the exact Google Business Profile payload.`,
  );
}

const profileStarRatings: Record<string, number> = {
  ONE: 1,
  TWO: 2,
  THREE: 3,
  FOUR: 4,
  FIVE: 5,
};

const profileReviewRetentionMs = 30 * 86_400_000;

function validProfileTimestamp(value: unknown) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
    return "";
  }
  return value;
}

function cleanProfileReviewReply(value: unknown) {
  if (typeof value !== "string") return "";
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\t ]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function profileReviewEvidence(review: {
  providerReviewName: string;
  reviewId: string;
  starRating: number;
  comment: string;
  reviewCreateTime: string;
  reviewUpdateTime: string;
  existingReplyComment: string;
  existingReplyUpdateTime: string | null;
  existingReplyState: string;
  existingReplyPolicyViolation: string;
}) {
  return {
    providerReviewName: review.providerReviewName,
    reviewId: review.reviewId,
    starRating: review.starRating,
    comment: review.comment,
    reviewCreateTime: review.reviewCreateTime,
    reviewUpdateTime: review.reviewUpdateTime,
    existingReplyComment: review.existingReplyComment,
    existingReplyUpdateTime: review.existingReplyUpdateTime,
    existingReplyState: review.existingReplyState,
    existingReplyPolicyViolation: review.existingReplyPolicyViolation,
  };
}

async function profileReviewEvidenceHash(
  review: Parameters<typeof profileReviewEvidence>[0],
) {
  return sha256(JSON.stringify(profileReviewEvidence(review)));
}

export async function syncWorkspaceGoogleBusinessProfileReviews(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const startedAt = Date.now();
  const { credential } = await resolveGoogleBusinessProfileCredential(
    workspace.id,
    business.id,
  );
  const result = await syncGoogleBusinessProfileReviews(credential);
  const db = getDb();
  const existingRows = await db
    .select()
    .from(businessProfileReviews)
    .where(
      and(
        eq(businessProfileReviews.workspaceId, workspace.id),
        eq(businessProfileReviews.businessId, business.id),
      ),
    );
  const existingByName = new Map(
    existingRows.map((review) => [review.providerReviewName, review]),
  );
  const observedAt = result.observedAt;
  const expiresAt = new Date(
    Date.parse(observedAt) + profileReviewRetentionMs,
  ).toISOString();
  let imported = 0;
  const seen = new Set<string>();
  for (const sourceReview of result.reviews) {
    const providerReviewName = textValue(sourceReview.name, 700);
    const reviewId =
      textValue(sourceReview.reviewId, 500) ||
      providerReviewName.split("/").pop() ||
      "";
    const reviewCreateTime = validProfileTimestamp(sourceReview.createTime);
    const reviewUpdateTime = validProfileTimestamp(sourceReview.updateTime);
    if (
      !providerReviewName ||
      !reviewId ||
      !reviewCreateTime ||
      !reviewUpdateTime ||
      seen.has(providerReviewName)
    ) {
      continue;
    }
    seen.add(providerReviewName);
    const reviewerIsAnonymous = Boolean(sourceReview.reviewer?.isAnonymous);
    const reviewerDisplayName = reviewerIsAnonymous
      ? "Anonymous reviewer"
      : textValue(sourceReview.reviewer?.displayName, 240) || "Google reviewer";
    const normalized = {
      providerReviewName,
      reviewId,
      reviewerDisplayName,
      reviewerProfilePhotoUrl: safePublicUrl(
        sourceReview.reviewer?.profilePhotoUrl,
      ),
      reviewerIsAnonymous,
      starRating: profileStarRatings[sourceReview.starRating || ""] || 0,
      comment:
        typeof sourceReview.comment === "string" ? sourceReview.comment : "",
      reviewCreateTime,
      reviewUpdateTime,
      existingReplyComment:
        typeof sourceReview.reviewReply?.comment === "string"
          ? sourceReview.reviewReply.comment
          : "",
      existingReplyUpdateTime:
        validProfileTimestamp(sourceReview.reviewReply?.updateTime) || null,
      existingReplyState: textValue(
        sourceReview.reviewReply?.reviewReplyState,
        80,
      ),
      existingReplyPolicyViolation: textValue(
        sourceReview.reviewReply?.policyViolation,
        160,
      ),
      reviewReplyUrl: safePublicUrl(sourceReview.reviewReplyUrl),
      source: result.source,
      observedAt,
      expiresAt,
      updatedAt: observedAt,
    };
    const evidenceHash = await profileReviewEvidenceHash(normalized);
    const existing = existingByName.get(providerReviewName);
    if (existing) {
      const evidenceChanged =
        Boolean(existing.sourceReviewHash) &&
        existing.sourceReviewHash !== evidenceHash &&
        ["awaiting_approval", "approved", "failed"].includes(
          existing.draftStatus,
        );
      await db
        .update(businessProfileReviews)
        .set({
          ...normalized,
          evidenceHash,
          ...(evidenceChanged
            ? {
                draftStatus: "rejected",
                approvedBy: "",
                approvedAt: null,
                error:
                  "Google review evidence changed after this reply was prepared. Rebuild and approve the reply again.",
              }
            : {}),
        })
        .where(eq(businessProfileReviews.id, existing.id));
    } else {
      await db.insert(businessProfileReviews).values({
        id: id("gbp_review"),
        workspaceId: workspace.id,
        businessId: business.id,
        ...normalized,
        evidenceHash,
      });
    }
    imported += 1;
  }
  await db
    .delete(businessProfileReviews)
    .where(
      and(
        eq(businessProfileReviews.workspaceId, workspace.id),
        lt(businessProfileReviews.expiresAt, observedAt),
      ),
    );
  const importMessage = `Imported ${imported} real review${imported === 1 ? "" : "s"} from the configured Google Business Profile${result.truncated ? ` (latest ${imported} of ${result.totalReviewCount})` : ""}.`;
  await persistProviderCheck(workspace.id, business.id, {
    providerId: "business-profile",
    status: "connected",
    message: importMessage,
    capabilities: [
      "Account access",
      "Real review inbox",
      "Approved review replies",
      "Approved local posts",
    ],
    evidenceState: "observed",
    latencyMs: Date.now() - startedAt,
  });
  await recordUsage({
    workspaceId: workspace.id,
    businessId: business.id,
    meter: "provider",
    referenceId: `gbp-review-sync:${business.id}:${observedAt}`,
    source: "google-business-profile-review-sync",
    metadata: {
      imported,
      totalReviewCount: result.totalReviewCount,
      averageRating: result.averageRating,
      truncated: result.truncated,
    },
  });
  const activeReviewRows = await db
    .select()
    .from(businessProfileReviews)
    .where(and(eq(businessProfileReviews.workspaceId, workspace.id), eq(businessProfileReviews.businessId, business.id)))
    .orderBy(desc(businessProfileReviews.reviewUpdateTime));
  const rated = activeReviewRows.filter((review) => Number(review.starRating) > 0);
  const latestReview = activeReviewRows[0] || null;
  const reviewSummary = {
    totalReviewCount: Number(result.totalReviewCount || activeReviewRows.length),
    importedReviewCount: activeReviewRows.length,
    averageRating: Number.isFinite(Number(result.averageRating))
      ? Number(result.averageRating)
      : rated.length
        ? rated.reduce((sum, review) => sum + Number(review.starRating || 0), 0) / rated.length
        : null,
    latestReviewId: latestReview?.reviewId || "",
    latestReviewUpdateTime: latestReview?.reviewUpdateTime || null,
    latestStarRating: latestReview ? Number(latestReview.starRating || 0) : null,
    unresolvedLowRatingCount: activeReviewRows.filter((review) => Number(review.starRating || 0) > 0 && Number(review.starRating || 0) <= 2 && !String(review.existingReplyComment || "").trim()).length,
  };
  await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId: business.id,
    scanId: `business-profile-reviews:${business.id}:${observedAt}`,
    claims: [{
      field: "business.profile.review.summary",
      value: reviewSummary,
      provenance: "google-first-party",
      qualityState: "verified",
      provider: "google-business-profile",
      observedAt,
      scope: { locationName: credential.locationName },
      note: "First-party Google Business Profile review aggregate used for change monitoring. Reviewer identity and comment text are not duplicated into canonical monitoring evidence.",
    }],
  });
  await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId: business.id,
    business: { name: business.name, website: business.website, phone: business.phone, address: business.address, category: business.category },
  });
  await log(
    workspace.id,
    business.id,
    actor,
    "business-profile-reviews-synced",
    `${importMessage} Cached API content expires after 30 days. No reply was prepared or published.`,
  );
  return { imported, totalReviewCount: result.totalReviewCount, averageRating: result.averageRating, reviewSummary };
}

export async function syncWorkspaceGoogleBusinessProfileLocationState(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const { credential } = await resolveGoogleBusinessProfileCredential(workspace.id, business.id);
  const state = await observeGoogleBusinessProfileLocationState(credential);
  const claims = await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId: business.id,
    scanId: `business-profile-location:${business.id}:${state.observedAt}`,
    claims: [{
      field: "business.profile.location.state",
      value: {
        locationName: state.locationName,
        title: state.title,
        phoneNumbers: state.phoneNumbers,
        websiteUri: state.websiteUri,
        storefrontAddress: state.storefrontAddress,
        categories: state.categories,
        regularHours: state.regularHours,
        specialHours: state.specialHours,
        serviceArea: state.serviceArea,
        openInfo: state.openInfo,
      },
      provenance: "google-first-party",
      qualityState: "verified",
      provider: "google-business-profile",
      observedAt: state.observedAt,
      scope: { locationName: state.locationName },
      note: "Authorized Google Business Profile business-information snapshot for deterministic change monitoring.",
    }],
  });
  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: workspace.id,
    businessId: business.id,
    business: { name: business.name, website: business.website, phone: business.phone, address: business.address, category: business.category },
  });
  await log(workspace.id, business.id, actor, "business-profile-location-synced", `Observed the authorized Google Business Profile location state for ${state.locationName}. No Business Profile field was changed.`);
  return { state, canonicalEvidence: { claimCount: claims.length, twinSchemaVersion: twin.schemaVersion } };
}

export async function prepareGoogleBusinessProfileReviewReply(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    profileReviewId: string;
    comment: string;
  },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const review = await getDb().query.businessProfileReviews.findFirst({
    where: eq(businessProfileReviews.id, input.profileReviewId),
  });
  if (
    !review ||
    review.workspaceId !== workspace.id ||
    review.businessId !== business.id
  ) {
    throw new Error("Google Business Profile review not found.");
  }
  if (Date.parse(review.expiresAt) <= Date.now()) {
    throw new Error("This temporary review evidence expired. Sync reviews again.");
  }
  const comment = cleanProfileReviewReply(input.comment);
  const byteLength = new TextEncoder().encode(comment).byteLength;
  if (!comment || byteLength > 4_096) {
    throw new Error("A Google review reply must contain 1–4096 UTF-8 bytes.");
  }
  if (review.draftStatus === "not_prepared") {
    await assertWorkspaceEntitlement(ownerEmail, "delivery");
  }
  const payloadHash = await sha256(JSON.stringify({ comment }));
  const sourceReviewHash = await profileReviewEvidenceHash(review);
  const timestamp = now();
  await getDb()
    .update(businessProfileReviews)
    .set({
      draftComment: comment,
      draftStatus: "awaiting_approval",
      draftPayloadHash: payloadHash,
      sourceReviewHash,
      approvedBy: "",
      approvedAt: null,
      publishedAt: null,
      responseJson: "{}",
      error: "",
      updatedAt: timestamp,
    })
    .where(eq(businessProfileReviews.id, review.id));
  await recordUsage({
    workspaceId: workspace.id,
    businessId: business.id,
    meter: "delivery",
    referenceId: `gbp-review-reply:${review.id}`,
    source: "business-profile-review-reply-prepared",
  });
  await log(
    workspace.id,
    business.id,
    actor,
    "business-profile-review-reply-prepared",
    `Prepared an exact reply to review ${review.reviewId} for approval; Google was not called.`,
  );
  return review.id;
}

export async function runGoogleBusinessProfileReviewReplyAction(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    profileReviewId: string;
    action: "approve" | "reject" | "publish";
  },
) {
  if (!["approve", "reject", "publish"].includes(input.action)) {
    throw new Error("Choose approve, reject or publish for this review reply.");
  }
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const review = await getDb().query.businessProfileReviews.findFirst({
    where: eq(businessProfileReviews.id, input.profileReviewId),
  });
  if (
    !review ||
    review.workspaceId !== workspace.id ||
    review.businessId !== business.id
  ) {
    throw new Error("Google Business Profile review not found.");
  }
  const timestamp = now();
  if (input.action === "approve") {
    if (!["awaiting_approval", "rejected"].includes(review.draftStatus)) {
      throw new Error("Only a waiting or rejected review reply can be approved.");
    }
    await getDb()
      .update(businessProfileReviews)
      .set({
        draftStatus: "approved",
        approvedBy: actor,
        approvedAt: timestamp,
        error: "",
        updatedAt: timestamp,
      })
      .where(eq(businessProfileReviews.id, review.id));
  } else if (input.action === "reject") {
    if (
      !["awaiting_approval", "approved", "failed"].includes(
        review.draftStatus,
      )
    ) {
      throw new Error("This review reply cannot be rejected now.");
    }
    await getDb()
      .update(businessProfileReviews)
      .set({ draftStatus: "rejected", updatedAt: timestamp })
      .where(eq(businessProfileReviews.id, review.id));
  } else {
    if (
      review.draftStatus !== "approved" &&
      !(review.draftStatus === "failed" && review.approvedAt)
    ) {
      throw new Error("Approve this exact review reply before publishing it.");
    }
    if (Date.parse(review.expiresAt) <= Date.now()) {
      throw new Error("This temporary review evidence expired. Sync reviews again.");
    }
    const comment = cleanProfileReviewReply(review.draftComment);
    const currentPayloadHash = await sha256(JSON.stringify({ comment }));
    const currentSourceHash = await profileReviewEvidenceHash(review);
    if (
      !comment ||
      currentPayloadHash !== review.draftPayloadHash ||
      currentSourceHash !== review.sourceReviewHash
    ) {
      throw new Error(
        "The review evidence or exact reply changed. Rebuild and approve this reply before publishing.",
      );
    }
    await getDb()
      .update(businessProfileReviews)
      .set({ draftStatus: "publishing", error: "", updatedAt: timestamp })
      .where(eq(businessProfileReviews.id, review.id));
    try {
      const result = await publishGoogleBusinessProfileReviewReply(
        review.providerReviewName,
        comment,
        (
          await resolveGoogleBusinessProfileCredential(
            workspace.id,
            business.id,
          )
        ).credential,
      );
      const completedAt = now();
      const confirmedReview = {
        ...review,
        existingReplyComment: result.comment,
        existingReplyUpdateTime: result.updateTime,
        existingReplyState: result.reviewReplyState,
        existingReplyPolicyViolation: result.policyViolation,
      };
      await getDb()
        .update(businessProfileReviews)
        .set({
          existingReplyComment: result.comment,
          existingReplyUpdateTime: result.updateTime,
          existingReplyState: result.reviewReplyState,
          existingReplyPolicyViolation: result.policyViolation,
          evidenceHash: await profileReviewEvidenceHash(confirmedReview),
          observedAt: completedAt,
          expiresAt: new Date(
            Date.parse(completedAt) + profileReviewRetentionMs,
          ).toISOString(),
          draftStatus: "published",
          responseJson: JSON.stringify(result),
          error:
            result.comment === comment
              ? ""
              : "Google returned different confirmed reply copy; the API response is shown as the source of truth.",
          publishedAt: completedAt,
          updatedAt: completedAt,
        })
        .where(eq(businessProfileReviews.id, review.id));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Google Business Profile review reply failed.";
      await getDb()
        .update(businessProfileReviews)
        .set({ draftStatus: "failed", error: message, updatedAt: now() })
        .where(eq(businessProfileReviews.id, review.id));
      throw error;
    }
  }
  await log(
    workspace.id,
    business.id,
    actor,
    `business-profile-review-reply-${input.action}`,
    `${input.action} recorded for review ${review.reviewId}; publishing only occurs on the separate publish action.`,
  );
}

function validatedPublisherUrl(value: string) {
  const safe = safePublicUrl(value);
  if (!safe) throw new Error("Enter the publisher’s public HTTP(S) URL.");
  const url = new URL(safe);
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".invalid") ||
    host.endsWith(".example") ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) ||
    host.includes(":") ||
    Boolean(url.username) ||
    Boolean(url.password) ||
    !host.includes(".") ||
    (host.includes("google.") && url.pathname.startsWith("/search"))
  ) {
    throw new Error(
      "Enter the real publisher website, not a search-results or local URL.",
    );
  }
  return url.toString();
}

const authorityQualificationKeys = [
  "audienceRelevant",
  "recentlyActive",
  "legitimateOwnership",
  "contactVerified",
  "manipulativeTermsRejected",
] as const;

function authorityQualification(value: unknown) {
  const record = recordValue(value);
  return Object.fromEntries(
    authorityQualificationKeys.map((key) => [key, record[key] === true]),
  ) as Record<(typeof authorityQualificationKeys)[number], boolean>;
}

function fullyQualified(value: ReturnType<typeof authorityQualification>) {
  return authorityQualificationKeys.every((key) => value[key]);
}

export async function createAuthorityTarget(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    authorityProspectId: string;
    publisherName: string;
    publisherUrl: string;
    contactChannel: string;
    contactValue: string;
    discoverySource: string;
    evidenceNote: string;
  },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const prospect = await getDb().query.authorityProspects.findFirst({
    where: eq(authorityProspects.id, input.authorityProspectId),
  });
  if (!prospect || prospect.businessId !== business.id) {
    throw new Error("Choose an authority research brief from this dossier.");
  }
  const publisherName = textValue(input.publisherName, 180);
  const publisherUrl = validatedPublisherUrl(input.publisherUrl);
  const contactChannel = textValue(input.contactChannel, 80);
  const contactValue = textValue(input.contactValue, 240);
  const discoverySource = textValue(input.discoverySource, 80);
  const evidenceNote = textValue(input.evidenceNote, 1_200);
  if (!publisherName || !contactChannel || !contactValue || !discoverySource) {
    throw new Error("Publisher, contact and discovery source are required.");
  }
  if (evidenceNote.length < 20) {
    throw new Error(
      "Add a short evidence note explaining where this publisher was found and why it is relevant.",
    );
  }
  const candidates = await getDb()
    .select()
    .from(authorityTargets)
    .where(eq(authorityTargets.businessId, business.id));
  const existing = candidates.find(
    (target) =>
      target.publisherUrl.toLowerCase() === publisherUrl.toLowerCase(),
  );
  const timestamp = now();
  if (existing) {
    await getDb()
      .update(authorityTargets)
      .set({
        authorityProspectId: prospect.id,
        opportunityType: prospect.opportunityType,
        publisherName,
        contactChannel,
        contactValue,
        discoverySource,
        evidenceNote,
        status: "candidate",
        risk: "review",
        reviewNote: "",
        qualifiedBy: "",
        qualifiedAt: null,
        updatedAt: timestamp,
      })
      .where(eq(authorityTargets.id, existing.id));
    return existing.id;
  }
  const targetId = id("authority_target");
  await getDb().insert(authorityTargets).values({
    id: targetId,
    workspaceId: workspace.id,
    businessId: business.id,
    authorityProspectId: prospect.id,
    opportunityType: prospect.opportunityType,
    publisherName,
    publisherUrl,
    contactChannel,
    contactValue,
    discoverySource,
    evidenceNote,
    qualificationJson: JSON.stringify(authorityQualification({})),
    status: "candidate",
    risk: "review",
    updatedAt: timestamp,
  });
  await log(
    workspace.id,
    business.id,
    actor,
    "authority-target-recorded",
    `Recorded ${publisherName} as an unqualified candidate from ${discoverySource}; no backlink or relationship was claimed.`,
  );
  return targetId;
}

export async function reviewAuthorityTarget(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    authorityTargetId: string;
    action: "qualify" | "reject";
    qualification?: Record<string, boolean>;
    note?: string;
  },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const target = await getDb().query.authorityTargets.findFirst({
    where: eq(authorityTargets.id, input.authorityTargetId),
  });
  if (!target || target.businessId !== business.id) {
    throw new Error("Authority candidate not found in this dossier.");
  }
  const timestamp = now();
  const note = textValue(input.note, 1_000);
  if (input.action === "reject") {
    if (note.length < 8) {
      throw new Error("Record why this publisher was rejected.");
    }
    await getDb()
      .update(authorityTargets)
      .set({
        status: "rejected",
        risk: "blocked",
        reviewNote: note,
        qualifiedBy: "",
        qualifiedAt: null,
        updatedAt: timestamp,
      })
      .where(eq(authorityTargets.id, target.id));
  } else {
    const qualification = authorityQualification(input.qualification);
    if (!fullyQualified(qualification)) {
      throw new Error(
        "Complete every qualification check before this publisher can enter outreach.",
      );
    }
    await getDb()
      .update(authorityTargets)
      .set({
        qualificationJson: JSON.stringify(qualification),
        status: "qualified",
        risk: "low",
        reviewNote: note,
        qualifiedBy: actor,
        qualifiedAt: timestamp,
        updatedAt: timestamp,
      })
      .where(eq(authorityTargets.id, target.id));
  }
  await log(
    workspace.id,
    business.id,
    actor,
    `authority-target-${input.action}`,
    `${input.action} recorded for ${target.publisherName}; this is a qualification decision, not a backlink claim.`,
  );
}

function hostMatches(candidate: string, expected: string) {
  const left = candidate.toLowerCase().replace(/^www\./, "");
  const right = expected.toLowerCase().replace(/^www\./, "");
  return (
    left === right ||
    left.endsWith(`.${right}`) ||
    right.endsWith(`.${left}`)
  );
}

function comparableUrl(value: string) {
  const url = new URL(value);
  url.hash = "";
  url.hostname = url.hostname.toLowerCase();
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
  return url.toString();
}

function decodeHtml(value: string) {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">");
}

async function readLimitedBody(response: Response, maximum = 1_500_000) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let output = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maximum) {
      await reader.cancel();
      throw new Error("The evidence page is too large to verify safely.");
    }
    output += decoder.decode(value, { stream: true });
  }
  return output + decoder.decode();
}

async function fetchPublicEvidencePage(sourceUrl: string) {
  let current = validatedPublisherUrl(sourceUrl);
  for (let redirect = 0; redirect < 3; redirect += 1) {
    const response = await fetchPublicWebsite(current);
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) return { response, html: "", responseUrl: current };
      current = validatedPublisherUrl(new URL(location, current).toString());
      continue;
    }
    const contentType = response.headers.get("content-type") || "";
    if (
      response.ok &&
      !contentType.includes("html") &&
      !contentType.includes("text/plain") &&
      !contentType.includes("xhtml")
    ) {
      throw new Error("The evidence URL did not return a readable web page.");
    }
    return {
      response,
      html: response.ok ? await readLimitedBody(response) : "",
      responseUrl: current,
    };
  }
  throw new Error("The evidence page redirected too many times.");
}

function backlinkEvidence(html: string, pageUrl: string, destinationUrl: string) {
  const expected = comparableUrl(destinationUrl);
  const anchorPattern = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(anchorPattern)) {
    const attributes = match[1] || "";
    const hrefMatch = attributes.match(
      /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i,
    );
    const rawHref = decodeHtml(
      hrefMatch?.[1] || hrefMatch?.[2] || hrefMatch?.[3] || "",
    );
    if (!rawHref) continue;
    try {
      const resolved = comparableUrl(new URL(rawHref, pageUrl).toString());
      if (resolved !== expected) continue;
      const relMatch = attributes.match(
        /\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i,
      );
      return {
        verified: true,
        anchorText: decodeHtml(match[2].replace(/<[^>]*>/g, " "))
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 300),
        relAttributes: (
          relMatch?.[1] ||
          relMatch?.[2] ||
          relMatch?.[3] ||
          ""
        )
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 180),
      };
    } catch {
      continue;
    }
  }
  return { verified: false, anchorText: "", relAttributes: "" };
}

function entityEvidence(
  html: string,
  business: Business,
  evidenceType: "citation" | "mention",
) {
  const visibleText = decodeHtml(
    html
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]*>/g, " "),
  )
    .replace(/\s+/g, " ")
    .toLowerCase();
  const nameFound = visibleText.includes(business.name.toLowerCase());
  const localSignals = [business.city, business.address, business.phone]
    .map((value) => value.replace(/\s+/g, " ").trim().toLowerCase())
    .filter((value) => value.length >= 4)
    .filter((value) => visibleText.includes(value));
  return {
    verified:
      evidenceType === "mention"
        ? nameFound
        : nameFound && localSignals.length > 0,
    nameFound,
    localSignals,
  };
}

async function recordAuthorityContentLearning(input: {
  workspaceId: string;
  businessId: string;
  outreach: typeof outreachDrafts.$inferSelect | null;
  placementId: string;
  evidenceType: "backlink" | "citation" | "mention";
  status: "verified" | "missing" | "unreachable";
  wasPreviouslyVerified: boolean;
  sourceUrl: string;
  observedAt: string;
}) {
  const artifactId = input.outreach?.contentArtifactId || "";
  if (!artifactId) return null;
  const outcomeType = input.status === "verified"
    ? input.evidenceType === "backlink" ? "verified-backlink" : input.evidenceType
    : input.wasPreviouslyVerified && input.status === "missing"
      ? "lost-placement"
      : null;
  if (!outcomeType) return null;
  try {
    const repositories = createD1ContentIntelligenceRepositories();
    return await recordArtifactOutcome({
      repositories,
      scope: { workspaceId: input.workspaceId, businessId: input.businessId },
      artifactId,
      outcome: {
        outcomeType,
        measured: true,
        valueText: input.status,
        evidenceIds: [`authority-placement:${input.placementId}`],
        sourceKind: "authority-verification",
        sourceRef: input.sourceUrl,
        verified: true,
        observedAt: input.observedAt,
      },
    });
  } catch {
    // Learning is advisory and must never make authoritative placement verification fail.
    return null;
  }
}

export async function verifyAuthorityPlacement(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    authorityTargetId?: string;
    outreachDraftId?: string;
    placementId?: string;
    evidenceType?: "backlink" | "citation" | "mention";
    sourceUrl?: string;
    destinationUrl?: string;
  },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const existing = input.placementId
    ? await getDb().query.authorityPlacements.findFirst({
        where: eq(authorityPlacements.id, input.placementId),
      })
    : null;
  if (existing && existing.businessId !== business.id) {
    throw new Error("Placement evidence not found in this dossier.");
  }
  const authorityTargetId = existing?.authorityTargetId || input.authorityTargetId;
  if (!authorityTargetId) throw new Error("Choose a qualified publisher.");
  const target = await getDb().query.authorityTargets.findFirst({
    where: eq(authorityTargets.id, authorityTargetId),
  });
  if (!target || target.businessId !== business.id || target.status !== "qualified") {
    throw new Error("Qualify this real publisher before checking placement evidence.");
  }
  const evidenceTypeValue = existing?.evidenceType || input.evidenceType;
  if (
    !evidenceTypeValue ||
    !["backlink", "citation", "mention"].includes(evidenceTypeValue)
  ) {
    throw new Error("Choose backlink, citation or mention evidence.");
  }
  const evidenceType = evidenceTypeValue as
    | "backlink"
    | "citation"
    | "mention";
  const sourceUrl = validatedPublisherUrl(existing?.sourceUrl || input.sourceUrl || "");
  if (!hostMatches(new URL(sourceUrl).hostname, new URL(target.publisherUrl).hostname)) {
    throw new Error("The evidence page must belong to the qualified publisher.");
  }
  let destinationUrl = existing?.destinationUrl || input.destinationUrl || "";
  if (evidenceType === "backlink") {
    if (!destinationUrl) destinationUrl = business.website;
    destinationUrl = validatedPublisherUrl(destinationUrl);
    if (!business.website) {
      throw new Error("Add the business website before verifying a backlink.");
    }
    if (
      !hostMatches(
        new URL(destinationUrl).hostname,
        new URL(validatedPublisherUrl(business.website)).hostname,
      )
    ) {
      throw new Error("The backlink destination must belong to this business website.");
    }
  } else if (destinationUrl) {
    destinationUrl = validatedPublisherUrl(destinationUrl);
  }
  const outreach = input.outreachDraftId
    ? await getDb().query.outreachDrafts.findFirst({
        where: eq(outreachDrafts.id, input.outreachDraftId),
      })
    : existing?.outreachDraftId
      ? await getDb().query.outreachDrafts.findFirst({
          where: eq(outreachDrafts.id, existing.outreachDraftId),
        })
      : null;
  if (
    outreach &&
    (outreach.businessId !== business.id ||
      outreach.authorityTargetId !== target.id)
  ) {
    throw new Error("The outreach record does not match this publisher.");
  }
  const timestamp = now();
  let status: "verified" | "missing" | "unreachable" = "unreachable";
  let httpStatus = 0;
  let anchorText = "";
  let relAttributes = "";
  let evidence: Record<string, unknown> = {
    checkedAt: timestamp,
    rule: "No placement is recorded without live page evidence.",
  };
  try {
    const page = await fetchPublicEvidencePage(sourceUrl);
    httpStatus = page.response.status;
    if (!page.response.ok) {
      status = "missing";
      evidence = {
        ...evidence,
        responseUrl: page.responseUrl,
        reason: `Publisher returned HTTP ${httpStatus}.`,
      };
    } else if (evidenceType === "backlink") {
      const result = backlinkEvidence(page.html, page.responseUrl, destinationUrl);
      status = result.verified ? "verified" : "missing";
      anchorText = result.anchorText;
      relAttributes = result.relAttributes;
      evidence = {
        ...evidence,
        responseUrl: page.responseUrl,
        destinationUrl,
        exactLinkFound: result.verified,
      };
    } else {
      const result = entityEvidence(page.html, business, evidenceType);
      status = result.verified ? "verified" : "missing";
      evidence = {
        ...evidence,
        responseUrl: page.responseUrl,
        businessNameFound: result.nameFound,
        matchedLocalSignals: result.localSignals,
      };
    }
  } catch (error) {
    evidence = {
      ...evidence,
      reason:
        error instanceof Error ? error.message : "Evidence page was unreachable.",
    };
  }
  const duplicateRows = await getDb()
    .select()
    .from(authorityPlacements)
    .where(eq(authorityPlacements.authorityTargetId, target.id));
  const record =
    existing ||
    duplicateRows.find(
      (row) =>
        row.evidenceType === evidenceType &&
        row.sourceUrl === sourceUrl &&
        row.destinationUrl === destinationUrl,
    );
  const values = {
    outreachDraftId: outreach?.id || record?.outreachDraftId || null,
    status,
    httpStatus,
    anchorText,
    relAttributes,
    evidenceJson: JSON.stringify(evidence),
    checkedAt: timestamp,
    firstVerifiedAt:
      status === "verified"
        ? record?.firstVerifiedAt || timestamp
        : record?.firstVerifiedAt || null,
    lastVerifiedAt:
      status === "verified" ? timestamp : record?.lastVerifiedAt || null,
    updatedAt: timestamp,
  };
  const placementId = record?.id || id("authority_placement");
  if (record) {
    await getDb()
      .update(authorityPlacements)
      .set(values)
      .where(eq(authorityPlacements.id, record.id));
  } else {
    await getDb().insert(authorityPlacements).values({
      id: placementId,
      workspaceId: workspace.id,
      businessId: business.id,
      authorityTargetId: target.id,
      evidenceType,
      sourceUrl,
      destinationUrl,
      ...values,
    });
  }
  if (outreach) {
    await getDb()
      .update(outreachDrafts)
      .set({
        placementState: status,
        updatedAt: timestamp,
      })
      .where(eq(outreachDrafts.id, outreach.id));
  }
  await recordAuthorityContentLearning({
    workspaceId: workspace.id,
    businessId: business.id,
    outreach: outreach || null,
    placementId,
    evidenceType,
    status,
    wasPreviouslyVerified: Boolean(record?.firstVerifiedAt),
    sourceUrl,
    observedAt: timestamp,
  });
  await log(
    workspace.id,
    business.id,
    actor,
    `authority-evidence-${status}`,
    `${evidenceType} evidence for ${target.publisherName} checked live: ${status}.`,
  );
  return placementId;
}

export async function createOutreachDraft(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    authorityTargetId: string;
  },
  options?: { engine?: boolean },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const target = await getDb().query.authorityTargets.findFirst({
    where: eq(authorityTargets.id, input.authorityTargetId),
  });
  if (!target || target.businessId !== business.id) {
    throw new Error("Choose a real publisher from this dossier.");
  }
  if (target.status !== "qualified") {
    throw new Error("Complete the publisher qualification gate before outreach.");
  }
  const prospect = await getDb().query.authorityProspects.findFirst({
    where: eq(authorityProspects.id, target.authorityProspectId),
  });
  if (!prospect || prospect.businessId !== business.id) {
    throw new Error("The authority research brief is no longer available.");
  }
  const publisherName = target.publisherName;
  const publisherUrl = validatedPublisherUrl(target.publisherUrl);
  const contactChannel = target.contactChannel;
  const contactValue = target.contactValue;
  const rationale = jsonRecord(prospect.rationale);
  const pitchAngle =
    textValue(rationale.pitchAngle, 800) ||
    `a useful contribution about ${business.category.toLowerCase()} in ${business.city}`;
  const targetAsset =
    textValue(rationale.targetAsset, 300) || business.website || business.name;
  const legacySubject = `Editorial idea for ${publisherName}: ${business.category} in ${business.city}`;
  const legacyBody = [
    `Hello ${publisherName} team,`,
    "",
    `I’m preparing a fact-checked contribution for ${business.name}, a ${business.category.toLowerCase()} business in ${business.city}.`,
    `The proposed angle is: ${pitchAngle}`,
    `If this is relevant to your readers, may I send a short outline built around ${targetAsset}? We will follow your editorial rules, disclose the business relationship and will not request an undisclosed paid link.`,
    "",
    "No placement is assumed; this message is only a request to review an idea.",
  ].join("\n");
  // BLOCKER 2 slice: engine:true routes this draft through the grounded
  // ContentArtifactEngine (backlink-outreach generator, keyless deterministic
  // composition) and persists the artifact, setting the previously dead
  // outreach_drafts.content_artifact_id column. The legacy deterministic
  // template remains the default path.
  let subject = legacySubject;
  let body = legacyBody;
  let contentArtifactId = "";
  if (options?.engine) {
    const snapshot = await generateEngineBacklinkOutreachArtifact({
      workspaceId: workspace.id,
      businessId: business.id,
      businessName: business.name,
      city: business.city,
      language: "en",
      audience: `${publisherName} editorial team`,
      requestedBy: actor,
      target: {
        ...target,
        status: target.status as AuthorityTarget["status"],
        risk: target.risk as AuthorityTarget["risk"],
      },
      relationshipReason: pitchAngle,
      targetAsset,
      assetUrl: publisherUrl || null,
      contactName: null,
    });
    subject = snapshot.subject;
    body = snapshot.body;
    contentArtifactId = snapshot.contentArtifactId;
  }
  const candidates = await getDb()
    .select()
    .from(outreachDrafts)
    .where(eq(outreachDrafts.businessId, business.id));
  const existing = candidates.find(
    (draft) =>
      draft.authorityTargetId === target.id &&
      draft.status !== "sent_manual",
  );
  const timestamp = now();
  if (existing) {
    await getDb()
      .update(outreachDrafts)
      .set({
        publisherName,
        contactChannel,
        contactValue,
        subject,
        body,
        authorityTargetId: target.id,
        status: "draft",
        approvalNote: "",
        approvedBy: "",
        approvedAt: null,
        contentArtifactId,
        updatedAt: timestamp,
      })
      .where(eq(outreachDrafts.id, existing.id));
    return existing.id;
  }
  await assertWorkspaceEntitlement(ownerEmail, "outreach");
  const draftId = id("outreach");
  await getDb().insert(outreachDrafts).values({
    id: draftId,
    workspaceId: workspace.id,
    businessId: business.id,
    authorityProspectId: prospect.id,
    authorityTargetId: target.id,
    publisherName,
    publisherUrl,
    contactChannel,
    contactValue,
    subject,
    body,
    contentArtifactId,
    status: "draft",
    placementState: "not-claimed",
    updatedAt: timestamp,
  });
  await recordUsage({
    workspaceId: workspace.id,
    businessId: business.id,
    meter: "outreach",
    referenceId: draftId,
    source: "manual-outreach-draft",
  });
  await log(
    workspace.id,
    business.id,
    actor,
    "outreach-draft-created",
    `Prepared an unsent outreach draft for ${publisherName}; no placement was claimed.`,
  );
  return draftId;
}

async function ensureOutreachFollowUps(
  workspaceId: string,
  businessId: string,
  draft: typeof outreachDrafts.$inferSelect,
  sentAt: string,
) {
  const existing = await getDb()
    .select()
    .from(authorityFollowUps)
    .where(eq(authorityFollowUps.outreachDraftId, draft.id));
  const schedule = [
    {
      sequence: 1,
      afterDays: 5,
      subject: `Following up: ${draft.subject}`,
      body: [
        `Hello ${draft.publisherName} team,`,
        "",
        "I wanted to follow up on the editorial idea below in case it is relevant to your audience.",
        "There is no obligation and no placement is assumed. If the idea is not a fit, a short no is completely fine.",
      ].join("\n"),
    },
    {
      sequence: 2,
      afterDays: 12,
      subject: `Closing the loop: ${draft.subject}`,
      body: [
        `Hello ${draft.publisherName} team,`,
        "",
        "I’m closing the loop on this idea. If it would help your readers, I can send the fact-checked outline; otherwise I will not follow up again.",
        "No placement or link is expected.",
      ].join("\n"),
    },
  ];
  const rows = schedule
    .filter(
      (item) => !existing.some((followUp) => followUp.sequence === item.sequence),
    )
    .map((item) => ({
      id: id("authority_followup"),
      workspaceId,
      businessId,
      outreachDraftId: draft.id,
      sequence: item.sequence,
      dueAt: new Date(
        new Date(sentAt).getTime() + item.afterDays * 86_400_000,
      ).toISOString(),
      subject: item.subject,
      body: item.body,
      status: "planned",
      updatedAt: sentAt,
    }));
  if (rows.length) await getDb().insert(authorityFollowUps).values(rows);
}

export async function runOutreachAction(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    outreachDraftId: string;
    action: "approve" | "reject" | "mark-sent-manual";
    note?: string;
  },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const draft = await getDb().query.outreachDrafts.findFirst({
    where: eq(outreachDrafts.id, input.outreachDraftId),
  });
  if (!draft || draft.businessId !== business.id) {
    throw new Error("Outreach draft not found in this dossier.");
  }
  const timestamp = now();
  const note = textValue(input.note, 1_000);
  if (input.action === "approve") {
    if (!['draft', 'rejected'].includes(draft.status)) {
      throw new Error("Only a draft or rejected message can be approved.");
    }
    await getDb()
      .update(outreachDrafts)
      .set({
        status: "approved",
        approvalNote: note,
        approvedBy: actor,
        approvedAt: timestamp,
        updatedAt: timestamp,
      })
      .where(eq(outreachDrafts.id, draft.id));
  } else if (input.action === "reject") {
    if (!['draft', 'approved'].includes(draft.status)) {
      throw new Error("This outreach record cannot be rejected now.");
    }
    await getDb()
      .update(outreachDrafts)
      .set({ status: "rejected", approvalNote: note, updatedAt: timestamp })
      .where(eq(outreachDrafts.id, draft.id));
  } else {
    if (draft.status !== "approved") {
      throw new Error(
        "Approve the message first, then confirm only after you send it yourself.",
      );
    }
    await getDb()
      .update(outreachDrafts)
      .set({
        status: "sent_manual",
        sentAt: timestamp,
        placementState: "not-claimed",
        updatedAt: timestamp,
      })
      .where(eq(outreachDrafts.id, draft.id));
    await ensureOutreachFollowUps(
      workspace.id,
      business.id,
      draft,
      timestamp,
    );
  }
  await log(
    workspace.id,
    business.id,
    actor,
    `outreach-${input.action}`,
    `${input.action} recorded for ${draft.publisherName}. No backlink or placement was claimed.`,
  );
}

export async function runAuthorityFollowUpAction(
  ownerEmail: string,
  actor: string,
  input: {
    businessId: string;
    followUpId: string;
    action: "mark-sent-manual" | "skip";
    note?: string;
  },
) {
  const { workspace, business } = await businessFor(
    ownerEmail,
    input.businessId,
  );
  const followUp = await getDb().query.authorityFollowUps.findFirst({
    where: eq(authorityFollowUps.id, input.followUpId),
  });
  if (!followUp || followUp.businessId !== business.id) {
    throw new Error("Follow-up record not found in this dossier.");
  }
  if (followUp.status !== "planned") {
    throw new Error("This follow-up has already been resolved.");
  }
  const timestamp = now();
  await getDb()
    .update(authorityFollowUps)
    .set({
      status: input.action === "mark-sent-manual" ? "sent_manual" : "skipped",
      note: textValue(input.note, 1_000),
      completedAt: timestamp,
      updatedAt: timestamp,
    })
    .where(eq(authorityFollowUps.id, followUp.id));
  await log(
    workspace.id,
    business.id,
    actor,
    `authority-follow-up-${input.action}`,
    `${input.action} recorded for follow-up ${followUp.sequence}; Growth OS did not send it automatically.`,
  );
}

export async function getWorkspaceSnapshot(
  ownerEmail: string,
  request?: Request,
  focusedBusinessId = "",
): Promise<WorkspaceSnapshot> {
  const db = getDb();
  const workspace = await ensureWorkspace(ownerEmail);
  await copyLegacyScanEvidence(workspace.id,focusedBusinessId);
  const branding = await db.query.workspaceBranding.findFirst({
    where: eq(workspaceBranding.workspaceId, workspace.id),
  });
  const businessRows = await db
    .select()
    .from(businesses)
    .where(
      and(
        eq(businesses.workspaceId, workspace.id),
        ...(focusedBusinessId ? [eq(businesses.id,focusedBusinessId)] : []),
        // Maps-discovered candidates wait in the approval queue; they are not
        // workspace dossiers until the operator approves them.
        ne(businesses.status, "pending-approval"),
      ),
    )
    .orderBy(desc(businesses.updatedAt));
  await db
    .delete(businessProfileReviews)
    .where(
      and(
        eq(businessProfileReviews.workspaceId, workspace.id),
        lt(businessProfileReviews.expiresAt, now()),
      ),
    );
  const ids = businessRows.map((item) => item.id);
  // A subquery uses a constant number of binds even for agency workspaces.
  const businessScope = db.select({ id: businesses.id }).from(businesses).where(and(
    eq(businesses.workspaceId, workspace.id), ...(focusedBusinessId?[eq(businesses.id,focusedBusinessId)]:[]), ne(businesses.status, "pending-approval")));
  const empty = (): never[] => [];
  const scoped = <T>(query: Promise<T[]>) => (ids.length ? query : empty());
  const [
    scanRows,
    findingRows,
    taskRows,
    strategyRows,
    websiteRows,
    managedSiteRows,
    managedSiteReleaseRows,
    contentRows,
    contentRevisionRows,
    authorityRows,
    authorityTargetRows,
    authorityPlacementRows,
    authorityFollowUpRows,
    campaignRows,
    campaignAssetRows,
    campaignTaskRows,
    campaignApprovalRows,
    campaignExecutionRows,
    metricRows,
    providerMeasurementRows,
    analyticsRows,
    connectionCheckRows,
    providerConnectionRows,
    aiConnectionSummary,
    aiRouterSummary,
    usageRows,
    subscriptionRow,
    deliveryJobRows,
    businessProfileReviewRows,
    outreachDraftRows,
    eventRows,
    entitlement,
  ] = await Promise.all([
    scoped(
      db
        .select()
        .from(scans)
        .where(inArray(scans.businessId, businessScope))
        .orderBy(desc(scans.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(findings)
        .where(inArray(findings.businessId, businessScope))
        .orderBy(desc(findings.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(tasks)
        .where(inArray(tasks.businessId, businessScope))
        .orderBy(desc(tasks.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(strategies)
        .where(inArray(strategies.businessId, businessScope))
        .orderBy(desc(strategies.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(websiteRevisions)
        .where(inArray(websiteRevisions.businessId, businessScope))
        .orderBy(desc(websiteRevisions.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(managedSites)
        .where(inArray(managedSites.businessId, businessScope))
        .orderBy(desc(managedSites.updatedAt)),
    ),
    scoped(
      db
        .select()
        .from(managedSiteReleases)
        .where(inArray(managedSiteReleases.businessId, businessScope))
        .orderBy(desc(managedSiteReleases.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(contentItems)
        .where(inArray(contentItems.businessId, businessScope))
        .orderBy(desc(contentItems.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(contentRevisions)
        .where(inArray(contentRevisions.businessId, businessScope))
        .orderBy(desc(contentRevisions.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(authorityProspects)
        .where(inArray(authorityProspects.businessId, businessScope))
        .orderBy(desc(authorityProspects.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(authorityTargets)
        .where(inArray(authorityTargets.businessId, businessScope))
        .orderBy(desc(authorityTargets.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(authorityPlacements)
        .where(inArray(authorityPlacements.businessId, businessScope))
        .orderBy(desc(authorityPlacements.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(authorityFollowUps)
        .where(inArray(authorityFollowUps.businessId, businessScope))
        .orderBy(desc(authorityFollowUps.dueAt)),
    ),
    scoped(
      db
        .select()
        .from(campaignPlans)
        .where(inArray(campaignPlans.businessId, businessScope))
        .orderBy(desc(campaignPlans.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(campaignAssets)
        .where(inArray(campaignAssets.businessId, businessScope))
        .orderBy(desc(campaignAssets.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(campaignTasks)
        .where(inArray(campaignTasks.businessId, businessScope))
        .orderBy(desc(campaignTasks.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(campaignApprovals)
        .where(inArray(campaignApprovals.businessId, businessScope))
        .orderBy(desc(campaignApprovals.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(campaignExecutions)
        .where(inArray(campaignExecutions.businessId, businessScope))
        .orderBy(desc(campaignExecutions.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(metrics)
        .where(inArray(metrics.businessId, businessScope))
        .orderBy(desc(metrics.capturedAt)),
    ),
    scoped(
      db
        .select()
        .from(providerMeasurements)
        .where(inArray(providerMeasurements.businessId, businessScope))
        .orderBy(desc(providerMeasurements.capturedAt)),
    ),
    scoped(
      db
        .select()
        .from(privacyAnalyticsEvents)
        .where(inArray(privacyAnalyticsEvents.businessId, businessScope))
        .orderBy(desc(privacyAnalyticsEvents.occurredAt))
        .limit(2000),
    ),
    db
      .select()
      .from(providerConnectionChecks)
      .where(eq(providerConnectionChecks.workspaceId, workspace.id))
      .orderBy(desc(providerConnectionChecks.checkedAt))
      .limit(100),
    providerConnectionSummaries(workspace.id),
    primaryAIConnectionSummary(workspace.id),
    getAIRouterSummary(workspace.id),
    db
      .select()
      .from(usageEvents)
      .where(
        and(
          eq(usageEvents.workspaceId, workspace.id),
          gte(usageEvents.createdAt, currentUsagePeriodStart()),
        ),
      )
      .orderBy(desc(usageEvents.createdAt))
      .limit(2_500),
    db.query.subscriptions.findFirst({
      where: eq(subscriptions.workspaceId, workspace.id),
    }),
    scoped(
      db
        .select()
        .from(deliveryJobs)
        .where(inArray(deliveryJobs.businessId, businessScope))
        .orderBy(desc(deliveryJobs.createdAt)),
    ),
    scoped(
      db
        .select()
        .from(businessProfileReviews)
        .where(inArray(businessProfileReviews.businessId, businessScope))
        .orderBy(desc(businessProfileReviews.reviewUpdateTime)),
    ),
    scoped(
      db
        .select()
        .from(outreachDrafts)
        .where(inArray(outreachDrafts.businessId, businessScope))
        .orderBy(desc(outreachDrafts.createdAt)),
    ),
    db
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.workspaceId, workspace.id))
      .orderBy(desc(activityEvents.createdAt))
      .limit(20),
    entitlementFor(ownerEmail, workspace),
  ]);
  const analyticsCutoff = Date.now() - 30 * 86_400_000;
  const analytics = ids.map((businessId) => {
    const rows = analyticsRows.filter(
      (row) =>
        row.businessId === businessId &&
        new Date(row.occurredAt).getTime() >= analyticsCutoff,
    );
    return {
      businessId,
      periodDays: 30 as const,
      pageViews: rows.filter((row) => row.eventName === "page_view").length,
      sessions: new Set(rows.map((row) => row.sessionHash)).size,
      ctaClicks: rows.filter((row) => row.eventName === "cta_click").length,
      formStarts: rows.filter((row) => row.eventName === "form_start").length,
      formSubmits: rows.filter((row) => row.eventName === "form_submit").length,
      lastEventAt: rows[0]?.occurredAt || null,
    };
  });
  const onboardingSteps: WorkspaceSnapshot["onboarding"]["steps"] = [
    {
      id: "scan",
      title: "Capture the first evidence baseline",
      detail:
        "Complete a real website scan or import visible Google Maps evidence from Scout.",
      complete: scanRows.length > 0,
      view: "scan",
    },
    {
      id: "strategy",
      title: "Approve the growth thesis",
      detail:
        "Review the evidence-led positioning and explicitly approve the strategy.",
      complete: strategyRows.some((strategy) => strategy.status === "approved"),
      view: "dossier",
    },
    {
      id: "campaign",
      title: "Compile the 90-day system",
      detail:
        "Create the dependency-aware page, content, local and authority command queue.",
      complete: campaignRows.length > 0,
      view: "autopilot",
    },
    {
      id: "approval",
      title: "Approve the first generated asset",
      detail:
        "Run one automatic command and approve its exact evidence-gated output.",
      complete: campaignApprovalRows.some(
        (approval) => approval.decision === "approved",
      ),
      view: "autopilot",
    },
    {
      id: "delivery",
      title: "Complete a governed delivery",
      detail:
        "Send an approved private draft to WordPress; public release remains editorial.",
      complete: deliveryJobRows.some(
        (job) => job.status === "draft_published",
      ),
      view: "dossier",
    },
  ];
  const completedSteps = onboardingSteps.filter((step) => step.complete).length;
  const nextStep = onboardingSteps.find((step) => !step.complete) || null;
  const snapshot: WorkspaceSnapshot = {
    workspace,
    branding: branding || {
      workspaceId: workspace.id,
      brandName: workspace.name,
      accentColor: "#D47751",
      logoUrl: "",
      updatedAt: workspace.updatedAt,
    },
    businesses: businessRows as Business[],
    scans: scanRows as WorkspaceSnapshot["scans"],
    findings: findingRows as WorkspaceSnapshot["findings"],
    tasks: taskRows as WorkspaceSnapshot["tasks"],
    strategies: strategyRows as WorkspaceSnapshot["strategies"],
    websites: websiteRows as WorkspaceSnapshot["websites"],
    managedSites: managedSiteRows as WorkspaceSnapshot["managedSites"],
    managedSiteReleases:
      managedSiteReleaseRows as WorkspaceSnapshot["managedSiteReleases"],
    content: contentRows as WorkspaceSnapshot["content"],
    contentRevisions:
      contentRevisionRows as WorkspaceSnapshot["contentRevisions"],
    authority: authorityRows as WorkspaceSnapshot["authority"],
    authorityTargets:
      authorityTargetRows as WorkspaceSnapshot["authorityTargets"],
    authorityPlacements:
      authorityPlacementRows as WorkspaceSnapshot["authorityPlacements"],
    authorityFollowUps:
      authorityFollowUpRows as WorkspaceSnapshot["authorityFollowUps"],
    campaigns: campaignRows as CampaignPlan[],
    campaignAssets: campaignAssetRows as CampaignAsset[],
    campaignTasks:
      campaignTaskRows as WorkspaceSnapshot["campaignTasks"],
    campaignApprovals:
      campaignApprovalRows as WorkspaceSnapshot["campaignApprovals"],
    campaignExecutions:
      campaignExecutionRows as WorkspaceSnapshot["campaignExecutions"],
    metrics: metricRows as WorkspaceSnapshot["metrics"],
    connectionChecks:
      connectionCheckRows as WorkspaceSnapshot["connectionChecks"],
    providerConnections:
      providerConnectionRows as WorkspaceSnapshot["providerConnections"],
    aiProviderConnection: aiConnectionSummary,
    aiRouter: aiRouterSummary,
    providerMeasurements:
      providerMeasurementRows as WorkspaceSnapshot["providerMeasurements"],
    usage: usageRows as WorkspaceSnapshot["usage"],
    entitlement,
    subscription: subscriptionRow || null,
    deliveryJobs: deliveryJobRows as WorkspaceSnapshot["deliveryJobs"],
    businessProfileReviews:
      businessProfileReviewRows as WorkspaceSnapshot["businessProfileReviews"],
    outreachDrafts:
      outreachDraftRows as WorkspaceSnapshot["outreachDrafts"],
    onboarding: {
      completedSteps,
      totalSteps: 5,
      complete: completedSteps === onboardingSteps.length,
      nextStepId: nextStep?.id || null,
      steps: onboardingSteps,
    },
    access: {
      mode: ownerEmail.endsWith("@growth-os.local")
        ? "local-personal"
        : "hosted-identity",
      ownerEmail,
      memberEmail: ownerEmail,
      role: "owner",
      businessScope: "all",
      canOperate: true,
      canApprove: true,
      canManageTeam: true,
      canManageBilling: true,
      requireAuthConfigured:
        runtimeValue("GROWTH_OS_REQUIRE_AUTH").toLowerCase() === "true",
      platformBoundary: ownerEmail.endsWith("@growth-os.local")
        ? "Private local owner identity. The BAT launcher and local database remain on this machine."
        : "Hosted identity supplied by the protected Site access layer; every database query is scoped to this owner email.",
    },
    releaseReadiness: extensionReleaseReadiness(),
    analytics,
    integrations: await (async()=>{const readiness=await integrationReadiness(workspace.id);return integrationStates((connectionCheckRows as ProviderConnectionCheck[]).filter(check=>!readiness.updated[check.providerId]||check.checkedAt>=readiness.updated[check.providerId]),readiness.values);})(),
    activity: eventRows,
  };
  return request ? scopeWorkspaceSnapshot(request, snapshot) : snapshot;
}

export async function getSiteAsset(request: Request, ownerEmail: string, revisionId: string, path: string) {
  const revision = await getDb().query.websiteRevisions.findFirst({
    where: eq(websiteRevisions.id, revisionId),
  });
  if (!revision) return null;
  await assertRequestPermission(request, "read", revision.businessId);
  await businessFor(ownerEmail, revision.businessId);
  if (!env.BUCKET) return null;
  const safePath =
    !path || path === "/" ? "index.html" : path.replace(/^\/+/, "");
  if (safePath.includes("..")) return null;
  const object = await env.BUCKET.get(`${revision.artifactKey}/${safePath}`);
  if (!object) return null;
  const contentType =
    object.httpMetadata?.contentType ||
    (safePath.endsWith(".html")
      ? "text/html; charset=utf-8"
      : safePath.endsWith(".xml")
        ? "application/xml; charset=utf-8"
        : "text/plain; charset=utf-8");
  const textual =
    contentType.startsWith("text/") ||
    contentType.includes("xml") ||
    contentType.includes("json");
  const body = textual ? await object.text() : await object.arrayBuffer();
  return { body, contentType };
}

export async function getManagedSiteAsset(
  publicSlug: string,
  path: string,
  origin: string,
) {
  await ensureRuntimeSchema();
  const db = getDb();
  const site = await db.query.managedSites.findFirst({
    where: eq(managedSites.publicSlug, publicSlug),
  });
  if (!site || site.status !== "live" || !site.activeReleaseId || !env.BUCKET) {
    return null;
  }
  const release = await db.query.managedSiteReleases.findFirst({
    where: eq(managedSiteReleases.id, site.activeReleaseId),
  });
  if (!release || release.status !== "active") return null;
  const revision = await db.query.websiteRevisions.findFirst({
    where: eq(websiteRevisions.id, release.websiteRevisionId),
  });
  if (!revision || revision.businessId !== site.businessId) return null;
  const safePath =
    !path || path === "/" ? "index.html" : path.replace(/^\/+/, "");
  if (safePath.includes("..")) return null;
  const object = await env.BUCKET.get(`${revision.artifactKey}/${safePath}`);
  if (!object) return null;
  const requestOrigin = new URL(origin).origin;
  const baseHref = `/managed/${encodeURIComponent(site.publicSlug)}/`;
  const publicBase = `${requestOrigin}${baseHref}`;
  const contentType =
    object.httpMetadata?.contentType ||
    (safePath.endsWith(".html")
      ? "text/html; charset=utf-8"
      : safePath.endsWith(".xml")
        ? "application/xml; charset=utf-8"
        : "text/plain; charset=utf-8");
  const textual =
    contentType.startsWith("text/") ||
    contentType.includes("xml") ||
    contentType.includes("json");
  let body: string | ArrayBuffer = textual
    ? await object.text()
    : await object.arrayBuffer();
  if (safePath.endsWith(".html") && typeof body === "string") {
    body = publishHtml(body, {
      baseHref,
      canonicalUrl: `${publicBase}${safePath === "index.html" ? "" : safePath}`,
    });
  } else if (safePath === "robots.txt" && typeof body === "string") {
    body = `User-agent: *\nAllow: /\nSitemap: ${publicBase}sitemap.xml\n`;
  } else if (safePath === "sitemap.xml" && typeof body === "string") {
    body = body.replaceAll("{{PUBLIC_SITE_BASE}}", publicBase);
  } else if (safePath === "llms.txt" && typeof body === "string") {
    body = `${body.trim()}\n\nCanonical website: ${publicBase}\n`;
  }
  return {
    body,
    contentType,
    releaseId: release.id,
    releaseNumber: release.releaseNumber,
  };
}

export async function createDossierShare(
  ownerEmail: string,
  actor: string,
  businessId: string,
  input: {
    label?: string;
    permission?: DossierSharePermission;
    clientName?: string;
    clientEmail?: string;
    expiresInDays?: number;
  } = {},
) {
  const { workspace } = await businessFor(ownerEmail, businessId);
  await assertWorkspaceEntitlement(ownerEmail, "share");
  const permission: DossierSharePermission =
    input.permission === "review" ? "review" : "view";
  const clientName = textValue(input.clientName, 120);
  const clientEmail = textValue(input.clientEmail, 200).toLowerCase();
  if (clientEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
    throw new Error("Enter a valid client email or leave it empty.");
  }
  if (permission === "review" && !clientName) {
    throw new Error("Client name is required for a review link.");
  }
  const expiresInDays = [1, 7, 30, 90].includes(
    Number(input.expiresInDays),
  )
    ? Number(input.expiresInDays)
    : 30;
  const shareId = id("share");
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll(
    "-",
    "",
  );
  const timestamp = now();
  const expiresAt = new Date(
    Date.now() + expiresInDays * 86_400_000,
  ).toISOString();
  await getDb().insert(dossierShares).values({
    id: shareId,
    businessId,
    workspaceId: workspace.id,
    tokenHash: await sha256(token),
    label: textValue(input.label, 120) || `${clientName || "Client"} dossier`,
    permission,
    clientName,
    clientEmail,
    expiresAt,
    updatedAt: timestamp,
  });
  await log(
    workspace.id,
    businessId,
    actor,
    "dossier-shared",
    `Created a revocable ${expiresInDays}-day ${permission === "review" ? "client review" : "read-only"} dossier link.`,
  );
  await recordUsage({
    workspaceId: workspace.id,
    businessId,
    meter: "share",
    referenceId: shareId,
    source: "dossier-share",
  });
  const rows = await listDossierShares(ownerEmail, businessId);
  return {
    token,
    expiresAt,
    share: rows.find((row) => row.id === shareId)!,
  };
}

function dossierShareSummary(
  share: typeof dossierShares.$inferSelect,
  latestFeedback: DossierFeedback | null,
): DossierShareSummary {
  return {
    id: share.id,
    businessId: share.businessId,
    label: share.label,
    permission:
      share.permission === "review" ? "review" : "view",
    clientName: share.clientName,
    clientEmail: share.clientEmail,
    expiresAt: share.expiresAt,
    revokedAt: share.revokedAt,
    revokedBy: share.revokedBy,
    revocationNote: share.revocationNote,
    createdAt: share.createdAt,
    updatedAt: share.updatedAt,
    latestFeedback,
  };
}

export async function listDossierShares(
  ownerEmail: string,
  businessId: string,
): Promise<DossierShareSummary[]> {
  const { workspace } = await businessFor(ownerEmail, businessId);
  const db = getDb();
  const shareRows = await db
    .select()
    .from(dossierShares)
    .where(
      and(
        eq(dossierShares.workspaceId, workspace.id),
        eq(dossierShares.businessId, businessId),
      ),
    )
    .orderBy(desc(dossierShares.createdAt));
  if (!shareRows.length) return [];
  const feedbackRows = await db
    .select()
    .from(dossierFeedback)
    .where(inArray(dossierFeedback.shareId, shareRows.map((share) => share.id)))
    .orderBy(desc(dossierFeedback.createdAt));
  return shareRows.map((share) =>
    dossierShareSummary(
      share,
      (feedbackRows.find(
        (feedback) => feedback.shareId === share.id,
      ) as DossierFeedback | undefined) || null,
    ),
  );
}

export async function revokeDossierShare(
  ownerEmail: string,
  actor: string,
  businessId: string,
  shareId: string,
  note?: string,
) {
  const { workspace } = await businessFor(ownerEmail, businessId);
  const db = getDb();
  const share = await db.query.dossierShares.findFirst({
    where: and(
      eq(dossierShares.id, shareId),
      eq(dossierShares.workspaceId, workspace.id),
      eq(dossierShares.businessId, businessId),
    ),
  });
  if (!share) throw new Error("Dossier link was not found in this business.");
  if (!share.revokedAt) {
    const timestamp = now();
    await db
      .update(dossierShares)
      .set({
        revokedAt: timestamp,
        revokedBy: actor,
        revocationNote: textValue(note, 500),
        updatedAt: timestamp,
      })
      .where(eq(dossierShares.id, share.id));
    await log(
      workspace.id,
      businessId,
      actor,
      "dossier-share-revoked",
      `Revoked client dossier link “${share.label}”.`,
    );
  }
  return listDossierShares(ownerEmail, businessId);
}

async function dossierReviewSnapshot(input: {
  business: typeof businesses.$inferSelect;
  scan: typeof scans.$inferSelect | null;
  findings: Array<typeof findings.$inferSelect>;
  tasks: Array<typeof tasks.$inferSelect>;
  strategy: typeof strategies.$inferSelect | null;
  website: typeof websiteRevisions.$inferSelect | null;
  activeManagedRelease: typeof managedSiteReleases.$inferSelect | null;
  canonical?: {
    evidenceHash: string;
    compilerRunId: string;
    nextBestOpportunityId: string;
    nextBestActionId: string;
    selectedClaimCount: number;
    resolvedFactCount: number;
    conflictedFactCount: number;
  } | null;
  analysis?: {
    masterPlanArtifactId: string;
    currentArtifactIds: string[];
    staleArtifactTypes: string[];
  } | null;
}) {
  const snapshot = {
    schemaVersion: 1,
    business: {
      id: input.business.id,
      updatedAt: input.business.updatedAt,
      scores: input.canonical ? [] : [
        input.business.visibilityScore,
        input.business.websiteScore,
        input.business.localScore,
        input.business.authorityScore,
      ],
    },
    canonical: input.canonical || null,
    analysis: input.analysis || null,
    scan: input.scan
      ? {
          id: input.scan.id,
          createdAt: input.scan.createdAt,
          evidenceState: input.scan.evidenceState,
        }
      : null,
    strategy: input.strategy
      ? {
          id: input.strategy.id,
          status: input.strategy.status,
          headline: input.strategy.headline,
          positioning: input.strategy.positioning,
        }
      : null,
    website: input.website
      ? {
          id: input.website.id,
          revision: input.website.revision,
          status: input.website.status,
          artifactKey: input.website.artifactKey,
        }
      : null,
    activeManagedRelease: input.activeManagedRelease
      ? {
          id: input.activeManagedRelease.id,
          releaseNumber: input.activeManagedRelease.releaseNumber,
          status: input.activeManagedRelease.status,
          websiteRevisionId: input.activeManagedRelease.websiteRevisionId,
        }
      : null,
    findings: input.canonical ? [] : input.findings.slice(0, 12).map((finding) => ({
      id: finding.id,
      severity: finding.severity,
      evidenceState: finding.evidenceState,
    })),
    commands: input.canonical ? [] : input.tasks.slice(0, 12).map((task) => ({
      id: task.id,
      priority: task.priority,
      status: task.status,
    })),
  };
  const json = JSON.stringify(snapshot);
  return {
    hash: await sha256(json),
    json,
    label: [
      input.canonical?.evidenceHash ? `canonical ${input.canonical.evidenceHash.slice(0, 12)}` : (input.scan ? `scan ${input.scan.createdAt.slice(0, 10)}` : "no evidence"),
      input.canonical?.compilerRunId ? `compiler ${input.canonical.compilerRunId.slice(0, 12)}` : (input.strategy ? `strategy ${input.strategy.status}` : "no compiler"),
      input.website ? `website r${input.website.revision}` : "no website",
    ].join(" · "),
  };
}

export async function getSharedDossier(token: string) {
  await ensureRuntimeSchema();
  const db = getDb();
  const share = await db.query.dossierShares.findFirst({
    where: eq(dossierShares.tokenHash, await sha256(token)),
  });
  if (
    !share ||
    share.revokedAt ||
    new Date(share.expiresAt).getTime() <= Date.now()
  ) {
    return null;
  }
  const business = await db.query.businesses.findFirst({
    where: eq(businesses.id, share.businessId),
  });
  const workspace = await db.query.workspaces.findFirst({
    where: eq(workspaces.id, share.workspaceId),
  });
  if (!business || !workspace || business.workspaceId !== workspace.id) {
    return null;
  }
  const branding = await db.query.workspaceBranding.findFirst({
    where: eq(workspaceBranding.workspaceId, workspace.id),
  });
  const [
    scanRows,
    findingRows,
    taskRows,
    strategyRows,
    websiteRows,
    managedSiteRows,
    managedReleaseRows,
    metricRows,
    authorityTargetRows,
    authorityPlacementRows,
    feedbackRows,
  ] = await Promise.all([
    db
      .select()
      .from(scans)
      .where(eq(scans.businessId, business.id))
      .orderBy(desc(scans.createdAt)),
    db
      .select()
      .from(findings)
      .where(eq(findings.businessId, business.id))
      .orderBy(desc(findings.createdAt)),
    db
      .select()
      .from(tasks)
      .where(eq(tasks.businessId, business.id))
      .orderBy(desc(tasks.createdAt)),
    db
      .select()
      .from(strategies)
      .where(eq(strategies.businessId, business.id))
      .orderBy(desc(strategies.createdAt)),
    db
      .select()
      .from(websiteRevisions)
      .where(eq(websiteRevisions.businessId, business.id))
      .orderBy(desc(websiteRevisions.createdAt)),
    db
      .select()
      .from(managedSites)
      .where(eq(managedSites.businessId, business.id))
      .orderBy(desc(managedSites.updatedAt)),
    db
      .select()
      .from(managedSiteReleases)
      .where(eq(managedSiteReleases.businessId, business.id))
      .orderBy(desc(managedSiteReleases.createdAt)),
    db
      .select()
      .from(metrics)
      .where(eq(metrics.businessId, business.id))
      .orderBy(desc(metrics.capturedAt)),
    db
      .select()
      .from(authorityTargets)
      .where(eq(authorityTargets.businessId, business.id)),
    db
      .select()
      .from(authorityPlacements)
      .where(
        and(
          eq(authorityPlacements.businessId, business.id),
          eq(authorityPlacements.status, "verified"),
        ),
      )
      .orderBy(desc(authorityPlacements.lastVerifiedAt)),
    db
      .select()
      .from(dossierFeedback)
      .where(eq(dossierFeedback.shareId, share.id))
      .orderBy(desc(dossierFeedback.createdAt)),
  ]);
  const verifiedAuthority = authorityPlacementRows.map((placement) => {
    const target = authorityTargetRows.find(
      (candidate) => candidate.id === placement.authorityTargetId,
    );
    return {
      id: placement.id,
      publisherName: target?.publisherName || "Verified publisher",
      evidenceType: placement.evidenceType,
      sourceUrl: placement.sourceUrl,
      destinationUrl: placement.destinationUrl,
      anchorText: placement.anchorText,
      relAttributes: placement.relAttributes,
      checkedAt: placement.checkedAt,
    };
  });
  const activeManagedRelease =
    managedReleaseRows.find(
      (release) => release.id === managedSiteRows[0]?.activeReleaseId,
    ) || null;

  const [canonicalEvidenceSnapshot, latestCompilerRun] = await Promise.all([
    loadCanonicalBusinessEvidenceSnapshot(business.id),
    db.query.strategyCompilerRuns.findFirst({
      where: eq(strategyCompilerRuns.businessId, business.id),
      orderBy: [desc(strategyCompilerRuns.updatedAt)],
    }),
  ]);
  const [canonicalOpportunityRows, canonicalActionRows] = latestCompilerRun
    ? await Promise.all([
        db.select().from(growthOpportunities).where(eq(growthOpportunities.compilerRunId, latestCompilerRun.id)),
        db.select().from(growthActions).where(eq(growthActions.compilerRunId, latestCompilerRun.id)),
      ])
    : [[], []];
  const canonicalProjection = buildCanonicalDossierProjection(business as Business, {
    snapshot: canonicalEvidenceSnapshot,
    compilerRun: latestCompilerRun || null,
    opportunities: canonicalOpportunityRows,
    actions: canonicalActionRows,
  });
  const dossierAnalysisRows = await listAnalysisArtifacts({
    workspaceId: workspace.id,
    businessId: business.id,
    currentEvidenceHash: canonicalEvidenceSnapshot.evidenceHash,
    currentCompilerRunId: latestCompilerRun?.id || "",
    limit: 50,
  });
  const dossierAnalysisSummary = analysisArtifactSummary(dossierAnalysisRows);
  const dossierLatestAnalysis = [...latestAnalysisByType(dossierAnalysisRows).values()].map((row) => ({
    id: row.id, artifactType: row.artifactType, freshness: row.freshness, freshnessReason: row.freshnessReason, providerId: row.providerId, model: row.model, evidenceHash: row.evidenceHash, compilerRunId: row.compilerRunId, updatedAt: row.updatedAt,
  }));
  const masterPlanArtifact = dossierAnalysisRows.find((row) => row.artifactType === "seo-geo-master-plan" && row.freshness === "current" && row.runStatus === "completed") || null;
  const masterReviewArtifact = dossierAnalysisRows.find((row) => row.artifactType === "final-ai-review" && row.freshness === "current" && row.runStatus === "completed") || null;

  const reviewSnapshot = await dossierReviewSnapshot({
    business,
    scan: scanRows[0] || null,
    findings: findingRows,
    tasks: taskRows,
    strategy: strategyRows[0] || null,
    website: websiteRows[0] || null,
    activeManagedRelease,
    canonical: canonicalProjection ? {
      evidenceHash: canonicalProjection.evidenceHash,
      compilerRunId: canonicalProjection.compilerRunId,
      nextBestOpportunityId: canonicalProjection.nextBestOpportunityId,
      nextBestActionId: canonicalProjection.nextBestActionId,
      selectedClaimCount: canonicalProjection.selectedClaimCount,
      resolvedFactCount: canonicalProjection.resolvedFactCount,
      conflictedFactCount: canonicalProjection.conflictedFactCount,
    } : null,
    analysis: {
      masterPlanArtifactId: masterPlanArtifact?.id || "",
      currentArtifactIds: dossierAnalysisRows.filter((row) => row.freshness === "current").map((row) => `${row.id}@${row.updatedAt}`).sort(),
      staleArtifactTypes: dossierAnalysisSummary.staleTypes.slice().sort(),
    },
  });
  return {
    share,
    workspace,
    branding: branding || {
      workspaceId: workspace.id,
      brandName: workspace.name,
      accentColor: "#D47751",
      logoUrl: "",
      updatedAt: workspace.updatedAt,
    },
    business: business as Business,
    scan: scanRows[0] || null,
    findings: findingRows,
    tasks: taskRows,
    strategy: strategyRows[0] || null,
    website: websiteRows[0] || null,
    managedSite: managedSiteRows[0] || null,
    activeManagedRelease,
    metrics: metricRows,
    verifiedAuthority,
    canonicalProjection,
    analysisArtifacts: { ...dossierAnalysisSummary, latest: dossierLatestAnalysis },
    seoGeoMasterPlan: masterPlanArtifact?.output || null,
    seoGeoMasterReview: masterReviewArtifact?.output?.review || null,
    reviewSnapshot,
    latestFeedback: (feedbackRows[0] as DossierFeedback | undefined) || null,
  };
}

export async function submitDossierFeedback(
  token: string,
  input: {
    decision?: string;
    reviewerName?: string;
    reviewerEmail?: string;
    note?: string;
  },
) {
  const dossier = await getSharedDossier(token);
  if (!dossier) throw new Error("This dossier link is unavailable or expired.");
  if (dossier.share.permission !== "review") {
    throw new Error("This is a view-only dossier link.");
  }
  const decision =
    input.decision === "approved"
      ? "approved"
      : input.decision === "changes_requested"
        ? "changes_requested"
        : "";
  if (!decision) throw new Error("Choose approve or request changes.");
  const reviewerName = textValue(input.reviewerName, 120);
  const reviewerEmail = textValue(input.reviewerEmail, 200).toLowerCase();
  const note = textValue(input.note, 2_000);
  if (!reviewerName) throw new Error("Reviewer name is required.");
  if (reviewerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reviewerEmail)) {
    throw new Error("Enter a valid reviewer email or leave it empty.");
  }
  if (
    dossier.share.clientEmail &&
    reviewerEmail !== dossier.share.clientEmail.toLowerCase()
  ) {
    throw new Error("Use the client email assigned to this review link.");
  }
  if (decision === "changes_requested" && note.length < 8) {
    throw new Error("Describe the requested change so the operator can act on it.");
  }
  const feedbackId = id("feedback");
  await getDb().insert(dossierFeedback).values({
    id: feedbackId,
    shareId: dossier.share.id,
    workspaceId: dossier.workspace.id,
    businessId: dossier.business.id,
    decision,
    reviewerName,
    reviewerEmail,
    note,
    identityState: "unverified-link-holder",
    snapshotHash: dossier.reviewSnapshot.hash,
    snapshotJson: dossier.reviewSnapshot.json,
  });
  await log(
    dossier.workspace.id,
    dossier.business.id,
    `${reviewerName} · client link holder`,
    decision === "approved"
      ? "client-dossier-approved"
      : "client-dossier-changes-requested",
    `${decision === "approved" ? "Approved" : "Requested changes to"} exact dossier snapshot ${dossier.reviewSnapshot.hash.slice(0, 12)}. Link possession is not treated as verified identity.`,
  );
  const feedback = await getDb().query.dossierFeedback.findFirst({
    where: eq(dossierFeedback.id, feedbackId),
  });
  if (!feedback) throw new Error("Client review could not be recorded.");
  return {
    feedback: feedback as DossierFeedback,
    reviewSnapshot: {
      hash: dossier.reviewSnapshot.hash,
      label: dossier.reviewSnapshot.label,
    },
  };
}

function parseOutcomeMetadata(value: string) {
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : {};
  } catch {
    return {};
  }
}

function businessOutcomeReceiptView(row: typeof businessOutcomeReceipts.$inferSelect): BusinessOutcomeReceiptView {
  return {
    schemaVersion: 1,
    engineVersion: "9.54",
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    eventType: row.eventType as BusinessOutcomeReceiptView["eventType"],
    status: row.status as "active" | "voided",
    quantity: row.quantity,
    amount: row.amount,
    currency: row.currency,
    sourceType: row.sourceType as BusinessOutcomeReceiptView["sourceType"],
    sourceSystem: row.sourceSystem,
    sourceEventIdHash: row.sourceEventIdHash,
    idempotencyHash: row.idempotencyHash,
    journeyHash: row.journeyHash,
    subjectHash: row.subjectHash,
    service: row.service,
    channel: row.channel,
    relatedActionId: row.relatedActionId,
    relatedExperimentId: row.relatedExperimentId,
    association: row.association as BusinessOutcomeReceiptView["association"],
    note: row.note,
    metadata: parseOutcomeMetadata(row.metadataJson),
    provenance: row.provenance as BusinessOutcomeReceiptView["provenance"],
    receiptHash: row.receiptHash,
    occurredAt: row.occurredAt,
    recordedBy: row.recordedBy,
    recordedAt: row.recordedAt,
    voidedAt: row.voidedAt || "",
    voidedBy: row.voidedBy,
    voidReason: row.voidReason,
    boundary: BUSINESS_OUTCOME_BOUNDARY,
  };
}

async function rebuildBusinessOutcomeProjection(input: {
  workspaceId: string;
  business: Business;
}) {
  const db = getDb();
  const rows = await db
    .select()
    .from(businessOutcomeReceipts)
    .where(eq(businessOutcomeReceipts.businessId, input.business.id))
    .orderBy(desc(businessOutcomeReceipts.occurredAt));
  const receipts = rows.map(businessOutcomeReceiptView);
  const periodEnd = now();
  const start30 = new Date(Date.parse(periodEnd) - 30 * 86_400_000).toISOString();
  const lifetimeStart = receipts.length
    ? receipts.reduce((earliest, receipt) => Date.parse(receipt.occurredAt) < Date.parse(earliest) ? receipt.occurredAt : earliest, receipts[0].occurredAt)
    : periodEnd;
  const recent = receipts.filter((receipt) => Date.parse(receipt.occurredAt) >= Date.parse(start30) && Date.parse(receipt.occurredAt) < Date.parse(periodEnd));
  const summary30d = summarizeBusinessOutcomeReceipts({
    businessId: input.business.id,
    window: "30d",
    periodStart: start30,
    periodEnd,
    receipts: recent,
  });
  const lifetime = summarizeBusinessOutcomeReceipts({
    businessId: input.business.id,
    window: "lifetime",
    periodStart: lifetimeStart,
    periodEnd,
    receipts,
  });
  await persistEvidenceClaims({
    workspaceId: input.workspaceId,
    businessId: input.business.id,
    scanId: `business-outcomes:${input.business.id}:${periodEnd}`,
    claims: [
      ...businessOutcomeSummaryEvidenceClaims(summary30d),
      ...businessOutcomeSummaryEvidenceClaims(lifetime),
    ],
  });
  const twin = await rebuildBusinessDigitalTwin({
    workspaceId: input.workspaceId,
    businessId: input.business.id,
    business: {
      name: input.business.name,
      website: input.business.website,
      phone: input.business.phone,
      address: input.business.address,
      category: input.business.category,
    },
  });
  return { summary30d, lifetime, twinSchemaVersion: twin.schemaVersion };
}

export async function refreshBusinessOutcomeMonitoringProjection(
  ownerEmail: string,
  actor: string,
  businessId: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const projection = await rebuildBusinessOutcomeProjection({ workspaceId: workspace.id, business });
  await log(workspace.id, business.id, actor, "business-outcome-monitoring-refreshed", "Rebuilt rolling first-party/owner-reported business outcome summaries for monitoring. No causal attribution was created.");
  return projection;
}

export async function listBusinessOutcomeReceipts(
  ownerEmail: string,
  businessId: string,
  options: { limit?: number; includeVoided?: boolean } = {},
) {
  const { business } = await businessFor(ownerEmail, businessId);
  const limit = Math.max(1, Math.min(250, Math.floor(Number(options.limit || 100))));
  const rows = await getDb()
    .select()
    .from(businessOutcomeReceipts)
    .where(eq(businessOutcomeReceipts.businessId, business.id))
    .orderBy(desc(businessOutcomeReceipts.occurredAt))
    .limit(limit);
  const items = rows.map(businessOutcomeReceiptView).filter((receipt) => options.includeVoided || receipt.status === "active");
  const [actionRows, experimentRows] = await Promise.all([
    getDb().select({ id: growthActions.id, objective: growthActions.objective, actionType: growthActions.actionType, status: growthActions.status, updatedAt: growthActions.updatedAt })
      .from(growthActions).where(eq(growthActions.businessId, business.id)).orderBy(desc(growthActions.updatedAt)).limit(25),
    getDb().select({ id: growthExperiments.id, actionId: growthExperiments.actionId, hypothesis: growthExperiments.hypothesis, status: growthExperiments.status, outcomeWindowStart: growthExperiments.outcomeWindowStart, outcomeWindowEnd: growthExperiments.outcomeWindowEnd, updatedAt: growthExperiments.updatedAt })
      .from(growthExperiments).where(eq(growthExperiments.businessId, business.id)).orderBy(desc(growthExperiments.updatedAt)).limit(25),
  ]);
  const projection = await rebuildBusinessOutcomeProjection({ workspaceId: business.workspaceId, business });
  return { business: { id: business.id, name: business.name, category: business.category, city: business.city, country: business.country }, items, actions: actionRows, experiments: experimentRows, ...projection, boundary: BUSINESS_OUTCOME_BOUNDARY };
}

export async function recordBusinessOutcomeReceipt(
  ownerEmail: string,
  actor: string,
  businessId: string,
  receiptInput: BusinessOutcomeReceiptInput,
  options: {
    sourceType?: BusinessOutcomeReceiptView["sourceType"];
    sourceSystem?: string;
    provenance?: BusinessOutcomeReceiptView["provenance"];
  } = {},
) {
  await ensureRuntimeSchema();
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const db = getDb();
  if (receiptInput.relatedActionId) {
    const action = await db.query.growthActions.findFirst({ where: and(eq(growthActions.id, receiptInput.relatedActionId), eq(growthActions.businessId, business.id)) });
    if (!action) throw new Error("The related Growth Action does not belong to this business.");
  }
  let associationExperiment: typeof growthExperiments.$inferSelect | null = null;
  if (receiptInput.relatedExperimentId) {
    associationExperiment = await db.query.growthExperiments.findFirst({ where: and(eq(growthExperiments.id, receiptInput.relatedExperimentId), eq(growthExperiments.businessId, business.id)) }) || null;
    if (!associationExperiment) throw new Error("The related experiment does not belong to this business.");
  }
  const normalizedBase = await normalizeBusinessOutcomeReceipt({
    businessId: business.id,
    receipt: receiptInput,
    defaultSourceType: options.sourceType,
    defaultSourceSystem: options.sourceSystem,
    defaultProvenance: options.provenance,
  });
  let experimentPhase = "";
  if (normalizedBase.association === "experiment-window") {
    if (!associationExperiment) throw new Error("Experiment-window outcome receipts require a valid related experiment.");
    const occurred = Date.parse(normalizedBase.occurredAt);
    if (occurred >= Date.parse(associationExperiment.baselineWindowStart) && occurred < Date.parse(associationExperiment.baselineWindowEnd)) experimentPhase = "baseline";
    else if (occurred >= Date.parse(associationExperiment.outcomeWindowStart) && occurred < Date.parse(associationExperiment.outcomeWindowEnd)) experimentPhase = "outcome";
    else throw new Error("The receipt timestamp is outside the related experiment's locked baseline/outcome windows.");
  }
  const normalized = experimentPhase
    ? { ...normalizedBase, metadata: { ...normalizedBase.metadata, experimentPhase } }
    : normalizedBase;
  const receiptHash = await businessOutcomeReceiptHash(normalized);
  const idempotencyHash = normalized.idempotencyHash || receiptHash;
  const existing = await db.query.businessOutcomeReceipts.findFirst({
    where: and(
      eq(businessOutcomeReceipts.workspaceId, workspace.id),
      eq(businessOutcomeReceipts.businessId, business.id),
      eq(businessOutcomeReceipts.idempotencyHash, idempotencyHash),
    ),
  });
  if (existing) {
    if (existing.receiptHash !== receiptHash) {
      throw new Error("This outcome idempotency key was already used with a different receipt payload.");
    }
    return { receipt: businessOutcomeReceiptView(existing), duplicate: true, projection: await rebuildBusinessOutcomeProjection({ workspaceId: workspace.id, business }) };
  }
  const recordedAt = now();
  const receiptId = `outcome_${receiptHash.slice(0, 28)}`;
  await db.insert(businessOutcomeReceipts).values({
    id: receiptId,
    workspaceId: workspace.id,
    businessId: business.id,
    eventType: normalized.eventType,
    status: "active",
    quantity: normalized.quantity,
    amount: normalized.amount,
    currency: normalized.currency,
    sourceType: normalized.sourceType,
    sourceSystem: normalized.sourceSystem,
    provenance: normalized.provenance,
    sourceEventIdHash: normalized.sourceEventIdHash,
    idempotencyHash,
    journeyHash: normalized.journeyHash,
    subjectHash: normalized.subjectHash,
    service: normalized.service,
    channel: normalized.channel,
    relatedActionId: normalized.relatedActionId,
    relatedExperimentId: normalized.relatedExperimentId,
    association: normalized.association,
    note: normalized.note,
    metadataJson: JSON.stringify(normalized.metadata),
    receiptHash,
    occurredAt: normalized.occurredAt,
    recordedBy: actor,
    recordedAt,
    voidedAt: null,
    voidedBy: "",
    voidReason: "",
    createdAt: recordedAt,
    updatedAt: recordedAt,
  });
  await db.insert(businessOutcomeReceiptEvents).values({
    id: id("outcome_evt"),
    receiptId,
    workspaceId: workspace.id,
    businessId: business.id,
    event: "recorded",
    actor,
    detail: `${normalized.eventType} was recorded from ${normalized.sourceSystem}.`,
    payloadJson: JSON.stringify({ eventType: normalized.eventType, sourceType: normalized.sourceType, provenance: normalized.provenance, association: normalized.association }),
  });
  const row = await db.query.businessOutcomeReceipts.findFirst({ where: eq(businessOutcomeReceipts.id, receiptId) });
  if (!row) throw new Error("Business outcome receipt disappeared after insert.");
  const receipt = businessOutcomeReceiptView(row);
  await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId: business.id,
    scanId: `business-outcome-receipt:${receipt.id}`,
    claims: businessOutcomeReceiptEvidenceClaims(receipt),
  });
  const projection = await rebuildBusinessOutcomeProjection({ workspaceId: workspace.id, business });
  await log(workspace.id, business.id, actor, "business-outcome-recorded", `${receipt.eventType} receipt ${receipt.id} recorded from ${receipt.sourceSystem}. This is observed business-outcome evidence, not a causal attribution claim.`);
  await log(workspace.id, business.id, actor, "business-outcome-summary-updated", `Business outcome projection rebuilt: ${projection.summary30d.receiptCount} active receipt(s) in the trailing 30-day window; revenue ${projection.summary30d.revenue ?? "unknown"}; gross profit ${projection.summary30d.grossProfit ?? "unknown"}.`);
  return { receipt, duplicate: false, projection };
}

export async function voidBusinessOutcomeReceipt(
  ownerEmail: string,
  actor: string,
  businessId: string,
  receiptId: string,
  reason: string,
) {
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const db = getDb();
  const row = await db.query.businessOutcomeReceipts.findFirst({ where: and(eq(businessOutcomeReceipts.id, receiptId), eq(businessOutcomeReceipts.businessId, business.id)) });
  if (!row) throw new Error("Business outcome receipt not found.");
  if (row.status === "voided") return { receipt: businessOutcomeReceiptView(row), projection: await rebuildBusinessOutcomeProjection({ workspaceId: workspace.id, business }) };
  const cleanReason = String(reason || "").trim().slice(0, 1_000);
  if (cleanReason.length < 4) throw new Error("Explain why this receipt should be voided.");
  const voidedAt = now();
  await db.update(businessOutcomeReceipts).set({ status: "voided", voidedAt, voidedBy: actor, voidReason: cleanReason, updatedAt: voidedAt }).where(eq(businessOutcomeReceipts.id, row.id));
  await db.insert(businessOutcomeReceiptEvents).values({
    id: id("outcome_evt"), receiptId: row.id, workspaceId: workspace.id, businessId: business.id,
    event: "voided", actor, detail: cleanReason, payloadJson: JSON.stringify({ priorReceiptHash: row.receiptHash }),
  });
  const updated = await db.query.businessOutcomeReceipts.findFirst({ where: eq(businessOutcomeReceipts.id, row.id) });
  if (!updated) throw new Error("Business outcome receipt disappeared after voiding.");
  const receipt = businessOutcomeReceiptView(updated);
  await persistEvidenceClaims({
    workspaceId: workspace.id,
    businessId: business.id,
    scanId: `business-outcome-void:${receipt.id}:${voidedAt}`,
    claims: [{
      field: "business.outcome.receipt.status",
      value: { receiptId: receipt.id, status: "voided", reason: cleanReason },
      provenance: "owner-reported",
      qualityState: "verified",
      provider: "growth-os-business-outcome-engine",
      observedAt: voidedAt,
      scope: { receiptId: receipt.id },
      note: "The original receipt remains immutable in history but is excluded from active outcome summaries.",
    }],
  });
  const projection = await rebuildBusinessOutcomeProjection({ workspaceId: workspace.id, business });
  await log(workspace.id, business.id, actor, "business-outcome-voided", `Outcome receipt ${receipt.id} was voided and excluded from active summaries. Reason: ${cleanReason}`);
  await log(workspace.id, business.id, actor, "business-outcome-summary-updated", `Business outcome projection rebuilt after voiding: ${projection.summary30d.receiptCount} active receipt(s) in the trailing 30-day window.`);
  return { receipt, projection };
}

function allocationJson<T>(value: string, fallback: T): T {
  try { return JSON.parse(value || "") as T; } catch { return fallback; }
}

async function currentOutcomeSummary30dForAllocation(businessId: string) {
  const periodEnd = now();
  const periodStart = new Date(Date.parse(periodEnd) - 30 * 86_400_000).toISOString();
  const rows = await getDb().select().from(businessOutcomeReceipts)
    .where(and(eq(businessOutcomeReceipts.businessId, businessId), gte(businessOutcomeReceipts.occurredAt, periodStart)))
    .orderBy(desc(businessOutcomeReceipts.occurredAt));
  return summarizeBusinessOutcomeReceipts({
    businessId,
    window: "30d",
    periodStart,
    periodEnd,
    receipts: rows.map(businessOutcomeReceiptView),
  });
}

async function allocationCandidatesForBusiness(businessId: string) {
  const db = getDb();
  const latestRun = await db.query.strategyCompilerRuns.findFirst({
    where: eq(strategyCompilerRuns.businessId, businessId),
    orderBy: [desc(strategyCompilerRuns.updatedAt)],
  });
  if (!latestRun) return { latestRun: null, candidates: [] as AllocationCandidate[], verifiedActionIds: [] as string[] };
  const [opportunityRows, actionRows, verifiedRows] = await Promise.all([
    db.select().from(growthOpportunities).where(and(eq(growthOpportunities.businessId, businessId), eq(growthOpportunities.compilerRunId, latestRun.id))),
    db.select().from(growthActions).where(and(eq(growthActions.businessId, businessId), eq(growthActions.compilerRunId, latestRun.id))),
    db.select({ actionId: verificationReceipts.actionId }).from(verificationReceipts)
      .where(and(eq(verificationReceipts.businessId, businessId), eq(verificationReceipts.status, "verified"))),
  ]);
  const verifiedActionIds = [...new Set(verifiedRows.map((row) => row.actionId).filter(Boolean))];
  const verified = new Set(verifiedActionIds);
  const opportunityById = new Map(opportunityRows.map((row) => [row.id, row]));
  const candidates: AllocationCandidate[] = actionRows.map((action) => {
    const opportunity = opportunityById.get(action.opportunityId);
    const components = opportunity ? allocationJson<Record<string, number | null>>(opportunity.componentsJson, {}) : {};
    const expectedValue = allocationJson<AllocationCandidate["expectedValue"]>(action.expectedValueJson || opportunity?.expectedValueJson || "{}", {
      low: null, high: null, currency: "EUR", period: "unknown", scenarioKind: "unquantified", basis: "Not quantified.",
    });
    const cost = allocationJson<AllocationCandidate["cost"]>(action.costJson, { amount: null, currency: expectedValue.currency || "EUR", providerCost: null, basis: "Unknown action cost." });
    return {
      actionId: action.id,
      opportunityId: action.opportunityId,
      title: opportunity?.title || action.objective,
      category: opportunity?.category || "operations",
      actionType: action.actionType,
      objective: action.objective,
      priorityScore: Number(opportunity?.priorityScore || 0),
      confidence: Number(action.confidence || 0),
      risk: Number(action.risk || 0),
      effort: Number(action.effort || 0),
      urgency: components.urgency === null || components.urgency === undefined ? null : Number(components.urgency),
      expectedValue,
      cost,
      dependencies: allocationJson<string[]>(action.dependenciesJson, []).map(String),
      status: action.status,
      verified: verified.has(action.id),
    };
  });
  return { latestRun, candidates, verifiedActionIds };
}

export async function resourceAllocationWorkspace(ownerEmail: string, businessId: string) {
  await ensureRuntimeSchema();
  const { business } = await businessFor(ownerEmail, businessId);
  const [candidateState, economics, outcomes, historyRows] = await Promise.all([
    allocationCandidatesForBusiness(business.id),
    ownerEconomicsProfileForBusiness(business.id),
    currentOutcomeSummary30dForAllocation(business.id),
    getDb().select().from(resourceAllocationScenarios)
      .where(eq(resourceAllocationScenarios.businessId, business.id))
      .orderBy(desc(resourceAllocationScenarios.createdAt)).limit(12),
  ]);
  return {
    business: { id: business.id, name: business.name, category: business.category, city: business.city, country: business.country },
    strategyCompilerRun: candidateState.latestRun ? { id: candidateState.latestRun.id, updatedAt: candidateState.latestRun.updatedAt, opportunityCount: candidateState.latestRun.opportunityCount } : null,
    candidates: candidateState.candidates,
    verifiedActionIds: candidateState.verifiedActionIds,
    economics: economics ? {
      currency: economics.currency,
      currentWeeklyLeads: economics.currentWeeklyLeads,
      weeklyLeadCapacity: economics.weeklyLeadCapacity,
      monthlyMarketingBudget: economics.monthlyMarketingBudget,
      growthObjective: economics.growthObjective,
      targetLeadToSaleRate: economics.targets.leadToSaleRate,
    } : null,
    outcomes30d: {
      counts: outcomes.counts,
      revenue: outcomes.revenue,
      grossProfit: outcomes.grossProfit,
      currency: outcomes.currency,
      leadToSaleRate: outcomes.rates.leadToSale,
    },
    history: historyRows.map((row) => ({
      id: row.id,
      scenarioHash: row.scenarioHash,
      goal: row.goal,
      horizonDays: row.horizonDays,
      budgetAmount: row.budgetAmount,
      budgetCurrency: row.budgetCurrency,
      availableHours: row.availableHours,
      maxActions: row.maxActions,
      result: allocationJson<AllocationScenarioResult | null>(row.resultJson, null),
      createdBy: row.createdBy,
      createdAt: row.createdAt,
    })),
    boundary: RESOURCE_ALLOCATION_BOUNDARY,
  };
}

export async function runResourceAllocationScenario(
  ownerEmail: string,
  actor: string,
  businessId: string,
  scenario: Partial<AllocationScenarioInput>,
) {
  await ensureRuntimeSchema();
  const { workspace, business } = await businessFor(ownerEmail, businessId);
  const [candidateState, economics, outcomes] = await Promise.all([
    allocationCandidatesForBusiness(business.id),
    ownerEconomicsProfileForBusiness(business.id),
    currentOutcomeSummary30dForAllocation(business.id),
  ]);
  if (!candidateState.latestRun) throw new Error("Compile the current Next Best Action first; no canonical strategy compiler run exists for this business.");
  if (!candidateState.candidates.length) throw new Error("The current strategy compiler run contains no Growth Actions to allocate.");
  const result = await compileResourceAllocationScenario({
    scenario,
    candidates: candidateState.candidates,
    completedActionIds: candidateState.verifiedActionIds,
    context: {
      currentWeeklyLeads: economics?.currentWeeklyLeads ?? null,
      weeklyLeadCapacity: economics?.weeklyLeadCapacity ?? null,
      leadToSaleRate30d: outcomes.rates.leadToSale,
      targetLeadToSaleRate: economics?.targets.leadToSaleRate ?? null,
    },
  });
  const db = getDb();
  const existing = await db.query.resourceAllocationScenarios.findFirst({
    where: and(
      eq(resourceAllocationScenarios.workspaceId, workspace.id),
      eq(resourceAllocationScenarios.businessId, business.id),
      eq(resourceAllocationScenarios.scenarioHash, result.scenarioHash),
    ),
  });
  if (!existing) {
    const timestamp = now();
    await db.insert(resourceAllocationScenarios).values({
      id: `allocation_${result.scenarioHash.slice(0, 28)}`,
      workspaceId: workspace.id,
      businessId: business.id,
      strategyCompilerRunId: candidateState.latestRun.id,
      scenarioHash: result.scenarioHash,
      goal: result.input.goal,
      horizonDays: result.input.horizonDays,
      budgetAmount: result.input.budgetAmount,
      budgetCurrency: result.input.budgetCurrency,
      availableHours: result.input.availableHours,
      maxActions: result.input.maxActions,
      inputJson: JSON.stringify(result.input),
      resultJson: JSON.stringify(result),
      createdBy: actor,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    await persistEvidenceClaims({
      workspaceId: workspace.id,
      businessId: business.id,
      scanId: `resource-allocation:${result.scenarioHash}`,
      claims: [{
        field: "strategy.resource-allocation.scenario",
        value: {
          scenarioHash: result.scenarioHash,
          goal: result.input.goal,
          horizonDays: result.input.horizonDays,
          budgetAmount: result.input.budgetAmount,
          budgetCurrency: result.input.budgetCurrency,
          availableHours: result.input.availableHours,
          selectedActionIds: result.act.map((item) => item.actionId),
          deferredActionIds: result.defer.map((item) => item.actionId),
          ignoredActionIds: result.ignore.map((item) => item.actionId),
        },
        provenance: "calculated",
        qualityState: "verified",
        provider: "growth-os-resource-allocation-engine",
        observedAt: timestamp,
        scope: { scenarioHash: result.scenarioHash },
        note: RESOURCE_ALLOCATION_BOUNDARY,
      }],
    });
    await log(workspace.id, business.id, actor, "resource-allocation-compiled", `Resource allocation ${result.scenarioHash.slice(0, 12)} selected ${result.act.length} ACT, ${result.defer.length} DEFER and ${result.ignore.length} IGNORE decision(s). Unknown constrained costs/hours were deferred instead of estimated automatically.`);
    await rebuildBusinessDigitalTwin({
      workspaceId: workspace.id, businessId: business.id,
      business: { name: business.name, website: business.website, phone: business.phone, address: business.address, category: business.category },
    });
  }
  return { result, duplicate: Boolean(existing), strategyCompilerRunId: candidateState.latestRun.id, boundary: RESOURCE_ALLOCATION_BOUNDARY };
}
