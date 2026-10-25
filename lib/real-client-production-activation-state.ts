import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import {
  businessLifecycleProfiles,
  businesses,
  evidenceClaims,
  growthPolicies,
  growthPrograms,
  programSources,
  providerConnections,
  realClientActivationSessions,
  strategyCompilerRuns,
  workspaceOperatorState,
} from "@/db/schema";
import { latestProductionCertification } from "./production-certification";
import { productionLaunchReadiness } from "./production-launch-readiness";
import { loadProgramGrowthActionState } from "./program-growth-action-state";
import { compileCurrentRealClientClosedLoopCertification } from "./real-client-certification-state";
import {
  assertRealClientProductionActivationSafety,
  compileRealClientProductionActivation,
  REAL_CLIENT_PRODUCTION_ACTIVATION_BOUNDARY,
} from "./real-client-production-activation";
import type {
  MobileRealClientProductionActivationState,
  RealClientProductionActivation,
  RealClientProductionActivationInput,
  RealClientProductionActivationSession,
} from "./types";

const now = () => new Date().toISOString();
const authoritative = new Set(["contractual", "client-approved", "operator-approved"]);

function parseJson<T>(value: string | null | undefined, fallback: T): T {
  try { return JSON.parse(value || "") as T; } catch { return fallback; }
}

function sessionFromRow(row: typeof realClientActivationSessions.$inferSelect): RealClientProductionActivationSession {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    programId: row.programId,
    releaseVersion: row.releaseVersion,
    productionCertificationRunId: row.productionCertificationRunId,
    activationHash: row.activationHash,
    snapshot: parseJson<RealClientProductionActivation>(row.snapshotJson, {} as RealClientProductionActivation),
    armedBy: row.armedBy,
    armedAt: row.armedAt,
    boundary: row.boundary,
  };
}

function connectorProviderId(connector: string) {
  const value = String(connector || "").trim().toLowerCase();
  if (!value || ["manual", "manual-operator", "none", "human", "internal", "growth-os-managed-site"].includes(value)) return "";
  if (value.includes("wordpress")) return "wordpress";
  if (value.includes("business-profile") || value.includes("google-business-profile") || value === "gbp") return "business-profile";
  if (value.includes("search-console") || value === "gsc") return "search-console";
  if (value.includes("gmail")) return "gmail";
  return value;
}

async function latestActivationSession(input: { workspaceId: string; businessId: string }) {
  const row = await getDb().query.realClientActivationSessions.findFirst({
    where: and(eq(realClientActivationSessions.workspaceId, input.workspaceId), eq(realClientActivationSessions.businessId, input.businessId)),
    orderBy: [desc(realClientActivationSessions.armedAt)],
  });
  return row ? sessionFromRow(row) : null;
}

export async function listRealClientProductionActivationSessions(input: { workspaceId: string; businessId: string; limit?: number }) {
  await ensureRuntimeSchema();
  const rows = await getDb().select().from(realClientActivationSessions)
    .where(and(eq(realClientActivationSessions.workspaceId, input.workspaceId), eq(realClientActivationSessions.businessId, input.businessId)))
    .orderBy(desc(realClientActivationSessions.armedAt))
    .limit(Math.max(1, Math.min(50, Number(input.limit || 10))));
  return rows.map(sessionFromRow);
}

async function buildActivationInput(input: { workspaceId: string; businessId: string; latestSession: RealClientProductionActivationSession | null; compiledAt?: string }): Promise<RealClientProductionActivationInput> {
  await ensureRuntimeSchema();
  const db = getDb();
  const compiledAt = input.compiledAt || now();
  const [business, lifecycle, operator, program, evidenceRows, strategy, policy, passiveProduction, productionCertification, programActionState, closedLoop] = await Promise.all([
    db.query.businesses.findFirst({ where: and(eq(businesses.workspaceId, input.workspaceId), eq(businesses.id, input.businessId)) }),
    db.query.businessLifecycleProfiles.findFirst({ where: and(eq(businessLifecycleProfiles.workspaceId, input.workspaceId), eq(businessLifecycleProfiles.businessId, input.businessId)) }),
    db.query.workspaceOperatorState.findFirst({ where: eq(workspaceOperatorState.workspaceId, input.workspaceId) }),
    db.query.growthPrograms.findFirst({ where: and(eq(growthPrograms.workspaceId, input.workspaceId), eq(growthPrograms.businessId, input.businessId)), orderBy: [desc(growthPrograms.updatedAt)] }),
    db.select().from(evidenceClaims).where(and(eq(evidenceClaims.workspaceId, input.workspaceId), eq(evidenceClaims.businessId, input.businessId))).orderBy(desc(evidenceClaims.observedAt)).limit(50),
    db.query.strategyCompilerRuns.findFirst({ where: and(eq(strategyCompilerRuns.workspaceId, input.workspaceId), eq(strategyCompilerRuns.businessId, input.businessId)), orderBy: [desc(strategyCompilerRuns.createdAt)] }),
    db.query.growthPolicies.findFirst({ where: and(eq(growthPolicies.workspaceId, input.workspaceId), eq(growthPolicies.businessId, input.businessId)) }),
    productionLaunchReadiness(),
    latestProductionCertification(input.workspaceId),
    loadProgramGrowthActionState({ workspaceId: input.workspaceId, businessId: input.businessId, generatedAt: compiledAt }),
    compileCurrentRealClientClosedLoopCertification({ workspaceId: input.workspaceId, businessId: input.businessId }),
  ]);
  if (!business) throw new Error("Business is not available in this workspace.");

  const sourceRows = program ? await db.select().from(programSources).where(eq(programSources.programId, program.id)) : [];
  const authoritativeSources = sourceRows.filter((row) => authoritative.has(row.authority));
  const metricStrategy = programActionState.bundle?.metricStrategy;
  const receipt = programActionState.latestReceipt;
  const requiredConnector = String(receipt?.actionSnapshot?.executionConnector || "").trim();
  const providerId = connectorProviderId(requiredConnector);
  const connection = providerId ? await db.query.providerConnections.findFirst({
    where: and(eq(providerConnections.workspaceId, input.workspaceId), eq(providerConnections.businessId, input.businessId), eq(providerConnections.providerId, providerId)),
  }) : null;
  const internalConnector = !providerId;

  const latestClaimIds = evidenceRows.slice(0, 12).map((row) => row.id);
  const blockedChecks = passiveProduction.checks.filter((check) => check.state === "blocked").map((check) => check.id);
  const warningChecks = passiveProduction.checks.filter((check) => check.state === "warning").map((check) => check.id);

  return {
    workspaceId: input.workspaceId,
    compiledAt,
    staleAfterDays: 35,
    primaryMetricKeys: metricStrategy?.primaryMetricKeys || [],
    production: {
      releaseVersion: passiveProduction.engineVersion,
      passiveStatus: passiveProduction.status,
      blockedChecks,
      warningChecks,
      certificationRunId: productionCertification?.id || "",
      certificationStatus: productionCertification?.status || "missing",
      certificationCompletedAt: productionCertification?.completedAt || null,
    },
    client: {
      businessId: business.id,
      isDemo: Boolean(business.isDemo),
      lifecycleMode: lifecycle?.mode || "unclassified",
      lifecycleRecordId: lifecycle?.id || "",
      lifecycleUpdatedAt: lifecycle?.updatedAt || null,
    },
    mobile: {
      activeBusinessId: operator?.activeBusinessId || "",
      updatedAt: operator?.updatedAt || null,
    },
    program: program ? {
      programId: program.id,
      status: program.status,
      authoritativeSourceCount: authoritativeSources.length,
      unhashedAuthoritativeSourceCount: authoritativeSources.filter((row) => !String(row.sourceHash || "").trim()).length,
      sourceIds: authoritativeSources.map((row) => row.id),
      updatedAt: program.updatedAt,
    } : null,
    evidence: {
      totalClaims: evidenceRows.length,
      latestClaimIds,
      latestObservedAt: evidenceRows[0]?.observedAt || null,
    },
    strategy: strategy?.nextBestOpportunityId && strategy?.nextBestActionId ? {
      compilerRunId: strategy.id,
      opportunityId: strategy.nextBestOpportunityId,
      actionId: strategy.nextBestActionId,
      createdAt: strategy.createdAt,
    } : null,
    programAction: receipt ? {
      state: programActionState.state,
      blocker: programActionState.blocker,
      compilationId: receipt.id,
      commitmentId: receipt.commitmentId,
      opportunityId: receipt.opportunityId,
      compilerRunId: receipt.compilerRunId,
      actionId: receipt.actionId,
      actionContractHash: receipt.actionContractHash,
      executionWindow: receipt.executionWindow,
      requiredConnector,
      compiledAt: receipt.compiledAt,
    } : programActionState.bridge?.current ? {
      state: programActionState.state,
      blocker: programActionState.blocker,
      compilationId: "",
      commitmentId: programActionState.bridge.current.commitmentId,
      opportunityId: programActionState.bridge.current.opportunityId,
      compilerRunId: programActionState.bridge.current.compilerRunId,
      actionId: programActionState.bridge.current.actionId,
      actionContractHash: programActionState.bridge.current.actionContractHash,
      executionWindow: programActionState.bridge.current.executionWindow,
      requiredConnector: programActionState.bridge.current.actionSnapshot?.executionConnector || "",
      compiledAt: compiledAt,
    } : null,
    connector: {
      requiredConnector,
      providerId,
      connectionId: connection?.id || "",
      status: internalConnector ? "internal" : connection?.status || "missing",
      ready: internalConnector || connection?.status === "connected",
      detail: internalConnector ? "Covered by the certified hosted Growth OS runtime." : connection?.lastError || connection?.externalLocationLabel || "No connected provider credential was found.",
      updatedAt: connection?.updatedAt || productionCertification?.completedAt || null,
    },
    policy: {
      exists: Boolean(policy),
      policyId: policy?.id || "",
      autonomyLevel: Number(policy?.autonomyLevel || 0),
      updatedAt: policy?.updatedAt || null,
    },
    closedLoop: {
      status: closedLoop.status,
      traceHash: closedLoop.traceHash,
      compiledAt: closedLoop.compiledAt,
    },
    latestSession: input.latestSession,
  };
}

export async function compileCurrentRealClientProductionActivation(input: { workspaceId: string; businessId: string; compiledAt?: string }) {
  const latestSession = await latestActivationSession(input);
  const model = await buildActivationInput({ ...input, latestSession });
  return assertRealClientProductionActivationSafety(await compileRealClientProductionActivation(model));
}

export async function armRealClientProductionActivation(input: { workspaceId: string; businessId: string; actor: string; armedAt?: string }) {
  const armedAt = input.armedAt || now();
  const model = await buildActivationInput({ workspaceId: input.workspaceId, businessId: input.businessId, latestSession: null, compiledAt: armedAt });
  const activation = assertRealClientProductionActivationSafety(await compileRealClientProductionActivation(model));
  if (activation.preflightStatus !== "ready-to-arm") {
    throw new Error(`Real-client production activation is not ready to arm. Next gate: ${activation.nextGateLabel || activation.status}.`);
  }
  const db = getDb();
  const existing = await db.query.realClientActivationSessions.findFirst({ where: eq(realClientActivationSessions.activationHash, activation.activationHash) });
  if (existing) return sessionFromRow(existing);
  const id = `phase9:${input.businessId}:${activation.activationHash.slice(0, 32)}`;
  await db.insert(realClientActivationSessions).values({
    id,
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    programId: activation.programId,
    releaseVersion: activation.releaseVersion,
    productionCertificationRunId: model.production.certificationRunId,
    activationHash: activation.activationHash,
    snapshotJson: JSON.stringify(activation),
    armedBy: input.actor,
    armedAt,
    boundary: REAL_CLIENT_PRODUCTION_ACTIVATION_BOUNDARY,
    createdAt: armedAt,
  }).onConflictDoNothing({ target: realClientActivationSessions.activationHash });
  const row = await db.query.realClientActivationSessions.findFirst({ where: eq(realClientActivationSessions.activationHash, activation.activationHash) });
  if (!row) throw new Error("Phase 9 activation session could not be persisted.");
  return sessionFromRow(row);
}

export async function loadMobileRealClientProductionActivationState(input: { workspaceId: string; businessId: string }): Promise<MobileRealClientProductionActivationState> {
  const [current, recentSessions] = await Promise.all([
    compileCurrentRealClientProductionActivation(input),
    listRealClientProductionActivationSessions({ ...input, limit: 8 }),
  ]);
  return {
    current,
    latestSession: recentSessions[0] || null,
    recentSessions,
    boundary: REAL_CLIENT_PRODUCTION_ACTIVATION_BOUNDARY,
  };
}
