import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import { growthArtifactVersions } from "@/db/schema";
import { GROWTH_ARTIFACT_STORAGE_BOUNDARY } from "./production-hardening-contracts.ts";
export { GROWTH_ARTIFACT_STORAGE_BOUNDARY };

const CATEGORIES = new Set(["snapshots", "evidence", "research", "competitors", "opportunities", "plans", "experiments", "reports", "implementation", "verification"]);
export class GrowthArtifactConflictError extends Error {
  constructor(){super('This selection changed in another session. Reload it before saving again.');this.name='GrowthArtifactConflictError';}
}

export async function storeGrowthArtifactVersion(input: {
  workspaceId: string; businessId: string; artifactKey: string; category: string; name: string;
  content: unknown; contentType?: string; evidenceRefs?: string[]; createdBy?: Record<string, unknown>; createdAt?: string; expectedVersion?:number;
}) {
  if (!input.workspaceId.trim() || !input.businessId.trim()) throw new Error("workspaceId and businessId are required");
  if (!input.artifactKey.trim()) throw new Error("artifactKey is required");
  if (!CATEGORIES.has(input.category)) throw new Error(`Unsupported artifact category ${input.category}`);
  await ensureRuntimeSchema();
  const db = getDb();
  const latest = await db.select().from(growthArtifactVersions).where(and(eq(growthArtifactVersions.workspaceId, input.workspaceId), eq(growthArtifactVersions.artifactKey, input.artifactKey))).orderBy(desc(growthArtifactVersions.version)).limit(1);
  const version = (latest[0]?.version || 0) + 1;
  if(input.expectedVersion!==undefined&&input.expectedVersion!==version-1)throw new GrowthArtifactConflictError();
  const id = `${input.artifactKey}:v${version}`;
  const createdAt = input.createdAt || new Date().toISOString();
  const path = `/business/${input.businessId}/${input.category}/${input.name}`;
  const row = {
    id, artifactKey: input.artifactKey, version, workspaceId: input.workspaceId, businessId: input.businessId,
    category: input.category, name: input.name, path, contentType: input.contentType || "application/json",
    contentJson: JSON.stringify(input.content ?? null), evidenceRefsJson: JSON.stringify(input.evidenceRefs || []),
    createdByJson: JSON.stringify(input.createdBy || { type: "engine", id: "growth-os" }), createdAt,
  };
  try{await db.insert(growthArtifactVersions).values(row);}catch(error){
    if(input.expectedVersion!==undefined){const current=await db.select().from(growthArtifactVersions).where(and(eq(growthArtifactVersions.workspaceId,input.workspaceId),eq(growthArtifactVersions.artifactKey,input.artifactKey))).orderBy(desc(growthArtifactVersions.version)).limit(1);if((current[0]?.version||0)>=version)throw new GrowthArtifactConflictError();}
    throw error;
  }
  return { ...row, content: input.content, evidenceRefs: input.evidenceRefs || [], createdBy: input.createdBy || { type: "engine", id: "growth-os" } };
}

export async function listGrowthArtifactVersions(input: { workspaceId: string; artifactKey: string; businessId?: string }) {
  await ensureRuntimeSchema();
  const db = getDb();
  const conditions = [eq(growthArtifactVersions.workspaceId, input.workspaceId), eq(growthArtifactVersions.artifactKey, input.artifactKey)];
  if (input.businessId) conditions.push(eq(growthArtifactVersions.businessId, input.businessId));
  const rows = await db.select().from(growthArtifactVersions).where(and(...conditions)).orderBy(desc(growthArtifactVersions.version));
  return rows.map((row) => ({ ...row, content: JSON.parse(row.contentJson), evidenceRefs: JSON.parse(row.evidenceRefsJson || "[]"), createdBy: JSON.parse(row.createdByJson || "{}") }));
}

