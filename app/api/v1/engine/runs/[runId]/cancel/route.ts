import { withPublicApiMutation } from "@/lib/public-api-runtime";
import { ENGINE_WRITE_SCOPE, engineBusinessId, engineCancelRun } from "@/lib/engine-host-api";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ runId: string }> },
) {
  const { runId } = await context.params;
  return withPublicApiMutation({
    request,
    requiredScope: ENGINE_WRITE_SCOPE,
    businessId: (body) => engineBusinessId(body),
    handler: async (principal, body) => ({ data: await engineCancelRun(request, principal, body, runId) }),
  });
}
