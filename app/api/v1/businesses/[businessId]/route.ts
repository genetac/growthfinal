import { withPublicApiRead } from "@/lib/public-api-runtime";
import { getPublicBusiness } from "@/lib/public-api-resources";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ businessId: string }> },
) {
  const { businessId } = await context.params;
  return withPublicApiRead({
    request,
    requiredScope: "businesses:read",
    businessId,
    handler: async (principal) => ({
      data: await getPublicBusiness(principal, businessId),
    }),
  });
}
