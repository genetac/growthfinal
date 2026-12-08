import { withPublicApiRead } from "@/lib/public-api-runtime";
import { ENGINE_READ_SCOPE, engineBusinessId, engineApproval } from "@/lib/engine-host-api";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ approvalId: string }> },
) {
  const { approvalId } = await context.params;
  return withPublicApiRead({
    request,
    requiredScope: ENGINE_READ_SCOPE,
    businessId: engineBusinessId(request) || undefined,
    handler: async (principal) => ({ data: await engineApproval(request, principal, approvalId) }),
  });
}
