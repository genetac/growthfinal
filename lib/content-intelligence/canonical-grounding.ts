import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { evidenceClaims } from "@/db/schema";
import type { ClaimGroundingContext } from "./types";

function parseJsonSafe(value: string | null | undefined): unknown {
  if (!value) return null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

/**
 * Grounding context built from the business's REAL canonical evidence rows
 * (evidence_claims). Snapshot fields map from the stored claim row; ids are
 * the claim ids themselves so generator references resolve against actual
 * persisted evidence rather than fixtures.
 */
export async function buildGroundingContextFromCanonicalRows(input: {
  workspaceId: string;
  businessId: string;
  subject: string;
  limit?: number;
}): Promise<ClaimGroundingContext> {
  const db = getDb();
  const limit = Math.max(1, Math.min(input.limit ?? 200, 500));
  const rows = await db
    .select()
    .from(evidenceClaims)
    .where(
      and(
        eq(evidenceClaims.workspaceId, input.workspaceId),
        eq(evidenceClaims.businessId, input.businessId),
      ),
    )
    .orderBy(desc(evidenceClaims.createdAt))
    .limit(limit);

  const evidence = rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    businessId: row.businessId,
    status: row.qualityState,
    freshness: "fresh",
    sourceReliability: row.confidence,
    extractionConfidence: row.confidence,
    degradedProvenance: false,
    observationId: row.id,
  }));

  const claims = rows.map((row) => {
    const supportEvidenceIds = parseJsonSafe(row.evidenceIdsJson);
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      businessId: row.businessId,
      subject: input.subject,
      predicate: row.field,
      value: parseJsonSafe(row.valueJson),
      state: row.qualityState,
      origin: row.provenance,
      confidence: row.confidence,
      supportEvidenceIds: Array.isArray(supportEvidenceIds)
        ? (supportEvidenceIds as string[])
        : [row.id],
      contradictEvidenceIds: [],
      contextEvidenceIds: [],
    };
  });

  return {
    workspaceId: input.workspaceId,
    businessId: input.businessId,
    evidence,
    claims,
  };
}
