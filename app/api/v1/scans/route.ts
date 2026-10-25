import { withPublicApiMutation } from "@/lib/public-api-runtime";
import { startPublicScan } from "@/lib/public-api-resources";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return withPublicApiMutation({
    request,
    requiredScope: "scans:write",
    costUnits: 10,
    businessId: (body) => String(body.business_id || ""),
    handler: async (principal, body) => {
      const businessId = String(body.business_id || "");
      if (!businessId) throw new Error("business_id is required.");
      return {
        data: await startPublicScan(principal, businessId),
        status: 201,
      };
    },
  });
}
