import { withPublicApiMutation } from "@/lib/public-api-runtime";
import {
  businessIdForPublicActionReference,
  executePublicAction,
} from "@/lib/public-api-resources";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ actionId: string }> },
) {
  const { actionId } = await context.params;
  const businessId = await businessIdForPublicActionReference(actionId);
  return withPublicApiMutation({
    request,
    requiredScope: "actions:execute",
    costUnits: 5,
    businessId: () => businessId,
    handler: async (principal, body) => ({
      data: await executePublicAction(principal, actionId, body),
      status: 202,
    }),
  });
}
