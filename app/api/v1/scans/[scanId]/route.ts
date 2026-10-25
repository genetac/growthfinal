import { withPublicApiRead } from "@/lib/public-api-runtime";
import { getPublicScan } from "@/lib/public-api-resources";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ scanId: string }> },
) {
  const { scanId } = await context.params;
  return withPublicApiRead({
    request,
    requiredScope: "scans:read",
    handler: async (principal) => ({
      data: await getPublicScan(principal, scanId),
    }),
  });
}
