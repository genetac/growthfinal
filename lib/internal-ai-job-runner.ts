import { and, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import { internalAIJobRuns } from "@/db/schema";
import { compileInternalAIJobDraft, getInternalAIJobRecipe } from "./internal-ai-job-registry";
import { runAITaskText } from "./ai-task-router";
import {
  parseInternalAIJobStructuredOutput,
  sha256Json,
  stableJson,
  validateInternalAIJobStructuredOutput,
} from "./internal-ai-job-validation";
import { persistAnalysisArtifact, type AnalysisArtifactType } from "./versioned-analysis-artifacts";
import type {
  InternalAIJobDraftReceipt,
  InternalAIJobDraftRequest,
} from "./types";

export const INTERNAL_AI_JOB_RUNNER_VERSION = "v1.4.0";
export const INTERNAL_AI_JOB_RUNNER_BOUNDARY =
  "The Internal AI Job Runner may route evidence-bound draft/research jobs through the existing AI Task Router and persist draft receipts. It cannot approve work, mutate canonical evidence, modify Growth Program commitments, compile an executable GrowthAction, call connectors, publish, send outreach, or treat an AI verifier as real-world verification.";

const now = () => new Date().toISOString();
const receiptId = () => `internal_ai_draft_${crypto.randomUUID()}`;
const compact = (value: unknown, limit = 4_000) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);


function artifactTypeForRecipe(recipeId: string): AnalysisArtifactType {
  if (recipeId === "competitor_analysis") return "competitor-analysis";
  if (recipeId === "keyword_intent_cluster") return "keyword-intent";
  if (recipeId === "page_blueprint") return "website-architecture";
  if (["article_brief", "content_gap", "content_creation"].includes(recipeId)) return "content-gap";
  if (recipeId === "backlink_qualification") return "authority";
  if (recipeId === "gbp_content") return "local-geo";
  if (recipeId === "technical_qa") return "technical-seo";
  if (recipeId === "outcome_review") return "outcome-review";
  return "final-ai-review";
}

async function persistVersionedAIArtifact(input: { request: InternalAIJobDraftRequest; receipt: InternalAIJobDraftReceipt }) {
  const evidenceHash = input.request.context.evidenceHash || "";
  if (!evidenceHash) return; // compatibility job created before canonical evidence binding
  await persistAnalysisArtifact({
    workspaceId: input.request.workspaceId,
    businessId: input.request.businessId,
    artifactType: artifactTypeForRecipe(input.request.recipeId),
    runStatus: input.receipt.status === "succeeded" ? "completed" : "failed",
    evidenceHash,
    evidencePacketHash: input.receipt.requestHash,
    compilerRunId: input.request.context.compilerRunId || "",
    nextBestActionId: input.request.context.nextBestActionId || "",
    providerId: input.receipt.provider.providerId || "ai-router",
    model: input.receipt.provider.model || "",
    sourceRef: `internal-ai-job:${input.receipt.id}`,
    input: {
      recipeId: input.request.recipeId,
      recipeVersion: input.request.recipeVersion,
      commitmentId: input.request.commitmentId || "",
      approvedFactRefs: input.receipt.provenance.approvedFactRefs,
      evidenceClaimIds: input.receipt.provenance.evidenceClaimIds,
      sourceRefs: input.receipt.provenance.sourceRefs,
    },
    output: input.receipt.output || { error: input.receipt.error },
    validation: {
      receiptStatus: input.receipt.status,
      validatorState: input.receipt.validation.state,
      independentVerification: input.receipt.independentVerification.state,
      decisionAuthority: "none",
      canonicalEvidence: false,
      externalMutation: "forbidden",
    },
    createdBy: "internal-ai-job-runner",
    replaceExisting: true,
    createdAt: input.receipt.completedAt,
  });
}

function verificationRubric(request: InternalAIJobDraftRequest) {
  return [
    `Recipe: ${request.recipeId}@${request.recipeVersion}.`,
    `Required fields: ${request.outputContract.requiredFields.join(", ")}.`,
    "Reject unsupported business, competitor, search, SEO/GEO, revenue, profit, traffic, backlink, ranking or performance claims.",
    "Reject any claim that the draft is approved, published, executed, independently observed in the real world, or causally proven.",
    "Pass only if the output respects supplied approved facts/evidence and the structured task contract.",
  ].join(" ");
}

function shouldRequireIndependentVerification(
  request: InternalAIJobDraftRequest,
  mode: "recipe-default" | "required" | "off",
) {
  if (mode === "required") return true;
  if (mode === "off") return false;
  return getInternalAIJobRecipe(request.recipeId).independentVerificationRecommended;
}

function assertCompiledRequestIntegrity(request: InternalAIJobDraftRequest) {
  const canonical = compileInternalAIJobDraft({
    recipeId: request.recipeId,
    workspaceId: request.workspaceId,
    businessId: request.businessId,
    programId: request.programId,
    commitmentId: request.commitmentId,
    context: request.context,
    payload: request.payload,
    createdAt: request.createdAt,
  });
  if (canonical.taskClass !== request.taskClass || canonical.riskClass !== request.riskClass) {
    throw new Error("Internal AI job routing class was modified after compilation.");
  }
  if (canonical.system !== request.system || canonical.prompt !== request.prompt) {
    throw new Error("Internal AI job instructions were modified after compilation. Recompile the job before running it.");
  }
  if (stableJson(canonical.outputContract) !== stableJson(request.outputContract) || stableJson(canonical.safety) !== stableJson(request.safety)) {
    throw new Error("Internal AI job output/safety contract was modified after compilation.");
  }
}

async function persistReceipt(receipt: InternalAIJobDraftReceipt) {
  await ensureRuntimeSchema();
  await getDb().insert(internalAIJobRuns).values({
    id: receipt.id,
    workspaceId: receipt.workspaceId,
    businessId: receipt.businessId,
    programId: receipt.programId,
    commitmentId: receipt.commitmentId || "",
    recipeId: receipt.recipeId,
    recipeVersion: receipt.recipeVersion,
    taskClass: receipt.taskClass,
    riskClass: receipt.riskClass,
    status: receipt.status,
    requestHash: receipt.requestHash,
    responseHash: receipt.responseHash,
    routeId: receipt.provider.routeId,
    providerId: receipt.provider.providerId,
    providerLabel: receipt.provider.providerLabel,
    model: receipt.provider.model,
    costTier: receipt.provider.costTier,
    qualityTier: receipt.provider.qualityTier,
    latencyMs: receipt.timing.latencyMs,
    validatorState: receipt.validation.state,
    independentVerificationRouteId: receipt.independentVerification.routeId,
    independentVerificationState: receipt.independentVerification.state,
    attemptsJson: JSON.stringify(receipt.attempts),
    approvedFactRefsJson: JSON.stringify(receipt.provenance.approvedFactRefs),
    evidenceClaimIdsJson: JSON.stringify(receipt.provenance.evidenceClaimIds),
    sourceRefsJson: JSON.stringify(receipt.provenance.sourceRefs),
    outputJson: JSON.stringify(receipt.output || {}),
    error: receipt.error,
    createdAt: receipt.createdAt,
    completedAt: receipt.completedAt,
  });
}

function baseReceipt(input: {
  request: InternalAIJobDraftRequest;
  id: string;
  requestHash: string;
  completedAt: string;
}): Omit<InternalAIJobDraftReceipt, "status" | "responseHash" | "provider" | "timing" | "attempts" | "validation" | "independentVerification" | "output" | "error"> {
  return {
    schemaVersion: 1,
    id: input.id,
    receiptKind: "internal-ai-draft",
    workspaceId: input.request.workspaceId,
    businessId: input.request.businessId,
    programId: input.request.programId,
    commitmentId: input.request.commitmentId,
    recipeId: input.request.recipeId,
    recipeVersion: input.request.recipeVersion,
    taskClass: input.request.taskClass,
    riskClass: input.request.riskClass,
    requestHash: input.requestHash,
    createdAt: input.request.createdAt,
    completedAt: input.completedAt,
    provenance: {
      approvedFactRefs: input.request.context.approvedFacts.map((fact) => fact.factRef),
      evidenceClaimIds: input.request.context.evidenceClaims.map((claim) => claim.claimId),
      sourceRefs: [...input.request.context.sourceRefs],
    },
    safety: {
      draftOnly: true,
      executionReceipt: false,
      canonicalEvidence: false,
      decisionAuthority: "none",
      externalMutation: "forbidden",
      directGrowthActionCompilation: "forbidden",
      humanApprovalRequiredBeforeExternalUse: true,
    },
  };
}

export async function runInternalAIJobDraft(input: {
  request: InternalAIJobDraftRequest;
  verificationMode?: "recipe-default" | "required" | "off";
  maxTokens?: number;
  maxAttempts?: number;
}): Promise<InternalAIJobDraftReceipt> {
  const request = input.request;
  const recipe = getInternalAIJobRecipe(request.recipeId);
  if (request.recipeVersion !== recipe.version) {
    throw new Error(`Internal AI job recipe version mismatch: request=${request.recipeVersion}, registry=${recipe.version}. Recompile the job before running it.`);
  }
  if (!request.safety.draftOnly || request.safety.externalMutation !== "forbidden" || request.safety.directGrowthActionCompilation !== "forbidden") {
    throw new Error("Internal AI job safety boundary is invalid; refusing to route the job.");
  }
  assertCompiledRequestIntegrity(request);

  const id = receiptId();
  const requestHash = await sha256Json({
    recipeId: request.recipeId,
    recipeVersion: request.recipeVersion,
    workspaceId: request.workspaceId,
    businessId: request.businessId,
    programId: request.programId,
    commitmentId: request.commitmentId,
    createdAt: request.createdAt,
    context: request.context,
    payload: request.payload,
    outputContract: request.outputContract,
    safety: request.safety,
    system: request.system,
    prompt: request.prompt,
  });
  const verificationRequired = shouldRequireIndependentVerification(request, input.verificationMode || "recipe-default");

  try {
    let parsed: Record<string, unknown> | null = null;
    let validation: ReturnType<typeof validateInternalAIJobStructuredOutput> | null = null;
    const result = await runAITaskText({
      workspaceId: request.workspaceId,
      businessId: request.businessId,
      taskClass: request.taskClass,
      riskClass: request.riskClass,
      system: request.system,
      prompt: request.prompt,
      maxTokens: input.maxTokens || 8_000,
      maxAttempts: input.maxAttempts || 3,
      requireIndependentVerification: verificationRequired,
      verificationRubric: verificationRubric(request),
      validateText: (text) => {
        parsed = parseInternalAIJobStructuredOutput(text);
        validation = validateInternalAIJobStructuredOutput({ recipe, request, output: parsed });
      },
    });
    if (!parsed || !validation) throw new Error("Internal AI job passed router execution without a validated structured output.");

    const completedAt = now();
    const receipt: InternalAIJobDraftReceipt = {
      ...baseReceipt({ request, id, requestHash, completedAt }),
      status: "succeeded",
      responseHash: await sha256Json(parsed),
      provider: {
        routeId: result.route.id,
        providerId: result.route.providerId,
        providerLabel: result.route.providerLabel,
        model: result.route.model,
        costTier: result.route.costTier,
        qualityTier: result.route.qualityTier,
        actualCost: null,
        actualCostEvidence: "unavailable",
      },
      timing: { latencyMs: result.latencyMs },
      attempts: result.attempts.map((attempt) => ({ ...attempt })),
      validation,
      independentVerification: { ...result.independentVerification },
      output: parsed,
      error: "",
    };
    await persistReceipt(receipt);
    await persistVersionedAIArtifact({ request, receipt });
    return receipt;
  } catch (error) {
    const completedAt = now();
    const message = compact(error instanceof Error ? error.message : "Internal AI job failed.", 4_000);
    const receipt: InternalAIJobDraftReceipt = {
      ...baseReceipt({ request, id, requestHash, completedAt }),
      status: "failed",
      responseHash: "",
      provider: {
        routeId: "",
        providerId: "",
        providerLabel: "",
        model: "",
        costTier: null,
        qualityTier: null,
        actualCost: null,
        actualCostEvidence: "unavailable",
      },
      timing: { latencyMs: null },
      attempts: [],
      validation: {
        state: "failed",
        requiredFields: [...recipe.requiredOutputFields],
        factReferenceState: "failed",
        evidenceReferenceState: "failed",
        syntheticMetricGuard: "failed",
      },
      independentVerification: {
        required: verificationRequired,
        routeId: "",
        state: "not-completed",
      },
      output: null,
      error: message,
    };
    try {
      await persistReceipt(receipt);
      await persistVersionedAIArtifact({ request, receipt });
    } catch { /* router/validation error remains primary */ }
    throw error;
  }
}

export async function listInternalAIJobDraftReceipts(input: {
  workspaceId: string;
  businessId?: string;
  allowedBusinessIds?: string[];
  limit?: number;
}): Promise<InternalAIJobDraftReceipt[]> {
  await ensureRuntimeSchema();
  const db = getDb();
  const limit = Math.max(1, Math.min(100, input.limit || 30));
  if (input.allowedBusinessIds && (!input.allowedBusinessIds.length || input.businessId && !input.allowedBusinessIds.includes(input.businessId))) return [];
  const rows = await db.select().from(internalAIJobRuns).where(and(
    eq(internalAIJobRuns.workspaceId, input.workspaceId),
    ...(input.businessId ? [eq(internalAIJobRuns.businessId, input.businessId)] : []),
    ...(input.allowedBusinessIds ? [inArray(internalAIJobRuns.businessId, input.allowedBusinessIds)] : []),
  )).orderBy(desc(internalAIJobRuns.createdAt)).limit(limit);

  return rows.map((row) => {
    const output = row.status === "succeeded" ? JSON.parse(row.outputJson || "{}") as Record<string, unknown> : null;
    return ({
    schemaVersion: 1,
    id: row.id,
    receiptKind: "internal-ai-draft",
    status: row.status as InternalAIJobDraftReceipt["status"],
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    programId: row.programId,
    commitmentId: row.commitmentId || null,
    recipeId: row.recipeId as InternalAIJobDraftReceipt["recipeId"],
    recipeVersion: row.recipeVersion,
    taskClass: row.taskClass as InternalAIJobDraftReceipt["taskClass"],
    riskClass: row.riskClass as InternalAIJobDraftReceipt["riskClass"],
    requestHash: row.requestHash,
    responseHash: row.responseHash,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
    provider: {
      routeId: row.routeId,
      providerId: row.providerId,
      providerLabel: row.providerLabel,
      model: row.model,
      costTier: row.costTier,
      qualityTier: row.qualityTier,
      actualCost: null,
      actualCostEvidence: "unavailable",
    },
    timing: { latencyMs: row.latencyMs },
    attempts: JSON.parse(row.attemptsJson || "[]"),
    validation: {
      state: row.validatorState === "passed" ? "passed" : "failed",
      requiredFields: getInternalAIJobRecipe(row.recipeId as InternalAIJobDraftReceipt["recipeId"]).requiredOutputFields,
      factReferenceState: row.validatorState !== "passed" ? "failed" : output && Object.prototype.hasOwnProperty.call(output, "factRefsUsed") ? "passed" : "not-applicable",
      evidenceReferenceState: row.validatorState !== "passed" ? "failed" : output && Object.prototype.hasOwnProperty.call(output, "evidenceRefs") ? "passed" : "not-applicable",
      syntheticMetricGuard: row.validatorState === "passed" ? "passed" : "failed",
    },
    independentVerification: {
      required: row.independentVerificationState !== "not-requested",
      routeId: row.independentVerificationRouteId,
      state: row.independentVerificationState,
    },
    provenance: {
      approvedFactRefs: JSON.parse(row.approvedFactRefsJson || "[]"),
      evidenceClaimIds: JSON.parse(row.evidenceClaimIdsJson || "[]"),
      sourceRefs: JSON.parse(row.sourceRefsJson || "[]"),
    },
    output,
    error: row.error,
    safety: {
      draftOnly: true,
      executionReceipt: false,
      canonicalEvidence: false,
      decisionAuthority: "none",
      externalMutation: "forbidden",
      directGrowthActionCompilation: "forbidden",
      humanApprovalRequiredBeforeExternalUse: true,
    },
  });
  });
}
