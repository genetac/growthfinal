import { withPublicApiRead } from "@/lib/public-api-runtime";
import { ENGINE_READ_SCOPE, engineBusinessId, engineManifest } from "@/lib/engine-host-api";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return withPublicApiRead({
    request,
    requiredScope: ENGINE_READ_SCOPE,
    businessId: engineBusinessId(request) || undefined,
    handler: async (principal) => ({ data: await engineManifest(request, principal) }),
  });
}
