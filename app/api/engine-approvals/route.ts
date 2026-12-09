import {
  EngineApprovalError,
  decideEngineApproval,
  engineApprovalErrorResponse,
  engineApprovalsState,
} from "@/lib/engine-approvals";
import { assertWorkspaceMutation, readBoundedText } from "@/lib/request-boundary";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_BODY_BYTES = 8_192;

function failure(error: unknown) {
  const { status, error: message } = engineApprovalErrorResponse(error);
  if (status >= 500) console.error("Engine approvals request failed:", error);
  return Response.json({ error: message }, { status, headers: NO_STORE });
}

/** The engine approval requests the signed-in person may see, open requests first. */
export async function GET(request: Request) {
  try {
    return Response.json(await engineApprovalsState(request), { headers: NO_STORE });
  } catch (error) {
    return failure(error);
  }
}

/** POST { approvalId, decision: "approved" | "rejected", inputDigest, note? }: an owner's or admin's decision. */
export async function POST(request: Request) {
  try {
    assertWorkspaceMutation(request);
    const text = await readBoundedText(request, MAX_BODY_BYTES);
    let input: unknown;
    try {
      input = JSON.parse(text);
    } catch {
      throw new EngineApprovalError(400, "Send the decision as JSON.");
    }
    return Response.json(await decideEngineApproval(request, input), { headers: NO_STORE });
  } catch (error) {
    return failure(error);
  }
}
