import { withPublicApiMutation, withPublicApiRead } from "@/lib/public-api-runtime";
import { createPublicOutcome, listPublicOutcomes } from "@/lib/public-api-resources";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const businessId = url.searchParams.get("business_id") || "";
  return withPublicApiRead({
    request,
    requiredScope: "outcomes:read",
    businessId,
    handler: async (principal) => {
      if (!businessId) throw new Error("business_id is required.");
      return { data: await listPublicOutcomes(principal, businessId, url) };
    },
  });
}

export async function POST(request: Request) {
  return withPublicApiMutation({
    request,
    requiredScope: "outcomes:write",
    businessId: (body) => String(body.business_id || ""),
    handler: async (principal, body) => {
      const data = await createPublicOutcome(principal, body);
      return { data, status: 201 };
    },
  });
}
