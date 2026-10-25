import { withPublicApiMutation, withPublicApiRead } from "@/lib/public-api-runtime";
import { createPublicResourceAllocationScenario, listPublicResourceAllocationScenarios } from "@/lib/public-api-resources";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const businessId = url.searchParams.get("business_id") || "";
  return withPublicApiRead({
    request,
    requiredScope: "scenarios:read",
    businessId,
    handler: async (principal) => {
      if (!businessId) throw new Error("business_id is required.");
      return { data: await listPublicResourceAllocationScenarios(principal, businessId) };
    },
  });
}

export async function POST(request: Request) {
  return withPublicApiMutation({
    request,
    requiredScope: "scenarios:write",
    businessId: (body) => String(body.business_id || ""),
    handler: async (principal, body) => ({
      data: await createPublicResourceAllocationScenario(principal, body),
      status: 201,
    }),
  });
}
