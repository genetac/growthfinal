import { NextResponse } from "next/server";
import {
  getWorkspaceSnapshot,
  listVerificationReceipts,
  measureVerificationReceipt,
  verifyExecutionWorkflow,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { assertRequestPermission } from "@/lib/access";

export const dynamic = "force-dynamic";

type VerificationOperation = "list" | "verify-workflow" | "measure-receipt";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      workflowId?: string;
      receiptId?: string;
      operation?: VerificationOperation;
    };
    if (!input.businessId) throw new Error("Choose a business dossier.");
    const operation: VerificationOperation = input.operation || "list";
    await assertRequestPermission(request, "operate", input.businessId);
    const result = operation === "verify-workflow"
      ? await verifyExecutionWorkflow(owner, actor, input.businessId, input.workflowId || "")
      : operation === "measure-receipt"
        ? await measureVerificationReceipt(owner, actor, input.businessId, input.receiptId || "")
        : await listVerificationReceipts(owner, input.businessId);
    return NextResponse.json({ result, snapshot: await getWorkspaceSnapshot(owner, request) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Formal verification operation failed." },
      { status: 400 },
    );
  }
}
