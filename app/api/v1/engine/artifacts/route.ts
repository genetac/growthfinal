import { withPublicApiMutation } from "@/lib/public-api-runtime";
import { ENGINE_WRITE_SCOPE, engineBusinessId, enginePutArtifact } from "@/lib/engine-host-api";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return withPublicApiMutation({
    request,
    requiredScope: ENGINE_WRITE_SCOPE,
    businessId: (body) => engineBusinessId(body),
    handler: async (principal, body) => ({ data: await enginePutArtifact(request, principal, body), status: 201 }),
  });
}
