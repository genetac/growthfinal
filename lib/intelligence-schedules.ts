import { and, asc, eq, lte } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import { intelligenceSchedules } from "@/db/schema";

import { INTELLIGENCE_SCHEDULE_TYPES, nextIntelligenceRun, type IntelligenceScheduleType, type IntelligenceCadence } from "./production-hardening-contracts.ts";
export { INTELLIGENCE_SCHEDULE_TYPES, nextIntelligenceRun };

const TYPES: ReadonlySet<string> = new Set(INTELLIGENCE_SCHEDULE_TYPES);

export async function upsertIntelligenceSchedule(input: {
  id: string; workspaceId: string; businessId?: string | null; scheduleType: IntelligenceScheduleType;
  cadence: IntelligenceCadence; enabled?: boolean; config?: Record<string, unknown>; lastRunAt?: string | null;
  nextRunAt?: string; now?: string;
}) {
  if (!TYPES.has(input.scheduleType)) throw new Error(`Unsupported intelligence schedule type ${input.scheduleType}`);
  if (!input.workspaceId.trim()) throw new Error("workspaceId is required");
  await ensureRuntimeSchema();
  const db = getDb();
  const now = input.now || new Date().toISOString();
  const existing = await db.query.intelligenceSchedules.findFirst({ where: eq(intelligenceSchedules.id, input.id) });
  const anchor = input.lastRunAt || existing?.lastRunAt || now;
  const row = {
    id: input.id,
    workspaceId: input.workspaceId,
    businessId: input.businessId ?? null,
    scheduleType: input.scheduleType,
    cadence: input.cadence,
    enabled: input.enabled === false ? 0 : 1,
    configJson: JSON.stringify(input.config || {}),
    lastRunAt: input.lastRunAt ?? existing?.lastRunAt ?? null,
    nextRunAt: input.nextRunAt || nextIntelligenceRun(input.cadence, anchor),
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
  if (existing) await db.update(intelligenceSchedules).set(row).where(eq(intelligenceSchedules.id, input.id));
  else await db.insert(intelligenceSchedules).values(row);
  return { ...row, enabled: row.enabled === 1, config: JSON.parse(row.configJson) as Record<string, unknown> };
}

export async function listDueIntelligenceSchedules(input: { at?: string; workspaceId?: string; limit?: number } = {}) {
  await ensureRuntimeSchema();
  const db = getDb();
  const at = input.at || new Date().toISOString();
  const conditions = [eq(intelligenceSchedules.enabled, 1), lte(intelligenceSchedules.nextRunAt, at)];
  if (input.workspaceId) conditions.push(eq(intelligenceSchedules.workspaceId, input.workspaceId));
  const rows = await db.select().from(intelligenceSchedules).where(and(...conditions)).orderBy(asc(intelligenceSchedules.nextRunAt)).limit(Math.max(1, Math.min(250, input.limit || 100)));
  return rows.map((row) => ({ ...row, enabled: row.enabled === 1, config: JSON.parse(row.configJson || "{}") as Record<string, unknown> }));
}

export async function recordIntelligenceScheduleRun(input: { id: string; outcome: "OK" | "PARTIAL" | "FAILED"; at?: string }) {
  await ensureRuntimeSchema();
  const db = getDb();
  const row = await db.query.intelligenceSchedules.findFirst({ where: eq(intelligenceSchedules.id, input.id) });
  if (!row) throw new Error(`Intelligence schedule ${input.id} not found`);
  const at = input.at || new Date().toISOString();
  await db.update(intelligenceSchedules).set({ lastRunAt: at, nextRunAt: nextIntelligenceRun(row.cadence as IntelligenceCadence, at), updatedAt: at }).where(eq(intelligenceSchedules.id, input.id));
  return { id: row.id, outcome: input.outcome, lastRunAt: at, nextRunAt: nextIntelligenceRun(row.cadence as IntelligenceCadence, at) };
}
