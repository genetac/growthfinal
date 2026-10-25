import { ownerFromRequest } from "@/lib/runtime";
import { getSiteAsset } from "@/lib/product-data";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ revisionId: string; path: string[] }> },
) {
  const { revisionId, path } = await context.params;
  try {
  const owner = await ownerFromRequest(request, "read");
  const asset = await getSiteAsset(request, owner, revisionId, path.join("/"));
  if (!asset) return new Response("Asset not found.", { status: 404 });
  return new Response(asset.body, {
    headers: {
      "Content-Type": asset.contentType,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox allow-scripts; default-src 'self' data: https:; base-uri 'self'; form-action 'none'",
    },
  });
  } catch { return new Response("Preview unavailable.", { status: 403, headers: { "Cache-Control": "no-store" } }); }
}
