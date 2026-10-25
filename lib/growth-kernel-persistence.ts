import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import { growthKernelEntities } from "@/db/schema";

import { GROWTH_KERNEL_COLLECTIONS, isAppendOnlyGrowthCollection, GROWTH_KERNEL_PERSISTENCE_BOUNDARY, type GrowthKernelCollection } from "./production-hardening-contracts.ts";
export { GROWTH_KERNEL_COLLECTIONS, isAppendOnlyGrowthCollection, GROWTH_KERNEL_PERSISTENCE_BOUNDARY };
export type GrowthKernelSnapshot = Record<GrowthKernelCollection, Record<string, Record<string, unknown>>>;
const COLLECTION_SET = new Set<string>(GROWTH_KERNEL_COLLECTIONS);
const APPEND_ONLY = new Set<GrowthKernelCollection>(GROWTH_KERNEL_COLLECTIONS.filter((row) => isAppendOnlyGrowthCollection(row)));

const json = (value: unknown) => JSON.stringify(value ?? null);
const parse = (value: string) => JSON.parse(value) as Record<string, unknown>;
const tenant = (entity: Record<string, unknown>, fallback?: string | null) =>
  String(entity.workspaceId ?? fallback ?? "").trim() || null;
const business = (entity: Record<string, unknown>) => String(entity.businessId ?? "").trim() || null;

function assertCollection(collection: string): asserts collection is GrowthKernelCollection {
  if (!COLLECTION_SET.has(collection)) throw new Error(`Unknown Growth OS collection: ${collection}`);
}

export async function persistGrowthKernelEntity(input: {
  collection: GrowthKernelCollection;
  entity: Record<string, unknown>;
  defaultWorkspaceId?: string | null;
  now?: string;
}) {
  assertCollection(input.collection);
  const entityId = String(input.entity.id ?? "").trim();
  if (!entityId) throw new Error(`persistGrowthKernelEntity(${input.collection}): entity.id is required`);
  const db = getDb();
  await ensureRuntimeSchema();
  const rowId = `${input.collection}:${entityId}`;
  const existing = await db.query.growthKernelEntities.findFirst({ where: eq(growthKernelEntities.rowId, rowId) });
  const payload = json(input.entity);
  const now = input.now || new Date().toISOString();
  if (existing && APPEND_ONLY.has(input.collection)) {
    if (existing.entityJson !== payload) throw new Error(`Append-only Growth OS entity ${rowId} cannot be rewritten.`);
    return parse(existing.entityJson);
  }
  const row = {
    rowId,
    collection: input.collection,
    entityId,
    workspaceId: tenant(input.entity, input.defaultWorkspaceId),
    businessId: business(input.entity),
    entityJson: payload,
    appendOnly: APPEND_ONLY.has(input.collection) ? 1 : 0,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  if (existing) await db.update(growthKernelEntities).set(row).where(eq(growthKernelEntities.rowId, rowId));
  else await db.insert(growthKernelEntities).values(row);
  return input.entity;
}

export async function persistGrowthKernelSnapshot(input: {
  snapshot: Partial<GrowthKernelSnapshot>;
  defaultWorkspaceId?: string | null;
  now?: string;
}) {
  let persisted = 0;
  for (const collection of GROWTH_KERNEL_COLLECTIONS) {
    const rows = input.snapshot[collection] || {};
    for (const entity of Object.values(rows)) {
      if (!entity || typeof entity !== "object" || Array.isArray(entity)) continue;
      await persistGrowthKernelEntity({ collection, entity, defaultWorkspaceId: input.defaultWorkspaceId, now: input.now });
      persisted += 1;
    }
  }
  return { persisted, collections: GROWTH_KERNEL_COLLECTIONS.length };
}

export async function hydrateGrowthKernelSnapshot(input: {
  workspaceId?: string | null;
  businessId?: string | null;
}) {
  const db = getDb();
  await ensureRuntimeSchema();
  const conditions = [];
  if (input.workspaceId) conditions.push(eq(growthKernelEntities.workspaceId, input.workspaceId));
  if (input.businessId) conditions.push(eq(growthKernelEntities.businessId, input.businessId));
  const rows = await db.select().from(growthKernelEntities)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(growthKernelEntities.updatedAt));
  const snapshot = Object.fromEntries(GROWTH_KERNEL_COLLECTIONS.map((name) => [name, {}])) as GrowthKernelSnapshot;
  for (const row of rows) {
    if (!COLLECTION_SET.has(row.collection)) continue;
    snapshot[row.collection as GrowthKernelCollection][row.entityId] = parse(row.entityJson);
  }
  return snapshot;
}

