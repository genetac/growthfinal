import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  activityEvents,
  businesses,
  growthPrograms,
  programCommitments,
  programConstraints,
  programMilestones,
  programSources,
  workspaceOperatorState,
} from "@/db/schema";
import { buildOutcomeFirstMetricStrategy } from "./growth-program";
import { parseEvidenceAttachment } from "./evidence-attachments";
import { compileDynamicExecutionWindows } from "./growth-program-execution-windows";
import { compileOpportunityAwareProgramPlan, compileProgramOpportunityBridge } from "./growth-program-opportunity-bridge";
import { loadLatestProgramOpportunitySource } from "./program-opportunity-state";
import { loadProgramGrowthActionState } from "./program-growth-action-state";
import { loadMobileProgramVerificationState } from "./program-verification-state";
import { loadMobileRealClientClosedLoopCertificationState } from "./real-client-certification-state";
import { loadMobileRealClientProductionActivationState } from "./real-client-production-activation-state";
import { compileSingleBusinessResearchPlan } from "./single-business-research-mode";
import { compileUnifiedGrowthBlueprint } from "./unified-growth-blueprint";
import { compileGuidedGrowthSetup } from "./guided-growth-setup";
import { compileUnifiedGrowthControlCenter } from "./manual-blueprint-control";
import { compileZeroBudgetGrowthPlan } from "./zero-budget-growth";
import { loadCanonicalBusinessEvidenceSnapshot } from "./canonical-business-engine";
import { loadCanonicalActionAuthority } from "./canonical-action-authority";
import { loadLatestZeroBudgetAI } from "./zero-budget-growth-ai";
import { compileSeoGeoMasterPlan, SEO_GEO_MASTER_PLAN_BOUNDARY, SEO_GEO_MASTER_PLAN_VERSION } from "./seo-geo-master-plan";
import { analysisArtifactSummary, latestAnalysisByType, listAnalysisArtifacts, persistAnalysisArtifact } from "./versioned-analysis-artifacts";
import {
  compileInternalAIJobDraft,
  eligibleInternalAIJobsForCommitment,
  getInternalAIJobRecipe,
} from "./internal-ai-job-registry";
import { approvedFactsForBusiness, evidenceForAI, evidenceValue, autoPayload, readinessCards } from "./mobile-ai-evidence.ts";
import { listInternalAIJobDraftReceipts, runInternalAIJobDraft } from "./internal-ai-job-runner";
import type {
  Business,
  GrowthMetricKey,
  GrowthProgram,
  GrowthProgramBundle,
  InternalAIJobRecipeId,
  MobileOperatorSnapshot,
  MobileOperatorTab,
  SeoGeoMasterReview,
  ProgramCommitment,
  ProgramConstraint,
  ProgramMetricStrategy,
  ProgramMilestone,
  ProgramSource,
  WorkspaceSnapshot,
} from "./types";

const now = () => new Date().toISOString();
const RESEARCH_SPRINT_ACTIVITY = "mobile.research-sprint.started.v10b";

async function latestResearchSprintStart(workspaceId: string, businessId: string) {
  const row = await getDb().query.activityEvents.findFirst({
    where: and(eq(activityEvents.workspaceId, workspaceId), eq(activityEvents.businessId, businessId), eq(activityEvents.action, RESEARCH_SPRINT_ACTIVITY)),
    orderBy: [desc(activityEvents.createdAt)],
  });
  return row?.createdAt || null;
}

export async function startMobileResearchSprint(input: { workspaceId: string; businessId: string; actor: string; restart?: boolean }) {
  await ensureRuntimeSchema();
  const db = getDb();
  const business = await db.query.businesses.findFirst({ where: and(eq(businesses.workspaceId, input.workspaceId), eq(businesses.id, input.businessId)) });
  if (!business) throw new Error("Business is not available in this workspace.");
  const existing = await latestResearchSprintStart(input.workspaceId, input.businessId);
  if (!existing || input.restart) {
    await db.insert(activityEvents).values({
      id: `research_evt_${crypto.randomUUID()}`,
      workspaceId: input.workspaceId,
      businessId: input.businessId,
      actor: input.actor,
      action: RESEARCH_SPRINT_ACTIVITY,
      detail: JSON.stringify({ version: "10B-v1", durationDays: 10, boundary: "read-analyze-compare-plan-draft-only" }),
    });
  }
  await setMobileActiveBusiness({ workspaceId: input.workspaceId, businessId: input.businessId, actor: input.actor, tab: "research" });
  return latestResearchSprintStart(input.workspaceId, input.businessId);
}
const parseArray = <T,>(value: string | null | undefined): T[] => {
  try { const parsed = JSON.parse(value || "[]"); return Array.isArray(parsed) ? parsed as T[] : []; } catch { return []; }
};
const clean = (value: unknown, limit = 1200) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);

function asBusiness(row: typeof businesses.$inferSelect): Business { return row as unknown as Business; }
function asProgram(row: typeof growthPrograms.$inferSelect): GrowthProgram { return row as unknown as GrowthProgram; }
function asCommitment(row: typeof programCommitments.$inferSelect): ProgramCommitment { return row as unknown as ProgramCommitment; }
function asConstraint(row: typeof programConstraints.$inferSelect): ProgramConstraint { return row as unknown as ProgramConstraint; }
function asSource(row: typeof programSources.$inferSelect): ProgramSource { return row as unknown as ProgramSource; }
function asMilestone(row: typeof programMilestones.$inferSelect): ProgramMilestone { return row as unknown as ProgramMilestone; }

export async function setMobileActiveBusiness(input: { workspaceId: string; businessId: string; actor: string; tab?: MobileOperatorTab }) {
  await ensureRuntimeSchema();
  const db = getDb();
  const business = await db.query.businesses.findFirst({ where: and(eq(businesses.workspaceId, input.workspaceId), eq(businesses.id, input.businessId)) });
  if (!business) throw new Error("Business is not available in this workspace.");
  const current = await db.query.workspaceOperatorState.findFirst({ where: eq(workspaceOperatorState.workspaceId, input.workspaceId) });
  const values = { activeBusinessId: input.businessId, lastMobileTab: input.tab || (current?.lastMobileTab as MobileOperatorTab) || "today", updatedBy: input.actor, updatedAt: now() };
  if (current) await db.update(workspaceOperatorState).set(values).where(eq(workspaceOperatorState.workspaceId, input.workspaceId));
  else await db.insert(workspaceOperatorState).values({ workspaceId: input.workspaceId, ...values });
  return asBusiness(business);
}

export async function setMobileOperatorTab(input: { workspaceId: string; tab: MobileOperatorTab; actor: string }) {
  await ensureRuntimeSchema();
  const db = getDb();
  const current = await db.query.workspaceOperatorState.findFirst({ where: eq(workspaceOperatorState.workspaceId, input.workspaceId) });
  if (!current) {
    await db.insert(workspaceOperatorState).values({ workspaceId: input.workspaceId, activeBusinessId: "", lastMobileTab: input.tab, updatedBy: input.actor, updatedAt: now() });
  } else {
    await db.update(workspaceOperatorState).set({ lastMobileTab: input.tab, updatedBy: input.actor, updatedAt: now() }).where(eq(workspaceOperatorState.workspaceId, input.workspaceId));
  }
}

async function loadProgramBundle(workspaceId: string, business: Business): Promise<GrowthProgramBundle | null> {
  const db = getDb();
  const row = await db.query.growthPrograms.findFirst({
    where: and(eq(growthPrograms.workspaceId, workspaceId), eq(growthPrograms.businessId, business.id)),
    orderBy: [desc(growthPrograms.updatedAt)],
  });
  if (!row) return null;
  const program = asProgram(row);
  const [sourceRows, commitmentRows, constraintRows, milestoneRows] = await Promise.all([
    db.select().from(programSources).where(eq(programSources.programId, program.id)),
    db.select().from(programCommitments).where(eq(programCommitments.programId, program.id)),
    db.select().from(programConstraints).where(eq(programConstraints.programId, program.id)),
    db.select().from(programMilestones).where(eq(programMilestones.programId, program.id)),
  ]);
  let metricStrategy: ProgramMetricStrategy;
  try {
    const parsed = JSON.parse(program.optimizationProfileJson || "{}");
    metricStrategy = parsed?.optimizationObjective === "business-outcomes" ? parsed as ProgramMetricStrategy : buildOutcomeFirstMetricStrategy(business);
  } catch { metricStrategy = buildOutcomeFirstMetricStrategy(business); }
  return { program, sources: sourceRows.map(asSource), commitments: commitmentRows.map(asCommitment), constraints: constraintRows.map(asConstraint), milestones: milestoneRows.map(asMilestone), metricStrategy };
}


function accessReadiness(snapshot: WorkspaceSnapshot, business: Business, constraints: ProgramConstraint[]) {
  const provider = (id: string) => snapshot.providerConnections.find((row) => row.businessId === business.id && row.providerId === id) || null;
  const gsc = provider("search-console");
  const gbp = provider("business-profile");
  const ga4 = provider("ga4");
  const constraintText = constraints.map((row) => `${row.title} ${row.description}`.toLowerCase()).join(" ");
  const blocked = (term: RegExp) => term.test(constraintText);
  const aiReady = snapshot.aiRouter.routes.some((route) => route.enabled && route.status === "connected" && route.hasCredential);
  return [
    { key: "ai-router", label: "AI Router", status: aiReady ? "connected" : "not-configured", detail: aiReady ? "At least one server AI route is connected." : "Connect one server-side AI route before preparing AI drafts.", href: "/ai-router" },
    { key: "search-console", label: "Search Console", status: gsc?.status === "connected" ? "connected" : blocked(/search console|google access/) ? "blocked" : "not-configured", detail: gsc?.status === "connected" ? (gsc.externalLocationLabel || "Connected") : (gsc?.lastError || "OAuth/property access is not connected."), href: `/api/connections/google-search-console/start?businessId=${encodeURIComponent(business.id)}` },
    { key: "gbp", label: "Google Business Profile", status: gbp?.status === "connected" ? "connected" : blocked(/business profile|gbp|google access/) ? "blocked" : "not-configured", detail: gbp?.status === "connected" ? (gbp.externalLocationLabel || "Connected") : (gbp?.lastError || "Business Profile access is not connected."), href: `/api/connections/google-business-profile/start?businessId=${encodeURIComponent(business.id)}` },
    { key: "ga4", label: "GA4", status: ga4?.status === "connected" ? "connected" : blocked(/ga4|analytics|google access/) ? "blocked" : "not-configured", detail: ga4?.status === "connected" ? (ga4.externalLocationLabel || "Connected") : (ga4?.lastError || (ga4?.status === "needs_property" ? "Google authorization is complete; choose the exact GA4 property." : "GA4 owner-authorized access is not connected.")), href: `/api/connections/google-analytics/start?businessId=${encodeURIComponent(business.id)}` },
    { key: "cloudflare", label: "Cloudflare / DNS", status: blocked(/cloudflare|dns|nameserver/) ? "blocked" : "unknown", detail: blocked(/cloudflare|dns|nameserver/) ? "A current Growth Program constraint blocks Cloudflare/DNS work." : "No active blocking constraint is recorded; verify account access before mutation." },
    { key: "website", label: "Website deployment", status: blocked(/desktop|deployment|website access|hosting/) ? "blocked" : "ready", detail: blocked(/desktop|deployment|website access|hosting/) ? "Current Program constraints prevent deployment." : "No Program blocker currently prevents preparation; external mutation still requires canonical authorization." },
  ] as MobileOperatorSnapshot["accessReadiness"];
}

export async function getMobileOperatorSnapshot(input: { workspaceSnapshot: WorkspaceSnapshot; actor: string; requestedBusinessId?: string | null }): Promise<MobileOperatorSnapshot> {
  await ensureRuntimeSchema();
  const db = getDb();
  const workspaceId = input.workspaceSnapshot.workspace.id;
  const state = await db.query.workspaceOperatorState.findFirst({ where: eq(workspaceOperatorState.workspaceId, workspaceId) });
  const requested = clean(input.requestedBusinessId, 300);
  const candidateId = requested || state?.activeBusinessId || (input.workspaceSnapshot.businesses.length === 1 ? input.workspaceSnapshot.businesses[0].id : "");
  const activeBusiness = input.workspaceSnapshot.businesses.find((row) => row.id === candidateId) || null;
  if (requested && !activeBusiness) throw new Error("Requested business is not available in this workspace.");
  if (activeBusiness && activeBusiness.id !== state?.activeBusinessId) await setMobileActiveBusiness({ workspaceId, businessId: activeBusiness.id, actor: input.actor, tab: (state?.lastMobileTab as MobileOperatorTab) || "today" });

  if (!activeBusiness) {
    return { schemaVersion: 1, workspaceId, activeBusinessId: "", activeBusiness: null, businesses: input.workspaceSnapshot.businesses.map(({ id,name,category,city,country,status }) => ({ id,name,category,city,country,status })), program: null, executionPlan: null, opportunityBridge: null, programAction: { bridge: null, latestReceipt: null, state: "no-program", blocker: "Select a business with an active Growth Program." }, programVerification: null, closedLoopCertification: null, productionActivation: null, researchPlan: null, growthBlueprint: null, guidedSetup: null, growthControl: null, zeroBudgetPlan: null, seoGeoMasterPlan: null, seoGeoMasterReview: null, analysisArtifacts: null, activeConstraints: [], canonicalEvidence: null, evidence: [], providerConnections: [], providerMeasurements: [], authorityTargets: [], authorityPlacements: [], outreachDrafts: [], aiJobs: [], aiReceipts: [], approvals: [], accessReadiness: [], aiRouterReady: input.workspaceSnapshot.aiRouter.routes.some((route) => route.enabled && route.status === "connected" && route.hasCredential), lastMobileTab: (state?.lastMobileTab as MobileOperatorTab) || "today", boundary: "Select one business. Mobile Operator Mode never changes external systems directly." };
  }

  const bundle = await loadProgramBundle(workspaceId, activeBusiness);
  const [canonicalEvidence, canonicalActionAuthority, receipts, opportunitySource, programActionState, programVerification, closedLoopCertification, productionActivation] = await Promise.all([
    loadCanonicalBusinessEvidenceSnapshot(activeBusiness.id),
    loadCanonicalActionAuthority({ workspaceId, businessId: activeBusiness.id }),
    listInternalAIJobDraftReceipts({ workspaceId, businessId: activeBusiness.id, limit: 50 }),
    loadLatestProgramOpportunitySource({ workspaceId, businessId: activeBusiness.id }),
    loadProgramGrowthActionState({ workspaceId, businessId: activeBusiness.id }),
    loadMobileProgramVerificationState({ workspaceId, businessId: activeBusiness.id }),
    loadMobileRealClientClosedLoopCertificationState({ workspaceId, businessId: activeBusiness.id }),
    loadMobileRealClientProductionActivationState({ workspaceId, businessId: activeBusiness.id }),
  ]);
  const latestZeroBudgetAI = await loadLatestZeroBudgetAI(workspaceId, activeBusiness.id, canonicalEvidence.evidenceHash, canonicalActionAuthority.compilerRunId);
  const evidenceRows = canonicalEvidence.usableClaims;
  const usableClaimIds = new Set(evidenceRows.map((row) => row.id));
  const researchStartedAt = await latestResearchSprintStart(workspaceId, activeBusiness.id);
  const researchPlan = compileSingleBusinessResearchPlan({
    business: activeBusiness,
    programId: bundle?.program.id || null,
    commitments: bundle?.commitments || [],
    evidence: evidenceRows.map((row) => ({ claimId: row.id, field: row.field, value: evidenceValue(row), provider: row.provider, sourceUrl: row.sourceUrl, observedAt: row.observedAt })),
    aiReceipts: receipts,
    startedAt: researchStartedAt,
  });
  const growthBlueprint = compileUnifiedGrowthBlueprint({
    business: activeBusiness,
    researchPlan,
    commitments: bundle?.commitments || [],
    evidenceClaims: evidenceRows.map((row) => ({ claimId: row.id, field: row.field, value: evidenceValue(row), provider: row.provider, sourceUrl: row.sourceUrl, observedAt: row.observedAt, confidence: row.confidence, provenance: row.provenance, qualityState: row.qualityState })),
    canonicalTwin: canonicalEvidence.twin,
    canonicalActions: canonicalActionAuthority.actions,
    canonicalActionContext: canonicalActionAuthority.mode === "canonical" ? { compilerRunId: canonicalActionAuthority.compilerRunId, nextBestActionId: canonicalActionAuthority.nextBestActionId } : undefined,
  });

  const zeroBudgetPlan = compileZeroBudgetGrowthPlan({
    business: activeBusiness,
    blueprint: growthBlueprint,
    evidence: evidenceRows.map((row) => ({ claimId: row.id, field: row.field, value: evidenceValue(row), provider: row.provider, sourceUrl: row.sourceUrl, observedAt: row.observedAt, confidence: row.confidence })),
    providerConnections: input.workspaceSnapshot.providerConnections.filter((row) => !row.businessId || row.businessId === activeBusiness.id),
    aiRouter: input.workspaceSnapshot.aiRouter,
    latestAI: latestZeroBudgetAI,
  });

  const guidedSetup = compileGuidedGrowthSetup({
    business: activeBusiness,
    blueprint: growthBlueprint,
    providerConnections: input.workspaceSnapshot.providerConnections.filter((row) => row.businessId === activeBusiness.id),
    connectionChecks: input.workspaceSnapshot.connectionChecks.filter((row) => !row.businessId || row.businessId === activeBusiness.id),
    providerMeasurements: input.workspaceSnapshot.providerMeasurements.filter((row) => row.businessId === activeBusiness.id),
    aiRouter: input.workspaceSnapshot.aiRouter,
    aiReceipts: receipts,
    activity: input.workspaceSnapshot.activity,
  });

  const growthControl = compileUnifiedGrowthControlCenter({
    business: activeBusiness,
    blueprint: growthBlueprint,
    guidedSetup,
    activity: input.workspaceSnapshot.activity,
    evidence: evidenceRows.map((row) => ({ claimId: row.id, field: row.field, value: evidenceValue(row), provider: row.provider, sourceUrl: row.sourceUrl, observedAt: row.observedAt })),
    aiJobs: bundle ? readinessCards({ bundle, business: activeBusiness, evidenceRows, receipts }) : [],
  });

  const opportunityAware = bundle ? (opportunitySource
    ? compileOpportunityAwareProgramPlan({ bundle, opportunitySource })
    : { bridge: compileProgramOpportunityBridge({ bundle, opportunitySource: null }), executionPlan: compileDynamicExecutionWindows({ bundle }) }) : null;
  const executionPlan = opportunityAware?.executionPlan || null;
  const opportunityBridge = opportunityAware?.bridge || null;
  const activeConstraints = bundle?.constraints.filter((row) => row.state === "active") || [];
  const aiJobs = bundle ? readinessCards({ bundle, business: activeBusiness, evidenceRows, receipts }) : [];
  const access = accessReadiness(input.workspaceSnapshot, activeBusiness, activeConstraints);
  const seoGeoMasterPlan = compileSeoGeoMasterPlan({
    business: activeBusiness,
    evidenceHash: canonicalEvidence.evidenceHash,
    compilerRunId: canonicalActionAuthority.compilerRunId,
    nextBestActionId: canonicalActionAuthority.nextBestActionId,
    evidence: evidenceRows.map((row) => ({ claimId: row.id, field: row.field, value: evidenceValue(row), provider: row.provider, sourceUrl: row.sourceUrl, observedAt: row.observedAt, confidence: row.confidence })),
    blueprint: growthBlueprint,
    zeroBudget: zeroBudgetPlan,
    accessReadiness: access,
  });
  await persistAnalysisArtifact({
    workspaceId,
    businessId: activeBusiness.id,
    artifactType: "seo-geo-master-plan",
    evidenceHash: canonicalEvidence.evidenceHash,
    compilerRunId: canonicalActionAuthority.compilerRunId,
    nextBestActionId: canonicalActionAuthority.nextBestActionId,
    providerId: "growth-os-deterministic",
    model: SEO_GEO_MASTER_PLAN_VERSION,
    sourceRef: "mobile-operator/seo-geo-master-plan",
    input: {
      selectedClaimCount: canonicalEvidence.selectedClaimCount,
      blueprintActionCount: growthBlueprint.actions.length,
      zeroBudgetMode: zeroBudgetPlan.mode,
    },
    output: seoGeoMasterPlan as unknown as Record<string, unknown>,
    validation: { deterministic: true, evidenceBound: true, executionAuthority: "none", canonicalActionAuthority: growthBlueprint.actionAuthority.mode },
    boundary: SEO_GEO_MASTER_PLAN_BOUNDARY,
    createdBy: "growth-os/master-plan-compiler",
  });
  const analysisRows = await listAnalysisArtifacts({ workspaceId, businessId: activeBusiness.id, currentEvidenceHash: canonicalEvidence.evidenceHash, currentCompilerRunId: canonicalActionAuthority.compilerRunId, limit: 50 });
  const artifactSummary = analysisArtifactSummary(analysisRows);
  const latestArtifacts = [...latestAnalysisByType(analysisRows).values()].map((row) => ({ id: row.id, artifactType: row.artifactType, freshness: row.freshness, freshnessReason: row.freshnessReason, providerId: row.providerId, model: row.model, evidenceHash: row.evidenceHash, compilerRunId: row.compilerRunId, updatedAt: row.updatedAt }));
  const analysisArtifacts = { ...artifactSummary, latest: latestArtifacts };
  const seoGeoMasterReview = (analysisRows.find((row) => row.artifactType === "final-ai-review" && row.freshness === "current" && row.runStatus === "completed")?.output?.review as SeoGeoMasterReview | undefined) || null;
  const pendingCampaign = input.workspaceSnapshot.campaignTasks.filter((task) => task.businessId === activeBusiness.id && (task.state === "awaiting_approval" || task.approvalStatus === "pending"));
  return {
    schemaVersion: 1,
    workspaceId,
    activeBusinessId: activeBusiness.id,
    activeBusiness,
    businesses: input.workspaceSnapshot.businesses.map(({ id,name,category,city,country,status }) => ({ id,name,category,city,country,status })),
    program: bundle?.program || null,
    executionPlan,
    opportunityBridge,
    programAction: { bridge: programActionState.bridge, latestReceipt: programActionState.latestReceipt, state: programActionState.state, blocker: programActionState.blocker },
    programVerification,
    closedLoopCertification,
    productionActivation,
    researchPlan,
    growthBlueprint,
    guidedSetup,
    growthControl,
    zeroBudgetPlan,
    seoGeoMasterPlan,
    seoGeoMasterReview,
    analysisArtifacts,
    activeConstraints,
    canonicalEvidence: {
      evidenceHash: canonicalEvidence.evidenceHash,
      totalClaimCount: canonicalEvidence.totalClaimCount,
      resolvedFactCount: canonicalEvidence.resolvedFactCount,
      conflictedFactCount: canonicalEvidence.conflictedFactCount,
      selectedClaimCount: canonicalEvidence.selectedClaimCount,
    },
    evidence: canonicalEvidence.selectedClaims.map((row) => {
      const attachment = parseEvidenceAttachment(row.scopeJson);
      return {
        claimId: row.id,
        usableForAnalysis: usableClaimIds.has(row.id),
        field: row.field,
        value: evidenceValue(row),
        provider: row.provider,
        sourceUrl: row.sourceUrl,
        observedAt: row.observedAt,
        confidence: row.confidence,
        attachment: attachment ? {
          fileName: attachment.fileName,
          contentType: attachment.contentType,
          sizeBytes: attachment.sizeBytes,
          href: `/api/mobile-operator/evidence-attachment/${encodeURIComponent(row.id)}`,
        } : null,
      };
    }),
    providerConnections: input.workspaceSnapshot.providerConnections.filter((row) => !row.businessId || row.businessId === activeBusiness.id),
    providerMeasurements: input.workspaceSnapshot.providerMeasurements.filter((row) => row.businessId === activeBusiness.id).slice(0, 120),
    authorityTargets: input.workspaceSnapshot.authorityTargets.filter((row) => row.businessId === activeBusiness.id).slice(0, 80),
    authorityPlacements: input.workspaceSnapshot.authorityPlacements.filter((row) => row.businessId === activeBusiness.id).slice(0, 80),
    outreachDrafts: input.workspaceSnapshot.outreachDrafts.filter((row) => row.businessId === activeBusiness.id).slice(0, 80),
    aiJobs,
    aiReceipts: receipts,
    approvals: pendingCampaign.map((task) => ({ id: task.id, title: task.title, kind: "campaign-task", status: task.approvalStatus, detail: task.blockingReason || task.description })),
    accessReadiness: access,
    aiRouterReady: input.workspaceSnapshot.aiRouter.routes.some((route) => route.enabled && route.status === "connected" && route.hasCredential),
    lastMobileTab: (state?.lastMobileTab as MobileOperatorTab) || "today",
    boundary: "Mobile Operator Mode is a planning/evidence/draft/control surface; external mutation still requires canonical GrowthAction → Policy/Approval → durable workflow. Phase 8 can certify a real closed loop only from existing durable records: approved Program scope → evidence/opportunity → exact canonical GrowthAction → Policy/Approval → workflow → independent verification → Program proof → observed primary business outcome → later next decision. Phase 9 may arm that exact real-client state only after the hosted production runtime itself is live-certified; arming grants no approval or execution authority. SEO diagnostics never substitute for a business outcome. Phase 10B Research Mode is read/analyze/compare/plan/draft-only and does not invoke any execution or external mutation path. Phase 10C adds a derived Unified Growth Blueprint that turns evidence into exact manual/assisted guidance; Phase 10D sequences post-scan setup/integrations and prepares asset packs while preserving manual completion as a first-class path. Phase 10E adds a manual completion ledger, per-action prepared packs and source-bound re-scan closure; an applied checkbox still does not equal independent verification. None of these phases can publish, contact, approve, authorize or execute external changes.",
  };
}

export async function prepareMobileInternalAIJob(input: { workspaceSnapshot: WorkspaceSnapshot; businessId: string; commitmentId: string; recipeId: InternalAIJobRecipeId; verificationMode?: "recipe-default" | "required" | "off" }) {
  await ensureRuntimeSchema();
  const workspaceId = input.workspaceSnapshot.workspace.id;
  const business = input.workspaceSnapshot.businesses.find((row) => row.id === input.businessId);
  if (!business) throw new Error("Business is not available in this workspace.");
  const bundle = await loadProgramBundle(workspaceId, business);
  if (!bundle) throw new Error("This business does not have a persisted Growth Program yet.");
  const commitment = bundle.commitments.find((row) => row.id === input.commitmentId);
  if (!commitment) throw new Error("Growth Program commitment was not found.");
  const candidate = eligibleInternalAIJobsForCommitment(commitment).find((row) => row.recipeId === input.recipeId);
  if (!candidate) throw new Error("This AI recipe is not eligible for the selected commitment.");
  const canonicalEvidence = await loadCanonicalBusinessEvidenceSnapshot(business.id);
  const canonicalActionAuthority = await loadCanonicalActionAuthority({ workspaceId, businessId: business.id });
  const evidenceRows = canonicalEvidence.usableClaims;
  const receipts = await listInternalAIJobDraftReceipts({ workspaceId, businessId: business.id, limit: 50 });
  const automatic = autoPayload({ recipeId: input.recipeId, commitment, business, evidenceRows, receipts });
  const recipe = getInternalAIJobRecipe(input.recipeId);
  const facts = approvedFactsForBusiness(business);
  const evidence = evidenceForAI(evidenceRows, input.recipeId);
  const blockers = [...automatic.blockers];
  if ((recipe.evidencePolicy === "required" || recipe.evidencePolicy === "required-and-approved-facts") && !evidence.length) blockers.push("Observed evidence is required.");
  if ((recipe.evidencePolicy === "approved-facts-required" || recipe.evidencePolicy === "required-and-approved-facts") && !facts.length) blockers.push("Approved business facts are required.");
  if (blockers.length) throw new Error([...new Set(blockers)].join(" "));
  const request = compileInternalAIJobDraft({
    recipeId: input.recipeId,
    workspaceId,
    businessId: business.id,
    programId: bundle.program.id,
    commitmentId: commitment.id,
    context: {
      businessSummary: `${business.name} · ${business.category} · ${business.city}, ${business.country}. Primary goal: ${business.primaryGoal}`,
      programObjective: bundle.program.primaryObjective,
      commitmentTitle: commitment.title,
      language: /lithuan/i.test(business.country) ? "lt-LT" : "en",
      evidenceHash: canonicalEvidence.evidenceHash,
      compilerRunId: canonicalActionAuthority.compilerRunId,
      nextBestActionId: canonicalActionAuthority.nextBestActionId,
      targetMetricKeys: parseArray<GrowthMetricKey>(commitment.successMetricKeysJson),
      approvedFacts: facts,
      evidenceClaims: evidence,
      sourceRefs: bundle.sources.map((source) => source.sourceRef).filter(Boolean),
    },
    payload: automatic.payload,
  });
  return runInternalAIJobDraft({ request, verificationMode: input.verificationMode || "recipe-default" });
}
