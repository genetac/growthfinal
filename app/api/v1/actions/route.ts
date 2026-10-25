import { withPublicApiRead } from "@/lib/public-api-runtime";
import { listPublicActions } from "@/lib/public-api-resources";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const businessId = url.searchParams.get("business_id") || "";
  return withPublicApiRead({
    request,
    requiredScope: "actions:read",
    businessId,
    handler: async (principal) => {
      if (!businessId) throw new Error("business_id is required.");
      return { data: await listPublicActions(principal, businessId, url) };
    },
  });
}
