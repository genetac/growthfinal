import { NextResponse } from "next/server";
import {
  decideCurrentActionApproval,
  evaluateCurrentActionPolicy,
  getWorkspaceSnapshot,
  saveGrowthPolicy,
} from "@/lib/product-data";
import { actorFromRequest, ownerFromRequest } from "@/lib/runtime";
import { assertRequestPermission } from "@/lib/access";
import type { GrowthPolicyProfile } from "@/lib/policy-engine";

export const dynamic = "force-dynamic";

type PolicyOperation = "evaluate" | "save-policy" | "approve-action" | "revoke-approval";

export async function POST(request: Request) {
  try {
    const owner = await ownerFromRequest(request);
    const actor = actorFromRequest(request);
    const input = (await request.json()) as {
      businessId?: string;
      operation?: PolicyOperation;
      policy?: Partial<GrowthPolicyProfile>;
      note?: string;
    };
    if (!input.businessId) throw new Error("Choose a business dossier.");
    const operation: PolicyOperation = input.operation || "evaluate";
    if (operation === "save-policy" || operation === "approve-action" || operation === "revoke-approval") {
      await assertRequestPermission(request, "approve", input.businessId);
    } else {
      await assertRequestPermission(request, "operate", input.businessId);
    }

    const result = operation === "save-policy"
      ? await saveGrowthPolicy(owner, actor, input.businessId, input.policy || {})
      : operation === "approve-action"
        ? await decideCurrentActionApproval(owner, actor, input.businessId, "approved", input.note || "")
        : operation === "revoke-approval"
          ? await decideCurrentActionApproval(owner, actor, input.businessId, "revoked", input.note || "")
          : await evaluateCurrentActionPolicy(owner, actor, input.businessId);

    return NextResponse.json({
      result,
      snapshot: await getWorkspaceSnapshot(owner, request),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Policy/autonomy operation failed." },
      { status: 400 },
    );
  }
}
