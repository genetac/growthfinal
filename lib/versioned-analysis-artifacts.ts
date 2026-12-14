import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import { analysisArtifacts } from "@/db/schema";

export const ANALYSIS_ARTIFACT_SCHEMA_VERSION = 1 as const;
export const ANALYSIS_ARTIFACT_BOUNDARY =
  "Analysis artifacts are versioned interpretations bound to one canonical evidence hash. They may contain deterministic analysis or AI-derived proposals, but they are never canonical evidence, never execution authority and never proof of ranking/outcome. When the evidence hash or bound Strategy Compiler run changes, the artifact becomes stale and must be refreshed before it is treated as current analysis.";

export type AnalysisArtifactType =
  | "final-ai-review"
  | "zero-budget-ai"
  | "competitor-analysis"
  | "keyword-intent"
  | "content-gap"
  | "website-architecture"
  | "local-geo"
  | "authority"
  | "technical-seo"
  | "seo-geo-master-plan"
  | "outcome-review"
  | "website-assessment"
  | "module-proposal";

export type AnalysisArtifactFreshness = "current" | "stale-evidence" | "stale-strategy";

export type AnalysisArtifactRecord = {
  id: string;
  workspaceId: string;
  businessId: string;
  artifactType: AnalysisArtifactType;
  artifactVersion: number;
  runStatus: string;
  evidenceHash: string;
  evidencePacketHash: string;
  compilerRunId: string;
  nextBestActionId: string;
  providerId: string;
  model: string;
  sourceRef: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  validation: Record<string, unknown>;
  boundary: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type AnalysisArtifactView = AnalysisArtifactRecord & {
  freshness: AnalysisArtifactFreshness;
  freshnessReason: string;
};

function parseObject(value: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function analysisArtifactIdentity(input: {
  businessId: string;
  artifactType: AnalysisArtifactType;
  artifactVersion?: number;
  evidenceHash: string;
  compilerRunId?: string;
  providerId?: string;
  model?: string;
}) {
  return `analysis_${(await sha256(JSON.stringify({
    businessId: input.businessId,
    artifactType: input.artifactType,
    artifactVersion: input.artifactVersion || ANALYSIS_ARTIFACT_SCHEMA_VERSION,
    evidenceHash: input.evidenceHash,
    compilerRunId: input.compilerRunId || "",
    providerId: input.providerId || "deterministic",
    model: input.model || "",
  }))).slice(0, 40)}`;
}

export function analysisArtifactFreshness(input: {
  artifactEvidenceHash: string;
  currentEvidenceHash: string;
  artifactCompilerRunId?: string;
  currentCompilerRunId?: string;
}): { freshness: AnalysisArtifactFreshness; reason: string } {
  if (!input.currentEvidenceHash || input.artifactEvidenceHash !== input.currentEvidenceHash) {
    return {
      freshness: "stale-evidence",
      reason: "Canonical evidence changed after this analysis was produced. Refresh analysis before using its conclusions as current planning input.",
    };
  }
  const artifactRun = input.artifactCompilerRunId || "";
  const currentRun = input.currentCompilerRunId || "";
  if (artifactRun !== currentRun && (artifactRun || currentRun)) {
    return {
      freshness: "stale-strategy",
      reason: "The Strategy Compiler run changed after this analysis was produced. Refresh or rebind the analysis before treating it as current strategy context.",
    };
  }
  return { freshness: "current", reason: "Artifact matches the current canonical evidence revision and bound strategy state." };
}

export async function persistAnalysisArtifact(input: {
  workspaceId: string;
  businessId: string;
  artifactType: AnalysisArtifactType;
  artifactVersion?: number;
  runStatus?: "completed" | "failed";
  evidenceHash: string;
  evidencePacketHash?: string;
  compilerRunId?: string;
  nextBestActionId?: string;
  providerId?: string;
  model?: string;
  sourceRef?: string;
  input?: Record<string, unknown>;
  output?: Record<string, unknown>;
  validation?: Record<string, unknown>;
  boundary?: string;
  createdBy?: string;
  createdAt?: string;
  replaceExisting?: boolean;
}) {
  await ensureRuntimeSchema();
  if (!input.evidenceHash) throw new Error("Analysis artifacts require a canonical evidence hash.");
  const timestamp = input.createdAt || new Date().toISOString();
  const artifactVersion = input.artifactVersion || ANALYSIS_ARTIFACT_SCHEMA_VERSION;
  const providerId = input.providerId || "deterministic";
  const model = input.model || "";
  const compilerRunId = input.compilerRunId || "";
  const id = await analysisArtifactIdentity({
    businessId: input.businessId,
    artifactType: input.artifactType,
    artifactVersion,
    evidenceHash: input.evidenceHash,
    compilerRunId,
    providerId,
    model,
  });
  const existing = await getDb().select({ id: analysisArtifacts.id }).from(analysisArtifacts).where(eq(analysisArtifacts.id, id)).limit(1);
  if (existing[0]?.id && !input.replaceExisting) return id;

  const values = {
    id,
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    artifactType: input.artifactType,
    artifactVersion,
    status: input.runStatus || "completed",
    evidenceHash: input.evidenceHash,
    evidencePacketHash: input.evidencePacketHash || "",
    compilerRunId,
    nextBestActionId: input.nextBestActionId || "",
    providerId,
    model,
    sourceRef: input.sourceRef || "",
    inputJson: JSON.stringify(input.input || {}),
    outputJson: JSON.stringify(input.output || {}),
    validationJson: JSON.stringify(input.validation || {}),
    boundary: input.boundary || ANALYSIS_ARTIFACT_BOUNDARY,
    createdBy: input.createdBy || "system",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  await getDb().insert(analysisArtifacts).values(values).onConflictDoUpdate({
    target: analysisArtifacts.id,
    set: {
      status: values.status,
      nextBestActionId: values.nextBestActionId,
      sourceRef: values.sourceRef,
      inputJson: values.inputJson,
      outputJson: values.outputJson,
      validationJson: values.validationJson,
      boundary: values.boundary,
      updatedAt: timestamp,
    },
  });
  return id;
}

function rowToRecord(row: typeof analysisArtifacts.$inferSelect): AnalysisArtifactRecord {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    artifactType: row.artifactType as AnalysisArtifactType,
    artifactVersion: row.artifactVersion,
    runStatus: row.status,
    evidenceHash: row.evidenceHash,
    evidencePacketHash: row.evidencePacketHash,
    compilerRunId: row.compilerRunId,
    nextBestActionId: row.nextBestActionId,
    providerId: row.providerId,
    model: row.model,
    sourceRef: row.sourceRef,
    input: parseObject(row.inputJson),
    output: parseObject(row.outputJson),
    validation: parseObject(row.validationJson),
    boundary: row.boundary || ANALYSIS_ARTIFACT_BOUNDARY,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listAnalysisArtifacts(input: {
  workspaceId: string;
  businessId: string;
  currentEvidenceHash: string;
  currentCompilerRunId?: string;
  limit?: number;
}): Promise<AnalysisArtifactView[]> {
  await ensureRuntimeSchema();
  const rows = await getDb().select().from(analysisArtifacts)
    .where(and(eq(analysisArtifacts.workspaceId, input.workspaceId), eq(analysisArtifacts.businessId, input.businessId)))
    .orderBy(desc(analysisArtifacts.updatedAt))
    .limit(Math.max(1, Math.min(100, input.limit || 50)));
  return rows.map((row) => {
    const artifact = rowToRecord(row);
    const freshness = analysisArtifactFreshness({
      artifactEvidenceHash: artifact.evidenceHash,
      currentEvidenceHash: input.currentEvidenceHash,
      artifactCompilerRunId: artifact.compilerRunId,
      currentCompilerRunId: input.currentCompilerRunId || "",
    });
    return { ...artifact, freshness: freshness.freshness, freshnessReason: freshness.reason };
  });
}

export function latestAnalysisByType(artifacts: AnalysisArtifactView[]) {
  const latest = new Map<AnalysisArtifactType, AnalysisArtifactView>();
  for (const artifact of artifacts) {
    if (!latest.has(artifact.artifactType)) latest.set(artifact.artifactType, artifact);
  }
  return latest;
}

export function analysisArtifactSummary(artifacts: AnalysisArtifactView[]) {
  const latest = [...latestAnalysisByType(artifacts).values()];
  return {
    current: latest.filter((row) => row.freshness === "current").length,
    stale: latest.filter((row) => row.freshness !== "current").length,
    totalTypes: latest.length,
    staleTypes: latest.filter((row) => row.freshness !== "current").map((row) => row.artifactType),
    currentTypes: latest.filter((row) => row.freshness === "current").map((row) => row.artifactType),
  };
}
