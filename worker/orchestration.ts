import {
  DurableObject,
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from "cloudflare:workers";
import {
  BUSINESS_COORDINATOR_LEASE_MS,
  evaluateCoordinatorClaim,
  verifyExecutionDispatchFingerprint,
  type CoordinatorActiveDispatch,
  type CoordinatorDispatchReceipt,
  type ExecutionDispatchEnvelope,
  type ExecutionDispatchStatus,
} from "../lib/cloudflare-orchestration";
import {
  executeOrchestrationDispatchAttempt,
  markOrchestrationDispatchStatus,
} from "../lib/product-data";
import {
  isProductionCertificationProbe,
  verifyProductionCertificationProbe,
  type ProductionCertificationProbeEnvelope,
} from "../lib/production-certification-contract";
import {
  recordCertificationFailure,
  recordCertificationQueueObserved,
  recordCertificationWorkflowCompleted,
  recordCertificationWorkflowStarted,
} from "../lib/production-certification";

export type GrowthOrchestrationEnvelope = ExecutionDispatchEnvelope | ProductionCertificationProbeEnvelope;

export interface GrowthOrchestrationEnv extends Cloudflare.Env {
  DB: D1Database;
  EXECUTION_QUEUE: Queue<GrowthOrchestrationEnvelope>;
  GROWTH_ACTION_WORKFLOW: Workflow<GrowthOrchestrationEnvelope>;
  BUSINESS_COORDINATOR: DurableObjectNamespace;
}

type CoordinatorTerminalStatus = CoordinatorDispatchReceipt["status"];

type NativeAttemptOutcome = {
  dispatchId: string;
  workflowId: string;
  workflowState: string;
  status: ExecutionDispatchStatus;
  retryable: boolean;
  terminal: boolean;
  error: string;
  attemptCount: number;
  maxAttempts: number;
};

type CoordinatorStub = {
  claimDispatch(raw: unknown): Promise<ReturnType<typeof evaluateCoordinatorClaim>>;
  workflowStarted(raw: unknown): Promise<{ state: "started" | "duplicate"; receipt: CoordinatorDispatchReceipt }>;
  finishDispatch(raw: unknown, status: CoordinatorTerminalStatus, result?: Record<string, unknown>): Promise<{ state: "finished" | "duplicate"; receipt: CoordinatorDispatchReceipt }>;
};

const ACTIVE_KEY = "active-dispatch";
const receiptKey = (dispatchId: string) => `receipt:${dispatchId}`;

function coordinatorStub(env: GrowthOrchestrationEnv, envelope: ExecutionDispatchEnvelope) {
  return env.BUSINESS_COORDINATOR.getByName(envelope.coordinatorKey) as unknown as CoordinatorStub;
}

function terminalCoordinatorStatus(status: ExecutionDispatchStatus): CoordinatorTerminalStatus {
  if (status === "completed") return "completed";
  if (status === "waiting-human") return "waiting-human";
  if (status === "cancelled") return "cancelled";
  if (status === "dead-letter") return "dead-letter";
  return "failed";
}

export class BusinessCoordinator extends DurableObject<GrowthOrchestrationEnv> {
  async certificationPing(nonce: string) {
    const value = String(nonce || "").trim();
    if (!value) throw new Error("Production certification Durable Object ping requires a nonce.");
    return { ok: true, nonce: value, observedAt: new Date().toISOString() };
  }

  async claimDispatch(raw: unknown) {
    const envelope = await verifyExecutionDispatchFingerprint(raw);
    if (this.ctx.id.name && this.ctx.id.name !== envelope.coordinatorKey) {
      throw new Error("Business coordinator name does not match the dispatch workspace/business lock.");
    }
    return this.ctx.storage.transaction(async (txn) => {
      const [active, receipt] = await Promise.all([
        txn.get<CoordinatorActiveDispatch>(ACTIVE_KEY),
        txn.get<CoordinatorDispatchReceipt>(receiptKey(envelope.dispatchId)),
      ]);
      const decision = evaluateCoordinatorClaim({ envelope, active, receipt });
      if (decision.state !== "accepted" || !decision.active) return decision;
      if (active && active.dispatchId !== envelope.dispatchId && Date.parse(active.leaseExpiresAt) <= Date.now()) {
        const staleReceipt = await txn.get<CoordinatorDispatchReceipt>(receiptKey(active.dispatchId));
        if (staleReceipt) {
          await txn.put(receiptKey(active.dispatchId), {
            ...staleReceipt,
            status: "stale",
            completedAt: new Date().toISOString(),
            result: { reason: "Coordinator lease expired before the native Workflow released it." },
          } satisfies CoordinatorDispatchReceipt);
        }
      }
      const claimed = {
        ...decision.active,
        status: "claimed" as const,
      } satisfies CoordinatorDispatchReceipt;
      await txn.put(ACTIVE_KEY, decision.active);
      await txn.put(receiptKey(envelope.dispatchId), claimed);
      await txn.setAlarm(Date.parse(decision.active.leaseExpiresAt));
      return decision;
    });
  }

  async workflowStarted(raw: unknown) {
    const envelope = await verifyExecutionDispatchFingerprint(raw);
    return this.ctx.storage.transaction(async (txn) => {
      const active = await txn.get<CoordinatorActiveDispatch>(ACTIVE_KEY);
      const existing = await txn.get<CoordinatorDispatchReceipt>(receiptKey(envelope.dispatchId));
      if (!active || active.dispatchId !== envelope.dispatchId || active.dispatchFingerprint !== envelope.dispatchFingerprint) {
        if (existing?.dispatchFingerprint === envelope.dispatchFingerprint && existing.status === "workflow-started") {
          return { state: "duplicate" as const, receipt: existing };
        }
        throw new Error("Business coordinator cannot start a Workflow without the exact active dispatch claim.");
      }
      const leaseExpiresAt = new Date(Date.now() + BUSINESS_COORDINATOR_LEASE_MS).toISOString();
      const refreshedActive = { ...active, leaseExpiresAt };
      const receipt = { ...refreshedActive, status: "workflow-started" as const } satisfies CoordinatorDispatchReceipt;
      await txn.put(ACTIVE_KEY, refreshedActive);
      await txn.put(receiptKey(envelope.dispatchId), receipt);
      await txn.setAlarm(Date.parse(leaseExpiresAt));
      return { state: "started" as const, receipt };
    });
  }

  async finishDispatch(raw: unknown, status: CoordinatorTerminalStatus, result: Record<string, unknown> = {}) {
    const envelope = await verifyExecutionDispatchFingerprint(raw);
    if (!["completed", "waiting-human", "cancelled", "failed", "dead-letter"].includes(status)) {
      throw new Error("Business coordinator finish status is not terminal.");
    }
    return this.ctx.storage.transaction(async (txn) => {
      const [active, existing] = await Promise.all([
        txn.get<CoordinatorActiveDispatch>(ACTIVE_KEY),
        txn.get<CoordinatorDispatchReceipt>(receiptKey(envelope.dispatchId)),
      ]);
      if (existing && existing.dispatchFingerprint !== envelope.dispatchFingerprint) {
        throw new Error("Business coordinator receipt fingerprint conflict.");
      }
      if (existing && ["completed", "waiting-human", "cancelled", "failed", "dead-letter"].includes(existing.status)) {
        return { state: "duplicate" as const, receipt: existing };
      }
      if (!active || active.dispatchId !== envelope.dispatchId || active.dispatchFingerprint !== envelope.dispatchFingerprint) {
        throw new Error("Business coordinator cannot finish a dispatch it does not own.");
      }
      const receipt = {
        ...active,
        status,
        completedAt: new Date().toISOString(),
        result,
      } satisfies CoordinatorDispatchReceipt;
      await txn.put(receiptKey(envelope.dispatchId), receipt);
      await txn.delete(ACTIVE_KEY);
      await txn.deleteAlarm();
      return { state: "finished" as const, receipt };
    });
  }

  async alarm() {
    await this.ctx.storage.transaction(async (txn) => {
      const active = await txn.get<CoordinatorActiveDispatch>(ACTIVE_KEY);
      if (!active) return;
      if (Date.parse(active.leaseExpiresAt) > Date.now()) {
        await txn.setAlarm(Date.parse(active.leaseExpiresAt));
        return;
      }
      const existing = await txn.get<CoordinatorDispatchReceipt>(receiptKey(active.dispatchId));
      await txn.put(receiptKey(active.dispatchId), {
        ...(existing || { ...active, status: "claimed" as const }),
        status: "stale",
        completedAt: new Date().toISOString(),
        result: { reason: "Coordinator lease expired; a later at-least-once delivery may safely reclaim this business." },
      } satisfies CoordinatorDispatchReceipt);
      await txn.delete(ACTIVE_KEY);
      await txn.deleteAlarm();
    });
  }
}

export class GrowthActionWorkflow extends WorkflowEntrypoint<GrowthOrchestrationEnv, GrowthOrchestrationEnvelope> {
  async run(event: Readonly<WorkflowEvent<GrowthOrchestrationEnvelope>>, step: WorkflowStep) {
    if (isProductionCertificationProbe(event.payload)) {
      const probe = await step.do(
        "verify production certification probe",
        { retries: { limit: 3, delay: "2 seconds", backoff: "exponential" }, timeout: "1 minute" },
        async () => verifyProductionCertificationProbe(event.payload),
      );
      await step.do(
        "record production certification workflow observation",
        { retries: { limit: 5, delay: "2 seconds", backoff: "exponential" }, timeout: "1 minute" },
        async () => {
          await recordCertificationWorkflowCompleted(this.env.DB, probe.runId);
          return { runId: probe.runId, status: "passed-through-workflow" };
        },
      );
      return { runId: probe.runId, status: "production-certification-complete" };
    }
    const envelope = await step.do(
      "verify immutable dispatch",
      { retries: { limit: 5, delay: "2 seconds", backoff: "exponential" }, timeout: "1 minute" },
      async () => verifyExecutionDispatchFingerprint(event.payload),
    );
    let outcome: NativeAttemptOutcome | null = null;
    for (let slot = 1; slot <= 6; slot += 1) {
      await step.do(
        `renew business coordinator lease ${slot}`,
        { retries: { limit: 5, delay: "2 seconds", backoff: "exponential" }, timeout: "1 minute" },
        async () => {
          const result = await coordinatorStub(this.env, envelope).workflowStarted(envelope);
          return { state: result.state, dispatchId: envelope.dispatchId };
        },
      );
      outcome = await step.do(
        `execute governed attempt ${slot}`,
        { retries: { limit: 3, delay: "5 seconds", backoff: "exponential" }, timeout: "2 minutes" },
        async () => {
          const result = await executeOrchestrationDispatchAttempt(envelope);
          return {
            dispatchId: result.dispatchId,
            workflowId: result.workflow.id,
            workflowState: result.workflow.state,
            status: result.status,
            retryable: result.retryable,
            terminal: result.terminal,
            error: result.error,
            attemptCount: result.workflow.attemptCount,
            maxAttempts: result.workflow.maxAttempts,
          } satisfies NativeAttemptOutcome;
        },
      );
      if (!outcome.retryable) break;
      await step.sleep(`bounded safe retry backoff ${slot}`, `${Math.min(120, slot * 30)} seconds`);
    }
    if (!outcome) throw new Error("Cloudflare Workflow completed without an execution outcome.");
    const finalOutcome = outcome;
    const coordinatorStatus = terminalCoordinatorStatus(finalOutcome.status);
    await step.do(
      "release business coordinator",
      { retries: { limit: 8, delay: "2 seconds", backoff: "exponential" }, timeout: "1 minute" },
      async () => {
        const result = await coordinatorStub(this.env, envelope).finishDispatch(envelope, coordinatorStatus, {
          dispatchId: finalOutcome.dispatchId,
          workflowId: finalOutcome.workflowId,
          workflowState: finalOutcome.workflowState,
          status: finalOutcome.status,
          attempts: finalOutcome.attemptCount,
          verificationRequired: finalOutcome.workflowState === "succeeded",
        });
        return { state: result.state, dispatchId: envelope.dispatchId };
      },
    );
    return {
      dispatchId: finalOutcome.dispatchId,
      workflowId: finalOutcome.workflowId,
      workflowState: finalOutcome.workflowState,
      status: finalOutcome.status,
      attempts: finalOutcome.attemptCount,
      verificationRequired: finalOutcome.workflowState === "succeeded",
    };
  }
}

async function recoverExistingWorkflowInstance(env: GrowthOrchestrationEnv, envelope: ExecutionDispatchEnvelope) {
  const instance = await env.GROWTH_ACTION_WORKFLOW.get(envelope.nativeInstanceId);
  const status = await instance.status();
  if (status.status === "unknown") throw new Error("Deterministic native Workflow instance could not be created or recovered.");
  return instance;
}

export async function consumeExecutionDispatchBatch(
  batch: MessageBatch<GrowthOrchestrationEnvelope>,
  env: GrowthOrchestrationEnv,
) {
  for (const message of batch.messages) {
    if (isProductionCertificationProbe(message.body)) {
      let probe: ProductionCertificationProbeEnvelope | null = null;
      try {
        probe = await verifyProductionCertificationProbe(message.body);
        const nativeInstanceId = `production-certification-${probe.runId}`;
        await recordCertificationQueueObserved(env.DB, probe.runId, nativeInstanceId);
        let instance: WorkflowInstance;
        try {
          instance = await env.GROWTH_ACTION_WORKFLOW.create({
            id: nativeInstanceId,
            params: probe,
            retention: { successRetention: "30 days", errorRetention: "30 days" },
          });
        } catch {
          instance = await env.GROWTH_ACTION_WORKFLOW.get(nativeInstanceId);
          const status = await instance.status();
          if (status.status === "unknown") throw new Error("Production certification Workflow instance could not be created or recovered.");
        }
        await recordCertificationWorkflowStarted(env.DB, probe.runId, instance.id);
        message.ack();
      } catch (error) {
        const messageText = error instanceof Error ? error.message : "Production certification Queue consumer failed.";
        if (probe) {
          try { await recordCertificationFailure(env.DB, probe.runId, "queue", messageText); } catch { /* Queue retry remains authoritative. */ }
        }
        message.retry({ delaySeconds: Math.min(300, 15 * 2 ** Math.min(message.attempts, 5)) });
      }
      continue;
    }
    let envelope: ExecutionDispatchEnvelope | null = null;
    try {
      envelope = await verifyExecutionDispatchFingerprint(message.body);
      const stub = coordinatorStub(env, envelope);
      const claim = await stub.claimDispatch(envelope);
      if (claim.state === "busy") {
        message.retry({ delaySeconds: Math.min(900, 30 * Math.max(1, message.attempts)) });
        continue;
      }
      if (claim.state === "conflict") {
        await markOrchestrationDispatchStatus(envelope, "failed", { error: claim.note, queueAttemptCount: message.attempts });
        message.ack();
        continue;
      }
      if (claim.state === "duplicate") {
        message.ack();
        continue;
      }
      await markOrchestrationDispatchStatus(envelope, "coordinator-claimed", { queueAttemptCount: message.attempts });
      let instance: WorkflowInstance;
      try {
        instance = await env.GROWTH_ACTION_WORKFLOW.create({
          id: envelope.nativeInstanceId,
          params: envelope,
          retention: { successRetention: "30 days", errorRetention: "30 days" },
        });
      } catch {
        instance = await recoverExistingWorkflowInstance(env, envelope);
      }
      await stub.workflowStarted(envelope);
      await markOrchestrationDispatchStatus(envelope, "workflow-started", {
        workflowInstanceId: instance.id,
        queueAttemptCount: message.attempts,
      });
      message.ack();
    } catch (error) {
      const messageText = error instanceof Error ? error.message : "Execution Queue consumer failed.";
      if (envelope) {
        try {
          await markOrchestrationDispatchStatus(envelope, message.attempts >= 6 ? "dead-letter" : "queued", {
            error: messageText,
            queueAttemptCount: message.attempts,
          });
        } catch {
          // The Queue retry/DLQ remains authoritative if D1 is temporarily unavailable.
        }
      }
      message.retry({ delaySeconds: Math.min(900, 15 * 2 ** Math.min(message.attempts, 6)) });
    }
  }
}
