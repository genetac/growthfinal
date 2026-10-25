import { env } from "cloudflare:workers";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { ensureRuntimeSchema } from "@/db/bootstrap";
import { productionCertificationRuns } from "@/db/schema";
import { productionLaunchReadiness } from "./production-launch-readiness";
import {
  createProductionCertificationProbe,
  PRODUCTION_CERTIFICATION_BOUNDARY,
  PRODUCTION_CERTIFICATION_VERSION,
  type ProductionCertificationProbeEnvelope,
} from "./production-certification-contract";

export type ProductionCertificationState = "running" | "passed" | "passed-with-warnings" | "failed";
type ActiveCheck = { state: "ready" | "blocked" | "waiting"; detail: string; observedAt?: string };
type ActiveState = {
  d1: ActiveCheck;
  r2: ActiveCheck;
  durableObject: ActiveCheck;
  queue: ActiveCheck;
  workflow: ActiveCheck;
};

type CertificationEnv = {
  BUCKET?: R2Bucket;
  EXECUTION_QUEUE?: Queue<ProductionCertificationProbeEnvelope>;
  BUSINESS_COORDINATOR?: DurableObjectNamespace;
};

type CoordinatorCertificationStub = {
  certificationPing(nonce: string): Promise<{ ok: boolean; nonce: string; observedAt: string }>;
};

const now = () => new Date().toISOString();
const parseJson = <T>(value: string, fallback: T): T => { try { return JSON.parse(value) as T; } catch { return fallback; } };
const initialActive = (): ActiveState => ({
  d1: { state: "waiting", detail: "Certification row has not been persisted yet." },
  r2: { state: "waiting", detail: "R2 round-trip has not run yet." },
  durableObject: { state: "waiting", detail: "Durable Object ping has not run yet." },
  queue: { state: "waiting", detail: "Synthetic probe has not reached the execution Queue consumer yet." },
  workflow: { state: "waiting", detail: "Synthetic probe has not reached the Workflow yet." },
});

function view(row: typeof productionCertificationRuns.$inferSelect) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    releaseVersion: row.releaseVersion,
    status: row.status as ProductionCertificationState,
    passive: parseJson<Record<string, unknown>>(row.passiveJson, {}),
    active: parseJson<ActiveState>(row.activeJson, initialActive()),
    queueObservedAt: row.queueObservedAt,
    workflowObservedAt: row.workflowObservedAt,
    workflowInstanceId: row.workflowInstanceId,
    lastError: row.lastError,
    requestedBy: row.requestedBy,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    updatedAt: row.updatedAt,
    boundary: PRODUCTION_CERTIFICATION_BOUNDARY,
  };
}

export async function latestProductionCertification(workspaceId: string) {
  await ensureRuntimeSchema();
  const row = await getDb().query.productionCertificationRuns.findFirst({
    where: eq(productionCertificationRuns.workspaceId, workspaceId),
    orderBy: [desc(productionCertificationRuns.startedAt)],
  });
  return row ? view(row) : null;
}

export async function productionCertificationById(workspaceId: string, runId: string) {
  await ensureRuntimeSchema();
  const row = await getDb().query.productionCertificationRuns.findFirst({
    where: and(eq(productionCertificationRuns.workspaceId, workspaceId), eq(productionCertificationRuns.id, runId)),
  });
  return row ? view(row) : null;
}

async function setActive(runId: string, mutate: (active: ActiveState) => ActiveState, fields: Partial<typeof productionCertificationRuns.$inferInsert> = {}) {
  const db = getDb();
  const row = await db.query.productionCertificationRuns.findFirst({ where: eq(productionCertificationRuns.id, runId) });
  if (!row) throw new Error("Production certification run was not found.");
  const active = mutate(parseJson<ActiveState>(row.activeJson, initialActive()));
  await db.update(productionCertificationRuns).set({ ...fields, activeJson: JSON.stringify(active), updatedAt: now() }).where(eq(productionCertificationRuns.id, runId));
  return active;
}

async function r2RoundTrip(runId: string) {
  const bucket = (env as unknown as CertificationEnv).BUCKET;
  if (!bucket) return { state: "blocked", detail: "R2 BUCKET binding is unavailable." } satisfies ActiveCheck;
  const key = `production-certification/${runId}.txt`;
  const expected = `growth-os:${PRODUCTION_CERTIFICATION_VERSION}:${runId}`;
  try {
    await bucket.put(key, expected, { httpMetadata: { contentType: "text/plain; charset=utf-8" } });
    const object = await bucket.get(key);
    const observed = object ? await object.text() : "";
    await bucket.delete(key);
    if (observed !== expected) throw new Error("R2 read-back did not match the bytes written by the certification probe.");
    return { state: "ready", detail: "R2 put/get/delete round-trip passed using one temporary certification object.", observedAt: now() } satisfies ActiveCheck;
  } catch (error) {
    try { await bucket.delete(key); } catch { /* best-effort cleanup */ }
    return { state: "blocked", detail: `R2 round-trip failed: ${error instanceof Error ? error.message : "unknown error"}`, observedAt: now() } satisfies ActiveCheck;
  }
}

async function durableObjectRoundTrip(runId: string) {
  const namespace = (env as unknown as CertificationEnv).BUSINESS_COORDINATOR;
  if (!namespace) return { state: "blocked", detail: "BUSINESS_COORDINATOR binding is unavailable." } satisfies ActiveCheck;
  const nonce = crypto.randomUUID();
  try {
    const stub = namespace.getByName(`production-certification:${runId}`) as unknown as CoordinatorCertificationStub;
    const result = await stub.certificationPing(nonce);
    if (!result?.ok || result.nonce !== nonce) throw new Error("Durable Object ping response did not match the certification nonce.");
    return { state: "ready", detail: "Durable Object RPC ping passed against an isolated certification object.", observedAt: result.observedAt || now() } satisfies ActiveCheck;
  } catch (error) {
    return { state: "blocked", detail: `Durable Object ping failed: ${error instanceof Error ? error.message : "unknown error"}`, observedAt: now() } satisfies ActiveCheck;
  }
}

export async function startProductionCertification(input: { workspaceId: string; actor: string }) {
  await ensureRuntimeSchema();
  const workspaceId = String(input.workspaceId || "").trim();
  if (!workspaceId) throw new Error("A durable workspace is required before production certification can run.");
  const db = getDb();
  const id = `prod_cert_${crypto.randomUUID()}`;
  const startedAt = now();
  const passive = await productionLaunchReadiness();
  let active = initialActive();
  active.d1 = { state: "ready", detail: "D1 certification row was written and read through the runtime schema.", observedAt: startedAt };
  await db.insert(productionCertificationRuns).values({
    id, workspaceId, releaseVersion: PRODUCTION_CERTIFICATION_VERSION, status: "running",
    passiveJson: JSON.stringify(passive), activeJson: JSON.stringify(active), requestedBy: input.actor,
    startedAt, createdAt: startedAt, updatedAt: startedAt,
  });

  const r2 = await r2RoundTrip(id);
  const durableObject = await durableObjectRoundTrip(id);
  active = await setActive(id, (current) => ({ ...current, r2, durableObject }));

  const queue = (env as unknown as CertificationEnv).EXECUTION_QUEUE;
  if (!queue) {
    active = await setActive(id, (current) => ({ ...current, queue: { state: "blocked", detail: "EXECUTION_QUEUE binding is unavailable.", observedAt: now() }, workflow: { state: "blocked", detail: "Workflow probe cannot start without the execution Queue.", observedAt: now() } }), { status: "failed", completedAt: now(), lastError: "Execution Queue binding is unavailable." });
    return productionCertificationById(workspaceId, id);
  }

  try {
    const probe = await createProductionCertificationProbe({ runId: id, workspaceId });
    await queue.send(probe, { contentType: "json" });
    await setActive(id, (current) => ({ ...current, queue: { state: "waiting", detail: "Synthetic no-client probe was accepted by the Queue producer; waiting for consumer observation." }, workflow: { state: "waiting", detail: "Waiting for the Queue consumer to create the certification Workflow." } }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Queue probe could not be sent.";
    await setActive(id, (current) => ({ ...current, queue: { state: "blocked", detail: message, observedAt: now() }, workflow: { state: "blocked", detail: "Workflow probe was not created because Queue dispatch failed.", observedAt: now() } }), { status: "failed", completedAt: now(), lastError: message });
  }
  return productionCertificationById(workspaceId, id);
}

export async function recordCertificationQueueObserved(db: D1Database, runId: string, workflowInstanceId = "") {
  const row = await db.prepare("SELECT active_json FROM production_certification_runs WHERE id = ?").bind(runId).first<{ active_json: string }>();
  if (!row) throw new Error("Production certification run was not found for Queue observation.");
  const active = parseJson<ActiveState>(row.active_json, initialActive());
  active.queue = { state: "ready", detail: "Execution Queue consumer observed and validated the synthetic certification probe.", observedAt: now() };
  await db.prepare("UPDATE production_certification_runs SET active_json = ?, queue_observed_at = ?, workflow_instance_id = ?, updated_at = ? WHERE id = ?")
    .bind(JSON.stringify(active), now(), workflowInstanceId, now(), runId).run();
}

export async function recordCertificationWorkflowStarted(db: D1Database, runId: string, workflowInstanceId: string) {
  await db.prepare("UPDATE production_certification_runs SET workflow_instance_id = ?, updated_at = ? WHERE id = ?").bind(workflowInstanceId, now(), runId).run();
}

export async function recordCertificationWorkflowCompleted(db: D1Database, runId: string) {
  const row = await db.prepare("SELECT passive_json, active_json FROM production_certification_runs WHERE id = ?").bind(runId).first<{ passive_json: string; active_json: string }>();
  if (!row) throw new Error("Production certification run was not found for Workflow observation.");
  const passive = parseJson<{ blocked?: number; warning?: number }>(row.passive_json, {});
  const active = parseJson<ActiveState>(row.active_json, initialActive());
  active.workflow = { state: "ready", detail: "Cloudflare Workflow executed the synthetic no-client certification step successfully.", observedAt: now() };
  const blockedActive = Object.values(active).some((check) => check.state === "blocked");
  const status: ProductionCertificationState = blockedActive || Number(passive.blocked || 0) > 0 ? "failed" : Number(passive.warning || 0) > 0 ? "passed-with-warnings" : "passed";
  const completedAt = now();
  await db.prepare("UPDATE production_certification_runs SET active_json = ?, workflow_observed_at = ?, status = ?, completed_at = ?, updated_at = ?, last_error = ? WHERE id = ?")
    .bind(JSON.stringify(active), completedAt, status, completedAt, completedAt, status === "failed" ? "One or more passive/active production certification gates are blocked." : "", runId).run();
}

export async function recordCertificationFailure(db: D1Database, runId: string, stage: "queue" | "workflow", message: string) {
  const row = await db.prepare("SELECT active_json FROM production_certification_runs WHERE id = ?").bind(runId).first<{ active_json: string }>();
  if (!row) return;
  const active = parseJson<ActiveState>(row.active_json, initialActive());
  active[stage] = { state: "blocked", detail: message, observedAt: now() };
  await db.prepare("UPDATE production_certification_runs SET active_json = ?, status = 'failed', completed_at = ?, last_error = ?, updated_at = ? WHERE id = ?")
    .bind(JSON.stringify(active), now(), message, now(), runId).run();
}
