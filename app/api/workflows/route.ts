import { NextResponse } from "next/server";
import {
  acknowledgeExecutionOutbox,
  cancelExecutionWorkflow,
  completeManualExecutionWorkflow,
  dispatchExecutionWorkflow,
  enqueueCurrentActionWorkflow,
  getExecutionOrchestrationHealth,
  getWorkspaceSnapshot,
  heartbeatExecutionWorkflow,
  listExecutionOutbox,
  listExecutionWorkflows,
  listOrchestrationDispatches,
  requestExecutionWorkflowRollback,
  resumeExecutionWorkflow,
  updateExecutionWorkflowInput,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { assertRequestPermission } from "@/lib/access";

export const dynamic = "force-dynamic";

type WorkflowOperation =
  | "list"
  | "enqueue-current"
  | "execute-once"
  | "orchestration-health"
  | "list-dispatches"
  | "update-input"
  | "resume"
  | "complete-human"
  | "cancel"
  | "request-rollback"
  | "heartbeat"
  | "list-outbox"
  | "ack-outbox";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      workflowId?: string;
      operation?: WorkflowOperation;
      workflowInput?: Record<string, unknown>;
      note?: string;
      reconciled?: boolean;
      leaseToken?: string;
      outboxIds?: string[];
    };
    if (!input.businessId) throw new Error("Choose a business dossier.");
    const operation: WorkflowOperation = input.operation || "list";
    const privileged = new Set(["execute-once", "complete-human", "resume", "cancel", "request-rollback", "ack-outbox"]);
    await assertRequestPermission(request, privileged.has(operation) ? "approve" : "operate", input.businessId);
    const workflowId = input.workflowId || "";
    const result =
      operation === "enqueue-current"
        ? await enqueueCurrentActionWorkflow(owner, actor, input.businessId, input.workflowInput || {})
        : operation === "execute-once"
          ? await dispatchExecutionWorkflow(owner, actor, input.businessId, workflowId)
          : operation === "orchestration-health"
            ? await getExecutionOrchestrationHealth(owner, input.businessId)
            : operation === "list-dispatches"
              ? await listOrchestrationDispatches(owner, input.businessId)
          : operation === "update-input"
            ? await updateExecutionWorkflowInput(owner, actor, input.businessId, workflowId, input.workflowInput || {})
            : operation === "resume"
              ? await resumeExecutionWorkflow(owner, actor, input.businessId, workflowId, { reconciled: Boolean(input.reconciled), note: input.note || "" })
              : operation === "complete-human"
                ? await completeManualExecutionWorkflow(owner, actor, input.businessId, workflowId, input.note || "")
                : operation === "cancel"
                  ? await cancelExecutionWorkflow(owner, actor, input.businessId, workflowId, input.note || "")
                  : operation === "request-rollback"
                    ? await requestExecutionWorkflowRollback(owner, actor, input.businessId, workflowId, input.note || "")
                    : operation === "heartbeat"
                      ? await heartbeatExecutionWorkflow(owner, actor, input.businessId, workflowId, input.leaseToken || "")
                      : operation === "list-outbox"
                        ? await listExecutionOutbox(owner, input.businessId)
                        : operation === "ack-outbox"
                          ? await acknowledgeExecutionOutbox(owner, actor, input.businessId, input.outboxIds || [])
                          : await listExecutionWorkflows(owner, input.businessId);
    return NextResponse.json({ result, snapshot: await getWorkspaceSnapshot(owner, request) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Durable workflow operation failed." },
      { status: 400 },
    );
  }
}
