import { withPublicApiMutation, withPublicApiRead } from "@/lib/public-api-runtime";
import {
  createPublicBusiness,
  listPublicBusinesses,
} from "@/lib/public-api-resources";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return withPublicApiRead({
    request,
    requiredScope: "businesses:read",
    handler: async (principal) => ({
      data: await listPublicBusinesses(principal, new URL(request.url)),
    }),
  });
}

export async function POST(request: Request) {
  return withPublicApiMutation({
    request,
    requiredScope: "businesses:write",
    handler: async (principal, body) => ({
      data: await createPublicBusiness(principal, body),
      status: 201,
    }),
  });
}
